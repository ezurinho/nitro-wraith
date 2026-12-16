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

  function renderHistory() {
    const box = panel.refs && panel.refs.history;
    if (!box) return;
    paintHistoryChart();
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

    // Most recent first. Time and place are what you look at when you return: the
    // age column said nothing and the XP was lost in the report.
    const frag = ownerDoc.createDocumentFragment();
    raceHistory
      .slice(-10)
      .reverse()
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
    const stats = historyStats(raceHistory.slice(-10));
    if (panel.refs.foot) {
      panel.refs.foot.style.display = stats ? 'flex' : 'none';
      if (stats) {
        setText(panel.refs.avg, `${Math.round(stats.avgWpm)} · ${accInt(stats.avgAcc)}%`);
        setText(panel.refs.best, String(Math.round(stats.bestWpm)));
      }
    }
  }

