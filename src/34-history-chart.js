  /* ==========================================================================
   * 3c. RACE HISTORY CHART
   * ========================================================================== */
  // Geometry for the flat WPM-versus-target chart in the LOG view. The panel
  // draws it; this function stays pure so the unit test can check the scale and
  // the points without a browser.
  // A saved row without a WPM is not a zero: Number(null) and Number('') are 0,
  // so the chart drew a 0 wpm race and the table counted it as a miss.
  function historyWpmNumber(row) {
    if (!row) return null;
    const raw = row.wpm;
    if (raw === null || raw === undefined || typeof raw === 'boolean' || typeof raw === 'object') return null;
    if (typeof raw === 'string' && raw.trim() === '') return null;
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? value : null;
  }

  // Seconds of one saved race, from the measured start and finish stamps.
  // Older rows without a real duration return null instead of a fake zero.
  function raceSeconds(row) {
    if (!row) return null;
    const ms = Number(row.ms);
    if (!Number.isFinite(ms) || ms <= 0) return null;
    return Math.round(ms / 100) / 10;
  }

  // One compact line for the last saved race: speed, accuracy, misses and
  // duration. Only fields the race actually stored are printed.
  function lastRaceReport(rows) {
    if (!Array.isArray(rows) || !rows.length) return { row: null, text: '', parts: [] };
    const row = rows[rows.length - 1];
    const wpm = historyWpmNumber(row);
    if (!row || wpm === null) return { row: null, text: '', parts: [] };
    const parts = [`${Math.round(wpm)} wpm`];
    const acc = Number(row.acc);
    if (Number.isFinite(acc)) parts.push(`${Math.round(acc)}% acc`);
    const errors = Number(row.errors);
    if (row.errors !== null && row.errors !== undefined && row.errors !== '' && Number.isFinite(errors)) {
      const misses = Math.max(0, Math.round(errors));
      parts.push(`${misses} miss${misses === 1 ? '' : 'es'}`);
    }
    const seconds = raceSeconds(row);
    if (seconds !== null) parts.push(`${seconds.toFixed(1)} s`);
    const target = Number(row.target);
    if (Number.isFinite(target) && target > 0) {
      const delta = Math.round(wpm - target);
      parts.push(`${delta >= 0 ? '+' : ''}${delta} vs target`);
    }
    return { row, text: `last race · ${parts.join(' · ')}`, parts };
  }

  function historyChartSeries(rows, width = 420, height = 104, pad = 10) {
    const list = (Array.isArray(rows) ? rows : [])
      .filter(historyWpmNumber)
      .slice(-Math.min(CONFIG.historySize, 10));
    const w = Math.max(120, Number(width) || 420);
    const h = Math.max(40, Number(height) || 104);
    const p = Math.max(4, Math.min(24, Number(pad) || 10));

    if (!list.length) {
      return { rows: 0, min: 0, max: 0, wpm: [], target: [], wpmPath: '', targetPath: '' };
    }

    const values = [];
    for (const row of list) {
      values.push(historyWpmNumber(row));
      if (Number.isFinite(Number(row.target)) && Number(row.target) > 0) {
        values.push(Number(row.target));
      }
    }
    let min = Math.floor(Math.min(...values) - 4);
    let max = Math.ceil(Math.max(...values) + 4);
    if (max - min < 8) {
      const middle = (min + max) / 2;
      min = Math.floor(middle - 4);
      max = Math.ceil(middle + 4);
    }
    const span = max - min || 1;
    const xAt = (index) => p + (list.length === 1
      ? (w - p * 2) / 2
      : (index * (w - p * 2)) / (list.length - 1));
    const yAt = (value) => h - p - ((Number(value) - min) / span) * (h - p * 2);
    const path = (key) => {
      let out = '';
      let open = false;
      list.forEach((row, index) => {
        const value = Number(row[key]);
        if (!Number.isFinite(value) || (key === 'target' && value <= 0)) { open = false; return; }
        out += `${open ? 'L' : 'M'}${xAt(index).toFixed(1)} ${yAt(value).toFixed(1)} `;
        open = true;
      });
      return out.trim();
    };
    return {
      rows: list.length,
      min,
      max,
      wpm: list.map((row, index) => ({
        x: xAt(index), y: yAt(historyWpmNumber(row)), value: historyWpmNumber(row),
      })),
      target: list.map((row, index) => ({
        x: xAt(index),
        y: Number(row.target) > 0 ? yAt(row.target) : null,
        value: Number(row.target),
      })),
      wpmPath: path('wpm'),
      targetPath: path('target'),
    };
  }

  // Last-ten form strip for the Live view: one bar per saved race and a dashed
  // line across the race targets. Pure geometry, so the unit test can check the
  // scale and the classes without a browser. A bar is green when the race
  // landed within +-2 wpm of its target, amber above it and red below it.
  function formStripFrom(rows, width = 300, height = 44, pad = 3, limit = 10) {
    const list = (Array.isArray(rows) ? rows : [])
      .filter((row) => row && Number.isFinite(Number(row.wpm)) && Number(row.wpm) > 0)
      .slice(-Math.max(2, Math.min(20, Math.round(Number(limit) || 10))));
    const empty = { rows: 0, bars: [], targetPath: '', min: 0, max: 0, avg: 0, on: 0, text: '' };
    if (list.length < 2) return empty;

    const values = [];
    for (const row of list) {
      values.push(Number(row.wpm));
      if (Number(row.target) > 0) values.push(Number(row.target));
    }
    let min = Math.floor(Math.min(...values) - 3);
    let max = Math.ceil(Math.max(...values) + 3);
    if (max - min < 6) {
      const middle = (min + max) / 2;
      min = Math.floor(middle - 3);
      max = Math.ceil(middle + 3);
    }
    const w = Math.max(80, Number(width) || 300);
    const h = Math.max(24, Number(height) || 44);
    const p = Math.max(2, Math.min(12, Number(pad) || 3));
    const span = max - min || 1;
    const gap = list.length > 6 ? 1.5 : 2;
    const barW = Math.max(2, (w - p * 2 - gap * (list.length - 1)) / list.length);
    const xAt = (index) => p + index * (barW + gap);
    const yAt = (value) => h - p - ((Number(value) - min) / span) * (h - p * 2);
    const base = h - p;
    const bars = list.map((row, index) => {
      const wpm = Number(row.wpm);
      const target = Number(row.target) > 0 ? Number(row.target) : null;
      const y = yAt(wpm);
      const diff = target === null ? null : wpm - target;
      return {
        x: xAt(index),
        y,
        w: barW,
        h: Math.max(1, base - y),
        value: wpm,
        target,
        state: diff === null ? 'plain' : Math.abs(diff) <= 2 ? 'on' : diff < 0 ? 'below' : 'above',
      };
    });
    const targetPath = list.map((row, index) => {
      const target = Number(row.target);
      if (!(target > 0)) return null;
      return `${(xAt(index) + barW / 2).toFixed(1)},${yAt(target).toFixed(1)}`;
    }).filter(Boolean).join(' ');
    const avg = Math.round(list.reduce((sum, row) => sum + Number(row.wpm), 0) / list.length);
    const on = bars.filter((bar) => bar.state === 'on').length;
    return {
      rows: list.length,
      bars,
      targetPath,
      min,
      max,
      avg,
      on,
      // The count is races within 2 wpm of their target, not exact hits. The
      // line sits under the target-run card, so it must name its own rule.
      text: `last ${list.length} races · avg ${avg} wpm · ${on} within 2 wpm`,
    };
  }

  // Average WPM of the last five measured races against the five before them.
  // A missing WPM is not a zero, so it never enters either average.
  function historyWpmTrend(rows) {
    const list = (Array.isArray(rows) ? rows : [])
      .filter((row) => row && row.wpm !== null && row.wpm !== undefined && row.wpm !== ''
        && Number.isFinite(Number(row.wpm)));
    const recent = list.slice(-5);
    if (recent.length < 2) return { races: recent.length, avg: 0, delta: null, text: '' };
    const mean = (items) => items.reduce((sum, row) => sum + Number(row.wpm), 0) / items.length;
    const avg = mean(recent);
    const older = list.slice(-10, -5);
    const delta = older.length >= 2 ? avg - mean(older) : null;
    const text = `${recent.length}-race avg ${Math.round(avg)} wpm`
      + (delta === null ? '' : ` · ${delta >= 0 ? '+' : ''}${Math.round(delta)} vs prior`);
    return { races: recent.length, avg, delta, text };
  }

  // A one-race line is a single M point, and a stroke with no segment paints
  // nothing. The panel draws this dot so the first measured race is visible.
  function historyChartDots(series, radius = 2.5) {
    const points = series && Array.isArray(series.wpm) ? series.wpm : [];
    if (points.length !== 1) return [];
    return [{ x: points[0].x, y: points[0].y, r: Math.max(1, Number(radius) || 2.5) }];
  }

  // The last five races as numbers: real WPM, target, gap and status. The
  // chart shows the shape; this table answers "which race missed, and by how
  // much?" without opening a tooltip. Newest first, missing targets skipped.
  function historyRaceCompare(rows, limit = 5) {
    const cap = Math.max(1, Math.min(10, Math.round(Number(limit) || 5)));
    const list = (Array.isArray(rows) ? rows : [])
      .filter((row) => historyWpmNumber(row) !== null
        && Number.isFinite(Number(row.target)) && Number(row.target) > 0)
      .slice(-cap)
      .reverse();
    return list.map((row) => {
      const wpm = Math.round(historyWpmNumber(row));
      const target = Math.round(Number(row.target));
      const delta = wpm - target;
      const pct = (delta / target) * 100;
      return {
        at: Number(row.at) || 0,
        wpm,
        target,
        delta,
        state: Math.abs(pct) <= 2 ? 'on' : pct < 0 ? 'below' : 'above',
        text: `${wpm} / ${target} wpm · ${delta > 0 ? '+' : ''}${delta}`,
      };
    });
  }

  // Share of the last ten measured races that landed inside -5%/+2% of their
  // own target. Rows without WPM or a target stay out. An empty list has no
  // line, because a zero would claim ten misses that were never measured.
  function historyHitRate(rows, limit = 10) {
    const cap = Math.max(1, Math.min(10, Math.round(Number(limit) || 10)));
    const list = (Array.isArray(rows) ? rows : [])
      .filter((row) => historyWpmNumber(row) !== null
        && Number.isFinite(Number(row.target)) && Number(row.target) > 0)
      .slice(-cap);
    if (!list.length) return { races: 0, hits: 0, rate: null, text: '' };
    const hits = list.filter((row) => {
      const pct = ((historyWpmNumber(row) - Number(row.target)) / Number(row.target)) * 100;
      return pct >= -5 && pct <= 2;
    }).length;
    const rate = Math.round((hits / list.length) * 100);
    return { races: list.length, hits, rate, text: `target hit rate ${rate}% · ${hits}/${list.length}` };
  }

  // How far the last races sit from their median WPM. A low swing means the
  // pace repeats; a high swing means the races jump around. Three races are
  // the minimum: two values always look steady. Races without WPM stay out.
  function historySwing(rows, limit = 10) {
    const cap = Math.max(3, Math.min(CONFIG.historySize, Math.round(Number(limit) || 10)));
    const values = (Array.isArray(rows) ? rows : [])
      .filter((row) => row && Number.isFinite(Number(row.wpm)) && Number(row.wpm) > 0)
      .slice(-cap)
      .map((row) => Number(row.wpm));
    if (values.length < 3) return { races: values.length, swing: null, text: '' };
    const ordered = values.slice().sort((a, b) => a - b);
    const middle = Math.floor(ordered.length / 2);
    const median = ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2;
    const spread = values.reduce((sum, value) => sum + Math.abs(value - median), 0) / values.length;
    const swing = Math.round(spread);
    return { races: values.length, swing, text: `swing ±${swing} wpm` };
  }

  // The win streak at the end of the saved history. A missing place is not a
  // loss and not a win: it breaks the current run until the result arrives.
  // The best run scans the same rows, so a reload keeps the honest number.
  function historyWinStreak(rows) {
    const list = (Array.isArray(rows) ? rows : [])
      .filter((row) => row && typeof row === 'object')
      .slice(-CONFIG.historySize);
    let current = 0;
    let best = 0;
    let run = 0;
    let known = 0;
    for (const row of list) {
      const place = Number(row.place);
      if (!Number.isFinite(place) || place <= 0) {
        run = 0;
        continue;
      }
      known += 1;
      if (place === 1) {
        run += 1;
        best = Math.max(best, run);
      } else {
        run = 0;
      }
    }
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const place = Number(list[i].place);
      if (!Number.isFinite(place) || place !== 1) break;
      current += 1;
    }
    if (!known) return { races: 0, current: 0, best: 0, text: '' };
    const text = current
      ? `win streak ${current} · best ${best}`
      : `no win streak · best ${best}`;
    return { races: known, current, best, text };
  }

  // One line above the chart: how many races met their own target, how many
  // missed, and the average gap. A race is on target within 2%, the same band
  // the row uses. Races without a target stay out of the sample.
  function historyTargetSummary(rows) {
    const list = (Array.isArray(rows) ? rows : [])
      // Number(null) and Number('') are 0, so a race with no WPM used to pass
      // this filter and land as a huge below-target miss.
      .filter((row) => row && historyWpmNumber(row) !== null
        && Number.isFinite(Number(row.target)) && Number(row.target) > 0)
      .slice(-Math.min(CONFIG.historySize, 10));
    if (!list.length) {
      return { races: 0, onTarget: 0, below: 0, above: 0, avgDelta: 0, worstMiss: 0, streak: 0, bestStreak: 0, placed: 0, podium: 0, text: 'no target data' };
    }
    let onTarget = 0;
    let below = 0;
    let above = 0;
    let sum = 0;
    let worstMiss = 0;
    let streak = 0;
    let bestStreak = 0;
    let placed = 0;
    let podium = 0;
    let placeSum = 0;
    for (const row of list) {
      const delta = historyWpmNumber(row) - Number(row.target);
      const pct = (delta / Number(row.target)) * 100;
      const place = Number(row.place);
      if (Number.isFinite(place) && place > 0) {
        placed += 1;
        placeSum += place;
        if (place <= 3) podium += 1;
      }
      if (Math.abs(pct) <= 2) {
        onTarget += 1;
        streak += 1;
        bestStreak = Math.max(bestStreak, streak);
      } else {
        streak = 0;
      }
      if (pct < -2) below += 1;
      if (pct > 2) above += 1;
      sum += delta;
      if (delta < worstMiss) worstMiss = delta;
    }
    const avgDelta = Math.round(sum / list.length);
    const avgPlace = placed ? Math.round((placeSum / placed) * 10) / 10 : null;
    const sign = (value) => (value > 0 ? '+' : '');
    return {
      races: list.length,
      onTarget,
      below,
      above,
      avgDelta,
      worstMiss: Math.round(worstMiss),
      streak,
      bestStreak,
      placed,
      podium,
      avgPlace,
      text: `${onTarget}/${list.length} on target · ${below} below · avg ${sign(avgDelta)}${avgDelta} wpm · worst ${sign(worstMiss)}${Math.round(worstMiss)} · streak ${streak} · best ${bestStreak}`
        + (placed ? ` · top-3 ${podium}/${placed} · avg place ${avgPlace}` : ''),
    };
  }

  // Seven-day recap: one flat line for the LOG card and the clipboard. It adds
  // the day summaries (races, XP, cash, measured race time) and the saved race
  // rows (average WPM, accuracy and target hits) of the last seven local days.
  // Days outside the window and rows without a real WPM stay out; a week with
  // nothing measured has no line instead of a line of zeros.
  function weekRecap(days, rows, at = Date.now()) {
    const pad = (value) => String(value).padStart(2, '0');
    const keyOf = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    const end = new Date(at);
    end.setHours(0, 0, 0, 0);
    const endKey = keyOf(end);
    const startKey = keyOf(new Date(end.getTime() - 6 * 86400e3));
    const startMs = new Date(end.getTime() - 6 * 86400e3).getTime();

    const weekDays = (Array.isArray(days) ? days : [])
      .filter((day) => day && /^\d{4}-\d{2}-\d{2}$/.test(String(day.date || ''))
        && day.date >= startKey && day.date <= endKey);

    let races = 0;
    let xp = 0;
    let cash = 0;
    let raceMs = 0;
    let boxes = 0;
    let dq = 0;
    let activeDays = 0;
    let best = 0;
    let bestDay = '';
    for (const day of weekDays) {
      const dayRaces = Math.max(0, Number(day.races) || 0);
      races += dayRaces;
      if (dayRaces > 0) {
        activeDays += 1;
        const dayBest = Number(day.best);
        if (Number.isFinite(dayBest) && dayBest > best) {
          best = dayBest;
          bestDay = day.date;
        }
      }
      xp += Math.max(0, Number(day.xp) || 0);
      cash += Math.max(0, Number(day.cash) || 0);
      raceMs += Math.max(0, Number(day.raceMs) || 0);
      boxes += Math.max(0, Number(day.boxes) || 0);
      dq += Math.max(0, Number(day.dq) || 0);
    }

    // Race rows: the same window, only rows with a real WPM. The hit band is
    // the one the Last 10 races card uses (-5% to +2% of the race target).
    let counted = 0;
    let onTarget = 0;
    let sumWpm = 0;
    let wpmCount = 0;
    let sumAcc = 0;
    let accCount = 0;
    for (const row of Array.isArray(rows) ? rows : []) {
      const time = row && Number(row.at);
      if (!Number.isFinite(time) || time < startMs || time > at) continue;
      const wpm = historyWpmNumber(row);
      if (wpm === null) continue;
      sumWpm += wpm;
      wpmCount += 1;
      const acc = Number(row.acc);
      if (Number.isFinite(acc) && acc > 0) {
        sumAcc += acc;
        accCount += 1;
      }
      const target = Number(row.target);
      if (Number.isFinite(target) && target > 0) {
        counted += 1;
        const pct = ((wpm - target) / target) * 100;
        if (pct >= -5 && pct <= 2) onTarget += 1;
      }
    }
    const avgWpm = wpmCount ? Math.round(sumWpm / wpmCount) : null;
    const avgAcc = accCount ? Math.round(sumAcc / accCount) : null;

    const parts = [];
    if (races > 0) {
      parts.push(`${races} race${races === 1 ? '' : 's'}`);
      parts.push(`${activeDays} active day${activeDays === 1 ? '' : 's'}`);
    }
    if (avgWpm !== null) parts.push(`${avgWpm} wpm avg`);
    if (avgAcc !== null) parts.push(`${avgAcc}% acc`);
    if (counted > 0) parts.push(`${onTarget}/${counted} on target`);
    if (xp > 0) parts.push(`${Math.round(xp).toLocaleString('en-US')} XP`);
    if (cash > 0) parts.push(`$${Math.round(cash).toLocaleString('en-US')}`);
    if (raceMs >= 60000) {
      const minutes = Math.round(raceMs / 60000);
      parts.push(minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m raced` : `${minutes}m raced`);
    }
    if (boxes > 0) parts.push(`${boxes} box${boxes === 1 ? '' : 'es'}`);
    if (dq > 0) parts.push(`${dq} DQ`);
    if (best > 0) parts.push(`best ${Math.round(best)} wpm${bestDay ? ` (${bestDay.slice(5)})` : ''}`);

    return {
      races,
      activeDays,
      xp: Math.round(xp),
      cash: Math.round(cash),
      raceMs,
      boxes,
      dq,
      avgWpm,
      avgAcc,
      onTarget,
      counted,
      best: best > 0 ? Math.round(best) : null,
      bestDay: bestDay || null,
      text: parts.length ? `week · ${parts.join(' · ')}` : '',
    };
  }

  // All-time personal records from the saved races and day counters: the
  // fastest race (WPM), the cleanest race (accuracy), the longest streak of
  // local days with at least one race and the shortest measured race. Every
  // field is null when no saved row proves it, so the line never invents a
  // record over an empty history.
  function personalRecords(rows, days, at = Date.now()) {
    const list = Array.isArray(rows) ? rows : [];
    let bestWpm = null;
    let bestAcc = null;
    let fastestMs = null;
    let measured = 0;
    for (const row of list) {
      if (!row) continue;
      const wpm = historyWpmNumber(row);
      if (wpm === null) continue;
      measured += 1;
      if (bestWpm === null || wpm > bestWpm) bestWpm = Math.round(wpm);
      const acc = Number(row.acc);
      if (Number.isFinite(acc) && acc > 0 && acc <= 100 && (bestAcc === null || acc > bestAcc)) bestAcc = Math.round(acc * 10) / 10;
      const ms = Number(row.ms);
      if (Number.isFinite(ms) && ms >= 5000 && ms <= 3600000 && (fastestMs === null || ms < fastestMs)) fastestMs = Math.round(ms);
    }

    // Streak over the saved day counters, ending today or yesterday so an
    // unfinished day never breaks a run that is still alive.
    const pad = (value) => String(value).padStart(2, '0');
    const keyOf = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    const active = new Set();
    for (const day of Array.isArray(days) ? days : []) {
      if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(String(day.date || ''))) continue;
      if ((Number(day.races) || 0) > 0) active.add(day.date);
    }
    const end = new Date(at);
    end.setHours(0, 0, 0, 0);
    let cursor = new Date(end.getTime());
    if (!active.has(keyOf(cursor))) cursor = new Date(cursor.getTime() - 86400e3);
    let streak = 0;
    while (active.has(keyOf(cursor))) {
      streak += 1;
      cursor = new Date(cursor.getTime() - 86400e3);
    }

    const parts = [];
    if (measured > 0) {
      parts.push(`${measured} race${measured === 1 ? '' : 's'}`);
      if (bestWpm !== null) parts.push(`best ${bestWpm} wpm`);
      if (bestAcc !== null) parts.push(`best ${bestAcc}% acc`);
      if (fastestMs !== null) parts.push(`fastest ${Math.round(fastestMs / 1000)} s`);
    }
    if (streak > 0) parts.push(`streak ${streak} day${streak === 1 ? '' : 's'}`);
    return {
      races: measured,
      bestWpm,
      bestAcc,
      fastestMs,
      streak,
      text: parts.length ? `records · ${parts.join(' · ')}` : '',
    };
  }

  // Busiest hour and best day-of-week from the saved races: the local clock
  // hour with the most measured races (and its average WPM) and the weekday
  // (Mon..Sun) with the most races and the highest average WPM. Only rows with
  // a real timestamp and a measured WPM count; an hour or weekday needs at
  // least two races to be named, so one lucky race is never "best".
  function historyClock(rows) {
    const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const list = Array.isArray(rows) ? rows : [];
    const hours = new Array(24).fill(0);
    const hourWpm = new Array(24).fill(0);
    const days = new Array(7).fill(0);
    const dayWpm = new Array(7).fill(0);
    let measured = 0;
    let undated = 0;
    let fastest = null;
    for (const row of list) {
      if (!row) continue;
      const wpm = historyWpmNumber(row);
      if (wpm === null) continue;
      measured += 1;
      const at = Number(row.at);
      if (!Number.isFinite(at) || at <= 0 || at > 4102444800000) { undated += 1; continue; }
      const date = new Date(at);
      const hour = date.getHours();
      const dow = (date.getDay() + 6) % 7; // Mon = 0 .. Sun = 6
      hours[hour] += 1;
      hourWpm[hour] += wpm;
      days[dow] += 1;
      dayWpm[dow] += wpm;
      if (fastest === null || wpm > fastest) fastest = Math.round(wpm);
    }
    let peakHour = -1;
    let peakHourCount = 0;
    let bestDay = -1;
    let bestDayCount = 0;
    let topDayAvg = -1;
    let topDay = -1;
    let topDayCount = 0;
    for (let i = 0; i < 24; i += 1) {
      if (hours[i] > peakHourCount) { peakHourCount = hours[i]; peakHour = i; }
    }
    for (let i = 0; i < 7; i += 1) {
      if (days[i] > bestDayCount) { bestDayCount = days[i]; bestDay = i; }
      const avg = days[i] ? dayWpm[i] / days[i] : 0;
      if (days[i] >= 2 && (avg > topDayAvg || (avg === topDayAvg && days[i] > topDayCount))) {
        topDayAvg = avg; topDay = i; topDayCount = days[i];
      }
    }
    const dated = measured - undated;
    // A weekday needs at least two dated races to be named as the busiest or
    // the fastest: one race says nothing about a day of the week.
    const bestWeekday = bestDay >= 0 && bestDayCount >= 2 ? DAYS[bestDay] : '';
    const fastestWeekday = topDay >= 0 ? DAYS[topDay] : '';
    const hourLabel = peakHour >= 0 && peakHourCount >= 2
      ? `${String(peakHour).padStart(2, '0')}:00-${String((peakHour + 1) % 24).padStart(2, '0')}:00`
      : '';
    const parts = [];
    if (dated > 0) {
      parts.push(`${dated} race${dated === 1 ? '' : 's'}`);
      if (hourLabel) parts.push(`busiest ${hourLabel} (${peakHourCount})`);
      if (bestWeekday) parts.push(`most on ${bestWeekday} (${bestDayCount})`);
      if (fastestWeekday) parts.push(`fastest ${fastestWeekday} ${Math.round(topDayAvg)} wpm`);
    }
    return {
      measured,
      dated,
      undated,
      hours,
      days,
      peakHour,
      peakHourCount,
      peakHourAvg: peakHourCount ? Math.round(hourWpm[peakHour] / peakHourCount) : null,
      bestDay,
      bestDayCount,
      bestWeekday,
      fastestWeekday,
      fastestWeekdayAvg: topDay >= 0 ? Math.round(topDayAvg) : null,
      fastest,
      text: parts.length ? `clock · ${parts.join(' · ')}` : '',
    };
  }

  // Active-days line: how many of the last seven local days (today included)
  // had at least one measured race, the longest run of such days in a row, and
  // the most recent active day. From the dated race rows only; a race with no
  // real timestamp or no measured WPM is not counted. An empty history prints
  // nothing instead of a row of zeros.
  function historyDays(rows, at = Date.now()) {
    const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const pad = (value) => String(value).padStart(2, '0');
    const keyOf = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    const end = new Date(Number.isFinite(Number(at)) ? Number(at) : Date.now());
    end.setHours(0, 0, 0, 0);
    const keys = [];
    for (let i = 0; i < 7; i += 1) keys.push(keyOf(new Date(end.getTime() - i * 86400e3)));
    const window = new Set(keys);
    const active = new Set();
    let measured = 0;
    let dated = 0;
    const list = Array.isArray(rows) ? rows : [];
    for (const row of list) {
      if (!row) continue;
      const wpm = historyWpmNumber(row);
      if (wpm === null) continue;
      measured += 1;
      const stamp = Number(row.at);
      if (!Number.isFinite(stamp) || stamp <= 0 || stamp > 4102444800000) continue;
      dated += 1;
      const key = keyOf(new Date(stamp));
      if (window.has(key)) active.add(key);
    }
    let days = 0;
    for (const key of keys) if (active.has(key)) days += 1;
    let streak = 0;
    let best = 0;
    // Oldest to newest so a streak reads in calendar order.
    for (let i = 6; i >= 0; i -= 1) {
      if (active.has(keys[i])) { streak += 1; if (streak > best) best = streak; } else streak = 0;
    }
    let lastKey = '';
    for (const key of keys) if (active.has(key) && !lastKey) lastKey = key;
    let lastLabel = '';
    if (lastKey) {
      const [y, m, d] = lastKey.split('-').map(Number);
      const date = new Date(y, m - 1, d);
      lastLabel = `${DAYS[(date.getDay() + 6) % 7]} ${d} ${MONTHS[m - 1]}`;
    }
    const parts = [];
    if (dated > 0) {
      parts.push(`${days}/7 days`);
      parts.push(`best streak ${best}`);
      if (lastLabel) parts.push(`last ${lastLabel}`);
    }
    return {
      measured,
      dated,
      days,
      streak: best,
      lastDay: lastKey,
      lastLabel,
      activeKeys: keys.filter((key) => active.has(key)).sort(),
      text: parts.length ? `days · ${parts.join(' · ')}` : '',
    };
  }

  // Next milestone line: how many measured races remain to the next round
  // count (10, 25, 50, 100 ...) and how many WPM remain to the next ten-WPM
  // band of the all-time average. From the saved races with a real WPM only;
  // an empty history prints nothing instead of a row of zeros.
  function historyMilestone(rows) {
    const list = (Array.isArray(rows) ? rows : []).filter((row) => row && historyWpmNumber(row) !== null);
    const empty = {
      races: 0, avg: null, nextRaces: null, racesLeft: null, nextWpm: null, wpmLeft: null, text: '',
    };
    if (!list.length) return empty;
    const MARKS = [10, 25, 50, 100, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 5000, 7500, 10000];
    const nextRaces = MARKS.find((mark) => mark > list.length) || null;
    const sum = list.reduce((total, row) => total + historyWpmNumber(row), 0);
    const avg = Math.round(sum / list.length);
    const nextWpm = (Math.floor(sum / list.length / 10) + 1) * 10;
    const racesLeft = nextRaces ? nextRaces - list.length : null;
    const wpmLeft = nextWpm - avg;
    const parts = [];
    if (racesLeft) parts.push(`${racesLeft} race${racesLeft === 1 ? '' : 's'} to ${nextRaces}`);
    if (wpmLeft > 0) parts.push(`${wpmLeft} wpm to ${nextWpm} avg`);
    return {
      races: list.length,
      avg,
      nextRaces,
      racesLeft,
      nextWpm,
      wpmLeft,
      text: parts.length ? `next · ${parts.join(' · ')}` : '',
    };
  }

  // Errors in the saved races: the average errors per race, the share of clean
  // races (zero errors) and the worst race of the window. Only rows that carry
  // a real errors count take part; a trip where the count was never saved
  // prints nothing instead of a fake zero. The window is the last `limit` rows
  // with a count, the same shape as the target summary above.
  function historyErrorLine(rows, limit = 10) {
    const cap = Math.max(1, Math.min(50, Math.round(Number(limit) || 10)));
        const list = (Array.isArray(rows) ? rows : [])
      .filter((row) => row && historyErrorsNumber(row) !== null)
      .slice(-cap);
    const empty = { races: 0, avg: 0, clean: 0, cleanPct: 0, worst: 0, text: '' };
    if (!list.length) return empty;
    let sum = 0;
    let clean = 0;
    let worst = 0;
    for (const row of list) {
      const value = historyErrorsNumber(row);
      sum += value;
      if (value === 0) clean += 1;
      if (value > worst) worst = value;
    }
    const avg = Math.round((sum / list.length) * 10) / 10;
    const cleanPct = Math.round((clean / list.length) * 100);
    const parts = [
      `${avg}/race`,
      `${cleanPct}% clean`,
      `worst ${worst}`,
    ];
    return {
      races: list.length,
      avg,
      clean,
      cleanPct,
      worst,
      text: `errors · ${parts.join(' · ')}`,
    };
  }

  // Pace of the last saved races: mean WPM, mean accuracy and the best WPM of
  // the window. Only rows with a real WPM take part; accuracy is averaged only
  // where it was saved and sits in a sane range (0 < acc <= 100), so a race
  // without accuracy never pulls the mean down. The window is the last `limit`
  // measured races, the same shape as the target and error summaries above.
  function historyPaceLine(rows, limit = 10) {
    const cap = Math.max(1, Math.min(50, Math.round(Number(limit) || 10)));
    const list = (Array.isArray(rows) ? rows : [])
      .filter((row) => historyWpmNumber(row) !== null)
      .slice(-cap);
    const empty = { races: 0, avgWpm: 0, avgAcc: null, best: 0, text: '' };
    if (!list.length) return empty;
    let sumWpm = 0;
    let best = 0;
    let sumAcc = 0;
    let accCount = 0;
    for (const row of list) {
      const wpm = historyWpmNumber(row);
      sumWpm += wpm;
      if (wpm > best) best = wpm;
      const acc = Number(row.acc);
      if (Number.isFinite(acc) && acc > 0 && acc <= 100) {
        sumAcc += acc;
        accCount += 1;
      }
    }
    const avgWpm = Math.round(sumWpm / list.length);
    const avgAcc = accCount ? Math.round(sumAcc / accCount) : null;
    const parts = [`avg ${avgWpm} wpm`];
    if (avgAcc !== null) parts.push(`${avgAcc}% acc`);
    parts.push(`best ${Math.round(best)} wpm`);
    return {
      races: list.length,
      avgWpm,
      avgAcc,
      best: Math.round(best),
      text: `pace · ${parts.join(' · ')}`,
    };
  }

  // Today's race count against the daily goal. A race counts only when it has
  // a real WPM and a local timestamp on the same day as todayKey; rows without
  // a date stay out instead of landing on today. The goal is a whole number
  // 1-200; bad input falls back to 20. A history with no measured race prints
  // nothing instead of a fake 0/20 line.
  function historyDailyProgress(rows, todayKey, rawGoal, at = Date.now()) {
    const pad = (value) => String(value).padStart(2, '0');
    const keyOf = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    const raw = Number(rawGoal);
    const goal = Number.isFinite(raw) && raw >= 1 && raw <= 200 ? Math.round(raw) : 20;
    const day = typeof todayKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(todayKey)
      ? todayKey
      : keyOf(new Date(Number.isFinite(Number(at)) ? Number(at) : Date.now()));
    const list = (Array.isArray(rows) ? rows : []).filter((row) => historyWpmNumber(row) !== null);
    let races = 0;
    for (const row of list) {
      const stamp = Number(row.at);
      if (!Number.isFinite(stamp) || stamp <= 0 || stamp > 4102444800000) continue;
      if (keyOf(new Date(stamp)) === day) races += 1;
    }
    const pct = Math.max(0, Math.min(100, Math.round((races / goal) * 100)));
    const met = races >= goal;
    const text = list.length
      ? `today ${races}/${goal} races \u00b7 ${pct}%${met ? ' \u00b7 goal met' : ''}`
      : '';
    return { races, goal, day, pct, met, text };
  }

  // WPM per local day for the Last 7 days card: the mean of each day with at
  // least one measured race, oldest first, and the SVG polyline points on a
  // 0-100 x 0-28 box. A day without a measured race stays a gap, never a zero.
  function dailyWpmSeries(rows, at = Date.now()) {
    const pad = (value) => String(value).padStart(2, '0');
    const keyOf = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    const end = new Date(Number.isFinite(Number(at)) ? Number(at) : Date.now());
    const days = [];
    for (let i = 6; i >= 0; i -= 1) {
      days.push(keyOf(new Date(end.getFullYear(), end.getMonth(), end.getDate() - i)));
    }
    const sum = {};
    const count = {};
    for (const row of (Array.isArray(rows) ? rows : [])) {
      const wpm = historyWpmNumber(row);
      const stamp = Number(row && row.at);
      if (wpm === null || !Number.isFinite(stamp) || stamp <= 0 || stamp > 4102444800000) continue;
      const key = keyOf(new Date(stamp));
      if (days.indexOf(key) < 0) continue;
      sum[key] = (sum[key] || 0) + wpm;
      count[key] = (count[key] || 0) + 1;
    }
    const points = days.map((day) => (count[day]
      ? { day, wpm: Math.round(sum[day] / count[day]), races: count[day] }
      : { day, wpm: null, races: 0 }));
    const values = points.filter((p) => p.wpm !== null).map((p) => p.wpm);
    if (!values.length) {
      return { points, days: 7, measured: 0, min: 0, max: 0, polyline: '', text: '' };
    }
    const min = Math.min.apply(null, values);
    const max = Math.max.apply(null, values);
    const span = Math.max(1, max - min);
    const coords = [];
    let segment = [];
    const flush = () => {
      if (segment.length === 1) coords.push(segment[0]);
      if (segment.length > 1) coords.push(segment.join(' '));
      segment = [];
    };
    points.forEach((point, index) => {
      if (point.wpm === null) { flush(); return; }
      const x = Math.round((index / 6) * 1000) / 10;
      const y = Math.round((26 - ((point.wpm - min) / span) * 22) * 10) / 10;
      segment.push(`${x},${y}`);
    });
    flush();
    return {
      points, days: 7, measured: values.length, min, max,
      polyline: coords.join(' '),
      text: `wpm by day \u00b7 low ${min} \u00b7 high ${max}`,
    };
  }

  // 8.24.0: one line summarising the last seven days of measured races, shown
  // under the WPM-per-day chart. Counts measured races only, the best day by
  // mean WPM and the change against the seven days before (null without an
  // earlier day with races, never a fake zero).
  function dailyWpmSummary(rows, at = Date.now()) {
    const pad = (value) => String(value).padStart(2, '0');
    const keyOf = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    const end = new Date(Number.isFinite(Number(at)) ? Number(at) : Date.now());
    const sumNow = {}; const cntNow = {}; const sumBefore = {}; const cntBefore = {};
    const nowKeys = [];
    const beforeKeys = [];
    for (let i = 0; i < 14; i += 1) {
      const key = keyOf(new Date(end.getFullYear(), end.getMonth(), end.getDate() - i));
      if (i < 7) nowKeys.push(key); else beforeKeys.push(key);
    }
    for (const row of (Array.isArray(rows) ? rows : [])) {
      const wpm = historyWpmNumber(row);
      const stamp = Number(row && row.at);
      if (wpm === null || !Number.isFinite(stamp) || stamp <= 0 || stamp > 4102444800000) continue;
      const key = keyOf(new Date(stamp));
      if (nowKeys.indexOf(key) >= 0) {
        sumNow[key] = (sumNow[key] || 0) + wpm;
        cntNow[key] = (cntNow[key] || 0) + 1;
      } else if (beforeKeys.indexOf(key) >= 0) {
        sumBefore[key] = (sumBefore[key] || 0) + wpm;
        cntBefore[key] = (cntBefore[key] || 0) + 1;
      }
    }
    let races = 0; let total = 0; let bestDay = ''; let bestWpm = 0;
    for (const key of nowKeys) {
      if (!cntNow[key]) continue;
      races += cntNow[key];
      total += sumNow[key];
      const mean = sumNow[key] / cntNow[key];
      if (mean > bestWpm) { bestWpm = mean; bestDay = key; }
    }
    let beforeRaces = 0; let beforeTotal = 0;
    for (const key of beforeKeys) {
      if (!cntBefore[key]) continue;
      beforeRaces += cntBefore[key];
      beforeTotal += sumBefore[key];
    }
    if (!races) return { races: 0, avg: 0, bestDay: '', bestWpm: 0, delta: null, text: '' };
    const avg = total / races;
    const delta = beforeRaces >= 2 ? Math.round(avg - beforeTotal / beforeRaces) : null;
    const shortDay = bestDay.slice(5);
    return {
      races, avg: Math.round(avg), bestDay, bestWpm: Math.round(bestWpm), delta,
      text: `7 days \u00b7 ${races} race${races === 1 ? '' : 's'} \u00b7 avg ${Math.round(avg)} wpm`
        + ` \u00b7 best day ${shortDay} (${Math.round(bestWpm)})`
        + (delta === null ? '' : ` \u00b7 ${delta >= 0 ? '+' : ''}${delta} vs prior week`),
    };
  }

  // 8.25.0: WPM consistency over the last races, shown under the seven-day
  // summary. Population standard deviation of the measured WPM values of the
  // newest rows (default 10). Fewer than three measured races is not a trend:
  // the line stays hidden (text empty) instead of guessing.
  function wpmConsistency(rows, limit = 10) {
    const list = (Array.isArray(rows) ? rows : []).filter(Boolean);
    const values = [];
    for (let i = list.length - 1; i >= 0 && values.length < Math.max(3, Number(limit) || 10); i -= 1) {
      const wpm = historyWpmNumber(list[i]);
      if (wpm !== null) values.push(wpm);
    }
    if (values.length < 3) return { races: values.length, mean: 0, spread: 0, label: '', text: '' };
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
    const spread = Math.round(Math.sqrt(variance) * 10) / 10;
    const label = spread <= 3 ? 'steady' : spread <= 7 ? 'uneven' : 'erratic';
    return {
      races: values.length, mean: Math.round(mean), spread, label,
      text: `consistency \u00b7 \u00b1${spread} wpm \u00b7 ${label} (last ${values.length} races)`,
    };
  }

  // Rewards claimed by the queue worker, read from the saved claim log
  // (`ntQueue:achLog`: an array of { at, id }). Counts the local day, the
  // current week (today and the six days before) and the whole saved log.
  function rewardsLogLine(log, at = Date.now()) {
    const now = Number.isFinite(Number(at)) ? Number(at) : Date.now();
    const list = (Array.isArray(log) ? log : [])
      .filter((row) => row && Number.isFinite(Number(row.at)) && Number(row.at) > 0 && Number(row.at) <= now + 60000);
    const pad = (value) => String(value).padStart(2, '0');
    const keyOf = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    const today = keyOf(new Date(now));
    const weekKeys = [];
    const base = new Date(now);
    for (let i = 0; i < 7; i += 1) {
      weekKeys.push(keyOf(new Date(base.getFullYear(), base.getMonth(), base.getDate() - i)));
    }
    let todayCount = 0;
    let weekCount = 0;
    let lastAt = 0;
    for (const row of list) {
      const stamp = Number(row.at);
      const key = keyOf(new Date(stamp));
      if (key === today) todayCount += 1;
      if (weekKeys.indexOf(key) >= 0) weekCount += 1;
      if (stamp > lastAt) lastAt = stamp;
    }
    const empty = { today: 0, week: 0, total: 0, lastAt: 0, last: '', text: '' };
    if (!list.length) return empty;
    const lastDate = new Date(lastAt);
    const last = `${pad(lastDate.getHours())}:${pad(lastDate.getMinutes())}`;
    return {
      today: todayCount, week: weekCount, total: list.length, lastAt, last,
      text: `rewards \u00b7 ${todayCount} today \u00b7 ${weekCount} this week \u00b7 last ${last}`,
    };
  }

  // Last races against the average of the earlier races: WPM, accuracy and
  // misses in one comparison. The recent window takes at most `limit` measured
  // races and always leaves at least one earlier race for the baseline, so a
  // small history never compares the races with themselves. Rows without a real
  // WPM stay out; accuracy and misses are averaged only where they exist.
  function historyVsAverage(rows, limit = 5) {
    const cap = Math.max(1, Math.min(10, Math.round(Number(limit) || 5)));
    const measured = (Array.isArray(rows) ? rows : []).filter((row) => historyWpmNumber(row) !== null);
    const empty = {
      races: 0, total: measured.length, baselineRaces: 0, rows: [], avgWpm: null, recentAvgWpm: null,
      deltaWpm: null, avgAcc: null, recentAvgAcc: null, deltaAcc: null,
      avgErrors: null, recentAvgErrors: null, deltaErrors: null, chart: { avgPct: 0, bars: [] }, text: '',
    };
    if (measured.length < 2) return empty;

    // Never let the recent window outnumber the baseline: with six races the
    // comparison is three against three, not five against one.
    const recentCount = Math.min(cap, Math.max(1, Math.floor(measured.length / 2)));
    const recentRows = measured.slice(-recentCount);
    const priorRows = measured.slice(0, measured.length - recentCount);
    const round1 = (value) => Math.round(value * 10) / 10;
    const accOf = (row) => {
      const raw = row.acc;
      if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') return null;
      const value = Number(raw);
      return Number.isFinite(value) && value > 0 && value <= 100 ? value : null;
    };
    const errorsOf = (row) => {
      const raw = row.errors;
      if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') return null;
      const value = Number(raw);
      return Number.isFinite(value) && value >= 0 ? value : null;
    };
    const meanOf = (list, pick) => {
      let sum = 0;
      let count = 0;
      for (const row of list) {
        const value = pick(row);
        if (value !== null) {
          sum += value;
          count += 1;
        }
      }
      return count ? sum / count : null;
    };

    const baseWpmRaw = meanOf(priorRows, (row) => historyWpmNumber(row));
    const recentWpmRaw = meanOf(recentRows, (row) => historyWpmNumber(row));
    const baseAccRaw = meanOf(priorRows, accOf);
    const recentAccRaw = meanOf(recentRows, accOf);
    const baseErrRaw = meanOf(priorRows, errorsOf);
    const recentErrRaw = meanOf(recentRows, errorsOf);

    const avgWpm = round1(baseWpmRaw);
    const recentAvgWpm = round1(recentWpmRaw);
    const deltaWpm = round1(recentWpmRaw - baseWpmRaw);
    const avgAcc = baseAccRaw === null ? null : round1(baseAccRaw);
    const recentAvgAcc = recentAccRaw === null ? null : round1(recentAccRaw);
    const deltaAcc = baseAccRaw === null || recentAccRaw === null ? null : round1(recentAccRaw - baseAccRaw);
    const avgErrors = baseErrRaw === null ? null : round1(baseErrRaw);
    const recentAvgErrors = recentErrRaw === null ? null : round1(recentErrRaw);
    const deltaErrors = baseErrRaw === null || recentErrRaw === null ? null : round1(recentErrRaw - baseErrRaw);

    const toneWpm = deltaWpm >= 1 ? 'good' : deltaWpm <= -1 ? 'bad' : 'even';
    const toneAcc = deltaAcc === null ? 'even' : deltaAcc >= 0.5 ? 'good' : deltaAcc <= -0.5 ? 'bad' : 'even';
    const toneErrors = deltaErrors === null ? 'even' : deltaErrors <= -0.05 ? 'good' : deltaErrors >= 0.05 ? 'bad' : 'even';

    const rowsOut = recentRows.map((row) => {
      const wpm = historyWpmNumber(row);
      const delta = round1(wpm - baseWpmRaw);
      const acc = accOf(row);
      const accDelta = acc === null || baseAccRaw === null ? null : round1(acc - baseAccRaw);
      const errors = errorsOf(row);
      const errorsDelta = errors === null || baseErrRaw === null ? null : round1(errors - baseErrRaw);
      return {
        at: Number.isFinite(Number(row.at)) ? Number(row.at) : null,
        wpm,
        acc,
        errors,
        deltaWpm: delta,
        deltaAcc: accDelta,
        deltaErrors: errorsDelta,
        tone: delta >= 1 ? 'good' : delta <= -1 ? 'bad' : 'even',
      };
    });

    // Chart scale: the recent WPM bars plus the baseline average. A small pad
    // keeps the average line and the tallest bar away from the edges.
    const values = rowsOut.map((row) => row.wpm).concat([baseWpmRaw]);
    let low = Math.min(...values);
    let high = Math.max(...values);
    const pad = Math.max(3, (high - low) * 0.15);
    low = Math.max(0, low - pad);
    high += pad;
    const span = high - low || 1;
    const chart = {
      avgPct: Math.max(0, Math.min(100, ((baseWpmRaw - low) / span) * 100)),
      bars: rowsOut.map((row) => ({
        wpm: row.wpm,
        pct: Math.max(2, Math.min(100, ((row.wpm - low) / span) * 100)),
        deltaWpm: row.deltaWpm,
        tone: row.tone,
      })),
    };

    const signed = (value, digits = 0) => `${value > 0 ? '+' : ''}${digits ? value.toFixed(digits) : Math.round(value)}`;
    const bits = [`${signed(deltaWpm)} wpm`];
    if (deltaAcc !== null) bits.push(`${signed(deltaAcc)}% acc`);
    if (deltaErrors !== null) bits.push(`${signed(deltaErrors, 1)} misses`);
    const text = `vs avg ${Math.round(avgWpm)} wpm (${priorRows.length} prior) · ${bits.join(' · ')}`;

    return {
      races: recentRows.length,
      total: measured.length,
      baselineRaces: priorRows.length,
      rows: rowsOut,
      avgWpm,
      recentAvgWpm,
      deltaWpm,
      toneWpm,
      avgAcc,
      recentAvgAcc,
      deltaAcc,
      toneAcc,
      avgErrors,
      recentAvgErrors,
      deltaErrors,
      toneErrors,
      chart,
      text,
    };
  }

  // One of the three compare windows the card offers. Anything else falls
  // back to the five-race split the round 65 card shipped with.
  function compareWindowValue(value, fallback = 5) {
    const allowed = [3, 5, 10];
    const base = allowed.includes(Math.round(Number(fallback))) ? Math.round(Number(fallback)) : 5;
    const n = Math.round(Number(value));
    return allowed.includes(n) ? n : base;
  }

  // WPM goal for saved races. A goal is a whole number from 1 to 300; any
  // other input means no goal. Hits count every measured race at or above it,
  // and `lastMet` says whether the newest measured race reached it.
  function historyGoal(rows, rawGoal) {
    const measured = (Array.isArray(rows) ? rows : []).filter((row) => historyWpmNumber(row) !== null);
    const rawText = rawGoal === null || rawGoal === undefined ? '' : String(rawGoal).trim();
    const raw = Number(rawText);
    const goal = rawText !== '' && Number.isFinite(raw) && raw >= 1 && raw <= 300 ? Math.round(raw) : null;
    if (goal === null) {
      return { goal: null, races: measured.length, hits: 0, best: null, latest: null, pct: 0, lastMet: false, met: false, tone: 'even', text: 'set a wpm goal (1-300)' };
    }
    let hits = 0;
    let best = null;
    let latest = null;
    for (const row of measured) {
      const wpm = historyWpmNumber(row);
      if (wpm >= goal) hits += 1;
      if (best === null || wpm > best) best = wpm;
      latest = wpm;
    }
    const bestRounded = best === null ? null : Math.round(best);
    const latestRounded = latest === null ? null : Math.round(latest);
    const lastMet = latest !== null && latest >= goal;
    const bits = [`goal ${goal} wpm`];
    if (measured.length) {
      bits.push(`${hits}/${measured.length} hit`);
      bits.push(`best ${bestRounded}`);
      bits.push(lastMet ? 'last met' : `last ${latestRounded}`);
    } else {
      bits.push('no races yet');
    }
    return {
      goal,
      races: measured.length,
      hits,
      best: bestRounded,
      latest: latestRounded,
      pct: best === null ? 0 : Math.max(0, Math.min(100, Math.round((best / goal) * 100))),
      lastMet,
      met: hits > 0,
      tone: hits > 0 ? 'good' : 'bad',
      text: bits.join(' · '),
    };
  }

  // Nitro Type race points: (100 + WPM / 2) * accuracy / 100, truncated to
  // whole points like the published examples (60 wpm at 95% = 123, 90 wpm at
  // 95% = 137). Rows without a real WPM or accuracy stay out.
  function racePointsFor(wpm, acc) {
    const speed = Number(wpm);
    const accuracy = Number(acc);
    if (!Number.isFinite(speed) || speed <= 0) return null;
    if (!Number.isFinite(accuracy) || accuracy <= 0 || accuracy > 100) return null;
    return Math.floor((100 + speed / 2) * (accuracy / 100) + 1e-9);
  }

  // Saved points goal for the LOG card: whole points from 1 to 500. Hits count
  // saved races whose derived points reach the goal; rows without both WPM
  // and accuracy stay out instead of becoming zero.
  function historyPointsGoal(rows, rawGoal) {
    const measured = [];
    for (const row of Array.isArray(rows) ? rows : []) {
      const points = racePointsFor(row && row.wpm, row && row.acc);
      if (points !== null) measured.push(points);
    }
    const rawText = rawGoal === null || rawGoal === undefined ? '' : String(rawGoal).trim();
    const raw = Number(rawText);
    const goal = rawText !== '' && Number.isFinite(raw) && raw >= 1 && raw <= 500 ? Math.round(raw) : null;
    if (goal === null) {
      return {
        goal: null, races: measured.length, hits: 0, best: null, latest: null,
        pct: 0, lastMet: false, met: false, tone: 'even', text: 'set a points goal (1-500)',
      };
    }
    let hits = 0;
    let best = null;
    let latest = null;
    for (const points of measured) {
      if (points >= goal) hits += 1;
      if (best === null || points > best) best = points;
      latest = points;
    }
    const lastMet = latest !== null && latest >= goal;
    const bits = [`points goal ${goal}`];
    if (measured.length) {
      bits.push(`${hits}/${measured.length} hit`);
      bits.push(`best ${best}`);
      bits.push(lastMet ? 'last met' : `last ${latest}`);
    } else {
      bits.push('no races yet');
    }
    return {
      goal,
      races: measured.length,
      hits,
      best,
      latest,
      pct: best === null ? 0 : Math.max(0, Math.min(100, Math.round((best / goal) * 100))),
      lastMet,
      met: hits > 0,
      tone: hits > 0 ? 'good' : 'bad',
      text: bits.join(' · '),
    };
  }

  // What-if projection for the points formula. Empty or invalid custom inputs
  // fall back to the plan; custom values are whole WPM (1-300) and whole
  // accuracy (1-100). The sensitivity uses the unrounded formula so a +1 step
  // does not collapse to zero from truncation.
  function scoreWhatIf(planWpm, planAcc, rawWpm, rawAcc) {
    const parse = (value, min, max) => {
      const text = value === null || value === undefined ? '' : String(value).trim();
      if (text === '') return null;
      const n = Number(text);
      if (!Number.isFinite(n) || n < min || n > max) return null;
      return Math.round(n);
    };
    const planW = parse(planWpm, 1, 300) || 0;
    const planA = parse(planAcc, 1, 100) || 0;
    const customW = parse(rawWpm, 1, 300);
    const customA = parse(rawAcc, 1, 100);
    const wpm = customW !== null ? customW : planW;
    const acc = customA !== null ? customA : planA;
    if (!(wpm > 0 && acc > 0)) {
      return {
        ready: false, wpm: 0, acc: 0, planWpm: planW, planAcc: planA, points: null,
        accGain: 0, wpmGain: 0, accInWpm: 0, custom: false, text: '',
      };
    }
    const raw = (w, a) => (100 + w / 2) * (a / 100);
    const points = racePointsFor(wpm, acc);
    const accGain = acc < 100 ? raw(wpm, Math.min(100, acc + 1)) - raw(wpm, acc) : 0;
    const wpmGain = wpm < 300 ? raw(Math.min(300, wpm + 1), acc) - raw(wpm, acc) : 0;
    const accInWpm = wpmGain > 0 ? accGain / wpmGain : 0;
    const custom = customW !== null || customA !== null;
    const text = `${wpm} wpm · ${acc}% → ${points} pts · +1 acc +${accGain.toFixed(1)} pts · +1 wpm +${wpmGain.toFixed(1)} pts · 1 acc ≈ ${accInWpm.toFixed(1)} wpm`;
    return { ready: true, wpm, acc, planWpm: planW, planAcc: planA, points, accGain, wpmGain, accInWpm, custom, text };
  }

  // Key name used by the trouble-key heat on both sides (writer and reader):
  // the expected character, lowercased; a space is called `space`.
  function keyHeatName(ch) {
    const raw = String(ch === null || ch === undefined ? '' : ch);
    if (raw === ' ') return 'space';
    return raw.toLowerCase();
  }

  // Trouble keys: the expected characters missed most, summed over the last 20
  // saved races that carry key data. Accuracy per key is misses over presses;
  // keys never missed stay out and rows saved before 8.26.0 are skipped.
  function troubleKeys(rows, limit = 8) {
    const list = (Array.isArray(rows) ? rows : []).slice(-Math.min(CONFIG.historySize || 50, 20));
    const totals = {};
    let races = 0;
    for (const row of list) {
      if (!row || typeof row !== 'object') continue;
      const counts = row.keyCounts && typeof row.keyCounts === 'object' ? row.keyCounts : null;
      const misses = row.missKeys && typeof row.missKeys === 'object' ? row.missKeys : null;
      if (!counts && !misses) continue;
      races += 1;
      const names = new Set([...Object.keys(counts || {}), ...Object.keys(misses || {})]);
      for (const raw of names) {
        const name = keyHeatName(raw);
        if (!name || (name.length > 2 && name !== 'space')) continue;
        const total = Math.max(0, Math.round(Number(counts && counts[raw]) || 0));
        const miss = Math.max(0, Math.round(Number(misses && misses[raw]) || 0));
        if (total <= 0 && miss <= 0) continue;
        if (!totals[name]) totals[name] = { key: name, misses: 0, total: 0 };
        totals[name].misses += miss;
        totals[name].total += Math.max(total, miss);
      }
    }
    const cap = Math.max(1, Math.min(12, Number(limit) || 8));
    const keys = Object.values(totals)
      .filter((item) => item.misses > 0)
      .map((item) => ({ ...item, acc: Math.round((1 - item.misses / item.total) * 100) }))
      .sort((a, b) => b.misses - a.misses || a.acc - b.acc || a.key.localeCompare(b.key))
      .slice(0, cap);
    if (!keys.length) return { races, keys: [], totalMisses: 0, text: '' };
    const totalMisses = keys.reduce((sum, item) => sum + item.misses, 0);
    const parts = keys.map((item) => `${item.key} ${item.misses} miss${item.misses === 1 ? '' : 'es'} (${item.acc}%)`);
    return { races, keys, totalMisses, text: `trouble keys · ${parts.join(' · ')}` };
  }

  // Consistency of the measured races: 100% means every race had the same WPM.
  // Formula: 100 * (1 - standard deviation / mean), clamped to 0..100 - the
  // same coefficient-of-variation reading Monkeytype explains for its
  // consistency stat. Three measured races are the minimum, and rows without a
  // real WPM stay out instead of becoming zero.
  function historyConsistency(rows) {
    const list = (Array.isArray(rows) ? rows : [])
      .filter((row) => historyWpmNumber(row) !== null)
      .slice(-Math.min(CONFIG.historySize, 20));
    const empty = { races: list.length, mean: null, sd: null, consistency: null, tone: 'even', label: '', text: '' };
    if (list.length < 3) return empty;
    const values = list.map(historyWpmNumber);
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
    const sd = Math.sqrt(variance);
    const consistency = Math.max(0, Math.min(100, Math.round(100 * (1 - sd / mean))));
    const label = consistency >= 85 ? 'steady' : consistency >= 65 ? 'even' : 'uneven';
    const tone = consistency >= 70 ? 'good' : consistency >= 45 ? 'even' : 'bad';
    return {
      races: values.length,
      mean: Math.round(mean),
      sd: Math.round(sd * 10) / 10,
      consistency,
      tone,
      label,
      text: `consistency ${consistency}% · ${label} · ${values.length} races · avg ${Math.round(mean)} wpm · ±${sd.toFixed(1)}`,
    };
  }

  // History table filters and sorts: all rows or rows inside the same target
  // bands the card already uses (-5%..+2% on target, below, above), plus races
  // with zero recorded misses. Rows without the needed field stay out of that
  // filter instead of matching as zero.
  const HISTORY_FILTERS = ['all', 'on-target', 'below', 'above', 'clean'];
  const HISTORY_SORTS = ['newest', 'fastest', 'slowest', 'most-misses'];

  function historyFilterValue(value) {
    const text = String(value === null || value === undefined ? '' : value).trim().toLowerCase();
    return HISTORY_FILTERS.includes(text) ? text : 'all';
  }

  function historySortValue(value) {
    const text = String(value === null || value === undefined ? '' : value).trim().toLowerCase();
    return HISTORY_SORTS.includes(text) ? text : 'newest';
  }

  function historyErrorsNumber(row) {
    if (!row) return null;
    const raw = row.errors;
    if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean' || typeof raw === 'object') return null;
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 ? value : null;
  }

  function historyRowMatches(row, filter) {
    const wpm = historyWpmNumber(row);
    if (filter === 'all') return true;
    if (filter === 'clean') return historyErrorsNumber(row) === 0;
    const target = Number(row && row.target);
    if (wpm === null || !Number.isFinite(target) || target <= 0) return false;
    const pct = ((wpm - target) / target) * 100;
    if (filter === 'on-target') return pct >= -5 && pct <= 2;
    if (filter === 'below') return pct < -5;
    if (filter === 'above') return pct > 2;
    return true;
  }

  function historyFilterRows(rows, filterRaw, sortRaw) {
    const filter = historyFilterValue(filterRaw);
    const sort = historySortValue(sortRaw);
    const all = (Array.isArray(rows) ? rows : []).filter((row) => row && typeof row === 'object');
    const matched = [];
    all.forEach((row, index) => {
      if (historyRowMatches(row, filter)) matched.push({ row, index });
    });
    const newer = (a, b) => b.index - a.index;
    const ordered = matched.slice().sort((a, b) => {
      if (sort === 'newest') return newer(a, b);
      if (sort === 'fastest' || sort === 'slowest') {
        const wa = historyWpmNumber(a.row);
        const wb = historyWpmNumber(b.row);
        if (wa === null && wb === null) return newer(a, b);
        if (wa === null) return 1;
        if (wb === null) return -1;
        const gap = sort === 'fastest' ? wb - wa : wa - wb;
        return gap || newer(a, b);
      }
      const ea = historyErrorsNumber(a.row);
      const eb = historyErrorsNumber(b.row);
      if (ea === null && eb === null) return newer(a, b);
      if (ea === null) return 1;
      if (eb === null) return -1;
      return (eb - ea) || newer(a, b);
    });
    const matchedRows = matched.map((entry) => entry.row);
    const shown = ordered.slice(0, 10).map((entry) => entry.row);

    const measured = matchedRows.filter((row) => historyWpmNumber(row) !== null);
    const sumWpm = measured.reduce((sum, row) => sum + historyWpmNumber(row), 0);
    const avgWpm = measured.length ? Math.round(sumWpm / measured.length) : null;
    const bestWpm = measured.length ? Math.round(Math.max(...measured.map(historyWpmNumber))) : null;
    const accs = [];
    for (const row of measured) {
      const raw = row.acc;
      if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') continue;
      const acc = Number(raw);
      if (Number.isFinite(acc) && acc > 0 && acc <= 100) accs.push(acc);
    }
    const avgAcc = accs.length ? Math.round(accs.reduce((sum, value) => sum + value, 0) / accs.length) : null;
    const errorValues = measured.map(historyErrorsNumber).filter((value) => value !== null);
    const misses = errorValues.length ? Math.round(errorValues.reduce((sum, value) => sum + value, 0)) : null;

    const noun = all.length === 1 ? 'race' : 'races';
    const parts = [];
    if (filter === 'all') {
      parts.push(`${matched.length} of ${all.length} ${noun}`);
    } else {
      parts.push(`${matched.length} of ${all.length} ${noun} match`);
    }
    if (shown.length < matched.length) parts.push(`showing ${shown.length}`);
    if (avgWpm !== null) parts.push(`avg ${avgWpm} wpm`);
    if (bestWpm !== null) parts.push(`best ${bestWpm}`);
    if (avgAcc !== null) parts.push(`${avgAcc}% acc`);
    if (misses !== null) parts.push(`${misses} miss${misses === 1 ? '' : 'es'}`);

    return {
      filter,
      sort,
      total: all.length,
      matched: matchedRows.length,
      matchedRows,
      rows: shown,
      summary: { avgWpm, bestWpm, avgAcc, misses },
      text: parts.join(' · '),
    };
  }

  // One saved race as a flat detail sheet. Only fields the row really carries
  // are listed; missing values stay out instead of printing zero.
  function historyDetail(row) {
    if (!row || typeof row !== 'object') return { title: 'race detail', lines: [], text: '' };
    const lines = [];
    const add = (key, label, value) => lines.push({ key, label, value: String(value) });
    const at = Number(row.at);
    if (Number.isFinite(at) && at > 0) {
      const date = new Date(at);
      add('time', 'time', `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`);
    }
    if (typeof row.result === 'string' && row.result.trim()) add('result', 'result', row.result.trim());
    const wpm = historyWpmNumber(row);
    if (wpm !== null) add('wpm', 'wpm', String(Math.round(wpm)));
    const target = Number(row.target);
    if (Number.isFinite(target) && target > 0) {
      add('target', 'target', `${Math.round(target)} wpm`);
      if (wpm !== null) {
        const pct = Math.round(((wpm - target) / target) * 100);
        add('delta', 'delta', `${pct > 0 ? '+' : ''}${pct}%`);
      }
    }
    const accRaw = row.acc;
    if (accRaw !== null && accRaw !== undefined && accRaw !== '' && typeof accRaw !== 'boolean') {
      const acc = Number(accRaw);
      if (Number.isFinite(acc) && acc > 0 && acc <= 100) {
        add('acc', 'accuracy', `${Math.round(acc)}%`);
        if (wpm !== null) {
          const points = racePointsFor(wpm, acc);
          if (points !== null) add('points', 'points', String(points));
        }
      }
    }
    const errors = historyErrorsNumber(row);
    if (errors !== null) add('misses', 'misses', String(Math.round(errors)));
    const ms = Number(row.ms);
    if (Number.isFinite(ms) && ms > 0) add('duration', 'duration', `${(ms / 1000).toFixed(1)} s`);
    const place = Number(row.place);
    if (Number.isFinite(place) && place > 0) add('place', 'place', `#${place}`);
    const xp = Number(row.xp);
    if (Number.isFinite(xp) && xp > 0) add('xp', 'xp', `+${Math.round(xp)}`);
    const cash = Number(row.cash);
    if (Number.isFinite(cash) && cash > 0) add('cash', 'cash', `+$${Math.round(cash).toLocaleString('en-US')}`);
    const typed = Number(row.typedChars);
    if (Number.isFinite(typed) && typed > 0) add('typed', 'typed', String(Math.round(typed)));
    const nitroChars = Number(row.nitroChars);
    if (Number.isFinite(nitroChars) && nitroChars > 0) {
      const words = Math.max(1, Math.round(Number(row.nitroWords) || 1));
      add('nitro', 'nitro', `${words} word${words === 1 ? '' : 's'} · ${Math.round(nitroChars)} ch`);
    }
    const model = Number(row.modelWpm);
    if (Number.isFinite(model) && model > 0) add('model', 'model wpm', String(Math.round(model)));
    const server = Number(row.serverWpm);
    if (Number.isFinite(server) && server > 0) add('server', 'server wpm', String(Math.round(server)));
    const time = lines.find((line) => line.key === 'time');
    return {
      title: time ? `race detail · ${time.value}` : 'race detail',
      lines,
      text: lines.map((line) => `${line.label} ${line.value}`).join(' · '),
    };
  }

  // CSV version of the comparison export: one row per recent race, with the
  // baseline/recent aggregates repeated on each row so a spreadsheet can read
  // the file without a second sheet. Empty payloads return an empty string.
  function compareCsv(payload) {
    if (!payload || !Array.isArray(payload.races) || !payload.races.length) return '';
    const cell = (value) => {
      if (value === null || value === undefined) return '';
      const text = String(value);
      return /[",\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
    };
    const num = (value) => (value === null || value === undefined || !Number.isFinite(Number(value)) ? '' : Number(value));
    const iso = (value) => (value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? '' : new Date(Number(value)).toISOString());
    const head = [
      'generated_at', 'window', 'measured_races',
      'baseline_races', 'baseline_wpm', 'baseline_acc', 'baseline_misses',
      'recent_races', 'recent_wpm', 'recent_acc', 'recent_misses',
      'delta_wpm', 'delta_acc', 'delta_misses',
      'race_at', 'wpm', 'acc', 'misses', 'race_delta_wpm', 'race_delta_acc', 'race_delta_misses',
    ];
    const lines = [head.join(',')];
    const b = payload.baseline || {};
    const r = payload.recent || {};
    const d = payload.delta || {};
    for (const race of payload.races) {
      lines.push([
        cell(payload.generatedAt || ''), cell(payload.limit === undefined ? '' : payload.limit), cell(payload.measuredRaces === undefined ? '' : payload.measuredRaces),
        cell(b.races === undefined ? '' : b.races), cell(num(b.avgWpm)), cell(num(b.avgAcc)), cell(num(b.avgErrors)),
        cell(r.races === undefined ? '' : r.races), cell(num(r.avgWpm)), cell(num(r.avgAcc)), cell(num(r.avgErrors)),
        cell(num(d.wpm)), cell(num(d.acc)), cell(num(d.errors)),
        cell(iso(race.at)), cell(num(race.wpm)), cell(num(race.acc)), cell(num(race.errors)),
        cell(num(race.deltaWpm)), cell(num(race.deltaAcc)), cell(num(race.deltaErrors)),
      ].join(','));
    }
    return lines.join('\n');
  }

  // Downloadable snapshot of the comparison above. Same schema check as the
  // history export: the payload is saved data only, never invented values.
  function compareExport(rows, at = Date.now(), limit = 5) {
    const cmp = historyVsAverage(rows, limit);
    if (!cmp.races) return null;
    return {
      schema: 'nitro-wraith-compare',
      version: 1,
      generatedAt: new Date(at).toISOString(),
      limit,
      measuredRaces: cmp.total,
      baseline: { races: cmp.baselineRaces, avgWpm: cmp.avgWpm, avgAcc: cmp.avgAcc, avgErrors: cmp.avgErrors },
      recent: { races: cmp.races, avgWpm: cmp.recentAvgWpm, avgAcc: cmp.recentAvgAcc, avgErrors: cmp.recentAvgErrors },
      delta: { wpm: cmp.deltaWpm, acc: cmp.deltaAcc, errors: cmp.deltaErrors },
      races: cmp.rows.map((row) => ({
        at: row.at,
        wpm: row.wpm,
        acc: row.acc,
        errors: row.errors,
        deltaWpm: row.deltaWpm,
        deltaAcc: row.deltaAcc,
        deltaErrors: row.deltaErrors,
      })),
    };
  }


  // Accuracy trend for the LOG card: the last ten measured races that carry a
  // real accuracy (1..100), with the average across that same sample. Three
  // races are the minimum; rows without WPM or accuracy stay out instead of
  // reading as zero. Geometry is in a 0..100 box so the SVG scales to any width.
  function historyAccuracyNumber(row) {
    if (!row) return null;
    if (historyWpmNumber(row) === null) return null;
    const raw = row.acc;
    if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean' || typeof raw === 'object') return null;
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 && value <= 100 ? value : null;
  }

  function historyAccuracyTrend(rows) {
    const list = (Array.isArray(rows) ? rows : [])
      .filter((row) => historyAccuracyNumber(row) !== null)
      .slice(-Math.min(CONFIG.historySize, 10));
    const empty = {
      races: list.length, avg: null, latest: null, delta: null, tone: 'even',
      min: null, max: null, points: [], path: '', avgPct: 50, text: '',
    };
    if (list.length < 3) return empty;
    const values = list.map(historyAccuracyNumber);
    const avgRaw = values.reduce((sum, value) => sum + value, 0) / values.length;
    const latest = values[values.length - 1];
    const deltaRaw = latest - avgRaw;
    const low = Math.min(...values);
    const high = Math.max(...values);
    const span = high - low;
    const yAt = (value) => (span < 0.5 ? 50 : 8 + (1 - (value - low) / span) * 84);
    const points = values.map((value, index) => ({
      x: list.length === 1 ? 50 : (index / (list.length - 1)) * 100,
      y: yAt(value),
      value,
    }));
    const path = points.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');
    const avg = Math.round(avgRaw);
    const delta = Math.round(deltaRaw * 10) / 10;
    const tone = delta >= 1 ? 'good' : delta <= -1 ? 'bad' : 'even';
    const signed = `${delta > 0 ? '+' : ''}${delta.toFixed(1)}`;
    return {
      races: list.length,
      avg,
      latest: Math.round(latest),
      delta,
      tone,
      min: Math.round(low),
      max: Math.round(high),
      points,
      path,
      avgPct: yAt(avgRaw),
      text: `accuracy avg ${avg}% · last ${Math.round(latest)}% · ${signed} vs avg · ${list.length} races`,
    };
  }

  // Best local hour and weekday from measured races. Each bucket needs at least
  // `minSample` races (3 by default), like the typing trackers that drop thin
  // buckets instead of naming a fake best hour from one race. Ties prefer the
  // bigger sample, then the earlier hour/weekday. Rows without a real WPM or
  // timestamp stay out.
  function historyTimeBreakdown(rows, minSample = 3) {
    const min = Math.max(1, Math.min(20, Math.round(Number(minSample) || 3)));
    const hours = Array.from({ length: 24 }, () => ({ count: 0, sum: 0 }));
    const days = Array.from({ length: 7 }, () => ({ count: 0, sum: 0 }));
    let measured = 0;
    for (const row of Array.isArray(rows) ? rows : []) {
      const wpm = historyWpmNumber(row);
      const at = Number(row && row.at);
      if (wpm === null || !Number.isFinite(at) || at <= 0) continue;
      const date = new Date(at);
      const hour = date.getHours();
      const day = date.getDay();
      if (!Number.isFinite(hour) || !Number.isFinite(day)) continue;
      measured += 1;
      hours[hour].count += 1;
      hours[hour].sum += wpm;
      days[day].count += 1;
      days[day].sum += wpm;
    }
    const pick = (buckets) => {
      let best = null;
      buckets.forEach((bucket, key) => {
        if (bucket.count < min) return;
        const avg = bucket.sum / bucket.count;
        if (!best || avg > best.avg + 0.001
          || (Math.abs(avg - best.avg) <= 0.001 && bucket.count > best.count)
          || (Math.abs(avg - best.avg) <= 0.001 && bucket.count === best.count && key < best.key)) {
          best = { key, avg, count: bucket.count };
        }
      });
      return best ? { key: best.key, avg: Math.round(best.avg), races: best.count } : null;
    };
    const hour = pick(hours);
    const day = pick(days);
    if (!hour && !day) {
      return { measured, minSample: min, hour: null, day: null, text: '' };
    }
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const parts = [];
    if (hour) parts.push(`best hour ${String(hour.key).padStart(2, '0')}:00 · ${hour.avg} wpm · ${hour.races} races`);
    if (day) parts.push(`best day ${dayNames[day.key]} · ${day.avg} wpm · ${day.races} races`);
    return { measured, minSample: min, hour, day, text: parts.join(' · ') };
  }
