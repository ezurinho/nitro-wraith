  function derivePanelContext(input = {}) {
    const now = Number(input.now) || Date.now();
    if (input.banned) {
      return { key: 'banned', title: 'Account blocked', detail: 'Clear the ban in the garage before racing again.', pill: 'BAN' };
    }
    if (input.offline) {
      return { key: 'offline', title: 'Waiting for network', detail: 'The queue resumes when the connection returns.', pill: 'OFFLINE' };
    }
    if (Number(input.blockedUntil) > now) {
      const left = Math.max(1, Math.ceil((Number(input.blockedUntil) - now) / 60000));
      return { key: 'blocked', title: 'Cooling down', detail: `Site block clears in about ${left} min.`, pill: 'BLOCKED' };
    }
    if (input.stopped) {
      return { key: 'stopped', title: 'Stopped', detail: input.reason || 'Press Resume when you are ready.', pill: 'STOPPED' };
    }
    if (input.stopAfterRace) {
      return { key: 'stopped', title: 'Stopping after this race', detail: 'The current race finishes before the queue stops.', pill: 'PENDING' };
    }
    if (Number(input.breakUntil) > now) {
      const left = Math.max(1, Math.ceil((Number(input.breakUntil) - now) / 60000));
      if (input.microBreak) {
        return { key: 'break', title: 'Micro break', detail: `Stand up for 1 min; next race in about ${left} min.`, pill: 'BREAK' };
      }
      return { key: 'break', title: 'Taking a human break', detail: `Next race in about ${left} min.`, pill: 'BREAK' };
    }
    if (input.paused) {
      return { key: 'paused', title: 'Typing paused', detail: 'Resume now or wait for the short auto-resume.', pill: 'PAUSED' };
    }
    if (input.typing) {
      return { key: 'running', title: 'Race in progress', detail: 'Pace and accuracy are following this account.', pill: 'LIVE' };
    }
    if (input.activeGate) {
      return { key: 'scheduled', title: 'Outside active hours', detail: `The queue opens at ${input.activeGate.nextText || 'the next window'}.`, pill: 'SCHEDULED' };
    }
    if (input.dailyReached || input.limitReached) {
      return { key: 'limit', title: 'Session complete', detail: input.reason || 'A fresh session is ready when you resume.', pill: 'LIMIT' };
    }
    return { key: 'waiting', title: 'Ready when you are', detail: 'The queue is waiting for the next race.', pill: 'AUTO' };
  }

  function currentPanelContext() {
    const now = Date.now();
    return derivePanelContext({
      now,
      banned: terminalBanActive(),
      offline: !onlineNow(),
      blockedUntil: siteBlockedUntil(),
      stopped: session.stopped,
      stopAfterRace: session.stopAfterRace,
      breakUntil: session.breakUntil,
      microBreak: session.microBreak === true,
      paused: session.paused,
      typing: session.typing,
      activeGate: activeGate(now),
      dailyReached: dailyLimitReached(),
      limitReached: limitReached(),
      reason: capReason(),
    });
  }

  function paintPanelContext(context) {
    if (!panel.root || !panel.refs.contextBanner) return;
    const next = context || currentPanelContext();
    if (panel.root.dataset.context !== next.key) panel.root.dataset.context = next.key;
    if (panel.refs.contextBanner.dataset.context !== next.key) panel.refs.contextBanner.dataset.context = next.key;
    setText(panel.refs.contextTitle, next.title);
    setText(panel.refs.contextDetail, next.detail);
    setText(panel.refs.contextPill, next.pill);
  }

  // The only thing visible with the panel folded. The rest of the panel stays as
  // is and is fully repainted when expanded, not on every beat.
  function paintPanelActions() {
    const pauseLeft = session.paused && session.pauseEndsAt
      ? Math.max(0, Math.ceil((session.pauseEndsAt - Date.now()) / 1000))
      : 0;
    setText(panel.refs.toggle, session.paused
      ? (pauseLeft ? `Resume · ${pauseLeft}` : 'Resume')
      : 'Pause');
    if (panel.refs.toggle && panel.refs.toggle.disabled !== session.stopped) {
      panel.refs.toggle.disabled = session.stopped;
    }
    if (panel.refs.stop) {
      const pending = session.stopAfterRace ? 'true' : 'false';
      if (panel.refs.stop.dataset.pending !== pending) panel.refs.stop.dataset.pending = pending;
      setText(panel.refs.stop, session.stopped ? 'Resume' : 'Stop');
      const title = session.stopped && terminalBanActive()
        ? 'Account banned: clear the stop in the garage before racing again'
        : session.stopped
          ? 'Resume now · Alt+A (daily budget and active hours still apply)'
          : 'Stop after the current race · Alt+S';
      if (panel.refs.stop.title !== title) setTitle(panel.refs.stop, title);
      if (panel.refs.stop.disabled !== false) panel.refs.stop.disabled = false;
    }
  }

  // While waiting there is no race to follow: 2 s is enough for the clock and the
  // state. During typing it returns to 1 s so the panel does not miss a visible
  // race change. Live reading (WPM, accuracy, clock and progress) runs separately
  // at 4 Hz: these two seconds are for the full cards, not the scoreboard.
  function panelPaintEveryMs() {
    return session.typing ? 1000 : 2000;
  }

  // Short window of accepted characters: measures the pace of NOW, not the
  // race average. It is sampled from the 250 ms heartbeat and never touches the
  // game state or reads the DOM again.
  const LIVE_PACE_WINDOW_MS = 6000;
  const LIVE_PACE_MIN_MS = 3000;
  const LIVE_PACE_MIN_CHARS = 3;
  let liveRecentSamples = [];
  let liveRecentKey = '';

  // Pure: the two figures come from the same sample window, so the WPM
  // and recent accuracy always describe the same characters. The
  // accuracy uses the game formula (errors / keystrokes) and not the accumulated one.
  function liveRecentFrom(samples) {
    if (!Array.isArray(samples) || samples.length < 2) return null;
    const first = samples[0];
    const end = samples[samples.length - 1];
    const minutes = (end.at - first.at) / 60000;
    const typed = end.typed - first.typed;
    if (!(minutes > 0) || minutes < LIVE_PACE_MIN_MS / 60000) return null;
    if (!(typed >= LIVE_PACE_MIN_CHARS)) return null;
    const errors = end.errors - first.errors;
    return {
      pace: (typed / 5) / minutes,
      accuracy: Number.isFinite(errors)
        ? clamp((1 - errors / typed) * 100, 0, 100)
        : null,
    };
  }

  function liveRecentNow(now = Date.now()) {
    const key = `${session.startedAt}:${session.endedAt}`;
    if (key !== liveRecentKey) {
      liveRecentKey = key;
      liveRecentSamples = [];
    }
    const typed = Math.max(0, session.chars - session.nitroChars);
    const errors = Math.max(0, Number(session.errors) || 0);
    // After a pause longer than the window the old sample does not drag: the new
    // streak starts from the first key accepted when you return.
    if (liveRecentSamples.length
      && now - liveRecentSamples[liveRecentSamples.length - 1].at > LIVE_PACE_WINDOW_MS) {
      liveRecentSamples = [];
    }
    const last = liveRecentSamples[liveRecentSamples.length - 1];
    if (!last || last.typed !== typed || last.errors !== errors) {
      liveRecentSamples.push({ at: now, typed, errors });
    }
    const horizon = now - LIVE_PACE_WINDOW_MS;
    while (liveRecentSamples.length > 2 && liveRecentSamples[0].at < horizon) liveRecentSamples.shift();
    return liveRecentFrom(liveRecentSamples);
  }

  // Population standard deviation of the recent WPM samples. It is a spread,
  // not a score: a small number means the last seconds held one pace. Fewer
  // than three samples cannot describe a spread, so the line stays quiet.
  function rhythmSpread(samples) {
    if (!Array.isArray(samples)) return null;
    const values = samples
      .map((value) => Number(value))
      .filter((value) => Number.isFinite(value) && value > 0);
    if (values.length < 3) return null;
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    const variance = values.reduce((sum, value) => sum + ((value - mean) ** 2), 0) / values.length;
    return {
      samples: values.length,
      mean,
      sd: Math.sqrt(variance),
      text: `±${Math.round(Math.sqrt(variance))} wpm`,
    };
  }

  function paintLiveNumbers(measured, wpm, acc, siteSourced = false) {
    const showSite = Boolean(measured && siteSourced);
    // Realised WPM of this race from the typed characters and the race clock,
    // next to the fixed target. Outside 5% is said in words on the row.
    const realised = typeof wpmNow === 'function' ? wpmNow() : 0;
    const raceTarget = sessionTargetWpm();
    setText(panel.refs.raceRealised, realised > 0 ? wpmInt(realised) : '—');
    const outside = realised > 0 && raceTarget > 0 && Math.abs(realised - raceTarget) > raceTarget * 0.05;
    const misses = session.typing && !session.endedAt ? session.missStreak | 0 : 0;
    const recentNow = liveRecentNow();
    const drop = recentNow ? paceDropPct(recentNow.pace, raceTarget) : null;
    const paceNote = drop !== null
      ? `pace -${drop}%`
      : realised > 0
        ? (raceTarget > 0 ? (outside ? `outside ±5% of ${raceTarget}` : `in band of ${raceTarget}`) : 'measured')
        : 'waiting for keys';
    const spread = rhythmSpread(rhythmSamples);
    const spreadNote = spread ? ` · spread ${spread.text}` : '';
    setText(panel.refs.raceRealisedNote, misses > 0
      ? `${paceNote}${spreadNote} · ${missRunText(misses)}`
      : `${paceNote}${spreadNote}`);
    if (panel.refs.raceRealisedNote) {
      const state = drop !== null || misses >= 3 ? 'warn' : realised > 0 ? (outside ? 'warn' : 'ok') : 'idle';
      if (panel.refs.raceRealisedNote.dataset.state !== state) {
        panel.refs.raceRealisedNote.dataset.state = state;
      }
      setTitle(panel.refs.raceRealisedNote, drop !== null
        ? `Recent pace is ${drop}% under the ${raceTarget} WPM target. Keep the next keys steady; the target does not change.`
        : misses > 0
          ? `Wrong keys in a row: ${misses}. Worst this race: ${session.missWorst | 0}. A correct key clears the run.`
          : 'Realised pace against the target for this race. The band is five percent either side.');
    }
    flashValue(panel.refs.live, showSite ? wpmInt(wpm) : '—');
    flashValue(panel.refs.acc, showSite ? `${Math.round(acc)}%` : '—');
    setText(panel.refs.liveWpmLabel, 'site wpm');
    setGood(panel.refs.live, showSite ? wpm >= sessionTargetWpm() * 0.95 : null);
    setGood(panel.refs.acc, showSite ? Math.round(acc) >= Math.round(sessionTargetAccuracy()) : null);
    setTitle(panel.refs.live, showSite
      ? 'Current WPM exactly as the Nitro Type race HUD prints it.'
      : 'The Nitro Type HUD has not printed a WPM yet. The panel does not substitute the engine estimate; the log keeps it for comparison.');
    setTitle(panel.refs.acc, showSite
      ? 'Accuracy exactly as the Nitro Type race HUD prints it, rounded to a whole percent.'
      : 'The Nitro Type HUD has not printed an accuracy yet. The panel does not substitute an engine estimate.');

    // Freshness: how long since the game accepted the last key. If the race is
    // still alive but the numbers do not move, it is reported in amber and the two
    // recent figures are hidden rather than shown as live telemetry.
    const racing = Boolean(session.typing && !session.endedAt);
    const acceptedAt = Number(session.lastAcceptedAt) || 0;
    const age = acceptedAt ? Math.max(0, Date.now() - acceptedAt) : null;
    const stale = racing && age !== null && age > 2500;
    const frozenWarning = `No accepted key for ${Math.round(Math.max(0, age || 0) / 1000)} s while the race is live: the readout is frozen, not current.`;

    const recent = liveRecentNow();
    const recentPace = recent ? recent.pace : null;
    const recentAcc = recent ? recent.accuracy : null;
    flashValue(panel.refs.liveNow, stale || recentPace === null ? '—' : wpmInt(recentPace));
    flashValue(panel.refs.liveNowAcc, stale || recentAcc === null ? '—' : `${Math.round(recentAcc)}%`);
    setGood(panel.refs.liveNow, stale ? false : null);
    setGood(panel.refs.liveNowAcc,
      stale ? false : recentAcc === null ? null : recentAcc >= sessionTargetAccuracy());
    setTitle(panel.refs.liveNow, stale
      ? frozenWarning
      : recentPace === null
        ? `Recent pace: needs at least ${LIVE_PACE_MIN_MS / 1000} seconds and a few accepted keys inside the last ${LIVE_PACE_WINDOW_MS / 1000} seconds.`
        : `Recent pace: ${Math.round(recentPace)} WPM over the last ${LIVE_PACE_WINDOW_MS / 1000} seconds of accepted keys. The session row is the cumulative average.`);
    setTitle(panel.refs.liveNowAcc, stale
      ? frozenWarning
      : recentAcc === null
        ? `Recent accuracy: needs at least ${LIVE_PACE_MIN_MS / 1000} seconds and a few accepted keys inside the last ${LIVE_PACE_WINDOW_MS / 1000} seconds.`
        : `Recent accuracy: ${Math.round(recentAcc)}% over the last ${LIVE_PACE_WINDOW_MS / 1000} seconds of accepted keys (errors / typed, the game formula). The accuracy above is cumulative.`);

    let ageText = '—';
    if (session.endedAt) ageText = 'final';
    else if (age !== null && (racing || measured)) {
      ageText = stale ? `stalled ${Math.round(age / 1000)}s` : `${Math.round(age / 1000)}s`;
    }
    setText(panel.refs.liveAge, ageText);
    setGood(panel.refs.liveAge, stale ? false : null);
    setTitle(panel.refs.liveAge, stale
      ? frozenWarning
      : 'Data age: seconds since the game accepted the last key. Refreshed four times per second; amber means the race has gone quiet.');
    // 8.36: session age chip next to the Live header: time since this run started.
    if (panel.refs.sessAge) {
      const ageLine = sessionAgeText(session.tandaStartedAt, Date.now());
      setText(panel.refs.sessAge, ageLine || '—');
      setHidden(panel.refs.sessAge, !ageLine);
      setTitle(panel.refs.sessAge, ageLine
        ? `Session age: ${ageLine} since this run started.`
        : 'Session age: waiting for the first race.');
    }
    paintRaceStrip();
    return { pace: recentPace, accuracy: recentAcc, stale };
  }

  // Live race strip: current word split around the typed index plus the next
  // words. It reads the site typing component read-only and hides itself when
  // no race is live or the lesson text is not readable.
  let raceStripSig = '';
  function paintRaceStrip() {
    const refs = panel.refs;
    if (!refs || !refs.raceStrip) return;
    const racing = Boolean(session.typing) && !session.endedAt;
    const app = racing && typeof findTypingApp === 'function' ? findTypingApp() : null;
    const content = app && typeof getContent === 'function' ? getContent(app) : '';
    const index = app && typeof getIndex === 'function' ? getIndex(app) : -1;
    const strip = racing && content && index >= 0 ? raceStripFrom(content, index) : null;
    setHidden(refs.raceStrip, !strip);
    if (!strip) {
      if (raceStripSig) {
        raceStripSig = '';
        setText(refs.raceStripTyped, '');
        setText(refs.raceStripRest, '');
        setText(refs.raceStripAhead, '');
      }
      return;
    }
    const sig = `${strip.pos}:${strip.total}:${strip.typedPart}|${strip.restPart}|${strip.ahead.join(' ')}`;
    if (sig === raceStripSig) return;
    raceStripSig = sig;
    setText(refs.raceStripTyped, strip.typedPart);
    setText(refs.raceStripRest, strip.restPart);
    setText(refs.raceStripAhead, strip.ahead.length ? strip.ahead.join(' ') : '');
    const label = `Current word ${strip.typedPart}${strip.restPart}, character ${strip.pos} of ${strip.total}. Next: ${strip.ahead.join(' ') || 'end of lesson'}.`;
    if (refs.raceStrip.getAttribute('aria-label') !== label) refs.raceStrip.setAttribute('aria-label', label);
  }

  // Last session recap: written by closeTanda when a block closes. The card
  // stays hidden until one exists and only repaints when its data changes.
  let recapPaintEl = null;
  let recapPaintSig = '';
  function lastRecapInfo() {
    try {
      const saved = JSON.parse(localStorage.getItem(RECAP_KEY) || 'null');
      if (!saved || !(Number(saved.at) > 0) || !(Number(saved.races) > 0)) return null;
      return saved;
    } catch {
      return null;
    }
  }

  // Short button feedback after a copy: the label says "copied" for a moment
  // and the accent border marks the button. The old label comes back by itself.
  const copiedTimers = new WeakMap();
  function flashCopied(button, ok = true) {
    if (!button) return;
    if (!button.dataset.label) button.dataset.label = button.textContent;
    const timer = copiedTimers.get(button);
    if (timer) clearTimeout(timer);
    button.textContent = ok ? 'copied' : 'failed';
    button.dataset.copied = ok ? '1' : '0';
    const restore = setTimeout(() => {
      copiedTimers.delete(button);
      button.textContent = button.dataset.label || '';
      delete button.dataset.copied;
    }, 1400);
    copiedTimers.set(button, restore);
  }

  function copyLastRecap() {
    const recap = lastRecapInfo();
    const line = recapCopyLine(recap);
    if (!line) {
      log('No session recap yet.');
      return false;
    }
    const noted = () => {
      log(`Copied: ${line}`);
      flashCopied(panel.refs && panel.refs.recapCopy);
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

  // 8.35: values for the `copy stats` button in the Live header. They come from
  // the same totals the Live card paints: tandaAverages() for the measured
  // races and todayRead() for XP and cash. Nothing is estimated.
  function sessionStatsInfo() {
    const avg = tandaAverages();
    const day = todayRead();
    const races = Math.max(Number(session.races) || 0, Number(session.sumRaces) || 0);
    const dayXp = day && Number(day.xp) > 0 ? Number(day.xp) : 0;
    return {
      version: VERSION,
      races,
      avgWpm: avg ? avg.wpm : 0,
      acc: avg ? avg.acc : 0,
      peak: Number(session.peakSiteWpm) || 0,
      target: avg ? avg.target : 0,
      xp: dayXp > 0 ? dayXp : (Number(session.xp) || 0),
      cash: day && Number(day.cash) > 0 ? Number(day.cash) : 0,
    };
  }

  function copySessionStats() {
    const line = sessionStatsLine(sessionStatsInfo());
    if (!line) {
      log('No measured races in this session yet.');
      return false;
    }
    const noted = () => {
      log(`Copied: ${line}`);
      flashCopied(panel.refs && panel.refs.sessCopy);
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

  function paintRecap() {
    const refs = panel.refs;
    if (!refs || !refs.recapCard) return;
    const card = refs.recapCard;
    const recap = lastRecapInfo();
    const show = Boolean(recap);
    setHidden(card, !show);
    if (!show) return;
    const sig = `${recap.at}:${recap.races}:${recap.wpm}:${recap.acc}:${recap.xp}:${recap.best}:${recap.durationMs}:${recap.reason}`;
    if (card === recapPaintEl && sig === recapPaintSig) return;
    recapPaintEl = card;
    recapPaintSig = sig;
    const line = recapCopyLine(recap);
    setText(refs.recapLine, String(recap.reason || 'closed').slice(0, 42));
    setText(refs.recapRaces, String(recap.races));
    setText(refs.recapWpm, Number.isFinite(recap.wpm) ? String(recap.wpm) : '—');
    setText(refs.recapAcc, Number.isFinite(recap.acc) ? `${recap.acc}%` : '—');
    setText(refs.recapXp, Number(recap.xp) > 0 ? Number(recap.xp).toLocaleString() : '—');
    setText(refs.recapBest, Number.isFinite(recap.best) ? String(recap.best) : '—');
    setText(refs.recapTime, Number(recap.durationMs) > 0 ? recapDurationText(recap.durationMs) : '—');
    const label = `Last session recap: ${line}`;
    if (card.getAttribute('aria-label') !== label) card.setAttribute('aria-label', label);
    setTitle(card, line);
  }

  // Dry run: simulate a local sample with the real pacer. The button lives in
  // TUNE; the result stays in the row until the page reloads.
  let dryRunLast = null;
  function runDryRace() {
    if (session.typing || (typeof raceIsLive === 'function' && raceIsLive())) {
      if (panel.refs && panel.refs.dryRunNote) setText(panel.refs.dryRunNote, 'wait for the race to end');
      log('Dry run: wait for the race to end before running the test.');
      return null;
    }
    const result = typeof dryRunSimulate === 'function' ? dryRunSimulate() : null;
    if (!result) {
      if (panel.refs && panel.refs.dryRunNote) setText(panel.refs.dryRunNote, 'no target yet');
      return null;
    }
    dryRunLast = result;
    paintDryRun();
    log(`Dry run: ${dryRunLine(result)}.`);
    updatePanel();
    return result;
  }

  function paintDryRun() {
    if (panel.refs && panel.refs.dryRunNote) setText(panel.refs.dryRunNote, dryRunLine(dryRunLast));
  }

  /* --------------------------------------------------------------------------
   * Race focus and rhythm chart
   * ------------------------------------------------------------------------ */
  // The focus strip answers three questions during the race without forcing you
  // to look at the table: am I still going, how much is left, and what pace to
  // hold. aria-live lives in a separate region and only changes in sections
  // (quarters of the race), so it does not announce a phrase for every key.
  let focusAnnounceKey = '';

  function paintRaceFocus(measured, wpm, acc) {
    if (!panel.refs || !panel.refs.focusStrip) return;
    const running = Boolean(session.typing) && !session.endedAt;
    if (!running) {
      focusAnnounceKey = '';
      return;
    }
    const total = Math.max(0, Number(session.total) || 0);
    const pos = clamp(session.pos, 0, total || 0);
    const left = total > 0 ? Math.max(0, total - pos) : null;
    const target = Math.round(raceWpm());
    setText(panel.refs.focusState, 'LIVE');
    setText(panel.refs.focusNext, left === null
      ? `hold ${target} wpm`
      : left === 0 ? `finish · hold ${target} wpm`
        : `${left} left · hold ${target} wpm`);
    const bucket = total > 0 ? Math.floor((pos / total) * 4) : 0;
    const key = `${session.startedAt}:${bucket}`;
    if (key !== focusAnnounceKey && panel.refs.focusAnnounce) {
      focusAnnounceKey = key;
      setText(panel.refs.focusAnnounce, measured
        ? `Race in progress: ${pos} of ${total || '?'} at ${wpmInt(wpm)} wpm, ${Math.round(acc)}% accuracy.`
        : 'Race in progress.');
    }
  }

  // Pace: one sample per second of recent speed (not the race average) against
  // the target, with a +-2 WPM band. The graph does not appear until there are
  // three samples and is cleared when another race starts.
  const RHYTHM_MAX = 24;
  const RHYTHM_MIN = 3;
  let rhythmSamples = [];
  let rhythmLastSampleAt = 0;
  let rhythmRaceKey = '';
  let rhythmPaintEl = null;
  let rhythmPaintSig = '';

  function rhythmReset() {
    rhythmSamples = [];
    rhythmLastSampleAt = 0;
    paintRhythm();
    return true;
  }

  function rhythmAdd(value) {
    const wpm = Math.round(Number(value));
    if (!Number.isFinite(wpm) || wpm <= 0) return false;
    rhythmSamples.push(wpm);
    if (rhythmSamples.length > RHYTHM_MAX) rhythmSamples.shift();
    paintRhythm();
    return true;
  }

  function maybeSampleRhythm(measured, recent) {
    if (!measured || !session.typing || session.endedAt || !recent) return;
    if (recent.stale || recent.pace === null) return;
    const key = `${session.startedAt}:${session.endedAt}`;
    if (key !== rhythmRaceKey) {
      rhythmRaceKey = key;
      rhythmSamples = [];
      rhythmLastSampleAt = 0;
    }
    const now = Date.now();
    if (rhythmLastSampleAt && now - rhythmLastSampleAt < 1000) return;
    rhythmLastSampleAt = now;
    rhythmAdd(recent.pace);
  }

  function paintRhythm() {
    if (!panel.refs || !panel.refs.rhythmWrap) return;
    const wrap = panel.refs.rhythmWrap;
    // The full repaint runs at 1-2 Hz with almost the same samples every time.
    // The signature includes the node so a remounted panel paints a timestamp even
    // though the samples have not changed.
    const sig = `${rhythmSamples.length}:${rhythmSamples.join(',')}:${raceWpm()}`;
    if (wrap === rhythmPaintEl && sig === rhythmPaintSig) return;
    rhythmPaintEl = wrap;
    rhythmPaintSig = sig;
    const ready = rhythmSamples.length >= RHYTHM_MIN;
    const readyFlag = ready ? '1' : '0';
    if (wrap.dataset.ready !== readyFlag) wrap.dataset.ready = readyFlag;
    const line = panel.refs.rhythmLine;
    if (!ready) {
      if (line) line.setAttribute('points', '');
      return;
    }
    const avgRaw = rhythmSamples.reduce((sum, value) => sum + value, 0) / rhythmSamples.length;
    const avg = Math.round(avgRaw);
    const planned = Number(raceWpm());
    const target = Number.isFinite(planned) && planned > 0 ? Math.round(planned) : avg;
    // The axis adjusts to what is shown, with a minimum of 8 WPM so a flat streak
    // does not become a line that jumps from edge to edge.
    let min = Math.min(...rhythmSamples, target - 2);
    let max = Math.max(...rhythmSamples, target + 2);
    if (max - min < 8) {
      const mid = (min + max) / 2;
      min = mid - 4;
      max = mid + 4;
    }
    const pad = (max - min) * 0.12;
    min -= pad;
    max += pad;
    const yFor = (value) => clamp(30 - ((value - min) / (max - min)) * 30, 0, 30);
    const count = rhythmSamples.length;
    if (line) {
      const points = rhythmSamples
        .map((value, index) => `${((index / (count - 1)) * 100).toFixed(2)},${yFor(value).toFixed(2)}`)
        .join(' ');
      line.setAttribute('points', points);
    }
    const bandTop = yFor(target + 2);
    const bandBottom = yFor(target - 2);
    if (panel.refs.rhythmBand) {
      const height = Math.max(0.8, bandBottom - bandTop);
      panel.refs.rhythmBand.setAttribute('y', bandTop.toFixed(2));
      panel.refs.rhythmBand.setAttribute('height', height.toFixed(2));
    }
    if (panel.refs.rhythmTarget) {
      const y = yFor(target).toFixed(2);
      panel.refs.rhythmTarget.setAttribute('y1', y);
      panel.refs.rhythmTarget.setAttribute('y2', y);
    }
    const spread = rhythmSpread(rhythmSamples);
    const summary = `${count} samples · ${avg} wpm avg${spread ? ` · spread ${spread.text}` : ''} · target ${target} wpm`;
    setText(panel.refs.rhythmNote, summary);
    if (panel.refs.rhythmChart) {
      panel.refs.rhythmChart.setAttribute('aria-label', `Rhythm chart: ${summary}. The band is two wpm either side of the target.`);
    }
  }

  function paintRaceProgress(wpm = 0) {
    const total = session.total;
    const pos = clamp(session.pos, 0, total || 0);
    const racePct = total > 0 ? progressPct(pos, total) : 0;
    setText(panel.refs.progress, total > 0 ? `${pos}/${total}` : '—');
    setText(panel.refs.finishEta,
      total > 0 ? raceEtaText(Math.max(0, total - pos), wpm) : '—');
    if (panel.refs.progFill) {
      // scaleX instead of width: the browser animates the transform without re-layout.
      const scale = `scaleX(${(racePct / 100).toFixed(4)})`;
      if (panel.refs.progFill.style.transform !== scale) panel.refs.progFill.style.transform = scale;
    }
    if (panel.root) {
      const fill = (racePct / 100).toFixed(4);
      if (panel.root.style.getPropertyValue('--race-fill') !== fill) {
        panel.root.style.setProperty('--race-fill', fill);
      }
    }
  }

  function paintLiveClock(measured, wpm, acc) {
    setText(panel.refs.footWpm, measured ? `${wpmInt(wpm)} wpm` : '— wpm');
    setText(panel.refs.footAcc, measured ? `${Math.round(acc)}%` : '— acc');
    // The clock freezes at the end of the race: before it kept adding for
    // the results screen and it seemed that the race was not over.
    const end = session.endedAt || Date.now();
    const raceSeconds = measured && session.startedAt
      ? Math.max(0, Math.round((end - session.startedAt) / 1000))
      : 0;
    setText(panel.refs.footClock, raceSeconds
      ? `${Math.floor(raceSeconds / 60)}:${String(raceSeconds % 60).padStart(2, '0')}`
      : '0:00');
  }

  function updateLiveReadout() {
    if (!panel.root || !panel.root.isConnected) return;
    if (!liveReadoutActive(session, document.hidden, panel.root.dataset.collapsed === 'true')) return;
    const measured = session.chars > 0;
    // The 4 Hz tick must obey the same rule as the full repaint: the site's
    // HUD is the headline whenever it is printing, and the engine estimate is
    // only the labelled fallback. Without this the big number and its label
    // flipped between site and engine four times per second.
    const liveStats = session.startedAt && !session.endedAt
      ? hudMetrics() : { wpm: null, accuracy: null };
    const siteWpm = Number.isFinite(Number(liveStats.wpm)) && Number(liveStats.wpm) > 0
      ? Number(liveStats.wpm) : null;
    const siteAcc = Number.isFinite(Number(liveStats.accuracy)) && Number(liveStats.accuracy) > 0
      ? Number(liveStats.accuracy) : null;
    const wpm = siteWpm === null ? (measured ? wpmNow() : 0) : siteWpm;
    const acc = siteAcc === null ? (measured ? accuracyNow() : 0) : siteAcc;
    const recent = paintLiveNumbers(measured, wpm, acc, siteWpm !== null);
    paintRaceFocus(measured, wpm, acc);
    paintRaceProgress(wpm);
    paintLiveClock(measured, wpm, acc);
    maybeSampleRhythm(measured, recent);
  }

  // A completed challenge is a warning, not a background detail: it does not
  // wait for the next 2 s beat. It is grouped into one repaint so two challenges
  // that land together do not merge two updates.
  let panelRefreshTimer = 0;
  function schedulePanelRefresh() {
    if (panelRefreshTimer) return;
    panelRefreshTimer = setTimeout(() => {
      panelRefreshTimer = 0;
      updatePanel();
    }, 0);
  }

  // The first screen: five numbers and the race counts. It reads the values the
  // panel already painted, so the big line cannot disagree with the rows.
  // Live form strip: the last ten saved races as flat bars with their target
  // line. It repaints only when a race is added or the last row changes, not
  // on every 1-2 s panel beat.
  let formPaintEl = null;
  let formPaintKey = '';
  function paintFormStrip() {
    if (!panel.refs || !panel.refs.formWrap) return;
    const wrap = panel.refs.formWrap;
    const list = Array.isArray(raceHistory) ? raceHistory : [];
    const last = list.length ? list[list.length - 1] : null;
    const key = `${list.length}:${last ? Number(last.at) || 0 : 0}:${last ? Number(last.wpm) || 0 : 0}:${last ? Number(last.place) || 0 : 0}`;
    if (wrap === formPaintEl && key === formPaintKey) return;
    formPaintEl = wrap;
    formPaintKey = key;

    const series = formStripFrom(list, 300, 44, 3);
    wrap.hidden = series.rows < 2;
    if (series.rows < 2) {
      if (panel.refs.formBars) panel.refs.formBars.replaceChildren();
      if (panel.refs.formTarget) panel.refs.formTarget.setAttribute('points', '');
      setText(panel.refs.formNote, '');
      return;
    }

    const chart = panel.refs.formChart;
    const bars = panel.refs.formBars;
    if (!chart || !bars) return;
    const doc = bars.ownerDocument;
    const NS = 'http://www.w3.org/2000/svg';
    const nodes = series.bars.map((bar) => {
      const rect = doc.createElementNS(NS, 'rect');
      rect.setAttribute('class', 'form-bar');
      rect.dataset.state = bar.state;
      rect.setAttribute('x', bar.x.toFixed(2));
      rect.setAttribute('y', bar.y.toFixed(2));
      rect.setAttribute('width', bar.w.toFixed(2));
      rect.setAttribute('height', bar.h.toFixed(2));
      rect.setAttribute('rx', '1');
      return rect;
    });
    bars.replaceChildren(...nodes);
    if (panel.refs.formTarget) panel.refs.formTarget.setAttribute('points', series.targetPath);
    setText(panel.refs.formNote, series.text);
    setTitle(wrap, `Last ${series.rows} races: average ${series.avg} wpm, ${series.on} within 2 wpm of the target. The dashed line is each race target.`);
    chart.setAttribute('aria-label', `Last ${series.rows} races: average ${series.avg} wpm, ${series.on} on target. Bars show real WPM; the dashed line is the target of each race.`);
  }

  function paintHeroSummary() {
    if (!panel.refs || !panel.refs.heroLive) return;
    const live = panel.refs.live ? panel.refs.live.textContent : '—';
    // The first screen still needs a number when the site does not print a live
    // HUD, for example in a guest practice. Today's average is labelled as such;
    // it never claims to be the live site reading.
    const day = todayRead();
    const dayAvg = day.races > 0 ? Math.round(day.sumWpm / day.races) : null;
    const shownLive = live && live !== '—'
      ? live
      : (dayAvg !== null ? String(dayAvg) : '—');
    if (panel.refs.heroLiveLabel) {
      setText(panel.refs.heroLiveLabel, live && live !== '—'
        ? 'site wpm'
        : (dayAvg !== null ? 'today avg' : 'site wpm'));
    }
    // Accuracy falls back to the account figure before the first live sample:
    // the first screen shows a number, not a dash, once the account is read.
    const liveAcc = panel.refs.acc ? panel.refs.acc.textContent : '—';
    const acc = liveAcc && liveAcc !== '—'
      ? liveAcc
      : Number(accountStats && accountStats.accuracy) > 0
        ? `${accInt(accountStats.accuracy)}%`
        : calibratedAccuracy ? `${Math.round(calibratedAccuracy.center)}%` : '—';
    const avg = Number(accountStats && accountStats.wpm) || Number(accountPaceAverage) || 0;
    const target = Number(accountStats && accountStats.targetWpm)
      || Number(calibratedRange && calibratedRange.center) || 0;
    const band = calibratedRange
      ? (calibratedRange.min === calibratedRange.max
        ? String(calibratedRange.min)
        : `${calibratedRange.min}-${calibratedRange.max}`)
      : '—';
    setText(panel.refs.heroLive, shownLive);
    if (panel.refs.rampLine) {
      const rampRaces = Math.max(1, Math.round(Number(CONFIG.calibration.rampRaces) || 1));
      const rampTarget = sessionTargetWpm();
      const rampActive = rampTarget > 0 && rampRaces > 1 && session.races < rampRaces;
      setHidden(panel.refs.rampLine, !rampActive);
      if (rampActive) {
        const step = Math.min(session.races + 1, rampRaces);
        const nowWpm = sessionRampWpm(session.races);
        setText(panel.refs.rampStep, `${step}/${rampRaces} · ${nowWpm} → ${rampTarget} wpm`);
        setTitle(panel.refs.rampLine, `Warm-up ramp: race ${step} of ${rampRaces} aims at ${nowWpm} WPM and climbs to ${rampTarget} WPM.`);
      }
    }
    setText(panel.refs.heroAvg, avg > 0 ? String(Math.round(avg)) : '—');
    setText(panel.refs.heroTarget, target > 0 ? String(Math.round(target)) : '—');
    setText(panel.refs.heroBand, band);
    setText(panel.refs.heroAcc, acc);
    if (panel.refs.accRing) {
      const pct = Math.max(0, Math.min(100, parseFloat(acc) || 0));
      panel.refs.accRing.style.strokeDasharray = `${pct} 100`;
    }
    const daily = dailyRacesNow();
    setText(panel.refs.racesToday, String(daily.today));
    setText(panel.refs.racesWeek, String(daily.week));
    setText(panel.refs.racesStreak, String(daily.streak));
    // The change is shown only when the seven days before have counts: an
    // empty window would paint the first week as a jump that never happened.
    setText(panel.refs.racesWeekTrend, daily.previousWeek > 0
      ? ` (${daily.weekDelta >= 0 ? '+' : '-'}${Math.abs(daily.weekDelta)})`
      : '');
    setText(panel.refs.racesBest, String(daily.best));
    // The line has room for the number, not the date: the title names the day
    // so "best 23" also says when it happened.
    setTitle(panel.refs.racesBest, daily.best > 0 && daily.bestDay
      ? `Best saved day: ${daily.best} races on ${daily.bestDay}.`
      : 'Best saved day: none yet.');
    // Daily goal: one flat bar under the race counts. It uses the same saved
    // goal as the garage and the same measured races as the day summary, so a
    // disqualification never moves it. The 4 Hz paint only writes the scale
    // when the value changes.
    const goal = goalProgressFor({ races: daily.today }, goalValue());
    const strip = panel.refs.goalStrip;
    if (strip) {
      setHidden(strip, !goal.on);
      if (goal.on) {
        const cycleMs = session.cycleCount > 0 && session.sumCycleMs > 0
          ? session.sumCycleMs / session.cycleCount
          : (Number(CONFIG.eta && CONFIG.eta.fallbackCycleMs) || 0);
        setText(panel.refs.goalText, goal.text);
        setText(panel.refs.goalNote, goalForecastText(goal, cycleMs));
        setTitle(panel.refs.goalNote, session.cycleCount > 0
          ? `Time estimate from the measured average cycle of ${Math.max(1, Math.round(cycleMs / 1000))} s per race.`
          : 'Time estimate from the default race cycle until this session measures its own.');
        const scale = `scaleX(${goal.pct / 100})`;
        if (panel.refs.goalFill && panel.refs.goalFill.style.transform !== scale) {
          panel.refs.goalFill.style.transform = scale;
        }
        const done = goal.done ? '1' : '0';
        if (strip.dataset.done !== done) strip.dataset.done = done;
        const label = `Today goal: ${goal.text}. ${goal.done ? 'Reached.' : `${goal.left} races left.`}`;
        if (strip.getAttribute('aria-label') !== label) strip.setAttribute('aria-label', label);
      }
    }
    // Best race today: one flat line under the goal. The gap names the target
    // of that same race, so the number is never compared with a moving value.
    if (panel.refs.bestLine) {
      const best = bestToday(raceHistory);
      setHidden(panel.refs.bestLine, !best);
      if (best) {
        setText(panel.refs.bestWpm, String(best.wpm));
        const note = bestGapText(best);
        setText(panel.refs.bestNote, note);
        const label = `Best today: ${best.wpm} ${note}.`;
        if (panel.refs.bestLine.getAttribute('aria-label') !== label) {
          panel.refs.bestLine.setAttribute('aria-label', label);
        }
      }
    }
    // Target share for the last seven local days. The percentage is the big
    // number; the note names the raw count, so the reader can check the maths.
    if (panel.refs.targetLine) {
      const week = weekTargets(raceHistory);
      setHidden(panel.refs.targetLine, !week);
      if (week) {
        setText(panel.refs.targetPct, `${week.pct}%`);
        setText(panel.refs.targetNote, `${week.on} of ${week.races} races`);
        const label = `${week.pct}% of races on target in the last 7 days: ${week.on} of ${week.races}.`;
        if (panel.refs.targetLine.getAttribute('aria-label') !== label) {
          panel.refs.targetLine.setAttribute('aria-label', label);
        }
      }
    }
    // Run of races on target: the number is the run now, the note is the
    // longest run of the week. A miss breaks the run and stays visible as a
    // zero, so a good week is not painted as a current run. The line takes the
    // full row when the block has an odd number of visible lines.
    if (panel.refs.targetRunLine) {
      const run = targetRun(raceHistory);
      setHidden(panel.refs.targetRunLine, !run);
      if (run) {
        setText(panel.refs.targetRun, String(run.run));
        setText(panel.refs.targetRunNote, `in a row · best ${run.best}`);
        const shown = [panel.refs.bestLine, panel.refs.targetLine, panel.refs.targetRunLine]
          .filter((node) => node && !node.hidden).length;
        const span = shown % 2 === 1 ? '1' : '0';
        if (panel.refs.targetRunLine.dataset.span !== span) panel.refs.targetRunLine.dataset.span = span;
        const label = `Target run: ${run.run} race${run.run === 1 ? '' : 's'} in a row on target.`
          + ` Longest run in the last 7 days: ${run.best}.`;
        if (panel.refs.targetRunLine.getAttribute('aria-label') !== label) {
          panel.refs.targetRunLine.setAttribute('aria-label', label);
        }
        setTitle(panel.refs.targetRunLine, `${label} A race below its own target breaks the run;`
          + ' a race without a target is not counted.');
      }
    }
    paintRecap();
    paintDryRun();
  }

