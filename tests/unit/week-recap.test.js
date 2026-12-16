'use strict';

// Round 71: the 7-day recap line with its copy button in LOG, the history
// block in the diagnostic report and the JSON history import. Pure helpers
// plus the shipped wiring, no DOM.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const { weekRecap } = loadFragment('34-history-chart.js', ['weekRecap'], {
  CONFIG: { historySize: 50 },
});

const csvSource = fs.readFileSync(path.join(ROOT, 'src', '20-utils.js'), 'utf8')
  + '\n' + fs.readFileSync(path.join(ROOT, 'src', '33-history-csv.js'), 'utf8');
const csvContext = vm.createContext({ Date, JSON, Number, String, Math, Array, RegExp, Set, Map });
vm.runInContext(`${csvSource}\n;globalThis.__imp = { mergeHistoryImport };`, csvContext);
const { mergeHistoryImport } = csvContext.__imp;

const NOON = new Date(2026, 11, 16, 12, 0, 0).getTime(); // local noon, Wed 16 Dec 2026
const dayMs = 86400000;

function dayAgo(days, date) {
  const d = new Date(NOON - days * dayMs);
  const pad = (n) => String(n).padStart(2, '0');
  return date || `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

test('weekRecap adds the last seven local days only', () => {
  const days = [
    { date: dayAgo(9), races: 40, xp: 9999, sumWpm: 4000, sumTarget: 4000, raceMs: 600000, best: 120 },
    { date: dayAgo(2), races: 10, xp: 1500, cash: 250, raceMs: 300000, best: 118 },
    { date: dayAgo(0), races: 6, xp: 900, cash: 100, raceMs: 180000, best: 110, boxes: 1 },
  ];
  const rows = [
    { at: NOON - 9 * dayMs, wpm: 200, acc: 99, target: 200 }, // outside the window
    { at: NOON - 2 * dayMs, wpm: 103, acc: 98, target: 104 },
    { at: NOON - dayMs, wpm: 100, acc: 96, target: 100 },
    { at: NOON - 3600000, wpm: 90, acc: 97, target: 100 },
  ];
  const recap = weekRecap(days, rows, NOON);
  assert.equal(recap.races, 16);
  assert.equal(recap.activeDays, 2);
  assert.equal(recap.xp, 2400);
  assert.equal(recap.cash, 350);
  assert.equal(recap.raceMs, 480000);
  assert.equal(recap.best, 118);
  assert.equal(recap.avgWpm, 98);
  assert.equal(recap.avgAcc, 97);
  // 104 -> -0.96% hit, 100 -> +0% hit, 90 -> -10% miss: 2 of 3.
  assert.equal(recap.counted, 3);
  assert.equal(recap.onTarget, 2);
  assert.match(recap.text, /^week · 16 races · 2 active days · 98 wpm avg · 97% acc · 2\/3 on target · 2,400 XP · \$350 · 8m raced · 1 box · best 118 wpm/);
});

test('weekRecap prints nothing for an empty week and never invents a zero', () => {
  assert.equal(weekRecap([], [], NOON).text, '');
  assert.equal(weekRecap(null, null, NOON).text, '');
  const one = weekRecap([{ date: dayAgo(0), races: 1, xp: 0, raceMs: 0 }], [], NOON);
  assert.equal(one.text, 'week · 1 race · 1 active day');
  const noWindow = weekRecap([{ date: dayAgo(8), races: 5 }], [], NOON);
  assert.equal(noWindow.races, 0);
  assert.equal(noWindow.text, '');
});

test('mergeHistoryImport validates the schema and version', () => {
  assert.equal(mergeHistoryImport('not json').ok, false);
  assert.equal(mergeHistoryImport({ schema: 'other', version: 1 }).ok, false);
  assert.equal(mergeHistoryImport({ schema: 'nitro-wraith-history', version: 2 }).ok, false);
  assert.match(mergeHistoryImport({}).error, /history export/);
});

test('mergeHistoryImport adds new rows, dedupes by timestamp and drops junk', () => {
  const current = {
    races: [{ wpm: 101, acc: 98, at: 1000 }],
    days: [{ date: '2026-12-15', races: 10, xp: 1000, sumWpm: 1000, sumTarget: 1000, cash: 50, raceMs: 300000, best: 110, bestAcc: 99 }],
    sessions: [{ at: 5000, races: 4, wpm: 100 }],
  };
  const payload = {
    schema: 'nitro-wraith-history',
    version: 1,
    races: [
      { wpm: 101, acc: 98, at: 1000 }, // already saved
      { wpm: 104, acc: 99, at: 2000, target: 105, ms: 14000 },
      { wpm: null, acc: 98, at: 3000 }, // junk
      { wpm: 100, acc: 98, at: null },
    ],
    days: [
      { date: '2026-12-15', races: 12, xp: 800, cash: 80, raceMs: 360000, best: 112, bestAcc: 98, chKeys: ['a'] },
      { date: '2026-12-14', races: 4, xp: 400, sumWpm: 400, sumTarget: 400, raceMs: 120000 },
      { date: 'nope', races: 1 },
    ],
    sessions: [
      { at: 5000, races: 4 },
      { at: 9000, races: 6, wpm: 102 },
    ],
  };
  const result = mergeHistoryImport(payload, current, { races: 50, sessions: 12 });
  assert.equal(result.ok, true);
  assert.equal(result.races.length, 2);
  assert.equal(result.races.map((row) => row.at).join(','), '1000,2000');
  assert.equal(result.added.races, 1);
  assert.equal(result.added.days, 1);
  assert.equal(result.added.sessions, 1);
  assert.equal(result.skipped, 3);
  assert.equal([...result.touchedDays].sort().join(','), '2026-12-14,2026-12-15');
  const merged = result.days.find((day) => day.date === '2026-12-15');
  // Field-wise max: the re-import never doubles the day counters.
  assert.equal(merged.races, 12);
  assert.equal(merged.xp, 1000);
  assert.equal(merged.cash, 80);
  assert.equal(merged.raceMs, 360000);
  assert.equal(merged.best, 112);
  assert.equal(merged.bestAcc, 98);
  assert.equal(result.days.find((day) => day.date === '2026-12-14').races, 4);
  assert.equal(result.sessions.map((row) => row.at).join(','), '5000,9000');
});

test('mergeHistoryImport is idempotent and keeps the newest rows up to the limit', () => {
  const payload = {
    schema: 'nitro-wraith-history',
    version: 1,
    races: Array.from({ length: 10 }, (_, i) => ({ wpm: 100 + i, acc: 99, at: 1000 + i * 1000 })),
    days: [{ date: '2026-12-16', races: 10, xp: 500, raceMs: 1000 }],
    sessions: [],
  };
  const first = mergeHistoryImport(payload, {}, { races: 50, sessions: 12 });
  assert.equal(first.races.length, 10);
  const second = mergeHistoryImport(payload, { races: first.races, days: first.days, sessions: [] }, { races: 50, sessions: 12 });
  assert.equal(second.added.races, 0);
  assert.equal(second.added.days, 0);
  assert.equal(second.races.length, 10);
  const capped = mergeHistoryImport(payload, {}, { races: 4, sessions: 12 });
  assert.equal(capped.races.length, 4);
  assert.equal(capped.races.map((row) => row.at).join(','), '7000,8000,9000,10000');
  assert.equal(capped.added.races, 4);
});

test('shipped wiring: LOG recap, copy button, import button and diagnostic block', () => {
  const html = fs.readFileSync(path.join(ROOT, 'src', '83-panel-html.js'), 'utf8');
  const refs = fs.readFileSync(path.join(ROOT, 'src', '80a0-panel-refs.js'), 'utf8');
  const actions = fs.readFileSync(path.join(ROOT, 'src', '80a0-panel-actions.js'), 'utf8');
  const history = fs.readFileSync(path.join(ROOT, 'src', '32-history.js'), 'utf8');
  const challenges = fs.readFileSync(path.join(ROOT, 'src', '77-panel-challenges.js'), 'utf8');
  assert.match(html, /data-field="weekRecap"/);
  assert.match(html, /data-field="weekCopy"/);
  assert.match(html, /data-act="importJson"/);
  assert.match(html, /data-field="historyFile"/);
  assert.match(refs, /weekRecap: pick\('\[data-field="weekRecap"\]'\)/);
  assert.match(refs, /weekCopy: pick\('\[data-field="weekCopy"\]'\)/);
  assert.match(refs, /historyFile: pick\('\[data-field="historyFile"\]'\)/);
  assert.match(actions, /chip\.dataset\.act === 'importJson'/);
  assert.match(actions, /copyWeekRecap\(\)/);
  assert.match(actions, /importHistoryFile\(file\)/);
  assert.match(history, /function copyWeekRecap\(/);
  assert.match(history, /function importHistoryFile\(/);
  assert.match(challenges, /weekRecap\(week, raceHistory\)/);
  assert.match(challenges, /history: \(\(\) => \{/);
  assert.match(challenges, /week\.text \|\| null/);
});

summary('week recap');
