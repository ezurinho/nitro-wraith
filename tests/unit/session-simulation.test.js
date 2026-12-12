'use strict';

/*
 * A complete session against the real pacing functions, not just the target
 * formula: the planner picks a ramp point, nextDelay types the lesson and
 * rollError spends the accuracy budget. The test fails when the engine reaches
 * the average but never the session target, which is the bug the shipped build
 * showed on a 130/230 account.
 */

const assert = require('node:assert/strict');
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
const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const wpmInt = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number) : 0;
};

function loadConfig() {
  return loadFragment('10-config.js', ['CONFIG'], { window: {}, localStorage: STORE }).CONFIG;
}

function loadPace(CONFIG) {
  return loadFragment(
    '24-pace.js',
    [
      'sessionTargetFor',
      'sessionRampTarget',
      'accuracyGoalAt',
      'typingMsForAccepted',
      'acceptedMsForTyping',
      'mistakeRate',
    ],
    { CONFIG, clamp, average, wpmInt }
  );
}

function seededMath(seed) {
  let state = seed >>> 0;
  const math = Object.create(Math);
  math.random = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  return math;
}

function runProfile(profile) {
  const CONFIG = loadConfig();
  CONFIG.wpm.hardCap = profile.hardCap;
  const pace = loadPace(CONFIG);
  const session = {
    chars: 0,
    total: 0,
    errors: 0,
    errorBudget: 0,
    lastErrorAt: 0,
    nitroSpread: 0,
    trim: 1,
    carefulRaces: 0,
    raceAccDrift: 0,
    raceAccPhase: 0,
    // The shipped race closes its pace against the clock. The harness used to
    // omit these fields, so baseDelay saw no live pace and every race ran on
    // the open-loop model. A 3% band on that model is luck, not a check.
    typing: true,
    startedAt: 1,
    endedAt: 0,
    correctChars: 0,
  };
  const sessionTarget = pace.sessionTargetFor(profile.average, profile.top);
  const sessionAccuracy = 97;
  let raceWpm = profile.average;
  const sandbox = {
    CONFIG,
    session,
    clamp,
    average,
    randInt,
    log: () => {},
    raceWpm: () => raceWpm,
    raceAccuracyGoal: () => pace.accuracyGoalAt(
      CONFIG.accuracy,
      sessionAccuracy,
      0,
      session.total > 0 ? session.chars / session.total : 0,
      0
    ),
    wpmNow: () => (session.endedAt > session.startedAt
      ? (session.correctChars * 12000) / (session.endedAt - session.startedAt)
      : 0),
    sessionTargetWpm: () => sessionTarget,
    paceCap: () => CONFIG.wpm.hardCap,
    typingMsForAccepted: pace.typingMsForAccepted,
    acceptedMsForTyping: pace.acceptedMsForTyping,
    mistakeRate: pace.mistakeRate,
    Math: seededMath(profile.seed),
  };
  const engine = loadFragment('60-pacing.js', ['nextDelay', 'rollError'], sandbox);

  const content = (
    'the quick brown fox jumps over the lazy dog, and the race keeps going while the clock runs. '
    + 'a steady pace wins races, but nobody types the same way twice. '
  ).repeat(16);
  const races = [];
  const correction = average(CONFIG.humanize.correctionMs);

  for (let number = 1; number <= profile.races; number++) {
    // The plan starts on the fixed target: there is no climb from the
    // average, so the first race is the number on the panel.
    const planned = pace.sessionRampTarget(
      sessionTarget,
      sessionTarget,
      number - 1,
      CONFIG.calibration.rampRaces
    );
    raceWpm = planned;
    session.chars = 0;
    session.total = content.length;
    session.errors = 0;
    session.errorBudget = 0;
    session.lastErrorAt = 0;

    let correct = 0;
    let attempts = 0;
    let time = 0;
    while (correct < content.length && attempts < content.length * 2) {
      session.chars = attempts;
      session.correctChars = correct;
      session.endedAt = 1 + time;
      const fail = engine.rollError(content);
      time += engine.nextDelay(content, correct % (content.length - 1), planned);
      attempts += 1;
      if (fail) {
        time += correction;
      } else {
        correct += 1;
      }
    }

    races.push({
      race: number,
      planned,
      achieved: Math.round((correct * 12000 / time) * 10) / 10,
      accuracy: Math.round(100 * correct / attempts),
    });
  }

  const mean = races.reduce((sum, race) => sum + race.achieved, 0) / races.length;
  return { profile, sessionTarget, mean, races };
}

function printSession(result) {
  const { profile, sessionTarget, mean, races } = result;
  console.log(`session ${profile.name} (${profile.races} races)`);
  for (const race of races) {
    console.log(`  race ${String(race.race).padStart(2)}: target ${race.planned}, achieved ${race.achieved}, accuracy ${race.accuracy}%`);
  }
  console.log(`summary ${profile.name}: planned target ${sessionTarget}, mean achieved ${mean.toFixed(1)}, delta ${((mean - sessionTarget) / sessionTarget * 100).toFixed(2)}%`);
}

const PROFILES = [
  { name: '130/230', average: 130, top: 230, hardCap: 223, sessionHint: 196, races: 40, seed: 130230 },
  { name: '45/62', average: 45, top: 62, hardCap: 120, sessionHint: 57, races: 40, seed: 4562 },
  { name: '228/230 capped', average: 228, top: 230, hardCap: 223, sessionHint: 228, races: 40, seed: 228230 },
  { name: '131/230', average: 131, top: 230, hardCap: 223, sessionHint: 196, races: 40, seed: 131230 },
  { name: '135/230', average: 135, top: 230, hardCap: 223, sessionHint: 196, races: 10, seed: 135230 },
  { name: '145/230', average: 145, top: 230, hardCap: 223, sessionHint: 196, races: 10, seed: 145230 },
];

