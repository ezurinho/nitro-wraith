
  /* ==========================================================================
   * 13. BOOT
   * ========================================================================== */
  function boot() {
    // The instance registry is set up before work is split: both halves of the
    // script need it to know how many copies exist and which one leads.
    guardId = INSTANCE_ID;
    guardSince = Date.now();

    // Keep-alive is opt-in: if it was on in the previous session, try to start
    // it now. Without a gesture AudioContext stays suspended and the first
    // click (captured by bindKeepAliveGesture) unlocks it.
    syncKeepAlive();

    // Auto-update: one check at boot, one when the network returns and one
    // when the tab regains focus. The periodic check still lives in the panel.
    if (!window.__ntaDryProbe && window.top === window) {
      noteUpdateBoot();
      checkForUpdate();
      addEventListener('online', () => checkForUpdate(true));
      addEventListener('focus', () => checkForUpdate());
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) checkForUpdate();
      });
    }

    // The turn is also renewed by the Worker clock, not only by the panel
    // heartbeat: while hidden, the tab keeps farming and the lease cannot expire.
    if (!window.__ntaDryProbe) leaseBeat();

    // The session notice is watched in the top window and the race frame,
    // never in ads: there is no session to renew there and their documents do
    // not belong to the game.
    const inRaceFrame = /^\/race(\/|$)/.test(location.pathname);
    if (window.top === window || inRaceFrame) startSessionWatcher();

    // Top window: queue and recovery only. Typing lives inside the race iframe,
    // so no panel is created here and the keyboard is left alone.
    if (window.top === window) {
      // The garage already has the account XP and season bootstrap: get the
      // card ready before the race iframe reads it.
      seasonRefreshFromUser(true);
      setTimeout(() => seasonRefreshFromUser(true), 2000);
      // The weekly league read runs once at boot and again from the race
      // panel on its own timer. On /leagues the standings table is read too.
      leagueBoot();

      // /season has no queue or panel: take the season snapshot and save it
      // for the race panel to read.
      if (/^\/season(\/|$)/.test(location.pathname)) {
        captureSeasonPage();
        return;
      }
      // The garage panel shows the account read and the queue waits for it
      // before opening a race: read the account here at boot, not only when
      // the tab comes back.
      maybeCalibrate();
      // Dry-run probe: check the version without arming the queue or pressing
      // Race Now. Only `npm run live -- --dry-run --inject` turns it on.
      if (!window.__ntaDryProbe) runQueue();
      return;
    }

    // A frame that ends at /login means its session died: there is no game to
    // wait for here and the login screen cannot be resolved from inside. Tell
    // the top window BEFORE discarding the frame; otherwise it is dropped
    // silently and the page stays at /race with no race until the watcher
    // reloads it.
    if (/^\/login(\/|$)/.test(location.pathname)) {
      notifyTopNeedLogin();
      return;
    }

    // The race app is the only frame that navigates to /race; the rest are ads
    // and have nothing to do here.
    if (!/^\/race(\/|$)/.test(location.pathname)) return;

    log(`v${VERSION} · mode AUTO (always) · pace ${session.pace.toUpperCase()} (${paceProfile}) · target ${sessionTargetWpm()} WPM · ramp from ${wpmInt(sessionPaceStart())} over ${CONFIG.calibration.rampRaces} races · accuracy ${CONFIG.accuracy.min}-${CONFIG.accuracy.max}% (session ${accInt(sessionTargetAccuracy())}%) · hard cap ${CONFIG.wpm.hardCap} WPM`);
    if (resumedCounters) log(`Session resumed: ${session.races} races so far.`);
    calibrationRaceMark = session.races;
    if (resumedPause) log('It was paused before the reload; press Resume to continue.');
    log('Keys: Alt+A resume, Alt+N stop. Alt+R clears the history, Alt+Shift+C clears the accuracy trend, Alt+H prints closed sessions, Alt+T cycles the theme, Alt+Shift+T cycles the RGB speed, Alt+1..7 picks a skin directly, Alt+Shift+1..5 picks a preset, Alt+G folds the garage panel, Alt+M cycles the footer HUD, Alt+P pauses or resumes, Alt+W cycles the pace profile, Alt+S or Esc stop (inside a race, at the end). There is no other mode: the bot is always AUTO and the garage queue arms itself.');

    flushQueueNotice();
    document.addEventListener('keydown', onKeyDown, true);

    createPanel();
    armAfkAudioOnGesture();

    // On return from the background, paint once even if the heartbeat is
    // throttled; while hidden updatePanel does not touch the DOM.
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        updatePanel(true);
        // The AFK summary changes right on return (visible -> hidden and the
        // real keep-alive state); TUNE only repaints on open unless forced.
        if (typeof paintConfig === 'function') paintConfig();
        checkForUpdate();
        // If the API failed, returning to the tab retries without waiting for
        // the heartbeat or the normal 30-minute window.
        maybeCalibrate();
      }
    });
    window.addEventListener('focus', () => checkForUpdate());
    window.addEventListener('online', () => {
      // Restoring the connection must not leave the target on an old snapshot
      // for half an hour: read the account as soon as the browser is online,
      // but keep the one-minute probe and the backoff after a recent failure.
      maybeCalibrate();
    });

    // One heartbeat must not take down the others. If `watchRaceResults` hits a
    // half-built DOM (React remounting the race), without this the panel stops
    // painting, the CAPTCHA stops being clicked and the session notice goes
    // unanswered, and the failure repeats every half second until reload. Each
    // step is isolated and the first of each kind is logged once, so the console
    // is not flooded while it lasts.
    const heartErrors = new Set();
    const heart = (label, fn) => {
      try {
        fn();
      } catch (error) {
        if (heartErrors.has(label)) return;
        heartErrors.add(label);
        log(`Panel heartbeat: ${label} failed, the rest keeps running.`, error);
      }
    };

    let lastPanelPaintAt = 0;
    let lastResultsWatchAt = 0;

    setInterval(() => {
      // Copy election in this frame: one writes, the rest wait. It refreshes on
      // every panel heartbeat, the only one that always runs.
      heart('role', refreshRole);
      heart('supervise', superviseLive);
      heart('panel', () => {
        if (!document.getElementById(PANEL_ID)) createPanel();
      });
      // With a listener already subscribed there is no need to walk the React
      // tree twice a second: the game takes ~25 s to close a race and one second
      // of delay does not lose the packet. Without a listener it still polls at 2 Hz.
      heart('results', () => {
        const now = Date.now();
        if (resultServerObj && now - lastResultsWatchAt < 1000) return;
        lastResultsWatchAt = now;
        perfCounters.resultsWatches += 1;
        watchRaceResults();
      });
      // A waiting or racing panel does not need 2 Hz: its clocks change once a
      // second at most and the events that matter already call updatePanel().
      // It paints on the next heartbeat and frees the thread just as the app is
      // processing keys.
      heart('paint', () => {
        const now = Date.now();
        if (now - lastPanelPaintAt < panelPaintEveryMs()) return;
        lastPanelPaintAt = now;
        updatePanel();
      });
      heart('captcha', () => clickCaptchaContinue(document));
      heart('reward', closeRewardPopup);
      heart('achievementReward', closeAchievementReward);
      heart('challenge', closeChallengePopup);
      heart('siteModal', closeSiteNotice);
      heart('calibration', () => maybeCalibrate());

    }, 500);

    // Live readout at 4 Hz: score, accuracy, progress and clock change between
    // full repaints. updateLiveReadout returns early when the tab is hidden or
    // the panel is folded.
    setInterval(() => heart('readout', updateLiveReadout), 250);

    // Disqualification watcher: marks when the modal is on screen so the loop
    // closes the race instead of typing into nothing. The guard also lives
    // here (impossible WPM and duplicate copies): it is the only heartbeat that
    // stays alive in every mode.
    setInterval(() => {
      if (!document.body) return;
      if (terminalBanNoted) return;
      guardCheck();

      const text = modalText();
      if (handleTerminalBan(text)) return;

      // The site's own streak penalty: no more races until it passes. Do not
      // stop the bot (a sticky stop was what left the script mute forever): open
      // a long gap and the loop comes back on its own.
      if (looksDqBlocked(text)) {
        const until = siteBlockedUntil();
        if (!until || until > Date.now()) {
          if (!dqBlockedNoted) {
            dqBlockedNoted = true;
            rememberFrameDqBlock();
          }
          return;
        }

        // The wait is over: leave the notice for the garage so the next attempt
        // is a new race, not a click on the modal.
        if (clickByText(['go to your garage', 'view garage', 'your garage'])) notifyTopNeedGarage();
        return;
      }

      if (dqBlockedNoted) dqBlockedNoted = false;
      if (looksDisqualified(text)) dqSeenAt = Date.now();
      if (looksLikeConnectionError(text)) connErrorSeenAt = Date.now();
    }, 1000);

    // Leaving the page stops typing: a half-unloaded frame still sending keys
    // is the last thing wanted. But `pagehide` does not always destroy the
    // document: if the browser keeps it in the back-forward cache (bfcache), the
    // same JS revives with `pageshow` and the session as it was... with the stop
    // inside. The bot went mute when returning with the Back button and the
    // panel said "waiting" for no clear reason. Record whether THIS handler set
    // the stop, so it is undone only in that case: a user-requested stop (Esc,
    // Alt+N, the session cap) is respected and does not resume by itself.
    let stoppedByPageHide = false;
    let frozenAt = 0;

    window.addEventListener('pagehide', () => {
      releaseTypingLock();
      if (session.stopped) return;
      session.stopped = true;
      releaseTabLease();
      stoppedByPageHide = true;
    });

    // Chrome can freeze a hidden tab (Energy Saver, memory, bfcache) and its
    // timers and workers with it. The freeze is announced BEFORE the document is
    // suspended: release the Web Lock so another tab can take over and record it.
    // On return, the loop asks for the lock again before sending a key; if the
    // race already died, the DQ modal closes it.
    document.addEventListener('freeze', () => {
      frozenAt = Date.now();
      noteAfkFreeze();
      noteFlight('freeze', `visible=${document.visibilityState === 'visible'} racing=${Boolean(session.liveRound && !session.stopped)}`);
      releaseTypingLock();
      if (session.liveRound && !session.stopped) {
        log('Browser froze this tab; the typing lock was released.');
      }
      if (typeof paintConfig === 'function') paintConfig();
      requestGaragePaint();
    });

    document.addEventListener('resume', () => {
      if (!frozenAt) return;
      const frozenFor = Math.max(0, Date.now() - frozenAt);
      frozenAt = 0;
      noteAfkResume(frozenFor);
      noteFlight('resume', `${Math.round(frozenFor / 1000)} s frozen`);
      log(`Browser resumed after ${Math.round(frozenFor / 1000)} s frozen; rechecking the race.`);
      syncKeepAlive();
      updatePanel();
      if (typeof paintConfig === 'function') paintConfig();
      requestGaragePaint();
    });

    window.addEventListener('pageshow', (event) => {
      if (!event.persisted || !stoppedByPageHide) return;

      stoppedByPageHide = false;
      session.stopped = false;
      log('Back from the page cache: the bot picks the race up again.');
      updatePanel();
      runAuto();
    });

    initStickers();
    watchRaceResults();

    runAuto();
  }

  boot();
  // Outside localhost (and without the manual switch) the hooks are removed
  // before yielding: the object was created during synchronous boot, so no page
  // could have used it in the meantime.
  if (!DEBUG_HOOKS && window.__ntaDebug) delete window.__ntaDebug;
  BOOT_READY_AT = performance.now();
})();
