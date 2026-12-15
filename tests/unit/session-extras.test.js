'use strict';

/*
 * Round 65 helpers: live race strip, last session recap, goal forecast and the
 * dry run. The dry run runs the shipped pacer and error schedule in a sandbox
 * and proves the session state is restored afterwards.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const STORE = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
  length: 0,
  key: () => null,
};
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const average = ([min, max]) => (min + max) / 2;
const wpmInt = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number) : 0;
};

function seededMath(seed) {
  let state = seed >>> 0;
  const math = Object.create(Math);
  math.random = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  return math;
}

const helpers = loadFragment('85-queue-helpers.js', [
  'raceStripFrom',
  'recapDurationText',
  'sessionRecapFrom',
  'recapCopyLine',
  'goalForecastText',
  'dryRunLine',
], { clamp });

test('race strip splits the current word at the typing index', () => {
  const strip = helpers.raceStripFrom('the quick brown fox jumps', 7);
  assert.equal(strip.pos, 7);
  assert.equal(strip.total, 25);
  assert.equal(strip.typedPart, 'qui');
  assert.equal(strip.restPart, 'ck');
  assert.equal(JSON.stringify(strip.ahead), JSON.stringify(['brown', 'fox', 'jumps']));
  assert.equal(strip.text, 'quick brown fox jumps');
});

test('race strip moves to the next word when the index sits on a space', () => {
  const strip = helpers.raceStripFrom('the quick brown fox', 3);
  assert.equal(strip.typedPart, '');
  assert.equal(strip.restPart, 'quick');
  assert.equal(JSON.stringify(strip.ahead), JSON.stringify(['brown', 'fox']));
});

test('race strip clamps bad input and caps the look ahead', () => {
  const empty = helpers.raceStripFrom('', 4);
  assert.equal(empty.text, '');
  assert.equal(empty.total, 0);
  const many = helpers.raceStripFrom('one two three four five six seven eight nine ten', 0, 3);
  assert.equal(many.restPart, 'one');
  assert.equal(JSON.stringify(many.ahead), JSON.stringify(['two', 'three', 'four']));
  const past = helpers.raceStripFrom('one two', 99);
  assert.equal(past.pos, 7);
  assert.equal(past.typedPart, 'two');
  assert.equal(past.restPart, '');
  assert.equal(past.text, 'two');
});

test('recap keeps the numbers, duration and copy line', () => {
  const recap = helpers.sessionRecapFrom(
    { at: 1700000000000, races: 12, wpm: 103.4, acc: 97.2, xp: 8400, dq: 1, reason: 'limit 25 races' },
    { durationMs: 14 * 60000, best: 112.6 },
  );
  assert.equal(recap.races, 12);
  assert.equal(recap.wpm, 103);
  assert.equal(recap.acc, 97);
  assert.equal(recap.xp, 8400);
  assert.equal(recap.dq, 1);
  assert.equal(recap.best, 113);
  assert.equal(helpers.recapDurationText(recap.durationMs), '14m');
  assert.equal(
    helpers.recapCopyLine(recap),
    'session recap: 12 races · avg 103 wpm · 97% acc · 8,400 xp · best 113 wpm · 1 dq · 14m',
  );
  assert.equal(helpers.recapDurationText(45000), '45s');
  assert.equal(helpers.recapDurationText(3900000), '1h 05m');
  assert.equal(helpers.sessionRecapFrom(null), null);
  assert.equal(helpers.sessionRecapFrom({ races: 0, dq: 0 }), null);
  assert.equal(helpers.recapCopyLine(null), '');
});

test('goal forecast names the races left and the time at this pace', () => {
  assert.equal(helpers.goalForecastText({ on: false }, 60000), '');
  assert.equal(helpers.goalForecastText({ on: true, done: true, left: 0 }, 60000), 'goal reached today');
  assert.equal(helpers.goalForecastText({ on: true, done: false, left: 3 }, 90000), '3 races to go today · ~5 min at this pace');
  assert.equal(helpers.goalForecastText({ on: true, done: false, left: 1 }, 0), '1 race to go today');
});

test('dry run line formats the real result', () => {
  assert.equal(helpers.dryRunLine(null), 'idle');
  assert.equal(
    helpers.dryRunLine({ target: 110, wpm: 109.84, accuracy: 96.7, chars: 291, seconds: 31.8 }),
    'target 110 wpm · got 109.8 wpm · 97% acc · 291 chars in 31.8s',
  );
});

test('dry run uses the real pacer, lands near the target and restores the session', () => {
  const CONFIG = loadFragment('10-config.js', ['CONFIG'], { window: {}, localStorage: STORE }).CONFIG;
  CONFIG.wpm.hardCap = 120;
  CONFIG.guard.maxWpmLegit = 120;
  const pace = loadFragment('24-pace.js', [
    'sessionTargetFor', 'ceilingForSession', 'racePlanFor',
    'typingMsForAccepted', 'acceptedMsForTyping', 'mistakeRate', 'accuracyGoalAt',
  ], { CONFIG, clamp, average, wpmInt });
  const target = pace.sessionTargetFor(100, 125);
  CONFIG.wpm.hardCap = pace.ceilingForSession(
    CONFIG.wpm.hardCap, 125, target, CONFIG.calibration.ceilingMin, CONFIG.calibration.ceilingMax,
  );
  CONFIG.guard.maxWpmLegit = CONFIG.wpm.hardCap;
  const session = {
    chars: 7, total: 50, errors: 1, errorBudget: 0, lastErrorAt: 0,
    typing: false, startedAt: 0, endedAt: 0, trim: 1, carefulRaces: 0,
    raceAccDrift: 0, raceAccPhase: 0, nitroSpread: 0, siteDelayScale: 1,
    racePlanWpm: 110, pauseKey: 0, pauseSpaces: 0, nextHesitation: 0, nextWordPause: 0,
  };
  const before = JSON.stringify(session);
  const sandbox = {
    CONFIG,
    session,
    clamp,
    average,
    wpmInt,
    randInt: (min, max) => Math.floor(seededMath(7).random() * (max - min + 1)) + min,
    log: () => {},
    raceWpm: () => 110,
    raceAccuracyGoal: () => 97,
    sessionTargetWpm: () => target,
    paceCap: () => CONFIG.wpm.hardCap - 2,
    typingMsForAccepted: pace.typingMsForAccepted,
    acceptedMsForTyping: pace.acceptedMsForTyping,
    mistakeRate: pace.mistakeRate,
    wpmNow: () => 0,
    Math: seededMath(42),
  };
  const engine = loadFragment('60-pacing.js', ['dryRunSimulate', 'DRY_RUN_TEXT'], sandbox);
  assert.ok(engine.DRY_RUN_TEXT.length > 120, 'sample text is a real lesson');
  const result = engine.dryRunSimulate(engine.DRY_RUN_TEXT, 110);
  assert.ok(result, 'the dry run returns a result');
  assert.equal(result.target, 110);
  assert.equal(result.chars, engine.DRY_RUN_TEXT.length);
  assert.ok(result.wpm > 98 && result.wpm < 122, `dry run wpm stays near 110, got ${result.wpm}`);
  assert.ok(result.accuracy >= 90 && result.accuracy <= 100, `accuracy stays near 97, got ${result.accuracy}`);
  assert.ok(result.seconds > 10 && result.seconds < 60, 'time matches the sample length');
  assert.equal(JSON.stringify(session), before, 'session state is restored after the dry run');
});

test('the panel wires the strip, recap and dry run markup', () => {
  const html = fs.readFileSync(path.join(ROOT, 'src', '83-panel-html.js'), 'utf8');
  const refs = fs.readFileSync(path.join(ROOT, 'src', '80a0-panel-refs.js'), 'utf8');
  const actions = fs.readFileSync(path.join(ROOT, 'src', '80a0-panel-actions.js'), 'utf8');
  const live = fs.readFileSync(path.join(ROOT, 'src', '80b2-panel-live.js'), 'utf8');
  for (const field of ['raceStrip', 'raceStripTyped', 'raceStripRest', 'raceStripAhead',
    'recapCard', 'recapLine', 'recapRaces', 'recapWpm', 'recapAcc', 'recapXp', 'recapBest',
    'recapTime', 'recapCopy', 'dryRunNote']) {
    assert.ok(html.includes(`data-field="${field}"`), `markup has ${field}`);
    assert.ok(refs.includes(`${field}: pick('[data-field="${field}"]')`), `refs map ${field}`);
  }
  assert.match(html, /data-act="dryRun"/, 'TUNE has the dry run button');
  assert.match(actions, /chip\.dataset\.act === 'dryRun'/, 'the cfg click handler runs the dry run');
  assert.match(actions, /panel\.refs\.recapCopy\.addEventListener\('click'/, 'recap copy has a click handler');
  assert.match(live, /paintRaceStrip\(\);/, 'the live numbers paint the race strip');
  assert.match(live, /paintRecap\(\);\s*paintDryRun\(\);/, 'the hero summary paints the recap and dry run');
});

summary('session extras');
