'use strict';

// Round 75: next milestone line in the Last 7 days card: how many measured
// races remain to the next round race count and how many WPM remain to the
// next ten-WPM band of the all-time average, from the saved races.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const { historyMilestone } = loadFragment('34-history-chart.js', ['historyMilestone'], {
  CONFIG: { historySize: 50 },
});

test('historyMilestone names the races and WPM left to the next round marks', () => {
  const rows = [{ wpm: 84 }, { wpm: 86 }, { wpm: 82 }];
  const result = historyMilestone(rows);
  assert.equal(result.races, 3);
  assert.equal(result.avg, 84);
  assert.equal(result.nextRaces, 10);
  assert.equal(result.racesLeft, 7);
  assert.equal(result.nextWpm, 90);
  assert.equal(result.wpmLeft, 6);
  assert.equal(result.text, 'next · 7 races to 10 · 6 wpm to 90 avg');
});

test('historyMilestone uses the singular race and skips a band already reached', () => {
  const nine = Array.from({ length: 9 }, () => ({ wpm: 100 }));
  const almost = historyMilestone(nine);
  assert.equal(almost.nextRaces, 10);
  assert.equal(almost.racesLeft, 1);
  assert.equal(almost.nextWpm, 110);
  assert.equal(almost.text, 'next · 1 race to 10 · 10 wpm to 110 avg');

  // Mean 89.6 rounds to 90 and the next band is 90: no WPM part is printed.
  const onBand = historyMilestone(Array.from({ length: 4 }, () => ({ wpm: 89.6 })));
  assert.equal(onBand.avg, 90);
  assert.equal(onBand.nextWpm, 90);
  assert.equal(onBand.wpmLeft, 0);
  assert.equal(onBand.text, 'next · 6 races to 10');
});

test('historyMilestone skips rows without a real measured WPM', () => {
  assert.equal(historyMilestone([]).text, '');
  assert.equal(historyMilestone(null).text, '');
  assert.equal(historyMilestone(undefined).text, '');
  const odd = historyMilestone([
    { wpm: 90 }, { wpm: 90 }, { wpm: 90 },
    { wpm: 0 }, { wpm: null }, { wpm: 'nope' }, { at: 123 }, null, { wpm: '96' },
  ]);
  assert.equal(odd.races, 4, 'three numeric WPM rows plus the numeric string');
  assert.equal(odd.text, 'next · 6 races to 10 · 8 wpm to 100 avg');
});

test('historyMilestone crosses the big count marks in order', () => {
  const many = (count, wpm) => Array.from({ length: count }, () => ({ wpm }));
  assert.equal(historyMilestone(many(10, 95)).nextRaces, 25);
  assert.equal(historyMilestone(many(25, 95)).nextRaces, 50);
  assert.equal(historyMilestone(many(99, 95)).racesLeft, 1);
  assert.equal(historyMilestone(many(100, 95)).nextRaces, 200);
});

test('shipped wiring: milestone line markup, ref, painter and 180 ms animation', () => {
  const html = fs.readFileSync(path.join(ROOT, 'src', '83-panel-html.js'), 'utf8');
  const refs = fs.readFileSync(path.join(ROOT, 'src', '80a0-panel-refs.js'), 'utf8');
  const challenges = fs.readFileSync(path.join(ROOT, 'src', '77-panel-challenges.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'src', '79-panel-css.js'), 'utf8');
  assert.match(html, /data-field="milestoneLine"/);
  assert.match(html, /class="week-recap milestone-line"/);
  assert.match(refs, /milestoneLine: pick\('\[data-field="milestoneLine"\]'\)/);
  assert.match(challenges, /historyMilestone\(raceHistory\)/);
  assert.match(challenges, /setData\(panel\.refs\.milestoneLine, 'nextWpm'/);
  assert.match(css, /\.milestone-line \{ color: var\(--ink-3\); animation: milestone-in 180ms ease both; \}/);
  assert.match(css, /@keyframes milestone-in \{ from \{ opacity: 0; transform: translateY\(3px\); \} to \{ opacity: 1; transform: none; \} \}/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.milestone-line \{ animation: none; \} \}/);
});

summary('history milestone');
