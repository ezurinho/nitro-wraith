
  /* ==========================================================================
   * 8.B RACE RESULT (place and reward)
   * ========================================================================== */
  // The game publishes the result within the race frame: its `server` object emits
  // `update` with the runners and, in ours, `progress` (when ours crosses the finish line) and the
  // reward lines `rewards.cashBonuses` / `rewards.xpBonuses`. It is the same source the game
  // scoreboard uses, so nothing is invented: if there is no data, the panel row does not
  // appear.
  let resultServerObj = null;      // the `server` the listener is subscribed to
  let resultServerHandler = null;
  let pendingResult = null;
  let pendingResultKey = 0;
  // The name of the event that publishes the game. If a version renames it, it is changed here
  // and the registration and deletion of the listener are covered.
  const RESULT_EVENT = 'update';
  // WPM from the finish packet waiting for a row (arrives before `recordRace`) and race key already sampled,
  // so that repeated updates do not rewrite it.
  let pendingServerWpm = null;
  let pendingServerWpmKey = 0;
  let serverWpmKey = '';

  const ordinal = (value) => {
    const n = Math.trunc(Number(value));
    if (!Number.isFinite(n) || n <= 0) return '';
    const mod100 = n % 100;
    if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
    return `${n}${['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
  };

  // `rewards.current` is the already updated USER (TOTAL account money and XP), not the race
  // reward. the reward is the lines added to the game scoreboard: `cashBonuses` (or `bonuses` in
  // the old version) and `xpBonuses`. Before it read 'current' and the panel showed the account
  // balance as if it were the reward ("$167,765,912 · 1,292,392 xp"), and the daily summary
  // added up that nonsense. Each line can come as a number or as `{ cash, experience }` (the
  // game scoreboard includes both forms), so the right field is read from the map.
  function bonusTotal(map, field) {
    if (!map || typeof map !== 'object') return 0;
    let total = 0;
    for (const value of Object.values(map)) {
      const amount = value && typeof value === 'object' ? value[field] : value;
      const n = Number(amount);
      if (Number.isFinite(n) && n > 0) total += n;
    }
    return total;
  }

  function raceReward(racer) {
    const rewards = racer && racer.rewards;
    if (!rewards || typeof rewards !== 'object') return { cash: 0, xp: 0 };

    // `bonuses` is the old name for the money map; If both are there, the new one sends the
    // order. The XP lines always go on their own map. The cap is the same that `loadHistory`
    // applies when reading: a broken packet cannot leave a reward in the row and in the
    // summary of the day that the next load would delete from the row. If it is written
    // without a limit, the two numbers on the panel stop counting the same race.
    const cash = Math.min(MAX_RACE_CASH, bonusTotal(rewards.cashBonuses || rewards.bonuses, 'cash'));
    const xp = Math.min(MAX_RACE_XP, bonusTotal(rewards.xpBonuses, 'experience'));
    return { cash, xp };
  }

  // A result packet belongs to one race: the start clock of the race that produced it.
  // The row stores that same key, so a late packet fills its own row instead of sticking to
  // the next one, and a pending packet is only delivered to the row with its key.
  function raceKeyNow() {
    return Number(session.startedAt) || 0;
  }

  function findRaceRow(key) {
    const wanted = Number(key) || 0;
    if (!wanted) return null;
    for (let i = raceHistory.length - 1; i >= 0; i--) {
      const row = raceHistory[i];
      if (!row) continue;
      if (Number(row.startedAt) === wanted || Number(row.siteStartStamp) === wanted) return row;
    }
    return null;
  }

  // A row recorded through the estimate fallback has no site clock: its `startedAt`
  // is the engine estimate, close to the site's start clock. Match a packet's clock
  // against that estimate so a late packet still finds its own row.
  const PACKET_CLOCK_TOLERANCE_MS = 2000;
  function findRaceRowNear(key, tolerance = PACKET_CLOCK_TOLERANCE_MS) {
    const wanted = Number(key) || 0;
    if (!wanted) return null;
    let best = null;
    let bestDelta = Infinity;
    for (let i = raceHistory.length - 1; i >= 0; i--) {
      const row = raceHistory[i];
      const started = Number(row && row.startedAt) || 0;
      if (!started) continue;
      const delta = Math.abs(started - wanted);
      if (delta <= tolerance && delta < bestDelta) {
        best = row;
        bestDelta = delta;
      }
    }
    return best;
  }

  // The packet carries the site start clock of its race. Resolve it against the
  // current race and the rows already in history so a late packet from an earlier
  // race fills its own row instead of the race in progress, even when the current
  // race started through the estimate fallback (no sampled site clock).
  function resolvePacketRaceKey(packetStart, completeStamp = 0) {
    const start = Number(packetStart) || 0;
    const current = raceKeyNow();
    if (!(start > 0)) return current;
    const currentSite = Number(session.siteStartStamp) || 0;
    if (currentSite > 0) return start === currentSite ? current : start;
    if (findRaceRow(start)) return start;
    const near = findRaceRowNear(start);
    if (near) return Number(near.startedAt) || start;
    // A real finish clock older than the current race start belongs to an earlier
    // race whose row is gone: keep its own key so it cannot land on the current one.
    const finishedAt = Number(completeStamp) || 0;
    if (finishedAt > 1e12 && finishedAt < current) return start;
    return current;
  }

  // Field by field, just the gap: a zero in a later packet cannot erase what the first one
  // already wrote.
  function mergeResultFields(target, result) {
    if (!target || !result) return target;
    if (result.place && !target.place) target.place = result.place;
    if (result.cash && !target.cash) target.cash = result.cash;
    if (result.xp && !target.xp) target.xp = result.xp;
    if (result.source && !target.source) target.source = result.source;
    return target;
  }

  function queuePendingResult(result, key) {
    const wanted = Number(key) || 0;
    if (pendingResult && pendingResultKey === wanted) {
      mergeResultFields(pendingResult, result);
      return;
    }
    pendingResult = { ...result };
    pendingResultKey = wanted;
  }

  // It is saved in the last race in the history (and from there to the daily summary). If
  // the notice arrives before recordRace notes it, it is pending. The packet that arrived
  // before its row and the server's WPM key point to a specific race. Whoever deletes that
  // race has to release them from here: they are the state of this module, and leaving them
  // alive sticks their reward to the next row.
  function dropPendingResult() {
    takePendingResult();
    serverWpmKey = '';
  }

  // The opposite: deliver to the row that already exists what arrived before it. The history
  // receives the two pieces together and does not touch the state of the module. With a key,
  // only the packet of that race is delivered; anything else is stale and dropped.
  function takePendingResult(key = null) {
    const wanted = key === null ? null : Number(key) || 0;
    const resultMatch = wanted === null || pendingResultKey === wanted;
    const wpmMatch = wanted === null || pendingServerWpmKey === wanted;
    const packet = {
      result: resultMatch ? pendingResult : null,
      wpm: wpmMatch ? pendingServerWpm : null,
    };
    pendingResult = null;
    pendingResultKey = 0;
    pendingServerWpm = null;
    pendingServerWpmKey = 0;
    return packet;
  }

  function applyRaceResult(result, source, raceKey = raceKeyNow()) {
    if (!result || (!result.place && !result.cash && !result.xp)) return;

    // The server publishes the result with the user already updated: forcing the next read
    // prevents the challenge from waiting for its 5 s cache.
    invalidateChallengeProgress();

    result.source = source;
    const key = Number(raceKey) || 0;
    let row = findRaceRow(key);
    // Rows saved before the race key existed (or a debug call without a clock) still match
    // the last row while it is fresh.
    if (!row && !key) {
      const last = raceHistory[raceHistory.length - 1];
      if (last && Date.now() - (last.at || 0) <= 20000) row = last;
    }
    if (!row) {
      queuePendingResult(result, key);
      return;
    }
    // A subsequent packet from the server may bring the missing reward (the position usually
    // arrives before the money). Before, any data already written closed the door and that race
    // remained at $0 forever; Now the gap is completed, without adding back what was already
    // there.
    const fillsGap = Boolean(
      (result.place && !row.place) || (result.cash && !row.cash) || (result.xp && !row.xp),
    );
    if ((row.place || row.cash || row.xp) && !fillsGap) return;

    const addedCash = result.cash && !row.cash ? result.cash : 0;
    const addedXp = result.xp && !row.xp ? result.xp : 0;

    // Field by field, just the gap: `Object.assign(row, result)` also copied the zeros and the
    // `source` of the new packet, and a second notice without a reward deleted the money that
    // the first had already written.
    if (result.place && !row.place) row.place = result.place;
    if (result.cash && !row.cash) row.cash = result.cash;
    if (result.xp && !row.xp) row.xp = result.xp;
    if (source && !row.source) row.source = source;
    const storedHistory = saveJsonList(KEYS.history, raceHistory);
    if (storedHistory) raceHistory = storedHistory;

    if (addedCash) todayBump({ cash: addedCash });
    if (addedXp) {
      noteSessionXp(addedXp);
      todayBump({ xp: addedXp });
    }
    if (panel.refs) {
      panel.historySig = '';
      renderHistory();
    }
    updatePanel();

    log(`Race result (${source}): ${[
      ordinal(result.place),
      result.cash ? `+$${result.cash.toLocaleString()}` : '',
      result.xp ? `+${result.xp} xp` : '',
    ].filter(Boolean).join(' · ')}`);
  }

  // It writes the official WPM in its row and compares it with the model. `gameWpm` was the
  // last HUD reading; This is the clock of the finish packet.
  // Closed-loop speed correction. The site result is the only measurement that
  // can say whether the planned interval produced the intended WPM. If the
  // site dropped keys, speeding up is not the answer: say so and do not chase
  // a number the site never accepted.
  // The highest site-reported pace in a race where the site typed every key
  // that was sent. It is the measured input ceiling of the account: above it,
  // the site starts dropping keys and the fix is not a shorter delay.
  function acceptanceLimit(rows = raceHistory) {
    let best = null;
    for (const row of Array.isArray(rows) ? rows : []) {
      const site = Number(row && row.siteWpm);
      const sent = Number(row && row.sentKeys);
      const typed = Number(row && row.siteTyped);
      if (!(site > 0) || !(sent > 0) || !Number.isFinite(typed) || typed < sent) continue;
      if (!best || site > best.siteWpm) {
        best = {
          race: row.raceNumber,
          siteWpm: site,
          engineWpm: Number(row.engineWpm) || null,
          target: Number(row.plannedTarget ?? row.target) || null,
          sentKeys: sent,
          siteTyped: typed,
          accuracy: Number(row.siteAccuracy) || null,
          at: row.at || null,
        };
      }
    }
    return best;
  }

  // The user's acceptance test: the last five races, each with a site WPM at
  // least 95% of its own target and every sent key accepted. It is reported in
  // the diagnostic rather than inferred from one good race.
  function acceptanceWindow(rows = raceHistory, count = 5) {
    const recent = Array.isArray(rows) ? rows.slice(-count) : [];
    const races = recent.map((row) => {
      const site = Number(row && row.siteWpm);
      const target = Number(row && (row.plannedTarget ?? row.target));
      const sent = Number(row && row.sentKeys);
      const rawTyped = row && row.siteTyped;
      const typed = rawTyped === null || rawTyped === undefined ? null : Number(rawTyped);
      const ratio = site > 0 && target > 0 ? site / target : null;
      return {
        race: row && row.raceNumber,
        siteWpm: site > 0 ? site : null,
        target: target > 0 ? target : null,
        ratio: ratio === null ? null : Math.round(ratio * 1000) / 1000,
        allAccepted: sent > 0 && typed !== null && Number.isFinite(typed) ? typed >= sent : null,
      };
    });
    const passed = recent.length === count && races.every((race) => race.ratio !== null
      && race.ratio >= 0.95 && race.allAccepted === true);
    return { needed: count, races, passed };
  }

  // The acceptance window is checked after every site result, including the
  // branches that do not move the delay (within 3%, fallback, dropped keys and
  // packet confirmation). Otherwise the races that meet the criterion are the
  // ones that never evaluate it.
  function logAcceptanceWindow() {
    const window = acceptanceWindow();
    if (window.passed && !session.acceptanceWindowLogged) {
      session.acceptanceWindowLogged = true;
      log(`Site acceptance: the last ${window.needed} races reached at least 95% of target with every sent key accepted.`);
    } else if (!window.passed) {
      session.acceptanceWindowLogged = false;
    }
    return window;
  }

  // One owner for the measured site ceiling: lower it to a pace the site has
  // actually accepted, persist it at once, and let sessionTargetWpm/raceWpmAt
  // apply it to the next race and the panel.
  function lowerSiteCap(siteWpm, targetWpm, reason = 'delay-floor') {
    const target = Number(targetWpm);
    const measured = Number(siteWpm);
    if (!(measured > 0) || !(target > 0)) return false;
    const best = acceptanceLimit();
    const acceptedPace = best && best.siteWpm > 0 ? best.siteWpm : measured;
    // One low site row (a cut race, a stalled clock) used to lower the session
    // to a crawl: 25 WPM planned for a 216 target. The cap may hold the plan
    // down, never below the fixed target's 5% band or under the account average.
    const fixed = Number(session && session.paceTargetWpm) > 0
      ? Number(session.paceTargetWpm) : Number(target);
    const hold = Math.max(
      Math.ceil((Number(accountPaceAverage) || 0) + 1),
      Math.round(fixed * 0.95)
    );
    const cap = Math.max(
      wpmInt(CONFIG.calibration.minWpm) || 15,
      hold,
      Math.min(Math.round(target), Math.round(acceptedPace))
    );
    const previous = Number(session.siteTargetCap) || 0;
    if (previous && cap >= previous) return false;
    session.siteTargetCap = cap;
    saveCounters();
    log(`Site ceiling (${reason}): effective target lowered to ${cap} WPM from ${previous || target} WPM.`);
    return true;
  }

  function noteSitePace(row, typed = null, skipped = 0) {
    if (!row) return;
    if (row.sitePaceNoted) {
      // The results screen arrived before the packet: use the packet's typed
      // count only to confirm whether the site dropped keys, without moving
      // the delay a second time.
      if (typed !== null && row.siteTyped == null) {
        const sent = Number(row.sentKeys);
        const accepted = Math.max(0, Number(typed) - (Number(skipped) || 0));
        if (Number.isFinite(sent) && sent > 0) {
          row.siteTyped = accepted;
          row.siteDroppedKeys = Math.max(0, sent - accepted);
          if (accepted < sent * 0.97) {
            row.siteLimit = 'keys-dropped';
            lowerSiteCap(row.siteWpm, row.plannedTarget ?? row.target, 'keys-dropped');
            log(`Site cap: it accepted ${accepted} of ${sent} keys after the results screen; the engine ceiling is not the reason.`);
          }
        }
      }
      logAcceptanceWindow();
      return;
    }
    const site = Number(row.siteWpm);
    const target = Number(row.plannedTarget ?? row.target);
    if (!Number.isFinite(site) || site <= 0 || !Number.isFinite(target) || target <= 0) return;

    const sent = Number(row.sentKeys);
    const accepted = typed === null || typed === undefined
      ? null
      : Math.max(0, Number(typed) - (Number(skipped) || 0));
    row.siteTyped = accepted;
    row.siteDroppedKeys = accepted !== null && Number.isFinite(sent) ? Math.max(0, sent - accepted) : null;
    if (accepted !== null && Number.isFinite(sent) && sent > 0 && accepted < sent * 0.97) {
      row.sitePaceNoted = true;
      row.siteLimit = 'keys-dropped';
      lowerSiteCap(site, target, 'keys-dropped');
      log(`Site cap: it accepted ${accepted} of ${sent} keys (${(100 * accepted / sent).toFixed(0)}%); the engine ceiling is not the reason. Site result ${Math.round(site)} WPM.`);
      logAcceptanceWindow();
      return;
    }
    row.siteLimit = null;
    if (accepted !== null && Number.isFinite(sent) && sent > 0) {
      const best = Number(session.fastestAcceptedWpm) || 0;
      if (site > best) {
        session.fastestAcceptedWpm = site;
        session.fastestAcceptedRace = row.raceNumber;
        log(`Site acceptance: ${accepted}/${sent} keys (100%); fastest sustained site pace ${Math.round(site)} WPM at race #${row.raceNumber}.`);
      }
    }

    // Only the site can correct the site. A fallback row carries the engine's
    // own estimate, and feeding that back would just confirm the model.
    if (row.siteSource === 'engine-fallback') {
      row.sitePaceNoted = true;
      logAcceptanceWindow();
      return;
    }

    const error = (site - target) / target;
    if (Math.abs(error) < 0.03) {
      row.sitePaceNoted = true;
      if (row.siteLimit === undefined) row.siteLimit = null;
      logAcceptanceWindow();
      return;
    }
    // Slowing the engine is always safe, so the scale may climb far enough to
    // reach a site that measures 30% slower than the model. Speeding up stops at
    // 0.65: below that the interval is shorter than a hand produces and the
    // hard-cap governor is all that is left. One race moves at most 30% down or
    // 35% up so a misread result cannot throw the pace away.
    const current = clamp(Number(session.siteDelayScale) || 1, 0.65, 2);
    const next = siteDelayScaleStep(current, site, target);
    session.pendingSiteDelayScale = next;
    row.sitePaceNoted = true;
    row.sitePaceScale = Math.round(next * 1000) / 1000;
    log(`Site pace: ${Math.round(site)} WPM against target ${target}; next race delay x${Math.round(next * 100)}% (was x${Math.round(current * 100)}%).`);
    if (next <= 0.66 && site < target * 0.95) {
      row.siteLimit = 'delay-floor';
      // A logged ceiling is not a fix: the next race plans what the site has
      // actually accepted, and the panel stops printing the refused target.
      const lowered = lowerSiteCap(site, target, 'delay-floor');
      if (!lowered) {
        log(`Site ceiling: the delay is at the x0.65 floor and the site measured ${Math.round(site)} WPM against ${target}; the accepted ceiling already on record (${session.siteTargetCap} WPM) stands.`);
      }
    } else {
      const cap = Number(session.siteTargetCap) || 0;
      if (cap > 0 && site > cap + 1 && accepted !== null && Number.isFinite(sent) && accepted >= sent) {
        session.siteTargetCap = Math.round(site);
        log(`Site ceiling raised to ${session.siteTargetCap} WPM: the site accepted the faster pace.`);
      }
    }
    logAcceptanceWindow();
  }

  function stampServerWpm(row, value, accuracy = null, progress = null) {
    if (!row) return;

    const official = Math.round(Number(value) * 10) / 10;
    // The site's finish packet is the result the game itself prints. Keep the
    // engine estimate separate so the per-race comparison survives.
    const oldWpm = row.wpm;
    const oldAcc = row.acc;
    row.serverWpm = official;
    row.siteWpm = official;
    row.siteSource = 'result-packet';
    row.wpm = official;
    if (Number.isFinite(Number(accuracy)) && Number(accuracy) > 0) {
      row.siteAccuracy = Math.round(Number(accuracy));
      row.acc = row.siteAccuracy;
    }
    reconcileSessionRow(row, oldWpm, oldAcc);
    logRaceComparison(row, 'result packet');
    noteSitePace(row, progress && progress.typed, progress && progress.skipped);
  }

  // One line per race: the target, what the engine believed it typed and what
  // Nitro Type actually measured. This is the comparison that explains a gap
  // between the simulation and the HUD.
  function logRaceComparison(row, source = '') {
    if (!row) return;
    const engine = Number(row.engineWpm ?? row.modelWpm);
    const site = Number(row.siteWpm);
    const acc = Number(row.siteAccuracy);
    const tag = source || row.siteSource || (Number.isFinite(site) ? 'site' : 'engine fallback');
    const realized = Number.isFinite(site) && site > 0 ? site : engine;
    const avg = Math.round(Number(accountPaceAverage) || 0);
    const top = Math.round(Number(accountPaceTop) || 0);
    log(`Race ${row.raceNumber || '?'}: avg ${avg} · top ${top}`
      + ` · target ${wpmInt(row.plannedTarget ?? row.target)}`
      + ` · realized ${Number.isFinite(realized) ? Math.round(realized) : 0}`
      + ` · accuracy ${Number.isFinite(acc) ? Math.round(acc) : '—'}%`
      + ` (${tag})`);
  }

  // The results screen is plain HTML: the big WPM and ACC values live in
  // `.raceResults--stats`. Read the visible text instead of depending on the
  // class names of the day; the server packet remains the fallback.
  function siteResultFromDom() {
    const roots = [...document.querySelectorAll('.raceResults, .race-results, .is-race-results, [class*="raceResults"]')]
      .filter((node) => {
        if (node.closest('#nt-autotyper-panel') || node.closest('#nt-autotyper-host')) return false;
        const rect = node.getBoundingClientRect();
        if (rect.width < 40 || rect.height < 40) return false;
        const style = getComputedStyle(node);
        return style.display !== 'none' && style.visibility !== 'hidden';
      });
    for (const root of roots) {
      // The player's own numbers live in `.raceResults--stats`; the rest of the
      // screen can hold other racers and bonus percentages. Scope there first so
      // the first number in the DOM is this player's, not a rival's.
      const stats = [...root.querySelectorAll('.raceResults--stats, [class*="raceResults--stats"]')]
        .map((node) => String(node.innerText || node.textContent || ''))
        .join(' ');
      const text = String(stats || root.innerText || root.textContent || '').replace(/\s+/g, ' ');
      const wpm = text.match(/(\d{1,3}(?:\.\d+)?)\s*WPM/i);
      const labeled = text.match(/\bACC\b\s*:?\s*(\d{1,3}(?:\.\d+)?)\s*%/i)
        || text.match(/(\d{1,3}(?:\.\d+)?)\s*%\s*(?:ACC|accuracy)\b/i);
      const percentages = (text.match(/(\d{1,3}(?:\.\d+)?)\s*%/g) || [])
        .map((value) => parseFloat(value))
        .filter((value) => Number.isFinite(value) && value >= 80 && value <= 100);
      const accuracy = labeled ? parseFloat(labeled[1]) : percentages[0];
      if (wpm) {
        return {
          wpm: parseFloat(wpm[1]),
          accuracy: Number.isFinite(accuracy) ? accuracy : null,
        };
      }
    }
    return null;
  }

  // The row was already counted in the session average when it closed. A site
  // result that replaces the engine fallback must move that contribution too,
  // or the summary and the result lines disagree with the race table.
  function reconcileSessionRow(row, oldWpm, oldAcc) {
    if (!row || !Array.isArray(session.sumWpmLedger)) return false;
    const entry = session.sumWpmLedger.find((item) => item.at === row.at);
    if (!entry) return false;
    let changed = false;
    const wpm = Number(row.wpm);
    const acc = Math.round(Number(row.acc));
    const previousWpm = Number(oldWpm);
    const previousAcc = Number(oldAcc);
    if (Number.isFinite(wpm) && Number.isFinite(previousWpm) && Number.isFinite(Number(entry.wpm))) {
      const delta = wpm - Number(entry.wpm);
      if (Math.abs(delta) > 0.001) {
        session.sumWpm = Math.max(0, session.sumWpm + delta);
        entry.wpm = wpm;
        changed = true;
      }
    }
    if (Number.isFinite(acc) && Number.isFinite(previousAcc)
      && Number.isFinite(Number(entry.acc))) {
      const delta = acc - Number(entry.acc);
      if (delta !== 0) {
        session.sumAcc = Math.max(0, session.sumAcc + delta);
        entry.acc = acc;
        changed = true;
      }
    }
    if (changed) saveCounters();
    return changed;
  }

  function applySiteResult(row, result, source = 'result-screen') {
    if (!row || !result || !Number.isFinite(Number(result.wpm)) || Number(result.wpm) <= 0) return false;
    const oldWpm = row.wpm;
    const oldAcc = row.acc;
    row.siteWpm = Math.round(Number(result.wpm) * 10) / 10;
    row.wpm = row.siteWpm;
    row.siteSource = source;
    if (Number.isFinite(Number(result.accuracy)) && Number(result.accuracy) > 0) {
      row.siteAccuracy = Math.round(Number(result.accuracy));
      row.acc = row.siteAccuracy;
    }
    reconcileSessionRow(row, oldWpm, oldAcc);
    const storedHistory = saveJsonList(KEYS.history, raceHistory);
    if (storedHistory) raceHistory = storedHistory;
    if (panel.refs) {
      panel.historySig = '';
      renderHistory();
    }
    updatePanel();
    logRaceComparison(row, source);
    noteSitePace(row);
    return true;
  }

  async function captureSiteResult(row) {
    if (!row) return false;
    for (let attempt = 0; attempt < 6; attempt++) {
      const result = siteResultFromDom();
      if (result) return applySiteResult(row, result, 'result-screen');
      await sleep(200);
    }
    return false;
  }

  function applyServerWpm(value, key = '', accuracy = null, progress = null, raceKey = raceKeyNow()) {
    if (!Number.isFinite(value) || value <= 0) return false;
    if (key && key === serverWpmKey) return false;
    if (key) serverWpmKey = key;

    const wanted = Number(raceKey) || 0;
    let row = findRaceRow(wanted);
    if (!row && !wanted) {
      const last = raceHistory[raceHistory.length - 1];
      if (last && Date.now() - (last.at || 0) <= 20000) row = last;
    }
    // Without a row the packet goes ahead of the race and waits for `recordRace` to
    // create its own. It is keyed to its race so a late or repeated packet cannot be
    // stamped on the next race. If the row is already led by the official, the packet is
    // a repeat or a remainder of the previous one: it is dropped.
    if (!row) {
      pendingServerWpm = value;
      pendingServerWpmKey = wanted;
      return false;
    }
    if (row.serverWpm) return false;

    stampServerWpm(row, value, accuracy, progress);

    // The pace calibration closed with the model's WPM, which can go several points above the
    // set. If the official arrives for that same race and the trim is still the one that left
    // the correction, it is recalculated from its base: it replaces the model correction, it
    // does not stack it.
    if (session.trimAt && session.trimAt === row.at
      && Number.isFinite(Number(session.trimBase))
      && Math.abs(session.trim - Number(session.trimApplied)) < 1e-6) {
      const savedTarget = Number(session.trimTarget);
      const next = trimFor(
        row.serverWpm,
        Number(session.trimBase),
        Number.isFinite(savedTarget) && savedTarget > 0 ? savedTarget : raceWpm(),
      );
      session.trimAt = 0;
      if (Math.abs(next - session.trim) >= 0.002) {
        session.trim = next;
        disk.set(KEYS.trim, String(next));
        log(`Pace trim x${Math.round(next * 100)}% from the official WPM (${row.serverWpm}).`);
        updatePanel();
      }
      saveCounters();
    }

    const storedHistory = saveJsonList(KEYS.history, raceHistory);
    if (storedHistory) raceHistory = storedHistory;

    // The packet can arrive after painting the row: it is repainted now, without waiting for
    // the next beat or for another race to enter.
    if (panel.refs) {
      panel.historySig = '';
      renderHistory();
    }
    return true;
  }

  // Find the race object by walking up the React tree from `#raceContainer`
  // (the same node the stats script uses) and subscribe to its events. It is
  // called at startup, and the panel heartbeat retries if the frame was not
  // there yet.
  function watchRaceResults() {
    const container = document.getElementById('raceContainer');
    let fiber = container ? getFiber(container) : null;
    let depth = 0;
    let found = null;

    while (fiber && depth++ < 80) {
      const node = fiber.stateNode;
      if (node && node.server && typeof node.server.on === 'function') {
        found = node;
        break;
      }
      fiber = fiber.return;
    }

    // The game can create a new server per race: if the subscribed one is no longer the one on
    // the screen, the old listener would be orphaned and the new race would not give a place or
    // reward. The subscribed `server` is compared, not the node: the game can replace
    // `node.server` on the same node.
    if (found && found.server === resultServerObj && resultServerHandler) return;

    if (resultServerObj && resultServerHandler) {
      try {
        if (typeof resultServerObj.off === 'function') {
          resultServerObj.off(RESULT_EVENT, resultServerHandler);
        } else if (typeof resultServerObj.removeListener === 'function') {
          resultServerObj.removeListener(RESULT_EVENT, resultServerHandler);
        }
      } catch { /* server already closed by the game */ }
    }
    resultServerObj = null;
    resultServerHandler = null;

    if (!found) return;

    const user = siteUser();
    const userId = (found.props && found.props.user && found.props.user.userID)
      || (user && user.userID)
      || null;
    if (!userId) return;

    const server = found.server;
    const handler = (event) => {
      const currentUserId = (found.props && found.props.user && found.props.user.userID)
        || (siteUser() && siteUser().userID)
        || null;
      if (currentUserId && String(currentUserId) !== String(userId)) {
        // Unsubscribe from the server this handler was attached to, not from the global
        // reference: the game may have replaced it, and removing from the new server was a
        // no-op that left this handler alive and cleared the state of the new one.
        try {
          if (typeof server.off === 'function') server.off(RESULT_EVENT, handler);
          else if (typeof server.removeListener === 'function') server.removeListener(RESULT_EVENT, handler);
        } catch { /* server already closed by the game */ }
        if (resultServerObj === server) {
          resultServerObj = null;
          resultServerHandler = null;
        }
        return;
      }
      const racers = event && event.racers;
      if (!Array.isArray(racers) || !racers.length) return;

      const me = racers.find((racer) => racer
        && String(racer.userID) === String(userId)
        && racer.progress
        && Number(racer.progress.completeStamp) > 0);
      if (!me) return;

      // The position comes from the order of arrival (completeStamp), which the game already
      // puts in each runner; You don't have to guess it from the scoreboard.
      const stamp = Number(me.progress.completeStamp);
      const place = racers.filter((racer) => racer
        && racer.progress
        && Number(racer.progress.completeStamp) > 0
        && Number(racer.progress.completeStamp) <= stamp).length;

      // accuracy of the game with its exact formula, based on the fields that `progress`
      // brings. It is compared with ours to measure the deviation.
      const progress = me.progress || {};
      // The packet carries the site start clock of its race. Resolve it against the
      // current race and the history rows so a late packet from an earlier race fills
      // its own row instead of the race in progress.
      const packetStart = Number(progress.startStamp ?? progress.startedAt ?? progress.startTime ?? progress.start) || 0;
      const raceKey = resolvePacketRaceKey(packetStart, stamp);
      const gameTyped = Number(progress.typed);
      const gameSkipped = Number(progress.skipped) || 0;
      const gameErrors = Number(progress.errors) || 0;
      // An update for each runner who arrives and another for the rewards: the same race arrives
      // several times. `noteAccuracyDelta` deduplicates for this key; a packet without fields
      // does not consume it, so the next one with data can sample.
      const sampleKey = `${session.startedAt}:${stamp}`;
      const gameBasis = gameTyped - gameSkipped;
      if (Number.isFinite(gameBasis) && gameBasis > 0) {
        noteAccuracyDelta(clamp((1 - gameErrors / gameBasis) * 100, 0, 100), 'progress', sampleKey);
      } else {
        const rawAcc = me.accuracy ?? progress.accuracy ?? (me.stats && me.stats.accuracy);
        if (rawAcc !== undefined && rawAcc !== null) {
          noteAccuracyDelta(Number(rawAcc), 'server/accuracy', sampleKey);
        } else if (!accFieldWarned) {
          accFieldWarned = true;
          log('Accuracy delta: the race update has no typed/skipped/errors; model Δ stays empty until the field is found.');
        }
      }

      // snapshot of the finish packet: `__ntaDebug.lastProgress()` returns it and serves to confirm
      // which fields the server sends without guessing.
      session.lastProgress = { ...progress };

      const officialWpm = progressWpm(progress);
      const gameAccuracy = gameBasis > 0
        ? clamp((1 - gameErrors / gameBasis) * 100, 0, 100)
        : null;
      if (officialWpm !== null) {
        applyServerWpm(officialWpm, sampleKey, gameAccuracy, progress, raceKey);
      } else if (!serverWpmWarned) {
        serverWpmWarned = true;
        log(`Server WPM: progress has no start clock (${Object.keys(progress).join(', ') || 'empty'}).`);
      }

      const reward = raceReward(me);
      applyRaceResult({ place, cash: reward.cash, xp: reward.xp }, 'server', raceKey);
    };

    try {
      server.on(RESULT_EVENT, handler);
      resultServerObj = server;
      resultServerHandler = handler;
    } catch {
      /* another game version: retried on the next race */
    }
  }

  async function finishRace(app, disqualified = false, abandoned = false) {
    session.typing = false;
    // The lock is NOT released here: it is maintained during results, breaks and waits as long
    // as the loop is still alive. Chrome does not freeze a page that holds a Web Lock due to
    // Energy Saver, and releasing it at each run left the AFK tab exposed to the freeze right
    // in the longest gap. If the turn changes, refreshRole() or freeze release it.

    // another instance leads this race: nothing is written down or nothing is pressed, or the
    // account statistics come out double.
    if (standbyActive()) {
      if (typingLockHeld) releaseTypingLock();
      log('Another copy is driving this race; this one records nothing.');
      return false;
    }

    if (!session.endedAt) session.endedAt = Date.now();
    // The end is marked to measure the gap until the next run.
    session.lastEndAt = session.endedAt;
    logProgress(true);

    // Each run consumes a turn of "care" (those put by a DQ or the guard). It is discounted
    // before counting today's DQ, which opens its own.
    if (session.carefulRaces > 0) session.carefulRaces--;

    let counted = false;

    if (disqualified) {
      dqSeenAt = 0;
      noteDisqualification();
    } else if (abandoned) {
      // The app disappeared or stopped accepting keys before the end. It is NOT a measured
      // race: counting it put a partial sample in the history, in the average of the block and
      // in the pace calibration.
      log('Race lost before the finish line; it is not counted.');
    } else {
      counted = countRace();
      // The row keeps the target this race was typed against. The session
      // counter has already advanced, so raceWpm() now points at the next ramp
      // step and cannot be used for this race's log, calibration or day total.
      const finishedRow = counted ? raceHistory[raceHistory.length - 1] : null;
      const finishedTarget = raceTargetFromRow(finishedRow, raceWpm());
      if (finishedRow) {
        const source = finishedRow.siteSource === 'engine-fallback' ? 'engine fallback' : 'live HUD';
        logRaceComparison(finishedRow, source);
        await captureSiteResult(finishedRow);
      }
      const siteWpm = Number(finishedRow && finishedRow.siteWpm);
      const siteAcc = Number(finishedRow && finishedRow.siteAccuracy);
      const shownWpm = siteWpm > 0 ? siteWpm : wpmNow();
      const shownAcc = Number.isFinite(siteAcc) && siteAcc > 0 ? siteAcc : accuracyNow();
      const shownBy = siteWpm > 0 ? 'site' : 'engine fallback';
      log(`Race finished · ${shownBy} WPM ${wpmInt(shownWpm)}/${finishedTarget} · accuracy ${Math.round(shownAcc)}% (race ${Math.round(raceAccuracyGoal())}%, band ${CONFIG.accuracy.min}-${CONFIG.accuracy.max}%)`);
      // The row just noted, so that the calibration knows which race it belongs to and can be
      // redone when its official WPM arrives.
      autocalibrate(finishedRow);

      // The summary of the day only counts measured runs: a DQ is not a run played (and is
      // recorded separately), and neither is a cut run. In addition to the average, the best
      // race of today, the clean streak and between what hours it was played are saved.
      if (counted) {
        const measured = wpmNow();
        const measuredAcc = accuracyNow();
        const at = Date.now();
        // Local rhythm: only a measured race feeds races/hour and idle minutes; a DQ or a cut
        // race is not race time.
        noteRacePace(session.startedAt, session.endedAt);
        // Increments, not absolute values: each window adds in its own key and todayRead merges
        // them (two tabs no longer step on the summary).
        todayBump({
          races: 1,
          sumWpm: measured,
          sumTarget: finishedTarget,
          best: measured,
          bestAcc: measuredAcc,
          clean: 1,
          raceMs: raceTimeMs(session.startedAt, session.endedAt),
          at,
        });
      }

      // Clean race: the DQ streak returns to zero.
      if (session.dqStreak) {
        session.dqStreak = 0;
        saveCounters();
      }

      // If the site had blocked the account, a finished race shows that the punishment has
      // already passed: the next wait returns to the 15 min base.
      if (disk.get(DQ_BLOCK_STAGE, 0)) disk.remove(DQ_BLOCK_STAGE);
    }

    // The WPM/accuracy series only advances with a measured race: a DQ (or a cut race)
    // would change the objective without data to justify it.
    if (counted) advanceSessions();


    // Requested stop mid-race: it is already finished, so it stops without opening another
    // (opening another or cutting before would be worse). A guard gap is not a stop: you wait
    // here and continue with the normal flow.
    if (session.stopAfterRace) {
      if (session.stopManual) {
        // The stop was requested by the user, even if there was a guard gap in progress: you do
        // not wait or resume the block on your own.
        panic('stop requested; no new race opened', 0, true);
        return false;
      }
      if (session.breakUntil > Date.now()) {
        // Previously, it came out with `return false` after waiting for the gap, without
        // pressing "Race Again": the race remained on the results screen.
        log('Guard break: the next race waits for it, then the bot continues.');
        await waitWhileBreaking();
        session.stopAfterRace = false;
        session.stopManual = false;
        if (session.stopped) return false;
      } else {
        panic('stop requested; no new race opened', 0, true);
        return false;
      }
    }

    const previous = getContent(app);

    // If you are paused, the next race will not start until you resume.
    await waitWhilePaused();
    if (session.stopped) return false;

    // The results screen also waits for the network: pressing "Race Again" offline only leaves
    // the page spinning and wastes the reload attempt.
    await waitWhileOffline();
    if (session.stopped) return false;

    // Background tab: the browser slows the timers to ~1/s and the race would output at 60 WPM
    // with poor accuracy. Better to wait here, which is the only point without a race in
    // progress.
    await waitWhileThrottled();
    if (session.stopped) return false;

    // It could have been hidden during the previous waits: the keys can no longer be
    // guaranteed, so the race does not open until it is seen.
    await waitWhileHidden();
    if (session.stopped) return false;

    // Only a measured run counts for the shootout and for breaks: a DQ or a cut run is not a
    // run played.
    if (counted) {
      await takeBreakIfDue();
      if (session.stopped) return false;

      // Slot stop: closes with the run already recorded.
      if (limitReached()) {
        panic(capReason());
        return false;
      }
    }

    // DQ streak: the gap is respected before opening another run. Without this, the next race
    // would start before the punishment had passed.
    await waitWhileBreaking();
    await waitWhileSiteBlocked();
    if (session.stopped) return false;

    // Box ready: the queue is going to claim it from the garage. "Race Again" is held for a few
    // seconds so that that navigation arrives before opening another race (if it does not
    // arrive, it continues: the queue retries it at the end of the next one).
    if (boxVisitPending()) {
      log('Mystery Box ready: holding the next race while the queue claims it at the garage.');
      const holdUntil = Date.now() + 15000;
      while (!session.stopped && Date.now() < holdUntil && boxVisitPending()) {
        await preciseSleep(250);
      }
    }

    // The break could end with the tab already hidden: last check just before clicking.
    await waitWhileHidden();
    if (session.stopped) return false;

    // The pause is avoided here, with the tab already visible and the timers fine: if it were
    // left before, the browser would spend it in the background and when returning an instant
    // "Race Again" would appear. If it is hidden in the middle of the pause, do not press it
    // blindly: you wait for it to return and draw another one.
    while (!session.stopped) {
      await waitWhileHidden();
      if (session.stopped) return false;

      await waitWhilePaused();
      if (session.stopped) return false;

      await preciseSleep(humanDelay(CONFIG.nextRaceDelayMs, CONFIG.nextRaceLongChance, CONFIG.nextRaceLongMs));
      if (session.stopped) return false;

      if (!hiddenBlocked()) break;
    }
    if (session.stopped) return false;

    clickNextRace();

    if (await waitForNewRace(previous, CONFIG.nextRaceTimeoutMs)) {
      return true;
    }

    // In the real tests the results screen took more than 3 s to press "Race Again", and each
    // race ended in a complete reload: the state of the panel was lost and ~20 s dead were
    // added. Retry before reloading. First with Enter, which is the OTHER path in the game:
    // repeating the same click that just failed does not contribute anything when the button is
    // there and its handler no longer responds, which is exactly the case in which the race
    // does not start.
    if (siteBlockedUntil() > Date.now()) {
      log('Site block: the next race is not started again until the wait passes.');
      return false;
    }
    if (session.stopped) return false;
    log('The next race did not start; trying Enter (the game takes it too)...');
    pressNextRaceKey();

    if (await waitForNewRace(previous, CONFIG.nextRaceRetryMs)) {
      return true;
    }
    if (session.stopped) return false;

    log('The next race did not start with Enter either; retrying "Race Again"...');
    clickNextRace();

    if (await waitForNewRace(previous, CONFIG.nextRaceRetryMs)) {
      return true;
    }

    // If the stop came during the wait, reloading would only lose the state.
    if (session.stopped) return false;

    if (!mayReloadPage()) {
      // The results screen does not open another race and another reload would leave the tab
      // spinning. You go back to the garage: the top-level queue resets and presses "Race
      // Now", which is the way that works.
      log('The next race will not start and the page was already reloaded a moment ago: going back to the garage.');
      if (notifyTopNeedGarage('the results page would not open another race')) {
        storeNotice('The results page did not open another race; the queue is going back to the garage.');
        return false;
      }
      panic('the results page will not open another race', 2 * 60000);
      return false;
    }

    log('The next race did not start; reloading the page.');
    location.reload();
    return false;
  }

  let lastTypingLockNoteAt = 0;
  let accountWaitLoggedAt = 0;

  // Trouble-key heat: which EXPECTED characters were pressed and how many of
  // those presses were deliberate misses. The key is the letter the race asked
  // for, not the wrong key sent: that is what a typing trainer calls a missed
  // key. Only one or two character keys are kept and the map stops at 48 keys
  // so a strange lesson cannot grow the saved row (keyHeatName lives in
  // 34-history-chart.js with the reading side).
  function noteKeyAttempt(ch, failed) {
    const name = keyHeatName(ch);
    if (!name || name.length > 2) return;
    if (!session.keyCounts || typeof session.keyCounts !== 'object') session.keyCounts = {};
    if (!session.missKeys || typeof session.missKeys !== 'object') session.missKeys = {};
    if (!Object.prototype.hasOwnProperty.call(session.keyCounts, name) && Object.keys(session.keyCounts).length >= 48) return;
    session.keyCounts[name] = (Number(session.keyCounts[name]) || 0) + 1;
    if (failed) session.missKeys[name] = (Number(session.missKeys[name]) || 0) + 1;
  }

  async function raceOnce() {
    // Another instance is in charge: this one does not enter the race or measure it.
    // It used to enter, and when it saw the lesson advance (through the other
    // instance's keys) it believed it had started its own clock: it measured the
    // other instance's WPM and the guard fired with a number that was not its own.
    if (standbyActive()) {
      if (typingLockHeld) releaseTypingLock();
      await sleep(1000);
      return false;
    }

    session.liveRound = true;

    // The connection notice could have appeared between races. It is resolved before resetting
    // the state: if the app is still behind the modal, waitForApp would find it and
    // waitForRaceStart would waste the 3 min of startup trying keys that the modal eats.
    const connError = connErrorSeenAt && Date.now() - connErrorSeenAt < CONFIG.queue.connectionFreshMs;
    resetRaceState();
    if (connError) return abandonRaceForConnectionError();

    // First race after an installation or an account change without data in persist:nt: the
    // account is read before opening, instead of starting with the backup range 104-117. If the
    // API fails, the loop continues with whatever is there and never leaves the queue stopped
    // because of this.
    if (calibrationNeedsAccountRead
      || (!customWpm() && !calibratedRange && !(accountStats && accountStats.wpm))) {
      log('Reading the signed-in account before the first race.');
      await maybeCalibrate(true);
      calibrationNeedsAccountRead = false;
    }

    // If the page is reloaded in the middle of a break, it ends before opening the race: that's
    // what the break was for.
    await waitWhileBreaking();
    await waitWhileSiteBlocked();
    if (session.stopped) return false;

    // Without a network, a race cannot be opened that will not be able to load or report. The
    // wait preserves the counters and resumes itself with the online event.
    await waitWhileOffline();
    if (session.stopped) return false;

    // No race starts with the timers stopped: it would start slowly and with poor accuracy,
    // and that remains in the account history.
    await waitWhileThrottled();
    if (session.stopped) return false;

    let app = await waitForApp();
    if (!app) {
      releaseTypingLock();
      return false;
    }

    // Without a usable account read there is no target to type: the race
    // would only end in a disqualification. The garage waits for the read.
    if (!hasAccountRead()) {
      if (!accountWaitLoggedAt || Date.now() - accountWaitLoggedAt > 60000) {
        accountWaitLoggedAt = Date.now();
        log('No race opened: the account was not read, so there is no target. Waiting for the read.');
      }
      releaseTypingLock();
      if (notifyTopNeedGarage('account not read')) return false;
      await sleep(2000);
      return false;
    }

    logStart();

    if (!(await waitForRaceStart(app))) {
      releaseTypingLock();
      return false;
    }

    // The modal of the previous race ("Disqualified") remains on the screen while pressing Race
    // Again. If the mark is not cleared when starting for real, the new race would be
    // considered disqualified as soon as it started and the false streak would stop the bot.
    dqSeenAt = 0;

    let lastIndex = getIndex(app);
    let idle = 0;
    let stalls = 0;
    let sendFails = 0;
    let blockedSince = 0;
    let lockWaitSince = 0;
    let stallNoted = false;
    let expectedAfter = -1;
    let lastProgressAt = Date.now();
    // Absolute due time of the last key. The loop adds the interval to this
    // value, not to the end of the last sleep, so the press and the DOM reads
    // count inside the cadence instead of on top of it.
    // The first character already set lastKeyAt. Start the clock there, so
    // the first loop key waits one interval from that key, not two.
    let keyClockAt = Number(session.lastKeyAt) || 0;
    let lastKeySentAt = 0;
    const paceTrace = disk.get('nta:paceTrace') === '1';

    while (!session.stopped) {
      await waitWhilePaused();
      if (session.stopped) break;

      // The server closed the connection: the modal covers the app and the keys no longer
      // reach. You leave through the garage and this race is not counted.
      if (connErrorSeenAt && Date.now() - connErrorSeenAt < CONFIG.queue.connectionFreshMs) {
        return abandonRaceForConnectionError();
      }

      // The server already expelled us: continuing to send keys to the modal does nothing, so
      // the race is closed and we move on to the next one.
      if (dqSeenAt && Date.now() - dqSeenAt < CONFIG.dqFreshMs) {
        log('Disqualified in this race; moving on to the next one.');
        return finishRace(app, true);
      }

      // React can trace the component (new race, repainted). If the node is no longer the same,
      // it is located again instead of writing over a dead instance.
      if (findTypingApp() !== app) {
        const next = await waitForApp(CONFIG.remountGraceMs);

        if (!next) {
          log('The race disappeared before it finished; discarding the partial race.');
          return finishRace(app, false, true);
        }

        app = next;
        lastIndex = getIndex(app);
        idle = 0;
        stalls = 0;
        sendFails = 0;
        blockedSince = 0;
        stallNoted = false;
        expectedAfter = -1;
        lastProgressAt = Date.now();
        continue;
      }

      const content = getContent(app);
      const index = getIndex(app);

      if (!content || index < 0) {
        await sleep(CONFIG.pollMs);
        continue;
      }
      if (index >= content.length) {
        session.pos = content.length;
        session.total = content.length;
        return finishRace(app);
      }

      session.total = content.length;
      session.pos = index;

      // Running guard: with the game clock running it is looked at often (the guard is limited
      // to only two reads per second), before sending the next key.
      guardCheck();
      if (session.stopped) break;

      // The guard ordered this run to be released: it is left without keys (the gap is already
      // open) and the loop decides when it returns.
      if (abandonRace) {
        abandonRace = false;
        session.stopAfterRace = false;
        session.stopManual = false;
        session.typing = false;
        log('Race released; the break continues before the next one.');
        return false;
      }

      // The index is checked before deciding whether this instance waits: if the instance that has the
      // turn continues writing, here it is seen advancing and the rescue below is not
      // triggered. Without this, the standby instance did not see the other's progress and
      // took its turn every four seconds.
      if (index > lastIndex) {
        lastIndex = index;
        lastProgressAt = Date.now();
        session.lastAcceptedAt = Date.now();
        blockedSince = 0;
        stallNoted = false;
      }

      // another instance has the keyboard: this one does not send keys. The shift expires on its
      // own, so it is written again here as soon as the notice disappears. If the race has not
      // advanced for several seconds, the other instance is not writing and the turn is recovered
      // before the DQ due to inactivity.
      if (standbyActive()) {
        // If this instance is no longer the one writing, release the Web Lock so as not to block
        // the tab that takes over.
        if (typingLockHeld) releaseTypingLock();
        if (Date.now() - lastProgressAt >= CONFIG.guard.standbyRescueMs) {
          takeTypingTurn('the other copy is not typing this race');
          lastProgressAt = Date.now();
        }
        await sleep(600);
        continue;
      }

      // The lock could be released when going to standby or when the tab froze. A key is not
      // sent until it is recovered. If the race was already alive and the lock is still on a
      // tab that does not write, waiting forever is a DQ due to inactivity: after 3 seconds
      // without progress it is recovered with steal.
      if (!typingLockHeld && !(await acquireTypingLock())) {
        if (!lockWaitSince) lockWaitSince = Date.now();
        const silentFor = Date.now() - (session.lastAcceptedAt || Date.now());
        if (silentFor >= 3000 && Date.now() - lockWaitSince >= 3000) {
          log('The typing lock is held by a tab that is not typing; taking it back to avoid a DQ.');
          if (await acquireTypingLock({ steal: true })) {
            lockWaitSince = 0;
            continue;
          }
        }
        if (Date.now() - lastTypingLockNoteAt > 10000) {
          lastTypingLockNoteAt = Date.now();
          log('Waiting for the typing lock; no keys are sent from this tab.');
        }
        await sleep(300);
        continue;
      }
      lockWaitSince = 0;

      // We sent the correct key and the index did not advance: the race stopped accepting
      // input. It can be the end (results), a dead instance or an overlay that blocks it for a
      // moment (CAPTCHA). Leaving a live race is a sure disqualification, so you don't navigate
      // out: you keep retrying and wait for the result or the DQ modal.
      if (expectedAfter >= 0) {
        if (index < expectedAfter) {
          // React updates typedIndex after handleKeyPress returns. A missing
          // index right after the press is a pending frame, not a blocked
          // race. Without this grace the loop counted a stall every few keys
          // and slept 400 ms, which is the missing 30 ms per key.
          if (!blockedSince) blockedSince = Date.now();
          if (Date.now() - blockedSince < CONFIG.keyUpdateGraceMs) {
            await preciseSleep(6);
            expectedAfter = -1;
            continue;
          }

          stalls++;
          if (Date.now() - blockedSince >= CONFIG.stallGraceMs) {
            // Before giving it up as lost: if what blocks it is a CAPTCHA, the race is not
            // lost, it is waiting for a person. It is held without sending keys (sending them
            // on the notice does nothing) and a warning is given above so that the queue does
            // not reload above.
            if (captchaOnScreen()) {
              const solved = await waitForCaptchaSolved();
              if (solved) {
                blockedSince = 0;
                stalls = 0;
                stallNoted = false;
                continue;
              }
              log(`The CAPTCHA was not solved in ${Math.round(CONFIG.captchaHoldMs / 1000)} s; stopping instead of leaving the live race.`);
              panic('CAPTCHA was not solved; no new race opened');
              return false;
            }

            // finishRace is not called: the Race Again button or a reload with the race in
            // progress disqualifies it. The race is kept open and retries continue; If the
            // server decides to DQ, the modal above detects it and then the race is closed.
            if (!stallNoted) {
              stallNoted = true;
              log('The race is not accepting keys; keeping it open instead of leaving a live race (leaving would be a DQ).');
            }
            if (Date.now() - blockedSince >= CONFIG.stallGiveUpMs) {
              panic('the race stopped accepting keys; no new race opened');
              return false;
            }
          }

          // Without advancing but within the margin: retry without hammering.
          if (stalls >= CONFIG.stallLimit) {
            stalls = 0;
            await sleep(400);
          }
        } else {
          stalls = 0;
          blockedSince = 0;
          stallNoted = false;
        }
        expectedAfter = -1;
      }

      // If the index stops advancing, the race may be over.
      if (index === lastIndex) {
        if (++idle >= CONFIG.idleLimit) {
          idle = 0;
          // A missed key leaves the index still for one loop. A one second
          // sleep here was the 1 s spike in the pace trace. Poll again soon;
          // the results screen is detected by index >= content.length.
          await preciseSleep(20);
        }
      } else {
        idle = 0;
        lastIndex = index;
        lastProgressAt = Date.now();
        session.lastAcceptedAt = Date.now();
        blockedSince = 0;
        stallNoted = false;
      }

      if (shouldUseNitro(content, index)) {
        session.nitroTries++;
        useNitro(app);
        // A fast race cannot stop for a fifth of a second in the middle of a
        // word: that is the 215 ms spike in the pace trace. Give the overlays
        // one frame, not a human pause.
        const fastPace = sessionTargetWpm() >= 200;
        await preciseSleep(fastPace ? 0 : 150);

        let afterNitro = getIndex(app);
        if (afterNitro === index) {
          // The non-basic character event: the actual key is tried once.
          pressNitroKey();
          await preciseSleep(fastPace ? 0 : 180);
          afterNitro = getIndex(app);
        }
        if (afterNitro !== index) {
          session.nitroDone = true;
          nitroPreview = null;
          // Nitro completes the word without sending keys and the game counts it
          // as typed. Here too: otherwise measured WPM comes out 5-8% low and
          // autocalibrate speeds up to correct a slowness that does not exist.
          const skipped = Math.max(0, afterNitro - index);
          session.chars += skipped;
          session.correct += skipped;
          session.nitroChars += skipped;
          session.nitroWords += 1;
          // The proof that the nitro was spent and in what word: is what you look at in a real
          // pass to confirm it without guessing.
          const nitroWord = content.slice(index, index + wordContext(content, index).length);
          log(`Nitro: skipped ${skipped} chars from "${nitroWord}".`);
          // The game counts nitro characters, and so does this script (WPM and
          // calibration), but this instance does not type them: the governor and
          // the guard look at what was typed, not what was given. The price is
          // separate: a nitro gift costs N * (ms per ceiling character), and part
          // of it fits in the margin already there between pace and ceiling
          // (R * slack), which is clean gain like a human's. Only the rest is
          // paid, spread in crumbs over the rest of the lesson: neither a 1.4 s
          // jerk nor an 8% brake (what happened when it was all charged at once).
          const left = Math.max(1, (content ? content.length : afterNitro) - afterNitro);
          const perCharMs = 60000 / ((CONFIG.wpm.hardCap - 1) * 5);
          // The margin is measured against the TARGET rate, not against baseDelay(): the
          // per-key delay already takes into account misses and correction, and the ceiling
          // limits CORRECT characters per minute, not keystrokes.
          const planMs = 60000 / (sessionTargetWpm() * 5);
          const slack = Math.max(0, planMs - perCharMs);
          // Spread cap: more than 25 ms per key is noticeable in the pace, and
          // dragging it over the last four keys shows. Whatever does not fit is
          // paid at once when the race closes (finishRace).
          session.nitroSpread = clamp((skipped * perCharMs - left * slack) / left, 0, NITRO_MAX_SPREAD);
          session.pos = afterNitro;
        }
        // The overlay is a word jump, not a typing interval. Measure it on
        // its own so the bank can bound it without hiding it. A nitro that
        // the site refuses is overlay work too.
        if (paceTrace) {
          const idle = lastKeySentAt ? Date.now() - lastKeySentAt : 0;
          console.info(`[nitro-overlay] gap ${idle} ms`);
        }
        lastKeySentAt = Date.now();
        continue;
      }

      // The cadence goes through the Worker's clock: it is the only thing that
      // maintains the rhythm when the tab is hidden. The plan is absolute: the
      // press and the two DOM reads below take about 30 ms and belong inside the
      // interval, not on top of it.
      const gap = nextDelay(content, index);
      const keyPlan = nextKeyPlan(keyClockAt, gap);
      keyClockAt = keyPlan.due;
      if (keyPlan.wait > 0) await preciseSleep(keyPlan.wait);

      // Hard ceiling: if this race is running faster than CONFIG.wpm.hardCap, hold
      // here until its average is legal again. At the calibrated account pace this
      // never triggers; it exists so that no combination of settings, lessons or
      // calibration can ever push a race past the cap.
      const capWait = paceCapWait();
      if (capWait > 0) {
        // A long cut is not normal with the stop on: it is said once per race instead of
        // braking silently (wrong stop, broken clock).
        if (capWait > session.capMaxWait) session.capMaxWait = Math.round(capWait);
        if (capWait >= 2000 && !session.capLogged) {
          session.capLogged = true;
          log(`Hard cap: holding ${Math.round(capWait / 1000)} s before the next key (${CONFIG.wpm.hardCap - 1} WPM ceiling).`);
        }
        const shiftAt = session.clockShiftAt;
        await preciseSleep(capWait);
        // The clock calibration can fall while the governor sleeps: that cut was calculated
        // with the old starter. It is recalculated once with the new start so as not to sleep
        // too much or too little.
        if (session.clockShiftAt !== shiftAt) {
          const again = paceCapWait();
          if (again > 0) await preciseSleep(again);
        }
      }

      if (session.stopped) break;
      if (session.paused) continue;

      const freshContent = getContent(app);
      const freshIndex = getIndex(app);
      if (!freshContent || freshIndex < 0 || freshIndex >= freshContent.length) {
        continue;
      }

      const expected = freshContent[freshIndex];
      const fail = rollError(freshContent);
      const sentAt = Date.now();
      const realGap = lastKeySentAt ? sentAt - lastKeySentAt : 0;
      lastKeySentAt = sentAt;
      // The next interval starts at this press, not at the scheduled instant.
      // The old clock added the press cost to every gap, which is why the
      // measured mean sat 6 ms above the plan.
      keyClockAt = sentAt;

      // If the component rejects the call (instance dead, method changed) the key is not
      // counted: if not, the WPM of the panel invents letters that the game never saw.
      const sent = press(app, fail ? wrongChar(expected) : expected);
      if (!sent) {
        if (++sendFails >= CONFIG.stallLimit) {
          log('The component is refusing keystrokes; discarding the partial race.');
          return finishRace(app, false, true);
        }
        await sleep(CONFIG.pollMs);
        continue;
      }
      sendFails = 0;
      noteKeyAttempt(expected, fail);

      session.chars++;
      session.sentKeys = Math.max(1, Number(session.sentKeys) || 0) + 1;
      session.lastKeyAt = Date.now();

      if (!fail) {
        session.correct++;
        expectedAfter = freshIndex + 1;
      }
      noteKeystroke(!fail);

      if (paceTrace) {
        console.info(`[nitro-pacer] target ${raceWpm()} cap ${CONFIG.wpm.hardCap} plan ${Math.round(gap)} ms real ${realGap} ms key ${session.chars} err ${session.errors} bad ${fail ? 1 : 0} scale ${(Number(session.siteDelayScale) || 1).toFixed(3)} trim ${Number(session.trim).toFixed(3)} wait ${Math.round(keyPlan.wait)} late ${keyPlan.late ? 1 : 0} why ${keyPlan.reason} due ${keyPlan.due}`);
      }

      logProgress();

      if (fail) {
        session.lastErrorAt = session.chars;
        // A 217 WPM race cannot stop 200 ms to correct one key. That pause
        // was the worst interval in the trace. Correct with the next key.
        const correction = raceWpm() >= 200
          ? 10
          : randInt(CONFIG.humanize.correctionMs[0], CONFIG.humanize.correctionMs[1]);
        await preciseSleep(correction);
      }
    }

    return false;
  }

  function autoStartAllowed() {
    return !terminalBanActive() && !manualStopActive();
  }

  async function runAuto() {
    if (session.running) return;
    if (!autoStartAllowed()) {
      session.stopped = true;
      updatePanel();
      return;
    }

    session.running = true;
    session.stopped = false;

    try {
      while (!session.stopped) {
        // If the browser suspended the audio, the race loop itself retries the resume; The
        // keep-alive does not depend only on the panel.
        syncKeepAlive();

        // After a reload with AUTO saved, the stop already reached should not open another
        // stroke. If the block closed at the cap, the queue already waited for its respite
        // before opening this page: a new block begins here. Before, panic() was called again,
        // the garage rearmed after 10 min, opened a race and the typer stopped instantly: a
        // loop that did not run any and only cured an A by hand.
        if (limitReached()) {
          if (dailyLimitReached()) {
            panic(capReason());
            break;
          }
          if (session.closed) {
            startFreshTanda(`${capReason()} reached; starting a fresh session.`);
          } else {
            panic(capReason());
            break;
          }
        }

        // Outside the window, a race is not opened. It waits in short chunks so that Alt N, the
        // daily limit and a change of settings continue to command.
        const hours = activeGate();
        if (hours) {
          if (!activeWaitNoted) {
            activeWaitNoted = true;
            log(`${hours.reason}; waiting.`);
            scheduleActiveResume();
          }
          await sleep(Math.max(1000, Math.min(hours.left + 1000, 15000)));
          continue;
        }
        if (activeWaitNoted) {
          activeWaitNoted = false;
          log('Active hours open; resuming.');
        }

        try {
          const keepGoing = await raceOnce();
          session.liveRound = false;
          if (!keepGoing && !session.stopped) await sleep(1500);
        } catch (error) {
          session.liveRound = false;
          log('Loop error; retrying:', error);
          await sleep(1500);
        }
      }
    } finally {
      session.liveRound = false;
      session.running = false;
      releaseTypingLock();
    }
  }

  /* ==========================================================================
   * 11.B SOUND ALERTS (OPTIONAL)
   * ========================================================================== */
  // Factory shutdowns: a beep that you have not requested is the most annoying thing a script
  // can do. They are turned on with the "♪" button on the panel (that click is also the gesture
  // that the browser requires to be able to ring) and are saved. There is no audio file or
  // library: a short and soft tone, different for each thing, to know what is happening without
  // looking at the screen.
  let sfxCtx = null;
  let sfxOn = disk.get(KEYS.sfx) === '1';

  const SFX_TONES = {
    break: [420, 170],    // long break / guard pause
    standby: [640, 130],  // another instance holds the keyboard
    block: [520, 240],    // site block from a DQ streak
    resume: [780, 110],   // resumes on its own
  };

  function beep(kind) {
    if (!sfxOn) return;

    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;

      if (!sfxCtx) sfxCtx = new Ctx();
      if (sfxCtx.state === 'suspended') sfxCtx.resume();

      const [freq, ms] = SFX_TONES[kind] || SFX_TONES.break;
      const osc = sfxCtx.createOscillator();
      const gain = sfxCtx.createGain();
      const at = sfxCtx.currentTime;

      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.055, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + ms / 1000);
      osc.connect(gain).connect(sfxCtx.destination);
      osc.start(at);
      osc.stop(at + ms / 1000 + 0.02);

      // Test hook (inert): counts the warnings that have sounded.
      if (window.__ntaDebug) window.__ntaDebug.sfx = (window.__ntaDebug.sfx || 0) + 1;
    } catch { /* no audio: the panel notice still runs */ }
  }

  // `quiet` at startup: the panel is created on each reload and announces the status of the
  // sound on each serious noise on the console.
  function setSfx(on, quiet = false) {
    const next = on === true;
    if (!applyPersistedToggle('Sound alerts', sfxOn, next,
      (value) => { sfxOn = value; },
      () => disk.set(KEYS.sfx, next ? '1' : '0'), paintConfig)) return false;

    // The sound chip no longer exists: the sound is just another switch in the drawer.
    paintConfig();

    if (quiet) return true;

    if (sfxOn) beep('resume');   // the click is already a valid gesture: it sounds on enable
    log(sfxOn ? 'Sound alerts on.' : 'Sound alerts off.');
    return true;
  }

