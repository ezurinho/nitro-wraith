'use strict';

// 8.23.0: WPM per local day for the Last 7 days card: the mean of each day that
// has a measured race, oldest first, as SVG polyline points on a 0-100 x 0-28
// box. A day without a measured race stays a gap, never a zero.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const { dailyWpmSeries } = loadFragment('34-history-chart.js', ['dailyWpmSeries'], {
  CONFIG: { historySize: 50 },
});

const keyOf = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const today = new Date();
const TODAY = keyOf(today);
const at = (daysAgo, hour = 12) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysAgo, hour, 0, 0).getTime();

test('dailyWpmSeries returns seven empty points and no text without measured races', () => {
  for (const empty of [[], null, undefined, [{ acc: 99, at: at(0) }]]) {
    const chart = dailyWpmSeries(empty);
    assert.equal(chart.points.length, 7);
    assert.equal(chart.measured, 0);
    assert.equal(chart.polyline, '');
    assert.equal(chart.text, '');
    assert.equal(chart.min, 0);
    assert.equal(chart.max, 0);
    assert.ok(chart.points.every((p) => p.wpm === null && p.races === 0));
  }
  assert.equal(dailyWpmSeries([]).points[6].day, TODAY, 'the last point is today');
});

test('dailyWpmSeries averages each day and leaves gaps for days without races', () => {
  const rows = [
    { wpm: 60, at: at(0, 9) },
    { wpm: 62, at: at(0, 10) },
    { wpm: 64, at: at(0, 11) },
    { wpm: 80, at: at(1, 9) },
    { wpm: 90, at: at(1, 10) },
    { wpm: 70, at: at(3, 12) },
  ];
  const chart = dailyWpmSeries(rows);
  assert.equal(JSON.stringify(chart.points.map((p) => p.wpm)), JSON.stringify([null, null, null, 70, null, 85, 62]));
  assert.equal(JSON.stringify(chart.points.map((p) => p.races)), JSON.stringify([0, 0, 0, 1, 0, 2, 3]));
  assert.equal(chart.measured, 3);
  assert.equal(chart.min, 62);
  assert.equal(chart.max, 85);
  // index 3 (70): x 50, y 26 - (8/23)*22 = 18.3; index 5 (85): x 83.3, y 4;
  // index 6 (62): x 100, y 26. A lone day is its own segment, the joined pair is
  // a second one; the two segments are separated by a space.
  assert.equal(chart.polyline, '50,18.3 83.3,4 100,26');
  assert.equal(chart.text, 'wpm by day \u00b7 low 62 \u00b7 high 85');
});

test('dailyWpmSeries drops bad rows, rows older than seven days and future stamps', () => {
  const rows = [
    { wpm: null, at: at(0) },
    { wpm: 0, at: at(0) },
    { wpm: 'x', at: at(0) },
    { wpm: true, at: at(0) },
    { wpm: '', at: at(0) },
    { wpm: 60 },
    { wpm: 60, at: 0 },
    { wpm: 60, at: 'x' },
    { wpm: 60, at: at(7) },
    { wpm: 60, at: at(30) },
    { wpm: 60, at: at(-1) },
    { wpm: 71, at: at(6, 23) },
  ];
  const chart = dailyWpmSeries(rows);
  assert.equal(chart.measured, 1, 'only the 6-days-ago race counts');
  assert.equal(JSON.stringify(chart.points.map((p) => p.wpm)), JSON.stringify([71, null, null, null, null, null, null]));
  assert.equal(chart.polyline, '0,26');
  assert.equal(chart.text, 'wpm by day \u00b7 low 71 \u00b7 high 71');
});

test('dailyWpmSeries uses a flat line when every measured day has the same WPM', () => {
  const chart = dailyWpmSeries([{ wpm: 75, at: at(0) }, { wpm: 75, at: at(2) }]);
  assert.equal(chart.measured, 2);
  assert.equal(chart.polyline, '66.7,26 100,26');
  assert.equal(chart.text, 'wpm by day \u00b7 low 75 \u00b7 high 75');
});

test('shipped wiring: daily chart row, ref, paint, style and helper', () => {
  const html = fs.readFileSync(path.join(ROOT, 'src', '83-panel-html.js'), 'utf8');
  const refs = fs.readFileSync(path.join(ROOT, 'src', '80a0-panel-refs.js'), 'utf8');
  const paint = fs.readFileSync(path.join(ROOT, 'src', '77-panel-challenges.js'), 'utf8');
  const chart = fs.readFileSync(path.join(ROOT, 'src', '34-history-chart.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'src', '79-panel-css.js'), 'utf8');
  assert.match(html, /data-field="dailyChart"/);
  assert.match(refs, /dailyChart: pick\('\[data-field="dailyChart"\]'\)/);
  assert.match(paint, /dailyWpmSeries\(raceHistory\)/);
  assert.match(paint, /<svg viewBox="0 0 100 28" preserveAspectRatio="none"/);
  assert.match(chart, /function dailyWpmSeries\(rows, at = Date\.now\(\)\)/);
  assert.match(css, /\.day-chart polyline \{ fill: none; stroke: var\(--acc\)/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.day-chart \{ animation: none; \} \.reward-log-line \{ animation: none; \} \}/);
});

summary();
