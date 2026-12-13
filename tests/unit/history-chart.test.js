'use strict';

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

const api = loadFragment('34-history-chart.js', ['historyChartSeries', 'historyChartDots', 'historyTargetSummary', 'historyRaceCompare', 'historySwing', 'historyWpmTrend', 'historyHitRate'], {
  CONFIG: { historySize: 10 },
});

test('the swing reports the distance from the median pace', () => {
  const swing = api.historySwing([
    { wpm: 200 }, { wpm: 220 }, { wpm: 240 }, { wpm: 260 },
  ]);
  assert.equal(swing.races, 4);
  assert.equal(swing.swing, 20);
  assert.equal(swing.text, 'swing ±20 wpm');
  assert.equal(api.historySwing([{ wpm: 200 }, { wpm: 220 }]).text, '');
  assert.equal(api.historySwing([{ wpm: null }, { wpm: 220 }, { wpm: 230 }]).text, '');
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

test('the five-race WPM trend compares the prior five races', () => {
  const trend = api.historyWpmTrend([
    { wpm: 180 }, { wpm: 190 }, { wpm: 200 }, { wpm: 210 }, { wpm: 220 },
    { wpm: 230 }, { wpm: 240 }, { wpm: 250 }, { wpm: 260 }, { wpm: 270 },
  ]);
  assert.equal(trend.races, 5);
  assert.equal(trend.avg, 250);
  assert.equal(trend.delta, 50);
  assert.match(trend.text, /5-race avg 250 wpm/);
  assert.match(trend.text, /\+50 vs prior/);
  assert.equal(api.historyWpmTrend([{ wpm: 200 }, { wpm: null }]).text, '');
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

test('the five-race table keeps the newest race and its real gap', () => {
  const table = api.historyRaceCompare([
    { wpm: 220, target: 220 },
    { wpm: 200, target: 220 },
    { wpm: 230, target: 220 },
    { wpm: 218, target: 220 },
    { wpm: 240, target: 220 },
  ]);
  assert.equal(table.length, 5);
  assert.equal(table[0].wpm, 240, 'newest race first');
  assert.equal(table[0].delta, 20);
  assert.equal(table[0].state, 'above');
  assert.equal(table[2].state, 'above');
  assert.equal(table[3].state, 'below');
  assert.equal(table[1].state, 'on');
  assert.match(table[0].text, /240 \/ 220 wpm/);
});

test('the table ignores a race without a target and says when none is left', () => {
  assert.deepEqual(api.historyRaceCompare([{ wpm: 200, target: null }]), []);
  assert.deepEqual(api.historyRaceCompare([]), []);
});

test('an empty history clears the chart', () => {
  const chart = api.historyChartSeries([]);
  assert.equal(chart.rows, 0);
  assert.equal(chart.wpmPath, '');
  assert.equal(chart.targetPath, '');
});

test('a target summary counts hits, misses and the real gap', () => {
  const summary = api.historyTargetSummary([
    { wpm: 220, target: 220 },
    { wpm: 200, target: 220 },
    { wpm: 230, target: 220 },
    { wpm: 218, target: 220 },
  ]);
  assert.equal(summary.races, 4);
  assert.equal(summary.onTarget, 2);
  assert.equal(summary.below, 1);
  assert.equal(summary.above, 1);
  assert.equal(summary.avgDelta, -3);
  assert.equal(summary.worstMiss, -20);
  assert.match(summary.text, /2\/4 on target/);
  assert.match(summary.text, /1 below/);
});

test('a target summary keeps the current and best on-target streak', () => {
  const summary = api.historyTargetSummary([
    { wpm: 220, target: 220 },
    { wpm: 221, target: 220 },
    { wpm: 200, target: 220 },
    { wpm: 220, target: 220 },
    { wpm: 221, target: 220 },
    { wpm: 222, target: 220 },
  ]);
  assert.equal(summary.streak, 3);
  assert.equal(summary.bestStreak, 3);
  assert.match(summary.text, /streak 3/);
  assert.match(summary.text, /best 3/);
});

test('a target summary ignores races without a target', () => {
  const summary = api.historyTargetSummary([
    { wpm: 200, target: null },
    { wpm: 180, target: 200 },
  ]);
  assert.equal(summary.races, 1);
  assert.equal(summary.below, 1);
});

test('the target summary names the podium share when places exist', () => {
  // Speed alone does not say whether the race was a win: the same WPM can finish
  // first or fourth. Races without a saved place stay out of the sample.
  const summary = api.historyTargetSummary([
    { wpm: 220, target: 220, place: 1 },
    { wpm: 200, target: 220, place: 3 },
    { wpm: 230, target: 220, place: 5 },
    { wpm: 218, target: 220 },
  ]);
  assert.equal(summary.placed, 3);
  assert.equal(summary.podium, 2);
  assert.equal(summary.avgPlace, 3);
  assert.match(summary.text, /top-3 2\/3/);
  assert.match(summary.text, /avg place 3/);
});

test('the average place keeps one decimal and ignores unplaced races', () => {
  const summary = api.historyTargetSummary([
    { wpm: 220, target: 220, place: 1 },
    { wpm: 220, target: 220, place: 2 },
    { wpm: 220, target: 220 },
  ]);
  assert.equal(summary.placed, 2);
  assert.equal(summary.avgPlace, 1.5);
});

test('an empty target summary paints no invented zero', () => {
  const summary = api.historyTargetSummary([]);
  assert.equal(summary.races, 0);
  assert.equal(summary.text, 'no target data');
});

test('one race sits in the middle instead of dividing by zero', () => {
  const chart = api.historyChartSeries([{ wpm: 217, target: 217 }], 300, 100, 10);
  assert.equal(chart.wpm.length, 1);
  assert.equal(chart.wpm[0].x, 150);
});

test('the first measured race gets a dot instead of an invisible line', () => {
  const chart = api.historyChartSeries([{ wpm: 217, target: 217 }], 300, 100, 10);
  const dots = api.historyChartDots(chart);
  assert.equal(dots.length, 1);
  assert.equal(dots[0].x, chart.wpm[0].x);
  assert.equal(dots[0].y, chart.wpm[0].y);
  assert.equal(api.historyChartDots(api.historyChartSeries([
    { wpm: 217 }, { wpm: 220 },
  ])).length, 0);
});

test('a race with no WPM is missing, not a zero', () => {
  const rows = [{ wpm: null, target: 200 }, { wpm: '', target: 200 }];
  assert.equal(api.historyChartSeries(rows).rows, 0);
  assert.equal(api.historyRaceCompare(rows).length, 0);
  assert.equal(api.historyHitRate(rows).races, 0);
  const mixed = api.historyHitRate([
    { wpm: 200, target: 200 }, { wpm: null, target: 200 },
  ]);
  assert.equal(mixed.races, 1, 'the unmeasured row is not counted as a miss');
  const summary = api.historyTargetSummary([
    { wpm: 220, target: 220 }, { wpm: null, target: 220 },
    { wpm: '', target: 220 },
  ]);
  assert.equal(summary.races, 1, 'the summary drops the unmeasured rows');
  assert.equal(summary.below, 0);
  assert.equal(summary.worstMiss, 0);
  assert.equal(mixed.rate, 100);
});

summary('history chart');
