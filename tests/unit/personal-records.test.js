'use strict';

// Round 72: all-time personal records line in the Last 7 days card.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const { personalRecords } = loadFragment('34-history-chart.js', ['personalRecords'], {
  CONFIG: { historySize: 50 },
});

const NOON = new Date(2026, 11, 17, 12, 0, 0).getTime(); // local noon, Thu 17 Dec 2026
const dayMs = 86400000;
function dayAgo(days) {
  const d = new Date(NOON - days * dayMs);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

test('personalRecords takes the best WPM, accuracy, time and the current streak', () => {
  const rows = [
    { wpm: 101, acc: 98.2, at: NOON - 3 * dayMs, ms: 21000 },
    { wpm: 118, acc: 96.4, at: NOON - 2 * dayMs, ms: 15000 },
    { wpm: 110, acc: 99.6, at: NOON - dayMs, ms: 18000 },
    { wpm: 0, acc: 100, at: NOON }, // no measured WPM: not a race
    { wpm: null },
  ];
  const days = [
    { date: dayAgo(5), races: 3 },
    { date: dayAgo(2), races: 5 },
    { date: dayAgo(1), races: 2 },
    { date: dayAgo(0), races: 1 },
    { date: 'junk', races: 9 },
  ];
  const rec = personalRecords(rows, days, NOON);
  assert.equal(rec.races, 3);
  assert.equal(rec.bestWpm, 118);
  assert.equal(rec.bestAcc, 99.6);
  assert.equal(rec.fastestMs, 15000);
  assert.equal(rec.streak, 3);
  assert.equal(rec.text, 'records · 3 races · best 118 wpm · best 99.6% acc · fastest 15 s · streak 3 days');
});

test('personalRecords keeps a live streak when today has no race yet', () => {
  const days = [{ date: dayAgo(2), races: 1 }, { date: dayAgo(1), races: 1 }, { date: dayAgo(4), races: 1 }];
  const rec = personalRecords([{ wpm: 100, acc: 95, at: NOON - dayMs, ms: 20000 }], days, NOON);
  assert.equal(rec.streak, 2, 'yesterday and the day before are a live 2-day streak');
});

test('personalRecords prints nothing on an empty history and never invents a zero', () => {
  const empty = personalRecords([], [], NOON);
  assert.equal(empty.text, '');
  assert.equal(empty.bestWpm, null);
  assert.equal(empty.bestAcc, null);
  assert.equal(empty.fastestMs, null);
  assert.equal(empty.streak, 0);
  assert.equal(personalRecords(null, null, NOON).text, '');
  const odd = personalRecords([{ wpm: 90, acc: 0, ms: 10 }], [{ date: dayAgo(0), races: 0 }], NOON);
  assert.equal(odd.bestAcc, null, 'accuracy 0 is not a record');
  assert.equal(odd.fastestMs, null, 'a 10 ms race is junk, not a record');
  assert.equal(odd.text, 'records · 1 race · best 90 wpm');
});

test('shipped wiring: records line markup, ref, painter and 160 ms animation', () => {
  const html = fs.readFileSync(path.join(ROOT, 'src', '83-panel-html.js'), 'utf8');
  const refs = fs.readFileSync(path.join(ROOT, 'src', '80a0-panel-refs.js'), 'utf8');
  const challenges = fs.readFileSync(path.join(ROOT, 'src', '77-panel-challenges.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'src', '79-panel-css.js'), 'utf8');
  assert.match(html, /data-field="recordsLine"/);
  assert.match(html, /class="week-recap records-line"/);
  assert.match(refs, /recordsLine: pick\('\[data-field="recordsLine"\]'\)/);
  assert.match(challenges, /personalRecords\(raceHistory, week\)/);
  assert.match(challenges, /setData\(panel\.refs\.recordsLine, 'streak'/);
  assert.match(css, /\.records-line \{ color: var\(--ink-3\); animation: records-in 160ms ease both; \}/);
  assert.match(css, /@keyframes records-in/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.records-line \{ animation: none; \}/);
});

summary('personal records');