const results = PROFILES.map(runProfile);
for (const result of results) printSession(result);

for (const result of results) {
  const target = result.sessionTarget;
  test(`${result.profile.name}: the session target is inside the account`, () => {
    assert.ok(target > 0, `target ${target}`);
    if (result.profile.name === '228/230 capped') {
      // The average is the floor even when the top margin and the hard cap sit
      // under it: the target is 228, and the engine caps its own typing.
      assert.ok(target >= result.profile.average, `${target} under ${result.profile.average}`);
    } else {
      assert.ok(target > result.profile.average, `${target} not above ${result.profile.average}`);
    }
    assert.ok(target <= result.profile.top, `${target} not at or below ${result.profile.top}`);
  });
  test(`${result.profile.name}: the first race reaches its planned pace`, () => {
    const first = result.races[0];
    // The engine cannot type above the hard cap, so the comparison uses the
    // lower of the plan and the cap, not the plan alone.
    const reachable = Math.min(first.planned, result.profile.hardCap);
    assert.ok(
      Math.abs(first.achieved - reachable) <= reachable * 0.03,
      `race 1 planned ${first.planned}, cap ${result.profile.hardCap}, achieved ${first.achieved}`
    );
  });
  test(`${result.profile.name}: the mean accepted WPM is within 3% of the target`, () => {
    assert.ok(
      Math.abs(result.mean - target) <= target * 0.03,
      `mean ${result.mean.toFixed(1)} vs target ${target}`
    );
  });
  test(`${result.profile.name}: every race has a target and a measured WPM`, () => {
    assert.equal(result.races.length, result.profile.races);
    for (const race of result.races) {
      assert.ok(race.planned > 0, `race ${race.race} target ${race.planned}`);
      assert.ok(race.achieved > 0, `race ${race.race} achieved ${race.achieved}`);
    }
  });
}

const fixed216 = results.find((result) => result.profile.name === '135/230');
test('135/230: the fixed clock at 196 lands within 5%', () => {
  assert.equal(fixed216.sessionTarget, 196);
  const first = fixed216.races[0];
  assert.equal(first.planned, 196);
  assert.ok(
    Math.abs(first.achieved - 196) <= 196 * 0.05,
    `achieved ${first.achieved} against 196`
  );
});

const sim145 = results.find((result) => result.profile.name === '145/230');
test('145/230: ten real engine races stay inside -5%/+2% of 196', () => {
  assert.equal(sim145.sessionTarget, 196);
  assert.equal(sim145.races.length, 10);
  for (const race of sim145.races) {
    assert.equal(race.planned, 196);
    assert.ok(race.achieved >= 196 * 0.95, `race ${race.race} realized ${race.achieved}`);
    assert.ok(race.achieved <= 196 * 1.02, `race ${race.race} realized ${race.achieved}`);
  }
});

// Fixed clock, one target, the real nextDelay: the loop reads the realised
// pace from the clock and corrects the remaining keys inside the race.
const loop216 = (() => {
  const CONFIG = loadConfig();
  CONFIG.wpm.hardCap = 223;
  let clock = 0;
  const session = {
    chars: 0, total: 6000, errors: 0, errorBudget: 0, lastErrorAt: 0,
    trim: 1, carefulRaces: 0, raceAccDrift: 0, raceAccPhase: 0,
    typing: true, startedAt: 0, endedAt: 0, nitroChars: 0, nitroSpread: 0,
    siteDelayScale: 1,
  };
  const sandbox = {
    CONFIG,
    session,
    clamp,
    average,
    randInt,
    log: () => {},
    raceWpm: () => 216,
    raceAccuracyGoal: () => 97,
    sessionTargetWpm: () => 216,
    paceCap: () => 223,
    typingMsForAccepted: (accepted, accuracy, correction) => {
      const mistakes = clamp(1 - accuracy / 100, 0, 0.3);
      return (accepted - mistakes * correction) / (1 + mistakes);
    },
    acceptedMsForTyping: (typing, accuracy, correction) => {
      const mistakes = clamp(1 - accuracy / 100, 0, 0.3);
      return typing * (1 + mistakes) + mistakes * correction;
    },
    mistakeRate: (accuracy) => clamp(1 - accuracy / 100, 0, 0.3),
    wpmNow: () => (clock > 0 && session.chars > 0 ? (session.chars / 5) / (clock / 60000) : 0),
    Date: { now: () => clock },
    Math: seededMath(216),
  };
  const engine = loadFragment('60-pacing.js', ['nextDelay'], sandbox);
  const content = 'the quick brown fox jumps over the lazy dog. '.repeat(120);
  const correction = average(CONFIG.humanize.correctionMs);
  let correct = 0;
  let attempts = 0;
  while (clock < 60000) {
    session.chars = attempts;
    clock += engine.nextDelay(content, correct % (content.length - 1), 216);
    // 97% accuracy: one wrong key every 33 attempts pays the correction pause
    // and does not advance the lesson.
    if (attempts > 0 && attempts % 33 === 0) clock += correction;
    else correct += 1;
    attempts += 1;
  }
  return { realised: (correct / 5) / (clock / 60000), clock, correct };
})();
test('the in-race loop holds 216 over a fixed clock', () => {
  assert.ok(
    Math.abs(loop216.realised - 216) <= 216 * 0.05,
    `realised ${loop216.realised.toFixed(1)} over ${Math.round(loop216.clock / 1000)} s`
  );
});

summary('session simulation');
