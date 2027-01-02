
  /* ==========================================================================
   * 5. STATE
   * ========================================================================== */
  // The old relative clock ignored about 30 ms per key, so a trim learned by
  // that clock overcorrects the fixed one. Drop it once, then let the next race
  // write a fresh correction.
  const TRIM_CLOCK_FIX = 'ntQueue:trimClockFix';
  function trimAfterClockFix() {
    if (disk.get(TRIM_CLOCK_FIX)) {
      return clamp(parseFloat(disk.get(KEYS.trim)) || 1, 0.9, 1.1);
    }
    disk.remove(KEYS.trim);
    disk.set(TRIM_CLOCK_FIX, '1');
    return 1;
  }

  const session = {
    // Fixed: there is no other mode. Any old value left on disk is ignored,
    // and nothing writes it again.
    mode: MODE,
    // Fixed: there is no alternate pace to restore (5.0.0).
    pace: PACE_LEGIT,
    running: false,
    stopped: false,
    paused: false,
    stopAfterRace: false, // stop requested in a race: finish before stopping
    stopManual: false,    // the user requested the stop, not the guard
    capLogged: false,     // governor trim already logged in this race
    capMaxWait: 0,        // largest governor hold in the race (diagnostics)
    capDebt: 0,           // largest UNTRIMMED debt: above capMaxWait the ceiling escaped
    pauseEndsAt: 0,       // end of the in-race pause (panel countdown)
    typing: false,
    chars: 0,
    pos: 0,              // accepted letters in the race (React index)
    total: 0,            // lesson letters: used by the progress bar
    correct: 0,
    startedAt: 0,
    endedAt: 0,          // frozen when the race closes: the clock stops
    lastErrorAt: 0,
    cleanStreak: 0,      // correct keys in a row this race
    cleanBest: 0,        // best streak of the run (survives the race reset)
    streakPulseAt: 0,    // last 25-clean milestone: the panel celebrates it once
    missStreak: 0,       // wrong keys in a row this race
    missWorst: 0,        // worst wrong-key run of the race
    missKeys: {},        // expected keys missed this race (trouble-key heatmap)
    keyCounts: {},       // expected keys sent this race (trouble-key heatmap)
    lastLogAt: 0,
    lastKeyAt: 0,        // last key sent (even if the game rejects it)
    lastAcceptedAt: 0,   // last key the game counted: the one that avoids a DQ
    liveRound: false,    // this loop is inside a race, not on results
    // Race clock state; resetRaceState clears it, but updatePanel may paint
    // first and must not find undefined.
    clockSamples: [],
    clockDone: false,
    clockShiftAt: 0,     // last adjustment of startedAt (the governor checks it)
    lastHudWpm: 0,
    lastHudAccuracy: 0,
    peakSiteWpm: 0,
    siteStartStamp: 0,
    siteClockOffsetMs: 0,
    siteFallbackNoted: false,
    sentKeys: 0,
    acceptedKeys: 0,
    // Closed-loop correction from the site's own result. It multiplies the
    // delay of the next race; the hard-cap governor still owns the ceiling.
    siteDelayScale: 1,
    pendingSiteDelayScale: 0,
    lastProgress: null,
    dqStreak: 0,         // consecutive disqualifications (reset when one ends)
    carefulRaces: 0,     // races typed slower after a scare
    nitroTries: 0,
    nitroDone: false,
    nitroChars: 0,       // characters nitro gave (this copy did not type them)
    nitroWords: 0,       // words nitro completed in this race (0 or 1)
    nitroRaces: 0,       // run races where nitro was spent
    nitroCharsTotal: 0,  // characters given by nitro across the run
    nitroSpread: 0,      // extra ms per key to pay those characters without a sudden stop
    races: 0,            // races closed since the page loaded
    // Session limits: loaded by `sessionLimitsFrom` (20-utils.js), which has
    // its own test.
    ...sessionLimitsFrom(disk, CONFIG, KEYS),
    // Active-hours window. Off by default: the bot runs as usual until it is
    // turned on. `start === end` means all day.
    activeOn: disk.get(KEYS.activeOn) === '1',
    activeStart: (() => {
      const n = parseInt(disk.get(KEYS.activeStart), 10);
      return Number.isFinite(n) ? clamp(n, 0, 23) : 8;
    })(),
    activeEnd: (() => {
      const n = parseInt(disk.get(KEYS.activeEnd), 10);
      return Number.isFinite(n) ? clamp(n, 0, 23) : 23;
    })(),
    // Weekly schedule for the active window: bit 0 is Sunday, bit 6 is
    // Saturday. 127 (and 0) means every day, the behavior before this field.
    activeDays: (() => {
      const n = parseInt(disk.get(KEYS.activeDays), 10);
      return Number.isFinite(n) ? activeDaysMask(n) : 127;
    })(),
    // Day off for the active window: one local date (YYYY-MM-DD) that drops
    // its own span of the schedule. Empty means no day off.
    dayOff: dayOffKey(disk.get(KEYS.dayOff)),
    xp: 0,               // XP the game paid in this run
    tandaStartedAt: 0,   // run start (time-cap clock)
    sumRaces: 0,         // races that contributed to the totals
    sumWpm: 0,           // run totals for the closing summary
    sumTarget: 0,
    sumAcc: 0,
    // Each race's contribution to sumWpm, with its timestamp: the official WPM
    // may arrive after a reload or with the next race already recorded, and the
    // accumulator must correct the matching row, not the last one written.
    sumWpmLedger: [],
    dqCount: 0,          // DQ count for the whole run (dqStreak counts only consecutive)
    closed: false,       // the run is closed: the next A opens a new one
    errors: 0,           // mistakes made in the current race
    errorBudget: 0,      // mistakes this race allows to hit the target
    // Session ramp: the average it starts from is resolved from the account
    // read and saved with the session snapshot. The race drift and accuracy
    // phase are drawn at each race start.
    paceStartWpm: Number(accountPaceAverage) || 0,
    paceTargetWpm: sessionTargetFor(
      accountPaceAverage,
      accountStats && accountStats.bestWpm
    ) || 0,
    paceAccuracy: clamp(
      Number(profile && profile.accuracyGoal) || 0,
      CONFIG.accuracy.min,
      CONFIG.accuracy.max
    ),
    // The first good read of this session: a later read more than 20% away
    // from it is rejected and the fixed target stays.
    paceLockAverage: Number(accountPaceAverage) || 0,
    paceLockTop: Number(accountStats && accountStats.bestWpm) || 0,
    racePlanWpm: 0,       // fixed at the green light
    // The page pair read before the first race of this session.
    pageWpm: 0,
    pageTop: 0,
    pageName: '',
    // The site's measured input ceiling. Set only after the delay floor is
    // reached twice below target; 0 means the planned target still stands.
    siteTargetCap: 0,
    raceWpmDrift: 0,
    raceAccDrift: 0,
    raceAccPhase: 0,
    trim: trimAfterClockFix(),
    // Pace correction closes with the model WPM. The official WPM for the same
    // race may arrive later: the starting point is saved to recalculate it, not
    // to stack a second correction on the first.
    trimAt: 0,           // `at` of the race whose trim was calibrated
    trimBase: 0,         // trim before that correction
    trimApplied: 0,      // trim it left (if unchanged, the official value may override)
    trimTarget: 0,       // target for that race: the series advances before the packet
    blockRaces: 0,       // races since the last break
    blockTarget: 0,      // how many until the next one (randomized)
    breakUntil: 0,       // end of the current break (0 = none)
    microBreak: false,   // the current break is a 1 min active micro break
    microBreaksTaken: 0, // micro breaks taken in this run (0, 1 or 2)
    lastStartAt: 0,      // start of the last measured race (for cycle measurement)
    lastEndAt: 0,        // end of the last race (for the gap to the next one)
    gapSamples: [],      // normal run gaps in ms (last 20)
    sumCycleMs: 0,       // sum of normal run cycles
    cycleCount: 0,       // how many cycles enter that average
    breaksTaken: 0,      // breaks taken in the run (to estimate the remaining ones)
  };
  sessionReady = true;

  // AFK observability: a freeze is the event the keep-alive is trying to avoid,
  // so keep a small browser-level count. It survives reloads and is shown in
  // TUNE/garage; no account data is involved.
  const AFK_FREEZE_KEY = 'nta:afkFreeze';
  function loadAfkFreezeStats() {
    try {
      const saved = JSON.parse(localStorage.getItem(AFK_FREEZE_KEY) || 'null');
      return {
        count: Math.max(0, Number(saved && saved.count) || 0),
        lastAt: Math.max(0, Number(saved && saved.lastAt) || 0),
        lastDurationMs: Math.max(0, Number(saved && saved.lastDurationMs) || 0),
        totalMs: Math.max(0, Number(saved && saved.totalMs) || 0),
      };
    } catch {
      return { count: 0, lastAt: 0, lastDurationMs: 0, totalMs: 0 };
    }
  }
  let afkFreezeStats = loadAfkFreezeStats();
  function saveAfkFreezeStats() {
    try { localStorage.setItem(AFK_FREEZE_KEY, JSON.stringify(afkFreezeStats)); } catch { /* private mode */ }
  }
  function noteAfkFreeze() {
    afkFreezeStats.count += 1;
    afkFreezeStats.lastAt = Date.now();
    saveAfkFreezeStats();
  }
  function noteAfkResume(durationMs) {
    const ms = Math.max(0, Number(durationMs) || 0);
    afkFreezeStats.lastDurationMs = ms;
    afkFreezeStats.totalMs += ms;
    saveAfkFreezeStats();
  }
  function resetAfkFreezeStats() {
    afkFreezeStats = { count: 0, lastAt: 0, lastDurationMs: 0, totalMs: 0 };
    saveAfkFreezeStats();
    return { ...afkFreezeStats };
  }
  // The freeze happens in the race iframe, but the garage lives in the top
  // window. Without this reread, the garage counter stayed frozen at the boot
  // value until the page reloaded.
  function refreshAfkFreezeStats() {
    try {
      const saved = JSON.parse(localStorage.getItem(AFK_FREEZE_KEY) || 'null');
      if (!saved) return afkFreezeStats;
      const count = Math.max(0, Number(saved.count) || 0);
      const lastAt = Math.max(0, Number(saved.lastAt) || 0);
      const totalMs = Math.max(0, Number(saved.totalMs) || 0);
      if (count !== afkFreezeStats.count
        || lastAt !== afkFreezeStats.lastAt
        || totalMs !== afkFreezeStats.totalMs) {
        afkFreezeStats = loadAfkFreezeStats();
      }
    } catch { /* private mode */ }
    return afkFreezeStats;
  }

  // Session limit: only measured races count towards it, never a DQ. The time
  // limit is checked between races, never mid-race: the loop asks before it
  // opens one, and a live race always finishes (leaving it is a DQ).
  const timeLimitLeft = () => timeLimitLeftFor({
    timeLimit: session.timeLimit,
    tandaStartedAt: session.tandaStartedAt,
  });

  // Daily budget: today's real races and XP. The override is only used by the
  // bench to test edges without moving the day summary.
  let dailyCountsOverride = null;
  // The math is pure and lives in 36-queue-policy.js; here it only chooses
  // where the numbers come from (day summary or bench override).
  function dailyCaps() {
    return dailyCapsFor(dailyCountsOverride || todayRead(), {
      raceCap: session.dailyRaceLimit,
      xpCap: session.dailyXpLimit,
      timeCap: session.dailyMinuteLimit,
    });
  }

  const dailyGoalStopHit = () => goalStopHit(todayRead(), goalValue(), goalStopValue());

  const dailyLimitReached = () => {
    const daily = dailyCaps();
    return daily.raceHit || daily.xpHit || daily.timeHit || dailyGoalStopHit();
  };

  /* --------------------------------------------------------------------------
   * Active hours window
   * ------------------------------------------------------------------------ */
  // The window math (including midnight) lives in 36-queue-policy.js and is
  // tested in Node; here it only receives the current session settings.
  function activeWindow(at = Date.now()) {
    return activeWindowAt({
      on: session.activeOn,
      start: session.activeStart,
      end: session.activeEnd,
      days: session.activeDays,
      off: session.dayOff,
    }, at);
  }

  function gateFromActiveWindow(win) {
    if (!win || !win.on || win.open) return null;
    const days = activeDaysMask(win.days);
    const daysText = days === ACTIVE_DAYS_ALL ? '' : activeDaysText(days);
    const off = win.offToday === true;
    const nextText = win.nextText || win.startText;
    return {
      key: 'hours',
      label: `hours ${win.startText}–${win.endText}${daysText ? ` · ${daysText}` : ''}${off ? ' · day off' : ''}`,
      left: win.msUntilOpen,
      nextText,
      reason: `active hours ${win.startText}–${win.endText}${daysText ? ` (${daysText})` : ''}${off ? ', day off' : ''}; opens at ${nextText}`,
    };
  }

  const activeGate = (at = Date.now()) => gateFromActiveWindow(activeWindow(at));

  function activeLeftText(ms) {
    const minutes = Math.max(0, Math.ceil(ms / 60000));
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    if (hours >= 24) return `${Math.floor(hours / 24)}d ${hours % 24}h`;
    if (hours > 0) return `${hours}h ${String(rest).padStart(2, '0')}m`;
    return `${rest}m`;
  }

  let activeWaitNoted = false;
  let activeResumeTimer = 0;

  function scheduleActiveResume() {
    if (activeResumeTimer) return;
    const gate = activeGate();
    if (!gate) return;

    // later() uses the Worker clock when the tab is hidden: a window that opens
    // in two hours is waited for in one go instead of rescheduling setTimeout
    // every minute (which is also clamped in the background).
    activeResumeTimer = later(() => {
      activeResumeTimer = 0;
      if (activeGate()) {
        scheduleActiveResume();
        return;
      }
      if (session.stopped) {
        log('Active hours open; resuming.');
        resumeAuto();
      }
    }, Math.max(1000, gate.left + 500));
  }

  function setActiveOn(on, quiet = false) {
    const next = on === true;
    if (next === session.activeOn) return false;

    if (!applyPersistedToggle('Active hours', session.activeOn, next,
      (value) => { session.activeOn = value; },
      () => disk.set(KEYS.activeOn, next ? '1' : '0'), updatePanel)) return false;
    if (!next && activeResumeTimer) {
      clearLater(activeResumeTimer);
      activeResumeTimer = 0;
    }
    if (!quiet) {
      log(next
        ? `Active hours on: ${padHour(session.activeStart)}–${padHour(session.activeEnd)}.`
        : 'Active hours off: races can start at any time.');
    }
    updatePanel();
    if (next) scheduleActiveResume();
    return true;
  }

  function setActiveHour(which, hour, quiet = false) {
    const next = clamp(hour | 0, 0, 23);
    const field = which === 'start' ? 'activeStart' : 'activeEnd';
    if (session[field] === next) return false;

    if (!applyPersistedToggle('Active hours', session[field], next,
      (value) => { session[field] = value; },
      () => disk.set(which === 'start' ? KEYS.activeStart : KEYS.activeEnd, String(next)), updatePanel)) return false;
    if (!quiet) log(`Active hours: ${padHour(session.activeStart)}–${padHour(session.activeEnd)}.`);
    updatePanel();
    if (session.activeOn) scheduleActiveResume();
    return true;
  }

  // Weekly schedule: one mask bit per weekday (0 Sunday .. 6 Saturday). An
  // empty mask falls back to every day, so toggling the last selected day off
  // means "no weekday restriction" instead of parking the queue forever.
  function setActiveDays(mask, quiet = false) {
    const next = activeDaysMask(mask);
    const previous = activeDaysMask(session.activeDays);
    if (previous === next) return false;

    if (!applyPersistedToggle('Active days', previous, next,
      (value) => { session.activeDays = value; },
      () => disk.set(KEYS.activeDays, String(next)), updatePanel)) return false;
    if (!quiet) log(`Active days: ${activeDaysText(next)}.`);
    updatePanel();
    if (session.activeOn) scheduleActiveResume();
    return true;
  }

  function toggleActiveDay(day, quiet = false) {
    const index = clamp(day | 0, 0, 6);
    return setActiveDays(activeDaysMask(session.activeDays) ^ (1 << index), quiet);
  }

  // Day off: skip the current local day without editing the weekly mask. One
  // click sets today; a second click clears it. Any other stored date is
  // replaced by today, so a leftover from yesterday never needs cleaning up.
  function setDayOff(value, quiet = false) {
    const next = dayOffKey(value);
    const previous = dayOffKey(session.dayOff);
    if (previous === next) return false;

    if (!applyPersistedToggle('Day off', previous, next,
      (v) => { session.dayOff = v; },
      () => (next ? disk.set(KEYS.dayOff, next) : disk.remove(KEYS.dayOff)), updatePanel)) return false;
    if (!quiet) log(next ? `Day off: no races on ${next}.` : 'Day off cleared.');
    updatePanel();
    if (session.activeOn) scheduleActiveResume();
    return true;
  }

  function toggleDayOff(quiet = false) {
    return setDayOff(dayOffActive(session.dayOff) ? '' : dayKeyOf(), quiet);
  }

  // The race limit the session actually uses: the saved limit, raised to a
  // pending session challenge goal while the assist is on.
  function effectiveRaceLimit() {
    const limit = Number(session && session.raceLimit) || 0;
    if (!(limit > 0)) return limit;
    const floor = typeof sessionChallengeFloorNow === 'function' ? sessionChallengeFloorNow() : 0;
    return typeof sessionLimitWithFloor === 'function' ? sessionLimitWithFloor(limit, floor) : limit;
  }

  const limitReached = () => dailyGoalStopHit() || sessionLimitReached({
    races: session.races,
    raceLimit: effectiveRaceLimit(),
    xp: session.xp,
    xpLimit: session.xpLimit,
    timeLimit: session.timeLimit,
    tandaStartedAt: session.tandaStartedAt,
  }, dailyCaps());

  // Short time-cap text: "45m", "2h", "1h 30m".
  // "38s", "12m", "1h 05m": the remaining clock, without decimals.
  function clockSpan(ms) {
    const seconds = Math.max(0, Math.round((Number(ms) || 0) / 1000));
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return `${minutes}m`;
    return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
  }

  // "5k", "50k": the XP cap, short for the row.
  // Averages of the running session, or null when no race has been measured yet.
  // Used by the closing summary and by the panel's session row.
  function tandaAverages() {
    if (session.sumRaces < 1 || session.sumWpm <= 0 || session.sumTarget <= 0) return null;

    const wpm = session.sumWpm / session.sumRaces;
    const target = session.sumTarget / session.sumRaces;
    const acc = session.sumAcc / session.sumRaces;
    if (!Number.isFinite(wpm) || !Number.isFinite(target) || !Number.isFinite(acc)) return null;
    return { wpm, target, acc };
  }

  // Session summary: real average against the average target, mean accuracy and
  // accumulated DQ. Built from the running totals, not from the visible list of a
  // few races.
  function tandaSummary() {
    const avg = tandaAverages();
    if (!avg) return '';

    const dev = ((avg.wpm - avg.target) / avg.target) * 100;
    const dq = session.dqCount > 0 ? ` · ${session.dqCount} DQ` : '';
    // With a daily budget, the close says how the day is going: it decides
    // whether the next run can start or must wait until tomorrow. Without a
    // budget the line stays as it was.
    const daily = dailyCaps();
    // The prefix appears once: both caps are the same day, not two days.
    const day = [
      daily.raceCap ? `${daily.races}/${daily.raceCap} races` : '',
      daily.xpCap
        ? `${Math.round(daily.xp).toLocaleString()}/${daily.xpCap.toLocaleString()} XP`
        : '',
    ].filter(Boolean).join(' · ');
    return `avg ${wpmInt(avg.wpm)} WPM (${dev >= 0 ? '+' : ''}${Math.round(dev)}%) · ${accInt(avg.acc)}%${dq}${day ? ` · today ${day}` : ''}`;
  }

  // A normal gap between races is a few seconds; more than 90 s is a break, a
  // pause or a guard wait, and says nothing about pace.
  const GAP_MAX_MS = 90000;
  const GAP_SAMPLES = 20;

  // Cycle between races: from one start to the next. That is what a run really
  // consumes (race + breath until the next one) and does not depend on guessing
  // lesson length. A cycle containing a break lasts several times longer and
  // represents nothing, so it does not enter the average.
  function noteRaceStart(at = Date.now()) {
    const previous = session.lastStartAt;
    if (previous > 0 && at > previous) {
      const cycle = at - previous;
      if (cycle <= CONFIG.eta.maxCycleMs) {
        session.sumCycleMs += cycle;
        session.cycleCount++;
      }
    }

    // Real gap: from the end of the previous race to this start. It is kept
    // apart from the cycle because the cycle includes the whole race; this is
    // only the dead time that can be cut without touching WPM.
    if (session.lastEndAt > 0 && at > session.lastEndAt) {
      const gap = at - session.lastEndAt;
      if (gap <= GAP_MAX_MS) {
        session.gapSamples.push(gap);
        if (session.gapSamples.length > GAP_SAMPLES) session.gapSamples.shift();
      }
    }
    // Consumed: a race cannot contribute the same gap twice if the start is
    // announced by more than one path (tab, frame, resume).
    session.lastEndAt = 0;
    session.lastStartAt = at;
    // The time-cap clock starts with the first race of the run, not when the
    // button is pressed: setting 30 min mid-run cannot close it instantly, and a
    // run resumed after a reload keeps counting.
    if (!session.tandaStartedAt) {
      session.tandaStartedAt = at;
      saveCounters();
    }
  }

  // What is left of the run from what has been measured. Returns null when
  // there is no cap (no end means nothing to estimate) or nothing is left.
  function etaRemaining() {
    const limit = effectiveRaceLimit();
    if (!limit) return null;

    const remaining = Math.max(0, limit - session.races);
    if (remaining <= 0) return null;

    const measured = session.cycleCount > 0 && session.sumCycleMs > 0;
    const cycle = measured ? session.sumCycleMs / session.cycleCount : CONFIG.eta.fallbackCycleMs;
    let ms = remaining * cycle;

    // Breaks still ahead: the run's real average decides (how many races it
    // really takes before stopping); without data, the configured cadence.
    let breaks = 0;
    if (CONFIG.breaks.enabled) {
      const perBreak = session.breaksTaken > 0
        ? session.races / session.breaksTaken
        : average(CONFIG.breaks.afterRaces);
      breaks = perBreak > 0 ? Math.floor(remaining / perBreak) : 0;
      const breakMs = (1 - CONFIG.breaks.longChance) * average(CONFIG.breaks.shortMs)
        + CONFIG.breaks.longChance * average(CONFIG.breaks.longMs);
      ms += breaks * breakMs;
    }

    return {
      remaining,
      breaks,
      measured,
      cycleMs: cycle,
      minutes: Math.max(1, Math.round(ms / 60000)),
    };
  }

  // When the XP cap hits at the measured pace: XP per race and what is left in
  // races and minutes. Without measured races there is no pace to use, so it is
  // not estimated: a dash beats an invented number.
  function xpEta() {
    if (!session.xpLimit) return null;
    const left = Math.max(0, session.xpLimit - session.xp);
    if (left <= 0) return { left: 0, races: 0, minutes: 0, perRace: 0 };

    const perRace = session.races > 0 ? session.xp / session.races : 0;
    if (perRace <= 0) return { left, races: null, minutes: null, perRace };

    const races = Math.ceil(left / perRace);
    const cycle = session.cycleCount > 0 && session.sumCycleMs > 0
      ? session.sumCycleMs / session.cycleCount
      : CONFIG.eta.fallbackCycleMs;
    return { left, races, minutes: Math.max(1, Math.round((races * cycle) / 60000)), perRace };
  }

  // The limit is only the reason: panic() appends the session summary to any stop,
  // so there are never two different closing formats.
  function capReason() {
    const reasons = [];
    const limit = effectiveRaceLimit();
    if (limit > 0) {
      reasons.push(`limit ${limit} ${limit === 1 ? 'race' : 'races'}`);
    }
    if (session.timeLimit > 0) reasons.push(`time limit ${session.timeLimit} min`);
    if (session.xpLimit > 0) reasons.push(`xp limit ${session.xpLimit.toLocaleString()}`);
    const daily = dailyCaps();
    if (daily.raceHit) reasons.push(`daily limit ${daily.raceCap} races`);
    if (daily.xpHit) reasons.push(`daily XP limit ${daily.xpCap.toLocaleString()}`);
    if (daily.timeHit) reasons.push(`daily time limit ${limitMinutesText(daily.timeCap)}`);
    if (dailyGoalStopHit()) {
      const goal = goalProgressFor(todayRead(), goalValue());
      reasons.push(`daily goal ${goal.goal} races`);
    }
    return reasons.length ? reasons.join(' · ') : 'session limit';
  }

  // Time of the last reload this typer did on its own. It lives in
  // localStorage because the page reloads right after writing it.
  const RELOAD_GUARD = 'ntQueue:typerReloadedAt';

  // One reload per window. If "Race Again" does not start after two attempts,
  // there is usually a broken results page, and reloading it every few seconds
  // fixes nothing: it hides the failure and leaves the tab spinning with no
  // visible reason. What decides is what is on disk, because the marker is
  // written just before the reload loses memory.
  function mayReloadPage() {
    const last = Number(disk.get(RELOAD_GUARD, 0)) || 0;
    const now = Date.now();
    if (now - last < CONFIG.queue.reloadWindowMs) return false;

    disk.set(RELOAD_GUARD, String(now));
    return true;
  }

  // Session counters are stored in localStorage: the race app reloads on some
  // transitions (when "Race Again" does not start first try, or when Race Now is
  // pressed from the lobby) and without this the panel counter went back to zero
  // and breaks never fired.
  function loadCounters() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEYS.session) || 'null');
      if (!saved || !Number.isFinite(saved.at)) return null;
      // A snapshot from another account is not a resumable session: pace,
      // streak, accuracy and garage state all belong to the account that wrote
      // it.
      if (!countersBelongToAccount(saved, readAccountIdentity())) {
        localStorage.removeItem(KEYS.session);
        return null;
      }
      if (Date.now() - saved.at > CONFIG.sessionResumeMs) {
        localStorage.removeItem(KEYS.session);
        return null;
      }
      return saved;
    } catch {
      return null;
    }
  }

  function saveCounters() {
    try {
      localStorage.setItem(KEYS.session, JSON.stringify({
        account: readAccountIdentity(),
        races: session.races,
        sumRaces: session.sumRaces,
        sumWpm: session.sumWpm,
        sumTarget: session.sumTarget,
        sumAcc: session.sumAcc,
        // Per-race contribution to the average: it survives the reload so the
        // official WPM can correct it when it arrives after the page change,
        // which is what the queue does between races.
        sumWpmLedger: session.sumWpmLedger.slice(-8),
        // Pending calibration travels with the run: the official packet may
        // arrive after the reload the queue does between races.
        trimAt: session.trimAt,
        trimBase: session.trimBase,
        trimApplied: session.trimApplied,
        trimTarget: session.trimTarget,
        dqCount: session.dqCount,
        closed: session.closed === true,
        dqStreak: session.dqStreak,
        carefulRaces: session.carefulRaces,
        paceStartWpm: session.paceStartWpm,
        paceTargetWpm: session.paceTargetWpm,
        paceLockAverage: session.paceLockAverage,
        paceLockTop: session.paceLockTop,
        pageWpm: session.pageWpm,
        pageTop: session.pageTop,
        pageName: session.pageName,
        paceAccuracy: session.paceAccuracy,
        siteTargetCap: session.siteTargetCap,
        blockRaces: session.blockRaces,
        blockTarget: session.blockTarget,
        breakUntil: session.breakUntil,
        lastStartAt: session.lastStartAt,
        lastEndAt: session.lastEndAt,
        gapSamples: session.gapSamples.slice(-GAP_SAMPLES),
        sumCycleMs: session.sumCycleMs,
        cycleCount: session.cycleCount,
        breaksTaken: session.breaksTaken,
        microBreaksTaken: session.microBreaksTaken,
        tandaStartedAt: session.tandaStartedAt,
        xp: session.xp,
        nitroRaces: session.nitroRaces,
        nitroCharsTotal: session.nitroCharsTotal,
        // The daily budget too: it is stored under its own keys, but the run
        // snapshot must include it so there are not two truths.
        dailyRaceLimit: session.dailyRaceLimit,
        dailyXpLimit: session.dailyXpLimit,
        dailyMinuteLimit: session.dailyMinuteLimit,
        at: Date.now(),
      }));
    } catch {
      /* storage full or blocked */
    }
  }

  // A pause survives a reload too: pause and let the app reload and the bot must
  // not start typing by itself. It is discarded after CONFIG.sessionResumeMs so
  // opening the page the next day does not start paused for no reason.
  function loadPaused() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEYS.paused) || 'null');
      if (!saved || saved.paused !== true || !Number.isFinite(saved.at)) return null;
      if (Date.now() - saved.at > CONFIG.sessionResumeMs) {
        localStorage.removeItem(KEYS.paused);
        return null;
      }
      return saved;
    } catch {
      return null;
    }
  }

  // The previous run resumes only if recent: opening the page the next day must
  // not carry yesterday's breaks.
  const resumedCounters = loadCounters();
  if (resumedCounters) {
    session.races = Math.max(0, resumedCounters.races | 0);
    session.sumRaces = Math.max(0, resumedCounters.sumRaces | 0);
    session.sumWpm = Math.max(0, Number(resumedCounters.sumWpm) || 0);
    session.sumTarget = Math.max(0, Number(resumedCounters.sumTarget) || 0);
    session.sumAcc = Math.max(0, Number(resumedCounters.sumAcc) || 0);
    session.sumWpmLedger = Array.isArray(resumedCounters.sumWpmLedger)
      ? resumedCounters.sumWpmLedger
        .filter((item) => item && Number.isFinite(Number(item.at)) && Number.isFinite(Number(item.wpm)))
        .map((item) => ({ at: Number(item.at), wpm: Number(item.wpm) }))
        .slice(-8)
      : [];
    const savedTrimAt = Number(resumedCounters.trimAt);
    const savedTrimBase = Number(resumedCounters.trimBase);
    const savedTrimApplied = Number(resumedCounters.trimApplied);
    const savedTrimTarget = Number(resumedCounters.trimTarget);
    if (savedTrimAt > 0 && savedTrimBase > 0 && savedTrimApplied > 0 && savedTrimTarget > 0
      && Number.isFinite(savedTrimAt) && Number.isFinite(savedTrimBase)
      && Number.isFinite(savedTrimApplied) && Number.isFinite(savedTrimTarget)) {
      session.trimAt = savedTrimAt;
      session.trimBase = savedTrimBase;
      session.trimApplied = savedTrimApplied;
      session.trimTarget = savedTrimTarget;
    }
    const savedPaceStart = Number(resumedCounters.paceStartWpm);
    if (Number.isFinite(savedPaceStart) && savedPaceStart > 0) {
      session.paceStartWpm = savedPaceStart;
    }
    const savedPaceTarget = Number(resumedCounters.paceTargetWpm);
    if (Number.isFinite(savedPaceTarget) && savedPaceTarget > 0) {
      session.paceTargetWpm = savedPaceTarget;
    }
    const savedLockAverage = Number(resumedCounters.paceLockAverage);
    if (Number.isFinite(savedLockAverage) && savedLockAverage > 0) {
      session.paceLockAverage = savedLockAverage;
    }
    const savedLockTop = Number(resumedCounters.paceLockTop);
    if (Number.isFinite(savedLockTop) && savedLockTop > 0) {
      session.paceLockTop = savedLockTop;
    }
    const savedPageWpm = Number(resumedCounters.pageWpm);
    if (Number.isFinite(savedPageWpm) && savedPageWpm > 0) {
      session.pageWpm = savedPageWpm;
    }
    const savedPageTop = Number(resumedCounters.pageTop);
    if (Number.isFinite(savedPageTop) && savedPageTop > 0) {
      session.pageTop = savedPageTop;
    }
    if (resumedCounters.pageName) session.pageName = String(resumedCounters.pageName);
    const savedPaceAccuracy = Number(resumedCounters.paceAccuracy);
    if (Number.isFinite(savedPaceAccuracy) && savedPaceAccuracy > 0) {
      session.paceAccuracy = savedPaceAccuracy;
    }
    const savedSiteCap = Number(resumedCounters.siteTargetCap);
    if (Number.isFinite(savedSiteCap) && savedSiteCap > 0) {
      session.siteTargetCap = savedSiteCap;
    }
    session.dqCount = Math.max(0, resumedCounters.dqCount | 0);
    session.closed = resumedCounters.closed === true;
    session.dqStreak = Math.max(0, resumedCounters.dqStreak | 0);
    session.carefulRaces = clamp(Number(resumedCounters.carefulRaces) || 0, 0, 5);
    session.blockRaces = Math.max(0, resumedCounters.blockRaces | 0);
    session.blockTarget = Math.max(0, resumedCounters.blockTarget | 0);
    // A break beyond the longest wait the site can impose (or one saved by a
    // clock that was ahead) is not a break; resuming it blocked the queue for
    // days with the panel still calling it a human break.
    const resumedBreak = resumableBreak(resumedCounters.breakUntil, resumedCounters.at, Date.now(),
      Math.max(CONFIG.breaks.longMs[1], DQ_BLOCK_WAIT_MAX) + 60000);
    if (resumedBreak) session.breakUntil = resumedBreak;
    // Run cycles and breaks resume with it: without this the remaining estimate
    // would restart on every frame reload.
    session.lastStartAt = Math.max(0, Number(resumedCounters.lastStartAt) || 0);
    session.lastEndAt = Math.max(0, Number(resumedCounters.lastEndAt) || 0);
    session.gapSamples = Array.isArray(resumedCounters.gapSamples)
      ? resumedCounters.gapSamples
        .map(Number)
        .filter((ms) => Number.isFinite(ms) && ms > 0 && ms <= GAP_MAX_MS)
        .slice(-GAP_SAMPLES)
      : [];
    session.sumCycleMs = Math.max(0, Number(resumedCounters.sumCycleMs) || 0);
    session.cycleCount = Math.max(0, resumedCounters.cycleCount | 0);
    session.breaksTaken = Math.max(0, resumedCounters.breaksTaken | 0);
    session.microBreaksTaken = Math.max(0, resumedCounters.microBreaksTaken | 0);
    session.microBreak = false;
    session.tandaStartedAt = Math.max(0, Number(resumedCounters.tandaStartedAt) || 0);
    session.xp = Math.max(0, Number(resumedCounters.xp) || 0);
    session.nitroRaces = Math.max(0, resumedCounters.nitroRaces | 0);
    session.nitroCharsTotal = Math.max(0, Number(resumedCounters.nitroCharsTotal) || 0);
    // Since 7.71.0 the run snapshot also stores the daily caps, but the separate
    // key remains the source of truth: the garage panel reads it directly and it
    // may have changed without this session. The snapshot only fills the gap
    // when the key is missing (it does not revive an old one).
    const savedDailyRaces = Number(resumedCounters.dailyRaceLimit);
    if (localStorage.getItem(KEYS.dailyRaceLimit) === null && Number.isFinite(savedDailyRaces)) {
      session.dailyRaceLimit = clamp(savedDailyRaces | 0, 0, 2000);
    }
    const savedDailyXp = Number(resumedCounters.dailyXpLimit);
    if (localStorage.getItem(KEYS.dailyXpLimit) === null && Number.isFinite(savedDailyXp)) {
      session.dailyXpLimit = clamp(savedDailyXp | 0, 0, 10000000);
    }
    const savedDailyMinutes = Number(resumedCounters.dailyMinuteLimit);
    if (localStorage.getItem(KEYS.dailyMinuteLimit) === null && Number.isFinite(savedDailyMinutes)) {
      session.dailyMinuteLimit = clamp(savedDailyMinutes | 0, 0, 1440);
    }
  }

  const resumedPause = loadPaused();
  if (resumedPause) session.paused = true;

  function resetRaceState() {
    dqSeenAt = 0;
    connErrorSeenAt = 0;
    session.chars = 0;
    session.pos = 0;
    session.startIndex = 0;
    session.total = 0;
    session.correct = 0;
    session.autoStickerSent = false;
    session.errors = 0;
    session.errorBudget = 0;
    session.startedAt = 0;
    session.endedAt = 0;
    session.lastErrorAt = 0;
    session.cleanStreak = 0;
    session.streakPulseAt = 0;
    session.missStreak = 0;
    session.missWorst = 0;
    session.missKeys = {};
    session.keyCounts = {};
    session.lastLogAt = 0;
    session.lastKeyAt = 0;
    session.lastAcceptedAt = 0;
    session.nitroTries = 0;
    session.nitroDone = false;
    session.nitroChars = 0;
    session.nitroWords = 0;
    session.nitroSpread = 0;
    nitroPreview = null;
    session.typing = false;
    session.inactivityNoted = false;
    session.inactivityRescues = 0;
    session.capLogged = false;
    session.capMaxWait = 0;
    session.capDebt = 0;
    // The clock is calibrated once per race with the game HUD.
    session.clockSamples = [];
    session.clockDone = false;
    session.lastHudWpm = 0;
    session.lastHudAccuracy = 0;
    session.peakSiteWpm = 0;
    session.siteStartStamp = 0;
    session.siteClockOffsetMs = 0;
    session.siteFallbackNoted = false;
    session.sentKeys = 0;
    session.acceptedKeys = 0;
    // siteDelayScale and pendingSiteDelayScale survive a race: the correction
    // the last result asked for is applied when the next race starts.
    session.lastProgress = null;
  }

  // Every key the race loop sends passes here: a correct one extends the clean
  // streak, a wrong one resets it to zero. Every 25 in a row marks the milestone
  // so the panel celebrates it once (with no timer of its own).
  function noteKeystroke(ok) {
    session.missStreak = nextMissStreak(session.missStreak, ok);
    session.missWorst = nextMissWorst(session.missWorst, session.missStreak);
    if (!ok) {
      session.cleanStreak = 0;
      return session.cleanStreak;
    }
    session.cleanStreak++;
    if (session.cleanStreak > session.cleanBest) session.cleanBest = session.cleanStreak;
    if (session.cleanStreak % 25 === 0) session.streakPulseAt = Date.now();
    return session.cleanStreak;
  }

  // Exact client formula (dist/site/js/ra.js, cited by the Race Result
  // Enhancements userscript): accuracy = 1 - errors / (typed - skipped).
  // `chars` acts as `typed` (wrong presses included) and `nitroChars` is what
  // nitro gave: it was not typed, so it counts neither up nor down. It used to
  // divide `correct / chars`, which came out low with nitro.
  const accuracyNow = () => {
    const typed = Math.max(0, session.chars - session.nitroChars);
    if (!typed) return 100;
    return clamp((1 - session.errors / typed) * 100, 0, 100);
  };

  function wpmNow() {
    if (!session.startedAt) return 0;

    // It freezes at the end: without this the panel keeps dividing by a time
    // that grows during the results screen and the number collapses in front of
    // the player.
    const end = session.endedAt || Date.now();
    const minutes = (end - session.startedAt) / 60000;
    if (minutes < 0.02) return 0;
    // Same base as the game: (typed - skipped) / 5 / minutes. Counting only
    // `correct` left WPM 1-2 points low (wrong keys are typed too).
    const typed = Math.max(0, session.chars - session.nitroChars);
    return (typed / 5) / minutes;
  }

  // Official WPM from the finish packet. Nitro Type sends progress with typed
  // characters and the finish mark; if the packet also has its own start mark
  // (or an already computed WPM), the number comes from the server clock, not
  // the HUD, which rounds to an integer and updates once per second. With no
  // clock in the packet it returns null: history keeps `gameWpm` and no figure
  // is invented.
  function progressWpm(progress) {
    if (!progress || typeof progress !== 'object') return null;

    const direct = Number(progress.wpm ?? progress.speed);
    if (Number.isFinite(direct) && direct >= 10 && direct <= 400) {
      return Math.round(direct * 10) / 10;
    }

    const typed = Number(progress.typed);
    const skipped = Number(progress.skipped) || 0;
    const chars = typed - skipped;
    const end = Number(progress.completeStamp ?? progress.endStamp);

    let start = 0;
    for (const field of ['startStamp', 'startedAt', 'startTime', 'start']) {
      const value = Number(progress[field]);
      if (Number.isFinite(value) && value > 0) { start = value; break; }
    }

    if (!(chars > 0) || !(end > 0) || !(start > 0) || end <= start) return null;

    // Nitro Type counts in milliseconds. A packet in seconds would give a 0.06 s
    // race; it is discarded before dividing.
    const minutes = (end - start) / 60000;
    if (minutes < 0.1) return null;

    const wpm = (chars / 5) / minutes;
    if (!(wpm >= 10 && wpm <= 400)) return null;
    return Math.round(wpm * 10) / 10;
  }

  // The absolute pace ceiling, with two WPM of margin so that neither the
  // auto-calibration nor the game's own rounding can ever show more than
  // CONFIG.wpm.hardCap on screen.
  function paceCap() {
    const cap = CONFIG.wpm.hardCap;
    const hard = Number.isFinite(cap) && cap > 2 ? cap - 2 : Infinity;
    const boost = typeof winChallengeBoostNow === 'function' ? winChallengeBoostNow() : { boost: false };
    const target = boost.boost && typeof winBoostTargetNow === 'function'
      ? Number(winBoostTargetNow())
      : (typeof sessionTargetWpm === 'function' ? Number(sessionTargetWpm()) : 0);
    // The target band wins over the account ceiling. A 196 target cannot plan
    // or type above 199 WPM, even when the account top is 230. A pending win
    // or top-3 challenge raises the band to the account ceiling.
    return target > 0 ? Math.min(hard, Math.floor(target * 1.02)) : hard;
  }

  // Pure governor core: no state and an injected clock, so the harness can
  // simulate a whole race and check the ceiling for real instead of trusting the
  // review. It also returns the UNTRIMMED debt: if `debt` exceeds `maxHold`, the
  // governor can no longer hold the ceiling and the caller must be able to say
  // so.
  function paceGovernorAt(startedAt, typed, now, cap = CONFIG.wpm.hardCap, dqGuardMs = CONFIG.dqGuardMs) {
    if (!Number.isFinite(cap) || cap <= 1 || !startedAt || typed < 0) {
      return { wait: 0, debt: 0, maxHold: 0, msPerChar: 0, cap };
    }

    const msPerChar = 60000 / ((cap - 1) * 5);
    // The key about to be sent counts as well. With only the keys already sent,
    // the average could sit one keystroke ahead of the budget, which is exactly
    // the overshoot the bench caught: a race that ends at 119 WPM but reads 130
    // during its first seconds, right when the game's HUD first refreshes.
    //
    // typed === 0 (the first key) also passes here: otherwise the race average
    // started at the first character at finger speed (600 WPM in 20 ms), the only
    // uncapped stretch of the race. Since the normal delay is already around
    // msPerChar, the hold is 0 in practice.
    const dueAt = startedAt + (typed + 1) * msPerChar;
    // Never hold 15 s: the server disqualifies for inactivity at ~12 s, and a
    // long governor wait is indistinguishable from a hung bot. 5.5 s leaves room
    // even with the 6 s guard.
    const maxHold = Math.max(1000, Math.min(6000, Number(dqGuardMs) || 6000) - 500);
    const debt = dueAt - now;
    return { wait: clamp(debt, 0, maxHold), debt, maxHold, msPerChar, cap };
  }

  // Hard ceiling governor. Nitro Type measures WPM as characters per five over
  // the time since the light goes out, so a race's running average can be capped
  // exactly: this returns how long to hold before the next keystroke so that this
  // race can never average past CONFIG.wpm.hardCap - 1. It counts every character
  // already sent (wrong ones included), so it matches the game's own math.
  function paceCapWait(now = Date.now()) {
    // A target three WPM under the ceiling is already planned under it. The
    // governor only adds a late hold that the trace sees as a spike.
    if (raceWpm() <= paceCap() - 3) return 0;
    // Only keys from this copy: what nitro skipped was not typed, and the cost
    // is already spread through nitroSpread. Counting it here braked the whole
    // race right after using it.
    const typed = session.chars - session.nitroChars;
    const governor = paceGovernorAt(session.startedAt, typed, now, paceCap());

    // The debt the trim does not cover is the only way a race can pass the
    // ceiling: it is recorded whole (untrimmed) so diagnostics do not say "held
    // 5.5 s" when half a minute was actually needed.
    if (governor.debt > session.capDebt) session.capDebt = Math.round(governor.debt);
    return governor.wait;
  }

