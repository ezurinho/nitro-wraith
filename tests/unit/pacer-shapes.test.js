'use strict';

/*
 * The pacer must land on its target for every lesson shape, not only for the
 * reference text. Four targets (150, 180, 217, 240) against four lessons:
 * normal words, many symbols, many capitals and short words. Each race runs
 * for 60 simulated seconds through the shipped nextDelay and rollError.
 *
 * Two defects made this fail before:
 * - the shape gain came from the reference text, so a symbol-heavy lesson ran
 *   up to 8 WPM off its target;
 * - the error budget was rolled per key, so a 60 s slice could spend 4% on a
 *   3% budget and the race ended 10 WPM under its target with the time gone.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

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

const NORMAL = ('the quick brown fox jumps over the lazy dog, and the race keeps going while the clock runs. '
  + 'a steady pace wins races, but nobody types the same way twice. ').repeat(24);
const SYMBOLS = 'a#b$c%d&e*f(g)h!i?j+k=l/m%n&o#p$q@r!s^t&u*v(w)x-y_z; '.repeat(90);
const CAPS = ('The Quick Brown FOX Jumps OVER The LAZY Dog, AND The RACE Keeps GOING While The CLOCK RUNS. '
  + 'A STEADY Pace WINS Races, BUT NOBODY Types The SAME Way TWICE. ').repeat(20);
const SHORT = ('the cat sat on the mat. a dog ran to the red box! we go up and it is fun, so we run. ').repeat(40);

const SHAPES = [
  ['normal', NORMAL],
  ['symbols', SYMBOLS],
  ['caps', CAPS],
  ['short', SHORT],
];

function race(profile) {
  const CONFIG = loadFragment('10-config.js', ['CONFIG'], { window: {}, localStorage: STORE }).CONFIG;
  CONFIG.wpm.hardCap = 120;
  CONFIG.guard.maxWpmLegit = 120;
  const pace = loadFragment('24-pace.js', [
    'sessionTargetFor', 'ceilingForSession', 'racePlanFor',
    'typingMsForAccepted', 'acceptedMsForTyping', 'mistakeRate', 'accuracyGoalAt',
  ], { CONFIG, clamp, average, wpmInt });
  const target = pace.sessionTargetFor(profile.average, profile.top);
  CONFIG.wpm.hardCap = pace.ceilingForSession(
    CONFIG.wpm.hardCap,
    profile.top,
    target,
    CONFIG.calibration.ceilingMin,
    CONFIG.calibration.ceilingMax,
    CONFIG.calibration.ceilingTopShare
  );
  CONFIG.guard.maxWpmLegit = CONFIG.wpm.hardCap;
  const cap = CONFIG.wpm.hardCap;
  const plan = pace.racePlanFor(target, profile.average, 0, CONFIG.calibration.minWpm, cap - 2);
  const content = profile.content;
  const session = {
    chars: 0, total: content.length, errors: 0, errorBudget: 0, lastErrorAt: 0,
    nitroSpread: 0, trim: 1, carefulRaces: 0, raceAccDrift: 0, raceAccPhase: 0,
    typing: true, startedAt: 1000, endedAt: 0, siteDelayScale: 1,
  };
  const math = seededMath(profile.seed);
  const accepted = { value: 0 };
  const sandbox = {
    CONFIG,
    session,
    clamp,
    average,
    randInt: (min, max) => Math.floor(math.random() * (max - min + 1)) + min,
    log: () => {},
    raceWpm: () => plan,
    raceAccuracyGoal: () => 97,
    sessionTargetWpm: () => target,
    paceCap: () => cap - 2,
    typingMsForAccepted: pace.typingMsForAccepted,
    acceptedMsForTyping: pace.acceptedMsForTyping,
    mistakeRate: pace.mistakeRate,
    wpmNow: () => (session.endedAt > session.startedAt
      ? (accepted.value * 12000) / (session.endedAt - session.startedAt)
      : 0),
    Math: math,
  };
  const engine = loadFragment('60-pacing.js', ['nextDelay', 'rollError'], sandbox);
  const correction = average(CONFIG.humanize.correctionMs);
  let correct = 0;
  let attempts = 0;
  let time = 0;
  while (time < 60000 && correct < content.length && attempts < content.length * 2) {
    session.chars = attempts;
    session.endedAt = 1000 + time;
    const fail = engine.rollError(content);
    const delay = engine.nextDelay(content, correct % (content.length - 1), plan);
    time += delay;
    attempts += 1;
    if (fail) time += correction;
    else {
      correct += 1;
      accepted.value = correct;
    }
  }
  return {
    target,
    plan,
    cap,
    wpm: (correct * 12000) / time,
    accuracy: Math.round((100 * correct) / attempts),
    seconds: time / 1000,
  };
}

// Six seeds per case. One fixed seed hid a real failure: a late random pause
// pulled a 240 WPM short lesson 9 WPM under its target. The seeded stream is
// the same one the bot uses, so this is the real pacer, not a reimplementation.
const SEEDS = [1, 7, 13, 240054, 180064, 424242];

for (const target of [150, 180, 217, 240]) {
  // The pair the account formula turns into this exact target.
  const averageWpm = target - 17;
  const topWpm = target + 3;
  for (const [name, content] of SHAPES) {
    for (const seed of SEEDS) {
      const run = race({ average: averageWpm, top: topWpm, content, seed });
      test(`${target} WPM ${name} seed ${seed}: measured pace stays within 5 WPM`, () => {
        assert.equal(run.target, target, `formula target ${run.target}`);
        assert.equal(run.plan, target, `plan ${run.plan}`);
        assert.ok(run.seconds >= 59, `race stopped after ${run.seconds.toFixed(1)} s`);
        assert.ok(
          Math.abs(run.wpm - target) <= 5,
          `target ${target}, measured ${run.wpm.toFixed(1)} over ${run.seconds.toFixed(1)} s, `
          + `plan ${run.plan}, cap ${run.cap}`
        );
      });
      test(`${target} WPM ${name} seed ${seed}: accuracy stays in the human band`, () => {
        assert.ok(
          run.accuracy >= 88 && run.accuracy <= 98,
          `accuracy ${run.accuracy}% is outside 88-98%`
        );
      });
      test(`${target} WPM ${name} seed ${seed}: the cap leaves room for the target`, () => {
        assert.ok(run.cap >= target + 2, `cap ${run.cap} under ${target}`);
        assert.ok(run.wpm <= run.cap + 1, `measured ${run.wpm.toFixed(1)} over cap ${run.cap}`);
      });
    }
  }
}

// A doubtful read has no safe target and must not start a race. The panel
// shows the same sentence, and waitForRaceStart refuses before the first key.
const pace = loadFragment('24-pace.js', [
  'sessionTargetFor', 'paceReadProblem', 'usableTop',
], {
  CONFIG: { wpm: { hardCap: 120 }, calibration: { minWpm: 15, halfWidth: 6 } },
  clamp,
  average,
  wpmInt,
});

test('a missing top leaves no target', () => {
  assert.equal(pace.sessionTargetFor(180, 0), 0);
  assert.equal(pace.usableTop(0, 180), 0);
  assert.equal(pace.paceReadProblem(180, 0), 'the read has no top speed');
});

test('a top under the average leaves no target', () => {
  assert.equal(pace.sessionTargetFor(180, 170), 0);
  assert.equal(pace.usableTop(170, 180), 0);
  assert.equal(pace.paceReadProblem(180, 170), 'top 170 is not above the average 180');
});

test('a missing average leaves no target', () => {
  assert.equal(pace.sessionTargetFor(0, 230), 0);
  assert.equal(pace.sessionTargetFor(0, 230), 0);
  assert.equal(pace.paceReadProblem(0, 230), 'the read has no average speed');
});

test('a usable pair has no problem text', () => {
  assert.equal(pace.paceReadProblem(180, 230), '');
});

// The state path must use the same rule: every read replaces the top, so the
// previous top cannot survive a read that returned none.
test('the profile clears the top on every read and shows the problem', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'src', '30-profile.js'), 'utf8');
  const start = src.indexOf('function applyCalibration');
  const end = src.indexOf('\n  function ', start + 10);
  assert.ok(start > 0 && end > start, 'applyCalibration not found');
  const body = src.slice(start, end);
  assert.ok(body.includes('accountPaceTop = readTop'), 'the top is not replaced on every read');
  assert.ok(body.includes('paceReadProblem('), 'the profile does not name the read problem');
  assert.ok(src.includes('account not usable · '), 'the Account row does not show the problem');
});

// No key is pressed before the account pair is usable: the log line and the
// guard are the two halves of the rule the panel shows.
test('the race start refuses an unusable account read', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'src', '70-session.js'), 'utf8');
  const start = src.indexOf('async function waitForRaceStart');
  const end = src.indexOf('async function', start + 10);
  assert.ok(start > 0 && end > start, 'waitForRaceStart not found');
  const body = src.slice(start, end);
  assert.ok(body.includes('if (!hasAccountRead())'), 'the start has no account guard');
  assert.match(body, /No race started: the account was not read/);
});

summary('pacer shapes');
