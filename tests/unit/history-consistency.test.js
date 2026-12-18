'use strict';

// Round 74: active-days line in the Last 7 days card: how many of the last
// seven local days had a measured race, the longest run of days in a row and
// the most recent active day, from the dated saved races.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const { historyDays } = loadFragment('34-history-chart.js', ['historyDays'], {
  CONFIG: { historySize: 50 },
});

// Local times around Thu 17 Dec 2026 (weekday 3 with Mon = 0).
const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute, 0).getTime();
const NOW = at(17, 12, 0);

test('historyDays counts active days, best streak and the last active day in the window', () => {
  const rows = [
    { wpm: 100, at: at(11, 20, 5) },      // Fri 11  -> first day of the 7-day window (11..17)
    { wpm: 105, at: at(13, 9, 0) },       // Sun 13
    { wpm: 110, at: at(15, 20, 40) },     // Tue 15
    { wpm: 120, at: at(16, 20, 10) },     // Wed 16
    { wpm: 130, at: at(17, 9, 30) },      // Thu 17 -> today
    { wpm: 0, at: at(17, 10, 0) },        // no measured WPM: not a race
    { at: at(15, 11, 0) },                // no WPM at all: out
  ];
  const result = historyDays(rows, NOW);
  assert.equal(result.measured, 5);
  assert.equal(result.dated, 5);
  assert.equal(result.days, 5, '11, 13, 15, 16 and 17 have a race inside the window');
  assert.equal(result.streak, 3, '15-16-17 is the longest run');
  assert.equal(result.lastDay, '2026-12-17');
  assert.equal(result.lastLabel, 'Thu 17 Dec');
  assert.equal(result.text, 'days · 5/7 days · best streak 3 · last Thu 17 Dec');
  assert.equal(JSON.stringify(result.activeKeys), JSON.stringify(['2026-12-11', '2026-12-13', '2026-12-15', '2026-12-16', '2026-12-17']));
});

test('historyDays prints a zero-day line from dated rows and nothing from an empty history', () => {
  assert.equal(historyDays([]).text, '');
  assert.equal(historyDays(null).text, '');
  assert.equal(historyDays(undefined).text, '');
  const old = historyDays([{ wpm: 100, at: at(1, 12, 0) }], NOW);
  assert.equal(old.days, 0);
  assert.equal(old.streak, 0);
  assert.equal(old.lastLabel, '');
  assert.equal(old.text, 'days · 0/7 days · best streak 0');
});

test('historyDays ignores rows without a real timestamp', () => {
  const odd = historyDays([
    { wpm: 95, at: null },
    { wpm: 96, at: 'nope' },
    { wpm: 97, at: -5 },
    { wpm: 98, at: 9e15 },
    { wpm: 0, at: at(17, 12, 0) },
  ], NOW);
  assert.equal(odd.measured, 4);
  assert.equal(odd.dated, 0);
  assert.equal(odd.text, '');
});

test('historyDays a gap breaks the streak and the newest day can be a single day', () => {
  const result = historyDays([
    { wpm: 100, at: at(12, 12, 0) },
    { wpm: 100, at: at(13, 12, 0) },
    { wpm: 100, at: at(15, 12, 0) },
    { wpm: 100, at: at(17, 12, 0) },
  ], NOW);
  assert.equal(result.days, 4);
  assert.equal(result.streak, 2, '12-13 and 15 and 17: the best run is 2');
  assert.equal(result.lastLabel, 'Thu 17 Dec');
});

test('shipped wiring: days line markup, ref, painter and 180 ms animation', () => {
  const html = fs.readFileSync(path.join(ROOT, 'src', '83-panel-html.js'), 'utf8');
  const refs = fs.readFileSync(path.join(ROOT, 'src', '80a0-panel-refs.js'), 'utf8');
  const challenges = fs.readFileSync(path.join(ROOT, 'src', '77-panel-challenges.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'src', '79-panel-css.js'), 'utf8');
  assert.match(html, /data-field="daysLine"/);
  assert.match(html, /class="week-recap days-line"/);
  assert.match(refs, /daysLine: pick\('\[data-field="daysLine"\]'\)/);
  assert.match(challenges, /historyDays\(raceHistory\)/);
  assert.match(challenges, /setData\(panel\.refs\.daysLine, 'streak'/);
  assert.match(css, /\.days-line \{ color: var\(--ink-3\); animation: days-in 180ms ease both; \}/);
  assert.match(css, /@keyframes days-in \{ from \{ opacity: 0; transform: translateY\(3px\); \} to \{ opacity: 1; transform: none; \} \}/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.records-line \{ animation: none; \} \.clock-line \{ animation: none; \} \.days-line \{ animation: none; \} \}/);
});

summary('history days');
