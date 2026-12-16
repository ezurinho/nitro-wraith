'use strict';

// Round 66: compare window selector (3/5/10), CSV comparison export and the
// saved WPM goal in LOG. Pure helpers plus the shipped wiring, no DOM.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const api = loadFragment('34-history-chart.js', ['compareWindowValue', 'historyGoal', 'compareCsv', 'compareExport', 'historyVsAverage'], {
  CONFIG: { historySize: 50 },
});

function source(file) {
  return fs.readFileSync(path.join(ROOT, file), 'utf8');
}

test('the compare window accepts only 3, 5 or 10 and falls back to 5', () => {
  assert.equal(api.compareWindowValue(3), 3);
  assert.equal(api.compareWindowValue('5'), 5);
  assert.equal(api.compareWindowValue(10), 10);
  assert.equal(api.compareWindowValue(7), 5);
  assert.equal(api.compareWindowValue('abc'), 5);
  assert.equal(api.compareWindowValue('', 10), 10);
  assert.equal(api.compareWindowValue(99, 3), 3);
  assert.equal(api.compareWindowValue(99, 99), 5);
  const ten = Array.from({ length: 20 }, (_, i) => ({ wpm: 90 + i }));
  assert.equal(api.historyVsAverage(ten).races, 5);
  assert.equal(api.historyVsAverage(ten, 10).races, 10);
  assert.equal(api.historyVsAverage(ten, 3).races, 3);
});

test('a WPM goal counts real measured races and names the best and latest', () => {
  const rows = [
    { wpm: 95 }, { wpm: 100 }, { wpm: 105 }, { wpm: 110 },
    { wpm: 0 }, { wpm: '' }, { wpm: null }, {},
  ];
  const goal = api.historyGoal(rows, 100);
  assert.equal(goal.goal, 100);
  assert.equal(goal.races, 4);
  assert.equal(goal.hits, 3);
  assert.equal(goal.best, 110);
  assert.equal(goal.latest, 110);
  assert.equal(goal.lastMet, true);
  assert.equal(goal.met, true);
  assert.equal(goal.tone, 'good');
  assert.equal(goal.pct, 100);
  assert.equal(goal.text, 'goal 100 wpm · 3/4 hit · best 110 · last met');
});

test('a goal nobody reached is marked bad and a miss on the last race says so', () => {
  const missed = api.historyGoal([{ wpm: 80 }, { wpm: 90 }], '100');
  assert.equal(missed.hits, 0);
  assert.equal(missed.lastMet, false);
  assert.equal(missed.tone, 'bad');
  assert.equal(missed.text, 'goal 100 wpm · 0/2 hit · best 90 · last 90');
  const bestPast = api.historyGoal([{ wpm: 120 }, { wpm: 90 }], 100);
  assert.equal(bestPast.hits, 1);
  assert.equal(bestPast.lastMet, false);
  assert.equal(bestPast.text, 'goal 100 wpm · 1/2 hit · best 120 · last 90');
  const partial = api.historyGoal([{ wpm: 70 }], 100);
  assert.equal(partial.pct, 70);
  assert.equal(partial.tone, 'bad');
});

test('an empty or invalid goal is no goal and empty history stays clear', () => {
  for (const raw of ['', '  ', null, undefined, 0, -5, 'abc', 301]) {
    const goal = api.historyGoal([{ wpm: 100 }], raw);
    assert.equal(goal.goal, null, `raw ${String(raw)} must mean no goal`);
    assert.equal(goal.hits, 0);
    assert.equal(goal.text, 'set a wpm goal (1-300)');
  }
  const empty = api.historyGoal([], 100);
  assert.equal(empty.goal, 100);
  assert.equal(empty.races, 0);
  assert.equal(empty.hits, 0);
  assert.equal(empty.pct, 0);
  assert.equal(empty.text, 'goal 100 wpm · no races yet');
});

