'use strict';

// Round 69: daily time budget. The day already had a race cap, an XP cap and a
// race goal. A third cap limits how long the bot types each day, measured from
// the real race rows. The pure math, the day summary field, the config
// round-trip and the shipped wiring are checked here.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const source = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const policy = loadFragment('36-queue-policy.js', [
  'dailyCapsFor', 'raceTimeMs', 'RACE_TIME_MAX_MS',
]);
const utils = loadFragment('20-utils.js', ['configInt', 'limitMinutesText', 'sessionLimitsFrom'], {
  clamp: (value, min, max) => Math.min(max, Math.max(min, value)),
  absentValue: (value) => value === null || value === undefined
    || (typeof value === 'string' && value.trim() === ''),
});
const day = loadFragment('10-config.js', [
  'todayEmpty', 'mergeDay', 'dayParseAny', 'applyDayBump',
], { window: {}, document: {}, navigator: {} });

test('race time takes a real race duration and ignores junk', () => {
  assert.equal(policy.raceTimeMs(1000, 61000), 60000);
  assert.equal(policy.raceTimeMs(1000, 1000), 0, 'a zero-length race is not time');
  assert.equal(policy.raceTimeMs(61000, 1000), 0, 'a backwards clock is not time');
  assert.equal(policy.raceTimeMs(0, 61000), 0, 'a missing start is not time');
  assert.equal(policy.raceTimeMs('nope', 61000), 0);
  assert.equal(policy.raceTimeMs(1000, 31 * 60000), policy.RACE_TIME_MAX_MS,
    'a sample longer than half an hour is clamped');
});

test('the daily time cap hits at its minute and warns at 80%', () => {
  const caps = { raceCap: 0, xpCap: 0, timeCap: 60 };
  const before = policy.dailyCapsFor({ races: 4, raceMs: 47 * 60000 }, caps);
  assert.equal(before.timeCap, 60);
  assert.equal(before.timeHit, false);
  assert.equal(before.warn, false);

  const near = policy.dailyCapsFor({ races: 4, raceMs: 48 * 60000 }, caps);
  assert.equal(near.timeHit, false);
  assert.equal(near.warn, true, '80% of the time budget warns first');

  const hit = policy.dailyCapsFor({ races: 5, raceMs: 60 * 60000 }, caps);
  assert.equal(hit.timeHit, true);
  assert.equal(hit.raceMs, 60 * 60000);

  const over = policy.dailyCapsFor({ races: 6, raceMs: 75 * 60000 }, caps);
  assert.equal(over.timeHit, true);
});

test('no time cap and a missing summary never hit it', () => {
  assert.equal(policy.dailyCapsFor({ races: 6, raceMs: 90 * 60000 }, {}).timeHit, false);
  assert.equal(policy.dailyCapsFor({ races: 6, raceMs: 90 * 60000 }, { timeCap: 0 }).warn, false);
  assert.equal(policy.dailyCapsFor(null, { timeCap: 30 }).timeHit, false);
  assert.equal(policy.dailyCapsFor({ races: 1 }, { timeCap: 30 }).raceMs, 0);
  assert.equal(policy.dailyCapsFor({ races: 1, raceMs: -5 }, { timeCap: 30 }).raceMs, 0);
});

test('the day summary keeps race time across bumps, merges and parses', () => {
  const one = day.todayEmpty();
  assert.equal(one.raceMs, 0);
  day.applyDayBump(one, { races: 1, raceMs: 45000 }, 1000);
  day.applyDayBump(one, { races: 1, raceMs: 30000 }, 2000);
  assert.equal(one.raceMs, 75000);
  assert.equal(one.races, 2);

  const merged = day.mergeDay(day.todayEmpty(), one);
  assert.equal(merged.raceMs, 75000, 'two windows add their race time');

  const parsed = day.dayParseAny(JSON.stringify({ date: '2026-12-16', raceMs: 90000 }));
  assert.equal(parsed.raceMs, 90000);
  const bad = day.dayParseAny(JSON.stringify({ date: '2026-12-16', raceMs: 'Infinity' }));
  assert.equal(bad.raceMs, 0, 'a non-finite time is not a figure');
});

test('configInt ignores missing values and clamps real ones', () => {
  assert.equal(utils.configInt(null), null);
  assert.equal(utils.configInt(undefined), null);
  assert.equal(utils.configInt(''), null);
  assert.equal(utils.configInt('   '), null);
  assert.equal(utils.configInt(true), null);
  assert.equal(utils.configInt(false), null);
  assert.equal(utils.configInt('nope'), null);
  assert.equal(utils.configInt(Infinity), null);
  assert.equal(utils.configInt('0', 0, 10), 0, 'a saved zero is a value');
  assert.equal(utils.configInt('12.6', 0, 20), 13);
  assert.equal(utils.configInt(-5, 0, 20), 0);
  assert.equal(utils.configInt(99, 0, 20), 20);
});

