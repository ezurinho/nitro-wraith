'use strict';

// Round 70: Nitro Type points goal and points/XP what-if projection in LOG.
// Pure helpers plus the shipped wiring, no DOM.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const api = loadFragment('34-history-chart.js', [
  'racePointsFor',
  'historyPointsGoal',
  'scoreWhatIf',
  'historyDetail',
], { CONFIG: { historySize: 50 } });

function source(file) {
  return fs.readFileSync(path.join(ROOT, file), 'utf8');
}

test('race points use the published formula and truncate to whole points', () => {
  assert.equal(api.racePointsFor(60, 95), 123);
  assert.equal(api.racePointsFor(90, 95), 137);
  assert.equal(api.racePointsFor(100, 98), 147);
  assert.equal(api.racePointsFor(110, 100), 155);
  for (const [wpm, acc] of [[0, 98], [-1, 98], [100, 0], [100, 101], [100, null], ['', 98], [null, 98], ['abc', 98]]) {
    assert.equal(api.racePointsFor(wpm, acc), null, `wpm ${wpm} acc ${acc} must not produce points`);
  }
});

test('a points goal counts derived scores and names best and latest', () => {
  const rows = [
    { wpm: 100, acc: 98 },
    { wpm: 110, acc: 99 },
    { wpm: 90, acc: 95 },
    { wpm: 100, acc: null },
    { wpm: null, acc: 100 },
    { wpm: 100, acc: 0 },
    null,
  ];
  const goal = api.historyPointsGoal(rows, 150);
  assert.equal(goal.goal, 150);
  assert.equal(goal.races, 3);
  assert.equal(goal.hits, 1);
  assert.equal(goal.best, 153);
  assert.equal(goal.latest, 137);
  assert.equal(goal.lastMet, false);
  assert.equal(goal.met, true);
  assert.equal(goal.tone, 'good');
  assert.equal(goal.text, 'points goal 150 · 1/3 hit · best 153 · last 137');

  const lastMet = api.historyPointsGoal([{ wpm: 100, acc: 100 }, { wpm: 110, acc: 100 }], '150');
  assert.equal(lastMet.lastMet, true);
  assert.equal(lastMet.text, 'points goal 150 · 2/2 hit · best 155 · last met');
  const missed = api.historyPointsGoal([{ wpm: 60, acc: 95 }], 150);
  assert.equal(missed.hits, 0);
  assert.equal(missed.tone, 'bad');
  assert.equal(missed.pct, 82);
  assert.equal(missed.text, 'points goal 150 · 0/1 hit · best 123 · last 123');
});

test('an empty or invalid points goal is no goal and empty history stays clear', () => {
  for (const raw of ['', '  ', null, undefined, 0, -5, 'abc', 501]) {
    const goal = api.historyPointsGoal([{ wpm: 100, acc: 98 }], raw);
    assert.equal(goal.goal, null, `raw ${String(raw)} must mean no goal`);
    assert.equal(goal.hits, 0);
    assert.equal(goal.text, 'set a points goal (1-500)');
  }
  const empty = api.historyPointsGoal([], 150);
  assert.equal(empty.goal, 150);
  assert.equal(empty.races, 0);
  assert.equal(empty.hits, 0);
  assert.equal(empty.pct, 0);
  assert.equal(empty.text, 'points goal 150 · no races yet');
});

test('what-if falls back to the plan and computes sensitivity and XP inputs', () => {
  const plan = api.scoreWhatIf(100, 98, '', '');
  assert.equal(plan.ready, true);
  assert.equal(plan.custom, false);
  assert.equal(plan.wpm, 100);
  assert.equal(plan.acc, 98);
  assert.equal(plan.points, 147);
  assert.equal(plan.accGain.toFixed(1), '1.5');
  assert.equal(plan.wpmGain.toFixed(1), '0.5');
  assert.equal(plan.accInWpm.toFixed(1), '3.1');
  assert.equal(plan.text, '100 wpm · 98% → 147 pts · +1 acc +1.5 pts · +1 wpm +0.5 pts · 1 acc ≈ 3.1 wpm');

  const custom = api.scoreWhatIf(100, 98, '120', '95');
  assert.equal(custom.custom, true);
  assert.equal(custom.wpm, 120);
  assert.equal(custom.acc, 95);
  assert.equal(custom.points, 152);
  assert.equal(custom.text, '120 wpm · 95% → 152 pts · +1 acc +1.6 pts · +1 wpm +0.5 pts · 1 acc ≈ 3.4 wpm');

  const partial = api.scoreWhatIf(100, 98, '110', '');
  assert.equal(partial.custom, true);
  assert.equal(partial.wpm, 110);
  assert.equal(partial.acc, 98);
  assert.equal(partial.points, 151);

  const capped = api.scoreWhatIf(300, 100, '', '');
  assert.equal(capped.points, 250);
  assert.equal(capped.accGain, 0);
  assert.equal(capped.wpmGain, 0);
  assert.equal(capped.accInWpm, 0);

  const garbage = api.scoreWhatIf(100, 98, '999', 'x');
  assert.equal(garbage.custom, false);
  assert.equal(garbage.wpm, 100);
  assert.equal(garbage.acc, 98);
  assert.equal(garbage.points, 147);
});

