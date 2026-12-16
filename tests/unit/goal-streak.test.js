'use strict';

// Round 71: daily goal streak. Consecutive days that met the daily race goal,
// the best run and the days met in the saved year, read from the stored
// races-per-day counts. Pure helper plus the shipped wiring, no DOM.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const source = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const api = loadFragment('20-utils.js', ['goalStreakFor', 'stopAlertFor'], {
  clamp: (value, min, max) => Math.min(max, Math.max(min, value)),
  absentValue: (value) => value === null || value === undefined
    || (typeof value === 'string' && value.trim() === ''),
  window: {}, document: {}, navigator: {},
});

const NOW = new Date(2026, 11, 16, 12, 0, 0).getTime();

test('consecutive days that met the goal count as the current streak', () => {
  const streak = api.goalStreakFor({
    '2026-12-16': 6, '2026-12-15': 5, '2026-12-14': 5, '2026-12-13': 1, '2026-12-10': 8,
  }, 5, NOW);
  assert.equal(streak.goal, 5);
  assert.equal(streak.current, 3);
  assert.equal(streak.best, 3);
  assert.equal(streak.days, 4);
  assert.equal(streak.text, '3d streak · best 3d · 4 days met');
});

test('today in progress does not break a streak that ended yesterday', () => {
  const streak = api.goalStreakFor({ '2026-12-16': 2, '2026-12-15': 5, '2026-12-14': 5 }, 5, NOW);
  assert.equal(streak.current, 2);
  assert.equal(streak.best, 2);
  assert.equal(streak.text, '2d streak · best 2d · 2 days met');
});

test('an older run is kept as the best even after a miss', () => {
  const streak = api.goalStreakFor({
    '2026-12-16': 5,
    '2026-12-13': 9, '2026-12-12': 6, '2026-12-11': 5, '2026-12-10': 5,
    '2026-12-08': 5, '2026-12-07': 3,
  }, 5, NOW);
  assert.equal(streak.current, 1);
  assert.equal(streak.best, 4);
  assert.equal(streak.days, 6);
  assert.equal(streak.text, '1d streak · best 4d · 6 days met');
});

test('a missed yesterday resets the current streak to zero', () => {
  const streak = api.goalStreakFor({ '2026-12-15': 1, '2026-12-14': 5, '2026-12-13': 5 }, 5, NOW);
  assert.equal(streak.current, 0);
  assert.equal(streak.best, 2);
  assert.equal(streak.text, 'no streak · best 2d · 2 days met');
});

test('a goal with no day met still gives the empty wording', () => {
  const streak = api.goalStreakFor({ '2026-12-16': 1 }, 5, NOW);
  assert.equal(streak.current, 0);
  assert.equal(streak.best, 0);
  assert.equal(streak.days, 0);
  assert.equal(streak.text, 'no streak · best 0d · no day met yet');
});

test('a goal of zero is off and junk rows never count', () => {
  const off = api.goalStreakFor({ '2026-12-16': 999 }, 0, NOW);
  assert.equal(off.goal, 0);
  assert.equal(off.current, 0);
  assert.equal(off.best, 0);
  assert.equal(off.days, 0);
  assert.equal(off.text, '');
  const streak = api.goalStreakFor({
    '2026-12-16': 5, 'not-a-day': 50, '2026-12-15': 'junk', '2026-12-14': 7,
  }, 5, NOW);
  assert.equal(streak.days, 2, 'junk keys and junk counts are skipped');
  assert.equal(streak.current, 1, 'a junk yesterday breaks the live run');
  assert.equal(streak.best, 1);
});

test('the streak row is wired into the Daily budget card', () => {
  const html = source('src/83-panel-html.js');
  assert.match(html, /data-field="goalStreak"/, 'the row exists in the panel markup');
  assert.match(html, /<span>goal streak<\/span>/, 'the row is labelled');
  const refs = source('src/80a0-panel-refs.js');
  assert.match(refs, /goalStreak: pick\('\[data-field="goalStreak"\]'\)/, 'the ref is looked up');
  const update = source('src/80c1-panel-update.js');
  assert.match(update, /goalStreakFor\(readDailyRaces\(\), goalValue\(\), Date\.now\(\)\)/,
    'the paint path reads the stored day counts and the saved goal');
  assert.match(update, /setText\(panel\.refs\.goalStreak/, 'the row is painted');
});

test('a capped stop is announced but a manual stop is not', () => {
  assert.equal(api.stopAlertFor('daily time limit 30m').tag, 'limit');
  assert.equal(api.stopAlertFor('limit 20 races').title, 'Nitro Wraith: session closed');
  assert.match(api.stopAlertFor('daily goal 5 races').body, /daily goal 5 races/);
  assert.equal(api.stopAlertFor('stopped manually', true), null);
  assert.equal(api.stopAlertFor('stopped manually'), null);
  assert.equal(api.stopAlertFor('DQ streak: stopped before the site block (5 in a row)'), null);
  assert.equal(api.stopAlertFor(''), null);
  assert.equal(api.stopAlertFor(null), null);

  const session = source('src/70-session.js');
  assert.match(session, /const capped = stopAlertFor\(reason, manual\);/, 'panic asks the classifier');
  assert.match(session, /if \(capped\) notifyUser\(capped\.title, capped\.body, capped\.tag\);/,
    'a capped stop reaches the desktop alert');
});

summary('goal streak');
