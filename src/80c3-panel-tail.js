  function paintPanelTail(breaking, measured, wpm, acc) {
    const limitMode = session.raceLimit ? 'on' : 'off';
    if (panel.root.dataset.limit !== limitMode) panel.root.dataset.limit = limitMode;
    paintPanelActions();

    // Race progress: number of accepted characters and a thin bar below the
    // marker. Without a loaded lesson (results, break), a placeholder is shown.
    paintRaceProgress(wpm);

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
    // A press sent in the last 90 s is still waiting for the site modal. The
    // row says "claiming" instead of "ready now", so a second press is not
    // invited while the first one is in flight.
    const boxTryAt = Number(disk.get(BOX_STATE_TRY, 0)) || 0;
    const boxTrying = boxTryAt > 0 && Date.now() - boxTryAt < 90000
      && (!boxLast || boxTryAt > boxLast) && !boxSettled;

    if (panel.refs.boxRow) {
      setDisplay(panel.refs.boxRow, Boolean(boxLast || saneBoxNext || siteBoxAt || boxReadySynced || boxTrying));

      // The tooltip has the last complete claim (prize and time): it is the only
      // place it fits without loading the row.
      const last = boxLog[0];
      setTitle(panel.refs.boxRow, boxTrying
        ? `Claim press sent ${elapsedText(boxTryAt)}; waiting for the site answer.${last ? ` Last claim: ${last.text} · ${elapsedText(last.at)}.` : ''}`
        : boxReadySynced
        ? `Claim Now! seen in the garage; the box is ready.${last ? ` Last claim: ${last.text} · ${elapsedText(last.at)}.` : ''}`
        : (last
          ? `Last claim: ${last.text} · ${elapsedText(last.at)}${boxLog.length > 1 ? ` · ${boxLog.length} recorded` : ''}`
          : 'Daily Mystery Box in the garage'));
      let boxState = 'ready';
      if (boxTrying) {
        boxState = 'claiming';
        setText(panel.refs.box, 'claiming…');
      } else if (boxReadySynced) {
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
    paintAgentLine();
    paintHeroSummary();
  }
