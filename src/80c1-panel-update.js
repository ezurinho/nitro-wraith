  function updatePanelImpl(force = false) {
    publishState();
    // A panel that is no longer in the document (React removed it while browsing)
    // stops being painted: it is rebuilt on the heartbeat, and until then every
    // write was garbage for the GC.
    if (!panel.root || !panel.root.isConnected) return;
    // With the tab in the background no one sees the panel. The queue status was
    // already published above, so the whole DOM update can be skipped until you
    // come back.
    if (document.hidden && !force) return;
    perfCounters.panelPaints += 1;

    if (panel.refs.update) {
      paintUpdateBadge(panel.refs.update);
      paintUpdateHealth();
      // The auto-install countdown restarts when there is a gap without a race; it
      // does not run while the panel is in the background.
      maybeArmAutoUpdate();
      paintAutoUpdate();
      if (panel.refs.update.dataset.bound !== '1') {
        panel.refs.update.dataset.bound = '1';
        panel.refs.update.addEventListener('pointerdown', (event) => event.stopPropagation());
        panel.refs.update.addEventListener('click', (event) => {
          event.stopPropagation();
          openUpdateDownload();
        });
        // The query and its tick are per window, not per node: going back to the panel
        // should not leave an orphan interval for each mount.
        checkForUpdate();
        if (!updateTickerBound) {
          updateTickerBound = true;
          // Short tick: checkForUpdate does not repeat a successful check until 5 min;
          // when you return to the tab it also checks without waiting.
          setInterval(checkForUpdate, UPDATE_RECHECK_MS);
        }
      }
    }

    // The light race skin belongs to the race route, not to the typing state:
    // waiting, paused, stopped and folded all stay readable. The garage keeps
    // the saved theme, including its paper skin.
    const raceFlag = /^\/race(?:\/|$)/.test(location.pathname) ? '1' : '0';
    if (panel.root.dataset.race !== raceFlag) panel.root.dataset.race = raceFlag;

    const breaking = session.breakUntil > Date.now();
    const state = breaking ? 'break' : session.paused ? 'paused' : (session.typing ? 'running' : 'waiting');
    if (panel.root.dataset.state !== state) panel.root.dataset.state = state;
    if (panel.root.dataset.mode !== MODE) panel.root.dataset.mode = MODE;
    // Standing still is another visual state: the chip and the LED say it without inventing it
    // a third way.
    const stoppedFlag = session.stopped ? '1' : '0';
    if (panel.root.dataset.stopped !== stoppedFlag) panel.root.dataset.stopped = stoppedFlag;
    paintPanelContext(currentPanelContext());

    // Without keys there is still no measurement: a dash and neutral color are displayed.
    const measured = session.chars > 0;
    const engineWpm = measured ? wpmNow() : 0;
    const engineAcc = measured ? accuracyNow() : 0;
    // The game is the source of truth while its HUD is on screen. The engine
    // estimate is a labelled fallback, never the headline number when the site
    // has printed one.
    const liveStats = session.startedAt && !session.endedAt
      ? hudMetrics() : { wpm: null, accuracy: null };
    const siteWpm = Number.isFinite(Number(liveStats.wpm)) && Number(liveStats.wpm) > 0
      ? Number(liveStats.wpm) : null;
    const siteAcc = Number.isFinite(Number(liveStats.accuracy)) && Number(liveStats.accuracy) > 0
      ? Number(liveStats.accuracy) : null;
    if (measured && session.typing && siteWpm === null && !session.siteFallbackNoted) {
      session.siteFallbackNoted = true;
      log('Site HUD unavailable; the panel shows dashes and the engine estimate stays in the race row and log until Nitro Type prints a number.');
    }
    if (siteWpm !== null) {
      session.lastHudWpm = siteWpm;
      if (siteAcc !== null) session.lastHudAccuracy = siteAcc;
      if (siteWpm > (Number(session.peakSiteWpm) || 0)) session.peakSiteWpm = siteWpm;
    }
    const wpm = siteWpm === null ? engineWpm : siteWpm;
    const acc = siteAcc === null ? engineAcc : siteAcc;
    const siteSourced = siteWpm !== null;

    if (panel.root.dataset.pace !== session.pace) panel.root.dataset.pace = session.pace;

    // When folded, only the header and the three buttons remain: there is no row
    // visible to update. The minimum is painted and the thread is released.
    if (panel.root.dataset.collapsed === 'true' && !force) {
      paintPanelActions();
      return;
    }

    // The chip says MODE, never an OFF that looks like NORMAL: always AUTO. That
    // it is waiting is said by the LED, the status bar and the reason, without
    // inventing a third way.
    setText(panel.refs.mode, 'AUTO');
    paintPace();
    paintPresets();
    seasonRefreshFromUser();
    paintSeason();
    paintLeague();
    // The objective that is painted is THIS race (curve of the day and drift
    // included); the center of the session remains on the count card.
    const paintedTarget = sessionTargetWpm();
    setText(panel.refs.target, paintedTarget > 0
      ? `${paintedTarget} · ${Math.round(raceAccuracyGoal())}%`
      : '--');
    const runState = session.stopped ? 'stopped'
      : breaking ? 'break'
        : session.paused ? 'paused'
          : (session.typing && !session.endedAt ? 'racing' : 'idle');
    setText(panel.refs.factTarget, String(raceWpm()));
    const raceText = raceBadgeText(session.races, session.typing, session.endedAt);
    setText(panel.refs.factRaces, raceText || '#0');
    if (panel.refs.headRaces) {
      // The race number is the one fact that must stay readable when the panel
      // folds. It is never hidden: at idle it says #0.
      setText(panel.refs.headRaces, raceText || '#0');
      setDisplay(panel.refs.headRaces, true);
    }
    setText(panel.refs.factState, runState);
    if (panel.refs.factState && panel.refs.factState.dataset.state !== runState) {
      panel.refs.factState.dataset.state = runState;
    }
    // The two big numbers pulse when they really change (integer part), which is
    // what you look at during the race. The same painting runs at 4 Hz between full
    // repaints (updateLiveReadout).
    paintLiveNumbers(measured, wpm, acc, siteSourced);
    paintRaceFocus(measured, wpm, acc);
    paintRhythm();
    paintFormStrip();
    setText(panel.refs.session, `${profile.wpmSession}/${profile.wpm.length}`);
    const raceLimit = typeof effectiveRaceLimit === 'function' ? effectiveRaceLimit() : session.raceLimit;
    setText(panel.refs.races, raceLimit
      ? `${session.races} / ${raceLimit}`
      : String(session.races));
    // Clean streak: consecutive correct keys in the live race. Every 25 it
    // celebrates once with a short pulse; a wrong key returns it to zero and hides
    // the row.
    if (panel.refs.streakRow) {
      const streak = session.cleanStreak | 0;
      const showStreak = Boolean(session.typing) && !session.endedAt && streak > 0;
      setDisplay(panel.refs.streakRow, showStreak);
      if (showStreak) setText(panel.refs.streak, `×${streak}`);
      const pulseAt = session.streakPulseAt | 0;
      if (panel.streakPulse !== pulseAt) {
        panel.streakPulse = pulseAt;
        if (showStreak && pulseAt) pulseOnce(panel.refs.streak, 'nt-pulse');
      }
    }
    // Wrong keys in a row: the warning shows while the run is live. A correct
    // key hides it; the worst run of the race stays in the tooltip.
    if (panel.refs.missRow) {
      const misses = session.missStreak | 0;
      const showMisses = Boolean(session.typing) && !session.endedAt && misses > 0;
      setDisplay(panel.refs.missRow, showMisses);
      if (showMisses) setText(panel.refs.missStreak, `×${misses}`);
      setTitle(panel.refs.missRow, `${missRunText(misses)}. Worst this race: ${session.missWorst | 0}. A correct key clears the run.`);
    }
    // XP for the day, the same as the 7-day card: visible here without switching
    // views while the session runs. Without XP it does not invent a 0.
    if (panel.refs.dayXp) {
      const today = todayRead();
      setText(panel.refs.dayXp, dayTodayText(today));
      const row = panel.refs.dayXp.parentElement || panel.refs.dayXp;
      setTitle(row, dayTodayText(today) === '—'
        ? 'Today: nothing paid yet. XP and cash the game paid today, from the same daily summary as the 7-day card.'
        : `Today: ${today.xp > 0 ? `${Math.round(today.xp).toLocaleString()} XP` : 'no XP'} · ${today.cash > 0 ? `$${Math.round(today.cash).toLocaleString('en-US')} cash` : 'no cash'} — same daily summary as the 7-day card.`);
    }
    // Daily budget: consumption against the limit, with a notice at 80%. It is
    // the only one that does not restart when a new session opens.
    if (panel.refs.dailyRaces) {
      const daily = dailyCaps();
      const racePct = daily.raceCap > 0 ? daily.races / daily.raceCap : 0;
      const xpPct = daily.xpCap > 0 ? daily.xp / daily.xpCap : 0;

      setText(panel.refs.dailyRaces, daily.raceCap ? `${daily.races} / ${daily.raceCap}` : 'free');
      setText(panel.refs.dailyXp, daily.xpCap
        ? `${limitXpText(daily.xp)} / ${limitXpText(daily.xpCap)}`
        : 'free');
      const timePct = daily.timeCap > 0 ? daily.raceMs / (daily.timeCap * 60000) : 0;
      const timeMin = Math.max(0, Math.floor(daily.raceMs / 60000));
      if (panel.refs.dailyTime) {
        setText(panel.refs.dailyTime, daily.timeCap
          ? `${timeMin ? limitMinutesText(timeMin) : '0m'} / ${limitMinutesText(daily.timeCap)}`
          : 'free');
        setGood(panel.refs.dailyTime, daily.timeCap ? timePct < 0.8 : null);
      }
      setGood(panel.refs.dailyRaces, daily.raceCap ? racePct < 0.8 : null);
      setGood(panel.refs.dailyXp, daily.xpCap ? xpPct < 0.8 : null);

      const left = [];
      if (daily.raceCap) left.push(`${Math.max(0, daily.raceCap - daily.races)} races`);
      if (daily.xpCap) {
        const xpLeft = Math.max(0, daily.xpCap - daily.xp);
        left.push(`${xpLeft > 0 ? limitXpText(xpLeft) : '0'} XP`);
      }
      if (daily.timeCap) {
        const minLeft = Math.max(0, Math.ceil((daily.timeCap * 60000 - daily.raceMs) / 60000));
        left.push(minLeft > 0 ? `${minLeft}m` : '0 min');
      }
      setText(panel.refs.dailyLeft, left.length ? left.join(' · ') : 'no caps');
      if (panel.refs.goalStreak) {
        const streak = goalStreakFor(readDailyRaces(), goalValue(), Date.now());
        setText(panel.refs.goalStreak, streak.goal ? streak.text : '—');
        setTitle(panel.refs.goalStreak, streak.goal
          ? `Daily goal streak at ${streak.goal} races a day: ${streak.current} day${streak.current === 1 ? '' : 's'} in a row, best ${streak.best}, ${streak.days} day${streak.days === 1 ? '' : 's'} met in the saved year.`
          : 'Daily goal streak: set a daily race goal in the Live card to start tracking it.');
      }
      if (panel.refs.goalStop) {
        const stopOn = goalStopValue();
        const stopValue = stopOn ? '1' : '0';
        if (panel.refs.goalStop.dataset.on !== stopValue) panel.refs.goalStop.dataset.on = stopValue;
        const checked = stopOn ? 'true' : 'false';
        if (panel.refs.goalStop.getAttribute('aria-checked') !== checked) {
          panel.refs.goalStop.setAttribute('aria-checked', checked);
        }
        setTitle(panel.refs.goalStop, stopOn
          ? "Stop at daily goal is on: the queue stops when today's race goal is reached and resumes tomorrow."
          : "Stop at daily goal: stop the queue once today's race goal is reached and resume tomorrow.");
      }

      setTitle(panel.refs.dailyRaceRow, daily.raceCap
        ? `Daily races: ${daily.races} of ${daily.raceCap} (${Math.min(100, Math.round(racePct * 100))}%). Click to change (free, 100, 200, 300); resets at midnight.`
        : 'Daily races: free. Click to set 100, 200 or 300; resets at midnight.');
      setTitle(panel.refs.dailyXpRow, daily.xpCap
        ? `Daily XP: ${daily.xp.toLocaleString()} of ${daily.xpCap.toLocaleString()} (${Math.min(100, Math.round(xpPct * 100))}%). Click to change (free, 50k, 100k, 200k); resets at midnight.`
        : 'Daily XP: free. Click to set 50k, 100k or 200k; resets at midnight.');
      if (panel.refs.dailyTimeRow) {
        setTitle(panel.refs.dailyTimeRow, daily.timeCap
          ? `Daily race time: ${timeMin} of ${daily.timeCap} min (${Math.min(100, Math.round(timePct * 100))}%). Click to change (free, 30m, 1h, 1h 30m, 2h); resets at midnight.`
          : 'Daily race time: free. Click to set 30m, 1h, 1h 30m or 2h; resets at midnight.');
      }
      paintDailyRaceSlider();
      paintDailyXpSlider();
      paintDailyTimeSlider();
    }
    // Hours window: the range, the current status and how much is left until
    // open or close. It is calculated on each tick so that the clock does not freeze.
    if (panel.refs.activeState) {
      const win = activeWindow();
      const range = `${win.startText}–${win.endText}`;
      setText(panel.refs.activeState, win.on ? range : 'off');
      setText(panel.refs.activeStart, win.startText);
      setText(panel.refs.activeEnd, win.endText);
      paintActiveSlider('start');
      paintActiveSlider('end');
      const dayMask = activeDaysMask(win.days);
      const daysSuffix = dayMask === ACTIVE_DAYS_ALL ? '' : ` Active days: ${win.daysText}.`;
      if (panel.refs.activeDays) setText(panel.refs.activeDays, win.daysText);
      if (panel.refs.activeDayPicks) {
        for (const button of panel.refs.activeDayPicks.querySelectorAll('[data-active-day]')) {
          const on = (dayMask & (1 << Number(button.dataset.activeDay))) !== 0;
          const pressed = on ? 'true' : 'false';
          if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
          const state = on ? '1' : '0';
          if (button.dataset.on !== state) button.dataset.on = state;
        }
      }
      if (panel.refs.activeDays) {
        setTitle(panel.refs.activeDays, win.on
          ? `Active days: ${win.daysText}. Click a day below to toggle it; turning every day off returns to all days.`
          : `Active days: ${win.daysText}. They apply once the active window is on.`);
      }
      // Day off: one local date that drops its own span of the schedule. It is
      // stored as the date, so it expires at midnight without a cleanup pass.
      if (panel.refs.dayOff) {
        setText(panel.refs.dayOff, win.offToday ? 'today' : 'off');
        setGood(panel.refs.dayOff, win.offToday ? false : null);
      }
      if (panel.refs.activeDayOffRow) {
        const pressed = win.offToday ? 'true' : 'false';
        if (panel.refs.activeDayOffRow.getAttribute('aria-pressed') !== pressed) {
          panel.refs.activeDayOffRow.setAttribute('aria-pressed', pressed);
        }
        setTitle(panel.refs.activeDayOffRow, win.offToday
          ? `Day off today: the window stays closed until ${win.nextText}. Click to clear it.`
          : 'Day off: click to skip the rest of today\'s window without changing the weekly days. It clears itself at midnight.');
      }

      if (!win.on) {
        setText(panel.refs.activeNow, 'always');
        setGood(panel.refs.activeNow, null);
        setTitle(panel.refs.activeNow, 'Active hours are off: races can start at any time.');
      } else if (win.allDay && win.open) {
        setText(panel.refs.activeNow, 'open · all day');
        setGood(panel.refs.activeNow, true);
        setTitle(panel.refs.activeNow, `Active hours ${range}: all day.${daysSuffix} Races can start at any time.`);
      } else if (win.open) {
        setText(panel.refs.activeNow, `open · closes in ${activeLeftText(win.msUntilClose)}`);
        setGood(panel.refs.activeNow, true);
        setTitle(panel.refs.activeNow, `Active hours ${range}. Open now; closes at ${win.endText} in ${activeLeftText(win.msUntilClose)}.${daysSuffix} Races only start inside the window.`);
      } else {
        setText(panel.refs.activeNow, `closed · opens in ${activeLeftText(win.msUntilOpen)}`);
        setGood(panel.refs.activeNow, false);
        setTitle(panel.refs.activeNow, win.todayOpen
          ? `Active hours ${range}. Closed now; opens at ${win.startText} in ${activeLeftText(win.msUntilOpen)}.${daysSuffix} The bot finishes the race in progress and waits.`
          : win.offToday
            ? `Day off today: no races until ${win.nextText} (in ${activeLeftText(win.msUntilOpen)}).${daysSuffix} The bot finishes the race in progress and waits.`
            : `Active hours ${range}. Closed today; opens ${win.nextText} in ${activeLeftText(win.msUntilOpen)}.${daysSuffix} The bot finishes the race in progress and waits.`);
      }

      setTitle(panel.refs.activeRow, win.on
        ? `Active hours ${range} (local time). Click to turn them off; Shift+click resets 08:00–23:00.${daysSuffix}`
        : 'Active hours are off. Click to turn them on; Shift+click resets 08:00–23:00. The window can cross midnight.');
      setTitle(panel.refs.activeStartRow, `Start: ${win.startText}. Click +1 hour; Shift+click −1 hour. Same start and end means all day.`);
      setTitle(panel.refs.activeEndRow, `End: ${win.endText}. Click +1 hour; Shift+click −1 hour. An end before the start crosses midnight; the same hour as the start means all day.`);
    }
    // XP pace of the session: what it would earn in an hour at this pace. It is
    // measured from the first race, not from when the panel opened, and does not
    // invent a figure with less than a minute or without accumulated XP.
    if (panel.refs.rate) {
      const elapsed = session.tandaStartedAt ? Date.now() - session.tandaStartedAt : 0;
      const xp = Number(session.xp) || 0;
      const rate = elapsed >= 60000 && xp > 0 ? xp / (elapsed / 3600000) : null;
      setText(panel.refs.rate, rate === null ? '—'
        : rate >= 1000 ? `${Math.round(rate / 1000)}k XP/h` : `${Math.round(rate)} XP/h`);
      setTitle(panel.refs.rate, rate === null
        ? 'Session rate: needs at least a minute of measured races and some XP.'
        : `Session rate: ${Math.round(rate).toLocaleString()} XP/h at the current pace`
          + ` (${xp.toLocaleString()} XP in ${Math.max(1, Math.round(elapsed / 60000))}m).`);
    }
    paintNitroPreview();
    // Nitro this session: how many races used it, how many characters it typed for
    // the game and how long they would have taken at the target pace. The last race
    // stays in the tooltip so the per-race details are not lost.
    if (panel.refs.nitro) {
      const uses = Math.max(0, Number(session.nitroRaces) || 0);
      const chars = Math.max(0, Number(session.nitroCharsTotal) || 0);
      const races = Math.max(0, Number(session.races) || 0);
      const last = raceHistory[raceHistory.length - 1];

      if (chars > 0) {
        const secs = chars / 5 / (sessionTargetWpm() / 60);
        setText(panel.refs.nitro, `${uses}/${races || uses} · ${chars} ch · ${Math.round(secs)}s`);
        let title = `Nitro this session: ${uses} of ${races || uses} race${(races || uses) === 1 ? '' : 's'}`
          + ` · ${chars} characters the game typed for you · about ${Math.round(secs)} s at the ${sessionTargetWpm()} WPM target.`
          + ' It is not free speed: the planner pays it back over the remaining keys.';
        if (last && Number(last.nitroChars) > 0) {
          title += ` Last race: ${Number(last.nitroWords) || 1} word, ${Number(last.nitroChars)} characters.`;
        }
        setTitle(panel.refs.nitro, title);
      } else {
        setText(panel.refs.nitro, '—');
        setTitle(panel.refs.nitro, 'Nitro this session: none used yet, or the races ended before the nitro could be spent.');
      }
    }
    // Nitro WPM check: average of races with nitro versus those without it. It is
    // an observation from the last 10 measurements; if positive, the panel marks it
    // in amber instead of hiding it.
    if (panel.refs.nitroDelta) {
      const stats = nitroWpmStats(raceHistory);
      if (stats) {
        const sign = stats.delta > 0 ? '+' : '';
        setText(panel.refs.nitroDelta, `${sign}${Math.round(stats.delta)} wpm`);
        setGood(panel.refs.nitroDelta, stats.delta <= 0);
        setTitle(panel.refs.nitroDelta, `Nitro WPM check over the last ${stats.used + stats.plain} measured races:`
          + ` ${stats.used} with nitro averaged ${Math.round(stats.usedWpm)} WPM;`
          + ` ${stats.plain} without averaged ${Math.round(stats.plainWpm)} WPM.`
          + ` Difference ${stats.delta >= 0 ? '+' : ''}${Math.round(stats.delta)} WPM; zero or below means no lift.`
          + ' It is an observation, not a guarantee.');
      } else {
        setText(panel.refs.nitroDelta, '—');
        setGood(panel.refs.nitroDelta, null);
        setTitle(panel.refs.nitroDelta, 'Nitro WPM check: needs at least one measured race with nitro and one without in the last 10.');
      }
    }
    // Gap between races: average and best of the last 20 normal gaps.
    // It is the time that is not seen in WPM but is paid in XP per hour.
    if (panel.refs.cycle) {
      const gaps = Array.isArray(session.gapSamples)
        ? session.gapSamples.filter((ms) => Number.isFinite(ms) && ms > 0)
        : [];

      if (gaps.length) {
        const sorted = gaps.slice().sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
        const best = sorted[0];
        setText(panel.refs.cycle, `${Math.round(median / 1000)}s med · ${Math.round(best / 1000)}s best`);
        setTitle(panel.refs.cycle, `Dead time between races: median ${Math.round(median / 1000)} s`
          + ` over ${gaps.length} gap${gaps.length === 1 ? '' : 's'}, best ${Math.round(best / 1000)} s.`
          + ` Gaps over ${GAP_MAX_MS / 1000} s (breaks, pauses, guard waits) are left out.`);
      } else {
        setText(panel.refs.cycle, '—');
        setTitle(panel.refs.cycle, `Dead time between races: needs a finished race and the next start.`
          + ` Gaps over ${GAP_MAX_MS / 1000} s (breaks, pauses, guard waits) are left out.`);
      }
    }
    // Breakdown of the last race's XP with the game tables: place, speed and
    // accuracy. The rest is session bonuses or others.
    if (panel.refs.xpBreak) {
      const split = xpBreakdown(raceHistory[raceHistory.length - 1]);
      if (split) {
        setText(panel.refs.xpBreak, `${split.base}+${split.speed}+${split.accuracy}+${split.session}`);
        const next = xpNextAccuracyTier(split.acc);
        setTitle(panel.refs.xpBreak, `Last race: ${split.place ? '#' + split.place + ' · ' : ''}`
          + `${split.base} base + ${split.speed} speed (2x WPM) + ${split.accuracy} accuracy`
          + ` + ${split.session} session/other = ${split.total.toLocaleString()} XP.`
          + ` Accuracy ${Math.round(split.acc)}% pays ${split.accuracy};`
          + (next
            ? ` ${next.pct}% would pay ${next.xp} (+${next.xp - split.accuracy}).`
            : ' the top tier is already paid.'));
      } else {
        setText(panel.refs.xpBreak, '—');
        setTitle(panel.refs.xpBreak, 'Last race XP: waiting for the result packet and its real reward.');
      }
    }
    // Live session average (everything measured, not just the few in the list):
    // green when the deviation from the average target is within +-2%.
    const tandaAvg = tandaAverages();
    if (panel.refs.tanda) {
      const peakText = tandaAvg ? sessionPeakText(tandaAvg.wpm, session.peakSiteWpm) : '';
      setText(panel.refs.tanda, tandaAvg
        ? `${wpmInt(tandaAvg.wpm)} · ${accInt(tandaAvg.acc)}%${peakText}`
        : '—');
      setGood(panel.refs.tanda, tandaAvg
        ? Math.abs((tandaAvg.wpm - tandaAvg.target) / tandaAvg.target) * 100 <= 2
        : null);
    }
    // Last closed session: its average and its deviation, right here. The full
    // record (date, reason, DQ) is in the tooltip and the table in the console.
    paintPanelLimits();
    paintPanelTail(breaking, measured, wpm, acc);
  }

  // Nitro Type reward tables. The position pays 480/460/440/420 (400
  // from the fifth), the speed pays 2 x WPM and the accuracy goes in sections.
