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
    seasonRefreshFromUser();
    paintSeason();
    // The objective that is painted is THIS race (curve of the day and drift
    // included); the center of the session remains on the count card.
    const paintedTarget = sessionTargetWpm();
    setText(panel.refs.target, paintedTarget > 0
      ? `${paintedTarget} · ${Math.round(raceAccuracyGoal())}%`
      : '—');
    const runState = session.stopped ? 'stopped'
      : breaking ? 'break'
        : session.paused ? 'paused'
          : (session.typing && !session.endedAt ? 'racing' : 'idle');
    setText(panel.refs.factTarget, String(raceWpm()));
    setText(panel.refs.factRaces, `#${Math.max(0, Number(session.races) || 0) + (session.typing && !session.endedAt ? 1 : 0)}`);
    setText(panel.refs.factState, runState);
    // The two big numbers pulse when they really change (integer part), which is
    // what you look at during the race. The same painting runs at 4 Hz between full
    // repaints (updateLiveReadout).
    paintLiveNumbers(measured, wpm, acc, siteSourced);
    paintRaceFocus(measured, wpm, acc);
    paintRhythm();
    setText(panel.refs.session, `${profile.wpmSession}/${profile.wpm.length}`);
    setText(panel.refs.races, session.raceLimit
      ? `${session.races} / ${session.raceLimit}`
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
      const dayXp = todayRead().xp;
      setText(panel.refs.dayXp, dayXp > 0 ? `${dayXp.toLocaleString()} XP` : '—');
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
      setGood(panel.refs.dailyRaces, daily.raceCap ? racePct < 0.8 : null);
      setGood(panel.refs.dailyXp, daily.xpCap ? xpPct < 0.8 : null);

      const left = [];
      if (daily.raceCap) left.push(`${Math.max(0, daily.raceCap - daily.races)} races`);
      if (daily.xpCap) {
        const xpLeft = Math.max(0, daily.xpCap - daily.xp);
        left.push(`${xpLeft > 0 ? limitXpText(xpLeft) : '0'} XP`);
      }
      setText(panel.refs.dailyLeft, left.length ? left.join(' · ') : 'no caps');

      setTitle(panel.refs.dailyRaceRow, daily.raceCap
        ? `Daily races: ${daily.races} of ${daily.raceCap} (${Math.min(100, Math.round(racePct * 100))}%). Click to change (free, 100, 200, 300); resets at midnight.`
        : 'Daily races: free. Click to set 100, 200 or 300; resets at midnight.');
      setTitle(panel.refs.dailyXpRow, daily.xpCap
        ? `Daily XP: ${daily.xp.toLocaleString()} of ${daily.xpCap.toLocaleString()} (${Math.min(100, Math.round(xpPct * 100))}%). Click to change (free, 50k, 100k, 200k); resets at midnight.`
        : 'Daily XP: free. Click to set 50k, 100k or 200k; resets at midnight.');
      paintDailyRaceSlider();
      paintDailyXpSlider();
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

      if (!win.on) {
        setText(panel.refs.activeNow, 'always');
        setGood(panel.refs.activeNow, null);
        setTitle(panel.refs.activeNow, 'Active hours are off: races can start at any time.');
      } else if (win.allDay) {
        setText(panel.refs.activeNow, 'open · all day');
        setGood(panel.refs.activeNow, true);
        setTitle(panel.refs.activeNow, `Active hours ${range}: all day. Races can start at any time.`);
      } else if (win.open) {
        setText(panel.refs.activeNow, `open · closes in ${activeLeftText(win.msUntilClose)}`);
        setGood(panel.refs.activeNow, true);
        setTitle(panel.refs.activeNow, `Active hours ${range}. Open now; closes at ${win.endText} in ${activeLeftText(win.msUntilClose)}. Races only start inside the window.`);
      } else {
        setText(panel.refs.activeNow, `closed · opens in ${activeLeftText(win.msUntilOpen)}`);
        setGood(panel.refs.activeNow, false);
        setTitle(panel.refs.activeNow, `Active hours ${range}. Closed now; opens at ${win.startText} in ${activeLeftText(win.msUntilOpen)}. The bot finishes the race in progress and waits.`);
      }

      setTitle(panel.refs.activeRow, win.on
        ? `Active hours ${range} (local time). Click to turn them off; Shift+click resets 08:00–23:00.`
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
      setText(panel.refs.tanda, tandaAvg
        ? `${wpmInt(tandaAvg.wpm)} · ${accInt(tandaAvg.acc)}%`
        : '—');
      setGood(panel.refs.tanda, tandaAvg
        ? Math.abs((tandaAvg.wpm - tandaAvg.target) / tandaAvg.target) * 100 <= 2
        : null);
    }
    // Last closed session: its average and its deviation, right here. The full
    // record (date, reason, DQ) is in the tooltip and the table in the console.
    if (panel.refs.prevRow) {
      const previous = tandaLog.length ? tandaLog[tandaLog.length - 1] : null;
      const show = Boolean(previous && previous.races >= 1);
      setDisplay(panel.refs.prevRow, show);

      if (show) {
        const dev = Number.isFinite(previous.wpm) && previous.target > 0
          ? ((previous.wpm - previous.target) / previous.target) * 100
          : null;

        setText(panel.refs.prev, `${previous.races} · ${Number.isFinite(previous.wpm) ? wpmInt(previous.wpm) : '—'}`
          + (dev === null ? '' : ` · ${dev >= 0 ? '+' : ''}${Math.round(dev)}%`));
        setGood(panel.refs.prev, dev === null ? null : Math.abs(dev) <= 2);
        // The label reveals which it is: the session that has just closed or the previous one.
        setText(panel.refs.prevLabel, session.closed ? 'last' : 'prev');

        const bits = [
          `${previous.races} race${previous.races === 1 ? '' : 's'}`,
          Number.isFinite(previous.wpm) ? `avg ${wpmInt(previous.wpm)} WPM` : null,
          Number.isFinite(previous.target) && previous.target > 0 ? `target ${Math.round(previous.target)}` : null,
          Number.isFinite(previous.acc) ? `${accInt(previous.acc)}% accuracy` : null,
          previous.dq ? `${previous.dq} DQ` : null,
          `closed ${clockText(previous.at)} (${elapsedText(previous.at)})`,
          previous.reason ? `by ${previous.reason}` : null,
          tandaLog.length > 1 ? `${tandaLog.length} sessions in the log` : null,
          'click for the table',
        ].filter(Boolean);

        setTitle(panel.refs.prevRow, `${session.closed ? 'Session that just closed' : 'Previous closed session'}: ${bits.join(' · ')}.`);
      }
    }

    if (panel.refs.limit) {
      const eta = etaRemaining();
      setText(panel.refs.limit, session.raceLimit
        ? `${session.raceLimit}${eta ? ` · ≈${eta.minutes}m` : ''}`
        : 'free');
      paintLimitSlider();

      // Time limit: same card, different clock. The row is only painted
      // when there is a limit in place, so as not to fill the script card.
      setText(panel.refs.timeLimit, limitMinutesText(session.timeLimit));
      paintTimeSlider();

      const timeLeft = timeLimitLeft();
      if (panel.refs.timeLeftRow) {
        const show = session.timeLimit > 0;
        setDisplay(panel.refs.timeLeftRow, show);
        if (show) {
          setText(panel.refs.timeLeft, timeLeft === null ? '—' : clockSpan(timeLeft));
          setTitle(panel.refs.timeLeftRow, timeLeft === null
            ? `Time limit ${limitMinutesText(session.timeLimit)}: counting from the first race of the session`
            : `Time limit ${limitMinutesText(session.timeLimit)} · ${clockSpan(timeLeft)} left. The bot finishes the race in progress and closes the session`);
        }
      }

      // XP cap: what the game has paid this session, against the cap. If a race's
      // prize never arrives (results screen lost), that XP is not invented: the line
      // falls short and the stop takes longer to trigger.
      setText(panel.refs.xpLimit, limitXpText(session.xpLimit));
      paintXpSlider();

      if (panel.refs.xpRow) {
        const show = session.xpLimit > 0;
        setDisplay(panel.refs.xpRow, show);
        if (show) {
          const left = Math.max(0, session.xpLimit - session.xp);
          const xpPlan = xpEta();
          const guess = xpPlan && xpPlan.minutes !== null && left > 0 ? ` · ≈${xpPlan.minutes}m` : '';
          setText(panel.refs.xpTotal, `${session.xp.toLocaleString()} / ${session.xpLimit.toLocaleString()}${guess}`);
          setTitle(panel.refs.xpRow, left > 0
            ? `XP limit ${limitXpText(session.xpLimit)} · ${left.toLocaleString()} XP left`
              + (xpPlan && xpPlan.races !== null
                ? ` · ≈${xpPlan.races} race${xpPlan.races === 1 ? '' : 's'} at ${Math.round(xpPlan.perRace).toLocaleString()} XP per race (≈${xpPlan.minutes}m)`
                : ' · no measured pace yet')
              + '. The bot finishes the race in progress and closes the session'
            : 'XP limit reached: the next A opens a fresh session');
        }
      }

      // The row `left` of the top card: what remains, clear.
      if (panel.refs.etaLeft) {
        setText(panel.refs.etaLeft, eta
          ? `≈ ${eta.minutes} min · ${eta.remaining} race${eta.remaining === 1 ? '' : 's'}${eta.breaks ? ` + ${eta.breaks} break${eta.breaks === 1 ? '' : 's'}` : ''}`
          : (session.raceLimit ? 'done' : 'no limit'));
      }

      // The tooltip says where the estimate comes from: without that the number
      // seems magic. It is rewritten only when it changes, not on every tick.
      if (panel.refs.raceLimitRow) {
        let title;
        if (!session.raceLimit) {
          title = 'No session limit: the bot keeps going until you stop it. Click: 20, 50, 100 races.';
        } else if (!eta) {
          title = `Session limit reached (${session.raceLimit} races): the next A opens a fresh session. Click to change it.`;
        } else {
          const parts = [
            `${eta.remaining} race${eta.remaining === 1 ? '' : 's'} left`,
            `${Math.round(eta.cycleMs / 1000)} s per race (${eta.measured ? 'measured' : 'estimated'})`,
          ];
          let text = `≈ ${eta.minutes} min left: ${parts.join(' · ')}`;
          if (eta.breaks) text += ` + ${eta.breaks} break${eta.breaks === 1 ? '' : 's'}`;
          else if (!CONFIG.breaks.enabled) text += ' · breaks off';
          title = `${text}. Click to change the limit (free, 20, 50, 100).`;
        }
        if (panel.refs.raceLimitRow.title !== title) setTitle(panel.refs.raceLimitRow, title);
      }
    }
    const limitMode = session.raceLimit ? 'on' : 'off';
    if (panel.root.dataset.limit !== limitMode) panel.root.dataset.limit = limitMode;
    paintPanelActions();

    // Race progress: number of accepted characters and a thin bar below the
    // marker. Without a loaded lesson (results, break), a placeholder is shown.
    paintRaceProgress();

    if (breaking) {
      const left = Math.max(0, Math.ceil((session.breakUntil - Date.now()) / 1000));
      setText(panel.refs.breakLeft, `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
    } else {
      // Outside the break the line says how many races remain until the next one:
      // before, it only appeared once you were already in the break.
      const untilBreak = CONFIG.breaks.enabled && session.blockTarget > 0
        ? Math.max(0, session.blockTarget - session.blockRaces)
        : 0;
      setText(panel.refs.breakLeft, untilBreak > 0 ? `in ${untilBreak}` : '—');
    }

    // Disqualification streak: only appears when there is one. It is the reason
    // the bot stops only after two in a row.
    const dqStreak = session.dqStreak | 0;
    setDisplay(panel.refs.dqRow, dqStreak > 0);
    if (dqStreak > 0) setText(panel.refs.dq, `×${dqStreak}`);

    // The game's own reading (the number Nitro Type counts) next to the ceiling.
    // It only appears while a race is live; if it ever reaches the cap the chip
    // turns red, which is the moment the guard is about to stop the whole bot.
    const cap = CONFIG.wpm.hardCap;
    const hudStats = session.startedAt && !session.endedAt ? hudMetrics() : { wpm: null, accuracy: null };
    const hud = hudStats.wpm;
    if (hud !== null && session.typing) {
      session.lastHudWpm = hud;
      if (Number.isFinite(Number(hudStats.accuracy))) session.lastHudAccuracy = Number(hudStats.accuracy);
      if (hud > (Number(session.peakSiteWpm) || 0)) session.peakSiteWpm = hud;
    }
    setDisplay(panel.refs.hudRow, hud !== null);
    if (hud !== null) {
      setText(panel.refs.hud, Number.isFinite(cap) ? `${hud.toFixed(0)} / ${cap}` : hud.toFixed(0));
      setGood(panel.refs.hud, Number.isFinite(cap) ? hud < cap : null);
    }
    if (panel.root) {
      const capHit = Number.isFinite(cap) && hud !== null && hud >= cap ? '1' : '0';
      if (panel.root.dataset.capHit !== capHit) panel.root.dataset.capHit = capHit;
    }

    // If the clock Worker could not be created (site CSP), cadence falls back to
    // page timers: with the tab in the background the browser slows them to 1 key/s
    // and the race ends in a DQ for inactivity. That failure has happened before,
    // so it is reported here instead of being hidden in the diagnostic report.
    if (panel.refs.clockRow) {
      const slowClock = preciseClockKind !== 'worker';
      setDisplay(panel.refs.clockRow, slowClock);
      if (slowClock) {
        setText(panel.refs.clock, 'page timers');
        setGood(panel.refs.clock, false);
      }
    }

    // Result of the last race (place and prize): only when the game publishes it.
    // It comes from the race server `update` event; if the site does not send it,
    // the line stays hidden instead of inventing a number.
    if (panel.refs.resultRow) {
      const lastResult = raceHistory[raceHistory.length - 1];
      const hasResult = Boolean(lastResult && (lastResult.place || lastResult.cash || lastResult.xp));
      // Closing flash: a new race (or the first prize that arrives late for the last
      // row) lights the row once. A start with saved history does not flash:
      // panel.resultSig starts undefined.
      const sig = hasResult
        ? `${raceHistory.length}:${lastResult.at || 0}:${lastResult.place || 0}:${lastResult.cash || 0}:${lastResult.xp || 0}`
        : '';
      const grew = panel.resultCount !== undefined && raceHistory.length > panel.resultCount;
      const firstResult = panel.resultSig === '' && sig !== '';
      const fresh = Boolean(sig) && (grew || firstResult);
      panel.resultSig = sig;
      panel.resultCount = raceHistory.length;
      setDisplay(panel.refs.resultRow, hasResult);
      if (!hasResult && panel.refs.resultRow.classList.contains('nt-flash')) {
        panel.refs.resultRow.classList.remove('nt-flash');
      }
      if (hasResult) {
        const bits = [
          ordinal(lastResult.place),
          lastResult.cash ? `+$${lastResult.cash.toLocaleString()}` : '',
          lastResult.xp ? `+${lastResult.xp} xp` : '',
        ].filter(Boolean);
        setText(panel.refs.result, bits.join(' · '));
        setTitle(panel.refs.resultRow, `Last race: ${bits.join(' · ')} (read from the game's own race result).`);
        if (fresh) pulseOnce(panel.refs.resultRow, 'nt-flash');
      }
    }

    // Wait row: only appears when there is something to explain (copy waiting,
    // guard hole or site block). The rest of the time it was noise.
    if (panel.refs.guardRow) {
      let guardText = '';

      // Stuck with recharges already spent (the queue leaves it in localStorage when
      // it cannot get out alone): it is the first thing to see, because it is the
      // only case where the bot needs you to unblock it.
      let stuck = null;
      try {
        stuck = JSON.parse(disk.get(STUCK_STATE, 'null'));
      } catch {
        stuck = null;
      }
      const stuckFresh = Boolean(stuck && Number.isFinite(stuck.at) && Date.now() - stuck.at < 600000);

      const pen = penLabel();

      if (stuckFresh) guardText = 'stuck · press F5';
      else if (dqBlockedNoted) guardText = 'site block';
      else if (session.stopped) guardText = '';
      else if (!primaryRole) guardText = `standby · pen ${pen || '—'}`;
      else if (peerCount > 1) guardText = `writing · pen ${pen || '—'}`;
      else if (session.carefulRaces > 0) guardText = `careful · ${session.carefulRaces}`;
      else if (session.breakUntil > Date.now()) guardText = 'long break';

      setDisplay(panel.refs.guardRow, Boolean(guardText));
      if (guardText) setText(panel.refs.guard, guardText);
      const standby = !primaryRole && !session.stopped ? '1' : '0';
      if (panel.root.dataset.standby !== standby) panel.root.dataset.standby = standby;
    }

    // Watch row: the live snapshot. The panel may say "waiting" while the race is
    // already in countdown; here you see the real phase, who holds the lease and how
    // long the game has gone without counting a key.
    if (panel.refs.watchRow) {
      const live = liveSituation();
      const owner = live.lease.mine ? 'this tab' : live.lease.owner ? 'other tab' : 'no lease';
      const age = live.phase === 'racing' || live.phase === 'countdown'
        ? ` · ${live.acceptedAgeMs < 1000 ? '<1' : Math.round(live.acceptedAgeMs / 1000)}s`
        : '';
      setText(panel.refs.watch, `${live.phase} · ${owner}${age}${live.rescue ? ' · rescue' : ''}`);
      setTitle(panel.refs.watchRow, `Real-time watchdog: ${live.phase}; typing lease ${owner}${live.lease.expiresInMs ? ` (${Math.ceil(live.lease.expiresInMs / 1000)} s left)` : ''}; last accepted key ${live.acceptedAgeMs ? `${live.acceptedAgeMs < 1000 ? '<1' : Math.round(live.acceptedAgeMs / 1000)} s ago` : 'not yet'}; last sent key ${live.sentAgeMs ? `${Math.round(live.sentAgeMs / 1000)} s ago` : 'not yet'}.`);
    }

    // Summary of the day: races, actual average versus target average, boxes and
    // DQ. It is read from what was saved today, so it survives frame reloads.
    if (panel.refs.todayRow) {
      const day = todayRead();
      const parts = [];

      if (day.races > 0) {
        const avg = day.sumWpm / day.races;
        const avgTarget = day.sumTarget / day.races;
        parts.push(`${day.races} race${day.races === 1 ? '' : 's'}`);
        parts.push(`${wpmInt(avg)}/${wpmInt(avgTarget)} wpm`);
      }
      if (day.cash > 0) parts.push(`$${Math.round(day.cash).toLocaleString()}`);
      if (day.boxes > 0) parts.push(`${day.boxes} box${day.boxes === 1 ? '' : 'es'}`);
      if (day.xp > 0) parts.push(`${day.xp.toLocaleString()} XP`);
      if (day.dq > 0) parts.push(`${day.dq} DQ`);

      setDisplay(panel.refs.todayRow, parts.length > 0);
      if (parts.length) setText(panel.refs.today, parts.join(' · '));

      // The detail of the day is in the tooltip (the row is short on purpose):
      // best race, clean streak, time and last DQ.
      const detail = [];
      if (day.races > 0) {
        detail.push(`${day.races} measured race${day.races === 1 ? '' : 's'}`);
        if (day.best > 0) detail.push(`best ${Math.round(day.best)} WPM (${accInt(day.bestAcc || 0)}%)`);
        if (day.races > 0 && day.sumTarget > 0) detail.push(`average target ${(day.sumTarget / day.races).toFixed(0)}`);
        detail.push(`${day.clean} in a row without a DQ`);
        if (day.firstAt) detail.push(`${clockText(day.firstAt)}-${clockText(day.lastAt || Date.now())}`);
      } else {
        detail.push('no measured races yet today');
      }
      if (day.cash > 0) detail.push(`$${Math.round(day.cash).toLocaleString()} in race prizes`);
      if (day.xp > 0) detail.push(`${day.xp.toLocaleString()} XP awarded`);
      if (day.dq > 0) detail.push(`${day.dq} DQ (last ${clockText(day.dqAt) || '—'})`);
      detail.push('⚙ → report for the whole picture');
      setTitle(panel.refs.todayRow, `Today: ${detail.join(' · ')}.`);
    }

    // Daily Mystery Box: the queue records the last claim and when the site will
    // hand out the next one, so the panel can show it without asking the site.
    const boxNext = Number(disk.get(BOX_STATE_NEXT)) || 0;
    const boxLast = Number(disk.get(BOX_STATE_LAST)) || 0;
    // An absurd local date (from a previous version) is not painted as "in 100000
    // h"; it is ignored for the countdown and the status falls to "ready",
    // matching boxDue's decision.
    const saneBoxNext = (() => {
      const now = Date.now();
      return boxNext > now && boxNext <= now + CONFIG.mysteryBox.retryAfterMs + 3600000 ? boxNext : 0;
    })();
    const boxLogRaw = disk.get(BOX_STATE_LOG, '[]');
    let boxLog = [];
    try {
      const parsed = JSON.parse(boxLogRaw || '[]');
      boxLog = Array.isArray(parsed) ? parsed.filter((item) => item && item.at) : [];
    } catch { /* corrupt history: ignored */ }

    // The time given by the site itself controls the local estimate, but only if
    // it is credible and comes as an epoch; a rare value is ignored. During the
    // race the panel is painted twice per second and this JSON can be large. The
    // claim countdown does not need refreshing as often as WPM: read it at most
    // every 15 s.
    const siteProfile = siteUser(15000);
    const countdownRaw = Number(siteProfile && siteProfile.rewardCountdown);
    const site = countdownRaw > 0
      ? boxWaitFromNext(countdownRaw, CONFIG.mysteryBox.retryAfterMs, { pastMeansReady: true, epochOnly: true })
      : null;
    const siteWait = site && !site.bad ? site.wait : 0;
    const siteBoxAt = siteWait > 0 ? Date.now() + siteWait : 0;
    // The garage announces here that it has seen Claim Now!: the card clears a
    // local or site wait that is no longer true. It expires on its own and is not
    // overwritten if the claim just ended.
    const boxReadyAt = Number(disk.get(BOX_STATE_READY, 0)) || 0;
    const boxSettled = boxLast && Date.now() - boxLast < CONFIG.mysteryBox.claimSettleMs;
    const boxReadySynced = boxReadyAt > 0 && Date.now() - boxReadyAt < BOX_STATE_READY_MS && !boxSettled;

    if (panel.refs.boxRow) {
      setDisplay(panel.refs.boxRow, Boolean(boxLast || saneBoxNext || siteBoxAt || boxReadySynced));

      // The tooltip has the last complete claim (prize and time): it is the only
      // place it fits without loading the row.
      const last = boxLog[0];
      setTitle(panel.refs.boxRow, boxReadySynced
        ? `Claim Now! seen in the garage; the box is ready.${last ? ` Last claim: ${last.text} · ${elapsedText(last.at)}.` : ''}`
        : (last
          ? `Last claim: ${last.text} · ${elapsedText(last.at)}${boxLog.length > 1 ? ` · ${boxLog.length} recorded` : ''}`
          : 'Daily Mystery Box in the garage'));
      let boxState = 'ready';
      if (boxReadySynced) {
        setText(panel.refs.box, 'ready now');
      } else if (siteBoxAt > Date.now()) {
        boxState = 'waiting';
        setText(panel.refs.box, `in ${boxWaitText(siteBoxAt - Date.now())}`);
      } else if (!boxLast && saneBoxNext) {
        boxState = 'coming';
        setText(panel.refs.box, 'never claimed');
      } else if (saneBoxNext) {
        boxState = 'waiting';
        setText(panel.refs.box, `in ${boxWaitText(saneBoxNext - Date.now())}`);
      } else {
        setText(panel.refs.box, 'ready now');
      }
      if (panel.root.dataset.box !== boxState) panel.root.dataset.box = boxState;
    }

    // The site session, also visible while the race runs. If the token cannot be
    // read, the row is left out instead of lying.
    if (panel.refs.sessionRow) {
      const exp = sessionExpiryAt();
      setDisplay(panel.refs.sessionRow, Boolean(exp));
      if (exp) {
        const left = exp - Date.now();
        if (left <= 0) {
          setText(panel.refs.sessionLeft, 'expired');
          setColor(panel.refs.sessionLeft, 'var(--bad)');
          setTitle(panel.refs.sessionRow, 'Session token expired: the queue logs in again from the login page.');
        } else {
          setText(panel.refs.sessionLeft, left >= 3600000
            ? `${Math.round(left / 3600000)}h`
            : `${Math.max(1, Math.round(left / 60000))}m`);
          setColor(panel.refs.sessionLeft, left <= 5 * 60000 ? 'var(--warn)' : '');
          setTitle(panel.refs.sessionRow, `Site session: expires in ${Math.max(1, Math.round(left / 60000))} min. The queue renews it on the garage, between races.`);
        }
      }
    }

    // --- v7: header, status bar and log lists --------------
    // The bar below is the line that can be read at a glance: LED, status, mode,
    // WPM live, ceiling and track keys.
    const off = session.stopped;
    // The race panel bar also has to say why you are stopped: before, it said
    // "resumes itself" even after a manual Stop. The shared mark carries the reason
    // and the remaining time, so both windows tell the same story.
    const activeStop = off ? lastStopInfo() : null;
    const stopLeft = activeStop ? Math.max(0, activeStop.endAt - Date.now()) : 0;
    // A terminal ban has no countdown: it remains stopped until it is deleted
    // by hand, even if the 24-hour hold has already expired.
    const terminalStop = Boolean(activeStop && !activeStop.clearedAt && activeStop.terminal);
    const stoppedNow = terminalStop || Boolean(activeStop && !activeStop.clearedAt && stopLeft > 0);
    const stopKind = stoppedNow ? stopReasonKind(activeStop.reason) : null;
    const stateText = off ? 'waiting' : breaking ? 'break' : session.paused ? 'paused' : (session.typing ? 'racing' : 'idle');
    setText(panel.refs.footState, stateText);
    setText(panel.refs.footMode, MODE);
    setText(panel.refs.footCap, Number.isFinite(CONFIG.wpm.hardCap) ? `cap ${CONFIG.wpm.hardCap}` : 'no cap');
    // The watch has its own niche: WPM stays compact, accuracy and clock remain,
    // and mode, cap and ticker disappear. Alt+M cycles through it.
    paintLiveClock(measured, wpm, acc);
    setText(panel.refs.footHint, off
      ? (terminalStop ? 'ban · until cleared'
        : stoppedNow ? `${stopKind.label} · ${stopWaitText(stopLeft)} left` : 'Alt+A resume')
      : session.paused ? 'resume' : 'Alt+S stop');
    // `off` already is session.stopped, so the branch that checked it again was
    // never reached: the break was painted as "waiting", not as "break".
    setText(panel.refs.liveTag, off
      ? (terminalStop ? 'stopped · ban'
        : stoppedNow ? `stopped · ${stopKind.label}` : 'stopped · Alt+A resume')
      : session.typing ? 'racing' : breaking ? 'break' : 'waiting');

    // The record takes up an entire view and is only visible when LOG is opened.
    // The summary is enough to read the challenges; lists are painted when the
    // view mounts, not on every boot tick.
    if (!panel.mountedViews || panel.mountedViews.has('log')) {
      paintLogLists();
      paintChallengeList();
    } else {
      readChallengeProgress();
    }

    // It is only repainted when a new race comes in, not every tick.
    const last = raceHistory[raceHistory.length - 1];
    const signature = `${raceHistory.length}:${last ? last.at : 0}`;
    if (panel.historySig !== signature) {
      panel.historySig = signature;
      renderHistory();
    }
    paintHeroSummary();
  }

  // Nitro Type reward tables. The position pays 480/460/440/420 (400
  // from the fifth), the speed pays 2 x WPM and the accuracy goes in sections.
  const XP_BASE_BY_PLACE = { 1: 480, 2: 460, 3: 440, 4: 420 };

  function xpBaseForPlace(place) {
    return XP_BASE_BY_PLACE[place] || 400;
  }

  function xpAccuracyTier(acc) {
    const rounded = Math.round(Number(acc) || 0);
    if (rounded >= 100) return 100;
    if (rounded === 99) return 75;
    if (rounded === 98) return 50;
    if (rounded === 97) return 25;
    if (rounded === 96) return 15;
    return 0;
  }

  function xpNextAccuracyTier(acc) {
    const rounded = Math.round(Number(acc) || 0);
    if (rounded < 96) return { pct: 96, xp: 15 };
    if (rounded < 97) return { pct: 97, xp: 25 };
    if (rounded < 98) return { pct: 98, xp: 50 };
    if (rounded < 99) return { pct: 99, xp: 75 };
    if (rounded < 100) return { pct: 100, xp: 100 };
    return null;
  }

  // Breakdown of the actual prize. `session` is the rest: session bonuses, challenges,
  // boxes or any extra that the race package includes.
  // The base/speed/accuracy tables are those of the current patch: if the game
  // changes them (event, season or bonus), you have to check XP_BASE_BY_PLACE and
  // xpAccuracyTier before trusting this row.
  function xpBreakdown(row) {
    if (!row) return null;
    const total = Number(row.xp);
    if (!Number.isFinite(total) || total <= 0) return null;

    const place = Number(row.place);
    const wpm = Number(row.wpm);
    const acc = Number(row.acc);
    const base = xpBaseForPlace(place);
    const speed = Number.isFinite(wpm) && wpm > 0 ? Math.round(wpm) * 2 : 0;
    const accuracy = xpAccuracyTier(acc);
    const rounded = Math.round(total);

    return {
      total: rounded,
      base,
      speed,
      accuracy,
      session: Math.max(0, rounded - base - speed - accuracy),
      place: Number.isFinite(place) && place > 0 ? place : null,
      acc: Number.isFinite(acc) ? acc : 0,
    };
  }

  // Flat line chart: the real WPM is solid, the race target is dashed. A user
  // opens LOG to see whether the plan holds, not to read ten rows of numbers.
  function paintHistoryChart() {
    const canvas = panel.refs && panel.refs.historyChart;
    if (!canvas || typeof canvas.getContext !== 'function') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const key = panel.refs && panel.refs.historyChartKey;
    canvas.style.display = 'block';
    if (key) key.style.display = 'flex';
    const width = Math.max(220, Math.round(canvas.clientWidth || 420));
    const height = 104;
    const ratio = Math.max(1, Math.min(3, Number(canvas.ownerDocument.defaultView.devicePixelRatio) || 1));
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const series = historyChartSeries(raceHistory, width, height, 12);
    if (!series.rows) {
      // An empty LOG keeps the old height: the chart appears with the first race.
      canvas.style.display = 'none';
      if (key) key.style.display = 'none';
      return;
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,.10)';
    for (let i = 0; i < 3; i += 1) {
      const y = 12 + (i * (height - 24)) / 2;
      ctx.beginPath();
      ctx.moveTo(12, y);
      ctx.lineTo(width - 12, y);
      ctx.stroke();
    }
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#7cc7ff';
    ctx.beginPath();
    ctx.stroke(new Path2D(series.wpmPath));
    if (series.targetPath) {
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = '#8a93a2';
      ctx.stroke(new Path2D(series.targetPath));
      ctx.restore();
    }
    ctx.fillStyle = '#8a93a2';
    ctx.font = '9px sans-serif';
    ctx.fillText(String(series.max), 12, 9);
    ctx.fillText(String(series.min), 12, height - 2);
  }

