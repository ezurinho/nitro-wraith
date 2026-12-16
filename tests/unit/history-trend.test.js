'use strict';

// Round 69: accuracy trend sparkline with average line, best local hour/day
// with a minimum sample and arrow-key navigation between saved race rows.
// Pure helpers plus the shipped wiring, no DOM.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const api = loadFragment('34-history-chart.js', [
  'historyAccuracyTrend',
  'historyTimeBreakdown',
], { CONFIG: { historySize: 50 } });

function source(file) {
  return fs.readFileSync(path.join(ROOT, file), 'utf8');
}

const localAt = (year, month, day, hour) => new Date(year, month, day, hour, 5, 0).getTime();

test('accuracy trend needs three measured rows and skips missing accuracy', () => {
  assert.equal(api.historyAccuracyTrend([]).text, '');
  assert.equal(api.historyAccuracyTrend([{ wpm: 100, acc: 98 }, { wpm: 110, acc: 96 }]).text, '');
  assert.equal(api.historyAccuracyTrend([
    { wpm: 100, acc: 95 }, { wpm: 110, acc: 96 }, { wpm: 105, acc: 0 },
    { wpm: 105, acc: null }, { wpm: 105, acc: '' }, { wpm: 105, acc: 101 },
    { wpm: null, acc: 99 }, { wpm: 0, acc: 99 }, null,
  ]).text, '');
});

test('accuracy trend averages the sample and reports the last race delta', () => {
  const rows = [
    { wpm: 90, target: 100, acc: 90, at: 1000 },
    { wpm: 100, target: 100, acc: 98, at: 2000 },
    { wpm: 110, target: 100, acc: 96, at: 3000 },
    { wpm: 101, target: 100, acc: 97, at: 4000 },
    { wpm: 95, target: null, acc: 94, at: 5000 },
    { wpm: null, target: 100, acc: 99, at: 6000 },
    { wpm: 105, target: 104, acc: 99, at: 7000 },
  ];
  const trend = api.historyAccuracyTrend(rows);
  assert.equal(trend.races, 6);
  assert.equal(trend.avg, 96);
  assert.equal(trend.latest, 99);
  assert.equal(trend.delta, 3.3);
  assert.equal(trend.tone, 'good');
  assert.equal(trend.min, 90);
  assert.equal(trend.max, 99);
  assert.equal(trend.text, 'accuracy avg 96% · last 99% · +3.3 vs avg · 6 races');
  assert.equal(trend.path.split(' L').length, 6);
  assert.match(trend.path, /^M0\.0 \d/);
  assert.ok(trend.avgPct > 0 && trend.avgPct < 100);
  assert.equal(trend.points.length, 6);

  const flat = api.historyAccuracyTrend([
    { wpm: 100, acc: 95 }, { wpm: 100, acc: 95 }, { wpm: 100, acc: 95 },
  ]);
  assert.equal(flat.avg, 95);
  assert.equal(flat.delta, 0);
  assert.equal(flat.tone, 'even');
  assert.equal(flat.avgPct, 50);
  assert.equal(flat.points.every((point) => point.y === 50), true);
  assert.equal(flat.text, 'accuracy avg 95% · last 95% · 0.0 vs avg · 3 races');

  const dropping = api.historyAccuracyTrend([
    { wpm: 100, acc: 100 }, { wpm: 100, acc: 98 }, { wpm: 100, acc: 90 },
  ]);
  assert.equal(dropping.avg, 96);
  assert.equal(dropping.latest, 90);
  assert.equal(dropping.delta, -6);
  assert.equal(dropping.tone, 'bad');
  assert.equal(dropping.text, 'accuracy avg 96% · last 90% · -6.0 vs avg · 3 races');
});

test('accuracy trend keeps only the newest ten measured accuracy rows', () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({ wpm: 100, acc: 80 + i }));
  const trend = api.historyAccuracyTrend(rows);
  assert.equal(trend.races, 10);
  assert.equal(trend.min, 82);
  assert.equal(trend.max, 91);
  assert.equal(trend.latest, 91);
});

