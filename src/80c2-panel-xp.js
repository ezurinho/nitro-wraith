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
    // The chart reads the skin colours, so a light Paper panel is not a white
    // grid on white paper. `Color` values arrive as computed strings; a missing
    // variable falls back to the old dark palette.
    const css = typeof getComputedStyle === 'function'
      ? getComputedStyle(canvas) : null;
    const varColor = (name, fallback) => {
      const value = css ? String(css.getPropertyValue(name) || '').trim() : '';
      return value || fallback;
    };
    ctx.lineWidth = 1;
    ctx.strokeStyle = varColor('--line', 'rgba(255,255,255,.10)');
    for (let i = 0; i < 3; i += 1) {
      const y = 12 + (i * (height - 24)) / 2;
      ctx.beginPath();
      ctx.moveTo(12, y);
      ctx.lineTo(width - 12, y);
      ctx.stroke();
    }
    ctx.lineWidth = 2;
    ctx.strokeStyle = varColor('--acc', '#7cc7ff');
    ctx.beginPath();
    ctx.stroke(new Path2D(series.wpmPath));
    if (series.targetPath) {
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = varColor('--dim', '#8a93a2');
      ctx.stroke(new Path2D(series.targetPath));
      ctx.restore();
    }
    ctx.fillStyle = varColor('--dim', '#8a93a2');
    for (const dot of historyChartDots(series)) {
      ctx.beginPath();
      ctx.arc(dot.x, dot.y, dot.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.font = '9px sans-serif';
    ctx.fillText(String(series.max), 12, 9);
    ctx.fillText(String(series.min), 12, height - 2);
  }

