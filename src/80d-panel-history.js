  // Paints the hit-rate node. Kept separate so a test can drive the real node
  // with saved races and fail when the line disappears.
  function paintHistoryHitRate(node, rows) {
    if (!node) return null;
    const hit = historyHitRate(rows);
    node.textContent = hit.races ? hit.text : '';
    node.style.display = hit.races ? 'block' : 'none';
    node.title = hit.races
      ? 'Last ten races with a target. A hit is -5% to +2% of that race target.'
      : 'Saved races with a target are needed.';
    return hit;
  }

  // Last races against the average of the earlier races: flat WPM bars with a
  // dashed average line, one row per metric and the export button. Built with
  // text nodes from saved rows; an empty or one-race history hides the block.
  // Paints the WPM goal row. It lives outside the comparison block because a
  // goal can be set before there are two races to compare.
  function paintRaceGoal() {
    const input = panel.refs && panel.refs.raceGoalInput;
    const note = panel.refs && panel.refs.raceGoalNote;
    if (!input && !note) return null;
    const saved = disk.get(KEYS.raceGoal, '');
    const goal = historyGoal(raceHistory, saved);
    if (input) {
      const root = input.getRootNode ? input.getRootNode() : input.ownerDocument;
      const active = root && root.activeElement;
      if (active !== input) input.value = goal.goal === null ? '' : String(goal.goal);
      if (goal.goal !== null) input.setAttribute('aria-valuetext', goal.text);
      else input.removeAttribute('aria-valuetext');
    }
    if (note) {
      note.textContent = goal.text;
      note.dataset.tone = goal.tone;
      note.title = goal.goal === null
        ? 'Set a WPM goal from 1 to 300; it is saved with the panel.'
        : `Saved races at or above ${goal.goal} wpm: ${goal.hits} of ${goal.races}. Best ${goal.best === null ? '—' : goal.best} wpm.`;
    }
    return goal;
  }

  // Points goal and what-if block: the goal counts saved races whose derived
  // points reach it; the what-if uses the current race plan unless a custom
  // WPM or accuracy is saved. XP names the place 1 base plus speed and the
  // accuracy tier, without the unknown session bonus.
  function paintScoreWhatIf() {
    const goalInput = panel.refs && panel.refs.scoreGoalInput;
    const goalNote = panel.refs && panel.refs.scoreGoalNote;
    const wpmInput = panel.refs && panel.refs.scoreWpmInput;
    const accInput = panel.refs && panel.refs.scoreAccInput;
    const out = panel.refs && panel.refs.scoreWhatIfOut;
    const source = panel.refs && panel.refs.scoreWhatIfSource;
    if (!goalInput && !goalNote && !wpmInput && !accInput && !out) return null;
    const goal = historyPointsGoal(raceHistory, disk.get(KEYS.scoreGoal, ''));
    if (goalInput) {
      const root = goalInput.getRootNode ? goalInput.getRootNode() : goalInput.ownerDocument;
      const active = root && root.activeElement;
      if (active !== goalInput) goalInput.value = goal.goal === null ? '' : String(goal.goal);
      if (goal.goal !== null) goalInput.setAttribute('aria-valuetext', goal.text);
      else goalInput.removeAttribute('aria-valuetext');
    }
    if (goalNote) {
      goalNote.textContent = goal.text;
      goalNote.dataset.tone = goal.tone;
      goalNote.title = goal.goal === null
        ? 'Set a points goal per race from 1 to 500; it is saved with the panel.'
        : `Saved races at or above ${goal.goal} points: ${goal.hits} of ${goal.races} races. Best ${goal.best === null ? '—' : goal.best} points.`;
    }

    const measured = raceHistory.filter((row) => racePointsFor(row && row.wpm, row && row.acc) !== null);
    const latest = measured.length ? measured[measured.length - 1] : null;
    const sessionWpm = Number(sessionTargetWpm()) || 0;
    const sessionAcc = Number(raceAccuracyGoal()) || 0;
    const planWpm = sessionWpm > 0
      ? Math.round(sessionWpm)
      : (latest ? (Number(latest.target) > 0 ? Math.round(Number(latest.target)) : Math.round(Number(latest.wpm))) : 0);
    const planAcc = sessionAcc > 0 ? Math.round(sessionAcc) : (latest ? Math.round(Number(latest.acc)) : 0);
    const savedWpm = disk.get(KEYS.scoreWpm, '');
    const savedAcc = disk.get(KEYS.scoreAcc, '');
    const fill = (input, saved, plan, empty) => {
      if (!input) return;
      const root = input.getRootNode ? input.getRootNode() : input.ownerDocument;
      const active = root && root.activeElement;
      if (active !== input) input.value = saved === '' || saved === null || saved === undefined ? '' : String(saved);
      input.placeholder = plan > 0 ? String(plan) : empty;
    };
    fill(wpmInput, savedWpm, planWpm, 'plan');
    fill(accInput, savedAcc, planAcc, 'plan');
    const what = scoreWhatIf(planWpm, planAcc, savedWpm, savedAcc);
    if (source) source.textContent = what.custom ? 'custom' : 'plan';
    if (!out) return what;
    if (!what.ready) {
      out.textContent = 'waiting for a race target and accuracy';
      out.dataset.tone = 'even';
      out.title = 'A WPM target and accuracy goal, or a saved race with both, are needed for the what-if.';
      return what;
    }
    const doc = out.ownerDocument;
    const head = doc.createElement('div');
    head.className = 'whatif-main';
    const points = doc.createElement('b');
    points.textContent = String(what.points);
    const detail = doc.createElement('span');
    detail.textContent = `${what.custom ? 'custom' : 'plan'} · ${what.wpm} wpm · ${what.acc}%`;
    head.append(points, detail);
    const line = doc.createElement('div');
    line.className = 'whatif-line';
    line.textContent = `+1 acc +${what.accGain.toFixed(1)} pts · +1 wpm +${what.wpmGain.toFixed(1)} pts · 1 acc ≈ ${what.accInWpm.toFixed(1)} wpm`;
    const xpBase = typeof xpBaseForPlace === 'function' ? xpBaseForPlace(1) : 480;
    const xpSpeed = Math.round(what.wpm) * 2;
    const xpAcc = typeof xpAccuracyTier === 'function' ? xpAccuracyTier(what.acc) : 0;
    const xpTotal = xpBase + xpSpeed + xpAcc;
    const xpLine = doc.createElement('div');
    xpLine.className = 'whatif-line';
    xpLine.textContent = `xp #1 ${xpTotal} = ${xpBase} base + ${xpSpeed} speed + ${xpAcc} acc`;
    out.replaceChildren(head, line, xpLine);
    out.dataset.tone = goal.goal !== null ? (what.points >= goal.goal ? 'good' : 'bad') : 'even';
    out.title = `Nitro Type points = (100 + WPM / 2) x accuracy / 100, truncated. XP = place 1 base + 2 x WPM + accuracy tier, without session bonuses. ${what.custom ? 'Custom what-if inputs override the plan.' : 'Using the current race plan.'}`;
    return what;
  }

  function paintHistoryVsAverage() {
    const wrap = panel.refs && panel.refs.historyVs;
    if (!wrap) return null;
    const windowLimit = currentCompareWindow();
    const cmp = historyVsAverage(raceHistory, windowLimit);
    const winBox = panel.refs.historyVsWindow;
    if (winBox) {
      winBox.querySelectorAll('[data-window]').forEach((btn) => {
        btn.setAttribute('aria-pressed', String(compareWindowValue(btn.dataset.window) === windowLimit));
      });
    }
    const exportBtn = panel.refs.historyVsExport;
    const csvBtn = panel.refs.historyVsCsv;
    if (!cmp.races) {
      wrap.hidden = true;
      if (exportBtn) exportBtn.disabled = true;
      if (csvBtn) csvBtn.disabled = true;
      if (panel.refs.historyVsChart) panel.refs.historyVsChart.replaceChildren();
      if (panel.refs.historyVsRows) panel.refs.historyVsRows.replaceChildren();
      if (panel.refs.historyVsSummary) panel.refs.historyVsSummary.textContent = '';
      return cmp;
    }
    wrap.hidden = false;
    if (exportBtn) exportBtn.disabled = false;
    if (csvBtn) csvBtn.disabled = false;
    const owner = wrap.ownerDocument;

    const chart = panel.refs.historyVsChart;
    if (chart) {
      chart.setAttribute('aria-label',
        `Last ${cmp.races} races WPM against your average of ${Math.round(cmp.avgWpm)} WPM: `
        + cmp.rows.map((row) => Math.round(row.wpm)).join(', '));
      const nodes = cmp.chart.bars.map((bar) => {
        const el = owner.createElement('div');
        el.className = 'vsavg-bar';
        el.dataset.tone = bar.tone;
        el.style.transform = `scaleY(${(bar.pct / 100).toFixed(3)})`;
        const delta = bar.deltaWpm;
        el.title = `${Math.round(bar.wpm)} wpm · ${delta > 0 ? '+' : ''}${delta.toFixed(1)} vs avg`;
        return el;
      });
      const avg = owner.createElement('div');
      avg.className = 'vsavg-avg';
      avg.style.bottom = cmp.chart.avgPct.toFixed(1) + '%';
      avg.title = `average ${Math.round(cmp.avgWpm)} wpm on ${cmp.baselineRaces} prior race${cmp.baselineRaces === 1 ? '' : 's'}`;
      nodes.push(avg);
      chart.replaceChildren(...nodes);
    }

    const rowsBox = panel.refs.historyVsRows;
    if (rowsBox) {
      const rows = [];
      const addRow = (metric, recentText, priorText, deltaText, tone, hint) => {
        const row = owner.createElement('div');
        row.className = 'vsavg-row';
        row.dataset.metric = metric;
        row.dataset.tone = tone;
        row.title = hint;
        const label = owner.createElement('span');
        label.textContent = metric;
        const values = owner.createElement('b');
        values.textContent = `${recentText} / ${priorText}`;
        const delta = owner.createElement('i');
        delta.textContent = deltaText;
        row.append(label, values, delta);
        rows.push(row);
      };
      const signed = (value, digits = 0) => `${value > 0 ? '+' : ''}${digits ? value.toFixed(digits) : Math.round(value)}`;
      const hint = `Last ${cmp.races} race${cmp.races === 1 ? '' : 's'} average vs ${cmp.baselineRaces} earlier race${cmp.baselineRaces === 1 ? '' : 's'} average.`;
      addRow('wpm', String(Math.round(cmp.recentAvgWpm)), String(Math.round(cmp.avgWpm)), signed(cmp.deltaWpm), cmp.toneWpm, hint);
      if (cmp.deltaAcc !== null) {
        addRow('acc', `${Math.round(cmp.recentAvgAcc)}%`, `${Math.round(cmp.avgAcc)}%`, `${signed(cmp.deltaAcc)}%`, cmp.toneAcc, hint);
      }
      if (cmp.deltaErrors !== null) {
        addRow('misses', cmp.recentAvgErrors.toFixed(1), cmp.avgErrors.toFixed(1), signed(cmp.deltaErrors, 1), cmp.toneErrors, `${hint} Lower misses is better.`);
      }
      rowsBox.replaceChildren(...rows);
    }

    const summary = panel.refs.historyVsSummary;
    if (summary) {
      summary.textContent = cmp.text;
      summary.title = `Last ${cmp.races} measured race${cmp.races === 1 ? '' : 's'} against the average of the ${cmp.baselineRaces} earlier race${cmp.baselineRaces === 1 ? '' : 's'}.`;
    }
    return cmp;
  }

  // Consistency line: only painted from three measured races on, with the
  // coefficient-of-variation reading explained in the tooltip.
  function paintHistoryConsistency(rows) {
    const node = panel.refs && panel.refs.historyConsistency;
    if (!node) return null;
    const info = historyConsistency(rows);
    node.textContent = info.text;
    node.style.display = info.text ? 'block' : 'none';
    node.dataset.tone = info.tone;
    node.title = info.text
      ? 'Consistency is 100% when every measured race has the same WPM: 100 × (1 − standard deviation ÷ mean), over the latest 20 measured races. Three races minimum.'
      : 'Saved races with WPM are needed: three minimum.';
    return info;
  }

  // Accuracy trend: flat line with a dashed average across the same sample of
  // measured races that carry a real accuracy. Three races are the minimum.
  function paintHistoryAccuracyTrend(rows) {
    const box = panel.refs && panel.refs.historyAccuracyTrend;
    if (!box) return null;
    const info = historyAccuracyTrend(rows);
    if (!info.text) {
      box.hidden = true;
      box.replaceChildren();
      return info;
    }
    const doc = box.ownerDocument;
    const wrap = doc.createElement('div');
    wrap.className = 'acc-head';
    const label = doc.createElement('b');
    label.textContent = `accuracy trend · ${info.races} races`;
    const value = doc.createElement('span');
    value.textContent = `avg ${info.avg}% · last ${info.latest}% · ${info.delta > 0 ? '+' : ''}${info.delta.toFixed(1)}`;
    wrap.append(label, value);
    const ns = 'http://www.w3.org/2000/svg';
    const svg = doc.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'acc-svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', info.text);
    const avg = doc.createElementNS(ns, 'line');
    avg.setAttribute('class', 'acc-avg-line');
    avg.setAttribute('x1', '0');
    avg.setAttribute('x2', '100');
    avg.setAttribute('y1', info.avgPct.toFixed(1));
    avg.setAttribute('y2', info.avgPct.toFixed(1));
    avg.setAttribute('vector-effect', 'non-scaling-stroke');
    const line = doc.createElementNS(ns, 'path');
    line.setAttribute('class', 'acc-line');
    line.setAttribute('d', info.path);
    line.setAttribute('vector-effect', 'non-scaling-stroke');
    svg.append(avg, line);
    const hint = doc.createElement('div');
    hint.className = 'acc-foot';
    hint.textContent = `range ${info.min}%–${info.max}% · dashed line is avg ${info.avg}%`;
    box.replaceChildren(wrap, svg, hint);
    box.dataset.tone = info.tone;
    box.title = `${info.text}. Accuracy of the last ${info.races} measured races with a real accuracy; the dashed line is their average.`;
    box.hidden = false;
    return info;
  }

  // Best local hour and weekday: only buckets with the minimum sample are
  // named; a short history hides the line instead of inventing a peak.
  function paintHistoryTimeBreakdown(rows) {
    const node = panel.refs && panel.refs.historyTimeBreakdown;
    if (!node) return null;
    const info = historyTimeBreakdown(rows);
    node.textContent = info.text;
    node.style.display = info.text ? 'block' : 'none';
    node.title = info.text
      ? `Local time from each race timestamp. Only hours and weekdays with at least ${info.minSample} measured races are named.`
      : `Saved races with WPM and a timestamp are needed: at least ${info.minSample} in one hour or weekday.`;
    return info;
  }

  // Flat detail sheet under the table. Built with nodes from the saved row;
  // closing it clears the row highlight.
  function paintHistoryDetail(item) {
    const detail = panel.refs && panel.refs.historyDetail;
    if (!detail) return null;
    if (!item) {
      detail.hidden = true;
      detail.replaceChildren();
      return null;
    }
    const owner = detail.ownerDocument;
    const info = historyDetail(item);
    const head = owner.createElement('div');
    head.className = 'hist-detail-head';
    const title = owner.createElement('b');
    title.textContent = info.title;
    const close = owner.createElement('button');
    close.type = 'button';
    close.className = 'act hist-detail-close';
    close.dataset.histDetailClose = '1';
    close.textContent = 'close';
    close.setAttribute('aria-label', 'Close race detail');
    head.append(title, close);
    const grid = owner.createElement('div');
    grid.className = 'hist-detail-grid';
    for (const line of info.lines) {
      const cell = owner.createElement('div');
      cell.className = 'hist-detail-cell';
      cell.dataset.key = line.key;
      const key = owner.createElement('span');
      key.textContent = line.label;
      const value = owner.createElement('b');
      value.textContent = line.value;
      cell.append(key, value);
      grid.append(cell);
    }
    detail.replaceChildren(head, grid);
    detail.hidden = false;
    return info;
  }

  function closeHistoryDetail() {
    panel.historyDetailIdx = null;
    const box = panel.refs && panel.refs.history;
    if (box) {
      box.querySelectorAll('.hist-row').forEach((row) => row.setAttribute('aria-pressed', 'false'));
    }
    paintHistoryDetail(null);
  }

  function renderHistory() {
    const box = panel.refs && panel.refs.history;
    if (!box) return;
    paintHistoryChart();
    paintHistoryVsAverage();
    paintRaceGoal();
    paintScoreWhatIf();
    const filterValue = historyFilterValue(currentHistoryFilter());
    const sortValue = historySortValue(currentHistorySort());
    if (panel.refs.historyFilter) panel.refs.historyFilter.value = filterValue;
    if (panel.refs.historySort) panel.refs.historySort.value = sortValue;
    paintHistoryConsistency(raceHistory);
    paintHistoryAccuracyTrend(raceHistory);
    paintHistoryTimeBreakdown(raceHistory);
    const reportNode = panel.refs && panel.refs.historyReport;
    if (reportNode) {
      const report = lastRaceReport(raceHistory);
      reportNode.textContent = report.text;
      reportNode.style.display = report.text ? 'block' : 'none';
      reportNode.title = report.text
        ? 'Last saved race: speed, accuracy, misses and duration from the measured race.'
        : 'No saved race yet.';
    }
    const targetNode = panel.refs && panel.refs.historyTargetSummary;
    if (targetNode) {
      const target = historyTargetSummary(raceHistory);
      targetNode.textContent = target.races ? target.text : '';
      targetNode.style.display = target.races ? 'block' : 'none';
    }
    const swingNode = panel.refs && panel.refs.historySwing;
    if (swingNode) {
      const swing = historySwing(raceHistory);
      const streak = historyWinStreak(raceHistory);
      const trend = historyWpmTrend(raceHistory);
      const parts = [trend.text, swing.text, streak.text].filter(Boolean);
      swingNode.textContent = parts.join(' · ');
      swingNode.style.display = parts.length ? 'block' : 'none';
      swingNode.title = parts.length
        ? `Five-race WPM average, average distance from the median, and first places in a row.`
        : 'Saved races with WPM are needed.';
    }
    // A compact five-race table: real WPM against that race's target. It is
    // built with text nodes because the history comes from saved data.
    const compareBox = panel.refs && panel.refs.historyCompare;
    if (compareBox) {
      const owner = compareBox.ownerDocument;
      const compare = historyRaceCompare(raceHistory, 5);
      const nodes = compare.map((row) => {
        const line = owner.createElement('div');
        line.className = 'hist-compare-row';
        line.dataset.state = row.state;
        const name = owner.createElement('span');
        name.textContent = row.wpm + ' / ' + row.target + ' wpm';
        const gap = owner.createElement('b');
        gap.textContent = (row.delta > 0 ? '+' : '') + row.delta;
        line.append(name, gap);
        return line;
      });
      if (!nodes.length) {
        const empty = owner.createElement('div');
        empty.className = 'hist-compare-empty';
        empty.textContent = 'no race has a target yet';
        nodes.push(empty);
      }
      compareBox.replaceChildren(...nodes);
    }
    paintHistoryHitRate(panel.refs && panel.refs.historyHitRate, raceHistory);

    // Rows are built with nodes: history comes from saved data and
    // you don't need to go through innerHTML or escape attributes by hand.
    const ownerDoc = box.ownerDocument;

    if (!raceHistory.length) {
      const empty = ownerDoc.createElement('div');
      empty.className = 'hist-empty';
      empty.textContent = 'no races yet';
      box.replaceChildren(empty);
      if (panel.refs.historyFilterNote) panel.refs.historyFilterNote.textContent = '';
      panel.historyDetailIdx = null;
      paintHistoryDetail(null);
      if (reportNode) {
        reportNode.textContent = '';
        reportNode.style.display = 'none';
      }

      // When you clear the history, the footer cannot keep the average it had before.
      if (panel.refs.foot) {
        panel.refs.foot.style.display = 'none';
        setText(panel.refs.avg, '—');
        setText(panel.refs.best, '—');
      }
      return;
    }

    const filtered = historyFilterRows(raceHistory, filterValue, sortValue);
    const filterNote = panel.refs && panel.refs.historyFilterNote;
    if (filterNote) {
      filterNote.textContent = filtered.text;
      filterNote.title = `Saved races filtered by ${filtered.filter} and sorted by ${filtered.sort}. The table shows up to 10 rows; stats cover every matching race.`;
    }
    if (!filtered.rows.length) {
      const empty = ownerDoc.createElement('div');
      empty.className = 'hist-empty';
      empty.textContent = 'no races match this filter';
      box.replaceChildren(empty);
      panel.historyDetailIdx = null;
      paintHistoryDetail(null);
      if (panel.refs.foot) panel.refs.foot.style.display = 'none';
      return;
    }
    const selectedIdx = Number.isInteger(panel.historyDetailIdx)
      && panel.historyDetailIdx >= 0 && panel.historyDetailIdx < raceHistory.length
      && filtered.matchedRows.includes(raceHistory[panel.historyDetailIdx])
      ? panel.historyDetailIdx : null;
    panel.historyDetailIdx = selectedIdx;
    paintHistoryDetail(selectedIdx === null ? null : raceHistory[selectedIdx]);

    // Newest first by default. Time and place are what you look at when you
    // return: the age column said nothing and the XP was lost in the report.
    const frag = ownerDoc.createDocumentFragment();
    filtered.rows
      .forEach((item) => {
        // Deviation from that race's target. Green if it falls within +-2%, which is
        // where autocalibration should keep it.
        const dev = Number.isFinite(item.target) && item.target > 0
          ? ((item.wpm - item.target) / item.target) * 100
          : null;

        const place = Number(item.place);
        const placeText = Number.isFinite(place) && place > 0 ? '#' + place : '—';
        const medal = Number.isFinite(place) && place >= 1 && place <= 3 ? String(place) : '';
        const xp = Number(item.xp);
        const xpText = Number.isFinite(xp) && xp > 0 ? '+' + Math.round(xp) : '—';
        const cash = Number(item.cash);
        // Official WPM meta package (server watch). `wpm` is already the official
        // value when the package carries it; the model value is stacked below in the
        // same cell: next to it there is no room in the column, and it pushed the
        // deviation off the card.
        const model = Number(item.modelWpm);
        const modelText = Number.isFinite(model) && model > 0 ? 'model ' + Math.round(model) : '';
        const server = Number(item.serverWpm);
        const nitroChars = Number(item.nitroChars);
        const nitroWords = Number(item.nitroWords);
        const title = [
          clockText(item.at) || '—',
          Number.isFinite(place) && place > 0 ? '#' + place : null,
          Number.isFinite(xp) && xp > 0 ? '+' + Math.round(xp) + ' xp' : null,
          Number.isFinite(cash) && cash > 0 ? '+$' + Math.round(cash).toLocaleString('en-US') : null,
          accInt(item.acc) + '% acc',
          raceSeconds(item) !== null ? raceSeconds(item).toFixed(1) + ' s' : null,
          item.errors !== null && item.errors !== undefined && item.errors !== '' && Number.isFinite(Number(item.errors)) ? Math.max(0, Math.round(Number(item.errors))) + ' misses' : null,
          item.typedChars !== null && item.typedChars !== undefined && item.typedChars !== '' && Number.isFinite(Number(item.typedChars)) ? Math.max(0, Math.round(Number(item.typedChars))) + ' typed' : null,
          'model ' + Math.round(Number.isFinite(model) && model > 0 ? model : item.wpm) + ' wpm',
          Number.isFinite(server) && server > 0 ? 'server ' + Math.round(server) + ' wpm (packet clock)' : null,
          nitroChars > 0 ? 'nitro ' + (nitroWords || 1) + ' word · ' + nitroChars + ' ch' : null,
          Number.isFinite(item.target) ? 'target ' + item.target + ' wpm' : null,
        ].filter(Boolean).join(' · ');

        const row = ownerDoc.createElement('div');
        row.className = 'hist-row';
        row.title = title;
        const idx = raceHistory.indexOf(item);
        row.dataset.idx = String(idx);
        row.tabIndex = 0;
        row.setAttribute('role', 'button');
        row.setAttribute('aria-pressed', String(idx >= 0 && idx === selectedIdx));
        row.setAttribute('aria-label', `Show race detail: ${title || 'saved race'}`);
        const openDetail = () => {
          panel.historyDetailIdx = idx;
          box.querySelectorAll('.hist-row').forEach((el) => {
            el.setAttribute('aria-pressed', String(Number(el.dataset.idx) === idx));
          });
          paintHistoryDetail(item);
        };
        row.addEventListener('click', openDetail);
        row.addEventListener('keydown', (event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          event.stopPropagation();
          openDetail();
        });

        const timeCell = ownerDoc.createElement('span');
        timeCell.textContent = clockText(item.at) || '—';

        const placeCell = ownerDoc.createElement('b');
        placeCell.className = 'place';
        if (medal) placeCell.dataset.medal = medal;
        placeCell.textContent = placeText;

        const xpCell = ownerDoc.createElement('b');
        xpCell.className = 'xp';
        xpCell.textContent = xpText;

        const wpmCell = ownerDoc.createElement('b');
        wpmCell.className = 'wpm';
        if (nitroChars > 0) {
          const nitroTag = ownerDoc.createElement('i');
          nitroTag.className = 'nitro-tag';
          nitroTag.setAttribute('aria-label', 'nitro');
          nitroTag.textContent = 'N';
          wpmCell.append(nitroTag);
        }
        wpmCell.append(String(Math.round(item.wpm)));
        if (modelText) {
          const modelCell = ownerDoc.createElement('span');
          modelCell.className = 'model';
          modelCell.textContent = modelText;
          wpmCell.append(modelCell);
        }

        const accCell = ownerDoc.createElement('b');
        accCell.className = 'acc';
        accCell.textContent = Number.isFinite(Number(item.acc)) ? accInt(item.acc) + '%' : '—';

        const devCell = ownerDoc.createElement('b');
        devCell.className = 'dev';
        if (dev !== null) {
          devCell.dataset.good = Math.abs(dev) <= 2 ? '1' : '0';
          devCell.textContent = (dev >= 0 ? '+' : '-') + Math.round(Math.abs(dev)) + '%';
        }

        row.append(timeCell, placeCell, xpCell, wpmCell, accCell, devCell);
        frag.append(row);
      });
    box.replaceChildren(frag);

    // Average and best of what is shown: at a glance, whether it is on trend or
    // the last race was a loose peak.
    const stats = historyStats(filtered.rows);
    if (panel.refs.foot) {
      panel.refs.foot.style.display = stats ? 'flex' : 'none';
      if (stats) {
        setText(panel.refs.avg, `${Math.round(stats.avgWpm)} · ${accInt(stats.avgAcc)}%`);
        setText(panel.refs.best, String(Math.round(stats.bestWpm)));
      }
    }
  }

