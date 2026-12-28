  /* ==========================================================================
   * 2b. PACE RULES
   * ========================================================================== */

  // A symmetric band around the value being typed. The half-width grows with
  // speed (2 WPM at 15, 6 from 86 upward) so the session average stays near the
  // person's own speed without making every race an identical copy. The hard
  // ceiling always wins.
  function wpmRangeFor(value, options = {}) {
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0) return null;

    const cap = Number.isFinite(CONFIG.wpm.hardCap) ? CONFIG.wpm.hardCap : 120;
    const floor = Math.max(1, Number(CONFIG.calibration.minWpm) || 15);
    // The account average is the lower bound of what may be painted. When it
    // sits at or above the hard cap (228/230), the band collapses on it: the
    // target is the average, not the cap, and the average wins the old margin.
    const average = Number(options.average) > 0 ? Math.ceil(Number(options.average)) : 0;
    const target = Math.max(wpmInt(number), average, floor);
    if (target > cap && average > 0) return { min: target, max: target, center: target };
    const center = clamp(target, floor, cap - 1);
    const half = clamp(Math.round(center * 0.14), 2, Math.max(2, CONFIG.calibration.halfWidth | 0));
    let min = clamp(center - half, floor, cap);
    let max = clamp(center + half, floor, cap);
    if (max - min < 6) {
      const middle = (min + max) / 2;
      min = clamp(Math.floor(middle - 3), floor, cap);
      max = clamp(min + 6, floor, cap);
    }
    return { min, max, center };
  }

  // The target sits at 85% of the account top. With avg 145 / top 230 it is
  // 196, not 217: the race must stay far from the account top. The average is
  // a floor, so a normal read never aims under it. A read with the average at
  // or above the 85% share is degenerate; it gets a small, explicit fallback.
  // No account read means no target. There is no 15 WPM floor.
  function targetLog(message) {
    if (typeof log === 'function') log(message);
  }

  function accountTarget(average, top) {
    const avg = Number(average);
    const best = Number(top);
    if (!(avg > 0) || !(best > 0) || best <= avg) return 0;
    const ceiling = Math.round(0.9 * best);
    const share = Math.round(0.85 * best);
    if (avg >= share) {
      const topFloor = Math.floor(best);
      const target = Math.max(Math.ceil(avg), Math.min(topFloor - 2, Math.ceil(avg) + 1));
      if (target > topFloor) return 0;
      targetLog(`Target fallback: avg ${wpmInt(avg)} · top ${wpmInt(best)} · share ${share} · target ${wpmInt(target)}.`);
      return Math.max(0, target);
    }
    let target = Math.max(share, Math.ceil(avg));
    if (target > ceiling) {
      targetLog(`Target capped: avg ${wpmInt(avg)} · top ${wpmInt(best)} · target ${target} · ceiling ${ceiling}.`);
      target = ceiling;
    }
    return target;
  }

  // The band around that target: 2% of the top, at least 3 WPM. A normal read
  // keeps the target above the average. A degenerate read collapses the band on
  // the target, because a higher floor would cross the top.
  function accountBand(average, top) {
    const target = accountTarget(average, top);
    if (!target) return null;
    const avg = Number(average);
    const best = Number(top);
    const lowHalf = Math.max(1, Math.ceil(target * 0.05));
    const highHalf = Math.max(1, Math.round(target * 0.02));
    const lower = Number(avg) < Math.round(0.85 * best) ? Math.ceil(avg) : target;
    const min = clamp(target - lowHalf, lower, target);
    const max = clamp(target + highHalf, target, Math.floor(best));
    return { min, max, center: target };
  }

  function topPaceTarget(best, average = 0) {
    return accountTarget(average, best);
  }

  // The page prints the two numbers next to their labels. Read those labels,
  // not an API key: "Average Speed 135 WPM" and "Best Speed 230 WPM". The
  // parser takes one number per label and records the text it came from, so a
  // wrong value can be traced to the line that produced it.
  function statsFromText(text, source = 'page') {
    const lines = String(text || '')
      .split(/\n+/)
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    const marksOn = (line) => {
      const lower = line.toLowerCase();
      const marks = [];
      const add = (kind, match) => marks.push({
        kind, start: match.index, end: match.index + match[0].length,
      });
      // "Avg: 135" and "Top: 230" print the label without the word speed.
      const valueSoon = (at) => /^\s*:?\s*\d/.test(lower.slice(at));
      // A bare label is valid on its own line, where the value is below it.
      if (line.length <= 12 && /^(average|avg\.?|best|top|highest|max)$/.test(lower)) {
        add(/^(average|avg\.?)$/.test(lower) ? 'average' : 'top', { index: 0, 0: line });
        return marks;
      }
      for (const match of lower.matchAll(/(average|avg\.?)\s*(speed|wpm)?/g)) {
        if (/speed|wpm/.test(match[0]) || valueSoon(match.index + match[0].length)) add('average', match);
      }
      for (const match of lower.matchAll(/(best|top|highest|max)\s*(speed|wpm)?/g)) {
        if (/speed|wpm/.test(match[0]) || valueSoon(match.index + match[0].length)) add('top', match);
      }
      return marks.sort((a, b) => a.start - b.start);
    };
    const found = [];
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      if (line.length > 90) continue;
      const marks = marksOn(line);
      for (let m = 0; m < marks.length; m += 1) {
        const mark = marks[m];
        const stop = m + 1 < marks.length ? marks[m + 1].start : line.length;
        let match = line.slice(mark.end, stop).match(/\d+(?:\.\d+)?/);
        let context = line;
        if (!match && mark.start > 0) {
          // The live profile prints the value before the label on the same
          // line: "135 WPM Avg Speed". Read that number, not the next line's.
          const before = line.slice(0, mark.start).match(/(\d+(?:\.\d+)?)\s*(?:wpm)?\s*$/i);
          if (before) match = before;
        }
        if (!match && index + 1 < lines.length) {
          // A stacked block can put the unit line between the label and value.
          for (let ahead = index + 1; ahead <= index + 2 && ahead < lines.length; ahead += 1) {
            const candidate = lines[ahead].match(/^\s*(\d+(?:\.\d+)?)/);
            if (candidate) {
              match = candidate;
              context = `${line} ${lines[ahead]}`;
              break;
            }
            if (!/^wpm\.?$/i.test(lines[ahead])) break;
          }
        }
        if (!match) continue;
        const value = Number(match[1] || match[0]);
        if (!Number.isFinite(value)) continue;
        found.push({
          kind: mark.kind, label: line.slice(mark.start, mark.end), value, context, source,
        });
      }
    }
    return found;
  }

  // The live /api/v2/stats/summary response is not the guessed shape the old
  // picker looked for. It carries racingStats rows ({ board, played, typed,
  // errs, secs }) and lessonStats rows ({ avgScore, avgAcc, highestScore }).
  // The all-time board gives the average and accuracy with the site's own
  // formulas, and the best lesson score gives the top speed. Returns null when
  // the payload has neither.
  function summaryAccountStats(data) {
    if (!data || typeof data !== 'object') return null;
    const rows = Array.isArray(data.racingStats) ? data.racingStats : [];
    const lessons = Array.isArray(data.lessonStats) ? data.lessonStats : [];
    let board = null;
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const name = String(row.board || '').toLowerCase();
      if (name === 'alltime') { board = row; break; }
      if (!board || Number(row.played) > Number(board.played)) board = row;
    }
    let wpm = 0;
    let accuracy = 0;
    let races = 0;
    if (board) {
      const typed = Number(board.typed);
      const secs = Number(board.secs);
      const errs = Number(board.errs);
      if (typed > 0 && secs > 0) wpm = (typed / 5) / (secs / 60);
      if (typed > 0 && Number.isFinite(errs)) {
        accuracy = Math.max(0, Math.min(100, 100 - (errs / typed) * 100));
      }
      if (Number(board.played) > 0) races = Number(board.played);
    }
    let top = 0;
    for (const lesson of lessons) {
      if (!lesson || typeof lesson !== 'object') continue;
      const best = Number(lesson.highestScore);
      if (Number.isFinite(best) && best > top) top = best;
    }
    if (!(wpm >= 15 && wpm <= 300)) wpm = 0;
    if (!(accuracy >= 50 && accuracy <= 100)) accuracy = 0;
    if (!(top >= 15 && top <= 400)) top = 0;
    if (!wpm && !accuracy && !top) return null;
    return { wpm: wpm || null, accuracy: accuracy || null, top: top || null, races: races || null };
  }

  // The session target must stay inside the account: above its average and
  // under its top minus the same safety margin used by the plan. Without this
  // a 45/62 account could draw 63 from its display band and plan a race at the
  // account's best mark.
  function sessionTargetBounds(average, top) {
    const avg = Number(average) > 0 ? Number(average) : 0;
    const best = Number(top) > 0 ? Number(top) : 0;
    // No average or no top above it: no target. The old beginner floor used to
    // fill this in with 15.
    if (!avg || !best || best <= avg) return { floor: 0, ceiling: 0 };
    const floor = Math.ceil(avg);
    const ceiling = Math.floor(best);
    // The same missing integer. A floor above the ceiling let clamp() return
    // the ceiling, and that number was under the account average.
    if (floor > ceiling) return { floor: 0, ceiling: 0 };
    return { floor, ceiling };
  }

  function clampSessionTarget(value, average, top) {
    const target = Number(value);
    if (!Number.isFinite(target) || target <= 0) return 0;
    const bounds = sessionTargetBounds(average, top);
    if (!bounds.ceiling) return 0;
    return clamp(Math.round(target), bounds.floor, bounds.ceiling);
  }

  // The target that reaches the panel and the engine. A saved band, a climb
  // step or a short-window average may never leave it under the account
  // average it was derived from, and with a known top it also cannot sit under
  // the top share. A 135-average / 230-top account aimed at 76 because a stale
  // 61 band climbed 25% and the panel painted that midpoint; the rule now keeps
  // the account numbers in charge. Whole WPM only.
  function finalTargetFor(average, top) {
    // The account numbers decide; a saved band or a climb step cannot move it.
    return accountTarget(average, top);
  }

  // Why a read cannot be typed against, in words the panel can show. An
  // average with no top, or a top under the average, leaves no safe target.
  function paceReadProblem(average, top) {
    const avg = Number(average);
    const best = Number(top);
    if (!(avg > 0)) return 'the read has no average speed';
    if (!(best > 0)) return 'the read has no top speed';
    if (!(best > avg)) return `top ${wpmInt(best)} is not above the average ${wpmInt(avg)}`;
    return '';
  }

  // A top below the average is corruption, not a ceiling. Trusting one held a
  // 27 average at an 18 target because the top margin sat under the average.
  function usableTop(top, average) {
    const best = Number(top) > 0 ? Number(top) : 0;
    const avg = Number(average) > 0 ? Number(average) : 0;
    if (!best) return 0;
    if (avg > 0 && best < avg) return 0;
    return best;
  }

  // A manual target may go below the account average (that is the point of the
  // override) but still cannot cross the top's safety margin.
  // Keep the painted range under the account top margin too. A manual 60 on a
  // 45/62 account otherwise painted 54-66, above the account's best race.
  function boundRangeToTop(range, top, average = 0) {
    if (!range) return range;
    const avg = Number(average) > 0 ? Number(average) : 0;
    const best = Number(top) > 0 ? Number(top) : 0;
    // A band needs a top; a manual band may exist below the average, but never
    // above the top. Without a top there is no band.
    if (!best || (avg > 0 && best <= avg)) return null;
    const ceiling = Math.floor(best);
    const lower = avg > 0 ? Math.ceil(avg + 1) : 1;
    const min = clamp(Math.round(range.min), lower, Math.max(lower, ceiling));
    const max = clamp(Math.round(range.max), min, Math.max(min, ceiling));
    const center = clamp(Math.round(Number(range.center) || max), min, max);
    return { min, max, center };
  }

  // A manual target is allowed, but only inside the read account: above its
  // average and never above its top. Without a read it is not painted.
  function clampManualTarget(value, top, average = 0) {
    const target = Number(value);
    if (!Number.isFinite(target) || target <= 0) return 0;
    const avg = Number(average) > 0 ? Number(average) : 0;
    const best = Number(top) > 0 ? Number(top) : 0;
    if (!avg || !best || best <= avg) return 0;
    const floor = Math.ceil(avg + 1);
    const ceiling = Math.floor(best);
    if (floor > ceiling) return 0;
    return clamp(Math.round(target), floor, ceiling);
  }

  // One session target: the account formula decides the target, the saved
  // series only supplies a small deterministic offset (at most 3 WPM) so two
  // sessions do not aim at the same integer without leaving the account bounds.
  // The session target is the account formula. A series value or a manual
  // number cannot replace it: both are inputs the account did not produce.
  function sessionTargetFor(average, top) {
    return clampSessionTarget(finalTargetFor(average, top), average, top);
  }

  // The target is fixed when the session starts. A later read may inform the
  // panel, but it cannot move the number the races are typed against.
  function lockedSessionTarget(lock, average, top) {
    const held = Number(lock);
    if (held > 0) return Math.round(held);
    return sessionTargetFor(average, top);
  }

  // A saved target is fixed for the session, unless the account top proves it
  // cannot be typed: a 217 target under a 150 top would put the race above the
  // account's own best. That one case repairs to the formula; the lock holds
  // for every target the account can prove.
  function sessionTargetForLock(lock, average, top) {
    const held = Number(lock) > 0 ? Math.round(Number(lock)) : 0;
    const best = Number(top) > 0 ? Number(top) : 0;
    const avg = Number(average) > 0 ? Number(average) : 0;
    // An old saved target can sit on the old 15% formula. Repair it when the
    // account read proves a different target, not only when it is above top.
    if (held > 0) return repairedSessionTarget(held, avg, best);
    return lockedSessionTarget(held, avg, best);
  }

  // An old install can carry a target from a bad site row (25 for a 216
  // session). The first good read of the session repairs it when it is under
  // the average or more than 5% away from the account formula.
  function repairedSessionTarget(lock, average, top) {
    const held = Number(lock);
    const pair = sessionTargetFor(average, top);
    if (!(pair > 0)) return held > 0 ? Math.round(held) : 0;
    if (!(held > 0)) return pair;
    // The account formula is the target. A saved target cannot keep the old
    // 15% value when the account proves the 85% one.
    return pair;
  }

  // A mid-session read is accepted only when it is close to the first good read
  // of that session: the same account does not jump by 20% between races.
  function readCloseEnough(previous, next, ratio = 0.2) {
    const before = Number(previous);
    const after = Number(next);
    if (!(before > 0) || !(after > 0)) return false;
    const limit = Math.abs(Number(ratio) || 0.2);
    return Math.abs(after - before) <= before * limit;
  }

  // The pace one race may plan. The drift around the target is held to 5%, and
  // the plan can never sit under the account average: a number under it is a
  // bug, not a slow race.
  // One ceiling policy for the planner, the governor and the guard. The plan
  // cap, the trim cap and the tripwire all read this, so the account read cannot
  // set one number while the target needs another.
  function paceCeilingFor(top, floor = 120, max = 300) {
    const low = clamp(wpmInt(floor) || 120, 120, 400);
    const high = Math.max(low, wpmInt(max) || 300);
    const best = Number(top);
    if (!Number.isFinite(best) || best <= 0) return low;
    // The target may sit on the top itself (228/230 plans 230), so the ceiling
    // never lands below the top the account proved. A cap of 223 under a 230
    // target made the panel and the pin disagree, and the race could not reach
    // the number on screen. A share of the top is not a cap: the top itself is.
    return clamp(Math.ceil(best), low, high);
  }

  // The ceiling is the target plus 2% headroom, never above the account top.
  // A 196 target on a 230 top gives 199.92, not 230: the race stays away from
  // the top the account proved. A target at the top (228/230) still gets the
  // top as its cap. A top under the target is a stale read, so the target sets
  // the floor and the race can reach the number on the panel.
  function ceilingForTarget(top, target, floor = 120, max = 300) {
    const low = clamp(wpmInt(floor) || 120, 120, 400);
    const high = Math.max(low, wpmInt(max) || 300);
    const goal = Math.round(Number(target) || 0);
    if (!(goal > 0)) return paceCeilingFor(top, floor, max);
    const best = Number(top);
    const headroom = Math.max(goal + 2, Math.round(goal * 102) / 100);
    const cap = Number.isFinite(best) && best >= goal ? Math.min(best, headroom) : headroom;
    return clamp(cap, goal + 2, high);
  }

  // The cap a session needs to type its target. The old code only raised the
  // ceiling when the account top was already in memory and above the target.
  // A cap restored from an older read (or the 120 default) then stayed under
  // the target: the panel said 217 and the engine planned 118. A cap under the
  // target is never valid. The top sets the cap with the 3% share; when the
  // top is not read yet, the target itself sets it. The cap only rises here:
  // a lower top is handled by the target formula, not by typing under it.
  function ceilingForSession(cap, top, target, floor = 120, max = 300) {
    const current = Math.max(0, wpmInt(cap) || 0);
    const goal = Math.round(Number(target) || 0);
    if (!(goal > 0)) return current;
    return Math.max(current, ceilingForTarget(top, goal, floor, max));
  }

  // The race needs its own headroom even when the saved cap came from an older
  // account read. A cap of 145 under a 217 target plans 143 and the governor
  // holds every key there, no matter what the panel says.
  function raceCeilingFor(cap, target) {
    const current = Math.max(0, wpmInt(cap) || 0);
    const goal = Math.round(Number(target) || 0);
    return goal > 0 ? Math.max(current, goal + 3) : current;
  }

  // The key clock is absolute. The next press is due one interval after the
  // previous due time, not one interval after the previous sleep. The press and
  // the DOM reads cost real time, so a relative sleep added about 30 ms to every
  // key and the race landed far under its target. A debt over two intervals is
  // dropped: a stalled tab must not burst to repay it.
  function nextKeyPlan(lastKeyAt, delay, now = Date.now(), maxDebt = 2) {
    const at = Number(now);
    const gap = Math.max(1, Number(delay) || 1);
    const last = Number(lastKeyAt) > 0 ? Number(lastKeyAt) : at;
    const due = last + gap;
    if (due < at - gap * Math.max(1, Number(maxDebt) || 2)) {
      return { due: at, wait: 0, late: true, reason: 'late' };
    }
    const wait = Math.max(0, due - at);
    return { due, wait, late: false, reason: wait > 0 ? 'scheduled' : 'due' };
  }

  // The saved ceiling keeps the top it came from, so a reload derives the cap
  // again from that account instead of trusting a loose number. The top can be
  // 0 before the first read; that record is ignored on boot, not reused.
  function ceilingRecord(top, cap, at = Date.now()) {
    return {
      top: Math.max(0, Math.round(Number(top) || 0)),
      cap: Math.max(0, Math.round(Number(cap) || 0)),
      at,
    };
  }

  function racePlanFor(target, average, drift, minWpm, cap) {
    const goal = Number(target);
    const avg = Number(average);
    if (!(goal > 0)) return 0;
    // A race plans at the target. The band is -5%/+2%, so a drift or a stale
    // ceiling cannot push the plan toward the account top.
    const low = Math.ceil(goal * 0.95);
    const high = Math.floor(goal * 1.02);
    const floor = Math.max(
      Math.max(1, wpmInt(minWpm) || 15),
      low,
      avg > 0 ? Math.ceil(avg) : 0
    );
    const planned = clamp(Math.round(goal + (Number(drift) || 0)), low, high);
    const ceiling = Math.min(high, Number(cap) > 0 ? Math.max(floor, Math.round(cap)) : high);
    return clamp(Math.max(planned, floor), floor, Math.max(floor, ceiling));
  }

  // The race row is written before `session.races` advances. Once the counter
  // moves, `raceWpm()` points at the next ramp step, so the finish path must
  // calibrate against the target saved on that row.
  // One accuracy model for the engine and the live sample. `accuracy` is a
  // percentage; `correctionMs` is the pause after a wrong key. The engine needs
  // the typing interval that fits an accepted-character budget, the sample needs
  // the accepted time that results from a measured typing interval.
  function mistakeRate(accuracy) {
    return clamp(1 - Number(accuracy) / 100, 0, 0.3);
  }

  function typingMsForAccepted(acceptedMs, accuracy, correctionMs) {
    const mistakes = mistakeRate(accuracy);
    return (Number(acceptedMs) - mistakes * Number(correctionMs)) / (1 + mistakes);
  }

  // Closed-loop delay correction from the site's own result. The site is the
  // only measurement that says whether the interval produced the intended WPM;
  // one race moves at most 30% down and 35% up, and the scale is bounded so a
  // misread result cannot turn the bot into a machine or freeze it.
  function siteDelayScaleStep(current, siteWpm, targetWpm) {
    const now = clamp(Number(current) || 1, 0.65, 2);
    const site = Number(siteWpm);
    const target = Number(targetWpm);
    if (!(site > 0) || !(target > 0)) return now;
    const want = now * (site / target);
    return clamp(clamp(want, now * 0.7, now * 1.35), 0.65, 2);
  }

  function acceptedMsForTyping(typingMs, accuracy, correctionMs) {
    const mistakes = mistakeRate(accuracy);
    return Number(typingMs) * (1 + mistakes) + mistakes * Number(correctionMs);
  }

  function raceTargetFromRow(row, fallback) {
    const saved = Number(row && row.target);
    if (Number.isFinite(saved) && saved > 0) return Math.round(saved);
    return Math.round(Number(fallback) || 0);
  }

  function recoveryPaceFloor(average, top) {
    const avg = Number(average);
    const best = Number(top);
    const minTop = Number(CONFIG.calibration.recoveryTopMin) || 80;
    if (!Number.isFinite(avg) || avg <= 0 || !Number.isFinite(best) || best < minTop) return 0;
    if (best < avg * 1.8) return 0;
    const ratio = Number(CONFIG.calibration.recoveryTopRatio) || 0.48;
    const cap = Number(CONFIG.calibration.recoveryTopCap) || 110;
    const jump = Number(CONFIG.calibration.recoveryTopJumpRatio) || 1.25;
    // The top can recover only a moderate jump above the average. Without this
    // restraint a 50 WPM account would inherit the 110 WPM floor of an account
    // with a much higher top.
    return Math.min(cap, Math.round(best * ratio), Math.round(avg * jump));
  }

  // The average the bot can actually sustain: recent and lifetime, with the
  // top-based target as the center. The manual override is applied before this
  // and is never mixed with automatic calibration.
  function effectivePaceCenter(stats) {
    const values = [
      stats && stats.wpm,
      stats && stats.currentWpm,
      stats && stats.lifetimeWpm,
    ].map(Number).filter((value) => Number.isFinite(value) && value > 0);
    const average = values.length ? Math.max(...values) : 0;
    const top = stats && stats.bestWpm;
    const floor = recoveryPaceFloor(average, top);
    const share = topPaceTarget(top, average);
    return { average, center: Math.round(Math.max(average, floor, share)), floor, top: share };
  }

  // One calibration step: the new center cannot exceed `ratio` times the saved
  // center (25% with `maxStepRatio` 1.25). The manual override skips this cap;
  // it lives here with the rest of the rules so it can be tested without a
  // browser.
  function climbedCenter(previous, center, ratio) {
    const step = Number(ratio);
    const before = Number(previous);
    const next = Number(center);
    if (!Number.isFinite(step) || step <= 1) return next;
    if (!Number.isFinite(before) || before <= 0) return next;
    return Math.min(next, Math.round(before * step));
  }

  // What race `raceNumber` should aim at while the session climbs from the
  // account's average to the target. The curve is smoothstep, so the first
  // races start near the average, the middle races move fastest, and the last
  // ramp race lands exactly on the target. After that the controller holds.
  // One production ramp for the session engine and the full-session test.
  function sessionRampTarget(start, target, races, rampRaces) {
    return paceRampTarget(start, target, Number(races) + 1, rampRaces);
  }

  function paceRampTarget(start, target, raceNumber, rampRaces) {
    const from = Number(start);
    const to = Number(target);
    if (!Number.isFinite(from) || from <= 0 || !Number.isFinite(to) || to <= 0) return 0;
    if (to <= from) return Math.round(to);

    const races = clamp(Math.round(Number(rampRaces) || 1), 1, 20);
    const race = clamp(Math.round(Number(raceNumber) || 1), 1, races);
    const t = races === 1 ? 1 : (race - 1) / (races - 1);
    const eased = t * t * (3 - 2 * t);
    // The first ramp point can round down to the average itself (20.05 read,
    // 20 typed). A typed race under the average is the defect this module
    // exists to stop, so the low bound is the next whole number.
    return clamp(
      Math.round(from + (to - from) * eased),
      Math.ceil(from),
      Math.max(Math.ceil(from), Math.round(to))
    );
  }

  // Per-race drift around the ramp point. Most races stay within ±2 WPM; a
  // short dip is common and an occasional slower race is what a real session
  // looks like. Dips scale with speed so a 57 WPM account does not lose 18 WPM
  // to the same rule that gives a 196 WPM account a bad race.
  function paceDriftFor(base, random = Math.random) {
    const value = Number(base);
    const roll = Number(random());
    const pick = Number(random());
    if (!Number.isFinite(value) || value <= 0 || !Number.isFinite(roll) || !Number.isFinite(pick)) return 0;
    if (roll < 0.03) return -Math.max(3, Math.round(value * (0.10 + pick * 0.06)));
    if (roll < 0.15) return -Math.max(2, Math.round(value * (0.03 + pick * 0.03)));
    return Math.round(pick * 4 - 2);
  }

  // Accuracy band for this account. The center comes from the account's own
  // average plus the last races this browser recorded for it; the spread comes
  // from how much those races disagree. A steady account gets a narrow band, a
  // variable one gets a wider band. The game pays no accuracy bonus below 96%,
  // so that stays the floor unless a custom value says otherwise.
  function accuracyBandFor(value, history = [], options = {}) {
    const floor = clamp(Number(options.floor) || 88, 0, 100);
    const ceiling = clamp(Number(options.ceiling) || 98, floor + 1, 100);
    const samples = (Array.isArray(history) ? history : [])
      .map((item) => Number(item && typeof item === 'object' ? item.acc : item))
      .filter((number) => Number.isFinite(number) && number >= 50 && number <= 100)
      .slice(-10);
    const account = Number(value);
    const hasAccount = Number.isFinite(account) && account >= floor && account <= ceiling;
    if (!samples.length && !hasAccount) return null;

    const recent = samples.length ? samples.reduce((sum, number) => sum + number, 0) / samples.length : null;
    let center = hasAccount ? account : recent;
    if (hasAccount && recent !== null && samples.length >= 3) center = account * 0.6 + recent * 0.4;
    center = clamp(center, floor, ceiling);

    const variance = samples.length
      ? samples.reduce((sum, number) => sum + (number - recent) ** 2, 0) / samples.length
      : 0;
    const spread = clamp(Math.max(0.7, Math.sqrt(variance) * 1.5), 0.7, 2.2);
    let min = clamp(Math.floor(center - spread), floor, ceiling - 1);
    let max = clamp(Math.ceil(center + spread), min + 1, ceiling);
    if (max - min < 2) {
      if (min > floor) min -= 1;
      else if (max < ceiling) max += 1;
    }
    return {
      min,
      max,
      center: Math.round(clamp(center, min, max) * 10) / 10,
      spread: Math.round(spread * 10) / 10,
    };
  }

  // Ten session values inside the band. The pattern is fixed and rotated by a
  // hash of the account ID, so a session is reproducible but two sessions and
  // two accounts do not share one constant accuracy. The offsets cluster on
  // 92-96 with a low tail and the occasional 98, rather than a flat 97.
  function accuracySeriesFor(band, count, seed = 0) {
    const values = [];
    const steps = clamp(Math.round(Number(count) || 10), 1, 50);
    if (!band || !Number.isFinite(band.min) || !Number.isFinite(band.max)) return values;
    const offsets = [0, -1, 1, -2, 2, 0, -1, 0, 1, -3];
    const shift = Math.abs(Math.round(Number(seed) || 0)) % offsets.length;
    const center = clamp(Math.round(Number.isFinite(band.center) ? band.center : (band.min + band.max) / 2), 90, 98);
    for (let index = 0; index < steps; index++) {
      const offset = offsets[(index + shift) % offsets.length];
      values.push(clamp(center + offset, band.min, band.max));
    }
    return values;
  }

  // One integer accuracy offset per race, weighted like a person's history:
  // most races lose one or two points, the low tail is uncommon, and 98 is
  // occasional rather than the norm. Whole integers only.
  function accuracyOffsetFor(roll) {
    const value = clamp(Number(roll), 0, 0.999999);
    // Center 96.5, so this table lands 93-100 with a mean near 97 and most
    // races at 96-99. The low tail is rare and 100 appears often enough to
    // show in a short history.
    if (value < 0.02) return -4;
    if (value < 0.05) return -3;
    if (value < 0.13) return -2;
    if (value < 0.33) return -1;
    if (value < 0.60) return 0;
    if (value < 0.82) return 1;
    if (value < 0.94) return 2;
    if (value < 0.99) return 3;
    return 4;
  }

  function accuracySessionGoal(band, index, seed = 0) {
    const values = accuracySeriesFor(band, 10, seed);
    if (!values.length) return 0;
    const position = clamp(Math.round(Number(index) || 1) - 1, 0, values.length - 1);
    return values[position];
  }

  // Small within-race movement: accuracy is not a flat line even when the
  // target for the race is one number. The wave stays inside the session band.
  function accuracyWave(progress, phase, amplitude = 0.25) {
    const p = clamp(Number(progress) || 0, 0, 1);
    const ph = Number(phase) || 0;
    const amp = clamp(Number(amplitude) || 0, 0, 0.6);
    return Math.round(Math.sin((p * 1.5 + ph) * Math.PI * 2) * amp * 10) / 10;
  }

  function accuracyGoalAt(band, sessionGoal, drift, progress, phase) {
    const goal = Number(sessionGoal);
    if (!band || !Number.isFinite(goal)) return 0;
    const value = goal + (Number(drift) || 0) + accuracyWave(progress, phase);
    return Math.round(clamp(value, band.min, band.max));
  }

  // State saved by the race frame only belongs to the account that wrote it.
  // Without this check a session snapshot from account A could restore A's
  // pace, streak and counters after account B has already signed in.
  function countersBelongToAccount(record, account) {
    if (!record || typeof record !== 'object') return false;
    const saved = String(record.account || '').trim().toLowerCase();
    const current = String(account || '').trim().toLowerCase();
    if (!current) return !saved;
    return Boolean(saved) && saved === current;
  }
