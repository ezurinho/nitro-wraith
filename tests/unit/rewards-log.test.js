'use strict';

// 8.23.0: rewards claimed by the achievements queue worker: one entry { at, id }
// per claim in localStorage under `ntQueue:achLog`, and a panel line that counts
// today, the last seven days and the last claim time.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const { rewardsLogLine } = loadFragment('34-history-chart.js', ['rewardsLogLine'], {
  CONFIG: { historySize: 50 },
});

const store = new Map();
const localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};
const ach = loadFragment('37-achievements.js', ['achievementsLogAppend', 'achievementsLogRead'], {
  CONFIG: { achievements: { gapMs: [2500, 6500], minGapMs: 2000 } },
  localStorage,
});

const NOW = new Date(2026, 11, 18, 15, 30, 0).getTime();
const day = (daysAgo, hour, minute = 0) => new Date(2026, 11, 18 - daysAgo, hour, minute, 0).getTime();

test('rewardsLogLine prints nothing without a saved claim', () => {
  for (const empty of [[], null, undefined, [{ at: 0 }, { at: 'x' }, null]]) {
    const line = rewardsLogLine(empty, NOW);
    assert.equal(line.today, 0);
    assert.equal(line.week, 0);
    assert.equal(line.total, 0);
    assert.equal(line.text, '');
    assert.equal(line.last, '');
  }
});

test('rewardsLogLine counts today, the last week and the total, with the last claim time', () => {
  const log = [
    { at: day(0, 9, 15), id: 'a1' },
    { at: day(0, 14, 5), id: 'a2' },
    { at: day(1, 20), id: 'a3' },
    { at: day(6, 8), id: 'a4' },
    { at: day(7, 8), id: 'a5' },
    { at: day(20, 8), id: 'a6' },
  ];
  const line = rewardsLogLine(log, NOW);
  assert.equal(line.today, 2);
  assert.equal(line.week, 4);
  assert.equal(line.total, 6);
  assert.equal(line.lastAt, day(0, 14, 5));
  assert.equal(line.last, '14:05');
  assert.equal(line.text, 'rewards \u00b7 2 today \u00b7 4 this week \u00b7 last 14:05');
});

test('rewardsLogLine drops future stamps and rows without a real time', () => {
  const log = [
    { at: NOW + 10 * 60000, id: 'future' },
    { at: NOW + 30000, id: 'skew' },
    { at: 0, id: 'zero' },
    { at: 'x', id: 'text' },
    null,
    { id: 'missing' },
  ];
  const line = rewardsLogLine(log, NOW);
  assert.equal(line.total, 1, 'only the small clock skew inside a minute counts');
  assert.equal(line.today, 1);
  assert.equal(line.week, 1);
});

test('rewardsLogLine never changes the saved log array', () => {
  const log = [{ at: day(0, 10), id: 'a1' }];
  const copy = JSON.stringify(log);
  rewardsLogLine(log, NOW);
  assert.equal(JSON.stringify(log), copy);
});

test('achievementsLogAppend keeps the last rows under the cap and achievementsLogRead survives bad JSON', () => {
  store.clear();
  assert.equal(JSON.stringify(ach.achievementsLogRead()), '[]');
  ach.achievementsLogAppend('a1', 1000);
  ach.achievementsLogAppend('a2', 2000);
  ach.achievementsLogAppend(7, 3000);
  assert.equal(JSON.stringify(ach.achievementsLogRead()), JSON.stringify([
    { at: 1000, id: 'a1' },
    { at: 2000, id: 'a2' },
    { at: 3000, id: '7' },
  ]));
  ach.achievementsLogAppend('a4', 4000, 2);
  assert.equal(JSON.stringify(ach.achievementsLogRead()), JSON.stringify([
    { at: 3000, id: '7' },
    { at: 4000, id: 'a4' },
  ]));
  store.set('ntQueue:achLog', '{bad json');
  assert.equal(JSON.stringify(ach.achievementsLogRead()), '[]');
  store.set('ntQueue:achLog', JSON.stringify({ nope: true }));
  assert.equal(JSON.stringify(ach.achievementsLogRead()), '[]');
});

test('shipped wiring: reward log row, ref, paint, queue log calls and helper', () => {
  const html = fs.readFileSync(path.join(ROOT, 'src', '83-panel-html.js'), 'utf8');
  const refs = fs.readFileSync(path.join(ROOT, 'src', '80a0-panel-refs.js'), 'utf8');
  const paint = fs.readFileSync(path.join(ROOT, 'src', '77-panel-challenges.js'), 'utf8');
  const queue = fs.readFileSync(path.join(ROOT, 'src', '90-queue.js'), 'utf8');
  const chart = fs.readFileSync(path.join(ROOT, 'src', '34-history-chart.js'), 'utf8');
  assert.match(html, /data-field="rewardLog"/);
  assert.match(refs, /rewardLog: pick\('\[data-field="rewardLog"\]'\)/);
  assert.match(paint, /rewardsLogLine\(achievementsLogRead\(\)\)/);
  assert.match(queue, /achievementsLogAppend\(target\.id, view\.lastAt\)/);
  assert.match(queue, /achievementsLogAppend\(apiTarget\.id, view\.lastAt\)/);
  assert.match(chart, /function rewardsLogLine\(log, at = Date\.now\(\)\)/);
});

summary();
