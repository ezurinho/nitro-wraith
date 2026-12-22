
  /* ==========================================================================
   * 3b. RACE HISTORY
   * ========================================================================== */
  // Store the REAL result of every race (not the targets), to see whether the
  // planned pace is actually being met.
  let raceHistory = loadHistory();

  // Races per local day. The week line needs the last seven days plus two, so
  // it is complete right after midnight; the streak and the best day need the
  // whole run, so `pruneDailyRaces` keeps a year.
  function readDailyRaces() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEYS.dailyRaces) || '{}');
      return raw && typeof raw === 'object' ? raw : {};
    } catch {
      return {};
    }
  }

  function bumpDailyRaces(at = Date.now()) {
    const map = readDailyRaces();
    const key = dayKey(new Date(at));
    map[key] = (Number(map[key]) || 0) + 1;
    const kept = pruneDailyRaces(map);
    // The guarded writer tells the player when the day count cannot be saved;
    // the raw setItem used to drop it without a word.
    disk.set(KEYS.dailyRaces, JSON.stringify(kept));
    return kept;
  }

  function dailyRacesNow() {
    return dailyRaceCounts(readDailyRaces(), new Date());
  }

  // Best measured race of the local day, with the target of that same race.
  // Pure: the Live line, the doctor and the test read one rule. A row from
  // another day, or a row without a WPM, is not a best.
  function bestToday(rows, at = Date.now()) {
    if (!Array.isArray(rows)) return null;
    const key = dayKey(new Date(at));
    let best = null;
    for (const row of rows) {
      const wpm = Number(row && row.wpm);
      if (!Number.isFinite(wpm) || wpm <= 0) continue;
      if (!row.at || dayKey(new Date(row.at)) !== key) continue;
      if (!best || wpm > best.wpm) {
        best = {
          wpm: Math.round(wpm * 10) / 10,
          target: Math.round(Number(row.target) || 0),
          acc: Math.round(Number(row.acc) || 0),
          at: row.at,
        };
      }
    }
    return best;
  }

  // The words under the best number. The gap always names its comparison.
  function bestGapText(best) {
    if (!best) return '';
    if (!best.target) return 'wpm · no target';
    const delta = Math.round(best.wpm - best.target);
    if (delta === 0) return 'wpm · on target';
    return `wpm · ${delta > 0 ? '+' : ''}${delta} vs target`;
  }

  // Share of the last seven local days' races that met their own target. The
  // window includes today and starts at local midnight six days back. A row
  // without a positive target or WPM is not a counted race; a week without
  // counted races is null, not 0 percent.
  function weekTargets(rows, at = Date.now()) {
    if (!Array.isArray(rows)) return null;
    const end = new Date(at);
    end.setHours(0, 0, 0, 0);
    const start = end.getTime() - 6 * 86400e3;
    let races = 0;
    let on = 0;
    for (const row of rows) {
      const time = row && row.at ? new Date(row.at).getTime() : NaN;
      if (!Number.isFinite(time) || time < start || time > at) continue;
      const wpm = Number(row && row.wpm);
      const target = Number(row && row.target);
      if (!Number.isFinite(wpm) || wpm <= 0) continue;
      if (!Number.isFinite(target) || target <= 0) continue;
      races += 1;
      if (wpm >= target) on += 1;
    }
    if (!races) return null;
    return { races, on, pct: Math.round((on * 100) / races) };
  }

  // Consecutive measured races that met their own target, ending at the latest
  // counted race of the seven-day window, plus the longest run in the window.
  // The rows are sorted by time first: a stale write can leave the list out of
  // order, and a run cannot be read from a shuffled list. A race below its own
  // target breaks the run; a race without a target is not counted at all.
  // Returns null when no counted race met its target in the window, so the
  // panel does not print a zero that says nothing.
  function targetRun(rows, at = Date.now()) {
    if (!Array.isArray(rows)) return null;
    const end = new Date(at);
    end.setHours(0, 0, 0, 0);
    const start = end.getTime() - 6 * 86400e3;
    const counted = [];
    for (const row of rows) {
      const time = row && row.at ? new Date(row.at).getTime() : NaN;
      if (!Number.isFinite(time) || time < start || time > at) continue;
      const wpm = Number(row && row.wpm);
      const target = Number(row && row.target);
      if (!Number.isFinite(wpm) || wpm <= 0) continue;
      if (!Number.isFinite(target) || target <= 0) continue;
      counted.push({ time, on: wpm >= target });
    }
    if (!counted.length) return null;
    counted.sort((a, b) => a.time - b.time);
    let best = 0;
    let streak = 0;
    for (const item of counted) {
      streak = item.on ? streak + 1 : 0;
      if (streak > best) best = streak;
    }
    if (!best) return null;
    let run = 0;
    for (let i = counted.length - 1; i >= 0; i--) {
      if (!counted[i].on) break;
      run += 1;
    }
    return { run, best, races: counted.length };
  }

  function loadHistory() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEYS.history) || '[]');
      if (!Array.isArray(raw)) return [];
      return raw
        .filter((item) => item && Number.isFinite(item.wpm) && Number.isFinite(item.acc))
        .slice(-CONFIG.historySize)
        .map((item) => {
          // Corrupt prize from an older version: drop the field, not the row.
          if (Number(item.cash) > MAX_RACE_CASH) delete item.cash;
          if (Number(item.xp) > MAX_RACE_XP) delete item.xp;
          return item;
        });
    } catch {
      return [];
    }
  }

  function recordRace() {
    // A cut race (disqualification, dead node, manual stop) has too small a
    // sample to say anything: do not record it.
    if (session.correct < 20) return false;

    const engineWpm = wpmNow();
    if (!engineWpm) return false;
    const engineAcc = accuracyNow();
    // The site is the source of truth. Read the HUD one last time before the
    // results screen replaces it; the webpack race update is only a fallback.
    let hud = { wpm: null, accuracy: null };
    try { hud = hudMetrics(true); } catch { /* HUD unavailable */ }
    const siteWpm = Number.isFinite(Number(hud.wpm)) && Number(hud.wpm) > 0
      ? Math.round(Number(hud.wpm) * 10) / 10 : null;
    const siteAccuracy = Number.isFinite(Number(hud.accuracy)) && Number(hud.accuracy) > 0
      ? Math.round(Number(hud.accuracy)) : null;
    const shownWpm = siteWpm === null ? engineWpm : siteWpm;
    const shownAcc = siteAccuracy === null ? engineAcc : siteAccuracy;
    const target = raceWpm();
    const raceErrors = Math.max(0, Math.round(Number(session.errors) || 0));
    const raceTyped = Math.max(0, Math.round((Number(session.chars) || 0) - (Number(session.nitroChars) || 0)));

    raceHistory.push({
      wpm: Math.round(shownWpm * 10) / 10,
      acc: Math.round(shownAcc),
      engineWpm: Math.round(engineWpm * 10) / 10,
      engineAccuracy: Math.round(engineAcc),
      modelWpm: Math.round(engineWpm * 10) / 10,
      siteWpm,
      siteAccuracy,
      siteSource: siteWpm === null ? 'engine-fallback' : 'hud',
      // What the engine planned and typed against.
      target,
      plannedTarget: target,
      raceNumber: Number(session.races || 0) + 1,
      // The last WPM the game HUD showed: used to compare the calibrated clock
      // with the official number, not to paint the row.
      gameWpm: Number(session.lastHudWpm) || siteWpm || null,
      // What nitro gave away in this race. Saved in the row because the live
      // counter resets when the next race starts.
      nitroWords: session.nitroWords || 0,
      nitroChars: session.nitroChars || 0,
      sentKeys: Number(session.sentKeys || session.chars) || 0,
      // Race typing time, capped by the same rule as the pace log: the daily
      // minutes budget and the history chart can share one sample.
      raceMs: raceTimeMs(session.startedAt, session.endedAt),
      // Per-race detail for the history table and the JSON export.
      ms: raceTimeMs(session.startedAt, session.endedAt) || null,
      errors: raceErrors,
      typedChars: raceTyped,
      // Trouble-key heat for this race: presses and misses per expected key.
      keyCounts: Object.keys(session.keyCounts || {}).length ? { ...session.keyCounts } : null,
      missKeys: Object.keys(session.missKeys || {}).length ? { ...session.missKeys } : null,
      // Race key: the start clock of this race. Result packets carry the same key so a
      // late packet fills its own row and a pending one never lands on the next race.
      startedAt: Number(session.startedAt) || 0,
      siteStartStamp: Number(session.siteStartStamp) || 0,
      at: Date.now(),
    });

    // The race result and the official WPM can arrive before the race itself:
    // they are attached here, once the row that receives them exists. Both come
    // from the module that stores them, in one step, and only when they belong to
    // this race.
    const pending = takePendingResult(Number(session.startedAt) || 0);
    if (pending.result) {
      const row = raceHistory[raceHistory.length - 1];
      const result = pending.result;
      // Field by field, just the gap: a zero in a later packet cannot erase what
      // the first one already wrote.
      if (result.place && !row.place) row.place = result.place;
      if (result.cash && !row.cash) row.cash = result.cash;
      if (result.xp && !row.xp) row.xp = result.xp;
      if (result.source && !row.source) row.source = result.source;
      if (result.cash) todayBump({ cash: result.cash });
      if (result.xp) {
        noteSessionXp(result.xp);
        todayBump({ xp: result.xp });
      }
    }

    if (pending.wpm !== null) {
      stampServerWpm(raceHistory[raceHistory.length - 1], pending.wpm, null, session.lastProgress);
    }

    // Session totals (not the history, which only keeps the latest races). Saved
    // with the counters: the summary survives a reload. If the packet arrived
    // before the row was created, `stampServerWpm` already put the official WPM
    // there: the average must add that one, not the model's.
    const recorded = raceHistory[raceHistory.length - 1];
    const countedWpm = Number.isFinite(recorded.wpm) ? recorded.wpm : engineWpm;
    if (!Array.isArray(session.sumWpmLedger)) session.sumWpmLedger = [];
    session.sumRaces++;
    session.sumWpm += countedWpm;
    // What this race adds to the average, so it can be corrected when the
    // official packet arrives later (another race recorded, a reload).
    session.sumWpmLedger.push({ at: recorded.at, wpm: countedWpm, acc: Math.round(shownAcc) });
    if (session.sumWpmLedger.length > 8) session.sumWpmLedger.shift();
    session.sumTarget += target;
    session.sumAcc += Math.round(shownAcc);
    // Session nitro accounting: a race with nitro adds one unit and the characters
    // the game typed for this copy.
    if (session.nitroWords > 0) {
      session.nitroRaces++;
      session.nitroCharsTotal += session.nitroChars;
    }
    saveCounters();

    if (raceHistory.length > CONFIG.historySize) {
      raceHistory = raceHistory.slice(-CONFIG.historySize);
    }

    const storedHistory = saveJsonList(KEYS.history, raceHistory);
    if (storedHistory) raceHistory = storedHistory;

    return true;
  }

  // A measured race: recorded in the history and, only if it really counted,
  // added to the session. It lives here and not in finishRace because it is the
  // same calculation the test bench needs to prove the cap without typing a
  // whole race. The local pace log keeps the end and duration of each measured
  // race: the raw material for races/hour and idle garage minutes. It keeps 24 h
  // with a cap, and nothing leaves this browser. The pace belongs to one
  // account: when the account changes, the previous one's cannot be painted.
  const RACE_PACE_KEY = 'ntQueue:raceLog';
  const RACE_PACE_ACCOUNT = 'ntQueue:raceLogAccount';
  const RACE_PACE_MAX = 240;
  const RACE_PACE_KEEP_MS = 24 * 60 * 60 * 1000;

  function racePaceLog() {
    try {
      const account = readAccountIdentity() || 'guest';
      const stored = localStorage.getItem(RACE_PACE_ACCOUNT) || '';
      if (stored !== account) {
        // Account change (or guest): erase the other account's pace instead of
        // showing the previous session's.
        localStorage.removeItem(RACE_PACE_KEY);
        localStorage.removeItem(RACE_PACE_ACCOUNT);
        return [];
      }
      const list = JSON.parse(localStorage.getItem(RACE_PACE_KEY) || '[]');
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  function noteRacePace(startAt, endAt) {
    const start = Number(startAt) || 0;
    const end = Number(endAt) || 0;
    // A race over 30 min or with broken clocks is not a pace sample: recording
    // it would skew the average and the idle time.
    if (start <= 0 || end <= start || end - start > 30 * 60000) return;
    try {
      const account = readAccountIdentity() || 'guest';
      const now = Date.now();
      const stored = localStorage.getItem(RACE_PACE_ACCOUNT) || '';
      const list = racePaceLog()
        .filter((entry) => entry && Number(entry.at) >= now - RACE_PACE_KEEP_MS)
        .slice(-RACE_PACE_MAX + 1);
      list.push({ at: end, ms: end - start });
      localStorage.setItem(RACE_PACE_KEY, JSON.stringify(list));
      if (stored !== account) localStorage.setItem(RACE_PACE_ACCOUNT, account);
    } catch {
      /* storage blocked: the pace keeps no sample */
    }
  }

  function countRace() {
    const counted = recordRace();
    if (counted) {
      session.races++;
      session.blockRaces++;
      saveCounters();
      // One count per measured race, keyed by the local day: it matches the day
      // summary, survives a reload and a new tab, and a new day starts at local
      // midnight without a timer. A disqualification is recorded separately and
      // is not one of these.
      bumpDailyRaces();
      updatePanel();   // the race row does not wait for the next beat

      // The account can change with every race, so its close asks for a new
      // read without waiting for the clock. With a one-race step the read is
      // silent: the panel already shows the result and a notice per race
      // overwrote the status and the notice ring (a DQ lasted two races). The
      // notice is only kept for a larger step.
      const step = Math.max(1, Number(CONFIG.calibration.everyRaces) || 1);
      if (session.races - calibrationRaceMark >= step) {
        calibrationRaceMark = session.races;
        if (step > 1) {
          log(`Account refresh: ${step} races since the last calibration; reading the account again.`);
        }
        maybeCalibrate(true);
      }
    }
    return counted;
  }

  // Visible history summary: average and best of the races being shown. It is
  // calculated from the list, not an accumulator, so clearing the history
  // leaves no remains of the previous session.
  function historyStats(list) {
    if (!Array.isArray(list) || !list.length) return null;

    let sumWpm = 0;
    let sumAcc = 0;
    let best = 0;

    for (const item of list) {
      sumWpm += item.wpm;
      sumAcc += item.acc;
      if (item.wpm > best) best = item.wpm;
    }

    return {
      avgWpm: sumWpm / list.length,
      avgAcc: sumAcc / list.length,
      bestWpm: best,
    };
  }

  // The WPM comparison uses the measured history (the last 10 races), so the
  // session counter is not mixed with a different sample. With fewer than one race
  // of each kind there is no difference to show.
  function nitroWpmStats(list) {
    if (!Array.isArray(list) || !list.length) return null;

    const withNitro = [];
    const without = [];
    for (const item of list) {
      const wpm = Number(item && item.wpm);
      if (!Number.isFinite(wpm)) continue;
      if (Number(item.nitroWords) > 0) withNitro.push(wpm);
      else without.push(wpm);
    }
    if (!withNitro.length || !without.length) return null;

    const avg = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
    const usedWpm = avg(withNitro);
    const plainWpm = avg(without);
    return {
      used: withNitro.length,
      plain: without.length,
      usedWpm,
      plainWpm,
      delta: usedWpm - plainWpm,
    };
  }

  // Alt+R: leave the panel clean when starting a new session.
  function clearHistory() {
    raceHistory = [];
    panel.historyDetailIdx = null;
    // With no rows there is nothing to correct: the saved contributions can no
    // longer match a race in the history.
    session.sumWpmLedger = [];
    // A packet that arrived before its row points at a race this clear has just
    // discarded. If it survives, `recordRace` attaches it to the next row: its
    // cash and XP land on the wrong race.
    dropPendingResult();
    // The pending calibration points at a row that no longer exists.
    session.trimAt = 0;
    try {
      localStorage.removeItem(KEYS.history);
    } catch {
      /* storage blocked */
    }

    if (panel.refs) {
      panel.historySig = '';
      renderHistory();
    }
    log('Race history cleared.');
  }

  /* ==========================================================================
   * 3c. SESSION LOG (Alt+H)
   * ========================================================================== */
  // Every closed session (cap or stop) is recorded with what the panel measured:
  // sessions can then be compared at a glance without depending on the 5-race
  // history or digging through the console.
  let tandaLog = loadTandaLog();

  function loadTandaLog() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEYS.tandaLog) || '[]');
      if (!Array.isArray(raw)) return [];
      return raw
        .filter((item) => item && Number.isFinite(item.at) && Number.isFinite(item.races))
        .slice(-CONFIG.tandaLogSize);
    } catch {
      return [];
    }
  }

  // Close the current session: it is recorded once (closed) and the break cadence
  // returns to zero. The averages stay in the log and the panel until the next A
  // opens a new session.
  function closeTanda(reason) {
    if (session.closed) return null;
    if (session.sumRaces < 1 && session.dqCount < 1) return null;

    session.closed = true;
    session.blockRaces = 0;
    session.blockTarget = 0;
    saveCounters();

    const now = Date.now();
    const durationMs = session.tandaStartedAt > 0
      ? Math.max(0, now - session.tandaStartedAt)
      : Math.max(0, Number(session.sumCycleMs) || 0);
    let best = 0;
    for (const row of raceHistory) {
      if (!row) continue;
      if (session.tandaStartedAt > 0 && Number(row.at) > 0 && Number(row.at) < session.tandaStartedAt) continue;
      const value = Number(row.wpm);
      if (Number.isFinite(value) && value > best) best = value;
    }
    const entry = {
      at: now,
      races: session.sumRaces,
      wpm: session.sumRaces > 0 ? session.sumWpm / session.sumRaces : null,
      target: session.sumRaces > 0 ? session.sumTarget / session.sumRaces : null,
      acc: session.sumRaces > 0 ? session.sumAcc / session.sumRaces : null,
      dq: session.dqCount | 0,
      xp: session.xp | 0,
      reason: reason || 'manual stop',
      durationMs,
      best: best > 0 ? Math.round(best) : null,
    };

    tandaLog.push(entry);
    if (tandaLog.length > CONFIG.tandaLogSize) {
      tandaLog = tandaLog.slice(-CONFIG.tandaLogSize);
    }

    const storedTanda = saveJsonList(KEYS.tandaLog, tandaLog);
    if (storedTanda) tandaLog = storedTanda;
    // The Live card keeps the last recap until the next session closes.
    const recap = typeof sessionRecapFrom === 'function'
      ? sessionRecapFrom(entry, { durationMs, best })
      : null;
    if (recap) {
      try {
        localStorage.setItem(RECAP_KEY, JSON.stringify(recap));
      } catch { /* storage blocked */ }
    }
    return entry;
  }

  // Alt+H: closed sessions in a console table. The panel only fits the live
  // average; here is the detail of every session (date, races, WPM, target,
  // deviation, accuracy, DQ, XP and close reason).
  function showTandaLog() {
    if (!tandaLog.length) {
      log('No closed sessions yet.');
      return;
    }

    const rows = tandaLog.map((item, i) => ({
      '#': i + 1,
      date: new Date(item.at).toLocaleString(),
      races: item.races,
      wpm: Number.isFinite(item.wpm) ? wpmInt(item.wpm) : '—',
      target: Number.isFinite(item.target) ? wpmInt(item.target) : '—',
      deviation: Number.isFinite(item.wpm) && Number.isFinite(item.target) && item.target > 0
        ? `${item.wpm >= item.target ? '+' : ''}${Math.round(((item.wpm - item.target) / item.target) * 100)}%`
        : '—',
      accuracy: Number.isFinite(item.acc) ? accInt(item.acc) : '—',
      dq: item.dq,
      best: Number.isFinite(item.best) ? wpmInt(item.best) : '—',
      time: Number.isFinite(item.durationMs) ? recapDurationText(item.durationMs) : '—',
      xp: Number.isFinite(item.xp) ? Math.max(0, Math.round(item.xp)) : '—',
      reason: item.reason,
    }));

    console.log('%c[NTAuto]', 'color:#7cc7ff;font-weight:bold', `Closed sessions: ${tandaLog.length}`);
    if (typeof console.table === 'function') console.table(rows);
    else rows.forEach((row) => console.log(row));
    log(`Closed sessions: ${tandaLog.length} (table in the console).`);
  }

  // Live bench passes. The userscript cannot read a file from disk, so the CSV
  // is loaded by hand once and kept in the browser. Compare what each pass
  // actually measured: mean, sd and how many samples fell outside the band.
  const LIVE_PASSES_KEY = 'autoTyperLivePasses';
  // One isolated pass says nothing; the latest against the mean of the earlier
  // ones does: more than half a point of drift already means the model is
  // separating.
  const LIVE_DRIFT_LIMIT = 0.5;
  // The sd of a 10+ race block measures spread, not drift. With 10 samples,
  // more than a tenth of a point is no longer one race's noise.
  const LIVE_SPREAD_LIMIT = 0.10;

  // Whole-number display for a value that may sit below one point. A value
  // under one point is shown in integer hundredths so the comparison survives.
  function wholeUnit(value) {
    return Math.abs(value) < 1 ? `${Math.round(value * 100)}/100` : String(Math.round(value));
  }

  // One format for a model Δ figure: signed, whole, and explicit about zero.
  function signedPts(value) {
    if (value === 0) return '+0';
    const sign = value > 0 ? '+' : '-';
    return `${sign}${Math.abs(value) < 1 ? '<1' : Math.round(Math.abs(value))}`;
  }

  function bandText() {
    return wholeUnit(LIVE_DRIFT_LIMIT);
  }

  // The latest pass against the mean of the earlier ones. Returns null when
  // there are not two passes with a mean: one alone has nothing to compare.
  function liveDrift() {
    const list = livePasses.slice(-10);
    const previous = list.slice(0, -1).filter((item) => Number.isFinite(item.mean));
    const latest = list[list.length - 1];
    if (!previous.length || !latest || !Number.isFinite(latest.mean)) return null;

    const avg = previous.reduce((sum, item) => sum + item.mean, 0) / previous.length;
    return { latest: latest.mean, avg, drift: latest.mean - avg, count: previous.length };
  }

  // Latest 10+ race block. The sd of a 1 or 5 race pass is not compared against
  // the 10-sample threshold: with few samples the sd is too unstable to say the
  // block is scattered.
  function liveSpreadBlock() {
    const list = livePasses.filter((item) => item
      && Number(item.races) >= 10
      && Number(item.samples || item.races) >= 10
      && Number.isFinite(item.sd));
    return list.length ? list[list.length - 1] : null;
  }

  // The latest pass against the one immediately before it, not the mean: the
  // comparator of two specific sessions that the panel shows with an arrow.
  function liveCompare() {
    const list = livePasses.slice(-10).filter((item) => Number.isFinite(item.mean));
    if (list.length < 2) return null;
    const previous = list[list.length - 2];
    const latest = list[list.length - 1];
    return { previous, latest, diff: latest.mean - previous.mean };
  }

  // Short label for a pass in the two selectors: date, account if the file
  // mixes several, races and mean. The date uses the same format as the list
  // (`11-02 20:36`).
  function livePassLabel(pass, showAccount) {
    const bits = [String(pass.at).slice(5, 16).replace('T', ' ')];
    if (showAccount) bits.push(String(pass.user || '').trim() || 'unknown');
    bits.push(`${pass.races}r`);
    if (Number.isFinite(pass.mean)) bits.push(signedPts(pass.mean));
    return bits.join(' · ');
  }

  function livePickPair() {
    if (!panel.refs || !panel.refs.livePickA || !panel.refs.livePickB) return null;
    const pick = (value) => livePasses.find((pass) => String(pass.at) === value && Number.isFinite(pass.mean));
    const a = pick(panel.refs.livePickA.value);
    const b = pick(panel.refs.livePickB.value);
    if (!a || !b) return null;
    return { a, b, diff: b.mean - a.mean };
  }

  function paintLivePick() {
    if (!panel.refs || !panel.refs.livePickResult) return;
    const pair = livePickPair();
    if (!pair) {
      setText(panel.refs.livePickResult, '—');
      setGood(panel.refs.livePickResult, null);
      if (panel.refs.livePickExport) panel.refs.livePickExport.disabled = true;
      return;
    }
    setText(panel.refs.livePickResult,
      `${signedPts(pair.a.mean)} → ${signedPts(pair.b.mean)} · ${signedPts(pair.diff)} pts`);
    setGood(panel.refs.livePickResult, Math.abs(pair.diff) <= LIVE_DRIFT_LIMIT);
    if (panel.refs.livePickExport) panel.refs.livePickExport.disabled = false;
    if (panel.refs.livePickRow) {
      panel.refs.livePickRow.title =
        `${livePassLabel(pair.a, false)} → ${livePassLabel(pair.b, false)}`
        + ` · B − A = ${signedPts(pair.diff)} pts (band ±${bandText()})`;
    }
  }

  // CSV of the A/B pair: one row with both passes and B − A, to open beside
  // live-history.csv without rebuilding anything by hand.
  function liveCompareCsv(pair) {
    const at = (value) => {
      const time = new Date(value);
      return Number.isNaN(time.getTime()) ? '' : time.toISOString();
    };
    const rows = [
      ['generated_at', 'a_at', 'a_races', 'a_mean_pts', 'a_sd_pts', 'a_user',
        'b_at', 'b_races', 'b_mean_pts', 'b_sd_pts', 'b_user', 'diff_pts', 'band_pts'],
      [
        new Date().toISOString(),
        at(pair.a.at),
        pair.a.races,
        Number.isFinite(pair.a.mean) ? pair.a.mean : '',
        Number.isFinite(pair.a.sd) ? pair.a.sd : '',
        pair.a.user || '',
        at(pair.b.at),
        pair.b.races,
        Number.isFinite(pair.b.mean) ? pair.b.mean : '',
        Number.isFinite(pair.b.sd) ? pair.b.sd : '',
        pair.b.user || '',
        pair.diff,
        LIVE_DRIFT_LIMIT,
      ],
    ];
    return rows.map((row) => row.map(historyCsvCell).join(',')).join('\r\n') + '\r\n';
  }

  function downloadLiveCompareCsv() {
    const pair = livePickPair();
    if (!pair) {
      log('Live passes: choose A and B before exporting the comparison.');
      return;
    }
    const csv = liveCompareCsv(pair);
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
    const name = `live-compare-${stamp}.csv`;
    try {
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.style.display = 'none';
      (document.body || document.documentElement).appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      log(`Live passes: A/B comparison exported to ${name} (B − A = ${signedPts(pair.diff)} pts).`);
    } catch (error) {
      log('Live passes: the browser refused the A/B CSV download.', error);
    }
  }

  // Fill both selectors while keeping the choice by date. The first time (or
  // when the file changes) it starts with the last two passes, the same pair the
  // `last two` row already shows.
  function paintLivePickOptions(list) {
    if (!panel.refs || !panel.refs.livePickRow || !panel.refs.livePickA || !panel.refs.livePickB) return;
    const usable = (list || []).filter((pass) => pass && pass.at && Number.isFinite(pass.mean));
    if (usable.length < 2) {
      panel.refs.livePickRow.style.display = 'none';
      if (panel.refs.livePickExport) panel.refs.livePickExport.disabled = true;
      return;
    }
    panel.refs.livePickRow.style.display = 'grid';

    const accounts = new Set(usable.map((pass) => String(pass.user || '').trim()).filter(Boolean));
    const showAccount = accounts.size > 1;
    const values = new Set(usable.map((pass) => String(pass.at)));
    const previousA = panel.refs.livePickA.value;
    const previousB = panel.refs.livePickB.value;
    const fallbackA = String(usable[usable.length - 2].at);
    const fallbackB = String(usable[usable.length - 1].at);
    const targetA = values.has(previousA) ? previousA : fallbackA;
    const targetB = values.has(previousB) ? previousB : fallbackB;

    for (const select of [panel.refs.livePickA, panel.refs.livePickB]) {
      select.textContent = '';
      for (const pass of usable) {
        const option = document.createElement('option');
        option.value = String(pass.at);
        option.textContent = livePassLabel(pass, showAccount);
        select.appendChild(option);
      }
    }
    panel.refs.livePickA.value = targetA;
    panel.refs.livePickB.value = targetB;
    paintLivePick();
  }

  // Drift of each pass against the mean of the ones before it. Two WARNINGS in
  // a row are no longer one odd race: they are the model separating across two
  // sessions. Returns null without at least two in a row outside the band.
  function liveDriftStreak() {
    const list = livePasses.slice(-10).filter((item) => Number.isFinite(item.mean));
    const drifts = [];

    for (let i = list.length - 1; i >= 1; i--) {
      let sum = 0;
      for (let j = 0; j < i; j++) sum += list[j].mean;
      const drift = list[i].mean - sum / i;
      if (Math.abs(drift) <= LIVE_DRIFT_LIMIT) break;
      drifts.unshift({ at: list[i].at, drift });
    }

    return drifts.length >= 2 ? { count: drifts.length, drifts } : null;
  }
  let livePasses = (() => {
    try {
      const raw = JSON.parse(disk.get(LIVE_PASSES_KEY, '[]'));
      return Array.isArray(raw) ? raw.filter((item) => item && item.at).slice(-10) : [];
    } catch { return []; }
  })();
  historyReady = true;

  // CSV with quotes (the user field can contain a comma) and CRLF. Returns only the
  // rows it understands; a file that is not the history is ignored.
  function parseLiveCsv(text) {
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') quoted = false;
        else cell += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else if (ch !== '\r') cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    if (!rows.length) return [];

    const head = rows.shift().map((name) => String(name).trim().toLowerCase());
    const at = head.indexOf('at');
    if (at < 0 || head.indexOf('races') < 0 || head.indexOf('deltas') < 0) return [];

    return rows
      .filter((cells) => cells[at])
      .map((cells) => {
        const get = (name) => {
          const index = head.indexOf(name);
          return index >= 0 ? cells[index] || '' : '';
        };
        return {
          at: get('at'),
          races: Number(get('races')) || 0,
          samples: Number(get('samples')) || 0,
          // No data is not 0: an old or trimmed CSV must not paint as
          // "+0.00 pts" in the panel. NaN leaves the row without a mean, as the
          // rest of the panel already expects (`Number.isFinite`).
          mean: get('mean_pts') === '' ? NaN : Number(get('mean_pts')),
          sd: get('sd_pts') === '' ? NaN : Number(get('sd_pts')),
          outside: Number(get('outside')) || 0,
          user: get('user').trim(),
          deltas: get('deltas').trim(),
        };
      })
      .slice(-10);
  }

  function renderLivePasses() {
    if (!panel.refs || !panel.refs.liveList) return;
    const list = livePasses.slice(-10);

    panel.refs.liveList.textContent = '';
    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'log-empty';
      empty.textContent = 'Load a CSV or JSON file to compare passes.';
      panel.refs.liveList.appendChild(empty);
      setText(panel.refs.liveCount, 'none');
      if (panel.refs.liveDriftRow) panel.refs.liveDriftRow.style.display = 'none';
      if (panel.refs.liveCompareRow) panel.refs.liveCompareRow.style.display = 'none';
      if (panel.refs.livePickRow) panel.refs.livePickRow.style.display = 'none';
      if (panel.refs.liveStreakRow) panel.refs.liveStreakRow.style.display = 'none';
      if (panel.refs.liveSpreadRow) panel.refs.liveSpreadRow.style.display = 'none';
      if (panel.refs.livePickExport) panel.refs.livePickExport.disabled = true;
      filterLog();
      return;
    }

    // With one account the name is redundant; with several, each row says its own.
    const accounts = new Set(list.map((pass) => String(pass.user || '').trim()).filter(Boolean));
    const showAccount = accounts.size > 1;

    for (const pass of [...list].reverse()) {
      const row = document.createElement('div');
      row.className = 'log-item';

      const at = document.createElement('i');
      at.textContent = String(pass.at).slice(5, 16).replace('T', ' ');

      const mid = document.createElement('span');
      const bits = [];
      if (showAccount) bits.push(String(pass.user || '').trim() || 'unknown');
      bits.push(`${pass.races} race${pass.races === 1 ? '' : 's'}`);
      if (Number.isFinite(pass.mean)) bits.push(`${signedPts(pass.mean)} pts`);
      if (Number.isFinite(pass.sd)) bits.push(`sd ${wholeUnit(pass.sd)}`);
      if (pass.outside) bits.push(`${pass.outside}/${pass.samples || '?'} outside`);
      mid.textContent = bits.join(' · ');
      if (pass.deltas) {
        const who = showAccount && pass.user ? `${pass.user} · ` : '';
        mid.title = `${who}model Δ: ${pass.deltas}`;
      }

      const val = document.createElement('b');
      val.textContent = pass.outside ? 'WARN' : 'ok';
      val.dataset.good = pass.outside ? '0' : '1';

      row.append(at, mid, val);
      panel.refs.liveList.appendChild(row);
    }

    setText(panel.refs.liveCount, accounts.size
      ? `${list.length} stored · ${accounts.size} account${accounts.size === 1 ? '' : 's'}`
      : `${list.length} stored`);

    // Drift between passes: the latest against the mean of the earlier ones.
    // Compare in model Δ points, not races, because it is the only figure
    // comparable across sessions of different sizes.
    const trend = liveDrift();
    if (panel.refs.liveDriftRow) {
      panel.refs.liveDriftRow.style.display = trend ? 'flex' : 'none';
      if (trend) {
        setText(panel.refs.liveDrift, `${signedPts(trend.drift)} pts vs ${signedPts(trend.avg)} avg`);
        setGood(panel.refs.liveDrift, Math.abs(trend.drift) <= LIVE_DRIFT_LIMIT);
        panel.refs.liveDriftRow.title = `Latest pass ${signedPts(trend.latest)} pts vs ${signedPts(trend.avg)} pts average`
          + ` of the previous ${trend.count} pass${trend.count === 1 ? '' : 'es'}`
          + ` · drift ${Math.round(Math.abs(trend.drift))} pts (band ±${bandText()})`;
      }
    }

    // Streak: two or more passes in a row outside the band against the previous
    // mean. This is different from one odd off-center pass.
    const streak = liveDriftStreak();
    if (panel.refs.liveStreakRow) {
      panel.refs.liveStreakRow.style.display = streak ? 'flex' : 'none';
      if (streak) {
        setText(panel.refs.liveStreak, streak.count >= 3
          ? `${streak.count} in a row · sustained`
          : `${streak.count} in a row`);
        setGood(panel.refs.liveStreak, false);
        panel.refs.liveStreakRow.title = `${streak.count} passes in a row are off the average before them`
          + ` (${streak.drifts.map((item) => signedPts(item.drift)).join(', ')} pts, band ±${bandText()})`
          + (streak.count >= 3
            ? '; sustained drift across three or more passes, check the model before the next block.'
            : '; the model is drifting, not one odd pass.');
      }
    }

    // Spread of the latest 10+ race block. Turns on only when the sd exceeds
    // 0.10; a low sd does not take a row that is not needed.
    const spread = liveSpreadBlock();
    if (panel.refs.liveSpreadRow) {
      const high = Boolean(spread && spread.sd > LIVE_SPREAD_LIMIT);
      panel.refs.liveSpreadRow.style.display = high ? 'flex' : 'none';
      if (high) {
        const sdText = wholeUnit(spread.sd);
        setText(panel.refs.liveSpread, `sd ${sdText} · ${spread.races} races`);
        setGood(panel.refs.liveSpread, false);
        const limitText = wholeUnit(LIVE_SPREAD_LIMIT);
        panel.refs.liveSpreadRow.title = `Latest ${spread.races}-race block: sd ${sdText} pts > ${limitText}`
          + ' · the block is too scattered';
      }
    }

    // Two-pass comparator: not a moving average, the last two sessions with
    // their dates. The arrow says which way the model moved.
    const pair = liveCompare();
    if (panel.refs.liveCompareRow) {
      panel.refs.liveCompareRow.style.display = pair ? 'flex' : 'none';
      if (pair) {
        setText(panel.refs.liveCompare,
          `${signedPts(pair.previous.mean)} → ${signedPts(pair.latest.mean)} · ${signedPts(pair.diff)} pts`);
        setGood(panel.refs.liveCompare, Math.abs(pair.diff) <= LIVE_DRIFT_LIMIT);
        panel.refs.liveCompareRow.title =
          `${String(pair.previous.at).slice(0, 16).replace('T', ' ')} ${signedPts(pair.previous.mean)} pts`
          + ` → ${String(pair.latest.at).slice(0, 16).replace('T', ' ')} ${signedPts(pair.latest.mean)} pts`
          + ` · ${Math.round(Math.abs(pair.diff))} pts move (band ±${bandText()})`;
      }
    }

    paintLivePickOptions(list);
    filterLog();
  }

  // The `live-history.json` written by `npm run live` carries the passes already
  // parsed in `passes`. Both forms are accepted: the full CSV or the short report
  // (the last five) the pass leaves.
  function parseLiveJson(text) {
    let payload;
    try { payload = JSON.parse(text); } catch { return []; }
    const list = payload && Array.isArray(payload.passes) ? payload.passes : [];

    return list
      .filter((item) => item && item.at && Number.isFinite(Number(item.mean)))
      .map((item) => ({
        at: String(item.at),
        races: Number(item.races) || 0,
        samples: Number(item.samples) || 0,
        mean: Number(item.mean),
        // Same contract as the CSV: without sd there is no spread to show; a
        // fake `0.00` would read as a perfectly stable pass.
        sd: item.sd === null || item.sd === undefined || item.sd === '' ? NaN : Number(item.sd),
        outside: Number(item.outside) || 0,
        user: String(item.user || '').trim(),
        deltas: Array.isArray(item.deltas)
          ? item.deltas.filter((value) => Number.isFinite(Number(value))).map((value) => signedPts(Number(value))).join(' ')
          : String(item.deltas || ''),
      }))
      .slice(-10);
  }

  function loadLiveCsv(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const parsed = text.trim().startsWith('{') ? parseLiveJson(text) : parseLiveCsv(text);
      if (!parsed.length) {
        log('Live passes: that file has no readable rows (expected the CSV or live-history.json from npm run live).');
        return;
      }
      livePasses = parsed;
      try { disk.set(LIVE_PASSES_KEY, JSON.stringify(livePasses)); } catch { /* storage blocked */ }
      renderLivePasses();
      log(`Live passes: ${livePasses.length} loaded from the CSV.`);

      const streak = liveDriftStreak();
      const trend = liveDrift();
      const spread = liveSpreadBlock();

      if (spread && spread.sd > LIVE_SPREAD_LIMIT) {
        log(`Live passes: the latest ${spread.races}-race block is too scattered`
          + ` (sd ${wholeUnit(spread.sd)} pts > ${wholeUnit(LIVE_SPREAD_LIMIT)}); check the block before adding more races.`);
      }

      if (streak) {
        log(`Live passes: ${streak.count} passes in a row are off the average before them`
          + ` (${streak.drifts.map((item) => signedPts(item.drift)).join(', ')} pts, band ±${bandText()})`
          + (streak.count >= 3
            ? '; sustained drift, check the model before the next block.'
            : '; the model is drifting, not just one odd pass.'));
      } else if (trend && Math.abs(trend.drift) > LIVE_DRIFT_LIMIT) {
        log(`Live passes: the latest pass is ${signedPts(trend.drift)} pts off the previous average`
          + ` (${signedPts(trend.latest)} vs ${signedPts(trend.avg)}, band ±${bandText()}); check the model.`);
      }
      // The notice just entered the ring; paint it now instead of waiting for
      // the next panel heartbeat.
      updatePanel();
    };
    reader.onerror = () => log('Live passes: the file could not be read.');
    reader.readAsText(file);
  }

  // Forgetting what was loaded does not touch the CSV on disk: only the panel
  // copy. The selector is cleared so choosing the same file again fires change.
  function clearLivePasses() {
    livePasses = [];
    disk.remove(LIVE_PASSES_KEY);
    if (panel.refs && panel.refs.liveFile) panel.refs.liveFile.value = '';
    renderLivePasses();
    log('Live passes: cleared from the panel. The CSV on disk is untouched.');
    if (panel.refs && panel.refs.liveDriftRow) panel.refs.liveDriftRow.style.display = 'none';
    if (panel.refs && panel.refs.liveCompareRow) panel.refs.liveCompareRow.style.display = 'none';
    if (panel.refs && panel.refs.livePickRow) panel.refs.livePickRow.style.display = 'none';
    if (panel.refs && panel.refs.livePickExport) panel.refs.livePickExport.disabled = true;
    if (panel.refs && panel.refs.liveStreakRow) panel.refs.liveStreakRow.style.display = 'none';
    if (panel.refs && panel.refs.liveSpreadRow) panel.refs.liveSpreadRow.style.display = 'none';
  }

  // Closed sessions also export to CSV. The panel log and the Alt+H table are for
  // looking, but adding up a week or comparing sessions needs a spreadsheet. It
  // is generated from the data already saved: this touches no state and opens
  // nothing.
  function exportSessionsCsv() {
    const days = dayHistoryRead();
    if (!tandaLog.length && !days.length && !raceHistory.length) {
      setConfigNote('Nothing to export yet: no closed sessions, days or races recorded.');
      return;
    }

    // A single table with `kind` first: closed sessions, day summary and one row
    // per race. Columns that do not apply to a kind stay empty instead of
    // inventing a zero.
    const csv = buildHistoryCsv(tandaLog, days, raceHistory);
    const rowCount = csv.split('\r\n').length - 1;
    const stamp = todayKey().replace(/-/g, '');

    try {
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `nitrotype-history-${stamp}.csv`;
      link.style.display = 'none';
      (document.body || document.documentElement).appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);

      const bits = [];
      if (tandaLog.length) bits.push(`${tandaLog.length} closed session${tandaLog.length === 1 ? '' : 's'}`);
      if (days.length) bits.push(`${days.length} day${days.length === 1 ? '' : 's'}`);
      if (raceHistory.length) bits.push(`${raceHistory.length} race${raceHistory.length === 1 ? '' : 's'}`);
      setConfigNote(`Exported ${bits.join(' + ')}.`);
      log(`History exported to CSV: ${bits.join(' + ')} in ${rowCount} rows.`);
    } catch (error) {
      setConfigNote('The browser refused the download: the numbers are still in Alt+H.');
      log('CSV export failed:', error);
    }
  }

  // Race data also exports as JSON so another tool or a backup can read the
  // exact rows without parsing CSV. The payload uses saved data only.
  function exportSessionsJson() {
    const days = dayHistoryRead();
    if (!tandaLog.length && !days.length && !raceHistory.length) {
      setConfigNote('Nothing to export yet: no closed sessions, days or races recorded.');
      return;
    }
    const payload = buildHistoryJson(tandaLog, days, raceHistory);
    const text = JSON.stringify(payload, null, 2) + '\n';
    const stamp = todayKey().replace(/-/g, '');
    try {
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `nitrotype-history-${stamp}.json`;
      link.style.display = 'none';
      (document.body || document.documentElement).appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      setConfigNote(`Exported JSON: ${raceHistory.length} race${raceHistory.length === 1 ? '' : 's'} saved.`);
      log(`History exported to JSON: ${payload.races.length} races.`);
    } catch (error) {
      setConfigNote('The browser refused the JSON download: CSV still works.');
      log('JSON export failed:', error);
    }
  }

  // Last races against the average of the earlier races, as a JSON file. The
  // panel card shows the same numbers; this export keeps the recent rows and
  // the baseline aggregates so another tool can read the comparison.
  // The compare window is one of 3, 5 or 10; it is saved so a reload keeps the
  // choice the player made in the LOG card.
  function currentCompareWindow() {
    return compareWindowValue(disk.get(KEYS.compareWindow, '5'));
  }

  function setCompareWindow(value) {
    const windowValue = compareWindowValue(value);
    disk.set(KEYS.compareWindow, String(windowValue));
    return windowValue;
  }

  // Saved table filter and sort for the LOG history card. Unknown values fall
  // back to all races and newest first, so an old or edited localStorage entry
  // cannot empty the table by accident.
  function currentHistoryFilter() {
    return historyFilterValue(disk.get(KEYS.historyFilter, 'all'));
  }

  function setHistoryFilter(value) {
    const filter = historyFilterValue(value);
    disk.set(KEYS.historyFilter, filter);
    return filter;
  }

  function currentHistorySort() {
    return historySortValue(disk.get(KEYS.historySort, 'newest'));
  }

  function setHistorySort(value) {
    const sort = historySortValue(value);
    disk.set(KEYS.historySort, sort);
    return sort;
  }

  // The saved WPM goal for LOG. Empty means no goal; a valid goal is clamped
  // to 1..300 so a pasted number cannot break the progress line.
  function setRaceGoal(raw) {
    const text = raw === null || raw === undefined ? '' : String(raw).trim();
    const value = Number(text);
    if (text === '' || !Number.isFinite(value) || value <= 0) {
      disk.remove(KEYS.raceGoal);
      return null;
    }
    const goal = Math.max(1, Math.min(300, Math.round(value)));
    disk.set(KEYS.raceGoal, String(goal));
    return goal;
  }

  function setBoundedScoreKey(key, raw, max) {
    const text = raw === null || raw === undefined ? '' : String(raw).trim();
    const value = Number(text);
    if (text === '' || !Number.isFinite(value) || value <= 0) {
      disk.remove(key);
      return null;
    }
    const next = Math.max(1, Math.min(max, Math.round(value)));
    disk.set(key, String(next));
    return next;
  }

  function setScoreGoal(raw) {
    return setBoundedScoreKey(KEYS.scoreGoal, raw, 500);
  }

  function setScoreWpm(raw) {
    return setBoundedScoreKey(KEYS.scoreWpm, raw, 300);
  }

  function setScoreAcc(raw) {
    return setBoundedScoreKey(KEYS.scoreAcc, raw, 100);
  }

  function exportCompareJson() {
    const payload = compareExport(raceHistory, Date.now(), currentCompareWindow());
    if (!payload) {
      setConfigNote('Nothing to compare yet: save at least two measured races.');
      log('Compare export: fewer than two measured races.');
      return;
    }
    const text = JSON.stringify(payload, null, 2) + '\n';
    const stamp = todayKey().replace(/-/g, '');
    try {
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `nitrotype-compare-${stamp}.json`;
      link.style.display = 'none';
      (document.body || document.documentElement).appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      setConfigNote(`Exported compare JSON: last ${payload.recent.races} race${payload.recent.races === 1 ? '' : 's'} vs ${payload.baseline.races} prior.`);
      log(`Compare exported to JSON: ${payload.recent.races} recent races vs ${payload.baseline.races} prior.`);
    } catch (error) {
      setConfigNote('The browser refused the compare download: the numbers are still in LOG.');
      log('Compare export failed:', error);
    }
  }

  // The same comparison as CSV, for spreadsheets. Uses the selected window and
  // writes saved data only; the JSON export stays available beside it.
  function exportCompareCsv() {
    const payload = compareExport(raceHistory, Date.now(), currentCompareWindow());
    const text = compareCsv(payload);
    if (!text) {
      setConfigNote('Nothing to compare yet: save at least two measured races.');
      log('Compare CSV export: fewer than two measured races.');
      return;
    }
    const stamp = todayKey().replace(/-/g, '');
    try {
      const url = URL.createObjectURL(new Blob([text + '\n'], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `nitrotype-compare-${stamp}.csv`;
      link.style.display = 'none';
      (document.body || document.documentElement).appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      setConfigNote(`Exported compare CSV: last ${payload.recent.races} race${payload.recent.races === 1 ? '' : 's'} vs ${payload.baseline.races} prior.`);
      log(`Compare exported to CSV: ${payload.recent.races} recent races vs ${payload.baseline.races} prior.`);
    } catch (error) {
      setConfigNote('The browser refused the compare download: the numbers are still in LOG.');
      log('Compare CSV export failed:', error);
    }
  }

  // The 7-day recap line copied to the clipboard, the same shape as the last
  // session recap. It is built from the saved days and races, so it answers
  // with what was measured and nothing else.
  function copyWeekRecap() {
    const recap = weekRecap(dayHistoryRead(), raceHistory);
    if (!recap.text) {
      setConfigNote('Nothing to copy yet: no races in the last seven days.');
      log('Week recap: no races in the last seven days.');
      return false;
    }
    const line = recap.text;
    const noted = () => {
      setConfigNote(`Copied: ${line}`);
      log(`Copied: ${line}`);
      flashCopied(panel.refs && panel.refs.weekCopy);
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(line).then(noted).catch(() => { if (fallbackCopy(line)) noted(); });
      } else if (fallbackCopy(line)) {
        noted();
      }
    } catch {
      if (fallbackCopy(line)) noted();
    }
    return true;
  }

  // Restore a history JSON export from the file picker. Rows merge into what is
  // already saved: the same file twice adds nothing, the newest 50 races and 12
  // sessions stay, and each imported day replaces the parts of its date with
  // the merged summary so a re-import cannot double the day counters.
  function importHistoryFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const result = mergeHistoryImport(text, {
        races: raceHistory,
        days: dayHistoryRead(),
        sessions: tandaLog,
      }, { races: CONFIG.historySize, sessions: CONFIG.tandaLogSize });
      if (!result.ok) {
        setConfigNote(`History import failed: ${result.error}.`);
        log(`History import failed: ${result.error}.`);
        return;
      }

      raceHistory = result.races;
      saveJsonList(KEYS.history, raceHistory);
      tandaLog = result.sessions;
      saveJsonList(KEYS.tandaLog, tandaLog);

      let daysWritten = 0;
      for (const date of result.touchedDays) {
        const day = result.days.find((item) => item.date === date);
        if (!day) continue;
        const prefix = `${DAY_HIST_PREFIX}${date}:`;
        const stale = [];
        try {
          for (let i = 0; i < localStorage.length; i += 1) {
            const key = localStorage.key(i);
            if (key && key.startsWith(prefix)) stale.push(key);
          }
        } catch { /* blocked storage */ }
        for (const key of stale) {
          try { localStorage.removeItem(key); } catch { /* blocked storage */ }
        }
        const stored = JSON.stringify({ ...day, date, updatedAt: Date.now(), chKeys: day.chKeys || [] });
        if (dayStore.set(`${prefix}import`, stored)) daysWritten += 1;
      }

      // The day and week caches read old parts: force the next paint to read
      // the merged rows instead of the pre-import snapshot.
      dayHistCache = null;
      invalidateTodayCache();
      if (panel.weekSig !== undefined) panel.weekSig = '';
      if (panel.historySig !== undefined) panel.historySig = '';
      renderHistory();
      updatePanel();

      const added = result.added;
      const skipped = result.skipped ? `, ${result.skipped} invalid row${result.skipped === 1 ? '' : 's'} skipped` : '';
      setConfigNote(`History imported: ${added.races} races, ${daysWritten} day${daysWritten === 1 ? '' : 's'}, ${added.sessions} session${added.sessions === 1 ? '' : 's'}${skipped}.`);
      log(`History imported from JSON: ${added.races} races, ${added.days} new days, ${added.sessions} sessions${skipped}.`);
    };
    reader.onerror = () => {
      setConfigNote('History import failed: the file could not be read.');
      log('History import failed: the file could not be read.');
    };
    reader.readAsText(file);
  }

