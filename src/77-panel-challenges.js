  /* --------------------------------------------------------------------------
   * Daily Challenges: real progress
   * ------------------------------------------------------------------------ */
  let chCache = [];
  let chAllCache = [];
  let chReadAt = 0;
  let chResetAt = 0;
  let chKnown = new Set();
  let chDone = new Set();
  let chStamp = -1;

  // One notice per challenge, only once. The first reading of each definition
  // only seeds the state: opening the page with a challenge already done does
  // not generate warnings.
  function noteChallengeState(list) {
    const stamp = chResetAt || 0;
    if (stamp !== chStamp) {
      chStamp = stamp;
      chKnown = new Set();
      chDone = new Set();
    }
    let completed = false;
    for (const item of list) {
      const done = item.goal > 0 && item.progress >= item.goal;
      if (!chKnown.has(item.key)) {
        chKnown.add(item.key);
        if (done) chDone.add(item.key);
        continue;
      }
      if (done && !chDone.has(item.key)) {
        chDone.add(item.key);
        // Reading is forced to see what another window just wrote; the challenge key
        // prevents counting it twice in the same day.
        todayCache = null;
        const day = todayRead();
        if (!Array.isArray(day.chKeys) || !day.chKeys.includes(item.key)) {
          todayBump({ chKey: item.key, at: Date.now() });
        }
        log(`Daily Challenge complete: ${item.title} (${item.goal}/${item.goal}).`);
        if (typeof notifyUser === 'function') {
          try {
            notifyUser('Nitro Wraith: daily challenge complete', item.title, `challenge-${item.key}`);
          } catch { /* alerts are optional */ }
        }
        completed = true;
      }
    }
    return completed;
  }

  function challengeEntries(active, progress, types) {
    return active.map((challenge) => {
      const entry = progress.find((item) => item && item.challengeID === challenge.challengeID);
      let short = String(challenge.type || 'challenge');
      let title = `Challenge ${challenge.type}`;
      if (types && types[challenge.type]) {
        const [template, field] = types[challenge.type];
        if (typeof field === 'string' && field) short = field;
        if (typeof template === 'string') {
          title = template
            .replace(/\$\{goal\}/g, String(challenge.goal ?? '?'))
            .replace(/\$\{field\}/g, `${field}${Number(challenge.goal) === 1 ? '' : 's'}`);
        }
      }
      return {
        key: String(challenge.challengeID ?? `${challenge.type}:${challenge.goal}`),
        type: String(challenge.type || ''),
        short,
        title,
        progress: Number(entry && entry.progress) || 0,
        goal: Number(challenge.goal) || 0,
        reward: Math.max(0, Math.round(Number(challenge.reward) || 0)),
      };
    });
  }

  function readChallengeProgress() {
    if (Date.now() - chReadAt < 5000) return chCache;
    chReadAt = Date.now();

    let user = null;
    try {
      const raw = JSON.parse(persistRaw());
      if (raw && raw.user) user = JSON.parse(raw.user);
    } catch { user = null; }

    const progress = user && Array.isArray(user.challenges) ? user.challenges : [];
    // The garage paints the definitions on the parent window; the race is an
    // iframe and `window.NTGLOBALS` may be missing there. Both look at each other's
    // windows (same origin) before running out of titles or goals.
    const windows = [window];
    try {
      if (window.top && window.top !== window) windows.push(window.top);
    } catch { /* cross-origin */ }
    let defs = [];
    let types = null;
    for (const win of windows) {
      try {
        const globals = win.NTGLOBALS;
        if (!defs.length && globals && Array.isArray(globals.CHALLENGES) && globals.CHALLENGES.length) {
          defs = globals.CHALLENGES;
        }
        if (!types && globals && globals.CHALLENGE_TYPES) types = globals.CHALLENGE_TYPES;
      } catch { /* cross-origin */ }
    }
    const now = Math.floor(Date.now() / 1000);

    if (defs.length) {
      const active = dailyChallengeActive(defs, now);
      chResetAt = active.reduce((min, challenge) => {
        const at = Number(challenge.expiration) * 1000;
        return at > 0 && (!min || at < min) ? at : min;
      }, 0);
      chAllCache = challengeEntries(active, progress, types);
      chCache = chAllCache;
      if (noteChallengeState(chCache)) schedulePanelRefresh();
      return chCache;
    }

    chResetAt = 0;
    chAllCache = progress.slice(0, 3).map((item, index) => {
      const at = Number(item.expiration) * 1000;
      if (at > 0 && (!chResetAt || at < chResetAt)) chResetAt = at;
      return {
        key: String(item.challengeID ?? `c${index}`),
        type: String(item.type || ''),
        short: String(item.type || 'challenge'),
        title: `Challenge ${item.challengeID ?? '?'}`,
        progress: Number(item.progress) || 0,
        goal: Number(item.goal) || 0,
        reward: Math.max(0, Math.round(Number(item.reward) || 0)),
      };
    });
    chCache = chAllCache.slice(0, 3);
    if (noteChallengeState(chCache)) schedulePanelRefresh();
    return chCache;
  }

  function invalidateChallengeProgress() {
    chReadAt = 0;
    clearPersistRaw();
  }

  function challengeProgressAll() {
    readChallengeProgress();
    return chAllCache;
  }

  window.__ntaDebug = window.__ntaDebug || {};
  window.__ntaDebug.challengeProgress = () => readChallengeProgress();
  window.__ntaDebug.challengeProgressAll = () => challengeProgressAll();
  window.__ntaDebug.challengeReset = () => chResetAt;
  window.__ntaDebug.refreshChallenges = () => {
    invalidateChallengeProgress();
    return readChallengeProgress();
  };

  function paintChallengeList() {
    if (!panel.refs || !panel.refs.chList) return;

    const list = readChallengeProgress();
    const raceLimit = Number(session && session.raceLimit) || 0;
    const winBoost = list.length ? winChallengeBoost(list, CONFIG.challenges.winAssist !== false) : { boost: false, reason: '', kind: '' };
    const boostTarget = winBoost.boost && typeof winBoostTargetNow === 'function' ? winBoostTargetNow() : 0;
    const sessionFloor = list.length ? sessionChallengeFloor(list, CONFIG.challenges.sessionAssist !== false) : { floor: 0, reason: '' };
    const sessionLimit = sessionLimitWithFloor(raceLimit, sessionFloor.floor);
    // The boost target moves when the account read lands, so it is part of the
    // signature: without it the note kept the 0 WPM from the first paint.
    const sig = JSON.stringify([list, raceLimit, winBoost.boost, winBoost.kind, boostTarget, sessionLimit]);
    if (panel.chSig === sig) return;
    panel.chSig = sig;

    panel.refs.chList.textContent = '';
    const done = list.filter((item) => item.goal > 0 && item.progress >= item.goal).length;
    // Sticker boost left today: the count already includes the races it still
    // needs, so the header names them instead of leaving a stable number.
    const boostLeft = list.length ? stickerBoostRemaining() : 0;
    const nitroRest = list.length ? nitroChallengeRest(list, CONFIG.challenges.nitroRest !== false) : { rest: false, reason: '' };
    const accFloor = list.length ? accuracyChallengeFloor(list, CONFIG.challenges.accuracyAssist !== false) : { floor: 0, reason: '' };
    const sessionRaised = sessionFloor.floor > 0 && sessionLimit > raceLimit;
    const sessionGap = list.length ? sessionChallengeGap(list, raceLimit) : { needed: 0, limit: 0, reason: '' };
    const rewardLeft = list.length ? challengeRewardLeft(list) : 0;
    const boostLabel = winBoost.kind === 'top3' ? 'Top 3' : 'Win';
    setText(panel.refs.chCount, list.length
      ? challengeHeaderText(done, list.length, boostLeft, nitroRest.rest, accFloor.floor, winBoost.boost ? winBoost.kind : '')
      : 'no data');
    if (panel.refs.chCount) {
      const resetMin = chResetAt > Date.now() ? Math.ceil((chResetAt - Date.now()) / 60000) : 0;
      const resetLeft = resetMin >= 60 ? `${Math.round(resetMin / 60)} h` : (resetMin > 0 ? `${resetMin} min` : '');
      const boostText = boostLeft
        ? ` ${boostLeft} boosted sticker send${boostLeft === 1 ? '' : 's'} left.`
        : '';
      const restText = nitroRest.rest
        ? ` Auto nitro rests until "${nitroRest.reason}" completes.`
        : '';
      const accText = accFloor.floor
        ? ` Accuracy assist: races aim at ${accFloor.floor}%+ until "${accFloor.reason}" completes.`
        : '';
      const winText = winBoost.boost
        ? ` ${boostLabel} assist: races aim at ${boostTarget} WPM until "${winBoost.reason}" completes.`
        : '';
      const sessionText = sessionRaised
        ? ` Session assist: the session limit is raised from ${raceLimit} to ${sessionLimit} until "${sessionFloor.reason}" completes.`
        : (sessionGap.needed
          ? ` Session challenge needs ${sessionGap.needed} races in one session; the session limit is ${sessionGap.limit}.`
          : '');
      const rewardText = rewardLeft
        ? ` ${rewardLeft.toLocaleString('en-US')} XP still available from pending challenges.`
        : '';
      setTitle(panel.refs.chCount, list.length
        ? `${done} of ${list.length} Daily Challenges complete.${boostText}${restText}${accText}${winText}${sessionText}${rewardText}${resetLeft ? ` Resets in ${resetLeft} (00:00 ET).` : ''}`
        : '');
    }
    if (panel.refs.chNote) {
      const notes = [];
      if (accFloor.floor) notes.push(`acc ${accFloor.floor}%+ until "${accFloor.reason}" completes`);
      if (winBoost.boost) notes.push(`${winBoost.kind === 'top3' ? 'top 3' : 'win'} boost to ${boostTarget} WPM until "${winBoost.reason}" completes`);
      if (sessionRaised) notes.push(`session limit raised to ${sessionLimit} for "${sessionFloor.reason}"`);
      else if (sessionGap.needed) notes.push(`session challenge needs ${sessionGap.needed} races; limit is ${sessionGap.limit}`);
      const noteText = notes.length ? `assist · ${notes.join(' · ')}` : '';
      panel.refs.chNote.hidden = !noteText;
      setText(panel.refs.chNote, noteText);
      setDisplay(panel.refs.chNote, Boolean(noteText));
    }

    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'log-empty';
      empty.textContent = 'no challenge data yet';
      panel.refs.chList.appendChild(empty);
      filterLog();
      return;
    }

    for (const item of list) {
      const row = document.createElement('div');
      row.className = 'log-item ch-item';
      const label = document.createElement('span');
      label.textContent = item.title;
      const value = document.createElement('b');
      const reward = item.reward ? ` · ${item.reward.toLocaleString('en-US')} XP` : '';
      value.textContent = item.goal
        ? `${Math.min(item.progress, item.goal)}/${item.goal}${reward}`
        : `${item.progress}${reward}`;
      row.append(label, value);
      panel.refs.chList.appendChild(row);
    }
    filterLog();
  }

  // Achievements rewards card (round 76): reads the state the queue worker
  // leaves in localStorage, the same way the Mystery Box card reads its own.
  // Until the first look the card says it is waiting instead of printing zeros.
  function paintAchievementsLog() {
    if (!panel.refs || !panel.refs.achCount) return;
    let view = null;
    try {
      const raw = localStorage.getItem('ntQueue:achState');
      view = raw ? JSON.parse(raw) : null;
    } catch { view = null; }
    const on = CONFIG.achievements && CONFIG.achievements.enabled !== false;
    let auto = null;
    try {
      const rawAuto = localStorage.getItem('ntQueue:achAuto');
      auto = rawAuto ? JSON.parse(rawAuto) : null;
    } catch { auto = null; }
    const autoOn = CONFIG.achievements && CONFIG.achievements.autoVisit !== false;
    const autoText = !autoOn ? 'off' : (auto && auto.line ? String(auto.line) : 'waiting');
    const sig = JSON.stringify([on, autoText, view && view.state, view && view.claimed, view && view.left,
      view && view.locked, view && view.lastAt, view && view.line, view && view.retryAt,
      view && view.todayKey, view && view.todayCount, view && view.rewardLine]);
    if (panel.achSig === sig) return;
    panel.achSig = sig;
    const state = view && typeof view === 'object' ? { ...view, enabled: on } : { enabled: on, state: 'waiting' };
    const status = !on ? 'off' : (view ? achievementsStatusText(state) : 'no look yet');
    setText(panel.refs.achCount, status);
    if (panel.refs.achLeft) {
      setText(panel.refs.achLeft, view && view.total ? `${view.left}` : '—');
    }
    if (panel.refs.achClaimed) {
      setText(panel.refs.achClaimed, view ? `${view.claimed || 0}` : '—');
    }
    if (panel.refs.achToday) {
      setText(panel.refs.achToday, view ? String(achievementsToday(view, todayKey())) : '—');
    }
    if (panel.refs.achAuto) {
      setText(panel.refs.achAuto, autoText);
      panel.refs.achAuto.dataset.state = autoOn ? ((auto && auto.state) || 'idle') : 'off';
    }
    if (panel.refs.achReward) {
      setText(panel.refs.achReward, view && view.rewardLine ? view.rewardLine : '—');
    }
    if (panel.refs.achLast) {
      const last = view && view.lastAt
        ? `${clockText(view.lastAt)}${view.lastId ? ` · #${view.lastId}` : ''}`
        : '—';
      setText(panel.refs.achLast, last);
    }
    if (panel.refs.achCount) {
      setTitle(panel.refs.achCount, view
        ? achievementsLine({ claimed: view.claimed || 0, left: view.left || 0, locked: view.locked || 0 }, status)
        : 'Achievements rewards: waiting for the first look at /achievements.');
      panel.refs.achCount.dataset.state = !on ? 'off' : (view && view.state) || 'waiting';
    }
  }

  function paintLogLists() {
    paintAchievementsLog();
    const prevSig = `${tandaLog.length}:${tandaLog.length ? tandaLog[tandaLog.length - 1].at : 0}`;
    if (panel.refs.closedList && panel.logSig !== prevSig) {
      panel.logSig = prevSig;
      const recent = tandaLog.slice(-4).reverse();
      panel.refs.closedList.textContent = '';

      if (!recent.length) {
        const empty = document.createElement('div');
        empty.className = 'log-empty';
        empty.textContent = 'no closed sessions yet';
        panel.refs.closedList.appendChild(empty);
      } else {
        for (const item of recent) {
          const row = document.createElement('div');
          row.className = 'log-item';

          const at = document.createElement('i');
          at.textContent = clockText(item.at) || '—';

          const mid = document.createElement('span');
          const bits = [`${item.races} race${item.races === 1 ? '' : 's'}`];
          if (item.dq) bits.push(`${item.dq} DQ`);
          bits.push(item.reason === 'manual stop' ? 'manual' : (item.reason || 'closed'));
          mid.textContent = bits.join(' · ');
          mid.title = `${item.races} races closed · by ${item.reason || 'hand'}${item.dq ? ` · ${item.dq} DQ` : ''}`;

          const dev = Number.isFinite(item.wpm) && item.target > 0
            ? ((item.wpm - item.target) / item.target) * 100
            : null;
          const val = document.createElement('b');
          val.textContent = Number.isFinite(item.wpm)
            ? `${wpmInt(item.wpm)}${dev === null ? '' : ` ${dev >= 0 ? '+' : ''}${Math.round(dev)}%`}`
            : '—';
          if (dev !== null) val.dataset.good = Math.abs(dev) <= 2 ? '1' : '0';

          row.append(at, mid, val);
          panel.refs.closedList.appendChild(row);
        }
      }

      setText(panel.refs.logCount, tandaLog.length ? `${tandaLog.length} in the log` : 'empty');
    }

    // History of the week: one row per day, newest to oldest. The signature
    // includes everything in the row: if completed challenges change without the
    // races changing, the card still has to be repainted.
    const week = dayHistoryRead();
    const weekSig = week.map((day) => `${day.date}:${day.races}:${day.dq}:${day.boxes}`
      + `:${day.chKeys ? day.chKeys.length : 0}:${day.xp}:${Math.round(day.sumWpm)}`).join('|');
    if (panel.refs.weekList && panel.weekSig !== weekSig) {
      panel.weekSig = weekSig;
      panel.refs.weekList.textContent = '';

      if (!week.length) {
        const empty = document.createElement('div');
        empty.className = 'log-empty';
        empty.textContent = 'no days recorded yet';
        panel.refs.weekList.appendChild(empty);
      } else {
        for (const day of [...week].reverse()) {
          const row = document.createElement('div');
          row.className = 'log-item';

          const at = document.createElement('i');
          at.textContent = day.date.slice(5);

          const bits = [`${day.races} race${day.races === 1 ? '' : 's'}`];
          if (day.xp) bits.push(`${Number(day.xp).toLocaleString()} XP`);
          if (day.dq) bits.push(`${day.dq} DQ`);
          if (day.boxes) bits.push(`${day.boxes} box${day.boxes === 1 ? '' : 'es'}`);
          if (day.chKeys && day.chKeys.length) {
            bits.push(`${day.chKeys.length} challenge${day.chKeys.length === 1 ? '' : 's'}`);
          }

          const mid = document.createElement('span');
          mid.textContent = bits.join(' · ');

          const avg = day.races > 0 ? day.sumWpm / day.races : null;
          const target = day.races > 0 ? day.sumTarget / day.races : 0;
          mid.title = avg === null
            ? `${day.date}: no measured races`
            : `${day.date}: ${bits.join(', ')} · ${wpmInt(avg)} WPM against ${wpmInt(target)}`;

          const val = document.createElement('b');
          val.textContent = avg === null ? '—' : String(wpmInt(avg));
          if (avg !== null && target > 0) {
            val.dataset.good = Math.abs((avg - target) / target) <= 0.02 ? '1' : '0';
          }

          row.append(at, mid, val);
          panel.refs.weekList.appendChild(row);
        }
      }

      const total = week.reduce((sum, day) => sum + day.races, 0);
      const xpTotal = week.reduce((sum, day) => sum + (day.xp || 0), 0);
      setText(panel.refs.weekTotal, total
        ? `${total} races${xpTotal ? ` · ${xpTotal.toLocaleString()} XP` : ''}`
        : 'empty');
    }

    // The 7-day recap line and its copy button. It is painted on every log
    // pass (not inside the week signature) because a new race changes the race
    // rows before the day summary changes.
    if (panel.refs.weekRecap) {
      const recap = weekRecap(week, raceHistory);
      setText(panel.refs.weekRecap, recap.text);
      setDisplay(panel.refs.weekRecap, Boolean(recap.text));
      setTitle(panel.refs.weekRecap, recap.text
        ? `Last seven local days: ${recap.text.replace(/^week · /, '')}.`
        : 'No races in the last seven days.');
      if (panel.refs.weekCopy) {
        const copyDisabled = !recap.text;
        if (panel.refs.weekCopy.disabled !== copyDisabled) panel.refs.weekCopy.disabled = copyDisabled;
      }
    }
    if (panel.refs.recordsLine) {
      const records = personalRecords(raceHistory, week);
      setText(panel.refs.recordsLine, records.text);
      setDisplay(panel.refs.recordsLine, Boolean(records.text));
      setData(panel.refs.recordsLine, 'streak', String(records.streak));
      setData(panel.refs.recordsLine, 'bestWpm', records.bestWpm === null ? '' : String(records.bestWpm));
      setData(panel.refs.recordsLine, 'bestAcc', records.bestAcc === null ? '' : String(records.bestAcc));
      setTitle(panel.refs.recordsLine, records.text
        ? `Saved history records: fastest WPM, cleanest accuracy, shortest raced time and the current day streak.`
        : 'No saved race yet.');
    }
    if (panel.refs.clockLine) {
      const clock = historyClock(raceHistory);
      setText(panel.refs.clockLine, clock.text);
      setDisplay(panel.refs.clockLine, Boolean(clock.text));
      setData(panel.refs.clockLine, 'peakHour', clock.peakHourCount >= 2 ? String(clock.peakHour) : '');
      setData(panel.refs.clockLine, 'peakHourCount', String(clock.peakHourCount));
      setData(panel.refs.clockLine, 'bestWeekday', clock.bestWeekday);
      setData(panel.refs.clockLine, 'fastestWeekday', clock.fastestWeekday);
      setTitle(panel.refs.clockLine, clock.text
        ? 'Saved races by local clock: the busiest hour, the weekday with the most races and the weekday with the highest average WPM.'
        : 'No dated race yet.');
    }
    if (panel.refs.daysLine) {
      const daysInfo = historyDays(raceHistory);
      setText(panel.refs.daysLine, daysInfo.text);
      setDisplay(panel.refs.daysLine, Boolean(daysInfo.text));
      setData(panel.refs.daysLine, 'days', String(daysInfo.days));
      setData(panel.refs.daysLine, 'streak', String(daysInfo.streak));
      setData(panel.refs.daysLine, 'lastDay', daysInfo.lastDay);
      setTitle(panel.refs.daysLine, daysInfo.text
        ? 'Saved races in the last seven local days: days with a race, the longest run of days in a row and the most recent day.'
        : 'No dated race in the last seven days.');
    }
    if (panel.refs.milestoneLine) {
      const step = historyMilestone(raceHistory);
      setText(panel.refs.milestoneLine, step.text);
      setDisplay(panel.refs.milestoneLine, Boolean(step.text));
      setData(panel.refs.milestoneLine, 'races', String(step.races));
      setData(panel.refs.milestoneLine, 'racesLeft', step.racesLeft === null ? '' : String(step.racesLeft));
      setData(panel.refs.milestoneLine, 'nextRaces', step.nextRaces === null ? '' : String(step.nextRaces));
      setData(panel.refs.milestoneLine, 'nextWpm', String(step.nextWpm));
      setTitle(panel.refs.milestoneLine, step.text
        ? 'Saved races to the next round race count and the next ten-WPM band of the all-time average.'
        : 'No saved race yet.');
    }
    if (panel.refs.errorLine) {
      const err = historyErrorLine(raceHistory);
      setText(panel.refs.errorLine, err.text);
      setDisplay(panel.refs.errorLine, Boolean(err.text));
      setData(panel.refs.errorLine, 'races', String(err.races));
      setData(panel.refs.errorLine, 'avg', String(err.avg));
      setData(panel.refs.errorLine, 'clean', String(err.cleanPct));
      setData(panel.refs.errorLine, 'worst', String(err.worst));
      setTitle(panel.refs.errorLine, err.text
        ? 'Errors in the last saved races: average errors per race, the share of races with zero errors and the worst race.'
        : 'No saved race has an error count yet.');
    }
    if (panel.refs.paceLine) {
      const pace = historyPaceLine(raceHistory);
      setText(panel.refs.paceLine, pace.text);
      setDisplay(panel.refs.paceLine, Boolean(pace.text));
      setData(panel.refs.paceLine, 'races', String(pace.races));
      setData(panel.refs.paceLine, 'avgWpm', String(pace.avgWpm));
      setData(panel.refs.paceLine, 'avgAcc', pace.avgAcc === null ? '' : String(pace.avgAcc));
      setData(panel.refs.paceLine, 'best', String(pace.best));
      setTitle(panel.refs.paceLine, pace.text
        ? 'Pace in the last saved races: mean WPM, mean accuracy and the best WPM of the window.'
        : 'No saved race has a WPM value yet.');
    }
    if (panel.refs.dailyGoal) {
      const day = historyDailyProgress(raceHistory, null, CONFIG.historyDayGoal);
      setText(panel.refs.dailyGoal, day.text);
      setDisplay(panel.refs.dailyGoal, Boolean(day.text));
      setDisplay(panel.refs.dailyGoalBar, Boolean(day.text));
      setData(panel.refs.dailyGoal, 'races', String(day.races));
      setData(panel.refs.dailyGoal, 'goal', String(day.goal));
      setData(panel.refs.dailyGoal, 'pct', String(day.pct));
      setData(panel.refs.dailyGoal, 'met', day.met ? '1' : '0');
      if (panel.refs.dailyGoalFill) {
        panel.refs.dailyGoalFill.style.transform = `scaleX(${day.pct / 100})`;
      }
      setTitle(panel.refs.dailyGoal, day.text
        ? 'Today\u2019s measured races against the daily goal: the goal is CONFIG.historyDayGoal.'
        : 'No saved race has a WPM value yet.');
    }
    if (panel.refs.dailyChart) {
      const chart = dailyWpmSeries(raceHistory);
      const chartSig = chart.polyline + '|' + chart.text;
      if (panel.dayChartSig !== chartSig) {
        panel.dayChartSig = chartSig;
        setDisplay(panel.refs.dailyChart, Boolean(chart.text));
        if (chart.text) {
          panel.refs.dailyChart.innerHTML = '<svg viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true">'
            + '<polyline points="' + chart.polyline + '"></polyline></svg>'
            + '<span>' + chart.text + '</span>';
        } else {
          panel.refs.dailyChart.textContent = '';
        }
        setData(panel.refs.dailyChart, 'measured', String(chart.measured));
        setData(panel.refs.dailyChart, 'min', String(chart.min));
        setData(panel.refs.dailyChart, 'max', String(chart.max));
        setTitle(panel.refs.dailyChart, chart.text
          ? 'Mean WPM of each local day over the last seven days; days without a measured race stay empty.'
          : 'No measured race in the last seven days.');
      }
    }
    if (panel.refs.dailySummary) {
      const sum = dailyWpmSummary(raceHistory);
      setText(panel.refs.dailySummary, sum.text);
      setDisplay(panel.refs.dailySummary, Boolean(sum.text));
      setData(panel.refs.dailySummary, 'races', String(sum.races));
      setData(panel.refs.dailySummary, 'avg', String(sum.avg));
      setData(panel.refs.dailySummary, 'bestDay', sum.bestDay);
      setData(panel.refs.dailySummary, 'delta', sum.delta === null ? '' : String(sum.delta));
      setTitle(panel.refs.dailySummary, sum.text
        ? 'Last seven days of measured races: total, mean WPM, best day and change against the previous seven days.'
        : 'No measured race in the last seven days.');
    }
    if (panel.refs.consistency) {
      const steady = wpmConsistency(raceHistory);
      setText(panel.refs.consistency, steady.text);
      setDisplay(panel.refs.consistency, Boolean(steady.text));
      setData(panel.refs.consistency, 'spread', steady.text ? String(steady.spread) : '');
      setData(panel.refs.consistency, 'label', steady.label);
      setTitle(panel.refs.consistency, steady.text
        ? `Standard deviation of your last ${steady.races} measured races (mean ${steady.mean} WPM): under 3 is steady, under 7 uneven, above that erratic.`
        : 'Needs at least three measured races to show consistency.');
    }
    if (panel.refs.troubleLine) {
      const trouble = troubleKeys(raceHistory);
      setText(panel.refs.troubleLine, trouble.text);
      setDisplay(panel.refs.troubleLine, Boolean(trouble.text));
      setData(panel.refs.troubleLine, 'keys', trouble.keys.map((item) => item.key).join(' '));
      setData(panel.refs.troubleLine, 'misses', String(trouble.totalMisses));
      setTitle(panel.refs.troubleLine, trouble.text
        ? `Expected keys missed over the last ${trouble.races} race${trouble.races === 1 ? '' : 's'} with key data: misses and accuracy per key (misses ÷ presses).`
        : 'No missed-key data yet: the next races record which expected keys are missed.');
    }
    if (panel.refs.rewardLog) {
      const rewards = rewardsLogLine(achievementsLogRead());
      setText(panel.refs.rewardLog, rewards.text);
      setDisplay(panel.refs.rewardLog, Boolean(rewards.text));
      setData(panel.refs.rewardLog, 'today', String(rewards.today));
      setData(panel.refs.rewardLog, 'week', String(rewards.week));
      setData(panel.refs.rewardLog, 'total', String(rewards.total));
      setTitle(panel.refs.rewardLog, rewards.text
        ? 'Achievement rewards claimed by the script: today, this week and the last claim time.'
        : 'No achievement reward claimed on this browser yet.');
    }

    const noticeSig = `${noticeRing.length}:${noticeRing.length ? noticeRing[noticeRing.length - 1].at : 0}`;
    if (panel.refs.noticeList && panel.noticeSig !== noticeSig) {
      panel.noticeSig = noticeSig;
      const recent = noticeRing.slice(-5).reverse();
      panel.refs.noticeList.textContent = '';

      if (!recent.length) {
        const empty = document.createElement('div');
        empty.className = 'log-empty';
        empty.textContent = 'nothing to report yet';
        panel.refs.noticeList.appendChild(empty);
      } else {
        for (const item of recent) {
          const row = document.createElement('div');
          row.className = 'notice-item';

          const at = document.createElement('i');
          at.textContent = clockText(item.at) || '—';
          const text = document.createElement('span');
          text.textContent = item.text;
          text.title = item.text;

          row.append(at, text);
          panel.refs.noticeList.appendChild(row);
        }
      }
    }
    filterLog();
  }

  // A changing number gets a short scale pulse, and only when the integer part
  // changes: otherwise the live WPM would flash on every tick.
  function flashValue(el, text) {
    if (!el) return;

    const bucket = String(Math.round(parseFloat(text)));
    if (el.dataset.bucket === bucket) {
      setText(el, text);
      return;
    }

    const had = el.dataset.bucket !== undefined && el.textContent !== '—';
    el.dataset.bucket = bucket;
    setText(el, text);
    if (!had) return;

    // Restarting the animation by reading offsetWidth forces a synchronous layout
    // during the race. The bump can start on the next frame: it looks the same and
    // does not block the thread sending keys.
    el.classList.remove('bump');
    if (typeof requestAnimationFrame === 'function') {
      if (el.__ntaBumpFrame) cancelAnimationFrame(el.__ntaBumpFrame);
      el.__ntaBumpFrame = requestAnimationFrame(() => {
        el.__ntaBumpFrame = 0;
        if (el.isConnected) el.classList.add('bump');
      });
    } else {
      el.classList.add('bump');
    }
  }

  // One-time pulse: removes the class and puts it back on the next frame so the
  // animation restarts without forcing a synchronous layout during the race. CSS
  // decides whether the motion level lets it run; the class only marks the fact.
  function pulseOnce(el, className) {
    if (!el) return;
    if (!el.__ntaPulseCleanup) {
      el.__ntaPulseCleanup = true;
      el.addEventListener('animationend', (event) => {
        if (event.target !== el) return;
        el.classList.remove('nt-pulse', 'nt-flash');
      });
    }
    el.classList.remove(className);
    if (typeof requestAnimationFrame === 'function') {
      if (el.__ntaPulseFrame) cancelAnimationFrame(el.__ntaPulseFrame);
      el.__ntaPulseFrame = requestAnimationFrame(() => {
        el.__ntaPulseFrame = 0;
        if (el.isConnected) el.classList.add(className);
      });
    } else {
      el.classList.add(className);
    }
  }

  // Export: to the clipboard and the text box at the same time. If the clipboard
  // is blocked (permission, unfocused document), the text stays selected so you
  // can copy it by hand.
  function exportConfig(button) {
    const text = JSON.stringify(configSnapshot(), null, 1);
    const box = panel.refs && panel.refs.cfgText;

    if (box) {
      box.value = text;
      try {
        box.select();
      } catch { /* selection unavailable */ }
    }

    const manual = () => {
      setConfigNote('Clipboard blocked: the config is in the box, copy it by hand.');
      flashCopied(button, false);
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text)
          .then(() => {
            setConfigNote('Config copied to the clipboard.');
            flashCopied(button);
          })
          .catch(manual);
      } else {
        manual();
      }
    } catch {
      manual();
    }
    log('Config exported: pace, limit, sound and the switches.');
  }

  function importConfig() {
    const box = panel.refs && panel.refs.cfgText;
    const raw = box ? box.value.trim() : '';
    if (!raw) return setConfigNote('Paste a config in the box first.');

    let data = null;
    try {
      data = JSON.parse(raw);
    } catch {
      return setConfigNote('That is not valid JSON.');
    }
    if (!data || typeof data !== 'object') return setConfigNote('That is not a config object.');

    const done = [];

    // A config exported before 7.13.0 brings paceProfile: "normal"; it is read
    // as balanced instead of rejecting the entire import.
    const importedPace = data.paceProfile === 'normal' ? 'balanced' : data.paceProfile;
    if (typeof importedPace === 'string' && PACE_PROFILES[importedPace]) {
      setPaceProfile(importedPace);
      done.push(`pace ${importedPace}`);
    }

    if (data.visuals && typeof data.visuals === 'object') {
      visualPrefs = normalizeVisualPrefs(data.visuals);
      saveVisualPrefs();
      done.push('visuals applied');
    }

    if (data.customWpm !== undefined) {
      setCustomWpm(data.customWpm, { persist: false });
      done.push(customWpm() ? `custom wpm ${customWpm()}` : 'custom wpm auto');
    }
    if (data.customAccuracy !== undefined) {
      setCustomAccuracy(data.customAccuracy, { persist: false });
      done.push(customAccuracy() ? `custom acc ${customAccuracy()}%` : 'custom acc auto');
    }

    // A numeric field is read with configInt: null, blank, booleans and junk
    // leave the current value alone instead of silently resetting a cap to 0.
    const raceLimit = configInt(data.raceLimit, 0, 500);
    if (raceLimit !== null) {
      setRaceLimit(raceLimit);
      done.push(session.raceLimit ? `limit ${session.raceLimit}` : 'limit free');
    }

    const timeLimit = configInt(data.timeLimit, 0, 1440);
    if (timeLimit !== null) {
      setTimeLimit(timeLimit);
      done.push(session.timeLimit ? `time limit ${limitMinutesText(session.timeLimit)}` : 'time limit free');
    }

    const xpLimit = configInt(data.xpLimit, 0, 1000000);
    if (xpLimit !== null) {
      setXpLimit(xpLimit);
      done.push(session.xpLimit ? `xp limit ${limitXpText(session.xpLimit)}` : 'xp limit free');
    }

    const dailyRaceLimit = configInt(data.dailyRaceLimit, 0, 2000);
    if (dailyRaceLimit !== null) {
      setDailyRaceLimit(dailyRaceLimit);
      done.push(session.dailyRaceLimit ? `daily races ${session.dailyRaceLimit}` : 'daily races free');
    }
    const dailyXpLimit = configInt(data.dailyXpLimit, 0, 10000000);
    if (dailyXpLimit !== null) {
      setDailyXpLimit(dailyXpLimit);
      done.push(session.dailyXpLimit ? `daily xp ${limitXpText(session.dailyXpLimit)}` : 'daily xp free');
    }
    const dailyMinuteLimit = configInt(data.dailyMinuteLimit, 0, 1440);
    if (dailyMinuteLimit !== null) {
      setDailyTimeLimit(dailyMinuteLimit);
      done.push(session.dailyMinuteLimit ? `daily time ${limitMinutesText(session.dailyMinuteLimit)}` : 'daily time free');
    }
    const dailyGoal = configInt(data.dailyGoal, 0, 100000);
    if (dailyGoal !== null) {
      goalWrite(dailyGoal);
      done.push(dailyGoal ? `daily goal ${dailyGoal}` : 'daily goal off');
    }
    if (typeof data.goalStop === 'boolean') {
      goalStopWrite(data.goalStop);
      done.push(`stop at goal ${data.goalStop ? 'on' : 'off'}`);
    }
    if (typeof data.preset === 'string' && PRESETS[data.preset] && data.preset === presetCurrentId()) {
      disk.set(KEYS.preset, data.preset);
      done.push(`preset ${PRESETS[data.preset].name}`);
    }

    if (data.activeHours && typeof data.activeHours === 'object') {
      const hours = data.activeHours;
      if (Number.isFinite(Number(hours.start))) {
        setActiveHour('start', clamp(Math.round(Number(hours.start)), 0, 23), true);
      }
      if (Number.isFinite(Number(hours.end))) {
        setActiveHour('end', clamp(Math.round(Number(hours.end)), 0, 23), true);
      }
      if (typeof hours.on === 'boolean') setActiveOn(hours.on, true);
      if (hours.days !== undefined) setActiveDays(hours.days, true);
      if (hours.off !== undefined) setDayOff(hours.off, true);
      done.push(session.activeOn
        ? `hours ${padHour(session.activeStart)}–${padHour(session.activeEnd)} · ${activeDaysText(session.activeDays)}${dayOffKey(session.dayOff) ? ` · day off ${dayOffKey(session.dayOff)}` : ''}`
        : 'hours off');
    }

    if (typeof data.humanPauses === 'boolean') {
      setHumanPauses(data.humanPauses);
      done.push(`natural pauses ${data.humanPauses ? 'on' : 'off'}`);
    }

    for (const key of ['breaks', 'mysteryBox', 'achievements', 'stickers', 'guard']) {
      if (typeof data[key] === 'boolean' && CONFIG[key]) {
        CONFIG[key].enabled = data[key];
        done.push(`${key} ${data[key] ? 'on' : 'off'}`);
      }
    }

    if (typeof data.backgroundFarm === 'boolean') {
      setBackgroundFarm(data.backgroundFarm, { persist: false });
      done.push(`AFK farming ${data.backgroundFarm ? 'on' : 'off'}`);
    }

    if (typeof data.keepAlive === 'boolean') {
      setKeepAlive(data.keepAlive, { persist: false });
      done.push(`AFK keep-alive ${data.keepAlive ? 'on' : 'off'}`);
    }

    if (typeof data.afkRequireKeepAlive === 'boolean') {
      setAfkRequireKeepAlive(data.afkRequireKeepAlive, { persist: false });
      done.push(`AFK interlock ${data.afkRequireKeepAlive ? 'on' : 'off'}`);
    }

    if (typeof data.afkFreezeGuard === 'boolean') {
      setAfkFreezeGuard(data.afkFreezeGuard, { persist: false });
      done.push(`AFK guard ${data.afkFreezeGuard ? 'on' : 'off'}`);
    }

    if (typeof data.notifications === 'boolean') {
      // An import should not trigger a permission prompt: it is applied only if the
      // browser already granted it; otherwise it stays off.
      if (data.notifications === false) {
        if (CONFIG.notifications.enabled) setNotifications(false);
        done.push('notifications off');
      } else if (notificationSupported() && Notification.permission === 'granted') {
        setNotifications(true);
        done.push('notifications on');
      } else {
        done.push('notifications need permission');
      }
    }

    if (typeof data.useNitro === 'boolean') {
      setUseNitro(data.useNitro, { persist: false });
      done.push(`auto nitro ${data.useNitro ? 'on' : 'off'}`);
    }

    if (typeof data.nitroStrategy === 'string'
      && setNitroStrategy(data.nitroStrategy, { persist: false })) {
      done.push(`nitro strategy ${CONFIG.nitroStrategy}`);
    }

    if (typeof data.sound === 'boolean') {
      setSfx(data.sound, true);
      done.push(`sound ${data.sound ? 'on' : 'off'}`);
    }

    savePrefs();
    paintConfig();

    if (!done.length) return setConfigNote('Nothing in there this script understands.');
    setConfigNote(`Applied: ${done.join(' · ')}.`);
    log(`Config imported: ${done.join(', ')}.`);
  }

  // Diagnostic report: everything needed to understand what is happening
  // without opening the console or reconstructing it from memory. It includes
  // the latest notices and their times, which are lost when the panel only paints
  // the last one.
  function siteAcceptanceSnapshot() {
    const row = raceHistory[raceHistory.length - 1] || null;
    const progress = session.lastProgress || {};
    const typed = Number(progress.typed);
    const skipped = Number(progress.skipped) || 0;
    const siteTyped = Number.isFinite(typed) ? Math.max(0, typed - skipped) : null;
    const sent = Number(row && row.sentKeys);
    return {
      race: row ? row.raceNumber : null,
      target: row ? Number(row.plannedTarget ?? row.target) : Number(raceWpm()),
      engineWpm: row ? Number(row.engineWpm ?? row.modelWpm) : Math.round(wpmNow() * 10) / 10,
      siteWpm: row ? Number(row.siteWpm) : Number(session.lastHudWpm) || null,
      siteAccuracy: row ? Number(row.siteAccuracy) : Number(session.lastHudAccuracy) || null,
      siteSource: row ? row.siteSource : 'live',
      sentKeys: Number.isFinite(sent) ? sent : Number(session.sentKeys) || null,
      siteTyped,
      droppedKeys: Number.isFinite(sent) && siteTyped !== null ? Math.max(0, sent - siteTyped) : null,
      allAccepted: Number.isFinite(sent) && siteTyped !== null ? siteTyped >= sent : null,
      peakSiteWpm: Number(session.peakSiteWpm) || null,
      siteClockOffsetMs: Number(session.siteClockOffsetMs) || 0,
    };
  }

  function diagnosticReport() {
    const tier = paceRange();
    const day = todayRead();
    const readJson = (key) => {
      try {
        return JSON.parse(disk.get(key, 'null'));
      } catch {
        return null;
      }
    };

    const queueNotice = readJson('ntQueue:notice');
    const stuck = readJson(STUCK_STATE);
    const boxNext = Number(disk.get(BOX_STATE_NEXT, '0')) || 0;
    const boxLast = Number(disk.get(BOX_STATE_LAST, '0')) || 0;
    const averages = tandaAverages();
    const closed = readJson(KEYS.tandaLog);
    const eta = etaRemaining();
    const previous = Array.isArray(closed) && closed.length ? closed[closed.length - 1] : null;
    const update = updateState();

    return {
      app: 'nitro-wraith',
      version: VERSION,
      channel: CHANNEL,
      at: new Date().toISOString(),
      page: location.pathname,
      mode: MODE,
      storage: storageReport(),
      profile: { name: paceProfile, min: tier.min, max: tier.max, hardCap: CONFIG.wpm.hardCap },
      calibration: {
        target: calibratedRange ? `${calibratedRange.min}-${calibratedRange.max} WPM` : null,
        accuracy: calibratedAccuracy ? `${calibratedAccuracy.min}-${calibratedAccuracy.max}%` : null,
        at: calibrationStamp() ? new Date(calibrationStamp()).toISOString() : null,
        manual: { wpm: customWpm() || null, accuracy: customAccuracy() || null },
        account: accountStats
          ? {
            wpm: accountStats.wpm || null,
            target: accountStats.targetWpm || null,
            recent: accountStats.currentWpm || null,
            lifetime: accountStats.lifetimeWpm || null,
            accuracy: accountStats.accuracy || null,
            races: accountStats.races || null,
            source: accountStats.source || null,
            recovery: accountStats.recovery || null,
          }
          : null,
        lifetime: accountStats && accountStats.lifetime
          ? {
            wpm: accountStats.lifetime.wpm,
            months: accountStats.lifetime.rows,
            pages: accountStats.lifetime.pages,
            cached: accountStats.lifetime.cached === true,
            stale: accountStats.lifetime.stale === true,
            at: accountStats.lifetime.at ? new Date(accountStats.lifetime.at).toISOString() : null,
          }
          : null,
      },
      site: {
        ...siteAcceptanceSnapshot(),
        fastestAccepted: acceptanceLimit(),
        window: acceptanceWindow(),
        delayScale: Math.round((Number(session.siteDelayScale) || 1) * 1000) / 1000,
        pendingDelayScale: Math.round((Number(session.pendingSiteDelayScale) || 0) * 1000) / 1000,
      },
      target: {
        wpm: sessionTargetWpm(),
        accuracyGoal: accInt(sessionTargetAccuracy()),
        sample: `${profile.wpmSession}/${profile.wpm.length}`,
      },
      typing: {
        live: Number(wpmNow().toFixed(1)),
        accuracy: accInt(accuracyNow()),
        chars: session.chars,
        pos: session.pos,
        total: session.total,
        // Biggest governor cut in the current race: if large, the report shows why a
        // race was slowed without opening the log.
        capHoldMs: Math.round(session.capMaxWait || 0),
        // Debt the NO cut covers: if it exceeds capHoldMs, the governor can no longer
        // hold the ceiling. Zero in a normal race.
        capDebtMs: Math.round(Math.max(0, (session.capDebt || 0) - (session.capMaxWait || 0))),
      },
      flags: {
        paused: session.paused,
        stopped: session.stopped,
        typing: session.typing,
        stopAfterRace: session.stopAfterRace,
        primary: primaryRole,
        copies: peerCount,
        tab: tabLeaseInfo(),
        typingLock: typingLockHeld ? 'held' : (typingLocksAvailable() ? 'free' : 'unsupported'),
        typingRescue: typingRescueUntil > Date.now() ? 'active' : 'off',
        live: liveSituation(),
      },
      switches: {
        breaks: CONFIG.breaks.enabled !== false,
        mysteryBox: CONFIG.mysteryBox.enabled !== false,
        achievements: CONFIG.achievements.enabled !== false,
        stickers: CONFIG.stickers.enabled !== false,
        autoSticker: CONFIG.stickers.autoSticker === true,
        guard: CONFIG.guard.enabled !== false,
        useNitro: CONFIG.useNitro !== false,
        nitroStrategy: CONFIG.nitroStrategy,
        humanPauses: CONFIG.humanize.pauses !== false,
        backgroundFarm: CONFIG.queue.backgroundFarm === true,
        afkRequireKeepAlive: CONFIG.queue.afkRequireKeepAlive === true,
        afkFreezeGuard: CONFIG.queue.afkFreezeGuard !== false,
        notifications: CONFIG.notifications.enabled === true,
        notificationPermission: notificationSupported() ? Notification.permission : 'unsupported',
        sound: sfxOn === true,
      },
      afk: {
        keepAlive: keepAliveInfo().label,
        freeze: (() => {
          const stats = refreshAfkFreezeStats();
          return {
            count: stats.count,
            lastAt: stats.lastAt ? new Date(stats.lastAt).toISOString() : null,
            lastMinutes: stats.lastAt ? Math.round((Date.now() - stats.lastAt) / 60000) : null,
            lastDurationMs: stats.lastDurationMs,
            totalMs: stats.totalMs,
          };
        })(),
      },
      nitro: nitroPreview
        ? { index: nitroPreview.index, word: nitroPreview.word, chars: nitroPreview.chars }
        : null,
      // The weekly schedule the queue is running on right now, so "why did it
      // not race today" is answerable from the report alone.
      schedule: (() => {
        const win = activeWindow();
        return {
          on: win.on,
          hours: `${win.startText}-${win.endText}`,
          days: win.daysText,
          dayOff: win.offDay || null,
          dayOffToday: win.offToday,
          open: win.open,
          next: win.on && !win.open ? win.nextText : null,
        };
      })(),
      // Saved races and days at a glance: the week recap the LOG card shows
      // and the history store limits, without exporting the CSV.
      history: (() => {
        const week = weekRecap(dayHistoryRead(), raceHistory);
        return {
          kept: raceHistory.length,
          limit: CONFIG.historySize,
          races: week.races,
          activeDays: week.activeDays,
          xp: week.xp,
          raceMin: Math.floor(week.raceMs / 60000),
          avgWpm: week.avgWpm,
          avgAcc: week.avgAcc,
          onTarget: week.onTarget,
          counted: week.counted,
          best: week.best,
          text: week.text || null,
        };
      })(),
      // The day budget and goal next to the schedule, so "why did the queue
      // stop today" is answerable from the report alone.
      daily: (() => {
        const caps = dailyCaps();
        const goal = goalProgressFor(day, goalValue());
        return {
          races: caps.races,
          raceCap: caps.raceCap,
          xp: caps.xp,
          xpCap: caps.xpCap,
          timeMin: Math.floor(caps.raceMs / 60000),
          timeCap: caps.timeCap,
          raceHit: caps.raceHit,
          xpHit: caps.xpHit,
          timeHit: caps.timeHit,
          goal: goal.on ? goal.goal : 0,
          goalRaces: goal.races,
          goalDone: goal.done,
          goalStop: goalStopValue(),
        };
      })(),
      update: update
        ? {
          checkedAt: new Date(update.at).toISOString(),
          ageMin: Math.round(update.ageMs / 60000),
          status: update.status,
          error: update.error,
          latest: update.latest,
        }
        : null,
      model: {
        samples: accDeltas.length,
        average: accDeltas.length
          ? Number((accDeltas.reduce((sum, n) => sum + n, 0) / accDeltas.length).toFixed(1))
          : null,
        last: accDeltas.slice(-5),
        range: accDeltas.length > 1
          ? Number((Math.max(...accDeltas) - Math.min(...accDeltas)).toFixed(1))
          : null,
      },
      session: {
        races: session.races,
        limit: session.raceLimit,
        timeLimit: session.timeLimit,
        xpLimit: session.xpLimit,
        xp: session.xp,
        dayXp: Math.max(0, Math.round(day.xp || 0)),
        dq: session.dqCount,
        dqStreak: session.dqStreak,
        carefulRaces: session.carefulRaces,
        breakLeftMin: session.breakUntil > Date.now() ? Math.round((session.breakUntil - Date.now()) / 60000) : 0,
        average: averages ? Number(averages.wpm.toFixed(1)) : null,
        averageTarget: averages ? Number(averages.target.toFixed(1)) : null,
        averageAccuracy: averages ? accInt(averages.acc) : null,
        closedSessions: Array.isArray(closed) ? closed.length : 0,
        eta: eta
          ? {
            minutes: eta.minutes,
            racesLeft: eta.remaining,
            breaks: eta.breaks,
            cycleS: Math.round(eta.cycleMs / 1000),
            measured: eta.measured,
          }
          : null,
        previousSession: previous
          ? {
            at: clockText(previous.at),
            races: previous.races,
            wpm: Number.isFinite(previous.wpm) ? Number(previous.wpm.toFixed(1)) : null,
            target: Number.isFinite(previous.target) ? Number(previous.target.toFixed(1)) : null,
            dq: previous.dq | 0,
            xp: Number.isFinite(previous.xp) ? Math.max(0, Math.round(previous.xp)) : null,
            reason: previous.reason || null,
          }
          : null,
      },
      // What the browser sees, which answers "why isn't it typing?" half the time:
      // a background tab stops the timers and the bot deliberately waits; with
      // locked storage nothing saved survives a reload.
      env: {
        frame: window === window.top ? 'top' : 'iframe',
        visibility: document.visibilityState,
        // 'worker' = cadence survives a hidden tab; 'page' = the
        // Worker could not be created (CSP) and normal clock is used.
        clock: preciseClockKind,
        focused: typeof document.hasFocus === 'function' ? document.hasFocus() : null,
        online: navigator.onLine !== false,
        viewport: `${window.innerWidth}x${window.innerHeight}`,
        ready: document.readyState,
        uptimeMin: Math.round(performance.now() / 60000),
        storage: storageUsable() ? 'ok' : 'blocked',
        audio: sfxCtx ? sfxCtx.state : (sfxOn ? 'armed, no sound yet' : 'off'),
        panel: {
          collapsed: panel.root ? panel.root.dataset.collapsed === 'true' : null,
          drawer: panel.root ? panel.root.dataset.cfg === '1' : null,
          pinned: Boolean(panel.host && panel.host.style.left),
        },
      },
      day,
      lastRaces: raceHistory.slice(-CONFIG.historySize),
      notices: noticeRing.slice(-10).map((item) => `${clockText(item.at)} ${item.text}`),
      flight: flightEvents(80),
      queueNotice: queueNotice && queueNotice.text ? `${clockText(queueNotice.at)} ${queueNotice.text}` : null,
      box: {
        nextInMin: (() => {
          const now = Date.now();
          // Same sanity as the queue: an absurd date is not painted as a century.
          return boxNext > now && boxNext <= now + CONFIG.mysteryBox.retryAfterMs + 3600000
            ? Math.round((boxNext - now) / 60000)
            : null;
        })(),
        lastAt: boxLast ? clockText(boxLast) : null,
        // Last claim attempt as the queue left it: path, HTTP status, `reward`, raw
        // `next` and the scheduled time. Null if there was none yet.
        attempt: (() => {
          const diag = readJson(BOX_STATE_DIAG);
          if (!diag || !Number.isFinite(diag.at)) return null;
          return {
            at: new Date(diag.at).toISOString(),
            via: diag.via || null,
            status: Number.isFinite(diag.status) ? diag.status : null,
            reward: typeof diag.reward === 'boolean' ? diag.reward : null,
            next: diag.next === undefined ? null : diag.next,
            scheduledAt: Number.isFinite(diag.scheduledAt) ? new Date(diag.scheduledAt).toISOString() : null,
            reason: diag.reason || null,
            detail: diag.detail || null,
          };
        })(),
      },
      stuck: stuck && Number.isFinite(stuck.at)
        ? { minutesAgo: Math.round((Date.now() - stuck.at) / 60000), reloads: stuck.reloads }
        : null,
    };
  }

  function exportDiagnostics(button) {
    const text = JSON.stringify(diagnosticReport(), null, 1);
    const box = panel.refs && panel.refs.cfgText;

    if (box) {
      box.value = text;
      try {
        box.select();
      } catch { /* selection unavailable */ }
    }

    const manual = () => {
      setConfigNote(`Diagnostics are in the box (${text.length} chars): copy it by hand.`);
      flashCopied(button, false);
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text)
          .then(() => {
            setConfigNote(`Diagnostics copied (${text.length} chars).`);
            flashCopied(button);
          })
          .catch(manual);
      } else {
        manual();
      }
    } catch {
      manual();
    }

    log(`Diagnostic report ready: v${VERSION}, ${session.races} races, ${session.dqCount} DQ, ${session.dqStreak} in a row.`);
  }

  function placeHost(left, top) {
    if (!panel.host) return;

    const maxLeft = Math.max(0, window.innerWidth - panel.host.offsetWidth);
    const maxTop = Math.max(0, window.innerHeight - panel.host.offsetHeight);

    panel.host.style.left = `${clamp(left, 0, maxLeft)}px`;
    panel.host.style.top = `${clamp(top, 0, maxTop)}px`;
    panel.host.style.bottom = 'auto';
  }

  function savePosition() {
    if (!panel.host) return;

    // The already-applied values are read (placeHost leaves them clean) instead
    // of getBoundingClientRect, which would force a layout recalculation.
    const left = Math.round(parseFloat(panel.host.style.left));
    const top = Math.round(parseFloat(panel.host.style.top));
    if (!Number.isFinite(left) || !Number.isFinite(top)) return;

    disk.set(KEYS.panelPosition, JSON.stringify({ left, top }));
  }

  function restorePosition() {
    const raw = disk.get(KEYS.panelPosition);
    if (!raw) return;

    try {
      const saved = JSON.parse(raw);
      if (Number.isFinite(saved.left) && Number.isFinite(saved.top)) {
        placeHost(saved.left, saved.top);
      }
    } catch {
      disk.remove(KEYS.panelPosition);
    }
  }

  // Panel size: saved per panel, clamped to the viewport and doubled. Clicking
  // the handle returns to automatic size (no fixed width or height).
  function applyPanelSize(size) {
    if (!panel.root) return;
    panel.root.style.width = size ? `${size.width}px` : '';
    panel.root.style.height = size ? `${size.height}px` : '';
  }

  function savedPanelSize() {
    const saved = panelSizeParse(disk.get(KEYS.panelSize));
    return saved ? panelSizeClamp(saved.width, saved.height, window.innerWidth, window.innerHeight) : null;
  }

  function restorePanelSize() {
    applyPanelSize(savedPanelSize());
  }

  function savePanelSize() {
    if (!panel.root) return;
    const rect = panel.root.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const size = panelSizeClamp(rect.width, rect.height, window.innerWidth, window.innerHeight);
    applyPanelSize(size);
    disk.set(KEYS.panelSize, JSON.stringify(size));
  }

  function resetPanelSize() {
    disk.remove(KEYS.panelSize);
    applyPanelSize(null);
  }

  let panelReclampTimer = 0;
  let panelResizeBound = false;
  let updateTickerBound = false;

  // Scale, density, or a window change can leave the panel out of the
  // viewport. It returns to the last saved position (placeHost cuts it to the
  // new size) instead of dragging a position that no longer fits.
  function schedulePanelReclamp() {
    if (panelReclampTimer) return;
    panelReclampTimer = setTimeout(() => {
      panelReclampTimer = 0;
      if (!panel.host) return;
      // The size is always clamped, even if the panel has not been moved; the
      // position only when one is saved.
      restorePanelSize();
      if (!disk.get(KEYS.panelPosition)) return;
      restorePosition();
      savePosition();
      if (disk.get(KEYS.panelSize)) savePanelSize();
    }, 60);
  }

  function makeDraggable(shadow) {
    const handle = shadow.querySelector('.head');
    if (!handle) return;

    let dragging = false;
    let offsetX = 0;
    let offsetY = 0;

    handle.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || event.target.closest('button')) return;

      const rect = panel.host.getBoundingClientRect();
      dragging = true;
      offsetX = event.clientX - rect.left;
      offsetY = event.clientY - rect.top;

      placeHost(rect.left, rect.top);
      handle.setPointerCapture?.(event.pointerId);
      handle.style.cursor = 'grabbing';
      event.preventDefault();
    });

    handle.addEventListener('pointermove', (event) => {
      if (!dragging) return;
      placeHost(event.clientX - offsetX, event.clientY - offsetY);
    });

    const stop = () => {
      if (!dragging) return;
      dragging = false;
      handle.style.cursor = 'grab';
      savePosition();
    };

    handle.addEventListener('pointerup', stop);
    handle.addEventListener('pointercancel', stop);

    // The header is also a keyboard control: arrows move 8 px, Shift+arrow 24 px
    // and Home returns to the corner. It uses the same path as the pointer
    // (placeHost clamps and savePosition saves), so two positions cannot drift.
    handle.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home'].includes(event.key)) return;
      if (event.target !== handle && event.target.closest
        && event.target.closest('button, input, select, textarea')) return;
      event.preventDefault();
      const rect = panel.host.getBoundingClientRect();
      const step = event.shiftKey ? 24 : 8;
      let left = rect.left;
      let top = rect.top;
      if (event.key === 'Home') {
        left = 16;
        top = 16;
      } else if (event.key === 'ArrowLeft') left -= step;
      else if (event.key === 'ArrowRight') left += step;
      else if (event.key === 'ArrowUp') top -= step;
      else top += step;
      // The panel can be taller than the window: the keyboard keeps at least the
      // header (44 px) inside instead of requiring the whole panel, which would leave
      // keyboard mode no room to scroll down.
      const maxLeft = Math.max(0, window.innerWidth - panel.host.offsetWidth);
      const maxTop = Math.max(0, window.innerHeight - 44);
      panel.host.style.left = `${clamp(left, 0, maxLeft)}px`;
      panel.host.style.top = `${clamp(top, 0, maxTop)}px`;
      panel.host.style.bottom = 'auto';
      savePosition();
    });
  }

  // The handle is pointer and keyboard control at once: dragging changes width
  // and height, arrows move 8 px (Shift 24), and Home or double-click returns to
  // automatic size. Everything goes through panelSizeClamp, so two sizes cannot
  // escape the viewport.
  function makeResizable(shadow) {
    const grip = shadow.querySelector('.grip');
    if (!grip) return;
    bindPanelResize(grip, {
      panel: () => panel.root,
      apply: applyPanelSize,
      save: savePanelSize,
      reset: resetPanelSize,
    });
  }

