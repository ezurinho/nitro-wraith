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
