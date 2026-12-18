'use strict';

// 8.22.0: daily goal progress line and bar in the Last 7 days card: today's
// measured races against CONFIG.historyDayGoal.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const { historyDailyProgress } = loadFragment('34-history-chart.js', ['historyDailyProgress'], {
  CONFIG: { historySize: 50 },
});

const keyOf = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const today = new Date();
const TODAY = keyOf(today);
const at = (daysAgo, hour = 12) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysAgo, hour, 0, 0).getTime();

test('historyDailyProgress counts today measured races against the goal', () => {
  const rows = [
    { wpm: 60, at: at(0, 9) },
    { wpm: 62, at: at(0, 10) },
    { wpm: 64, at: at(0, 11) },
    { wpm: 70, at: at(1, 11) },
    { acc: 98, at: at(0, 12) },
    { wpm: 80, at: at(0, 13) },
  ];
  const result = historyDailyProgress(rows, TODAY, 20);
  assert.equal(result.races, 4, 'older races and rows without a real wpm stay out');
  assert.equal(result.goal, 20);
  assert.equal(result.pct, 20);
  assert.equal(result.met, false);
  assert.equal(result.text, 'today 4/20 races \u00b7 20%');
});

test('historyDailyProgress caps the percent at 100 and marks the goal met', () => {
  const rows = [];
  for (let i = 0; i < 25; i += 1) rows.push({ wpm: 60, at: at(0, 8 + (i % 10)) });
  const result = historyDailyProgress(rows, TODAY, 20);
  assert.equal(result.races, 25);
  assert.equal(result.pct, 100);
  assert.equal(result.met, true);
  assert.equal(result.text, 'today 25/20 races \u00b7 100% \u00b7 goal met');
});

test('historyDailyProgress uses today from at when todayKey is missing and clamps bad goals', () => {
  const rows = [{ wpm: 60, at: at(0) }];
  const result = historyDailyProgress(rows, null, 10, today.getTime());
  assert.equal(result.day, TODAY);
  assert.equal(result.text, 'today 1/10 races \u00b7 10%');
  for (const bad of [0, -5, 1000, 'x', null]) {
    assert.equal(historyDailyProgress(rows, TODAY, bad).goal, 20, `goal ${bad} falls back to 20`);
  }
  assert.equal(historyDailyProgress(rows, TODAY, '5').goal, 5);
  assert.equal(historyDailyProgress(rows, TODAY, 7.6).goal, 8);
});

test('historyDailyProgress drops undated rows and prints nothing without measured races', () => {
  const rows = [{ wpm: 60 }, { wpm: 60, at: 'x' }, { wpm: 60, at: 0 }, { acc: 99, at: at(0) }];
  const result = historyDailyProgress(rows, TODAY, 20);
  assert.equal(result.races, 0);
  assert.equal(result.pct, 0);
  assert.equal(result.text, 'today 0/20 races \u00b7 0%');
  for (const empty of [[], null, undefined]) {
    assert.equal(historyDailyProgress(empty, TODAY, 20).text, '');
  }
});

test('shipped wiring: daily goal row, bar, ref, paint, style, config and helper', () => {
  const html = fs.readFileSync(path.join(ROOT, 'src', '83-panel-html.js'), 'utf8');
  const refs = fs.readFileSync(path.join(ROOT, 'src', '80a0-panel-refs.js'), 'utf8');
  const paint = fs.readFileSync(path.join(ROOT, 'src', '77-panel-challenges.js'), 'utf8');
  const chart = fs.readFileSync(path.join(ROOT, 'src', '34-history-chart.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'src', '79-panel-css.js'), 'utf8');
  const config = fs.readFileSync(path.join(ROOT, 'src', '10-config.js'), 'utf8');
  assert.match(html, /data-field="dailyGoalBar"/);
  assert.match(html, /class="day-goal-fill" data-field="dailyGoalFill"/);
  assert.match(html, /data-field="dailyGoal"/);
  assert.match(refs, /dailyGoal: pick\('\[data-field="dailyGoal"\]'\)/);
  assert.match(refs, /dailyGoalFill: pick\('\[data-field="dailyGoalFill"\]'\)/);
  assert.match(paint, /historyDailyProgress\(raceHistory, null, CONFIG\.historyDayGoal\)/);
  assert.match(paint, /dailyGoalFill\.style\.transform = `scaleX\(\$\{day\.pct \/ 100\}\)`/);
  assert.match(chart, /function historyDailyProgress\(rows, todayKey, rawGoal, at = Date\.now\(\)\)/);
  assert.match(config, /historyDayGoal: 20,/);
  assert.match(css, /\.day-goal-fill \{[^}]*transition: transform 180ms ease;/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.day-goal-line \{ animation: none; \} \.day-goal-fill \{ transition: none; \} \}/);
});

summary();