test('compare CSV carries the header, context and one row per recent race', () => {
  const rows = [
    { wpm: 100, acc: 95, errors: 4, at: 1700000000000 },
    { wpm: 100, acc: 95, errors: 4, at: 1700000060000 },
    { wpm: 110, acc: 98, errors: 1, at: 1700000120000 },
    { wpm: 112, acc: 98, errors: 2, at: 1700000180000 },
  ];
  const payload = api.compareExport(rows, 1700001000000, 3);
  const csv = api.compareCsv(payload);
  const lines = csv.split('\n');
  assert.equal(lines.length, 3);
  assert.equal(lines[0], 'generated_at,window,measured_races,baseline_races,baseline_wpm,baseline_acc,baseline_misses,recent_races,recent_wpm,recent_acc,recent_misses,delta_wpm,delta_acc,delta_misses,race_at,wpm,acc,misses,race_delta_wpm,race_delta_acc,race_delta_misses');
  assert.match(lines[1], /^2023-11-14T22:30:00\.000Z,3,4,2,100,95,4,2,111,98,1\.5,11,3,-2\.5,2023-11-14T22:15:20\.000Z,110,98,1,10,3,-3$/);
  assert.match(lines[2], /,2023-11-14T22:16:20\.000Z,112,98,2,12,3,-2$/);
  assert.equal(api.compareCsv(null), '');
  assert.equal(api.compareCsv({ races: [] }), '');
});

test('compare CSV leaves missing metrics empty and quotes text cells that need it', () => {
  const payload = {
    generatedAt: '2023-11-14T22:30:00.000Z, "x"',
    limit: 5,
    measuredRaces: 2,
    baseline: { races: 1, avgWpm: 100, avgAcc: null, avgErrors: null },
    recent: { races: 1, avgWpm: 105, avgAcc: null, avgErrors: null },
    delta: { wpm: 5, acc: null, errors: null },
    races: [{ at: null, wpm: 105, acc: null, errors: null, deltaWpm: 5, deltaAcc: null, deltaErrors: null }],
  };
  const lines = api.compareCsv(payload).split('\n');
  assert.equal(lines.length, 2);
  assert.match(lines[1], /^"2023-11-14T22:30:00\.000Z, ""x""",5,2,1,100,,,1,105,,,5,,,/,);
  assert.match(lines[1], /,,105,,,5,,$/);
});

test('the panel selector, CSV export and goal row are wired', () => {
  const html = source('src/83-panel-html.js');
  for (const field of ['historyVsWindow', 'historyVsCsv', 'raceGoalInput', 'raceGoalNote']) {
    assert.match(html, new RegExp(`data-field="${field}"`), `missing ${field} in the panel markup`);
  }
  for (const win of [3, 5, 10]) {
    assert.match(html, new RegExp(`data-window="${win}"`));
  }
  const refs = source('src/80a0-panel-refs.js');
  for (const name of ['historyVsWindow', 'historyVsCsv', 'raceGoalInput', 'raceGoalNote']) {
    assert.match(refs, new RegExp(`${name}: pick\\('\\[data-field="${name}"\\]'\\)`));
  }
  const actions = source('src/80a0-panel-actions.js');
  assert.match(actions, /historyVsCsv\.addEventListener\('click'[\s\S]*?exportCompareCsv\(\)/);
  assert.match(actions, /historyVsWindow\.addEventListener\('click'[\s\S]*?setCompareWindow\(btn\.dataset\.window\)[\s\S]*?paintHistoryVsAverage\(\)/);
  assert.match(actions, /raceGoalInput\.addEventListener\('change'[\s\S]*?setRaceGoal\(panel\.refs\.raceGoalInput\.value\)[\s\S]*?paintRaceGoal\(\)/);
  const history = source('src/32-history.js');
  assert.match(history, /function currentCompareWindow\(\)/);
  assert.match(history, /function exportCompareCsv\(\)/);
  assert.match(history, /nitrotype-compare-\$\{stamp\}\.csv/);
  assert.match(history, /compareExport\(raceHistory, Date\.now\(\), currentCompareWindow\(\)\)/);
  const panelHistory = source('src/80d-panel-history.js');
  assert.match(panelHistory, /function paintRaceGoal\(\)/);
  assert.match(panelHistory, /historyVsAverage\(raceHistory, windowLimit\)/);
  assert.match(panelHistory, /paintRaceGoal\(\);/);
  assert.match(panelHistory, /csvBtn\.disabled = true/);
  const config = source('src/10-config.js');
  assert.match(config, /compareWindow: 'autoTyperCompareWindow'/);
  assert.match(config, /raceGoal: 'autoTyperRaceGoal'/);
  const css = source('src/79-panel-css.js');
  assert.match(css, /\.vsavg-win-btn\[aria-pressed="true"\]/);
  assert.match(css, /\.goal-note\[data-tone="good"\]/);
  assert.match(css, /\.goal-row \.num \{ width: 52px; \}/);
  assert.match(css, /transition: color \.16s ease/);
});

summary('history goals and compare windows');
