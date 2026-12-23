  /* --------------------------------------------------------------------------
   * Accuracy model delta
   * ------------------------------------------------------------------------ */
  const ACC_DELTA_KEY = 'autoTyperAccDeltas';
  let accDeltas = (() => {
    try {
      const raw = JSON.parse(disk.get(ACC_DELTA_KEY, '[]'));
      return Array.isArray(raw) ? raw.filter((n) => Number.isFinite(n)).slice(-20) : [];
    } catch { return []; }
  })();
  // Race already sampled for model Δ. The game emits several `update` events per
  // race; without this key only one filled the 20 samples.
  let accSampleKey = '';
  let accFieldWarned = false;
  // Only notify when the meta package has no clock: the field list is what lets
  // you confirm live that the game protocol changed.
  let serverWpmWarned = false;

  // Draw the last samples of model Δ as a mini-plot: zero is
  // the dotted line and the scale adapts to the greatest deviation, so that a
  // sample of 0.1 pts does not look like a mountain.
  function paintAccuracySpark() {
    if (!panel.refs || !panel.refs.accSpark) return;
    const spark = panel.refs.accSpark;
    const line = panel.refs.accSparkLine;
    const area = panel.refs.accSparkArea;
    const values = accDeltas.slice(-20);

    if (values.length < 2) {
      if (spark.dataset.empty !== '1') spark.dataset.empty = '1';
      if (line.getAttribute('points') !== '') line.setAttribute('points', '');
      if (area.getAttribute('d') !== '') area.setAttribute('d', '');
      const label = values.length
        ? `Accuracy model delta: one sample, ${signedPts(values[0])} pts.`
        : 'Accuracy model delta history: no samples yet.';
      if (spark.getAttribute('aria-label') !== label) spark.setAttribute('aria-label', label);
      return;
    }

    if (spark.dataset.empty !== '0') spark.dataset.empty = '0';
    const top = Math.max(1, ...values.map((value) => Math.abs(value)));
    const width = 100;
    const height = 24;
    const middle = height / 2;
    const points = values.map((value, index) => {
      const x = (index / (values.length - 1)) * width;
      const y = middle - (value / top) * (middle - 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });

    const pointsAttr = points.join(' ');
    if (line.getAttribute('points') !== pointsAttr) line.setAttribute('points', pointsAttr);
    const areaAttr = `M0,${height} L${points.join(' L')} L${width},${height} Z`;
    if (area.getAttribute('d') !== areaAttr) area.setAttribute('d', areaAttr);
    const label = `Accuracy model delta history: ${values.map((value) => signedPts(value)).join(', ')} pts.`;
    if (spark.getAttribute('aria-label') !== label) spark.setAttribute('aria-label', label);
  }

  function paintAccuracyDelta() {
    const sig = accDeltas.join(',');
    if (panel.accSig === sig) return;
    panel.accSig = sig;
    paintAccuracySpark();
    if (!panel.refs || !panel.refs.calDelta) return;

    if (!accDeltas.length) {
      setText(panel.refs.calDelta, '—');
      setTitle(panel.refs.calDelta, 'No model Δ samples yet: the first race with a server result fills this row. Alt+Shift+C clears it.');
      return;
    }

    const avg = accDeltas.reduce((sum, n) => sum + n, 0) / accDeltas.length;
    const last = accDeltas.slice(-5).map((n) => `${n >= 0 ? '+' : ''}${Math.round(n)}`).join(' ');
    const range = accDeltas.length > 1 ? Math.max(...accDeltas) - Math.min(...accDeltas) : 0;
    setText(panel.refs.calDelta, `${avg >= 0 ? '+' : ''}${Math.round(avg)} pts · n=${accDeltas.length}`);

    // The tooltip carries what the row cannot fit: where the average comes from
    // and how it moves. That way a short streak is not mistaken for a trend.
    setTitle(panel.refs.calDelta, `Model Δ (ours − game): avg ${avg >= 0 ? '+' : ''}${Math.round(avg)} pts`
      + ` over ${accDeltas.length} race${accDeltas.length === 1 ? '' : 's'}`
      + ` · last ${last}`
      + `${accDeltas.length > 1 ? ` · range ${Math.round(range)}` : ''}`
      + ' · Alt+Shift+C clears the trend.');
  }

  // The trend accumulates between sessions on purpose, but after a change of
  // model (or account) old samples can mask a new regression:
  // Alt+Shift+C starts it from scratch without touching the race history.
  function resetAccuracyTrend(silent = false) {
    accDeltas = [];
    accSampleKey = '';
    try { disk.remove(ACC_DELTA_KEY); } catch { /* private mode */ }
    paintAccuracyDelta();
    if (!silent) log('Accuracy model delta cleared; the trend starts fresh.');
  }

  // ours = correct/total; game = what the game prints. A systematic difference
  // means the accuracy model is wrong, not the race.
  function noteAccuracyDelta(gameAcc, source = 'server', sampleKey = '') {
    if (sampleKey && sampleKey === accSampleKey) return;
    if (!Number.isFinite(gameAcc) || gameAcc <= 0 || gameAcc > 100) return;
    if (!session || !(session.correct > 0)) return;
    const ours = accuracyNow();
    if (!ours) return;
    if (sampleKey) accSampleKey = sampleKey;

    const delta = Math.round((ours - gameAcc) * 10) / 10;
    accDeltas.push(delta);
    if (accDeltas.length > 20) accDeltas.shift();
    try { disk.set(ACC_DELTA_KEY, JSON.stringify(accDeltas)); } catch { /* private mode */ }
    paintAccuracyDelta();
    log(`Accuracy model (${source}): ours ${accInt(ours)}% vs game ${accInt(gameAcc)}% -> ${delta >= 0 ? '+' : ''}${Math.round(delta)} pts.`);
  }

  // Test hook (inert in normal flow). The harness seeds
  // counters of a race and hooks the fake server without typing, to
  // try sampling model Δ by the same path as the game.
  window.__ntaDebug = window.__ntaDebug || {};
  // The asset bank calls the real loop, not a model of it. This hook is inert
  // unless a harness invokes it.
  window.__ntaDebug.raceOnce = () => raceOnce();
  window.__ntaDebug.seedRaceCounters = (patch = {}) => {
    for (const key of ['chars', 'errors', 'correct', 'nitroChars', 'nitroWords', 'startedAt']) {
      const value = Number(patch[key]);
      if (Number.isFinite(value)) session[key] = Math.max(0, value);
    }
  };
  window.__ntaDebug.watchRaceResults = () => watchRaceResults();
  // Daily Goal: The shortcut sets the same value as the garage line (one
  // single persistent key), and the garage paints it instantly.
  window.__ntaDebug.setRaceGoal = (value) => {
    const goal = goalWrite(value);
    if (window.__ntaDebug.paint) window.__ntaDebug.paint(true);
    return goal;
  };
  // For the garage test: mount or unmount the attachment and repaint, the same
  // as Alt+A, without depending on a live race. isArmed() reads armedAt.
  window.__ntaDebug.setArmed = (on) => {
    try {
      sessionStorage.setItem('ntQueue:armedAt', on ? JSON.stringify(Date.now()) : '0');
    } catch { /* blocked */ }
    if (window.__ntaDebug.paint) window.__ntaDebug.paint(true);
    return Boolean(on);
  };
  window.__ntaDebug.todayReset = () => { todayCache = null; dayHistCache = null; return true; };
  window.__ntaDebug.versionNewer = (candidate, current) => versionNewer(candidate, current || VERSION);
  window.__ntaDebug.readCount = (key) => {
    const name = String(key || '');
    countReadCache.delete(name);
    return readCount(name);
  };
  window.__ntaDebug.accuracyTrend = () => ({
    n: accDeltas.length,
    avg: accDeltas.length ? accDeltas.reduce((sum, n) => sum + n, 0) / accDeltas.length : null,
    deltas: accDeltas.slice(),
  });
  window.__ntaDebug.noteAccuracyDelta = (gameAcc, key = '') =>
    noteAccuracyDelta(Number(gameAcc), 'harness', String(key || ''));
  window.__ntaDebug.resetAccuracy = () => { resetAccuracyTrend(true); return true; };
  window.__ntaDebug.diagnostic = () => diagnosticReport();
  window.__ntaDebug.accuracyTitle = () =>
    (panel.refs && panel.refs.calDelta ? panel.refs.calDelta.title : null);
  window.__ntaDebug.paceProfile = () => paceProfile;
  window.__ntaDebug.paceSignature = () => disk.get(`${KEYS.wpmSeries}:signature`, '');
  // The account card target (the row the user reported) is seeded so the
  // ceiling check sees it drop.
  // Seed a whole account read in a fixture: the same path a real fetch uses.
  window.__ntaDebug.setAccountRead = (wpm, top) => {
    // A fixture that installs a read also installs its target: clear the lock
    // so applyCalibration adopts the new account pair.
    session.paceTargetWpm = 0;
    session.paceLockAverage = 0;
    session.paceLockTop = 0;
    session.pageWpm = 0;
    session.pageTop = 0;
    const result = applyCalibration({
      wpm: Number(wpm), bestWpm: Number(top), accuracy: 97, source: 'debug', races: 0,
    });
    updatePanel(true);
    return result;
  };
  // Fixture hook: a fresh session adopts the next good read as its fixed
  // target. Production never clears the lock while a session runs.
  window.__ntaDebug.clearPaceLock = () => {
    session.paceTargetWpm = 0;
    session.paceStartWpm = 0;
    session.paceLockAverage = 0;
    session.paceLockTop = 0;
    session.pageWpm = 0;
    session.pageTop = 0;
    return true;
  };
  window.__ntaDebug.setAccountTarget = (wpm) => {
    // A fixture that pins the card target: seed the row if no read happened.
    if (!accountStats) accountStats = { wpm: 0, targetWpm: 0, source: 'debug' };
    if (!accountStats) return null;
    accountStats.targetWpm = Math.max(0, wpmInt(Number(wpm)) || 0);
    return accountStats.targetWpm;
  };
  window.__ntaDebug.setPaceProfile = (name) => setPaceProfile(String(name || ''), { persist: false });
  window.__ntaDebug.paceRangeFor = (wpm) => wpmRangeFor(wpm);
  window.__ntaDebug.autoPace = () => ({
    range: paceRange(),
    account: accountStats ? { ...accountStats } : null,
    calibrated: calibratedRange ? { ...calibratedRange } : null,
    accuracy: calibratedAccuracy ? { ...calibratedAccuracy } : null,
    custom: { wpm: customWpm(), accuracy: customAccuracy() },
  });
  window.__ntaDebug.setCustomWpm = (value) => setCustomWpm(value);
  // Set the series of targets for a reproducible photo: without this, the target
  // of each capture depends on the random position of the series.
  window.__ntaDebug.pinTarget = (wpm, accuracy) => {
    const targetWpm = clamp(Math.round(Number(wpm) || 0), CONFIG.wpm.min, CONFIG.wpm.max);
    const targetAcc = clamp(Math.round(Number(accuracy) || 0), CONFIG.accuracy.min, CONFIG.accuracy.max);
    pinRaceTarget(targetWpm, targetAcc);
    if (window.__ntaDebug.paint) window.__ntaDebug.paint(true);
    return { wpm: targetWpm, accuracy: targetAcc };
  };
  window.__ntaDebug.clearPinTarget = () => {
    pinRaceTarget(null, null);
    if (window.__ntaDebug.paint) window.__ntaDebug.paint(true);
    return true;
  };
  // The two large numbers take their colour from the PROFILE series, which is
  // sorted when created: without fixing it, the same screenshot appears in
  // accent or amber depending on the profile in play. For screenshots only: it
  // does not write to disk, and clearProfileGoal restores the original strings
  // when the shot ends.
  let savedProfileGoal = null;
  window.__ntaDebug.pinProfileGoal = (wpm, accuracy) => {
    // A screenshot fixture, not a calibrated plan: pin the exact values the
    // baseline was captured with, whatever the account range is today.
    const goalWpm = clamp(Math.round(Number(wpm) || 0), 15, Math.max(16, wpmInt(CONFIG.wpm.hardCap) - 1));
    const goalAcc = clamp(Math.round(Number(accuracy) || 0), 88, 98);
    if (!savedProfileGoal) {
      // The LIVE card compares against the session snapshot, so a screenshot
      // needs both pinned: the series the panel reads and the target the race
      // was opened with.
      savedProfileGoal = {
        wpm: profile.wpm,
        accuracy: profile.accuracy,
        sessionWpm: session.paceTargetWpm,
        sessionAccuracy: session.paceAccuracy,
      };
    }
    profile.wpm = Array(CONFIG.sessions).fill(goalWpm);
    profile.accuracy = Array(CONFIG.sessions).fill(goalAcc);
    session.paceTargetWpm = goalWpm;
    session.paceAccuracy = goalAcc;
    if (window.__ntaDebug.paint) window.__ntaDebug.paint(true);
    return { wpm: profile.targetWPM, accuracy: profile.accuracyGoal };
  };
  window.__ntaDebug.clearProfileGoal = () => {
    if (!savedProfileGoal) return false;
    profile.wpm = savedProfileGoal.wpm;
    profile.accuracy = savedProfileGoal.accuracy;
    session.paceTargetWpm = savedProfileGoal.sessionWpm;
    session.paceAccuracy = savedProfileGoal.sessionAccuracy;
    savedProfileGoal = null;
    if (window.__ntaDebug.paint) window.__ntaDebug.paint(true);
    return true;
  };
  window.__ntaDebug.setCustomAccuracy = (value) => setCustomAccuracy(value);
  window.__ntaDebug.paceCenter = (stats) => effectivePaceCenter(stats || {});
  // The raw profile and the fields the reader picks, so a bad number can be
  // traced to the exact field that produced it.
  window.__ntaDebug.parseStats = (text) => statsFromText(String(text || ''), 'debug');
  window.__ntaDebug.navigationGuard = () => ({
    frame: window !== window.top,
    path: location.pathname,
    pageFrames: document.querySelectorAll('iframe').length,
    pageRead: 'dom only',
    storedPair: session.pageName === ((readPersistedUser() || {}).username || '')
      ? [Number(session.pageWpm) || 0, Number(session.pageTop) || 0] : [0, 0],
  });
  window.__ntaDebug.accountDump = () => {
    let user = null;
    try {
      const raw = JSON.parse(persistRaw());
      user = raw && raw.user ? JSON.parse(raw.user) : null;
    } catch { /* unreadable profile */ }
    const picked = readPersistedUser();
    // Every candidate carries why it was used or refused, so a failed read can
    // be diagnosed from the console without seeing the page.
    const candidate = (key) => {
      const value = user[key];
      const number = Number(value);
      if (!/wpm|speed/i.test(key)) return { field: key, value, verdict: 'not a speed field; ignored' };
      if (!Number.isFinite(number)) return { field: key, value, verdict: 'not a number; ignored' };
      if (number < 15 || number > 400) return { field: key, value, verdict: 'outside 15-400; ignored' };
      if (picked && key === picked.avgKey) return { field: key, value, verdict: 'picked as the average' };
      if (picked && key === picked.topKey) return { field: key, value, verdict: 'picked as the top' };
      if (picked && picked.wpm && picked.bestWpm && picked.bestWpm <= picked.wpm) return { field: key, value, verdict: 'top is not above the average; no target' };
      return { field: key, value, verdict: 'valid but another field was picked' };
    };
    return {
      user,
      picked,
      stats: accountStats ? { ...accountStats } : null,
      read: {
        at: accountReadAt, source: accountReadSource,
        average: accountPaceAverage, top: accountPaceTop, ok: hasAccountRead(),
      },
      attempts: lastAccountAttempts.slice(),
      page: pageStatCandidates.slice(),
      pageAttempts: pageStatAttempts.slice(),
      api: lastApiDump ? { ...lastApiDump } : null,
      candidates: user
        ? Object.keys(user).filter((key) => /wpm|speed|acc|race/i.test(key)).map(candidate)
        : [],
      target: {
        painted: sessionTargetWpm(),
        band: calibratedRange ? { ...calibratedRange } : null,
        profileTarget: profile.targetWPM,
      },
      known: readKnownPace(),
      rejected: rejectedRead || readRejected(),
    };
  };
  // The pure ceiling and the one that results from a top, so that the harness checks the
  // formula without having to read a real account.
  window.__ntaDebug.ceilingFor = (top) => ceilingFor(top);
  window.__ntaDebug.applyCeiling = (top) => applyCeiling(top);
  window.__ntaDebug.topPaceTarget = (top, average) => topPaceTarget(top, average);
  window.__ntaDebug.accountIdentity = () => readAccountIdentity();
  window.__ntaDebug.calibrationAccount = () => disk.get(KEYS.calibrationAccount, '');
  window.__ntaDebug.ensureCalibrationAccount = () => ensureCalibrationAccount();
  window.__ntaDebug.needsAccountRead = () => calibrationNeedsAccountRead;
  window.__ntaDebug.fetchAccountStats = () => fetchAccountStats();
  window.__ntaDebug.stickerChance = () => CONFIG.stickers.chance;
  window.__ntaDebug.progressWpm = (progress) => progressWpm(progress);
  window.__ntaDebug.lastProgress = () => session.lastProgress || null;
  window.__ntaDebug.liveCompareCsv = () => {
    const pair = livePickPair();
    return pair ? liveCompareCsv(pair) : null;
  };

  // Nitro: the harness checks the word choice and the two paths of
  // key (handleKeyPress and the actual Enter) without a real stroke.
  window.__ntaDebug.nitroTarget = (content, from, strategy) =>
    nitroTarget(String(content || ''), Number(from), strategy);
  window.__ntaDebug.shouldUseNitro = (content, index) => shouldUseNitro(String(content || ''), Number(index));
  window.__ntaDebug.nitroRest = () => nitroRestNow();
  window.__ntaDebug.autoNitro = () => CONFIG.useNitro !== false;
  window.__ntaDebug.setAutoNitro = (on) => setUseNitro(Boolean(on));
  window.__ntaDebug.backgroundFarm = () => backgroundFarm();
  window.__ntaDebug.setBackgroundFarm = (on) => setBackgroundFarm(Boolean(on));
  window.__ntaDebug.keepAlive = () => keepAliveDebug();
  window.__ntaDebug.setKeepAlive = (on) => setKeepAlive(Boolean(on));
  window.__ntaDebug.afkRequireKeepAlive = () => CONFIG.queue.afkRequireKeepAlive === true;
  window.__ntaDebug.setAfkRequireKeepAlive = (on) => setAfkRequireKeepAlive(Boolean(on));
  window.__ntaDebug.afkKeepAliveConfirmed = () => afkKeepAliveConfirmed();
  window.__ntaDebug.hiddenBlocked = () => hiddenBlocked();
  window.__ntaDebug.afkHiddenBlocked = (hidden) => afkHiddenBlocked(hidden !== false);
  window.__ntaDebug.prefs = () => readPrefs();
  window.__ntaDebug.afkFreezeGuard = () => CONFIG.queue.afkFreezeGuard !== false;
  window.__ntaDebug.setAfkFreezeGuard = (on) => setAfkFreezeGuard(on !== false);
  window.__ntaDebug.afkGuardDecision = () => afkFreezeGuardDecision();
  window.__ntaDebug.afkFreeze = () => ({ ...afkFreezeStats });
  window.__ntaDebug.resetAfkFreeze = () => resetAfkFreezeStats();
  window.__ntaDebug.notifications = () => ({ ...notificationInfo(), enabled: CONFIG.notifications.enabled === true });
  window.__ntaDebug.setNotifications = (on) => setNotifications(Boolean(on));
  window.__ntaDebug.flight = (limit) => flightEvents(limit);
  window.__ntaDebug.clearFlight = () => clearFlight();
  window.__ntaDebug.noteFlight = (kind, detail) => { noteFlight(String(kind || 'event'), String(detail || '')); return true; };
  window.__ntaDebug.flushFlight = () => { saveFlightNow(); return flightRing.length; };
  window.__ntaDebug.noteDq = () => { noteDisqualification(); return { streak: session.dqStreak, count: session.dqCount }; };
  window.__ntaDebug.nitroStrategy = () => CONFIG.nitroStrategy;
  window.__ntaDebug.setNitroStrategy = (value) => setNitroStrategy(String(value || ''));
  window.__ntaDebug.useNitro = (app) => useNitro(app);
  window.__ntaDebug.pressNitroKey = () => pressNitroKey();
  window.__ntaDebug.nitroPreview = () => (nitroPreview ? { ...nitroPreview } : null);
  window.__ntaDebug.updateState = () => updateState();
  window.__ntaDebug.updateBusy = () => updateChecking;
  window.__ntaDebug.checkForUpdate = (force) => checkForUpdate(Boolean(force));
  window.__ntaDebug.autoUpdate = () => autoUpdateState();
  window.__ntaDebug.setAutoUpdate = (on) => setAutoUpdate(Boolean(on));
  window.__ntaDebug.armAutoUpdate = () => {
    autoUpdateBlockedUntil = 0;
    if (!autoUpdateArm) armAutoUpdate();
    return autoUpdateState();
  };
  window.__ntaDebug.tickAutoUpdate = (advanceMs = 0) => autoUpdateTick(Number(advanceMs) || 0);
  window.__ntaDebug.installAutoUpdateNow = () => installAutoUpdateNow();
  window.__ntaDebug.cancelAutoUpdate = () => cancelAutoUpdate('user');
  window.__ntaDebug.lastAutoUpdate = () => window.__ntaAutoUpdateLast || null;
  window.__ntaDebug.verifyUpdate = (info) => verifyUpdateDownload(info || updateInfo());
  window.__ntaDebug.updateVerifyPlan = (info) => updateVerifyPlan(info || updateInfo());
  window.__ntaDebug.openUpdateDownload = () => openUpdateDownload();
  window.__ntaDebug.updateVerifying = () => Boolean(updateVerifying);
  window.__ntaDebug.noteUpdateBoot = () => noteUpdateBoot();
  window.__ntaDebug.live = () => liveSituation();
  window.__ntaDebug.calibrationAuto = () => CONFIG.calibration.auto === true;
  window.__ntaDebug.calibrationHealth = () => ({
    calibrating,
    error: calibrationError,
    failures: calibrationFailures,
    retryIn: Math.max(0, calibrationRetryAt - Date.now()),
    raceMark: calibrationRaceMark,
  });
  window.__ntaDebug.muteAccountReload = (ms = 2000) => {
    accountReloadMutedUntil = Date.now() + Math.max(0, Number(ms) || 0);
    return accountReloadMutedUntil;
  };
  window.__ntaDebug.refreshCalibration = () => refreshCalibration();
  // The harness tests the refresh cooldown after a failure; the backoff lives
  // only in memory, so the harness clears it instead of waiting 2 or 15 minutes.
  window.__ntaDebug.clearCalibrationBackoff = () => {
    calibrationRetryAt = 0;
    calibrationFailures = 0;
    return true;
  };

  // The harness stops this copy without touching the keyboard: the guard must release the
  // record on the next heartbeat for the other copy to take over.
  window.__ntaDebug.stop = () => panic('debug stop');
  window.__ntaDebug.manualStop = () => panic('manual test stop', 0, true);
  window.__ntaDebug.runAuto = () => runAuto();
  window.__ntaDebug.autoRunning = () => Boolean(session.running);
  window.__ntaDebug.autoStartAllowed = () => autoStartAllowed();
  window.__ntaDebug.manualStopActive = () => manualStopActive();
  window.__ntaDebug.resume = () => resumeAuto();
  // The evidence that seeds history needs a real paint without depending on
  // the tab being visible or the 1.5 s cache.
  window.__ntaDebug.panelRefresh = () => {
    todayCache = null;
    todayCacheAt = 0;
    dayHistCache = null;
    dayHistCacheRaw = '';
    dayHistCacheAt = 0;
    updatePanel(true);
    return true;
  };

  // Panel refs map with one identity per node. The harness verifies that
  // two refs do not share an element and that a ref with a data-field points to its own;
  // This is how you hunt for a wide selector that steals the row of another card.
  window.__ntaDebug.refsAudit = () => {
    if (!panel.refs) return null;

    const ids = new Map();
    const out = {};
    let next = 0;

    for (const [key, el] of Object.entries(panel.refs)) {
      if (!el) {
        out[key] = { id: null, field: null };
        continue;
      }

      if (!ids.has(el)) ids.set(el, `n${++next}`);
      out[key] = {
        id: ids.get(el),
        field: typeof el.getAttribute === 'function' ? el.getAttribute('data-field') : null,
      };
    }

    return out;
  };

  // Pure context matrix: the harness checks precedence and text without touching
  // the engine or waiting for each state to happen.
  window.__ntaDebug.panelContextFor = (patch = {}) => derivePanelContext({
    now: Date.now(),
    ...patch,
  });

  // Status of the three limits and if any have already been reached. The harness uses it to
  // test the edges; in the normal flow no one calls him.
  window.__ntaDebug.session = () => ({
    races: session.races,
    xp: session.xp,
    gaps: session.gapSamples.length,
    nitroRaces: session.nitroRaces,
    nitroCharsTotal: session.nitroCharsTotal,
    dailyRaceLimit: session.dailyRaceLimit,
    dailyXpLimit: session.dailyXpLimit,
    dailyRaces: dailyCaps().races,
    dailyXp: dailyCaps().xp,
    dailyReached: dailyLimitReached(),
    activeOn: session.activeOn,
    activeStart: session.activeStart,
    activeEnd: session.activeEnd,
    activeDays: session.activeDays,
    dayOff: session.dayOff,
    activeOpen: activeWindow().open,
    activeNextAt: activeWindow().nextAt,
    tandaStartedAt: session.tandaStartedAt,
    raceLimit: session.raceLimit,
    effectiveRaceLimit: effectiveRaceLimit(),
    timeLimit: session.timeLimit,
    xpLimit: session.xpLimit,
    reached: limitReached(),
    reason: capReason(),
    timeLeft: timeLimitLeft(),
    stopped: session.stopped,
    running: session.running,
    typing: session.typing,
    paused: session.paused,
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    chars: session.chars,
    correct: session.correct,
    errors: session.errors,
    sentKeys: session.sentKeys,
    siteTargetCap: Number(session.siteTargetCap) || 0,
  });

  // Advance the race counters without waiting for races to arrive. It only
  // writes in memory: it does not save the day summary or history.
  window.__ntaDebug.patchSession = (patch = {}) => {
    for (const key of ['races', 'xp', 'tandaStartedAt', 'raceLimit', 'timeLimit', 'xpLimit', 'dailyRaceLimit', 'dailyXpLimit', 'dailyMinuteLimit', 'activeOn', 'activeStart', 'activeEnd', 'activeDays', 'nitroRaces', 'nitroCharsTotal', 'lastEndAt', 'sumRaces', 'sumWpm', 'sumTarget', 'sumAcc', 'carefulRaces', 'paceStartWpm', 'paceTargetWpm', 'paceAccuracy', 'siteDelayScale', 'pendingSiteDelayScale', 'siteTargetCap']) {
      const value = Number(patch[key]);
      if (Number.isFinite(value)) session[key] = Math.max(0, value);
    }
    // The harness can also seed the race clock and its samples.
    for (const key of ['startedAt', 'endedAt', 'chars', 'nitroChars', 'correct', 'errors', 'pos', 'total', 'startIndex', 'lastAcceptedAt']) {
      if (patch[key] === undefined) continue;
      const value = Number(patch[key]);
      if (Number.isFinite(value)) session[key] = Math.max(0, value);
    }
    if (patch.clockDone !== undefined) session.clockDone = Boolean(patch.clockDone);
    // Break state is part of the context the harness photographs: without being
    // able to clear it, a previous check leaves the next screenshot with the break
    // header and a different baseline per runner.
    if (patch.breakUntil !== undefined) {
      session.breakUntil = Math.max(0, Number(patch.breakUntil) || 0);
    }
    // The harness can also photograph the panel in racing state without
    // real typing; it does not touch any other part of the flow.
    if (patch.typing !== undefined) session.typing = Boolean(patch.typing);
    if (patch.stopped !== undefined) session.stopped = Boolean(patch.stopped);
    if (patch.closed !== undefined) session.closed = Boolean(patch.closed);
    if (Number.isFinite(Number(patch.raceWpmDrift))) session.raceWpmDrift = Number(patch.raceWpmDrift);
    if (Number.isFinite(Number(patch.raceAccDrift))) session.raceAccDrift = Number(patch.raceAccDrift);
    if (Array.isArray(patch.clockSamples)) {
      session.clockSamples = patch.clockSamples.map(Number).filter(Number.isFinite);
    }
    if (patch.lastHudWpm !== undefined) session.lastHudWpm = Math.max(0, Number(patch.lastHudWpm) || 0);
    // The nitro can also be seeded: the harness tests its choice and its two
    // key paths without waiting for a race to arrive.
    if (patch.trim !== undefined) session.trim = clamp(Number(patch.trim) || 1, 0.9, 1.1);
    if (patch.nitroDone !== undefined) session.nitroDone = Boolean(patch.nitroDone);
    if (patch.nitroTries !== undefined) session.nitroTries = Math.max(0, Number(patch.nitroTries) || 0);
    updatePanel();
  };

  // The harness draws the pace graph without waiting for a race: it empties the
  // samples and adds values in the same way as actual sampling.
  window.__ntaDebug.rhythmReset = () => rhythmReset();
  window.__ntaDebug.rhythmAdd = (value) => rhythmAdd(Number(value));

  // A run recorded by the normal path (recordRace) and the choice state between
  // copies. They test real XP and the guard without typing a real race.
  window.__ntaDebug.recordRace = () => recordRace();
  window.__ntaDebug.clearHistory = () => { clearHistory(); return true; };
  window.__ntaDebug.countRace = () => countRace();
  window.__ntaDebug.freshTanda = (reason) => startFreshTanda(String(reason || ''));
  window.__ntaDebug.tandaSummary = () => tandaSummary();
  // Each key in the real loop goes through noteKeystroke; the harness uses the
  // same path to test the clean streak without typing a race.
  window.__ntaDebug.keyStroke = (ok = true) => noteKeystroke(Boolean(ok));
  window.__ntaDebug.cleanStreak = () => ({
    now: session.cleanStreak,
    best: session.cleanBest,
    pulseAt: session.streakPulseAt,
  });
  window.__ntaDebug.missStreak = () => ({
    now: session.missStreak,
    worst: session.missWorst,
  });

  // The harness applies the official package in the same way as the game and reads
  // the contribution saved to check the correction of the average.
  window.__ntaDebug.serverWpm = (value, key = '') => applyServerWpm(Number(value), String(key || ''));
  // Closing of the race with a prize along the same path as the game event.
  window.__ntaDebug.applyRaceResult = (result = {}) => {
    applyRaceResult({ ...result }, 'debug');
    return raceHistory[raceHistory.length - 1] || null;
  };
  window.__ntaDebug.sessionTotals = () => {
    const avg = tandaAverages();
    return {
      sumRaces: session.sumRaces,
      sumWpm: Math.round(session.sumWpm * 100) / 100,
      sumAcc: Number(session.sumAcc) || 0,
      avg: avg ? Number(avg.wpm.toFixed(2)) : null,
      ledger: Array.isArray(session.sumWpmLedger)
        ? session.sumWpmLedger.map((item) => ({ ...item }))
        : [],
    };
  };
  // The harness verifies that the official redid the rhythm calibration from the
  // same base and that the slope survives the session photo.
  window.__ntaDebug.autocalibrate = (row = null) => {
    autocalibrate(row || raceHistory[raceHistory.length - 1] || null);
    return window.__ntaDebug.trimState();
  };
  window.__ntaDebug.trimState = () => {
    // The target the trim corrects against is the race target (with the day
    // curve), not the session center: it is the number the bot types this race at
    // and the official package is measured against.
    const target = raceWpm();
    return {
      trim: Math.round(session.trim * 10000) / 10000,
      at: session.trimAt,
      base: session.trimBase,
      applied: session.trimApplied,
      target,
      targetAt: session.trimTarget,
      min: Math.max(0.9, target / paceCap()),
    };
  };
  // The queue advances the series just as it closes: the harness reproduces that change of
  // goal before delivering the official package.
  window.__ntaDebug.advanceSessions = () => {
    advanceSessions();
    return window.__ntaDebug.trimState();
  };
  window.__ntaDebug.hudWpm = (force = true) => hudWpm(Boolean(force));
  window.__ntaDebug.hudStats = (force = true) => hudMetrics(Boolean(force));
  window.__ntaDebug.hudAccuracy = (force = true) => hudAccuracy(Boolean(force));
  window.__ntaDebug.hudForGuard = (typed = 60) => hudForGuard(Number(typed) || 0);
  window.__ntaDebug.siteResult = () => siteResultFromDom();
  window.__ntaDebug.applySiteResultToLast = (result) => {
    const row = raceHistory[raceHistory.length - 1];
    return applySiteResult(row, result, 'test');
  };
  window.__ntaDebug.raceState = () => {
    const state = findRaceState();
    return state ? {
      started: Boolean(state.started),
      startStamp: Number(state.startStamp) || 0,
      secs: Number(state.secs) || 0,
      raceStatus: state.raceStatus || '',
    } : null;
  };
  // Per-race acceptance: sent keys against the site's own typed count and the
  // measure the site printed. `allAccepted` is true only when the site counted
  // every key the engine sent.
  window.__ntaDebug.siteAcceptance = () => siteAcceptanceSnapshot();
  window.__ntaDebug.acceptanceWindow = () => acceptanceWindow();
  window.__ntaDebug.acceptanceLimit = () => {
    const best = acceptanceLimit();
    return best || {
      race: null,
      siteWpm: null,
      reason: raceHistory.length ? 'no race has sent and accepted keys with a site result yet' : 'no races recorded',
    };
  };
  window.__ntaDebug.lastComparison = () => {
    const row = raceHistory[raceHistory.length - 1];
    return row ? {
      race: row.raceNumber,
      target: row.plannedTarget ?? row.target,
      engine: row.engineWpm ?? row.modelWpm,
      site: row.siteWpm,
      accuracy: row.siteAccuracy,
      source: row.siteSource,
    } : null;
  };
  // Race server connection notice: the harness checks the
  // detector and the exit (garage) without waiting for a connection to drop.
  window.__ntaDebug.connectionText = (text) => looksLikeConnectionError(String(text || ''));
  window.__ntaDebug.raceErrorKind = (text) => raceErrorKind(String(text || ''));
  window.__ntaDebug.resetRaceErrorCooldown = () => {
    lastConnExitAt = 0;
    lastNeedGarageAt = 0;
    lastNeedLoginAt = 0;
  };
  window.__ntaDebug.disqualifiedText = (text) => looksDisqualified(String(text || ''));
  window.__ntaDebug.connectionError = () => ({ seen: connErrorSeenAt, exit: lastConnExitAt });
  window.__ntaDebug.connectionExit = () => {
    lastConnExitAt = 0;
    return abandonRaceForConnectionError();
  };
  // The clean-streak penalty is tested without touching the network: the
  // harness injects the warning and checks that no button is pressed and that the
  // wait is saved.
  window.__ntaDebug.recoverDq = () => recoverFromDqModal();
  window.__ntaDebug.terminalBanText = (text) => looksTerminalBan(String(text || ''));
  window.__ntaDebug.terminalBan = (text) => handleTerminalBan(String(text || ''));
  window.__ntaDebug.terminalActive = () => terminalBanActive();
  window.__ntaDebug.resetTerminalBan = () => {
    terminalBanNoted = false;
    return true;
  };
  window.__ntaDebug.siteBlock = () => siteBlockedUntil();
  window.__ntaDebug.clearSiteBlock = () => {
    disk.remove(DQ_BLOCK_UNTIL);
    disk.remove(DQ_BLOCK_STAGE);
    disk.remove(DQ_BLOCK_CHECKED_AT);
    session.breakUntil = 0;
    saveCounters();
    return true;
  };
  window.__ntaDebug.perf = () => ({ ...perfCounters });
  // Measured startup: how long does the IIFE take from its first instruction to
  // the end of boot(), and how many times the CSS and HTML of the panel were armed.
  // In the garage both counters have to remain at zero.
  window.__ntaDebug.boot = () => ({
    startedAt: BOOT_STARTED_AT,
    readyAt: BOOT_READY_AT,
    ms: BOOT_READY_AT ? Math.round(BOOT_READY_AT - BOOT_STARTED_AT) : null,
    cssBuilds: perfCounters.panelCssBuilds,
    htmlBuilds: perfCounters.panelHtmlBuilds,
  });
  window.__ntaDebug.paintEveryMs = () => panelPaintEveryMs();
  window.__ntaDebug.typing = () => Boolean(session.typing);
  // Pure cadence sample: how long the engine takes per key at a given target.
  // Raising the ceiling only changes the panel number if the cadence never gets
  // there, so the harness measures the engine, not the label. It also exposes the
  // current race target and the drift band that can be avoided, so the harness
  // can check that two races are not the same screenshot.
  window.__ntaDebug.raceTarget = () => {
    const boost = winChallengeBoostNow();
    return {
      wpm: raceWpm(),
      planned: plannedRaceWpm(),
      boost: boost.boost,
      boostKind: boost.kind,
      boostReason: boost.reason,
      boostTarget: winBoostTargetNow(),
      band: wpmRangeFor(sessionTargetWpm()),
      curve: dayCurveAt(),
      accuracy: raceAccuracyGoal(),
      accuracyBand: { min: CONFIG.accuracy.min, max: CONFIG.accuracy.max },
      sessionWpm: sessionTargetWpm(),
      sessionAccuracy: sessionTargetAccuracy(),
      race: Number(session.races) + 1,
      ramp: sessionRampWpm(),
      rampFrom: sessionPaceStart(),
      rampRaces: CONFIG.calibration.rampRaces,
      // The race row prints planned + drift; report the same integer the panel
      // shows so the two values cannot disagree by one rounding step.
      drift: raceWpm() - plannedRaceWpm(),
      accDrift: Number(session.raceAccDrift) || 0,
    };
  };
  window.__ntaDebug.raceWpmFor = (base, drift) => raceWpmAt(base, drift);
  window.__ntaDebug.paceRampFor = (start, target, race, races) => paceRampTarget(start, target, race, races);
  window.__ntaDebug.accuracyBandFor = (value, history) => accuracyBandFor(value, history);
  // Rhythm with deviation cut to the calibrated band: the harness checks the
  // trim with the floor and ceiling without depending on the actual time.
  window.__ntaDebug.raceWpmInBand = (planned, drift) => raceWpmInBand(Number(planned), Number(drift) || 0);
  // Calendar: diurnal curve. `at` explicit so that the harness can
  // ask for an hour without touching the machine clock.
  window.__ntaDebug.calendar = (at = Date.now()) => ({ curve: dayCurveAt(at) });
  window.__ntaDebug.dayCurve = (hour) => dayCurve(hour);
  window.__ntaDebug.localDayKey = (at) => localDayKey(at);
  window.__ntaDebug.rollRaceDrift = () => rollRaceDrift();
  window.__ntaDebug.paceSample = (target, keys = 2000) => {
    const text = 'the quick brown fox jumps over the lazy dog and then some more words to type ';
    const count = Math.max(2, Math.round(Number(keys) || 2000));
    const wpm = Number(target) > 0 ? Number(target) : sessionTargetWpm();
    // Trim and careful mode are session state, not model state: the sample is
    // taken with both neutralized to measure engine cadence, not what the session
    // asks for today.
    const savedTrim = session.trim;
    const savedCareful = session.carefulRaces;
    const savedSpread = session.nitroSpread;
    const savedFatigue = fatigueAt;
    let total = 0;
    session.trim = 1;
    session.carefulRaces = 0;
    // Nitro debt and fatigue are not the model either: they add fixed milliseconds
    // per key, and a fixed cost weighs more the faster the pace (measured: 3% at
    // 196 WPM, 1% at 110). Measuring the engine means measuring without them.
    session.nitroSpread = 0;
    fatigueAt = 0;
    try {
      for (let i = 1; i < count; i++) total += nextDelay(text, i % (text.length - 1), wpm);
    } finally {
      session.trim = savedTrim;
      session.carefulRaces = savedCareful;
      session.nitroSpread = savedSpread;
      fatigueAt = savedFatigue;
    }
    const msPerChar = total / (count - 1);
    // The game counts accepted characters over the whole race, so an error
    // costs its extra keystroke plus the correction pause. Discounting the raw
    // cadence by the mistake rate alone leaves the correction out and reads the
    // pace high, especially outside the 98-99% band. This is the same budget
    // `baseDelay` uses, measured on the sample cadence.
    const accuracy = clamp(raceAccuracyGoal(), 50, 100);
    const acceptedMsPerChar = acceptedMsForTyping(
      msPerChar,
      accuracy,
      average(CONFIG.humanize.correctionMs)
    );
    return {
      target: wpm,
      keys: count,
      msPerChar: Number(msPerChar.toFixed(2)),
      accuracy,
      rawWpm: Number((60000 / (msPerChar * 5)).toFixed(1)),
      wpm: Number((60000 / (acceptedMsPerChar * 5)).toFixed(1)),
    };
  };
  // A full race of the same rollError path the engine uses. The harness reads
  // the realized accuracy instead of trusting the session label.
  window.__ntaDebug.accuracyTrial = (goal, chars = 2000, trials = 4) => {
    const count = clamp(Math.round(Number(chars) || 2000), 10, 20000);
    const runs = clamp(Math.round(Number(trials) || 4), 1, 20);
    const savedPin = pinnedRaceTarget;
    pinnedRaceTarget = null;
    const saved = {
      paceAccuracy: session.paceAccuracy,
      raceAccDrift: session.raceAccDrift,
      raceAccPhase: session.raceAccPhase,
      chars: session.chars,
      total: session.total,
      errors: session.errors,
      errorBudget: session.errorBudget,
      lastErrorAt: session.lastErrorAt,
    };
    const text = 'x'.repeat(count);
    const requested = clamp(
      Number.isFinite(Number(goal)) ? Number(goal) : 97,
      CONFIG.accuracy.min,
      CONFIG.accuracy.max
    );
    let errors = 0;
    try {
      for (let run = 0; run < runs; run++) {
        session.paceAccuracy = requested;
        session.raceAccDrift = 0;
        session.raceAccPhase = 0;
        session.total = count;
        session.chars = 0;
        session.errors = 0;
        session.errorBudget = 0;
        session.lastErrorAt = 0;
        for (let i = 0; i < count; i++) {
          session.chars = i;
          if (rollError(text)) errors++;
        }
      }
    } finally {
      session.paceAccuracy = saved.paceAccuracy;
      session.raceAccDrift = saved.raceAccDrift;
      session.raceAccPhase = saved.raceAccPhase;
      session.chars = saved.chars;
      session.total = saved.total;
      session.errors = saved.errors;
      session.errorBudget = saved.errorBudget;
      session.lastErrorAt = saved.lastErrorAt;
      pinnedRaceTarget = savedPin;
    }
    const typed = count * runs;
    return {
      goal: Math.round(requested * 10) / 10,
      realized: Math.round((100 * (1 - errors / typed)) * 100) / 100,
      errors,
      typed,
      trials: runs,
    };
  };
  // Pure test of the governor without touching the real race: save and restore
  // the three counters used by paceCapWait. The clock is optional so that the
  // harness can go through an entire race without waiting in real time.
  window.__ntaDebug.paceCapWaitFor = (startedAt, chars, nitroChars = 0, now = Date.now()) => {
    // The harness tests the governor itself. Calling paceCapWait() here would
    // return the policy skip (target under the ceiling) and hide a hold that
    // the pure governor still computes.
    const typed = Math.max(0, (Number(chars) || 0) - (Number(nitroChars) || 0));
    return paceGovernorAt(Number(startedAt) || 0, typed,
                          Number(now) || Date.now()).wait;
  };
  // The pure core, without effects: returns withholding and debt without cutting.
  window.__ntaDebug.paceGovernorFor = (startedAt, typed, now) =>
    paceGovernorAt(Number(startedAt) || 0, Number(typed) || 0, Number(now) || Date.now());
  // Ceiling constants, so that the harness does not repeat the magic numbers.
  window.__ntaDebug.wpmCeiling = () => ({
    cap: CONFIG.wpm.hardCap,
    dqGuardMs: CONFIG.dqGuardMs,
    maxHold: paceGovernorAt(1, 1, 1).maxHold,
    msPerChar: 60000 / ((CONFIG.wpm.hardCap - 1) * 5),
  });
  window.__ntaDebug.startup = () => ({
    nodes: panel.host && panel.host.shadowRoot
      ? panel.host.shadowRoot.querySelectorAll('*').length
      : 0,
    createdNodes: perfCounters.panelNodes,
    views: panel.host && panel.host.shadowRoot
      ? panel.host.shadowRoot.querySelectorAll('.view').length
      : 0,
    storageReads: perfCounters.storageReads,
    storageKeys: perfCounters.storageKeys,
    at: Date.now(),
  });
  window.__ntaDebug.hydrateAllViews = () => {
    for (const name of ['tune', 'log', 'info']) hydrateView(name);
    return window.__ntaDebug.startup();
  };
  window.__ntaDebug.perfReset = () => {
    for (const key of Object.keys(perfCounters)) perfCounters[key] = 0;
    if (window.__ntaResetStorage) window.__ntaResetStorage();
    return { ...perfCounters };
  };
  window.__ntaDebug.paint = (force = false) => {
    updatePanel(Boolean(force));
    return { ...perfCounters };
  };
  // Live reading and formula of the recent rhythm: the harness checks the number and
  // the race prompt is silent without waiting to type an entire race.
  const liveSamples = (samples = []) => (Array.isArray(samples) ? samples : [])
    .map((item) => ({
      at: Number(item && item.at),
      typed: Number(item && item.typed),
      errors: Number(item && item.errors),
    }))
    .filter((item) => Number.isFinite(item.at) && Number.isFinite(item.typed));
  // The 4 Hz tick, for the harness: it must prefer the site exactly like the
  // full repaint does.
  window.__ntaDebug.tickLive = () => {
    updateLiveReadout();
    return true;
  };
  window.__ntaDebug.liveReadout = () => {
    const measured = session.chars > 0;
    const acceptedAt = Number(session.lastAcceptedAt) || 0;
    const age = acceptedAt ? Math.max(0, Date.now() - acceptedAt) : null;
    const recent = liveRecentNow();
    return {
      wpm: measured ? wpmNow() : 0,
      accuracy: measured ? accuracyNow() : 100,
      pace: recent ? recent.pace : null,
      recentAccuracy: recent ? recent.accuracy : null,
      age,
      stale: Boolean(session.typing && !session.endedAt && age !== null && age > 2500),
      typed: Math.max(0, session.chars - session.nitroChars),
    };
  };
  window.__ntaDebug.liveRecentFrom = (samples = []) => liveRecentFrom(liveSamples(samples));
  // The harness seeds the short window to check the painted number without
  // waiting six seconds of real typing.
  window.__ntaDebug.seedLiveRecent = (samples = []) => {
    liveRecentKey = `${session.startedAt}:${session.endedAt}`;
    liveRecentSamples = liveSamples(samples);
  };
  window.__ntaDebug.calibrateClock = () => calibrateRaceClock(
    Date.now(), hudWpm(), Math.max(0, session.chars - session.nitroChars),
  );
  window.__ntaDebug.clock = () => ({
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    done: session.clockDone,
    samples: Array.isArray(session.clockSamples) ? session.clockSamples.slice() : [],
    wpm: wpmNow(),
    hud: Number(session.lastHudWpm) || null,
  });

  // The harness seeds history without typing ten races: it checks the card
  // (time, place, XP, WPM) through the same render the panel uses. Gaps between
  // races: the harness seeds them and measures them on the same path as the game
  // (noteRaceStart), without waiting for two real races.
  window.__ntaDebug.seedGaps = (list = []) => {
    session.gapSamples = (Array.isArray(list) ? list : [])
      .map((ms) => Number(ms))
      .filter((ms) => Number.isFinite(ms) && ms > 0 && ms <= GAP_MAX_MS)
      .slice(-GAP_SAMPLES);
    if (panel.refs) updatePanel();
    return session.gapSamples.length;
  };
  window.__ntaDebug.gaps = () => session.gapSamples.slice();
  window.__ntaDebug.noteRaceStart = (at) => noteRaceStart(Number(at) || Date.now());
  window.__ntaDebug.daily = () => dailyCaps();
  window.__ntaDebug.setDailyCounts = (races, xp) => {
    dailyCountsOverride = {
      races: Math.max(0, Number(races) || 0),
      xp: Math.max(0, Number(xp) || 0),
    };
    updatePanel();
    return dailyCaps();
  };
  window.__ntaDebug.clearDailyCounts = () => {
    dailyCountsOverride = null;
    updatePanel();
  };
  // Without header data the row cannot create an average.
  window.__ntaDebug.parseLiveCsv = (text) => parseLiveCsv(String(text || ''));
  window.__ntaDebug.parseLiveJson = (text) => parseLiveJson(String(text || ''));
  window.__ntaDebug.active = () => activeWindow();
  window.__ntaDebug.activeAt = (start, end, hour, minute = 0, dayOffset = 0, days = 127) => {
    const at = new Date();
    at.setDate(at.getDate() + dayOffset);
    at.setHours(hour, minute, 0, 0);
    return activeWindowAt({ on: true, start, end, days }, at.getTime());
  };
  window.__ntaDebug.activeGateAt = (start, end, hour, minute = 0, dayOffset = 0, days = 127) => {
    const at = new Date();
    at.setDate(at.getDate() + dayOffset);
    at.setHours(hour, minute, 0, 0);
    return gateFromActiveWindow(activeWindowAt({ on: true, start, end, days }, at.getTime()));
  };
  window.__ntaDebug.seedHistory = (rows = []) => {
    raceHistory = (Array.isArray(rows) ? rows : [])
      .filter((item) => item && Number.isFinite(item.wpm) && Number.isFinite(item.acc))
      .slice(-CONFIG.historySize)
      .map((item) => ({ ...item, at: Number.isFinite(item.at) ? item.at : Date.now() }));
    try { localStorage.setItem(KEYS.history, JSON.stringify(raceHistory)); } catch { /* blocked */ }
    if (panel.refs) {
      panel.historySig = '';
      // Seeding is not closing a race: the result flash does not go off
      // for a photo of the harness.
      panel.resultSig = undefined;
      panel.resultCount = undefined;
      renderHistory();
    }
    return raceHistory.length;
  };
  window.__ntaDebug.seedTandaLog = (rows = []) => {
    tandaLog = (Array.isArray(rows) ? rows : [])
      .filter((item) => item && Number.isFinite(item.at) && Number.isFinite(item.races))
      .slice(-CONFIG.tandaLogSize);
    return tandaLog.length;
  };
  window.__ntaDebug.seedLivePasses = (rows = []) => {
    livePasses = (Array.isArray(rows) ? rows : [])
      .filter((item) => item && item.at)
      .slice(-10);
    return livePasses.length;
  };
  // Read-only view for the account-switch check: the persisted keys are only
  // half of the isolation rule, the in-memory copies must clear too.
  window.__ntaDebug.accountState = () => ({
    history: raceHistory.length,
    tanda: tandaLog.length,
    passes: livePasses.length,
    paceStart: session.paceStartWpm,
    paceTarget: session.paceTargetWpm,
    paceAccuracy: session.paceAccuracy,
  });
  // A Season snapshot can be read, parsed and repainted without opening Season:
  // the harness passes a test DOM and checks the same path as the website.
  window.__ntaDebug.season = () => seasonRead();
  window.__ntaDebug.parseSeason = (root) => parseSeasonPage(root || document);
  window.__ntaDebug.paintSeason = () => {
    panel.seasonSig = '';
    paintSeason(true);
    return seasonRead();
  };
  // The harness forces the repainting of the race panel to check the
  // bridge of the Mystery Box without waiting for the beat.
  window.__ntaDebug.paintPanel = () => {
    updatePanel();
  };
  window.__ntaDebug.captureSeason = () => captureSeasonPage();
  window.__ntaDebug.seasonRefresh = (force = true) => seasonRefreshFromUser(Boolean(force));
  window.__ntaDebug.seasonUserXp = () => seasonUserXp();
  window.__ntaDebug.seasonPace = () => seasonPace(seasonRead());
  window.__ntaDebug.seasonAlerts = () => seasonAlertText(seasonRead());
  window.__ntaDebug.seasonXpPerRace = () => seasonXpPerRace();

  window.__ntaDebug.tabLease = () => tabLeaseInfo();
  window.__ntaDebug.typingLock = () => ({
    supported: typingLocksAvailable(),
    held: typingLockHeld,
  });
  window.__ntaDebug.acquireTypingLock = (options = {}) => acquireTypingLock(options);
  window.__ntaDebug.claimTabLease = (reason = '', force = false) =>
    claimTabLease(String(reason || ''), Boolean(force));
  window.__ntaDebug.claimTabLeaseAtomic = (reason = '', force = false) =>
    claimTabLeaseAtomic(String(reason || ''), Boolean(force));
  window.__ntaDebug.tabAction = (reason, action) => runTabAction(reason, action);
  window.__ntaDebug.dropTabLease = () => releaseTabLease(true);
  // The choice of copy, on a lying record: the harness checks
  // that with six copies the turn does not change only when the record is cut.
  window.__ntaDebug.electInstance = (key, id, since, staleMs) => electInstance(key, id, since, staleMs);
  // Normal release (without force), for the bench: check that a tab releases the
  // lease even if the other copy wrote it.
  window.__ntaDebug.releaseLease = () => releaseTabLease();
  // The copy that does not paint the panel (createPanel reuses the existing one)
  // keeps its own warning ring; the harness reads the real source, not just the
  // DOM of the first copy's panel.
  window.__ntaDebug.notices = () => noticeRing.map((item) => item.text);
  // The visual harness seeds a fixed ring: previous tests leave warnings
  // from other tabs that are not part of the photo being compared.
  window.__ntaDebug.freezeNotices = (on) => {
    noticesFrozen = Boolean(on);
    return noticesFrozen;
  };
  window.__ntaDebug.seedNotices = (rows) => {
    noticeRing.length = 0;
    for (const row of Array.isArray(rows) ? rows.slice(-NOTICE_RING) : []) {
      noticeRing.push({ at: Number(row && row.at) || Date.now(), text: String((row && row.text) || '') });
    }
    // Same length and same mark as the previous ring: without invalidating the
    // signature, paintLogLists is rebuilt from current data and leaves the old DOM
    // in the screenshot.
    if (panel) panel.noticeSig = '';
    return noticeRing.length;
  };
  window.__ntaDebug.role = () => {
    const standby = standbyActive();
    let frame = null;
    try {
      if (window.top !== window) frame = window.top.__ntaFrame || null;
    } catch { frame = null; }
    return {
      id: guardId,
      primary: primaryRole && tabPrimary,
      local: primaryRole,
      peers: peerCount,
      standby,
      tab: tabLeaseInfo(),
      typingLock: typingLockHeld,
      typing: session.typing,
      frame: frame ? { standby: frame.standby, typing: frame.typing } : null,
    };
  };

