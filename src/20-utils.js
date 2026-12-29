
  /* ==========================================================================
   * 2. UTILITIES
   * ========================================================================== */
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  // Pace profile ring, shared by the TUNE segment and Alt+W. A saved name
  // outside the list starts from balanced, the same fallback the loader uses.
  const PACE_ORDER = ['soft', 'balanced', 'fast'];
  function nextPaceProfile(name) {
    const index = PACE_ORDER.indexOf(name);
    return PACE_ORDER[(Math.max(0, index) + 1) % PACE_ORDER.length];
  }
  const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
  // A WPM is an integer everywhere the bot plans and paints: "104.5 WPM" says
  // nothing 105 does not say and dirties every panel row. Differences and
  // percentages keep their decimal, where the decimal is the information (a
  // -1.5 deviation is not the same as -2).
  const wpmInt = (value) => {
    const number = Number(value);
    return Number.isFinite(number) ? Math.round(number) : 0;
  };
  // Accuracy is a whole percentage in every surface. Percentages of deviation
  // keep their decimal, where the decimal carries the comparison.
  const accInt = (value) => {
    const number = Number(value);
    return Number.isFinite(number) ? Math.round(number) : 0;
  };
  // Local calendar day key (YYYY-MM-DD). A new day starts at local midnight
  // with no timer: every count is keyed by the day it happened in.
  function dayKey(date) {
    const d = date instanceof Date ? date : new Date(date);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  // The day map keeps a year. The week line needs nine days; the streak and
  // the best day read the whole run, and nine keys printed a 12-day streak as
  // 9. A year of small keys is a few KB against the 5 MiB localStorage budget.
  const DAILY_RACES_KEEP = 366;

  // A saved race count is a whole, finite number. A hand-edited Infinity or
  // text is not a day with a million races; it is no count at all, and it must
  // not win the best day or turn the week line into "Infinity".
  function raceCount(value) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : 0;
  }

  // The newest counts of a day-keyed map. Junk keys (an old format, a hand
  // edit) are dropped instead of pushing a real day out of the window.
  function pruneDailyRaces(map, keep = DAILY_RACES_KEEP) {
    const source = map && typeof map === 'object' ? map : {};
    const out = {};
    const limit = Math.max(1, Math.floor(Number(keep) || DAILY_RACES_KEEP));
    const days = Object.keys(source)
      .filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day))
      .sort()
      .slice(-limit);
    for (const day of days) out[day] = raceCount(source[day]);
    return out;
  }

  // Races today, over the last seven local days, over the seven before them,
  // the consecutive run ending today and the busiest saved day.
  function dailyRaceCounts(map, now) {
    const at = now instanceof Date ? now : new Date(now == null ? Date.now() : now);
    const counts = map && typeof map === 'object' ? map : {};
    const dayTotal = (back) => {
      const d = new Date(at.getFullYear(), at.getMonth(), at.getDate() - back);
      return raceCount(counts[dayKey(d)]);
    };
    let week = 0;
    let previousWeek = 0;
    for (let back = 0; back < 14; back += 1) {
      if (back < 7) week += dayTotal(back);
      else previousWeek += dayTotal(back);
    }
    let streak = 0;
    for (let back = 0; back < DAILY_RACES_KEEP; back += 1) {
      if (!(dayTotal(back) > 0)) break;
      streak += 1;
    }
    // The busiest saved day, with its date. A junk key is not a day: it used
    // to win the best count and gave a report a date that never existed. On a
    // tie the newer day wins, so "best" names the latest time it happened.
    let best = 0;
    let bestDay = '';
    for (const [day, value] of Object.entries(counts)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
      const total = raceCount(value);
      if (total > best || (total === best && best && day > bestDay)) {
        best = total;
        bestDay = day;
      }
    }
    return {
      today: dayTotal(0), week, previousWeek, streak, best, bestDay,
      weekDelta: week - previousWeek,
    };
  }

  // Consecutive days that met the daily race goal, plus the best run and the
  // days met in the saved year. The run ends today when today already met the
  // goal; while today is still short it ends yesterday, because a day in
  // progress has not broken anything yet. A goal of 0 is off and prints
  // nothing. The map is the stored races-per-day counts, so this needs no new
  // storage and stays in step with the rest of the day counters.
  function goalStreakFor(map, goal, now) {
    const target = Math.max(0, Math.floor(Number(goal) || 0));
    if (!target) return { goal: 0, current: 0, best: 0, days: 0, text: '' };
    const counts = map && typeof map === 'object' ? map : {};
    const at = now instanceof Date ? now : new Date(now == null ? Date.now() : now);
    const countOn = (back) => {
      const d = new Date(at.getFullYear(), at.getMonth(), at.getDate() - back);
      return raceCount(counts[dayKey(d)]);
    };
    let current = 0;
    let back = countOn(0) >= target ? 0 : 1;
    for (; back < DAILY_RACES_KEEP; back += 1) {
      if (countOn(back) < target) break;
      current += 1;
    }
    const dayTime = (key) => {
      const [y, m, d] = key.split('-').map(Number);
      return Date.UTC(y, m - 1, d);
    };
    let best = current;
    let run = 0;
    let days = 0;
    let prev = '';
    for (const day of Object.keys(counts).filter((key) => /^\d{4}-\d{2}-\d{2}$/.test(key)).sort()) {
      if (raceCount(counts[day]) < target) {
        run = 0;
        prev = day;
        continue;
      }
      days += 1;
      run = prev && dayTime(day) - dayTime(prev) === 86400e3 ? run + 1 : 1;
      if (run > best) best = run;
      prev = day;
    }
    const streakText = current > 0
      ? `${current}d streak`
      : 'no streak';
    const bestText = best > 0 ? `best ${best}d` : 'best 0d';
    return {
      goal: target,
      current,
      best,
      days,
      text: days > 0
        ? `${streakText} · ${bestText} · ${days} day${days === 1 ? '' : 's'} met`
        : `${streakText} · ${bestText} · no day met yet`,
    };
  }

  // A stop that reached a cap closes the session while the user is away: it
  // earns a desktop alert like a disqualification or a site block. Manual
  // stops and the other failure paths stay quiet; they already have their own
  // notice. The limit words are the ones capReason() writes.
  function stopAlertFor(reason, manual = false) {
    if (manual) return null;
    const text = String(reason == null ? '' : reason).trim();
    if (!text) return null;
    if (!/\blimit\b|\bdaily goal\b/i.test(text)) return null;
    return {
      title: 'Nitro Wraith: session closed',
      body: `Stopped by a cap: ${text}`,
      tag: 'limit',
    };
  }

  const average = ([min, max]) => (min + max) / 2;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // Wrong keys in a row. A correct key clears the current run; the worst run
  // stays for the race so the panel can show both without another counter.
  function nextMissStreak(current, ok) {
    if (ok) return 0;
    return Math.max(0, Math.floor(Number(current) || 0)) + 1;
  }

  function nextMissWorst(worst, streak) {
    const previous = Math.max(0, Math.floor(Number(worst) || 0));
    const run = Math.max(0, Math.floor(Number(streak) || 0));
    return Math.max(previous, run);
  }

  function missRunText(count) {
    const misses = Math.max(0, Math.floor(Number(count) || 0));
    return misses === 1 ? '1 miss in a row' : `${misses} misses in a row`;
  }

  // A pace drop is a recent pace at least this far under the race target. The
  // panel warns in words; it does not change the target or the keys.
  const PACE_DROP_MIN_PCT = 8;
  function paceDropPct(recent, target) {
    const pace = Number(recent);
    const goal = Number(target);
    if (!(pace > 0) || !(goal > 0)) return null;
    const drop = Math.round((1 - pace / goal) * 100);
    return drop >= PACE_DROP_MIN_PCT ? drop : null;
  }

  // A missing value is the same for the panel and the CSV: null, undefined or
  // a blank string. Number('') and Number(' ') are 0, not data.
  function absentValue(value) {
    return value === null || value === undefined
      || (typeof value === 'string' && value.trim() === '');
  }

  // A saved 0 is a value, not a missing one: `parseInt(raw) || default` turned
  // "no cap" into the default when the page reloaded.
  function numberOr(raw, fallback) {
    if (absentValue(raw)) return fallback;
    const parsed = parseInt(String(raw), 10);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  // An imported config number: a missing, blank, boolean or non-finite value
  // is null so the import leaves the current setting alone instead of
  // reading it as 0; a real number is rounded and clamped to its range.
  function configInt(value, min = 0, max = Number.MAX_SAFE_INTEGER) {
    if (absentValue(value) || typeof value === 'boolean') return null;
    const number = Number(value);
    if (!Number.isFinite(number)) return null;
    return Math.min(max, Math.max(min, Math.round(number)));
  }

  // Cap text is pure formatting: a 0 is "free", not a missing value.
  function limitMinutesText(minutes) {
    const value = Math.max(0, Math.round(Number(minutes) || 0));
    if (!value) return 'free';
    if (value < 60) return `${value}m`;
    return value % 60 === 0 ? `${value / 60}h` : `${Math.floor(value / 60)}h ${value % 60}m`;
  }

  function limitXpText(value) {
    const xp = Math.max(0, Math.round(Number(value) || 0));
    if (!xp) return 'free';
    if (xp < 1000) return String(xp);
    return `${(xp / 1000).toFixed(xp % 1000 === 0 ? 0 : 1)}k`;
  }

  // 8.32: the "today" row on the Live card shows the XP the game paid and the
  // cash earned today, both from todayRead() (the daily summary the 7-day card
  // reads). Only real values are printed: a day with XP but no cash reads
  // `777 XP`, a day with both reads `777 XP · $450`, and a day with neither
  // stays an em dash instead of a fake zero. Junk clamps to zero.
  function dayTodayText(day) {
    const src = day && typeof day === 'object' ? day : {};
    const parts = [];
    const xp = Math.max(0, Math.round(Number(src.xp) || 0));
    const cash = Math.max(0, Math.round(Number(src.cash) || 0));
    if (xp > 0) parts.push(`${xp.toLocaleString('en-US')} XP`);
    if (cash > 0) parts.push(`$${cash.toLocaleString('en-US')}`);
    return parts.length ? parts.join(' · ') : '—';
  }

  // 8.33: the session row also names the peak WPM the game printed on its HUD
  // this session (`101 · 98% · pk 128`). It appears only when the rounded peak
  // is above the rounded session average: a peak equal to the average adds
  // nothing, and junk clamps to zero instead of inventing a number.
  function sessionPeakText(avgWpm, peakWpm) {
    const avg = Math.round(Number(avgWpm) || 0);
    const peak = Math.round(Number(peakWpm) || 0);
    if (!(peak > 0) || peak <= avg) return '';
    return ` · pk ${peak}`;
  }

  // 8.35: one-line digest of the session that is open right now, for the
  // clipboard (`copy stats` in the Live card). The header names the build;
  // races is the only required value, so an empty session returns '' instead
  // of a line full of zeros. Average, accuracy, peak (only above the average),
  // target, XP and cash are added only when they are real numbers.
  function sessionStatsLine(v) {
    const src = v && typeof v === 'object' ? v : {};
    const races = Math.max(0, Math.round(Number(src.races) || 0));
    if (!(races > 0)) return '';
    const ver = String(src.version === null || src.version === undefined ? '' : src.version).trim();
    const parts = [ver ? `nitro-wraith ${ver} session` : 'nitro-wraith session'];
    parts.push(`${races} ${races === 1 ? 'race' : 'races'}`);
    const avg = Math.round(Number(src.avgWpm) || 0);
    if (avg > 0) parts.push(`avg ${avg} wpm`);
    const acc = Math.round(Number(src.acc) || 0);
    if (acc > 0) parts.push(`acc ${acc}%`);
    const peak = Math.round(Number(src.peak) || 0);
    if (peak > avg) parts.push(`pk ${peak}`);
    const target = Math.round(Number(src.target) || 0);
    if (target > 0) parts.push(`target ${target}`);
    const xp = Math.max(0, Math.round(Number(src.xp) || 0));
    if (xp > 0) parts.push(`${xp.toLocaleString('en-US')} XP`);
    const cash = Math.max(0, Math.round(Number(src.cash) || 0));
    if (cash > 0) parts.push(`$${cash.toLocaleString('en-US')}`);
    return parts.join(' | ');
  }

  // 8.36: session age chip in the Live header: how long the current run has
  // been going (session.tandaStartedAt). Under a minute reads `45s`, under an
  // hour `12m`, above that `2h 05m`. No start or a clock before the start
  // returns '' so the chip stays hidden instead of showing a fake time.
  function sessionAgeText(startedAt, now) {
    const start = Number(startedAt) || 0;
    const at = Number(now) || 0;
    if (!(start > 0) || !(at > start)) return '';
    const sec = Math.floor((at - start) / 1000);
    if (sec < 60) return `${sec}s`;
    const min = Math.floor(sec / 60);
    if (min < 60) return `${min}m`;
    const h = Math.floor(min / 60);
    const rest = min % 60;
    return rest ? `${h}h ${String(rest).padStart(2, '0')}m` : `${h}h`;
  }

  // 8.34: the "Yes, I'm here!" notice matcher. The site bundle has changed
  // the button label more than once, and a copied label may carry zero-width
  // characters or non-breaking spaces between its words. sessionWarningHit
  // cleans the raw label and the container text and says how the button was
  // recognised: 'label' (the exact notice button, any comma or apostrophe),
  // 'context' (the notice text around a button that still says yes/here or
  // stay logged in) or '' (not the notice).
  function sessionWarningHit(rawLabel, contextText) {
    const clean = (text) => String(text === null || text === undefined ? '' : text)
      .replace(/[\u200B-\u200D\u2060\uFEFF]/g, '')
      .replace(/[\u00A0\u2007\u202F]/g, ' ')
      .replace(/[\u2018\u2019\u02BC]/g, "'")
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
    const label = clean(rawLabel);
    if (!label) return '';
    if (/^yes,?\s*i'?m here!?$/.test(label) || /stay (logged|signed) in/.test(label)) return 'label';
    if (!/logout warning|session will expire|stay logged in/.test(clean(contextText))) return '';
    if (/^yes\b.*\bhere\b/.test(label) || /^stay (logged|signed) in\b/.test(label)) return 'context';
    return '';
  }

  // A WPM counts five characters, spaces included, so a race of `remaining`
  // keys at `wpm` takes `remaining / (wpm * 5)` minutes. The panel shows it as
  // a clock; an unknown speed stays unknown instead of printing 0:00.
  function raceEtaSeconds(remaining, wpm) {
    // Number(null) is 0, which would turn a missing lesson into "done".
    const left = remaining === null || remaining === undefined || remaining === ''
      ? NaN : Number(remaining);
    const speed = Number(wpm);
    if (!Number.isFinite(left) || left < 0) return null;
    if (left === 0) return 0;
    if (!Number.isFinite(speed) || speed <= 0) return null;
    return Math.round((left / (speed * 5)) * 60);
  }

  function raceEtaText(remaining, wpm) {
    const seconds = raceEtaSeconds(remaining, wpm);
    if (seconds === null) return '—';
    if (seconds === 0) return 'done';
    return `~${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }


  // Session limits from disk in one owner: 50-state.js loaded them inside the
  // `session` literal, where they cannot be tested. 10/20 are old preferences:
  // they rise to 25 and are saved once.
  function sessionLimitsFrom(disk, config, keys) {
    const limits = {
      raceLimit: clamp(numberOr(disk.get(keys.raceLimit), config.raceLimit), 0, 500),
      timeLimit: clamp(numberOr(disk.get(keys.timeLimit), config.timeLimit), 0, 1440),
      xpLimit: clamp(numberOr(disk.get(keys.xpLimit), config.xpLimit), 0, 1000000),
      // Daily budget: based on today's real summary, not the run.
      dailyRaceLimit: clamp(numberOr(disk.get(keys.dailyRaceLimit), 0), 0, 2000),
      dailyXpLimit: clamp(numberOr(disk.get(keys.dailyXpLimit), 0), 0, 10000000),
      dailyMinuteLimit: clamp(numberOr(disk.get(keys.dailyMinuteLimit), 0), 0, 1440),
    };
    if (limits.raceLimit === 10 || limits.raceLimit === 20) {
      limits.raceLimit = 25;
      disk.set(keys.raceLimit, '25');
    }
    return limits;
  }


  // Requests a garage panel repaint from either half of the script. In the top
  // window it calls the hook runQueue leaves; in the race frame it messages the
  // top, because that scope does not exist there.
  function requestGaragePaint() {
    try {
      if (window.top && window.top !== window) {
        window.top.postMessage({ __ntaPaintGarage: true }, location.origin);
        return;
      }
    } catch { /* cross-origin frame: try the local hook */ }
    if (typeof paintGarageHook === 'function') paintGarageHook();
  }

  // Typing clock. With a hidden tab the browser clamps setTimeout to ~1 s (and
  // to 1/min after five minutes), so cadence dragged and the server
  // disqualified the race for inactivity. Worker timers do not go through that
  // page queue: the notice returns as a message, which is not a timer. If the
  // Worker cannot be created (site CSP), the usual setTimeout is used and
  // everything works as before.
  let preciseClockKind = 'page';
  const WORKER_REPLY_GRACE_MS = 1500;
  const preciseSleep = (() => {
    let worker = null;

    try {
      const source = 'self.onmessage = function (event) {'
        + 'var id = event.data[0];'
        + 'setTimeout(function () { self.postMessage(id); }, event.data[1]);'
        + '};';
      const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
      worker = new Worker(url);
      URL.revokeObjectURL(url);
    } catch {
      return null;
    }

    preciseClockKind = 'worker';
    let nextId = 1;
    const pending = new Map();

    // If the Worker stops answering (for example, because the browser freezes
    // the tab), a wait cannot hang: the race would be left without keys and end
    // in a DQ. Each wait has its own cap and falls back to the page clock; the
    // others are not resolved all at once, to avoid firing several queue timers
    // together. The clock is marked unreliable so no other hidden race starts
    // until it answers.
    // Already queued waits return to the page clock with the time they have
    // left. They used to wait out their grace cap: 1.5 s extra on a key, which
    // shows in WPM, and up to the full wait cap on queue timers (a 4 s chain
    // waited 5.5 s).
    const settlePending = () => {
      const now = Date.now();
      for (const [id, entry] of pending) {
        pending.delete(id);
        clearTimeout(entry.timer);
        setTimeout(entry.resolve, Math.max(0, entry.delay - (now - entry.startedAt)));
      }
      pending.clear();
    };

    const degradeClock = () => {
      const dead = worker;
      worker = null;
      preciseClockKind = 'page';
      try { if (dead) dead.terminate(); } catch { /* already dead */ }
      settlePending();
    };

    worker.onmessage = (event) => {
      const entry = pending.get(event.data);
      if (!entry) return;
      pending.delete(event.data);
      clearTimeout(entry.timer);
      entry.resolve();
    };

    worker.onerror = degradeClock;

    const waitOnce = (ms) => new Promise((resolve) => {
      const delay = Math.max(0, Number(ms) || 0);
      if (!worker) {
        setTimeout(resolve, delay);
        return;
      }

      const id = nextId++;
      let settled = false;
      const startedAt = Date.now();
      const entry = {
        delay,
        startedAt,
        resolve: () => {
          if (settled) return;
          settled = true;
          resolve();
        },
        timer: setTimeout(() => {
          if (settled) return;
          settled = true;
          pending.delete(id);
          degradeClock();
          resolve();
        }, delay + WORKER_REPLY_GRACE_MS),
      };
      pending.set(id, entry);

      try {
        worker.postMessage([id, delay]);
      } catch {
        degradeClock();
      }
    });

    // A Windows worker timer can wake 15 ms late. One long wait then lands a
    // whole timer quantum after its due time, which is the 80-90 ms interval
    // in the trace. Short steps keep the last overshoot to one quantum.
    const CHUNK_MS = 20;
    const GUARD_MS = 30;
    return async (ms) => {
      const end = Date.now() + Math.max(0, Number(ms) || 0);
      const deadline = end - GUARD_MS;
      let left = deadline - Date.now();
      while (left > CHUNK_MS) {
        await waitOnce(CHUNK_MS);
        left = deadline - Date.now();
      }
      if (left > 0) await waitOnce(left);
      // A Windows timer can wake late. Wake 30 ms early and hold the last
      // stretch on the clock, so the press still lands on its due time.
      while (Date.now() < end) { /* spin the guard */ }
    };
  })() || sleep;
  // Queue timers (Continue, Race Now, DQ, re-login, box). With a hidden tab the
  // browser clamps them like typing timers: ~1/s, and 1/min after five minutes,
  // so chaining dragged exactly when farming must run unattended. With AFK mode
  // and the Worker clock, the wait uses the Worker, which skips that queue. The
  // handle is still a number (negative) so `if (timer)` and `clearLater` work
  // without touching every call site. Arguments are setTimeout(fn, ms) order, so
  // moving a call site changes only the name.
  const bgTimers = new Map();
  let bgTimerSeq = 0;

  function later(fn, ms) {
    if (!(backgroundFarm() && pageHidden() && preciseClockKind === 'worker')) {
      return setTimeout(fn, ms);
    }

    const id = ++bgTimerSeq;
    bgTimers.set(id, true);
    preciseSleep(ms).then(() => {
      if (!bgTimers.delete(id)) return;   // canceled while waiting
      try {
        fn();
      } catch (error) {
        try { console.error('[NTAuto · timer]', error); } catch { /* no console */ }
      }
    });
    return -id;
  }

  function clearLater(handle) {
    if (!handle) return;
    if (typeof handle !== 'number' || handle > 0) {
      clearTimeout(handle);
      return;
    }
    bgTimers.delete(-handle);
  }

  const normalize = (text) => (text || '').replace(/\s+/g, ' ').trim().toLowerCase();

  // "Human" delay: a short range plus, now and then, a longer pause. Used by the
  // race chaining and by the queue: a person never presses with the same
  // millisecond gap every time.
  function humanDelay(range, longChance = 0, longRange = [0, 0]) {
    if (longChance > 0 && longRange[1] > 0 && Math.random() < longChance) {
      return randInt(longRange[0], longRange[1]);
    }
    return randInt(range[0], range[1]);
  }

  // Instance election in the current window. Each script copy leaves a heartbeat
  // on the document window, so two copies of the SAME page (or frame) see each
  // other. The first registered wins, with id as tiebreak; the rest wait quietly
  // and take over when the first disappears. Before, two copies stopped each
  // other with a shared "kill", and a mid-race stop left the race without keys
  // (inactivity DQ) and the bot mute until reload.
  function electInstance(registryKey, id, since, staleMs) {
    const now = Date.now();
    let list = [];

    try {
      const raw = window[registryKey];
      if (Array.isArray(raw)) {
        list = raw.filter((item) => item && item.id && now - item.at < staleMs);
      }
    } catch { /* no registry access: continue as the only copy */ }

    const mine = list.find((item) => item.id === id);
    if (mine) mine.at = now;
    else list.push({ id, at: now, since: since || now });

    // The registry is trimmed AFTER sorting and keeping the head: it used to do
    // `list.slice(-5)`, which drops by insertion order, not age. With six live
    // copies it dropped the one holding the turn, the leader changed on its own,
    // and the baton wandered between copies mid-race. The tiebreak is the same
    // one that decides the turn (since then id), so the survivors are always the
    // ones in charge.
    const ranked = list.slice().sort(compareInstances);

    try {
      window[registryKey] = ranked.slice(0, 5);
    } catch { /* no access: the duplicate notice cannot be given */ }

    if (list.length < 2) return { count: list.length, primary: true, leader: ranked[0] || null };

    return { count: list.length, primary: ranked[0].id === id, leader: ranked[0] };
  }

  // Oldest first; on equal start time, the lower id. Deterministic in every
  // copy, which is the only thing stopping two from both believing they own it.
  function compareInstances(a, b) {
    const as = a.since || a.at;
    const bs = b.since || b.at;
    if (as !== bs) return as - bs;
    return a.id < b.id ? -1 : 1;
  }

  // The game's DQ modal: "Uh oh! You have been disqualified..." (and the streak
  // block). Searching "disqualified" alone is not enough: the results table
  // marks other racers that way and would give a false positive. Temporary
  // account block: it is not another race, it is the punishment for chaining
  // DQs. Opening more races only extends the streak.
  function looksDqBlocked(text) {
    return String(text || '').toLowerCase().includes('too many disqualifications');
  }

  // A permanent ban is not a DQ: there is no race to retry. The bot must stop
  // pressing buttons and save a long stop, not keep opening races against an
  // account the site already closed.
  function looksTerminalBan(text) {
    const t = normalize(text);
    // The bare word is not enough: a help page can explain that accounts "may
    // be" banned without this account being banned. The account subject or the
    // ban reason is required.
    return /\b(?:your|this|the) account (?:has been|was|is) (?:permanently )?banned\b/.test(t)
      || /\baccount (?:has been|was|is) permanently banned\b/.test(t)
      || /\baccount permanently banned\b/.test(t)
      || /\b(?:permanently banned|permanent ban)\b.{0,60}\b(?:cheating|appeal|support)\b/.test(t)
      || /\bbanned for cheating\b/.test(t);
  }

  // The site notice ("wait a few minutes") does not say how long. With a fixed
  // wait the bot returned while the punishment was still active: another race,
  // another block, all afternoon. Each consecutive block doubles the wait, up to
  // a cap, and a finished race resets it to the minimum.
  const DQ_BLOCK_STAGE = 'ntQueue:dqBlockStage';
  const DQ_BLOCK_STAGE_MAX = 3;          // 15 -> 30 -> 60 -> 90 min
  // The whole punishment lives in localStorage, not sessionStorage: closing the
  // tab (what anyone does after seeing a 30 min wait) cleared the end time but
  // not the stage, so on reopen there was no wait to respect, the garage opened
  // a race, hit the block again and escalated by itself. Both tabs also share
  // one end time instead of one each.
  const DQ_BLOCK_UNTIL = 'ntQueue:dqBlockUntil';
  const DQ_BLOCK_CHECKED_AT = 'ntQueue:dqBlockCheckedAt';
  const DQ_BLOCK_WAIT_MAX = 90 * 60000;  // beyond that is your call, not the bot's

  function dqBlockWaitMs(stage) {
    const n = clamp(Number(stage) || 0, 0, DQ_BLOCK_STAGE_MAX);
    const base = Math.max(600000, Number(CONFIG.queue.blockedRetryMs) || 0);
    return Math.min(DQ_BLOCK_WAIT_MAX, base * Math.pow(2, n));
  }

  function looksDisqualified(text) {
    const t = normalize(text);
    return t.includes('you have been disqualified')
      || t.includes('too many disqualifications')
      || t.includes('disqualified!')
      || t.includes('already in a game')
      || t.includes('you joined a game on')
      || t.includes('playing simultaneously on the same account');
  }

  // The race server closed the connection ("Communications Error / Connection
  // Closed"): the notice covers the app and keys stop arriving. Both phrases
  // are from the bundle itself; they are accepted separately because title and
  // body can arrive in different nodes.
  function looksLikeConnectionError(text) {
    const t = normalize(text);
    return t.includes('communications error')
      || t.includes('error communicating with the race server')
      || t.includes('connection closed')
      || t.includes('connection lost');
  }

  // Race error cards from the live race bundle: "Connection Lost" is handled
  // by looksLikeConnectionError; the rest name a safe exit. "Accuracy Too Low",
  // "Race Is Full" and "Unable to Join Race" leave through the garage;
  // "Invalid Session" and "You Are Not Logged In" need the login page;
  // "Cookies Required" needs a person.
  function raceErrorKind(text) {
    const t = normalize(text);
    if (!t) return '';
    if (t.includes('connection lost')) return 'connection';
    if (t.includes('accuracy too low') || t.includes('accuracy is only')) return 'accuracy';
    if (t.includes('race is full')) return 'full';
    if (t.includes('race host left') || t.includes('invite-only race')) return 'join';
    if (t.includes('invalid session') || t.includes('you are not logged in')) return 'session';
    if (t.includes('cookies required')) return 'cookies';
    if (t.includes('unable to join race')) return 'join';
    return '';
  }

  // Qualifying race cards for a new account: the race screen first asks to
  // start the test race, and after it the summary card offers "Keep Racing".
  // `qualifyingScreenKind` names the card from its text.
  function qualifyingScreenKind(text) {
    const t = normalize(text);
    if (!t) return '';
    if (t.includes("let's get a feel for your typing speed") || t.includes('let’s get a feel for your typing speed') || t.includes('start the race!')) return 'start';
    if (t.includes('start racing other players')) return 'result';
    return '';
  }

  // Cash gift card: a friend sends cash and the garage or profile shows a
  // "You've Got Cash" card with a "Claim Your Gift" button. The card is not a
  // Mystery Box and must not be read as one. The title alone is enough: the
  // card can paint before the amount and the button are there.
  function cashGiftModal(text) {
    const t = normalize(text);
    if (!t) return false;
    if (t.includes('claim your gift')) return true;
    return t.includes("you've got cash") || t.includes('you’ve got cash');
  }

  // Short line for the panel notice when the racing API claims one or more
  // cash gifts. The site returns the gifts as an array with amount and name.
  function cashGiftSummary(gifts) {
    const list = Array.isArray(gifts) ? gifts.filter((gift) => gift && typeof gift === 'object') : [];
    if (!list.length) return '';
    const amountOf = (gift) => Math.max(0, Math.round(Number(gift.amount) || 0));
    const first = list[0];
    const firstAmount = amountOf(first);
    const name = String(first.displayName || first.username || '').trim();
    if (list.length === 1) {
      const cash = firstAmount > 0 ? `$${firstAmount.toLocaleString('en-US')}` : 'cash';
      return name ? `${cash} from ${name}` : cash;
    }
    const total = list.reduce((sum, gift) => sum + amountOf(gift), 0);
    return total > 0
      ? `${list.length} gifts ($${total.toLocaleString('en-US')})`
      : `${list.length} gifts`;
  }

  // The live page bootstrap (`NTBOOTSTRAP()`) returns a list of [key, value]
  // pairs, and the inline script on every page folds that list into
  // `NTGLOBALS`. `bootstrapObject` turns the pair list into a plain object; a
  // plain object is returned as is (older page shapes and tests), and junk
  // gives null.
  function bootstrapObject(data) {
    if (!data) return null;
    if (Array.isArray(data)) {
      const out = {};
      for (const pair of data) {
        if (!Array.isArray(pair) || pair.length < 2) continue;
        const key = String(pair[0] == null ? '' : pair[0]).trim();
        if (!key) continue;
        out[key] = pair[1];
      }
      return out;
    }
    return typeof data === 'object' ? data : null;
  }

  // One bootstrap value for this page. `NTGLOBALS` is read first because the
  // page already folded the pairs there; `NTBOOTSTRAP()` is the fallback when
  // the fold is missing or the key is not in it.
  function bootstrapValue(key, win) {
    const name = String(key == null ? '' : key).trim();
    if (!name) return undefined;
    const scope = win || (typeof window !== 'undefined' ? window : null);
    if (!scope) return undefined;
    try {
      const folded = scope.NTGLOBALS;
      if (folded && typeof folded === 'object' && folded[name] !== undefined && folded[name] !== null) {
        return folded[name];
      }
    } catch { /* cross-origin or blocked */ }
    try {
      if (typeof scope.NTBOOTSTRAP === 'function') {
        const data = bootstrapObject(scope.NTBOOTSTRAP());
        if (data && data[name] !== undefined && data[name] !== null) return data[name];
      }
    } catch { /* bootstrap is not on this page */ }
    return undefined;
  }

  // Race progress as a percentage, already bounded: the React index can advance
  // a tick at the end and would paint a 101% bar.
  function progressPct(pos, total) {
    if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(pos)) return 0;
    return clamp((pos / total) * 100, 0, 100);
  }

  // The log goes to the console, but the last notice is also painted in the
  // panel: if the bot stops for a DQ or a block, the reason must be visible
  // without opening browser tools.
  let statusEl = null;
  let lastStatus = '';

  // Short copy of the latest notices, with their time. The panel only paints
  // the last one, so without this a diagnostic report would have no history: the
  // detail of what happened before a failure was lost in the console.
  const NOTICE_RING = 16;
  const noticeRing = [];
  let noticesFrozen = false;

  // Flight recorder: a short ring of events and notices, persisted across
  // reloads. It carries no tokens or HTML: only time, kind and one scrubbed
  // line. It rebuilds "what happened just before" without opening the console,
  // especially when the iframe reloads or a freeze blocks reading it.
  const FLIGHT_KEY = 'nta:flight';
  const FLIGHT_LIMIT = 240;
  let flightRing = (() => {
    try {
      const saved = JSON.parse(localStorage.getItem(FLIGHT_KEY) || '[]');
      return Array.isArray(saved)
        ? saved.filter((row) => row && Number.isFinite(Number(row.at)) && row.text)
          .slice(-FLIGHT_LIMIT)
          .map((row) => ({ at: Number(row.at), kind: String(row.kind || 'event').slice(0, 24), text: String(row.text).slice(0, 240) }))
        : [];
    } catch { return []; }
  })();
  let flightSavedAt = 0;
  let flightSaveTimer = 0;

  // Scrubs what reaches the recorder. It only hides values that look like a
  // real secret: a token/session/cookie key with `=` or `:` and an opaque value.
  // Prose like "Session resumed: 5 races" is kept as-is.
  function looksSecret(value) {
    const text = String(value || '');
    if (text.length < 12) return false;
    if (/^\$?[A-Za-z0-9+/=_-]{12,}$/.test(text)) return true;
    return text.length >= 16 && /[A-Za-z]/.test(text) && /\d/.test(text);
  }

  function scrubFlightText(text) {
    return String(text || '')
      // Authorization header: the value follows "Bearer" and may be short.
      .replace(/Authorization(\s*[=:]\s*)(Bearer\s+)?[^\s,;"'}]+/gi,
        (_match, sep, bearer) => `Authorization${sep}${bearer ? 'Bearer ' : ''}***`)
      // key=value or key:value, with optional quotes; only the value is hidden
      // if it looks secret (`token=abc...`, `"session":"..."`, etc.).
      .replace(/((?:access[_-]?token|refresh[_-]?token|player[_-]?token|id[_-]?token|token|api[_-]?key|apikey|password|secret|session[_-]?(?:id|key|token)?|cookie|authorization)["']?\s*[=:]\s*["']?)([^\s,;"'}]+)/gi,
        (match, key, value) => (looksSecret(value) ? `${key}***` : match))
      // A JWT or a long base64 string is secret even without a key.
      .replace(/[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, '***')
      .replace(/[A-Za-z0-9+/=_-]{80,}/g, '***')
      .slice(0, 240);
  }

  function saveFlightNow() {
    flightSavedAt = Date.now();
    if (flightSaveTimer) {
      clearTimeout(flightSaveTimer);
      flightSaveTimer = 0;
    }
    try {
      // The garage and the race frame (or two tabs with the same profile) share
      // this key. Each used to write its own ring and erase the other's events,
      // so a report held a random half of what happened. Merge the saved ring
      // with this window's, drop exact repeats and keep the newest.
      let saved = [];
      try {
        const raw = JSON.parse(localStorage.getItem(FLIGHT_KEY) || '[]');
        if (Array.isArray(raw)) saved = raw;
      } catch { saved = []; }
      const seen = new Set();
      const merged = [];
      for (const row of [...saved, ...flightRing]) {
        if (!row || !Number.isFinite(Number(row.at)) || !row.text) continue;
        const key = `${Number(row.at)}|${String(row.kind || 'event')}|${String(row.text)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(row);
      }
      merged.sort((a, b) => Number(a.at) - Number(b.at));
      flightRing = merged.slice(-FLIGHT_LIMIT);
      localStorage.setItem(FLIGHT_KEY, JSON.stringify(flightRing));
    } catch { /* private mode */ }
  }

  function noteFlight(kind, detail) {
    const text = scrubFlightText(detail);
    if (!text) return;
    flightRing.push({ at: Date.now(), kind: String(kind || 'event').slice(0, 24), text });
    if (flightRing.length > FLIGHT_LIMIT) flightRing.splice(0, flightRing.length - FLIGHT_LIMIT);
    if (Date.now() - flightSavedAt > 1500) saveFlightNow();
    else if (!flightSaveTimer) flightSaveTimer = setTimeout(saveFlightNow, 1500);
  }

  function flightEvents(limit = FLIGHT_LIMIT) {
    const count = clamp(parseInt(limit, 10) || FLIGHT_LIMIT, 1, FLIGHT_LIMIT);
    return flightRing.slice(-count).map((row) => ({ ...row }));
  }

  function clearFlight() {
    flightRing = [];
    saveFlightNow();
    return true;
  }

  const log = (...args) => {
    console.log('%c[NTAuto]', 'color:#7cc7ff;font-weight:bold', ...args);

    const text = args.filter((arg) => typeof arg === 'string').join(' ').trim();
    // Progress lines (every 5 s) are not state: they would cover the notices.
    if (!text || text.startsWith('WPM ')) return;

    lastStatus = text;
    if (!noticesFrozen) {
      noticeRing.push({ at: Date.now(), text });
      if (noticeRing.length > NOTICE_RING) noticeRing.shift();
    }
    noteFlight('log', text);
    // The visual snapshot seeds the status line: a notice from another tab that
    // arrives during capture must not change it mid-picture.
    if (statusEl && !noticesFrozen) setText(statusEl, text);
  };

  // A spreadsheet reads a leading =, +, @ or tab as a formula. Every CSV
  // writer in this script shares one cell rule, so a username or a mode from
  // the page cannot run code when the file is opened.
  const CSV_PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;
  const CSV_FORMULA_START = /^[=+@\t\r\n＝＋－＠]/;
  function historyCsvCell(value) {
    let text = value === null || value === undefined ? '' : String(value);
    if (CSV_FORMULA_START.test(text)
        || (text.startsWith('-') && !CSV_PLAIN_NUMBER.test(text))) {
      text = `'${text}`;
    }
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  // No code path in this script may move the top window from a frame. The one
  // navigation (the update install) asks here first: inside a frame the answer
  // is no, and the refusal is logged instead of moving the race tab.
  function refusedTopNavigation(where = 'code') {
    let top = null;
    try { top = window.top; } catch { top = null; }
    if (top && top !== window) {
      let path = '';
      try { path = location.pathname; } catch { path = ''; }
      log(`Navigation refused: ${where} tried to move the top window from a frame; this tab stays on ${path || 'its page'}.`);
      return true;
    }
    return false;
  }