test('what-if stays unready without a plan or custom values', () => {
  const none = api.scoreWhatIf(0, 0, '', '');
  assert.equal(none.ready, false);
  assert.equal(none.points, null);
  assert.equal(none.text, '');
  const onlyWpm = api.scoreWhatIf(100, 0, '', '');
  assert.equal(onlyWpm.ready, false);
  const customWpm = api.scoreWhatIf(0, 0, '100', '98');
  assert.equal(customWpm.ready, true);
  assert.equal(customWpm.points, 147);
});

test('race detail adds derived points only when both fields are real', () => {
  const full = api.historyDetail({ wpm: 110, acc: 97.5, target: 100 });
  const points = full.lines.find((line) => line.key === 'points');
  assert.equal(points.value, '151');
  assert.match(full.text, /accuracy 98% · points 151/);
  const sparse = api.historyDetail({ wpm: 95, acc: 0, target: 100 });
  assert.equal(sparse.lines.some((line) => line.key === 'points'), false);
});

test('the points goal, what-if inputs, painter and CSS are wired', () => {
  const html = source('src/83-panel-html.js');
  for (const field of ['scoreGoalInput', 'scoreGoalNote', 'scoreWhatIfSource', 'scoreWpmInput', 'scoreAccInput', 'scoreWhatIfOut']) {
    assert.match(html, new RegExp(`data-field="${field}"`), `missing ${field} in the panel markup`);
  }
  const refs = source('src/80a0-panel-refs.js');
  for (const name of ['scoreGoalInput', 'scoreGoalNote', 'scoreWhatIfSource', 'scoreWpmInput', 'scoreAccInput', 'scoreWhatIfOut']) {
    assert.match(refs, new RegExp(`${name}: pick\\('\\[data-field="${name}"\\]'\\)`));
  }
  const actions = source('src/80a0-panel-actions.js');
  assert.match(actions, /scoreGoalInput\.addEventListener\('change'[\s\S]*?setScoreGoal\(panel\.refs\.scoreGoalInput\.value\)[\s\S]*?paintScoreWhatIf\(\)/);
  assert.match(actions, /scoreWpmInput\.addEventListener\('change'[\s\S]*?setScoreWpm\(panel\.refs\.scoreWpmInput\.value\)[\s\S]*?paintScoreWhatIf\(\)/);
  assert.match(actions, /scoreAccInput\.addEventListener\('change'[\s\S]*?setScoreAcc\(panel\.refs\.scoreAccInput\.value\)[\s\S]*?paintScoreWhatIf\(\)/);
  const history = source('src/32-history.js');
  for (const name of ['setScoreGoal', 'setScoreWpm', 'setScoreAcc']) {
    assert.match(history, new RegExp(`function ${name}\\(`));
  }
  const painter = source('src/80d-panel-history.js');
  assert.match(painter, /function paintScoreWhatIf\(\)/);
  assert.match(painter, /paintScoreWhatIf\(\);/);
  const css = source('src/79-panel-css.js');
  for (const selector of ['.points-box', '.whatif-head', '.whatif-controls', '.whatif-out', '.whatif-main', '.whatif-line']) {
    assert.ok(css.includes(selector), `missing CSS ${selector}`);
  }
  const config = source('src/10-config.js');
  for (const key of ['scoreGoal', 'scoreWpm', 'scoreAcc']) {
    assert.match(config, new RegExp(`${key}: 'autoTyper`));
  }
  const pkg = JSON.parse(source('package.json'));
  assert.match(pkg.scripts.test, /tests\/unit\/score-whatif\.test\.js/);
});

summary('score what-if');