test('best hour and weekday need three measured races per bucket', () => {
  const rows = [
    { wpm: 100, at: localAt(2026, 0, 5, 10) },
    { wpm: 115, at: localAt(2026, 0, 12, 10) },
    { wpm: 106, at: localAt(2026, 0, 19, 10) },
    { wpm: 90, at: localAt(2026, 0, 6, 16) },
    { wpm: 94, at: localAt(2026, 0, 13, 16) },
    { wpm: 101, at: localAt(2026, 0, 20, 16) },
    { wpm: null, at: localAt(2026, 0, 20, 16) },
    { wpm: 130, at: 0 },
  ];
  const info = api.historyTimeBreakdown(rows);
  assert.equal(info.measured, 6);
  assert.equal(info.minSample, 3);
  assert.equal(info.hour.key, 10);
  assert.equal(info.hour.avg, 107);
  assert.equal(info.day.key, 1);
  assert.equal(info.day.avg, 107);
  assert.equal(info.text, 'best hour 10:00 · 107 wpm · 3 races · best day Mon · 107 wpm · 3 races');

  const thin = api.historyTimeBreakdown(rows.slice(0, 2));
  assert.equal(thin.text, '');
  assert.equal(thin.hour, null);
  assert.equal(thin.day, null);
  assert.equal(api.historyTimeBreakdown(rows.slice(0, 2), 2).hour.key, 10);
  assert.equal(api.historyTimeBreakdown(rows, 4).text, '');
  assert.equal(api.historyTimeBreakdown(null).text, '');
});

test('time breakdown prefers the bigger sample on a tie and the earlier bucket next', () => {
  const tie = [
    { wpm: 100, at: localAt(2026, 0, 5, 9) },
    { wpm: 100, at: localAt(2026, 0, 12, 9) },
    { wpm: 100, at: localAt(2026, 0, 19, 9) },
    { wpm: 100, at: localAt(2026, 0, 6, 8) },
    { wpm: 100, at: localAt(2026, 0, 13, 8) },
    { wpm: 100, at: localAt(2026, 0, 20, 8) },
    { wpm: 100, at: localAt(2026, 0, 27, 8) },
  ];
  const bigger = api.historyTimeBreakdown(tie);
  assert.equal(bigger.hour.key, 8);
  assert.equal(bigger.hour.races, 4);

  const earlier = api.historyTimeBreakdown(tie.slice(0, 3).concat(tie.slice(3, 6)));
  assert.equal(earlier.hour.key, 8);
  assert.equal(earlier.day.key, 1);
});

test('the accuracy trend, clock breakdown and arrow keys are wired in the panel', () => {
  const html = source('src/83-panel-html.js');
  for (const field of ['historyAccuracyTrend', 'historyTimeBreakdown']) {
    assert.match(html, new RegExp(`data-field="${field}"`), `${field} markup`);
  }
  const refs = source('src/80a0-panel-refs.js');
  for (const field of ['historyAccuracyTrend', 'historyTimeBreakdown']) {
    assert.match(refs, new RegExp(`${field}: pick`), `${field} ref`);
  }
  const painter = source('src/80d-panel-history.js');
  assert.match(painter, /function paintHistoryAccuracyTrend\(rows\)/);
  assert.match(painter, /function paintHistoryTimeBreakdown\(rows\)/);
  assert.match(painter, /paintHistoryAccuracyTrend\(raceHistory\)/);
  assert.match(painter, /paintHistoryTimeBreakdown\(raceHistory\)/);
  const actions = source('src/80a0-panel-actions.js');
  assert.match(actions, /event\.key !== 'ArrowDown' && event\.key !== 'ArrowUp'/);
  assert.match(actions, /rows\[next\]\.click\(\)/);
  const css = source('src/79-panel-css.js');
  assert.match(css, /\.acc-svg \{/);
  assert.match(css, /\.acc-line \{/);
  assert.match(css, /\.acc-avg-line \{/);
  assert.match(css, /@keyframes accLineIn/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  const pkg = JSON.parse(source('package.json'));
  assert.match(pkg.scripts.test, /tests\/unit\/history-trend\.test\.js/);
});

summary('history trend');
