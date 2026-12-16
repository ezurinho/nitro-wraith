'use strict';

// Round 65: last races against the average of the earlier races. WPM, accuracy
// and misses in one comparison, a flat bar chart and a JSON export. Pure
// helpers plus the shipped wiring, no DOM.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const api = loadFragment('34-history-chart.js', ['historyVsAverage', 'compareExport'], {
  CONFIG: { historySize: 50 },
});

function source(file) {
  return fs.readFileSync(path.join(ROOT, file), 'utf8');
}

function rowsFor(prior, recent) {
  return prior.concat(recent).map((row, index) => ({
    at: 1700000000000 + index * 60000,
    ...row,
  }));
}

test('last five races are compared with the average of the earlier races', () => {
  const prior = Array.from({ length: 5 }, () => ({ wpm: 100, acc: 95, errors: 4 }));
  const recent = [
    { wpm: 108, acc: 97, errors: 2 },
    { wpm: 110, acc: 98, errors: 1 },
    { wpm: 112, acc: 98, errors: 2 },
    { wpm: 109, acc: 98, errors: 1 },
    { wpm: 111, acc: 99, errors: 1 },
  ];
  const cmp = api.historyVsAverage(rowsFor(prior, recent));
  assert.equal(cmp.races, 5);
  assert.equal(cmp.baselineRaces, 5);
  assert.equal(cmp.total, 10);
  assert.equal(cmp.avgWpm, 100);
  assert.equal(cmp.recentAvgWpm, 110);
  assert.equal(cmp.deltaWpm, 10);
  assert.equal(cmp.toneWpm, 'good');
  assert.equal(cmp.avgAcc, 95);
  assert.equal(cmp.recentAvgAcc, 98);
  assert.equal(cmp.deltaAcc, 3);
  assert.equal(cmp.toneAcc, 'good');
  assert.equal(cmp.avgErrors, 4);
  assert.equal(cmp.recentAvgErrors, 1.4);
  assert.equal(cmp.deltaErrors, -2.6);
  assert.equal(cmp.toneErrors, 'good', 'fewer misses than the average is good');
  assert.equal(cmp.rows.length, 5);
  assert.equal(cmp.rows[0].deltaWpm, 8);
  assert.equal(cmp.rows[4].deltaWpm, 11);
  assert.equal(cmp.chart.bars.length, 5);
  assert.ok(cmp.chart.avgPct > 0 && cmp.chart.avgPct < 100);
  assert.ok(cmp.chart.bars.every((bar) => bar.pct >= 2 && bar.pct <= 100));
  assert.ok(cmp.chart.bars.every((bar) => bar.pct > cmp.chart.avgPct));
  assert.match(cmp.text, /^vs avg 100 wpm \(5 prior\) · \+10 wpm · \+3% acc · -2\.6 misses$/);
});

test('a slow recent window is marked below the average', () => {
  const rows = rowsFor(
    Array.from({ length: 4 }, () => ({ wpm: 120, acc: 99, errors: 1 })),
    [{ wpm: 100, acc: 95, errors: 3 }, { wpm: 104, acc: 96, errors: 2 }],
  );
  const cmp = api.historyVsAverage(rows, 2);
  assert.equal(cmp.races, 2);
  assert.equal(cmp.baselineRaces, 4);
  assert.equal(cmp.deltaWpm, -18);
  assert.equal(cmp.toneWpm, 'bad');
  assert.equal(cmp.toneAcc, 'bad');
  assert.equal(cmp.toneErrors, 'bad', 'more misses than the average is bad');
  assert.match(cmp.text, /-18 wpm/);
});

test('two races compare the newest one with the one before it', () => {
  const cmp = api.historyVsAverage([{ wpm: 100, acc: 96, errors: 2 }, { wpm: 105, acc: 98, errors: 1 }]);
  assert.equal(cmp.races, 1);
  assert.equal(cmp.baselineRaces, 1);
  assert.equal(cmp.deltaWpm, 5);
  assert.equal(cmp.deltaAcc, 2);
  assert.equal(cmp.deltaErrors, -1);
  assert.equal(cmp.rows.length, 1);
  assert.equal(cmp.chart.bars.length, 1);
});

test('missing accuracy and misses are omitted, never invented as zero', () => {
  const cmp = api.historyVsAverage([{ wpm: 100 }, { wpm: 110 }]);
  assert.equal(cmp.deltaWpm, 10);
  assert.equal(cmp.avgAcc, null);
  assert.equal(cmp.recentAvgAcc, null);
  assert.equal(cmp.deltaAcc, null);
  assert.equal(cmp.avgErrors, null);
  assert.equal(cmp.deltaErrors, null);
  assert.equal(cmp.text, 'vs avg 100 wpm (1 prior) · +10 wpm');
  const onlyRecentAcc = api.historyVsAverage([
    { wpm: 100, acc: null, errors: null },
    { wpm: 110, acc: 98, errors: 1 },
  ]);
  assert.equal(onlyRecentAcc.deltaAcc, null, 'a baseline without accuracy cannot compare');
  assert.equal(onlyRecentAcc.deltaErrors, null);
});

