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

  // Session target: a point between the account's own average and top. The top
  // share is the fast-account anchor (85% of 230 is 196), while the gap share
  // keeps a beginner account from being aimed too close to its average (65% of
  // the gap from 45 to 62 is 57). Whatever the formula asks for is clamped
  // above the average and below the top minus a safety margin.
  //
  // The average is not a ceiling. The bot's own slow races drag that average
  // down, so tying the target to it feeds back into itself: each slow race
  // lowers the average, the average lowers the target, and a 230 WPM account
  // ends up racing at 111. The average is only a floor; the top is the proof of
  // what the account can do.
  function topPaceTarget(best, average = 0) {
    const top = Number(best);
    const avg = Number(average) > 0 ? Number(average) : 0;
    const floorTop = wpmInt(CONFIG.calibration.topFloorWpm) || 30;
    if (!Number.isFinite(top) || top < floorTop) return 0;
    const headroom = Number(CONFIG.calibration.topHeadroomRatio) || 1.15;
    if (avg > 0 && top < avg * headroom) return 0;

    const share = clamp(Number(CONFIG.calibration.topShare) || 0.85, 0.5, 1);
    const gapShare = clamp(Number(CONFIG.calibration.gapShare) || 0.65, 0, 1);
    const cap = Math.max(16, wpmInt(CONFIG.wpm.hardCap) - 2);
    const fromTop = Math.round(top * share);
    const fromGap = avg > 0 ? Math.ceil(avg + (top - avg) * gapShare) : 0;
    const requested = Math.max(fromTop, fromGap);
    // Never plan a race on the account's best mark: a 3% margin (at least two
    // WPM) leaves room for the HUD and the game's own rounding.
    const margin = Math.max(2, Math.round(top * 0.03));
    const ceiling = Math.min(cap, top - margin);
    const floor = Math.max(wpmInt(CONFIG.calibration.minWpm) || 15, Math.round(avg));
    return clamp(requested, floor, Math.max(floor, ceiling));
  }

  // The session target must stay inside the account: above its average and
  // under its top minus the same safety margin used by the plan. Without this
  // a 45/62 account could draw 63 from its display band and plan a race at the
  // account's best mark.
  function sessionTargetBounds(average, top) {
    const avg = Number(average) > 0 ? Number(average) : 0;
    const best = Number(top) > 0 ? Number(top) : 0;
    // No average, no target: the beginner floor is a floor for a read person,
    // not a number to paint when the account was not read. The same rule kills
    // the 15 WPM target a 0 profile used to produce.
    if (!avg) return { floor: 0, ceiling: 0 };
    const cap = Math.max(16, wpmInt(CONFIG.wpm.hardCap) - 2);
    const margin = best > 0 ? Math.max(2, Math.round(best * 0.03)) : 0;
    // The average is the floor on every path. The usual floor is one WPM above
    // it, but when the top margin or the hard cap sits below that, the floor
    // drops to the average itself and the ceiling rises to meet it. The target
    // never lands under the average: 228/230 plans 228, not 221.
    const wanted = avg > 0 ? Math.ceil(avg) + 1 : 0;
    const headroom = best > 0 ? Math.min(cap, best - margin) : cap;
    const floor = Math.max(
      wpmInt(CONFIG.calibration.minWpm) || 15,
      avg > 0 ? (wanted <= headroom ? wanted : Math.ceil(avg)) : 0
    );
    return { floor, ceiling: Math.max(floor, headroom) };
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
  function finalTargetFor(target, average, top) {
    const avg = Number(average) > 0 ? Number(average) : 0;
    const best = Number(top) > 0 ? Number(top) : 0;
    // No average, no target: a saved band or a climb step may not manufacture
    // one from the beginner floor.
    if (!avg) return 0;
    const bounds = sessionTargetBounds(avg, best);
    // The account target may sit exactly on the average; the +1 in
    // sessionTargetBounds only applies to a race drawn between average and top.
    const floor = Math.max(wpmInt(CONFIG.calibration.minWpm) || 15, Math.ceil(avg));
    const wanted = Math.max(
      Number(target) || 0,
      avg > 0 ? Math.ceil(avg) : 0,
      topPaceTarget(best, avg)
    );
    return clamp(Math.round(wanted), Math.min(floor, bounds.ceiling), bounds.ceiling);
  }

  // A read that collapses far below the last accepted average for the same
  // account is corruption, not progress: a 135 WPM average does not become 27
  // between two races. The threshold is the one the owner asked for.
  function suspiciousAverage(average, knownAverage) {
    const read = Number(average) > 0 ? Number(average) : 0;
    const known = Number(knownAverage) > 0 ? Number(knownAverage) : 0;
    return read > 0 && known > 0 && read < known * 0.7;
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

  // One decision for startup and for every account read: the target the
  // account numbers allow, the band it needs, and whether a saved band may be
  // re-based at once. A rise follows the account; a drop keeps the ratchet
  // that stops one slow read from rewriting the history.
  function calibrationStep(target, previousCenter, average, top) {
    const wanted = finalTargetFor(target, average, top);
    const previous = Number(previousCenter) || 0;
    return {
      target: wanted,
      allowLower: !previous || wanted > previous,
    };
  }

  // A manual target may go below the account average (that is the point of the
  // override) but still cannot cross the top's safety margin.
  // Keep the painted range under the account top margin too. A manual 60 on a
  // 45/62 account otherwise painted 54-66, above the account's best race.
  function boundRangeToTop(range, top, average = 0) {
    if (!range) return range;
    const ceiling = clampManualTarget(
      Math.max(16, wpmInt(CONFIG.wpm.hardCap) - 1),
      top
    );
    const lower = Number(average) > 0 ? Math.ceil(Number(average)) : 0;
    if (!ceiling || (range.max <= ceiling && range.min >= lower)) return range;
    // A saved manual range can sit entirely above the new top (113-120 after
    // signing into a 45/62 account). Clamp both bounds, not just the maximum.
    // The automatic path also never drops under the average: when that leaves
    // no room, the band collapses on the average.
    let min = Math.min(range.min, ceiling);
    let max = Math.min(range.max, ceiling);
    if (max < min) max = min;
    let center = clamp(Number(range.center) || max, min, max);
    // The average is the floor of the centre, not of the band's minimum: a
    // 114-126 band around a 120 target is valid. Only when the top clamp cuts
    // the centre under the average does the band collapse on the average.
    if (lower && center < lower) {
      min = lower;
      max = lower;
      center = lower;
    }
    return { min, max, center };
  }

  function clampManualTarget(value, top) {
    const target = Number(value);
    if (!Number.isFinite(target) || target <= 0) return 0;
    const best = Number(top) > 0 ? Number(top) : 0;
    const cap = Math.max(16, wpmInt(CONFIG.wpm.hardCap) - 2);
    const margin = best > 0 ? Math.max(2, Math.round(best * 0.03)) : 0;
    const floor = wpmInt(CONFIG.calibration.minWpm) || 15;
    const ceiling = best > 0 ? Math.min(cap, best - margin) : cap;
    return clamp(Math.round(target), floor, Math.max(floor, ceiling));
  }

  // One session target: the account formula decides the target, the saved
  // series only supplies a small deterministic offset (at most 3 WPM) so two
  // sessions do not aim at the same integer without leaving the account bounds.
  function sessionTargetFor(seriesTarget, average, top, reference = 0, manualTarget = 0) {
    const manual = Number(manualTarget);
    if (Number.isFinite(manual) && manual > 0) {
      return clampManualTarget(manual, top);
    }
    const bounds = sessionTargetBounds(average, top);
    const base = topPaceTarget(top, average);
    const anchor = Number(reference) > 0 ? Number(reference) : (base || 0);
    const series = Number(seriesTarget) > 0 ? Math.round(Number(seriesTarget)) : 0;
    const offset = series && anchor ? clamp(series - Math.round(anchor), -3, 3) : 0;
    const preferred = (base || anchor || series) + (series ? offset : 0);
    return clamp(Math.round(preferred), bounds.floor, bounds.ceiling);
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
    return clamp(Math.round(from + (to - from) * eased), Math.round(from), Math.round(to));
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
    if (value < 0.06) return -4;
    if (value < 0.18) return -2;
    if (value < 0.54) return -1;
    if (value < 0.78) return 0;
    if (value < 0.94) return 1;
    if (value < 0.96) return 2;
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
