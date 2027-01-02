  /* ==========================================================================
   * 36. QUEUE POLICY (PURE)
   * ==========================================================================
   */
  // What the queue decides from numbers alone: whether the active-hours window
  // is open, how much of the run is left, which cap was hit, and which state
  // and button the garage shows. Nothing here touches the DOM, storage or
  // `session`: it receives data and returns the decision.
  //
  // It lives outside 50-state.js and 90-queue.js so `tests/unit` can load this
  // fragment in Node and test the edges (midnight, exact cap, 80%) without
  // opening Chrome. The state wrappers stay where they were and only pass
  // values; published behavior is unchanged.
  const clampHour = (hour) => Math.min(23, Math.max(0, hour | 0));

  // Browser local time. It supports crossing midnight (22:00–02:00); with
  // start === end the window is all day, and off means no limit.
  function padHour(hour) {
    return `${String(hour).padStart(2, '0')}:00`;
  }

  // Active days: bit 0 is Sunday and bit 6 is Saturday, the same order as
  // Date#getDay(). 0 and 127 both mean every day, so a hand-edited 0 or an
  // empty mask can never park the queue forever. The stored mask is the
  // weekly schedule that goes with the active-hours window.
  const ACTIVE_DAYS_ALL = 0x7f;
  const WEEKDAY_MASK = 0x3e;   // Monday to Friday
  const WEEKEND_MASK = 0x41;   // Sunday and Saturday
  const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];   // display order: Monday first

  function activeDaysMask(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return ACTIVE_DAYS_ALL;
    const mask = Math.round(number) & ACTIVE_DAYS_ALL;
    return mask === 0 ? ACTIVE_DAYS_ALL : mask;
  }

  function activeDayOpen(days, at = Date.now()) {
    const date = new Date(at);
    if (!Number.isFinite(date.getTime())) return true;
    return (activeDaysMask(days) & (1 << date.getDay())) !== 0;
  }

  function activeDaysText(days) {
    const mask = activeDaysMask(days);
    if (mask === ACTIVE_DAYS_ALL) return 'all days';
    if (mask === WEEKDAY_MASK) return 'weekdays';
    if (mask === WEEKEND_MASK) return 'weekends';
    return DAY_ORDER.filter((day) => mask & (1 << day)).map((day) => DAY_SHORT[day]).join(' ');
  }

  // A day off is one local calendar date (YYYY-MM-DD) the owner skips without
  // touching the weekly mask. Storing the date instead of a flag means a saved
  // skip can never leak into another day: it only matches its own date.
  function dayKeyOf(at = Date.now()) {
    const date = new Date(at);
    if (!Number.isFinite(date.getTime())) return '';
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }

  function dayOffKey(value) {
    const text = String(value == null ? '' : value).trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : '';
  }

  function dayOffActive(value, at = Date.now()) {
    const key = dayOffKey(value);
    return key !== '' && key === dayKeyOf(at);
  }

  // Day of the week for a weekday label, and whether two timestamps are on the
  // same local calendar day. The window uses both to present a day-aware
  // "opens Mon 08:00" without guessing a format in the panel.
  function sameLocalDay(a, b) {
    const da = new Date(a);
    const db = new Date(b);
    return da.getFullYear() === db.getFullYear()
      && da.getMonth() === db.getMonth()
      && da.getDate() === db.getDate();
  }

  function activeWindowAt(settings, at = Date.now()) {
    const on = Boolean(settings && settings.on);
    const start = clampHour(settings && settings.start);
    const end = clampHour(settings && settings.end);
    const days = activeDaysMask(settings && settings.days);
    const daysText = activeDaysText(days);
    const startText = padHour(start);
    const endText = padHour(end);
    const allDay = start === end;
    const offDay = dayOffKey(settings && settings.off);
    const offToday = offDay !== '' && offDay === dayKeyOf(at);
    const todayOpen = activeDayOpen(days, at) && !offToday;
    const base = {
      on, start, end, startText, endText, allDay, days, daysText, todayOpen,
      offDay, offToday,
    };

    if (!on) {
      return {
        ...base, allDay: true, open: true,
        nextAt: 0, closesAt: 0, nextText: startText, closesText: endText,
        msUntilOpen: 0, msUntilClose: 0,
      };
    }

    // Build the allowed windows around the current day. One day back catches a
    // crossing-midnight window that started yesterday; seven days ahead plus
    // one finds the next opening even when only one weekday is enabled.
    const spans = [];
    for (let offset = -1; offset <= 8; offset += 1) {
      const day = new Date(at);
      day.setHours(0, 0, 0, 0);
      day.setDate(day.getDate() + offset);
      if (!(days & (1 << day.getDay()))) continue;
      // A day off drops the whole span that starts on that date, including the
      // tail after midnight: the span belongs to the day it started, the same
      // rule the weekly mask follows.
      if (offDay && offDay === dayKeyOf(day.getTime())) continue;
      const from = new Date(day);
      from.setHours(allDay ? 0 : start, 0, 0, 0);
      const until = new Date(day);
      until.setHours(allDay ? 0 : end, 0, 0, 0);
      if (allDay || end <= start) until.setDate(until.getDate() + 1);
      spans.push({ from: from.getTime(), until: until.getTime() });
    }

    let open = false;
    let closesAt = 0;
    let nextAt = 0;
    for (const span of spans) {
      if (at >= span.from && at < span.until) {
        open = true;
        closesAt = span.until;
        break;
      }
    }
    if (!open) {
      for (const span of spans) {
        if (span.from > at) {
          nextAt = span.from;
          break;
        }
      }
    }

    let nextText = startText;
    if (nextAt) {
      if (!sameLocalDay(nextAt, at)) {
        const opening = new Date(nextAt);
        const hourText = allDay ? '00:00' : startText;
        nextText = `${DAY_SHORT[opening.getDay()]} ${hourText}`;
      } else if (allDay) {
        nextText = '00:00';
      }
    }

    return {
      ...base, open,
      nextAt, closesAt, nextText, closesText: endText,
      msUntilOpen: nextAt ? Math.max(0, nextAt - at) : 0,
      msUntilClose: closesAt ? Math.max(0, closesAt - at) : 0,
    };
  }

  // Daily budget: today's real races, XP and race time against the three caps.
  // `warn` turns on at 80% so the panel warns before the cap is hit.
  function dailyCapsFor(day, caps) {
    const races = Math.max(0, Number(day && day.races) || 0);
    const xp = Math.max(0, Number(day && day.xp) || 0);
    const raceMs = Math.max(0, Number(day && day.raceMs) || 0);
    const raceCap = Math.max(0, Number(caps && caps.raceCap) || 0);
    const xpCap = Math.max(0, Number(caps && caps.xpCap) || 0);
    const timeCap = Math.max(0, Number(caps && caps.timeCap) || 0);
    return {
      races,
      xp,
      raceMs,
      raceCap,
      xpCap,
      timeCap,
      raceHit: raceCap > 0 && races >= raceCap,
      xpHit: xpCap > 0 && xp >= xpCap,
      timeHit: timeCap > 0 && raceMs >= timeCap * 60000,
      warn: (raceCap > 0 && races >= raceCap * 0.8)
        || (xpCap > 0 && xp >= xpCap * 0.8)
        || (timeCap > 0 && raceMs >= timeCap * 60000 * 0.8),
    };
  }

  // Time spent typing a measured race. A missing clock, a backwards clock or a
  // sample longer than half an hour is not race time: it contributes zero
  // instead of skewing the daily minutes budget.
  const RACE_TIME_MAX_MS = 30 * 60000;
  function raceTimeMs(startAt, endAt) {
    const start = Number(startAt) || 0;
    const end = Number(endAt) || 0;
    if (!(start > 0) || !(end > start)) return 0;
    return Math.min(RACE_TIME_MAX_MS, end - start);
  }

  // Session caps. Only measured races count: a DQ never reaches `races`, so
  // it does not spend a cap. The run clock is checked between races, never in
  // the middle of one.
  function sessionLimitReached(state, daily, at = Date.now()) {
    const s = state || {};
    const races = Number(s.races) || 0;
    const raceLimit = Number(s.raceLimit) || 0;
    const xp = Number(s.xp) || 0;
    const xpLimit = Number(s.xpLimit) || 0;
    const timeLimit = Number(s.timeLimit) || 0;
    const tandaStartedAt = Number(s.tandaStartedAt) || 0;
    return (raceLimit > 0 && races >= raceLimit)
      || (timeLimit > 0 && tandaStartedAt > 0
        && at >= tandaStartedAt + timeLimit * 60000)
      || (xpLimit > 0 && xp >= xpLimit)
      || Boolean(daily && (daily.raceHit || daily.xpHit));
  }

  // Active micro break index from the session clock: returns 0 for the 20 min
  // break, 1 for the 41 min break, or -1 when none is due. The schedule lives
  // in CONFIG.breaks.microAtMin and follows the run start (tandaStartedAt).
  function microBreakIndex(session, breaks, now) {
    if (!breaks || breaks.enabled === false) return -1;
    const schedule = Array.isArray(breaks.microAtMin) ? breaks.microAtMin : [];
    const started = Number(session && session.tandaStartedAt) || 0;
    if (!started || !schedule.length) return -1;
    const taken = Math.max(0, Number(session && session.microBreaksTaken) || 0);
    if (taken >= schedule.length) return -1;
    const at = Number(now) || 0;
    return at >= started + Number(schedule[taken]) * 60000 ? taken : -1;
  }

  function timeLimitLeftFor(state, at = Date.now()) {
    const s = state || {};
    const timeLimit = Number(s.timeLimit) || 0;
    if (!timeLimit) return null;
    const startedAt = Number(s.tandaStartedAt) || 0;
    if (!startedAt) return timeLimit * 60000;
    return Math.max(0, startedAt + timeLimit * 60000 - at);
  }

  // Small garage panel state: one sentence and one pill. The order is the
  // contract: the first blocker shown is the real reason racing stops
  // (read-only social, ban, session...), and the primary button only lights up
  // if that action exists.
  function deriveGarageContext(input = {}) {
    if (input.social) {
      return { key: 'read', title: 'Read-only social', detail: 'Friends and team counters without actions.', pill: 'READ' };
    }
    if (input.banned) {
      return { key: 'banned', title: 'Account blocked', detail: 'Review the account before clearing the ban.', pill: 'BAN' };
    }
    if (!input.signed) {
      return { key: 'signin', title: 'Sign in required', detail: 'The queue waits for a valid session.', pill: 'LOGIN' };
    }
    if (input.offline) {
      return { key: 'offline', title: 'Waiting for network', detail: 'Races resume when the connection returns.', pill: 'OFFLINE' };
    }
    if (input.activeStop) {
      return { key: 'stopped', title: 'Queue stopped', detail: input.reason || 'Resume when you are ready.', pill: 'STOPPED' };
    }
    if (input.banCleared) {
      return { key: 'cleared', title: 'Ban stop cleared', detail: 'Resume to arm the queue again.', pill: 'CLEARED' };
    }
    if (input.hasRetry) {
      return { key: 'retry', title: 'Sign-in retry pending', detail: `Retry in ${input.retryText || 'a moment'}.`, pill: 'LOGIN' };
    }
    if (Array.isArray(input.gates) && input.gates.length) {
      const gate = input.gates[0];
      return { key: 'gate', title: gate.label || 'Queue waiting', detail: `Clears in ${gate.leftText || 'a moment'}.`, pill: 'WAIT' };
    }
    if (input.boxReady) {
      return { key: 'reward', title: 'Mystery Box ready', detail: 'Claim the daily reward before the next race.', pill: 'REWARD' };
    }
    if (!input.armed) {
      return { key: 'stopped', title: 'Queue disarmed', detail: 'Resume to arm the next race.', pill: 'STOPPED' };
    }
    return { key: 'ready', title: 'Queue ready', detail: 'The next race will start automatically.', pill: 'AUTO' };
  }

  function garagePrimaryFor(context, available = {}) {
    if (context.key === 'reward' && available.box) return 'box';
    if ((context.key === 'stopped' || context.key === 'banned' || context.key === 'cleared') && available.resume) return 'resume';
    if (context.key === 'retry' && available.retry) return 'retry';
    if (context.key === 'ready' && available.race) return 'race';
    return '';
  }

  // Local queue pace: races per hour and idle minutes in the last hour. It is
  // measured from what already exists (when the queue was armed and when each
  // measured race ended); it never leaves the browser or invents data. Breaks
  // count as idle time: that is exactly what should be cut.
  function racePaceFor(log, input = {}) {
    const windowMs = Math.max(60000, Number(input.windowMs) || 3600000);
    const at = Number(input.at) || Date.now();
    const armedAt = Number(input.armedAt) || 0;
    const from = Math.max(at - windowMs, armedAt > 0 ? armedAt : at - windowMs);
    const spanMs = Math.max(0, at - from);
    const races = (Array.isArray(log) ? log : [])
      .filter((entry) => entry && Number(entry.at) >= from && Number(entry.at) <= at)
      .map((entry) => Math.max(0, Math.min(Number(entry.ms) || 0, windowMs)));
    const racedMs = Math.min(spanMs, races.reduce((sum, ms) => sum + ms, 0));
    const spanMinutes = spanMs / 60000;
    const ready = spanMinutes >= 5;
    return {
      races: races.length,
      spanMinutes,
      idleMinutes: Math.max(0, spanMs - racedMs) / 60000,
      ready,
      racesPerHour: ready ? races.length / (Math.max(5, spanMinutes) / 60) : null,
    };
  }

  // A saved break is a breather of minutes or a site block of at most 90 min.
  // A snapshot with a break days ahead (a clock change or a hand edit) used to
  // resume as a break for years: the queue never opened a race again.
  function resumableBreak(until, at, now = Date.now(), maxMs = 0) {
    const end = Number(until);
    const savedAt = Number(at);
    if (!Number.isFinite(end) || !(end > now)) return 0;
    if (Number.isFinite(savedAt) && savedAt > now + 60000) return 0;
    const cap = Math.max(0, Number(maxMs) || 0);
    if (cap && end - now > cap) return 0;
    return end;
  }

  // A saved goal or day count is a whole, finite number. A hand-edited
  // Infinity used to paint "7/Infinity races" and a finish of "Infinity h".
  function goalCount(value) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : 0;
  }

  // Daily goal: what todayRead already counts (a DQ never reaches `races`)
  // against the target. Off paints nothing; reached stops asking for races.
  function goalProgressFor(day, goalRaces) {
    const goal = goalCount(goalRaces);
    const races = goalCount(day && day.races);
    const on = goal > 0;
    return {
      on,
      goal,
      races,
      left: Math.max(0, goal - races),
      done: on && races >= goal,
      pct: on ? Math.max(0, Math.min(100, Math.round((races / goal) * 100))) : 0,
      text: on ? `${races}/${goal} races` : '',
    };
  }

  // Opt-in stop: when today's measured races reach the goal, the day counts as
  // spent, the same as a daily budget hit. Without the switch the goal is only
  // a target on the wall.
  function goalStopHit(day, goalRaces, stopOn) {
    if (stopOn !== true) return false;
    const goal = goalProgressFor(day, goalRaces);
    return goal.on && goal.done;
  }

  // The goal changes from its own row: one click moves to the next step
  // (off, 5, 10, 15, 20, 25, off). An odd value jumps to the next step; past
  // the end of the list the goal turns off.
  const GOAL_STEPS = [0, 5, 10, 15, 20, 25];

  function goalNext(goalRaces) {
    const goal = goalCount(goalRaces);
    for (const step of GOAL_STEPS) if (step > goal) return step;
    return 0;
  }

  // The site paints only the first three active Daily Challenges: its
  // getDailyChallenges() filters by expiration and slices 0..3. The bootstrap
  // carries tomorrow's set too, so using every active entry would let
  // tomorrow's accuracy, sticker, nitro or session challenge drive today's
  // assists. This keeps the same window as the site.
  function dailyChallengeActive(defs, nowSec = Math.floor(Date.now() / 1000)) {
    if (!Array.isArray(defs)) return [];
    const now = Number(nowSec);
    return defs
      .filter((challenge) => challenge && Number(challenge.expiration) >= now)
      .slice(0, 3);
  }

  // Header of the Daily Challenges card. A pending sticker challenge adds the
  // boosted sends it still needs, so `2/3 · +4` says why stickers keep going
  // out after the count looks stable. A pending accuracy challenge adds the
  // accuracy floor the races aim at, so `· acc 98%+` says why the goal moved.
  // A pending win or top-3 challenge adds `· win boost` or `· top 3 boost`.
  function challengeHeaderText(done, total, boostLeft, nitroRest = false, accFloor = 0, winBoost = '') {
    const finished = goalCount(done);
    const count = goalCount(total);
    const left = goalCount(boostLeft);
    const floor = Math.max(0, Math.min(100, Math.round(Number(accFloor) || 0)));
    let text = left ? `${finished}/${count} · +${left}` : `${finished}/${count}`;
    if (nitroRest) text += ' · no nitro';
    if (floor > 0) text += ` · acc ${floor}%+`;
    if (winBoost === 'win') text += ' · win boost';
    else if (winBoost === 'top3') text += ' · top 3 boost';
    return text;
  }

  // Daily challenge nitro rest. Some daily challenges ask for wins or races
  // without nitro; using nitro in every race keeps those at zero. When one of
  // those challenges is pending, auto nitro rests until it completes. A
  // pending "use nitro" challenge goes first: only nitro moves it forward.
  function nitroChallengeRest(list, enabled = true) {
    if (enabled === false || !Array.isArray(list)) return { rest: false, reason: '', type: '' };
    const pending = list.filter((item) => item
      && Number(item.goal) > 0 && Number(item.progress) < Number(item.goal));
    if (!pending.length) return { rest: false, reason: '', type: '' };
    const typeOf = (item) => String(item.type || '');
    const textOf = (item) => `${item.short || ''} ${item.title || ''}`;
    if (pending.some((item) => typeOf(item) === 'nitros')) {
      return { rest: false, reason: '', type: 'nitros' };
    }
    const noNitro = pending.find((item) => /WithoutNitro/i.test(typeOf(item))
      || /without\s+nitro/i.test(textOf(item)));
    if (!noNitro) return { rest: false, reason: '', type: '' };
    return {
      rest: true,
      reason: String(noNitro.title || noNitro.short || 'no nitro challenge'),
      type: typeOf(noNitro) || 'withoutNitro',
    };
  }

  // Daily challenge accuracy assist. Some daily challenges ask for races with
  // 96%+ or 98%+ accuracy. The normal accuracy band can aim lower, so those
  // races would miss the challenge. While one of those challenges is pending,
  // the race accuracy goal is raised to the challenge threshold.
  function accuracyChallengeFloor(list, enabled = true) {
    if (enabled === false || !Array.isArray(list)) return { floor: 0, reason: '', type: '' };
    let best = null;
    for (const item of list) {
      if (!item || !(Number(item.goal) > 0) || Number(item.progress) >= Number(item.goal)) continue;
      const type = String(item.type || '');
      const text = `${item.short || ''} ${item.title || ''}`;
      let floor = 0;
      if (type === 'accurateRaces') floor = 98;
      else if (type === 'semiAccurateRaces') floor = 96;
      else {
        const match = text.match(/(\d{2,3})\s*%\s*\+\s*accuracy/i);
        if (match) floor = Math.max(0, Math.min(100, Number(match[1])));
      }
      if (floor > 0 && (!best || floor > best.floor)) {
        best = {
          floor,
          reason: String(item.title || item.short || 'accuracy challenge'),
          type: type || 'accuracy',
        };
      }
    }
    return best || { floor: 0, reason: '', type: '' };
  }

  // Applies the accuracy challenge floor to a race accuracy goal. The floor
  // wins over the long-race penalty and can raise the goal above the normal
  // band; the band still caps a goal that is already higher.
  function accuracyGoalWithFloor(goal, floor, min, max) {
    const base = Number(goal) || 0;
    const need = Math.max(0, Math.min(100, Math.round(Number(floor) || 0)));
    const low = need > 0 ? Math.min(Number(min) || 0, need) : (Number(min) || 0);
    const high = Math.max(Number(max) || 0, need);
    return Math.min(high, Math.max(low, Math.max(base, need)));
  }

  // Daily challenge win / podium boost. Some daily challenges ask for wins or
  // for top-3 finishes. The normal race target stays at 85% of the account
  // top, so those races can miss the podium. While one of those challenges is
  // pending, the race target moves to the account ceiling. A no-nitro win
  // challenge is not a speed challenge, so it does not turn the boost on.
  function winChallengeBoost(list, enabled = true) {
    if (enabled === false || !Array.isArray(list)) return { boost: false, reason: '', type: '', kind: '' };
    let win = null;
    let place = null;
    for (const item of list) {
      if (!item || !(Number(item.goal) > 0) || Number(item.progress) >= Number(item.goal)) continue;
      const type = String(item.type || '');
      const text = `${item.short || ''} ${item.title || ''}`;
      if (/WithoutNitro/i.test(type) || /without\s+nitro/i.test(text)) continue;
      const isWin = type === 'wins' || /\bwins?\b/i.test(text);
      const isPlace = type === 'placedRaces' || /1st\s+through\s+3rd|top\s*3|podium/i.test(text);
      if (isWin && !win) {
        win = { boost: true, reason: String(item.title || item.short || 'win challenge'), type: type || 'wins', kind: 'win' };
      } else if (isPlace && !place) {
        place = { boost: true, reason: String(item.title || item.short || 'top 3 challenge'), type: type || 'placedRaces', kind: 'top3' };
      }
    }
    return win || place || { boost: false, reason: '', type: '', kind: '' };
  }

  // Race target while the win boost is on: the account ceiling (hard cap minus
  // two, the same margin raceWpmAt uses), never below the normal plan. A
  // missing plan stays 0, so a tab without an account read does not race.
  function winBoostWpm(planned, hardCap) {
    const base = Number(planned) || 0;
    if (!(base > 0)) return 0;
    const cap = Math.max(16, Math.round(Number(hardCap) || 0) - 2);
    return Math.max(base, cap);
  }

  // Daily challenge session-races floor. A "N Session Races" challenge needs N
  // races in one session. The helper returns the largest pending goal, so the
  // session limit can be raised to it while the challenge is open.
  function sessionChallengeFloor(list, enabled = true) {
    if (enabled === false || !Array.isArray(list)) return { floor: 0, reason: '', type: '' };
    let best = null;
    for (const item of list) {
      if (!item || !(Number(item.goal) > 0) || Number(item.progress) >= Number(item.goal)) continue;
      const type = String(item.type || '');
      const text = `${item.short || ''} ${item.title || ''}`;
      if (type !== 'sessionRaces' && !/session\s+races?/i.test(text)) continue;
      const goal = Math.floor(Number(item.goal) || 0);
      if (goal > 0 && (!best || goal > best.floor)) {
        best = { floor: goal, reason: String(item.title || item.short || 'session challenge'), type: type || 'sessionRaces' };
      }
    }
    return best || { floor: 0, reason: '', type: '' };
  }

  // The race limit the session actually uses. A positive limit is raised to
  // the pending session challenge goal; 0 means free and stays 0.
  function sessionLimitWithFloor(raceLimit, floor) {
    const limit = Math.max(0, Math.floor(Number(raceLimit) || 0));
    const need = Math.max(0, Math.floor(Number(floor) || 0));
    if (!(limit > 0) || !(need > limit)) return limit;
    return need;
  }

  // Daily challenge session-races warning. A "N Session Races" challenge needs
  // N races in one session. When the session race limit is lower than that,
  // the session closes before the challenge can complete, so the card names
  // the gap instead of letting the challenge sit at zero.
  function sessionChallengeGap(list, raceLimit) {
    const limit = Math.max(0, Math.floor(Number(raceLimit) || 0));
    if (!(limit > 0) || !Array.isArray(list)) return { needed: 0, limit, reason: '' };
    const floor = sessionChallengeFloor(list, true);
    if (floor.floor > limit) return { needed: floor.floor, limit, reason: floor.reason };
    return { needed: 0, limit, reason: '' };
  }

  // XP still waiting in the pending daily challenges. The site bootstrap gives
  // each challenge its reward; a list without rewards adds nothing.
  function challengeRewardLeft(list) {
    if (!Array.isArray(list)) return 0;
    let total = 0;
    for (const item of list) {
      if (!item || !(Number(item.goal) > 0) || Number(item.progress) >= Number(item.goal)) continue;
      total += Math.max(0, Math.round(Number(item.reward) || 0));
    }
    return total;
  }

  // How long the rest of the goal should take at the pace of the last hour.
  // Empty without races left or a measured pace: the panel does not print an
  // estimate it cannot back. One minute is the floor, so a fast pace never
  // says "0 min".
  function goalEtaText(left, racesPerHour) {
    const races = goalCount(left);
    const pace = Number(racesPerHour);
    if (!races || !Number.isFinite(pace) || !(pace > 0)) return '';
    const minutes = Math.max(1, Math.round((races / pace) * 60));
    if (minutes < 60) return `~${minutes} min`;
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return `~${hours} h${rest ? ` ${rest} min` : ''}`;
  }

  // Clock time at which the goal should be met at the current pace. The row
  // already says how long is left; this answers "does it finish today?". A
  // different day is named, never guessed. `now` is injectable for the test.
  function goalClockText(left, racesPerHour, now = Date.now()) {
    const races = goalCount(left);
    const pace = Number(racesPerHour);
    if (!races || !Number.isFinite(pace) || !(pace > 0)) return '';
    const start = new Date(Number(now));
    if (!Number.isFinite(start.getTime())) return '';
    const minutes = Math.max(1, Math.round((races / pace) * 60));
    const at = new Date(start.getTime() + minutes * 60000);
    if (!Number.isFinite(at.getTime())) return '';
    const clock = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
    const sameDay = at.getFullYear() === start.getFullYear()
      && at.getMonth() === start.getMonth() && at.getDate() === start.getDate();
    return sameDay ? `by ${clock}` : `by ${clock} on ${at.getMonth() + 1}/${at.getDate()}`;
  }

  // Reward popup (season, event, achievement or perk reward): the site opens a
  // fullscreen card with a primary button that reads "Next Reward" while more
  // rewards wait and "Close" on the last one. The helper returns the button to
  // press and whether it closes the popup, or null when the card has no usable
  // action. The "Equip ..." button is never chosen.
  function rewardPopupButton(node) {
    if (!node || typeof node.querySelector !== 'function') return null;
    const actions = node.querySelector('.events--rewards--actions');
    if (!actions || typeof actions.querySelectorAll !== 'function') return null;
    const attr = (item, name) => (item && typeof item.getAttribute === 'function' ? item.getAttribute(name) : null);
    const labelOf = (item) => String(
      item.textContent || attr(item, 'aria-label') || ''
    ).replace(/\s+/g, ' ').trim();
    const kindOf = (label) => (/^(close|continue|ok|okay|got it|dismiss)\b/i.test(label) ? 'close' : 'next');
    const usable = Array.from(actions.querySelectorAll('.btn, button, [role="button"]'))
      .filter((item) => item && item.disabled !== true && attr(item, 'aria-disabled') !== 'true');
    const primary = usable.find((item) => /(^|\s)btn--primary(\s|$)/.test(String(item.className || '')));
    if (primary) {
      const label = labelOf(primary);
      return { button: primary, label, kind: kindOf(label) };
    }
    const byText = usable.find((item) => /^(next reward|close|continue|ok|okay|got it|dismiss)\b/i.test(labelOf(item)));
    if (!byText) return null;
    const label = labelOf(byText);
    return { button: byText, label, kind: kindOf(label) };
  }

  // Legacy takeover popup: a fullscreen card with its own close control.
  function takeoverCloseButton(node) {
    if (!node || typeof node.querySelector !== 'function') return null;
    const selectors = [
      '[data-testid="close"]',
      'button[aria-label="Close"]',
      '[aria-label="Close"]',
      'button[title="Close"]',
      'button[class*="close"]',
      '[role="button"][aria-label="Close"]',
    ];
    for (const selector of selectors) {
      const button = node.querySelector(selector);
      if (!button) continue;
      const disabled = button.disabled === true
        || (typeof button.getAttribute === 'function' && button.getAttribute('aria-disabled') === 'true');
      if (!disabled) return button;
    }
    return null;
  }

  // Daily Challenge Progress card: the site draws its action as a `div.btn`
  // (`.daily-challenge-completed-notification--cta`) with "Claim Bonus XP" or
  // "Continue", not a `<button>`. The helper returns the button to press, or
  // null when the card has no usable action.
  function challengePopupButton(root) {
    if (!root || typeof root.querySelectorAll !== 'function') return null;
    const attr = (item, name) => (item && typeof item.getAttribute === 'function' ? item.getAttribute(name) : null);
    const candidates = Array.from(root.querySelectorAll('button, [role="button"], a, .btn, [class*="cta"]'))
      .map((candidate) => {
        if (!candidate) return null;
        const rect = typeof candidate.getBoundingClientRect === 'function'
          ? candidate.getBoundingClientRect()
          : { width: 0, height: 0 };
        if (!rect || rect.width < 8 || rect.height < 8) return null;
        if (candidate.disabled === true || attr(candidate, 'aria-disabled') === 'true') return null;
        const label = String(candidate.textContent || attr(candidate, 'aria-label') || '').trim();
        // Collect wins: if the popup offers Collect and Continue, Collect is
        // clicked. Closing with the generic button would leave the reward
        // unclaimed.
        const claim = /^(collect|claim)\b/i.test(label);
        const close = /^(continue|ok|okay|close|next|nice|got it|awesome|great)\b/i.test(label);
        if (!claim && !close) return null;
        const cta = /daily-challenge-completed-notification--cta/.test(String(candidate.className || ''));
        return { candidate, label, claim, score: (claim ? 2 : 1) + (cta ? 1 : 0) };
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score);
    return candidates[0] || null;
  }

  // Event car modal: while an event is on and the account is not driving an
  // event car, "Race Now" opens this card instead of the race. It has no
  // close button; "Race Without Event Car" closes it and opens the race.
  function isEventCarModal(text) {
    const t = String(text || '').toLowerCase();
    return t.includes('event car') || t.includes('race without event car');
  }

  // Site notice cards: the league update card, the season and event
  // announcements, the season ending card, the "feature unlocked" cards, the
  // Nitro Math announcement card, the sale cards and the Friends Race card.
  // They cover the garage and some have a button that goes to the shop, the
  // event, the leagues page, nitromath.com or a friends race.
  // `siteNoticeKind` names the card from the live classes or from its text;
  // cards handled by another path return null.
  function siteNoticeKind(root) {
    if (!root) return null;
    const className = String(root.className || '');
    const html = typeof root.innerHTML === 'string' ? root.innerHTML : '';
    const text = String(root.textContent || '').replace(/\s+/g, ' ').trim();
    const t = text.toLowerCase();
    if (/events--rewards|takeoverTemp/.test(className)) return null;
    if (/(event car|race without event car|disqualif|logout warning|session will expire|currently in a race|validated!\s*play on|mystery box|lootbox|problem claiming)/i.test(t)) return null;
    const classes = `${className} ${html}`;
    if (/modal--(league-update|tournament-status)/.test(classes)) return 'league';
    if (/modal--season-ending-announcement/.test(classes)) return 'season-ending';
    if (/modal--season-announcement/.test(classes)) return 'season';
    if (/modal--event-announcement/.test(classes)) return 'event';
    if (/modal--ftue-season-content/.test(classes)) return 'season-ftue';
    if (/modal--ftue-daily-challenges/.test(classes)) return 'daily-ftue';
    if (/modal--friends-race/.test(classes)) return 'friends-race';
    if (/modal--nitro-math-announcement/.test(classes)) return 'nitro-math';
    if (/modal--(gold-sale|limited-time-sale|bundle-offer|gift-subscription)/.test(classes)) return 'sale';
    if (/icon-classroom-message/.test(classes)) return 'class-message';
    if (/league update|been promoted|been demoted|maintained your position|welcome to the .* league/i.test(t)) return 'league';
    if (/don't lose your gold rewards|upgrade to keep/i.test(t)) return 'season-ending';
    if (/is going on now!|join the .* event!/i.test(t)) return 'event';
    if (/nitro math beta is here|open world nitro math/i.test(t)) return 'nitro-math';
    if (/feature unlocked/i.test(t) && /season content|season reward|next season/i.test(t)) return 'season-ftue';
    if (/nitro gold holiday sale|get nitro gold up to|sale ends|unlock nitro gold|upgrade to gold!|renew your membership|get gold for a friend|start enjoying nitro gold/i.test(t)) return 'sale';
    if (/message from .*teacher|classroom message/i.test(t)) return 'class-message';
    return null;
  }

  // Safe close control of a site notice card: the X the site paints on its
  // modals first, then a button whose whole label is a dismiss word. A link
  // to another page, a purchase button or a navigation button is never used.
  function siteNoticeCloseButton(root) {
    if (!root || typeof root.querySelectorAll !== 'function') return null;
    const attr = (item, name) => (item && typeof item.getAttribute === 'function' ? item.getAttribute(name) : null);
    const usable = (item) => {
      if (!item) return false;
      if (item.disabled === true || attr(item, 'aria-disabled') === 'true') return false;
      const rect = typeof item.getBoundingClientRect === 'function'
        ? item.getBoundingClientRect()
        : { width: 0, height: 0 };
      if (!rect || rect.width < 8 || rect.height < 8) return false;
      const href = attr(item, 'href');
      if (href && !/^(#|javascript:)/i.test(String(href).trim())) return false;
      return true;
    };
    const xSelectors = 'button.modal-close, button[aria-label="Close"], [data-testid="close"]';
    const closeX = Array.from(root.querySelectorAll(xSelectors)).find(usable);
    if (closeX) return { button: closeX, label: 'Close', kind: 'x' };
    const safe = /^(close|ok|okay|got it|dismiss|great!?|incredible!?|amazing!?|let['’]s go!?|start enjoying nitro gold!?)$/i;
    const buttons = Array.from(root.querySelectorAll('button, .btn, [role="button"], a')).filter(usable);
    const pick = buttons.find((item) => safe.test(String(item.textContent || attr(item, 'aria-label') || '').trim()));
    if (!pick) return null;
    return { button: pick, label: String(pick.textContent || attr(pick, 'aria-label') || '').trim(), kind: 'text' };
  }

  function siteNoticePick(root) {
    const kind = siteNoticeKind(root);
    if (!kind) return null;
    const pick = siteNoticeCloseButton(root);
    if (!pick) return null;
    return { ...pick, kind };
  }