test('invalid rows and values stay out of the comparison', () => {
  const rows = [
    { wpm: null, acc: 99, errors: 1 },
    { wpm: '', acc: 99, errors: 1 },
    { wpm: 100, acc: 0, errors: -2 },
    { wpm: 100, acc: 101, errors: 'x' },
    { wpm: 110, acc: 98, errors: 1 },
  ];
  const cmp = api.historyVsAverage(rows);
  assert.equal(cmp.total, 3, 'only the three rows with a real WPM count');
  assert.equal(cmp.races, 1);
  assert.equal(cmp.baselineRaces, 2);
  assert.equal(cmp.avgAcc, null, 'accuracy 0 and 101 are not samples');
  assert.equal(cmp.avgErrors, null, 'negative and text misses are not samples');
  assert.equal(cmp.recentAvgAcc, 98);
  assert.equal(cmp.recentAvgErrors, 1);
});

test('fewer than two measured races has no comparison and no export', () => {
  for (const rows of [[], [{ wpm: 100, acc: 99 }], [{ wpm: null }, { wpm: '' }], null]) {
    const cmp = api.historyVsAverage(rows);
    assert.equal(cmp.races, 0);
    assert.equal(cmp.text, '');
    assert.equal(cmp.chart.bars.length, 0);
    assert.equal(api.compareExport(rows), null);
  }
});

test('a flat history keeps the chart finite', () => {
  const cmp = api.historyVsAverage([{ wpm: 100 }, { wpm: 100 }, { wpm: 100 }]);
  assert.equal(cmp.deltaWpm, 0);
  assert.equal(cmp.toneWpm, 'even');
  assert.ok(Number.isFinite(cmp.chart.avgPct));
  assert.ok(cmp.chart.bars.every((bar) => Number.isFinite(bar.pct)));
  assert.ok(cmp.chart.avgPct > 0 && cmp.chart.avgPct < 100);
});

test('the limit caps the recent window and keeps at least one prior race', () => {
  const rows = Array.from({ length: 8 }, (_, i) => ({ wpm: 100 + i }));
  const three = api.historyVsAverage(rows, 3);
  assert.equal(three.races, 3);
  assert.equal(three.baselineRaces, 5);
  assert.equal(three.recentAvgWpm, 106);
  const one = api.historyVsAverage(rows, 1);
  assert.equal(one.races, 1);
  assert.equal(one.baselineRaces, 7);
  const huge = api.historyVsAverage(rows, 99);
  assert.equal(huge.races, 4, 'the recent window never outnumbers the baseline');
  assert.equal(huge.baselineRaces, 4);
  const six = api.historyVsAverage(rows.slice(0, 6), 5);
  assert.equal(six.races, 3, 'six races compare three against three');
  assert.equal(six.baselineRaces, 3);
});

test('compareExport carries schema, aggregates and recent rows', () => {
  const rows = rowsFor(
    [{ wpm: 100, acc: 95, errors: 4 }, { wpm: 100, acc: 95, errors: 4 }],
    [{ wpm: 110, acc: 98, errors: 1 }, { wpm: 112, acc: 98, errors: 2 }],
  );
  const payload = api.compareExport(rows, 1700000000000, 5);
  assert.equal(payload.schema, 'nitro-wraith-compare');
  assert.equal(payload.version, 1);
  assert.equal(payload.generatedAt, new Date(1700000000000).toISOString());
  assert.equal(payload.limit, 5);
  assert.equal(payload.measuredRaces, 4);
  const plain = (value) => JSON.parse(JSON.stringify(value));
  assert.deepEqual(plain(payload.baseline), { races: 2, avgWpm: 100, avgAcc: 95, avgErrors: 4 });
  assert.deepEqual(plain(payload.recent), { races: 2, avgWpm: 111, avgAcc: 98, avgErrors: 1.5 });
  assert.deepEqual(plain(payload.delta), { wpm: 11, acc: 3, errors: -2.5 });
  assert.equal(payload.races.length, 2);
  assert.equal(payload.races[0].wpm, 110);
  assert.equal(payload.races[0].deltaWpm, 10);
  assert.equal(payload.races[1].deltaErrors, -2);
});

test('the panel card, refs, action, export and styles are wired', () => {
  const html = source('src/83-panel-html.js');
  for (const field of ['historyVs', 'historyVsChart', 'historyVsRows', 'historyVsSummary', 'historyVsExport']) {
    assert.match(html, new RegExp(`data-field="${field}"`), `missing ${field} in the panel markup`);
  }
  assert.match(source('src/80a0-panel-refs.js'), /historyVs: pick\('\[data-field="historyVs"\]'\)/);
  assert.match(source('src/80a0-panel-refs.js'), /historyVsExport: pick\('\[data-field="historyVsExport"\]'\)/);
  assert.match(source('src/80a0-panel-actions.js'), /panel\.refs\.historyVsExport\.addEventListener\('click'[\s\S]*?exportCompareJson\(\)/);
  assert.match(source('src/32-history.js'), /function exportCompareJson\(\)/);
  assert.match(source('src/32-history.js'), /nitrotype-compare-\$\{stamp\}\.json/);
  assert.match(source('src/80d-panel-history.js'), /function paintHistoryVsAverage\(\)/);
  assert.match(source('src/80d-panel-history.js'), /paintHistoryVsAverage\(\);/);
  assert.match(source('src/79-panel-css.js'), /\.vsavg-bar\[data-tone="good"\]/);
  assert.match(source('src/79-panel-css.js'), /\.vsavg-row\[data-tone="bad"\]/);
});

summary('history vs average');
