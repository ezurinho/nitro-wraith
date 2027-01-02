
  /* ==========================================================================
   * 10. SESSION CONTROL
   * ========================================================================== */
  // 25 is the first step that reaches the ceiling of the session bonus (250 XP per race in 25).
  // 10 lost it entirely and 20 was five races away from the ceiling, so neither of them is
  // still on the list.
  const LIMIT_STEPS = [0, 25, 50, 100];
  const TIME_LIMIT_STEPS = [0, 15, 30, 60, 120];
  // Daily budget: higher than the session budget because it is distributed among several
  // blocks. 100/200/300 races and 50k/100k/200k XP are ceilings for a normal day of play, not
  // for a session.
  const DAILY_RACE_STEPS = [0, 100, 200, 300];
  const DAILY_XP_STEPS = [0, 50000, 100000, 200000];
  // Daily time budget: minutes of race typing per day, a third daily cap next
  // to races and XP. 30/60/90/120 covers a normal day and an AFK night.
  const DAILY_MINUTE_STEPS = [0, 30, 60, 90, 120];
  // A race at ~110 WPM pays 700-1,000 XP: 2k was two or three races and there was no time to
  // even collect the session bonus, which starts at the tenth.
  const XP_LIMIT_STEPS = [0, 5000, 10000, 25000, 50000];

  // The cap does not live in CONFIG but in localStorage: it is changed with the "cap" row of
  // the panel and survives reloads.
  // One line a minute while the account has not answered; the race loop keeps
  // polling but never starts a race without a target.
  let startBlockLoggedAt = 0;
  let finishedScreenLoggedAt = 0;

  function setRaceLimit(value) {
    const next = clamp(value | 0, 0, 500);
    if (next === session.raceLimit) return false;

    if (!applyPersistedToggle('Session race limit', session.raceLimit, next,
      (limit) => { session.raceLimit = limit; },
      () => disk.set(KEYS.raceLimit, String(next)), updatePanel)) return false;
    log(next ? `Session limit: ${next} races.` : 'Session limit: none.');
    updatePanel();
    return true;
  }

  // Same contract as the race cap, in minutes. It lives in localStorage and is changed from
  // the panel. If the block already has races and did not have a clock (counters from a
  // previous version), it is counted from now on: a new cap cannot immediately close a block
  // that started before.
  function setTimeLimit(value) {
    const next = clamp(value | 0, 0, 1440);
    if (next === session.timeLimit) return false;

    if (!applyPersistedToggle('Session time limit', session.timeLimit, next,
      (limit) => { session.timeLimit = limit; },
      () => disk.set(KEYS.timeLimit, String(next)), updatePanel)) return false;

    if (next && !session.tandaStartedAt && session.races > 0) {
      session.tandaStartedAt = Date.now();
      saveCounters();
    }

    log(next ? `Session time limit: ${next} min.` : 'Session time limit: none.');
    updatePanel();
    return true;
  }

  // Third cap, in XP: the only one that does not depend on the clock but on what the game pays
  // in each race. It is accumulated with the actual reward, not with an estimate (see
  // noteSessionXp).
  function setXpLimit(value) {
    const next = clamp(value | 0, 0, 1000000);
    if (next === session.xpLimit) return false;

    if (!applyPersistedToggle('Session XP limit', session.xpLimit, next,
      (limit) => { session.xpLimit = limit; },
      () => disk.set(KEYS.xpLimit, String(next)), updatePanel)) return false;
    log(next ? `Session XP limit: ${next.toLocaleString()} XP.` : 'Session XP limit: none.');
    updatePanel();
    return true;
  }

  // Budget of the day. It is saved separately from the block counters: it does not return to
  // zero when opening a new session, only when the date changes.
  function setDailyRaceLimit(value) {
    const next = clamp(value | 0, 0, 2000);
    if (next === session.dailyRaceLimit) return false;

    if (!applyPersistedToggle('Daily race budget', session.dailyRaceLimit, next,
      (limit) => { session.dailyRaceLimit = limit; },
      () => disk.set(KEYS.dailyRaceLimit, String(next)), updatePanel)) return false;
    saveCounters();
    log(next ? `Daily race budget: ${next} races.` : 'Daily race budget: none.');
    updatePanel();
    return true;
  }

  function setDailyXpLimit(value) {
    const next = clamp(value | 0, 0, 10000000);
    if (next === session.dailyXpLimit) return false;

    if (!applyPersistedToggle('Daily XP budget', session.dailyXpLimit, next,
      (limit) => { session.dailyXpLimit = limit; },
      () => disk.set(KEYS.dailyXpLimit, String(next)), updatePanel)) return false;
    saveCounters();
    log(next ? `Daily XP budget: ${next.toLocaleString()} XP.` : 'Daily XP budget: none.');
    updatePanel();
    return true;
  }

  // Daily time budget, in minutes of measured race typing. It is stored under
  // its own key like the other two daily caps and resets at local midnight
  // with the day summary.
  function setDailyTimeLimit(value) {
    const next = clamp(value | 0, 0, 1440);
    if (next === session.dailyMinuteLimit) return false;

    if (!applyPersistedToggle('Daily time budget', session.dailyMinuteLimit, next,
      (limit) => { session.dailyMinuteLimit = limit; },
      () => disk.set(KEYS.dailyMinuteLimit, String(next)), updatePanel)) return false;
    saveCounters();
    log(next ? `Daily time budget: ${limitMinutesText(next)}.` : 'Daily time budget: none.');
    updatePanel();
    return true;
  }

  // Adds the XP of a race to the block. It is called by both paths by which the reward arrives
  // (the race registered with the result already applied and the 'update' of the server that
  // completes it later), and each one adds only what it has really attributed: it is never
  // counted twice.
  function noteSessionXp(amount) {
    const xp = Math.max(0, Math.round(Number(amount) || 0));
    if (!xp) return;

    session.xp += xp;
    saveCounters();
  }

  // Open new block: counters, averages and break cadence to zero. They share it with Alt A and
  // returning from the garage after the cap. It only needs to be one thing: the typer already found
  // the counter at the cap on each load and stopped again, so the garage rearmed, opened a race
  // and none was run.
  function startFreshTanda(reason) {
    session.races = 0;
    calibrationRaceMark = 0;
    session.sumRaces = 0;
    session.sumWpm = 0;
    // The contribution book is part of sumWpm and is emptied with it: although today the 20 s
    // guard already prevents merging an old row, two halves of the same number cannot be
    // restarted by paths different.
    session.sumWpmLedger = [];
    session.sumTarget = 0;
    session.sumAcc = 0;
    session.dqCount = 0;
    session.closed = false;
    session.blockRaces = 0;
    session.blockTarget = 0;
    session.breakUntil = 0;
    session.microBreak = false;
    session.microBreaksTaken = 0;
    session.carefulRaces = 0;
    session.lastStartAt = 0;
    session.lastEndAt = 0;
    session.gapSamples = [];
    session.sumCycleMs = 0;
    session.cycleCount = 0;
    session.breaksTaken = 0;
    session.tandaStartedAt = 0;   // the time-cap clock returns to zero
    session.xp = 0;               // and the block XP total
    session.nitroRaces = 0;       // and the block nitro accounting
    session.nitroCharsTotal = 0;
    // Every new session climbs from the account's current average again and
    // picks its own target from the series, bounded by the account average and
    // the top minus its safety margin.
    const average = Number(accountPaceAverage) || 0;
    const top = accountStats && accountStats.bestWpm;
    const target = sessionTargetFor(average, top);
    session.paceStartWpm = target || 0;
    session.paceTargetWpm = target || 0;
    session.paceLockAverage = average;
    session.paceLockTop = Number(top) || 0;
    session.racePlanWpm = 0;
    session.pageWpm = 0;
    session.pageTop = 0;
    session.pageName = '';
    session.paceAccuracy = clamp(profile.accuracyGoal, CONFIG.accuracy.min, CONFIG.accuracy.max);
    fatigueAt = Date.now();   // fatigue counts from the block start
    saveCounters();
    log(reason || 'New session: race counter back to zero.');
    return true;
  }

  // Run again. It does not change modes (there is no other): it only undoes the stop state and
  // restarts the loop. It is used by Alt A and the garage chip.
  function resumeAuto() {
    if (!session.stopped) return false;

    // A permanent ban is not skipped with A. The mark does not expire on its own: it is only
    // removed with "Clear ban" in the garage, after reviewing the account. This way you don't
    // enter a "Race Again" loop against a closed account.
    if (terminalBanActive()) {
      log('Account permanently banned: the bot stays stopped. Review the account before racing again.');
      updatePanel();
      return false;
    }

    // A streak penalty is still in effect even if you press A: resuming here would only reopen
    // the race that the site just rejected.
    if (siteBlockedUntil() > Date.now()) {
      log('Site block: the account cannot race yet; wait for the block to pass.');
      updatePanel();
      return false;
    }

    // The day's budget is not skipped with A: if it is already spent, the account waits until
    // tomorrow. It is the only stop that cannot be resumed by hand.
    if (dailyLimitReached()) {
      log(`Daily budget spent (${capReason()}); it resumes tomorrow.`);
      return false;
    }

    const hours = activeGate();
    if (hours) {
      log(`Active hours closed (${hours.label}); it resumes at ${hours.nextText}.`);
      scheduleActiveResume();
      return false;
    }

    session.stopped = false;
    session.stopAfterRace = false;
    session.stopManual = false;
    setBanClearHeld(false);
    dqBlockedNoted = false;
    // Undo the stop mark: the garage can now start on its own again.
    clearStopped();

    // Resuming by hand is your decision: the DQ streak starts from zero.
    if (session.dqStreak) {
      session.dqStreak = 0;
      saveCounters();
    }

    // The previous block has already closed (cap or stop): returning opens a new one, with
    // counters, averages and break cadence at zero.
    if (limitReached() || session.closed) {
      startFreshTanda();
    } else if (!fatigueAt) {
      fatigueAt = Date.now();
    }

    // If the app remained on the results screen, A must open the next race now; If not, you
    // have to wait for the 25 s push.
    if (clickByText(['race again', 'play again', 'next race'])) {
      log('Next race: "Race Again".');
    }

    log('Mode: AUTO (always).');
    runAuto();
    updatePanel();
    return true;
  }

  // Clean stop: if there is a race in progress, it ends and another does not open. Cutting off abruptly
  // leaves the race alive without keys, and that is a DQ. "Live race" includes the countdown:
  // even the first accepted key session.typing is still false, but the server is already timing
  // us.
  function raceIsLive() {
    return !session.stopped && (session.typing || Boolean(findTypingApp()));
  }

  // snapshot of what is happening NOW, not of what happened when the race opened. It is used by
  // the panel, the diagnostics and the 500 ms monitor.
  function livePhase(now = Date.now()) {
    if (session.stopped) return 'stopped';
    if (dqSeenAt && now - dqSeenAt < 20000) return 'dq';
    if (siteBlockedUntil() > now) return 'blocked';
    if (session.breakUntil > now) return 'break';
    if (session.paused) return 'paused';
    if (!session.running) return 'idle';
    if (session.endedAt && !session.typing) return 'results';
    const app = findTypingApp();
    if (!app) return 'waiting';
    if (!session.liveRound) return 'results';
    return session.typing ? 'racing' : 'countdown';
  }

  function liveSituation(now = Date.now()) {
    const lease = tabLeaseInfo();
    const acceptedAt = session.lastAcceptedAt || session.startedAt || 0;
    const sentAt = session.lastKeyAt || 0;
    return {
      phase: livePhase(now),
      acceptedAgeMs: acceptedAt ? Math.max(0, now - acceptedAt) : 0,
      sentAgeMs: sentAt ? Math.max(0, now - sentAt) : 0,
      standby: Boolean(standbySnapshot()),
      rescue: typingRescueUntil > now,
      typingLock: typingLockHeld,
      lease,
    };
  }

  // Live race watchdog: Does not wait for the loop to reach its next check. If the game takes
  // several seconds without counting a key and this instance is on standby, take over now; if
  // the instance that is typing is still alive, the index advances and this does not fire.
  let lastLiveWarnAt = 0;
  function superviseLive() {
    if (!session.running || session.stopped || session.paused || !session.liveRound) return;
    const now = Date.now();
    const phase = livePhase(now);
    if (phase !== 'racing' && phase !== 'countdown') return;
    if (captchaOnScreen()) return;

    const acceptedAt = session.lastAcceptedAt || session.startedAt || 0;
    if (!acceptedAt) return;
    const silent = now - acceptedAt;
    if (silent < CONFIG.guard.standbyRescueMs) return;

    if (standbyActive()) {
      takeTypingTurn(`live watchdog: ${phase} without an accepted key for ${Math.round(silent / 1000)} s`);
      return;
    }

    if (silent >= 8000 && now - lastLiveWarnAt >= 8000) {
      lastLiveWarnAt = now;
      log(`Live watchdog: ${phase} has gone ${Math.round(silent / 1000)} s without an accepted key; the race loop is still in control.`);
    }

    // Last safety net before the ~12 s cut: if the loop is still alive but stuck (a long wait,
    // React re-rendering, a lock that does not return), a correct key is sent. It is required
    // that no keys have been sent in the last 7 s either, so as not to duplicate a loop press
    // or break the accuracy during a normal stall.
    if (phase !== 'racing' || silent < CONFIG.inactivityRescueMs) return;
    if (now - (session.lastKeyAt || 0) < CONFIG.inactivityNudgeMs) return;

    if (!typingLockHeld) {
      acquireTypingLock({ steal: true }).catch(() => false);
      return;
    }

    const app = findTypingApp();
    const content = app ? getContent(app) : '';
    const index = app ? getIndex(app) : -1;
    if (!content || index < 0 || index >= content.length) return;

    if (!session.inactivityNoted) {
      session.inactivityNoted = true;
      log(`Inactivity guard: ${Math.round(silent / 1000)} s without an accepted key; sending one correct key to keep the race alive.`);
    }
    if (press(app, content[index])) {
      session.lastKeyAt = Date.now();
      session.inactivityRescues = (Number(session.inactivityRescues) || 0) + 1;
    }
  }

  function requestStop() {
    if (raceIsLive()) {
      if (session.paused) setPaused(false);
      if (session.stopAfterRace) {
        // It could be a gap in the guard: confirming that the stop is yours means that it will
        // not resume itself at the end of the break.
        session.stopManual = true;
        return;
      }
      session.stopManual = true;
      session.stopAfterRace = true;
      log('Stopping after this race; no new race will be opened. A second press cuts right now.');
      updatePanel();
      return;
    }

    panic('stopped manually', 0, true);
  }

  // Turn off the bot without cutting off a live race: it is shared by Alt N, Stop and Esc.
  // Turning off mid-race is a safe DQ, so the stop is requested and turns off when finished.
  // There is no NORMAL mode: stopping is a state and the mode is still AUTO, so turning it on
  // again is a single click.
  function turnOffBot() {
    if (raceIsLive()) {
      log('There is a race on screen: the bot turns off when it ends (cutting it now is a disqualification).');
      requestStop();
      return;
    }

    panic('turned off from the panel', 0, true);
  }

  // Deliberate stop mark, shared with the garage queue: if the bot stopped at the cap of the
  // block or by Esc, the garage should not open another race (it would start without keys and
  // the server would disqualify it for inactivity). It expires by itself, and turning it back
  // on (Alt A / MODE) clears it.
  const STOP_MARK = 'ntQueue:stoppedAt';
  const LAST_STOP = 'ntQueue:lastStop';
  const STOP_HISTORY = 'ntQueue:stopHistory';
  const STOP_HISTORY_MAX = 20;
  const STOP_HISTORY_DAYS = 7;
  const STOP_HOLD_MAX = 24 * 60 * 60 * 1000;
  const BAN_CLEAR_HOLD = 'ntQueue:banClearHold';

  // “Clear ban” should not let the garage reset itself on the next heartbeat: the account remains
  // the same and the user has to decide when to reassemble the queue.
  function banClearHeld() {
    try {
      return localStorage.getItem(BAN_CLEAR_HOLD) === '1';
    } catch {
      return false;
    }
  }

  function setBanClearHeld(on) {
    try {
      if (on) localStorage.setItem(BAN_CLEAR_HOLD, '1');
      else localStorage.removeItem(BAN_CLEAR_HOLD);
    } catch {
      /* storage blocked */
    }
  }

  // The retention is calculated the same on the active mark and on the last stop card. An exit
  // by results should not retain hours: that failure is already resolved by going to the
  // garage.
  function stopHoldMs(saved) {
    const raw = Math.min(Number(saved && saved.holdMs) || 0, STOP_HOLD_MAX);
    const hold = raw || CONFIG.queue.stopHoldMs;
    if (/results page will not open another race/i.test(String((saved && saved.reason) || '')) && hold > 2 * 60000) {
      return 2 * 60000;
    }
    return hold;
  }

  function activeStopInfo() {
    // The retired stop cannot be read through this door either: cleanup lives in 86
    // (86-queue-page.js) and is called before returning anything.
    clearRetiredCreditStop();
    try {
      const saved = JSON.parse(localStorage.getItem(STOP_MARK) || 'null');
      return saved && Number.isFinite(Number(saved.at)) ? saved : null;
    } catch {
      return null;
    }
  }

  function manualStopActive() {
    const saved = activeStopInfo();
    return Boolean(saved && saved.manual === true);
  }

  function markStopped(reason, holdMs, manual = false) {
    // A new stop overrides the manual pause left by "Clear ban".
    setBanClearHeld(false);
    const entry = {
      at: Date.now(),
      reason: String(reason || ''),
      holdMs: Number(holdMs) > 0 ? Number(holdMs) : 0,
      manual: manual === true,
    };
    try {
      localStorage.setItem(STOP_MARK, JSON.stringify(entry));
      localStorage.setItem(LAST_STOP, JSON.stringify({ ...entry, clearedAt: 0, clearedBy: '' }));
    } catch {
      /* storage blocked */
    }
    noteStopHistory(entry);
  }

  // A stop can be marked twice in the same heartbeat (for example when returning from results). The
  // immediate duplicate is discarded so that the summary counts stops, not calls.
  function noteStopHistory(entry) {
    let list = [];
    try {
      const saved = JSON.parse(localStorage.getItem(STOP_HISTORY) || '[]');
      if (Array.isArray(saved)) list = saved;
    } catch {
      /* storage blocked or old JSON */
    }

    const last = list[list.length - 1];
    if (last && Number.isFinite(Number(last.at))
      && entry.at - Number(last.at) < 5000
      && String(last.reason || '') === entry.reason) {
      return;
    }

    list.push({ at: entry.at, reason: entry.reason, holdMs: entry.holdMs, manual: entry.manual === true });
    if (list.length > STOP_HISTORY_MAX) list = list.slice(-STOP_HISTORY_MAX);
    try {
      localStorage.setItem(STOP_HISTORY, JSON.stringify(list));
    } catch {
      /* storage blocked */
    }
  }

  function clearStopped() {
    try {
      // The active mark is usually there, but if only the record of the last stop remains (for
      // example after cleaning storage or a half-reload) it must be marked the same: otherwise,
      // a terminal ban could not be deleted.
      const raw = localStorage.getItem(STOP_MARK) || localStorage.getItem(LAST_STOP);
      const stop = raw ? JSON.parse(raw) : null;
      if (stop && Number.isFinite(Number(stop.at))) {
        localStorage.setItem(LAST_STOP, JSON.stringify({
          at: Number(stop.at),
          reason: String(stop.reason || ''),
          holdMs: Number(stop.holdMs) > 0 ? Number(stop.holdMs) : 0,
          clearedAt: Date.now(),
          clearedBy: 'manual',
          manual: Boolean(stop.manual),
        }));
      }
      localStorage.removeItem(STOP_MARK);
    } catch {
      /* storage blocked */
    }
  }

  function lastStopInfo() {
    clearRetiredCreditStop();
    try {
      const saved = JSON.parse(localStorage.getItem(LAST_STOP) || 'null');
      if (!saved || !Number.isFinite(Number(saved.at))) return null;
      const holdMs = stopHoldMs(saved);
      const clearedAt = Number(saved.clearedAt) || 0;
      return {
        at: Number(saved.at),
        reason: String(saved.reason || ''),
        clearedAt,
        clearedBy: String(saved.clearedBy || ''),
        holdMs,
        manual: Boolean(saved.manual),
        // A permanent ban does not expire with the clock: it is only removed when the user
        // deletes the stop by hand (Clear ban).
        terminal: Boolean(!clearedAt && looksTerminalBan(saved.reason)),
        endAt: Number(saved.at) + holdMs,
      };
    } catch {
      return null;
    }
  }

  function terminalBanActive() {
    const saved = lastStopInfo();
    if (!saved || saved.clearedAt) return false;
    return saved.terminal === true;
  }

  let terminalBanNoted = false;

  // The typist owns the keyboard: on seeing the notice it stops and leaves the
  // mark that the garage and Alt A respect. It is called from the heartbeat and
  // the 1 s watchdog; `terminalBanNoted` avoids repeating the stop every tick.
  function handleTerminalBan(text) {
    if (!looksTerminalBan(text)) return false;
    if (terminalBanNoted) return true;
    terminalBanNoted = true;
    panic('account permanently banned; automation stopped', STOP_HOLD_MAX);
    storeNotice('Account permanently banned: the bot stays stopped until you clear the ban manually.');
    beep('block');
    if (typeof notifyUser === 'function') {
      notifyUser('Nitro Wraith: account banned', 'Nitro Type closed the account. The bot stopped and will not retry.', 'banned');
    }
    return true;
  }

  // The garage queue does not repeat the entire technical text: it reduces it to the category
  // you are looking for at a glance. The detail continues in the tooltip.
  function stopReasonKind(reason) {
    const text = String(reason || '').toLowerCase();
    if (looksTerminalBan(text)) return { label: 'ban', warn: '2' };
    if (/\bdq\b|disqualif/.test(text)) return { label: 'DQ', warn: '2' };
    if (/limit|tope|cap\b|budget|daily/.test(text)) return { label: 'limit', warn: '1' };
    if (/results page/.test(text)) return { label: 'results', warn: '1' };
    return { label: 'manual', warn: '' };
  }

  function stopWaitText(ms) {
    const min = Math.max(0, Math.round(ms / 60000));
    if (min < 1) return 'less than a minute';
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60);
    const m = min % 60;
    return m ? `${h}h ${m}m` : `${h}h`;
  }

  function stopHistoryRead(now = Date.now()) {
    const cutoff = now - STOP_HISTORY_DAYS * 24 * 60 * 60 * 1000;
    try {
      const saved = JSON.parse(localStorage.getItem(STOP_HISTORY) || '[]');
      if (!Array.isArray(saved)) return [];
      const list = saved
        .filter((item) => item && Number.isFinite(Number(item.at)) && Number(item.at) >= cutoff)
        .slice(-STOP_HISTORY_MAX);
      // The window is applied when reading, but it is also written: without this the old
      // entries continued to occupy the limit of 20 until a new stop pushed them out. The
      // cleaning is automatic and silent.
      if (list.length !== saved.length) {
        try {
          localStorage.setItem(STOP_HISTORY, JSON.stringify(list));
        } catch {
          /* storage blocked */
        }
      }
      return list;
    } catch {
      return [];
    }
  }

  function stopHistorySummary(now = Date.now()) {
    const counts = { DQ: 0, limit: 0, manual: 0, ban: 0, results: 0 };
    const list = stopHistoryRead(now);
    for (const item of list) {
      const kind = stopReasonKind(item.reason);
      if (Object.prototype.hasOwnProperty.call(counts, kind.label)) counts[kind.label] += 1;
    }
    return { total: list.length, counts };
  }

  // Notice for the typer panel (the queue does not have a panel): it is left in localStorage
  // and the typer paints it when starting up. It lives above because the typer also uses it
  // when stopping for a DQ streak.
  function storeNotice(text) {
    try {
      localStorage.setItem('ntQueue:notice', JSON.stringify({ text, at: Date.now() }));
    } catch { /* private mode */ }
  }

  // Emergency Stop: Cut the loop and return the keyboard to the game. reason is painted on the
  // status line: the last message must say WHY it stopped, not just that it stopped.
  function panic(reason, holdMs, manual = false) {
    releaseTypingLock();
    clearPauseGuard();
    session.paused = false;
    session.stopAfterRace = false;
    session.stopManual = false;
    session.pauseEndsAt = 0;

    // Stop also ends a break in progress: when you return with A you start running, not waiting
    // for the remaining minutes.
    if (session.breakUntil) {
      session.breakUntil = 0;
      session.microBreak = false;
      saveCounters();
    }
    try {
      localStorage.removeItem(KEYS.paused);
    } catch {
      /* storage blocked */
    }
    // Stop is a state, not a mode: there is nothing to write to disk or keyboard to return. Alt
    // A or the garage starts it running again.
    session.typing = false;
    session.stopped = true;
    releaseTabLease();
    fatigueAt = 0;   // session over: fatigue back to zero
    markStopped(reason || 'stopped', holdMs, manual);

    // Any stop closes the block: it is noted in the log (Alt H) and the notice carries the
    // summary (average, deviation, accuracy and DQ) that previously only appeared when
    // reaching the stop.
    closeTanda(reason);
    const summary = tandaSummary();
    const detail = [reason || 'automation stopped; keyboard handed back to the game', summary]
      .filter(Boolean)
      .join(' · ');
    log(`STOP: ${detail}.`);
    const capped = stopAlertFor(reason, manual);
    if (capped) notifyUser(capped.title, capped.body, capped.tag);
    updatePanel();
  }

  // Control keys. They are handled the same whether they come from the keyboard of this frame
  // or forwarded through the window above: the focus is usually outside the race iframe (the
  // results screen, the page around it), and there the shortcuts did not reach this document:
  // Alt A seemed dead and there was no way to understand why. Returns true if the key was ours.
  function handleHotkey(info) {
    const key = info.key;
    const alt = Boolean(info.altKey);
    const ctrl = Boolean(info.ctrlKey);
    const meta = Boolean(info.metaKey);

    // Escape: stop, available even while typing. Mid-race it does not cut off
    // abruptly (that would be a DQ): it lets the race finish; a second Esc
    // cuts immediately.
    if (key === 'Escape' && !ctrl && !alt && !meta) {
      if (raceIsLive() && !session.stopAfterRace) {
        requestStop();
        return true;
      }

      if (!session.stopped || session.running || session.paused) {
        panic('stopped manually', 0, true);
        return true;
      }
      return false;
    }

    // Alt S: stop without abandoning the current race (same as the button).
    if (alt && info.code === 'KeyS') {
      requestStop();
      return true;
    }

    // Alt R: clear the panel history without touching the localStorage by hand.
    if (alt && info.code === 'KeyR') {
      clearHistory();
      return true;
    }

    // Alt Shift C: the accuracy trend, from zero (the races are not touched).
    if (alt && info.shiftKey && info.code === 'KeyC') {
      resetAccuracyTrend();
      return true;
    }

    // Alt+Shift+1..5: apply a saved preset (Warm-up, Daily, Ranked, Marathon, Low-end).
    if (alt && info.shiftKey) {
      const presetId = typeof presetForShortcut === 'function' ? presetForShortcut(info.code) : '';
      if (presetId) {
        applyPreset(presetId);
        return true;
      }
    }

    // Alt H: closed blocks, in a console table.
    if (alt && info.code === 'KeyH') {
      showTandaLog();
      return true;
    }

    // Alt+Shift+T: cycle the RGB hue speed (0.5x -> 1x -> 2x) and save it.
    if (alt && info.shiftKey && info.code === 'KeyT') {
      cycleRgbSpeed();
      return true;
    }

    // Alt T: cycle the skin without opening TUNE. It also works with focus within the iframe;
    // the storage event brings the change to the garage panel.
    if (alt && info.code === 'KeyT') {
      cycleTheme();
      return true;
    }

    // Alt 1..7: a skin by its place in the TUNE grid, without cycling.
    const digitTheme = alt ? themeForShortcut(info.code) : '';
    if (digitTheme) {
      setTheme(digitTheme);
      return true;
    }

    // Alt M: the mini-HUD in the bottom bar. Full -> compact (WPM, accuracy and clock) ->
    // hidden. It is saved so as not to reappear after reloading.
    if (alt && info.code === 'KeyM') {
      cycleFootMode();
      return true;
    }

    // Alt N: stop (the old "off"). The shortcut is preserved even if NORMAL mode no longer
    // exists: stopping is still the same and there is no dead key.
    if (alt && info.code === 'KeyN') {
      turnOffBot();
      return true;
    }

    // Alt W: cycle the pace profile (soft -> balanced -> fast) and save it,
    // the same path as the TUNE segment buttons.
    if (alt && info.code === 'KeyW') {
      cyclePaceProfile();
      return true;
    }

    // Alt P: pause or resume from anywhere, like the footer button. The top
    // window forwards it, so focus outside the race frame does not make it dead.
    const pauseAction = pauseHotkeyCommand(info, Boolean(session.stopped));
    if (pauseAction) {
      if (pauseAction === 'toggle') setPaused(!session.paused);
      return true;
    }

    if (ctrl || meta) return false;

    // Resume also respects the focus: typing in the chat cannot relaunch the bot.
    const target = info.target;
    if (target && (target.isContentEditable
      || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName || ''))) {
      return false;
    }

    // Only with Alt. The released a/n keys inadvertently turned off the bot: an "n" during the
    // countdown left the race silent and the game disqualified in seconds. Alt A runs again;
    // There is no other mode key.
    if (!alt) return false;
    if (info.code !== 'KeyA') return false;

    resumeAuto();
    return true;
  }

  function onKeyDown(event) {
    if (!handleHotkey(event)) return;
    event.preventDefault();
    event.stopPropagation();
  }

  // The queue of the window above forwards here the keystrokes that occur outside the frame
  // (there is no panel or typer there). Only messages from the window above and from the same
  // origin are accepted: any others are ignored.
  window.addEventListener('message', (event) => {
    if (event.origin !== location.origin) return;
    if (event.source !== window.top && event.source !== window.parent) return;
    const data = event.data;
    if (!data || data.__ntaHotkey !== true) return;
    handleHotkey({ key: data.key, code: data.code, altKey: data.altKey, ctrlKey: data.ctrlKey, metaKey: data.metaKey, shiftKey: data.shiftKey === true });
  });

  /* ==========================================================================
   * 11. MAIN LOOP
   * ========================================================================== */
  let lastAssetClickAt = 0;
  let lastQualifyingClickAt = 0;

  function handleBlockingModal() {
    if (!document.body || hiddenBlocked()) return;

    const text = modalText();
    // The file notice is not always painted inside a `.modal`: if there is no modal visible,
    // the text in the frame is looked at. This function is only called while waiting for the
    // app (non-race frame), so the body sweep falls right where it is needed.
    const frameText = text || (document.body ? document.body.innerText : '');

    // Qualifying race for a new account: the race screen first asks to start
    // the test race, and after it the summary card offers "Keep Racing".
    const qualifying = qualifyingScreenKind(frameText);
    if (qualifying) {
      const now = Date.now();
      if (now - lastQualifyingClickAt < CONFIG.queue.actionCooldownMs * 2) return;
      lastQualifyingClickAt = now;
      if (qualifying === 'start') {
        if (clickByText(['start the race!'])) log('Qualifying race: pressing "Start the Race!".');
      } else {
        if (clickByText(['keep racing'])) log('Qualifying race result: pressing "Keep Racing".');
      }
      return;
    }

    // The race server closed the connection. The notice brings its own output ("Go To Your
    // Garage"); that is taken and not "Try Again", because the game bundle connects that button
    // to window.__reloadPage(window): reloads the page instead of reconnecting to the site and
    // removes the state of the panel. The queue takes the entire page to the garage.
    if (looksLikeConnectionError(frameText)) {
      const now = Date.now();
      if (now - lastConnExitAt < CONFIG.queue.actionCooldownMs * 2) return;
      lastConnExitAt = now;
      // The guard takes up to 1 s to mark the notice; the race loop should not keep
      // typing into the dead app in the meantime.
      connErrorSeenAt = now;
      log('Lost the connection to the race server: taking the game\'s way out (garage).');
      clickByText(['go to your garage', 'go to garage', 'view garage', 'your garage', 'garage']);
      notifyTopNeedGarage();
      return;
    }

    // Game files not loading: the game's own warning ("Problem Loading Game Files / A required
    // game file failed to load") brings up its output, "Go To Your Garage". Without recognizing
    // it, the frame would remain dead and we would have to wait for the guard, minutes later,
    // to reload the page; the game button solves it in one click and without losing the state
    // of the panel.
    if (/game file failed to load|problem loading game files/i.test(frameText)) {
      const now = Date.now();
      if (now - lastAssetClickAt < CONFIG.queue.actionCooldownMs * 2) return;
      lastAssetClickAt = now;
      if (clickByText(['go to your garage', 'go to garage', 'view garage', 'your garage', 'garage', 'try again'])) {
        log('The game could not load its files: taking the way out it offers (garage).');
      }
      // If this runs within the frame of the race, clicking there only navigates the frame. The
      // window above is notified to take the entire page to the garage, which is what a human
      // does.
      try {
        if (window.top && window.top !== window) {
          window.top.postMessage({ __ntaAssetError: true }, location.origin);
        }
      } catch {
        /* cross-origin frame */
      }
      return;
    }

    // Other race error cards from the live bundle. The session errors need
    // the login page; accuracy, full and join errors leave through the garage
    // like the connection error. Cookies need a person, so the frame asks the
    // top window to leave the dead race instead of waiting for the watchdog.
    const raceError = raceErrorKind(frameText);
    if (raceError === 'session') {
      const now = Date.now();
      if (now - lastConnExitAt < CONFIG.queue.actionCooldownMs * 2) return;
      lastConnExitAt = now;
      log('Race error: the session is not valid; opening the login page.');
      clickByText(['go to your garage', 'go to garage', 'view garage', 'your garage', 'garage']);
      notifyTopNeedLogin();
      return;
    }
    if (raceError === 'accuracy' || raceError === 'full' || raceError === 'join') {
      const now = Date.now();
      if (now - lastConnExitAt < CONFIG.queue.actionCooldownMs * 2) return;
      lastConnExitAt = now;
      log(`Race error (${raceError}): taking the game's way out (garage).`);
      clickByText(['go to your garage', 'go to garage', 'view garage', 'your garage', 'garage']);
      notifyTopNeedGarage(raceError);
      return;
    }
    if (raceError === 'cookies') {
      const now = Date.now();
      if (now - lastConnExitAt < CONFIG.queue.actionCooldownMs * 2) return;
      lastConnExitAt = now;
      log('Race error: cookies are required; the browser blocks them.');
      notifyTopNeedGarage('cookies required');
      return;
    }

    if (!text.includes('currently in a race')) return;

    if (clickByText(['try again', 'go to your garage'])) {
      log('Modal "Currently in a Race": retrying...');
    }
  }

  window.__ntaDebug = window.__ntaDebug || {};
  window.__ntaDebug.qualifyingScreen = () => handleBlockingModal();

  // It keeps the loop alive without sending keys while it is paused.
  async function waitWhilePaused() {
    while (session.paused && !session.stopped) {
      await preciseSleep(200);
    }
  }

  /**
   * Detect whether the browser is throttling timers (a background tab slows
   * setTimeout to about once a second). Measure the real drift of a short timer
   * instead of checking document.hidden: inside the race iframe visibilityState
   * is ALWAYS "hidden", even when the panel is visible and timers are fine.
   * Drift detects exactly what breaks the race, and nothing else.
   */
  async function isThrottled() {
    const start = performance.now();
    await sleep(250);
    return performance.now() - start > 600;
  }

  // Before starting a race, if the timers are slowed down, wait for them to go fine again: a
  // race at 60 WPM with poor accuracy is worse than not running it. Returns true if there was
  // a wait.
  async function backgroundClockHealthy() {
    if (preciseClockKind !== 'worker') return false;
    const started = performance.now();
    await preciseSleep(120);
    return preciseClockKind === 'worker' && performance.now() - started < 900;
  }

  async function waitWhileThrottled() {
    // With the Worker clock the cadence does not depend on the page timers. If the Worker does
    // not respond (CSP, frozen tab or Worker terminated), the wait is still necessary: ​​in the
    // background the normal timers are stopped and the race would exit with DQ. It is not
    // enough that the Worker has been created: it is checked that it answers before opening
    // another hidden race.
    if (backgroundFarm() && pageHidden()) {
      if (await backgroundClockHealthy()) return false;

      log('Background clock unavailable: waiting for the tab.');
      while (!session.stopped && pageHidden()) {
        await sleep(1000);
        if (await backgroundClockHealthy()) return false;
      }
      if (session.stopped) return true;
    }

    if (!(await isThrottled())) return false;

    log('Precise clock unavailable in the background: waiting for the tab.');
    while (!session.stopped) {
      // Precise clock so that, when returning to the tab, the check does not wait for the
      // one-minute clamp.
      await preciseSleep(1000);
      if (!(await isThrottled())) {
        log('Timers healthy again: moving on to the next race.');
        break;
      }
    }
    return true;
  }

  // Real visibility of the tab. It asks the window above because within the run frame
  // document.visibilityState is untrustworthy (it reads "hidden" even though the panel is
  // visible). If the frame was from another source and cannot be read, it is returned
  // "visible": it is better not to block than to wait forever.
  function pageHidden() {
    try {
      const doc = window.top && window.top !== window ? window.top.document : document;
      if (doc && typeof doc.visibilityState === 'string') return doc.visibilityState === 'hidden';
    } catch {
      /* cross-origin frame */
    }
    return false;
  }

  // `navigator.onLine` does not guarantee that the server will respond, but when the browser
  // claims that there is no network there is no point in spending "Race Now" clicks or counting
  // bounces: the session and the server will not respond. Only the negative value is used
  // because a false positive connection should not stop anything.
  function onlineNow() {
    return navigator.onLine !== false;
  }

  async function waitWhileOffline() {
    if (onlineNow()) return false;

    log('No network: holding the next race until the connection returns.');
    while (!session.stopped && !onlineNow()) await preciseSleep(1000);
    if (!session.stopped) log('Network back: the race loop resumes.');
    return true;
  }

  // AFK Farming: the tab can be hidden. The Worker watch maintains the cadence and the tail
  // also beats with it; that is why it does not wait to return to focus. If disabled, the old
  // behavior is preserved.
  function backgroundFarm() {
    return CONFIG.queue.backgroundFarm !== false;
  }

  // Interlock: with strict AFK, a hidden tab does not open races until the keep-alive confirms
  // that it is running. `ready` or `blocked` do not count: a suspended AudioContext does not
  // keep the document alive.
  function afkKeepAliveConfirmed() {
    if (CONFIG.queue.afkRequireKeepAlive !== true) return true;
    if (typeof keepAliveInfo !== 'function') return false;
    try {
      return keepAliveInfo().label === 'on';
    } catch {
      return false;
    }
  }

  // Separated from `hiddenBlocked` to be able to test the decision with hidden=true without
  // depending on the test browser having the page in the background.
  function afkHiddenBlocked(hidden = pageHidden()) {
    if (!hidden) return false;
    return !backgroundFarm() || !afkKeepAliveConfirmed();
  }

  function hiddenBlocked() {
    return afkHiddenBlocked();
  }

  // With backgroundFarm active there is no wait for being hidden. It is only expected if AFK
  // mode is off; There the browser stops the timers and the race would be left without keys (DQ
  // due to inactivity).
  async function waitWhileHidden() {
    if (!pageHidden() || !hiddenBlocked()) return false;

    const strict = backgroundFarm() && CONFIG.queue.afkRequireKeepAlive === true;
    log(strict
      ? 'AFK interlock: hidden tab with no running keep-alive; no new race until it is confirmed or the tab is visible again.'
      : 'Background farming is off: no new race until the tab is visible again.');
    noteFlight('afk-hold', strict ? 'keep-alive not confirmed' : 'background farming off');
    while (!session.stopped && pageHidden() && hiddenBlocked()) await preciseSleep(1000);
    return true;
  }

  // The DQ modal covers the app and there is no race left alive. Without this you had to wait
  // for the 25 s nudge (CONFIG.idleNudgeMs) to play again.
  let lastDqClickAt = 0;

  function siteBlockedUntil() {
    return Number(disk.get(DQ_BLOCK_UNTIL, 0)) || 0;
  }

  // The blocking warning can appear within the iframe of the race. The guard in the window
  // above does not see it, so the blockade has to be written from here as well. If the queue
  // has already noted it, it is not escalated twice: it is only copied to the session so that
  // no path opens another race.
  function rememberFrameDqBlock() {
    let until = siteBlockedUntil();
    if (until <= Date.now()) {
      const stage = Math.max(0, Number(disk.get(DQ_BLOCK_STAGE, 0)) || 0);
      const ms = dqBlockWaitMs(stage);
      until = Date.now() + ms;
      disk.set(DQ_BLOCK_STAGE, String(Math.min(stage + 1, DQ_BLOCK_STAGE_MAX)));
      disk.set(DQ_BLOCK_UNTIL, String(until));
      log(`The site blocked the account for too many disqualifications: no race for ${Math.round(ms / 60000)} min.`);
      beep('block');
      if (typeof notifyUser === 'function') {
        notifyUser('Nitro Wraith: site block', `Too many disqualifications; waiting ${Math.round(ms / 60000)} min before racing again.`, 'site-block');
      }
      noteFlight('site-block', `${Math.round(ms / 60000)} min`);
    }
    session.breakUntil = Math.max(session.breakUntil, until);
    saveCounters();
    updatePanel();
    return until;
  }

  function recoverFromDqModal() {
    if (!document.body) return false;
    const text = modalText();
    if (!looksDisqualified(text)) return false;

    // If the user stopped the bot, Race Again is not pressed for it: it was just what kept
    // opening races after a disqualification. The prompt stays still until resumed by hand (Alt
    // A / Resume).
    if (session.stopped) return true;

    // The streak penalty is not closed or retried: each attempt spends another turn than the
    // site counts. The notice is left still and the wait is saved where the queue and the
    // racing loop read it.
    if (looksDqBlocked(text)) {
      dqBlockedNoted = true;
      const until = siteBlockedUntil();
      if (!until || until > Date.now()) {
        rememberFrameDqBlock();
        return true;
      }

      // The wait has already expired and the notice is still displayed: it exits through the
      // garage. "Race Again" is not even touched here: the next attempt is made by the queue
      // with its delay, not this old modal.
      if (clickByText(['go to your garage', 'go to garage', 'view garage', 'your garage', 'garage'])) {
        notifyTopNeedGarage('disqualification block screen');
      }
      return true;
    }

    // With AFK farming active the background modal is also closed; If it is off, it is left and
    // comes back into focus.
    if (hiddenBlocked()) return true;

    const now = Date.now();
    if (now - lastDqClickAt < CONFIG.queue.actionCooldownMs) return true;
    lastDqClickAt = now;
    log('Disqualification modal: going to the garage, not to Try Again.');

    // The garage goes FIRST. "Try Again" is sometimes disabled and, above all, reopens a race
    // from the same modal; The garage is always there and let the queue open the next one with
    // Race Now. The actual label can be "Garage", "Go To Garage" or "Go To Your Garage".
    if (clickByText(['go to your garage', 'go to garage', 'view garage', 'your garage', 'garage'])) {
      // Beware: within the frame, that button navigates the FRAME and would leave a garage
      // embedded in /race. The window above is notified to navigate the entire page, as a human
      // would do.
      notifyTopNeedGarage('disqualification screen');
      return true;
    }

    // Only if the modal does not offer garage is the retry output used.
    if (clickByText(['try again', 'race again', 'play again', 'next race'])) return true;
    return true;
  }

  // The connection to the race server was closed mid-race. The modal covers the app and the
  // keys no longer reach; The clock and characters in this instance no longer describe what
  // happened on the server, so the race is not recorded. The exit offered by the game (garage)
  // is taken and the window above is notified to navigate the entire page. "Try Again" is not
  // used: the bundle connects it to __reloadPage, not a reconnect.
  function abandonRaceForConnectionError() {
    session.typing = false;

    const now = Date.now();
    if (now - lastConnExitAt < CONFIG.queue.actionCooldownMs * 2) return false;
    lastConnExitAt = now;

    log('Lost the connection to the race server: this race is not counted; going back to the garage.');
    clickByText(['go to your garage', 'go to garage', 'view garage', 'your garage', 'garage']);
    notifyTopNeedGarage();
    return false;
  }

  // A CAPTCHA in the game covers the race and causes the keys to be ignored: it is exactly the
  // symptom that the loop confused with "the race stopped accepting input", and closed it,
  // giving the race as lost. The phrase is from the bundle and lives in the document that
  // paints the notice (the frame), so it is searched here and the window above is notified,
  // which is the one that can pause the queue and - more importantly - stop reloading while you
  // solve it.
  function captchaOnScreen() {
    if (/captcha is not resolved/i.test(modalText())) return true;
    const body = document.body ? document.body.innerText : '';
    return /captcha is not resolved/i.test(body);
  }

  let captchaNotifiedAt = 0;

  async function waitForCaptchaSolved() {
    if (Date.now() - captchaNotifiedAt > 30000) {
      captchaNotifiedAt = Date.now();
      try {
        if (window.top && window.top !== window) {
          window.top.postMessage({ __ntaCaptcha: true }, location.origin);
        }
      } catch {
        /* cross-origin frame */
      }
    }

    log('CAPTCHA on the race screen: waiting for you to solve it before touching the race.');
    const deadline = Date.now() + CONFIG.captchaHoldMs;

    while (!session.stopped && Date.now() < deadline) {
      await preciseSleep(1500);
      // When it is solved, the game paints "Validated! Play on." with your Continue.
      clickCaptchaContinue(document);
      if (!captchaOnScreen()) {
        log('CAPTCHA solved; back to the race.');
        return true;
      }
    }

    return false;
  }

  // Notice to the window above: "this needs real browsing." Capped, because the modal remains
  // on the screen until the page leaves.
  let lastNeedGarageAt = 0;
  function notifyTopNeedGarage(reason) {
    try {
      if (!window.top || window.top === window) return false;
      const now = Date.now();
      if (now - lastNeedGarageAt < 5000) return true;
      lastNeedGarageAt = now;
      window.top.postMessage({ __ntaNeedGarage: true, reason: String(reason || '') }, location.origin);
      return true;
    } catch {
      return false;
    }
  }

  // And if this document ended up in /login, the session died for the frame: the game will not
  // appear here and the login screen is not resolved from within. Same channel, third reason:
  // the queue takes the entire window to /login, where it already knows to retry SSO, instead
  // of letting the guard reload after 4 minutes or the typer waiting for a race that does not
  // exist.
  let lastNeedLoginAt = 0;
  function notifyTopNeedLogin() {
    try {
      if (!window.top || window.top === window) return;
      const now = Date.now();
      if (now - lastNeedLoginAt < 10000) return;
      lastNeedLoginAt = now;
      window.top.postMessage({ __ntaNeedLogin: true }, location.origin);
    } catch {
      /* cross-origin frame */
    }
  }

  // The DQ modal lives in the window above (it is closed by the queue). If that window does not
  // have a live queue (newly updated script, open tab before installing it), the typer would
  // remain "waiting" forever with the modal in front of it and without saying why. Same origin:
  // it is also closed from the race frame; If the frame is from another source, it
  // is ignored and the queue remains the only one that touches it. This closure is the last
  // resort, not the first: the queue has its own human respite (3-9 s) and is the one that must
  // press. Here you wait a few seconds so as not to get ahead of yourself; if the queue is
  // alive, the modal will no longer be there.
  const DQ_TOP_GRACE_MS = 7000;
  let dqTopSeenAt = 0;

  function closeDqModalInTopFrame() {
    let topDoc = null;
    try {
      topDoc = window.top && window.top !== window ? window.top.document : null;
    } catch {
      return false;   // cross-origin: must not (and cannot) be touched
    }
    if (!topDoc || !topDoc.body) return false;
    if (!looksDisqualified(modalText(topDoc))) {
      dqTopSeenAt = 0;
      return false;
    }

    // With AFK farming active it is also played in the background; If it is off, the breather
    // starts when you return, not during the absence.
    if (hiddenBlocked()) {
      dqTopSeenAt = 0;
      return true;
    }

    // The modal was seen: the queue is given margin before we touch it.
    if (!dqTopSeenAt) dqTopSeenAt = Date.now();
    if (Date.now() - dqTopSeenAt < DQ_TOP_GRACE_MS) return true;

    // Respirator longer than the queue: if the first click does not navigate (dead button),
    // retrying every 3 s from here seemed like a metronome.
    const now = Date.now();
    if (now - lastDqClickAt < CONFIG.queue.actionCooldownMs * 2) return true;
    lastDqClickAt = now;
    log('Disqualification modal around the race: closing it through the garage.');

    const view = topDoc.defaultView;
    const buttons = [...topDoc.querySelectorAll('button, a, [role="button"]')].filter((el) => {
      const label = normalize(el.textContent);
      if (!label || !/garage|race again|play again|next race/.test(label)) return false;
      if (el.disabled || el.getAttribute('aria-disabled') === 'true') return false;
      const rect = el.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return false;
      const style = view ? view.getComputedStyle(el) : null;
      return !style || (style.display !== 'none' && style.visibility !== 'hidden');
    });

    // Garage before Race Again: DQ's modal must exit through the garage.
    const target = buttons.find((el) => /garage/.test(normalize(el.textContent))) || buttons[0];
    if (!target) return false;
    target.click();
    return true;
  }

  async function waitForApp(timeoutMs = 0) {
    const deadline = timeoutMs > 0 ? Date.now() + timeoutMs : 0;
    let announced = false;
    let lastModalCheck = 0;
    let lastNudge = Date.now();
    let lockWaitAt = 0;

    while (!session.stopped) {
      // The Web Lock is only held while this instance can write. If the lease changes to another
      // tab, it is released here; If it is not available and the turn is this one, it is
      // requested before continuing to wait for the screen.
      if (standbyActive()) {
        if (typingLockHeld) releaseTypingLock();
      } else if (!typingLockHeld && !(await acquireTypingLock())) {
        if (!lockWaitAt) lockWaitAt = Date.now();
        // If there is already a race on the screen and the lock is still on a tab that does not
        // write, waiting indefinitely leaves the race without keys. It is recovered only when
        // the app already exists; Before opening race, the lock of the other tab is not
        // touched.
        if (findTypingApp() && Date.now() - lockWaitAt >= 3000) {
          log('Waiting for the race screen: the typing lock is stale; taking it back.');
          if (await acquireTypingLock({ steal: true })) {
            lockWaitAt = 0;
            continue;
          }
        }
        await preciseSleep(CONFIG.pollMs);
        continue;
      }
      lockWaitAt = 0;

      const app = findTypingApp();
      if (app) return app;
      if (deadline && Date.now() >= deadline) {
        releaseTypingLock();
        return null;
      }

      if (!announced) {
        log('Waiting for the race screen...');
        announced = true;
      }

      // If the path changes to /login without reloading (SPA), boot() does not run again: it is
      // notified from here, which is the only live heartbeat of the framework.
      if (location.pathname.startsWith('/login')) {
        notifyTopNeedLogin();
        await preciseSleep(CONFIG.pollMs);
        continue;
      }

      if (Date.now() - lastModalCheck > 2000) {
        lastModalCheck = Date.now();
        if (!recoverFromDqModal() && !closeDqModalInTopFrame()) handleBlockingModal();
      }

      // Streak penalty: nothing is pressed for the duration. Without this, the 25 s push looked
      // for a race button behind the notice and the garage reopened a race in full blocking.
      if (siteBlockedUntil() > Date.now()) {
        await preciseSleep(CONFIG.pollMs);
        continue;
      }

      // Without a race on the screen for a while (long rest, reload, modal): the interface is
      // pushed. Before this would wait forever and you had to refresh it by hand.
      if (!hiddenBlocked() && siteBlockedUntil() <= Date.now() && Date.now() - lastNudge > CONFIG.idleNudgeMs) {
        lastNudge = Date.now();
        if (clickByText(['race now', 'race again', 'play again', 'next race'])) {
          log('No race on screen: pressing "Race Now".');
        }
      }

      await preciseSleep(CONFIG.pollMs);
    }
    return null;
  }

  // Try typing the next correct character until the race accepts input. Avoid typing delay
  // during the countdown.
  async function waitForRaceStart(app) {
    if (!hasAccountRead()) {
      if (!startBlockLoggedAt) {
        startBlockLoggedAt = Date.now();
        log('No race started: the account was not read, so there is no target. See the Account row for the reason.');
      }
      return null;
    }
    const deadline = Date.now() + CONFIG.maxWaitStartMs;
    let previousAttemptAt = 0;
    let lastIndex = -1;
    let lastProgressAt = Date.now();
    let lockWaitAt = 0;
    let finishedContent = null;
    let finishedAt = 0;
    let closedContent = null;

    while (!session.stopped && Date.now() < deadline) {
      await waitWhilePaused();
      if (session.stopped) break;
      // The sticker goes before the first key. It retries while the sticker bar
      // mounts, and the session flag stops a second send in this race.
      if (!session.typing && session.chars === 0) countdownSticker();

      // The connection prompt may appear during the countdown. Without this, keys were still
      // being tried for maxWaitStartMs (3 min) in an app that was already dead behind the
      // modal.
      if (connErrorSeenAt && Date.now() - connErrorSeenAt < CONFIG.queue.connectionFreshMs) {
        abandonRaceForConnectionError();
        return false;
      }

      // React can trace the component during the countdown: the old reference no longer
      // receives keys and the loop stayed up to 3 min (maxWaitStartMs) sending them to the
      // void. It is located again before writing, which is the same thing that the race loop
      // already does.
      const live = findTypingApp();
      if (live && live !== app) app = live;

      const content = getContent(app);
      const index = getIndex(app);

      if (!content || index < 0) {
        await preciseSleep(CONFIG.pollMs);
        continue;
      }

      if (index > lastIndex) {
        lastIndex = index;
        lastProgressAt = Date.now();
        session.lastAcceptedAt = Date.now();
      }

      // another instance is writing: not even the polling key is sent here. If the race has not
      // advanced for too long, that instance is not doing its job: the turn is recovered before the
      // DQ server due to inactivity.
      if (standbyActive()) {
        if (typingLockHeld) releaseTypingLock();
        if (Date.now() - lastProgressAt >= CONFIG.guard.standbyRescueMs) {
          takeTypingTurn('the other copy is not starting the race');
          lastProgressAt = Date.now();
        }
        await preciseSleep(400);
        continue;
      }

      // The poll key is also a key: it does not exit without the Web Lock. If another tab has
      // it, it waits instead of writing at the same time. If the app is already on the screen
      // and the lock does not return, it is recovered so as not to leave the countdown without
      // keys.
      if (!typingLockHeld && !(await acquireTypingLock())) {
        if (!lockWaitAt) lockWaitAt = Date.now();
        if (findTypingApp() && Date.now() - lockWaitAt >= 3000) {
          log('The typing lock did not come back during the countdown; taking it back.');
          if (await acquireTypingLock({ steal: true })) {
            lockWaitAt = 0;
            continue;
          }
        }
        if (Date.now() - lastTypingLockNoteAt > 10000) {
          lastTypingLockNoteAt = Date.now();
          log('Waiting for the typing lock; no keys are sent from this tab.');
        }
        await preciseSleep(300);
        continue;
      }
      lockWaitAt = 0;

      // An app already at the end of its lesson is a finished race (the results
      // screen still mounted or another copy typed it), not a race waiting for
      // keys. Returning true here skipped the session init and entered the loop
      // with stale state. Wait briefly for a remount; if the screen stays
      // finished, close it through finishRace (which presses Race Again) and
      // keep waiting for the new race to initialize the session.
      if (index >= content.length) {
        if (closedContent === content) return false;
        if (finishedContent !== content) {
          finishedContent = content;
          finishedAt = Date.now();
          if (Date.now() - finishedScreenLoggedAt > 30000) {
            finishedScreenLoggedAt = Date.now();
            log('The race screen is already finished; waiting for a new race.');
          }
        }
        if (Date.now() - finishedAt < CONFIG.remountGraceMs) {
          await preciseSleep(CONFIG.pollMs);
          continue;
        }
        closedContent = content;
        finishedContent = null;
        finishedAt = 0;
        if (!(await finishRace(app))) return false;
        resetRaceState();
        lastIndex = -1;
        previousAttemptAt = 0;
        continue;
      }
      finishedContent = null;
      finishedAt = 0;
      closedContent = null;

      const attemptAt = Date.now();

      // Polling with return: if the key did not come out (dead component), the index that
      // advances later is not worth this instance.
      const probed = press(app, content[index]);

      if (probed && await waitForIndexChange(app, index, CONFIG.probeMs)) {
        // Nitro Type clocks from when the traffic light goes out. The key is only accepted from
        // that moment, so the change fell between the previous attempt and this one: the
        // midpoint is the best estimate and makes the panel mark the same as the game at the
        // end.
        const bracket = previousAttemptAt ? attemptAt - previousAttemptAt : CONFIG.probeMs;
        const estimate = attemptAt - clamp(bracket / 2, 0, CONFIG.startLagMaxMs);
        // The site owns the clock: startStamp opens when its lights go out. Use it
        // instead of guessing from the first accepted key, which made the panel's
        // WPM and the site's HUD disagree whenever the first key was late.
        const raceState = typeof findRaceState === 'function' ? findRaceState() : null;
        const siteStart = Number(raceState && raceState.startStamp);
        if (Number.isFinite(siteStart) && siteStart > 0
          && siteStart <= attemptAt + 1000 && attemptAt - siteStart <= 30000) {
          session.startedAt = siteStart;
          session.siteStartStamp = siteStart;
          session.siteClockOffsetMs = Math.round(estimate - siteStart);
          session.clockDone = true;
          if (Math.abs(session.siteClockOffsetMs) >= 500) {
            log(`Race clock: site lights at ${new Date(siteStart).toLocaleTimeString()}, engine estimate was off by ${Math.round(session.siteClockOffsetMs / 1000)} s; using the site clock.`);
          }
        } else {
          session.startedAt = estimate;
        }
        // The final site result asked for a different delay: start this race
        // with it, not mid-race where it would be a visible step.
        const pendingScale = Number(session.pendingSiteDelayScale);
        if (Number.isFinite(pendingScale) && pendingScale > 0
          && Math.abs(pendingScale - Number(session.siteDelayScale || 1)) > 0.005) {
          session.siteDelayScale = pendingScale;
          session.pendingSiteDelayScale = 0;
          log(`Site pace correction active: delay x${Math.round(pendingScale * 100)}% (the site result, not the engine estimate, set it).`);
        }
        // Cycle measured from the start of the previous race: it is the basis of the estimate
        // of what remains of the block.
        noteRaceStart(session.startedAt);
        session.sentKeys = 1;
        session.acceptedKeys = 1;
        session.chars++;
        session.correct++;
        noteKeystroke(true);
        session.total = content.length;
        session.pos = index + 1;
        // From where this race is counted: the guard measures with this, not with the absolute
        // index of the lesson.
        session.startIndex = index;
        session.lastLogAt = session.startedAt;
        session.lastKeyAt = Date.now();
        session.lastAcceptedAt = Date.now();
        session.typing = true;
        // A race never reads the account: the pair is fixed before the first
        // race of the session, so the tab stays on /race.
        // Variation by race, drawn here: the block maintains its objective and this race is a
        // little faster or slower than the previous one.
        const race = rollRaceDrift();
        const rampStep = Math.min(session.races + 1, Math.max(1, CONFIG.calibration.rampRaces));
        log(`Race started. Target: ${race.wpm} WPM, accuracy ${CONFIG.accuracy.min}-${CONFIG.accuracy.max}% (race ${accInt(race.accuracy)}%; session ${sessionTargetWpm()} WPM, ramp ${rampStep}/${CONFIG.calibration.rampRaces}, drift ${race.wpmDrift >= 0 ? '+' : ''}${race.wpmDrift})`);
        return true;
      }

      previousAttemptAt = attemptAt;
      await preciseSleep(250);
    }
    return false;
  }

  // The game enters another race from the results in TWO ways: the "Race Again" button and a
  // global Enter listener. They are independent, so when the button is still on the screen but
  // no longer responds (a layer on top, a half-assembling) Enter can continue opening the race.
  // It is dispatched on `document`: it does not write to an input even if there is one with
  // focus.
  function pressNextRaceKey() {
    document.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Enter',
      code: 'Enter',
      bubbles: true,
      cancelable: true,
    }));
  }

  function clickNextRace() {
    if (siteBlockedUntil() > Date.now()) return false;
    if (clickByText(['race again', 'play again', 'next race', 'keep racing'])) return true;

    // Without a button to press, there is the other path.
    pressNextRaceKey();
    return false;
  }

  async function waitForNewRace(previousContent, timeoutMs) {
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
      const app = findTypingApp();
      if (app) {
        const content = getContent(app);
        if (content && content !== previousContent) return true;
      }
      // Precise clock: in the background the normal setTimeout is clamped to 1 s and this 3 s
      // wait was left without useful checks.
      await preciseSleep(100);
    }
    return false;
  }

  /**
   * Break between races. Wait BEFORE clicking "Race Again": it is the only
   * point in the loop with no race in progress, so no key is lost and the
   * scoreboard is never left half done.
   * @returns {Promise<boolean>} true when a break was taken.
   */
  async function takeBreakIfDue() {
    // finishRace already keeps the race counters, so this only decides whether
    // it is time to rest. A stop limit is checked here so a break is not opened
    // just before stopping; the loop checks limitReached() on return.
    if (limitReached()) return false;

    const { breaks } = CONFIG;
    if (!breaks.enabled) return false;

    const microIndex = microBreakIndex(session, breaks, Date.now());
    if (microIndex >= 0) {
      const total = Math.max(1000, Number(breaks.microMs) || 60000);
      const atMin = Number(breaks.microAtMin[microIndex]) || 0;
      session.microBreaksTaken = microIndex + 1;
      session.microBreak = true;
      session.breakUntil = Date.now() + total;
      session.breaksTaken++;
      saveCounters();
      log(`Micro break of ${Math.round(total / 1000)} s after ${atMin} min of racing.`);
      updatePanel();
      while (!session.stopped && Date.now() < session.breakUntil) {
        await waitWhilePaused();
        await preciseSleep(250);
      }
      session.breakUntil = 0;
      session.microBreak = false;
      saveCounters();
      if (!session.stopped) {
        log('Micro break over; next race.');
        beep('resume');
      }
      updatePanel();
      return true;
    }

    if (!session.blockTarget) {
      session.blockTarget = randInt(breaks.afterRaces[0], breaks.afterRaces[1]);
    }
    if (session.blockRaces < session.blockTarget) return false;

    const long = Math.random() < breaks.longChance;
    const [min, max] = long ? breaks.longMs : breaks.shortMs;
    const total = randInt(min, max);

    session.blockRaces = 0;
    session.blockTarget = randInt(breaks.afterRaces[0], breaks.afterRaces[1]);
    session.breakUntil = Date.now() + total;
    session.breaksTaken++;
    saveCounters();

    log(`Break of ${Math.round(total / 1000)} s (${long ? 'long' : 'short'}) after ${session.races} races.`);
    updatePanel();

    while (!session.stopped && Date.now() < session.breakUntil) {
      await waitWhilePaused();
      // Precise clock: with the hidden tab, a normal timer takes up to a minute to wake up and
      // the break was extended too long.
      await preciseSleep(250);
    }

    session.breakUntil = 0;
    saveCounters();
    // If you have stopped during the break, the last warning is the PANIC.
    if (!session.stopped) {
      log('Break over; next race.');
      beep('resume');
    }
    updatePanel();
    return true;
  }

  // A break that was in progress when the app reloaded is resumed here: the loop cannot open
  // the race until it ends.
  async function waitWhileSiteBlocked() {
    let until = siteBlockedUntil();
    if (until <= Date.now()) return false;

    session.breakUntil = Math.max(session.breakUntil, until);
    saveCounters();
    log(`Site block: waiting ${Math.max(1, Math.round((until - Date.now()) / 60000))} min before opening another race.`);
    updatePanel();

    while (!session.stopped) {
      await waitWhilePaused();
      until = siteBlockedUntil();
      if (until <= Date.now()) break;
      session.breakUntil = Math.max(session.breakUntil, until);
      await preciseSleep(1000);
    }

    if (!session.stopped) {
      session.breakUntil = 0;
      saveCounters();
      updatePanel();
    }
    return true;
  }

  async function waitWhileBreaking() {
    if (session.breakUntil <= Date.now()) return false;

    log('Break in progress; waiting before opening the next race.');
    updatePanel();

    while (!session.stopped && Date.now() < session.breakUntil) {
      await waitWhilePaused();
      // Precise clock: with the hidden tab, a normal timer takes up to a minute to wake up and
      // the rest lasted too long.
      await preciseSleep(250);
    }

    session.breakUntil = 0;
    saveCounters();
    updatePanel();
    return true;
  }

  /**
   * Pace self-calibration. Neither simulation nor fixed constants can model the
   * real start gap or each lesson's mix of pauses: in the game, races averaged
   * 5.7% below target. When that happens the factor corrects itself; it moves
   * slowly (35% of the error) and is capped at +/-10% so it does not chase the
   * variance of one race, which is several points from 520-1200 ms pauses.
   */
  // Unique autocalibration formula: `base` is the trim before the race, `achieved` is the WPM
  // that is corrected (model at closing, official if it has already arrived) and `target` is
  // the objective of THAT race. The current one is not valid: the queue advances the series
  // when closing, so when the packet arrives it is already the next one.
  function trimFor(achieved, base, target = raceWpm()) {
    if (!Number.isFinite(achieved) || achieved <= 0) return base;
    if (!Number.isFinite(target) || target <= 0) return base;
    // trim multiplies the DELAY (see baseDelay), so a small trim types faster:
    // the game ceiling is respected with a FLOOR, not with a ceiling. It was
    // backwards - the high trim was limited, which only slows down - and the
    // fixed 0.9 floor let plans run up to 11% above target: with a 115 target
    // and a 120 ceiling, almost 128 WPM, which is what the governor had to stop
    // in live race after race.
    // A win-boosted race can finish after its challenge completes, when
    // paceCap() is back at the normal band. The race target is the cap that
    // applied to that race, so the trim never jumps up to slow normal races.
    const minTrim = Math.max(0.9, target / Math.max(paceCap(), target));
    return clamp(base * Math.pow(achieved / target, 0.35), minTrim, 1.1);
  }

  function autocalibrate(row = null) {
    // Each closure points its own calibration or none: the one from the previous run can no
    // longer receive a packet that arrives late.
    session.trimAt = 0;
    if (session.correct < 100) return;   // cut race: not enough sample

    const achieved = wpmNow();
    if (!achieved) return;

    // If the line already has the official packet (it arrived before closing), that is used:
    // the calibration follows the game clock, not the model clock.
    // Site values win over the engine clock: the HUD/result is what the game
    // measured, and the official packet carries the final result.
    const official = row ? Number(row.siteWpm ?? row.serverWpm) : NaN;
    const sample = Number.isFinite(official) && official > 0 ? official : achieved;

    const base = session.trim;
    // The race row is written before the session counter moves, so its target
    // is the one this race was typed against. Reading raceWpm() here would
    // correct the trim against the next ramp step.
    const target = raceTargetFromRow(row, raceWpm());
    const next = trimFor(sample, base, target);
    if (Math.abs(next - base) >= 0.002) {
      session.trim = next;
      try {
        localStorage.setItem(KEYS.trim, String(next));
      } catch {
        /* storage full or blocked */
      }
    }
    if (row) {
      // The trim already applied is noted: the snapshot and the memory cannot tell different
      // things if the page is reloaded right after.
      session.trimAt = Number(row.at) || 0;
      session.trimBase = base;
      session.trimApplied = session.trim;
      session.trimTarget = target;
      // The snapshot of the block saves the pending calibration: the packet can arrive after the
      // reload that makes the queue between races.
      saveCounters();
    }
  }

  /**
   * Close the race and prepare the next one.
   * @returns {Promise<boolean>} true when there is a new race.
   */
  // A DQ cannot be undone (it is decided by the server), but you can keep track: after 5 in a
  // row Nitro Type blocks the account for a few minutes, so the second time it stops the bot
  // instead of chaining. Pure AFK Keeper Decision: A DQ counts as a consequence of the freeze
  // only if AFK was active and the last freeze is recent. It is exposed in debug to test the
  // decision without creating a real DQ.
  function afkFreezeGuardDecision(now = Date.now()) {
    const freeze = typeof refreshAfkFreezeStats === 'function' ? refreshAfkFreezeStats() : afkFreezeStats;
    const recent = Boolean(freeze && freeze.lastAt && now - freeze.lastAt < 15 * 60000);
    return {
      tripped: CONFIG.queue.afkFreezeGuard !== false && CONFIG.queue.backgroundFarm === true && recent,
      recent,
      minutes: recent ? Math.round((now - freeze.lastAt) / 60000) : null,
    };
  }

  function noteDisqualification() {
    session.dqStreak++;
    session.dqCount++;
    saveCounters();
    // The clean streak of the day returns to zero and is saved when it was: the summary of the
    // day shows it to know if the pace is holding today.
    todayBump({ dq: 1, resetClean: true, dqAt: Date.now() });
    log(`Disqualification #${session.dqStreak} in a row; not recorded in the history.`);
    noteFlight('dq', `#${session.dqStreak} in a row`);
    if (typeof notifyUser === 'function') {
      notifyUser('Nitro Wraith: disqualification', `Race disqualified (${session.dqStreak} in a row).`, 'dq');
    }

    // Freeze -> DQ correlation: if the freeze counter moved recently and AFK was open, this DQ
    // is the signal to stop blind farming.
    const afkGuard = afkFreezeGuardDecision();
    if (afkGuard.tripped) {
      const text = `AFK safety guard: a disqualification followed a freeze (${afkGuard.minutes} min ago). AFK farming was turned off; keep-alive is left as it was.`;
      if (typeof setBackgroundFarm === 'function') setBackgroundFarm(false);
      storeNotice(text);
      noteFlight('afk-guard', text);
      log(text);
      if (typeof notifyUser === 'function') notifyUser('Nitro Wraith: AFK safety guard', text, 'afk-guard');
    }

    // The fourth time it stops: the fifth time is the blocking of the site. Two or three DQs in
    // a row stop long enough for something to be fixed (assets, session, an open race without
    // hands), but the fifth is not played.
    if (session.dqStreak >= CONFIG.dqStopStreak) {
      storeNotice(`Stopped after ${session.dqStreak} disqualifications in a row, before the site blocks the account. Press Alt+A to restart.`);
      beep('block');
      if (typeof notifyUser === 'function') {
        notifyUser('Nitro Wraith: queue stopped', `Stopped after ${session.dqStreak} disqualifications in a row. Press Alt+A to restart.`, 'dq-stop');
      }
      // Six hours of retention: if the stop was 10 minutes, the garage would reopen the race on
      // its own and the fifth DQ would arrive the same. Only one action from you (MODE / Alt A)
      // undoes it.
      panic('DQ streak: stopped before the site block (5 in a row)', 6 * 3600000);
      return;
    }

    if (session.dqStreak >= CONFIG.dqStreakLimit) {
      const ms = session.dqStreak >= 3
        ? humanDelay(CONFIG.dqBreak3Ms)
        : humanDelay(CONFIG.dqBreakMs);
      session.breakUntil = Math.max(session.breakUntil, Date.now() + ms);
      saveCounters();
      log(`DQ streak ${session.dqStreak}: stepping away for ${Math.round(ms / 1000)} s; the bot resumes by itself.`);
      beep('break');
    }

    // And the following races come out more slowly: no one who has just lost one returns to the
    // same cadence in the next race.
    session.carefulRaces = Math.max(session.carefulRaces, 2);
    updatePanel();
  }

