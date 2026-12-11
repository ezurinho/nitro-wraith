'use strict';

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

const api = loadFragment('34-history-chart.js', ['historyChartSeries'], {
  CONFIG: { historySize: 10 },
});

test('the chart keeps the last ten races and both lines', () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({ wpm: 210 + i, target: 217 }));
  const chart = api.historyChartSeries(rows, 420, 104, 10);
  assert.equal(chart.rows, 10);
  assert.equal(chart.wpm.length, 10);
  assert.equal(chart.target.length, 10);
  assert.ok(chart.wpmPath.startsWith('M'));
  assert.ok(chart.targetPath.startsWith('M'));
  assert.ok(chart.min < 217 && chart.max > 217);
  assert.ok(chart.wpm.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y)));
});

test('a missing target leaves the real WPM line intact', () => {
  const chart = api.historyChartSeries([
    { wpm: 180, target: 200 },
    { wpm: 178, target: null },
  ]);
  assert.equal(chart.wpm.length, 2);
  assert.equal(chart.target[1].y, null);
  assert.ok(!chart.targetPath.includes('NaN'));
});

test('an empty history clears the chart', () => {
  const chart = api.historyChartSeries([]);
  assert.equal(chart.rows, 0);
  assert.equal(chart.wpmPath, '');
  assert.equal(chart.targetPath, '');
});

test('one race sits in the middle instead of dividing by zero', () => {
  const chart = api.historyChartSeries([{ wpm: 217, target: 217 }], 300, 100, 10);
  assert.equal(chart.wpm.length, 1);
  assert.equal(chart.wpm[0].x, 150);
});

summary('history chart');