test('the limits reader carries the daily minute cap with a default of zero', () => {
  const keys = {
    raceLimit: 'r', timeLimit: 't', xpLimit: 'x',
    dailyRaceLimit: 'dr', dailyXpLimit: 'dx', dailyMinuteLimit: 'dm',
  };
  const saved = new Map();
  const disk = {
    get: (key) => (saved.has(key) ? saved.get(key) : null),
    set: (key, value) => saved.set(key, value),
  };
  const limits = utils.sessionLimitsFrom(disk, { raceLimit: 0, timeLimit: 0, xpLimit: 0 }, keys);
  assert.equal(limits.dailyMinuteLimit, 0);
  saved.set('dm', '60');
  assert.equal(utils.sessionLimitsFrom(disk, {}, keys).dailyMinuteLimit, 60);
  saved.set('dm', '9999');
  assert.equal(utils.sessionLimitsFrom(disk, {}, keys).dailyMinuteLimit, 1440);
});

test('the daily time cap is wired through state, UI, garage and storage', () => {
  const config = source('src/10-config.js');
  assert.match(config, /dailyMinuteLimit: 'autoTyperDailyMinuteLimit'/, 'storage key exists');
  assert.match(config, /raceMs: 0, chKeys: \[\]/, 'the day summary starts with race time');

  const state = source('src/50-state.js');
  assert.match(state, /timeCap: session\.dailyMinuteLimit/, 'dailyCaps reads the cap');
  assert.match(state, /daily\.raceHit \|\| daily\.xpHit \|\| daily\.timeHit \|\| dailyGoalStopHit\(\)/,
    'the daily limit check includes race time');
  assert.match(state, /daily time limit \$\{limitMinutesText\(daily\.timeCap\)\}/,
    'the close reason names the daily time limit');
  assert.match(state, /dailyMinuteLimit: session\.dailyMinuteLimit/, 'the run snapshot carries it');

  const session = source('src/70-session.js');
  assert.match(session, /const DAILY_MINUTE_STEPS = \[0, 30, 60, 90, 120\]/);
  assert.match(session, /function setDailyTimeLimit\(value\)/);
  assert.match(session, /disk\.set\(KEYS\.dailyMinuteLimit, String\(next\)\)/);

  const markup = source('src/83-panel-html.js');
  assert.match(markup, /data-field="dailyTimeRow"/);
  assert.match(markup, /data-field="dailyTime"/);
  assert.match(markup, /data-field="dailyTimeSlider"/);
  const refs = source('src/80a0-panel-refs.js');
  assert.match(refs, /dailyTimeSlider: pick\('\[data-field="dailyTimeSlider"\]'\)/);
  const actions = source('src/80a1-panel-create.js');
  assert.match(actions, /DAILY_MINUTE_STEPS\.find/);
  assert.match(actions, /paintDailyTimeSlider\(\)/);
  const rail = source('src/82-panel-rail.js');
  assert.match(rail, /function paintDailyTimeSlider\(\)/);
  const update = source('src/80c1-panel-update.js');
  assert.match(update, /setText\(panel\.refs\.dailyTime/);
  assert.match(update, /Daily race time:/);

  const queue = source('src/90-queue.js');
  assert.match(queue, /daily\.timeCap > 0/, 'the garage shows the time budget');
  assert.match(queue, /KEYS\.dailyMinuteLimit && Number\.isFinite\(value\)/, 'garage storage sync');
  assert.match(queue, /session\.dailyMinuteLimit = clamp\(value \| 0, 0, 1440\)/);
  const theme = source('src/81-panel-theme.js');
  assert.match(theme, /KEYS\.dailyMinuteLimit && Number\.isFinite\(value\)/, 'race panel storage sync');
});

test('the daily time cap travels in the config and the diagnostic report', () => {
  const config = source('src/75-panel-config.js');
  assert.match(config, /dailyMinuteLimit: session\.dailyMinuteLimit/);
  assert.match(config, /dailyRaceLimit: session\.dailyRaceLimit/);
  assert.match(config, /dailyXpLimit: session\.dailyXpLimit/);
  assert.match(config, /dailyGoal: goalValue\(\)/);
  assert.match(config, /goalStop: goalStopValue\(\)/);

  const challenges = source('src/77-panel-challenges.js');
  assert.match(challenges, /configInt\(data\.dailyMinuteLimit, 0, 1440\)/);
  assert.match(challenges, /setDailyTimeLimit\(dailyMinuteLimit\)/);
  assert.match(challenges, /configInt\(data\.dailyRaceLimit, 0, 2000\)/);
  assert.match(challenges, /configInt\(data\.dailyXpLimit, 0, 10000000\)/);
  assert.match(challenges, /goalWrite\(dailyGoal\)/);
  assert.match(challenges, /goalStopWrite\(data\.goalStop\)/);
  assert.match(challenges, /daily: \(\(\) => \{/, 'the report carries a daily block');
  assert.match(challenges, /timeMin: Math\.floor\(caps\.raceMs \/ 60000\)/);
  assert.match(challenges, /goalStop: goalStopValue\(\)/);

  const history = source('src/32-history.js');
  assert.match(history, /raceMs: raceTimeMs\(session\.startedAt, session\.endedAt\)/);
  const results = source('src/72-results.js');
  assert.match(results, /raceMs: raceTimeMs\(session\.startedAt, session\.endedAt\)/,
    'the day summary is bumped with the race time');
});

summary('daily-time');
