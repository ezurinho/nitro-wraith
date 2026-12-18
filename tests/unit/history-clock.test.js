'use strict';

// Round 73: clock line in the Last 7 days card: busiest hour, busiest weekday
// and the weekday with the highest average WPM from the saved races.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const { historyClock } = loadFragment('34-history-chart.js', ['historyClock'], {
  CONFIG: { historySize: 50 },
});

// Local times around Thu 17 Dec 2026 (weekday 3 with Mon = 0).
const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute, 0).getTime();

test('historyClock finds the busiest hour, the busiest weekday and the fastest weekday', () => {
  const rows = [
    { wpm: 100, at: at(14, 20, 5) },       // Mon 20:05
    { wpm: 110, at: at(15, 20, 40) },      // Tue 20:40
    { wpm: 120, at: at(17, 20, 10) },      // Thu 20:10 -> busiest hour 20:00-21:00 (3)
    { wpm: 130, at: at(19, 9, 30) },       // Sat 09:30
    { wpm: 90, at: at(19, 9, 45) },        // Sat 09:45 -> Sat avg 110 (2 races)
    { wpm: 0, at: at(19, 10, 0) },         // no measured WPM: not a race
    { at: at(19, 11, 0) },                 // no WPM at all: out
  ];
  const clock = historyClock(rows);
  assert.equal(clock.measured, 5);
  assert.equal(clock.dated, 5);
  assert.equal(clock.peakHour, 20);
  assert.equal(clock.peakHourCount, 3);
  assert.equal(clock.peakHourAvg, 110);
  assert.equal(clock.bestDay, 5, 'Saturday has the most dated races');
  assert.equal(clock.bestWeekday, 'Sat');
  assert.equal(clock.bestDayCount, 2);
  assert.equal(clock.fastestWeekday, 'Sat');
  assert.equal(clock.fastestWeekdayAvg, 110);
  assert.equal(clock.fastest, 130);
  assert.equal(clock.text, 'clock · 5 races · busiest 20:00-21:00 (3) · most on Sat (2) · fastest Sat 110 wpm');
  assert.equal(clock.hours[20], 3);
  assert.equal(clock.days[5], 2);
});

test('historyClock needs two races before naming an hour or a weekday', () => {
  const one = historyClock([{ wpm: 100, at: at(17, 20, 5) }]);
  assert.equal(one.peakHour, 20);
  assert.equal(one.peakHourCount, 1);
  assert.equal(one.bestWeekday, '');
  assert.equal(one.fastestWeekday, '');
  assert.equal(one.text, 'clock · 1 race');
  const fast = historyClock([
    { wpm: 100, at: at(17, 20, 5) },
    { wpm: 140, at: at(17, 20, 30) },
  ]);
  assert.equal(fast.fastestWeekday, 'Thu');
  assert.equal(fast.fastestWeekdayAvg, 120);
  assert.equal(fast.bestWeekday, 'Thu', 'the same weekday has the most races with two rows');
});

test('historyClock ignores rows without a real timestamp and prints nothing on an empty history', () => {
  assert.equal(historyClock([]).text, '');
  assert.equal(historyClock(null).text, '');
  assert.equal(historyClock(undefined).text, '');
  const odd = historyClock([
    { wpm: 95, at: null },
    { wpm: 96, at: 'nope' },
    { wpm: 97, at: -5 },
    { wpm: 98, at: 9e15 },
    { wpm: 0, at: at(17, 12, 0) },
  ]);
  assert.equal(odd.measured, 4);
  assert.equal(odd.undated, 4);
  assert.equal(odd.dated, 0);
  assert.equal(odd.text, '');
});

test('historyClock breaks the hour tie and the fastest-day tie the same way every run', () => {
  const rows = [
    { wpm: 100, at: at(17, 8, 0) },
    { wpm: 100, at: at(17, 9, 0) },
    { wpm: 100, at: at(17, 8, 30) },
    { wpm: 100, at: at(17, 9, 30) },
  ];
  const clock = historyClock(rows);
  assert.equal(clock.peakHour, 8, 'the earlier hour wins a tie');
  assert.equal(clock.peakHourCount, 2);
  assert.equal(clock.fastestWeekday, 'Thu');
  assert.equal(clock.hours[8], 2);
  assert.equal(clock.hours[9], 2);
});

test('shipped wiring: clock line markup, ref, painter and 180 ms animation', () => {
  const html = fs.readFileSync(path.join(ROOT, 'src', '83-panel-html.js'), 'utf8');
  const refs = fs.readFileSync(path.join(ROOT, 'src', '80a0-panel-refs.js'), 'utf8');
  const challenges = fs.readFileSync(path.join(ROOT, 'src', '77-panel-challenges.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'src', '79-panel-css.js'), 'utf8');
  assert.match(html, /data-field="clockLine"/);
  assert.match(html, /class="week-recap clock-line"/);
  assert.match(refs, /clockLine: pick\('\[data-field="clockLine"\]'\)/);
  assert.match(challenges, /historyClock\(raceHistory\)/);
  assert.match(challenges, /setData\(panel\.refs\.clockLine, 'peakHour'/);
  assert.match(css, /\.clock-line \{ color: var\(--ink-3\); animation: clock-in 180ms ease both; \}/);
  assert.match(css, /@keyframes clock-in \{ from \{ opacity: 0; transform: translateY\(3px\); \} to \{ opacity: 1; transform: none; \} \}/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.records-line \{ animation: none; \} \.clock-line \{ animation: none; \} \.days-line \{ animation: none; \} \}/);
});

summary('history clock');
