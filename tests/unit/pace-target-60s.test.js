'use strict';

/*
 * A 60 second race typed by the shipped pacer. The test measures the WPM the
 * engine really emits, not the number on the panel, and fails when the result
 * sits more than 5 WPM under the session target.
 *
 * Everything here is the real code: `nextDelay` and `rollError` come from
 * `src/60-pacing.js`, the target from `src/24-pace.js`, and the caps from the
 * same formulas the script uses at run time (paceCap = hardCap - 2).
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
const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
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

const LESSON = (
  'the quick brown fox jumps over the lazy dog, and the race keeps going while the clock runs. '
  + 'a steady pace wins races, but nobody types the same way twice. '
).repeat(16);

// One race of `seconds` simulated seconds against the real delay function.
function typeForSeconds(profile) {
  const CONFIG = loadFragment('10-config.js', ['CONFIG'], { window: {}, localStorage: STORE }).CONFIG;
  // The shipped default. A saved cap may be lower (a read from an older top),
  // so the test starts where the page starts, not where the answer ends.
  CONFIG.wpm.hardCap = Number(profile.savedCap) || 120;
  CONFIG.guard.maxWpmLegit = CONFIG.wpm.hardCap;

  const pace = loadFragment('24-pace.js', [
    'sessionTargetFor',
    'ceilingForTarget',
    'ceilingForSession',
    'racePlanFor',
    'typingMsForAccepted',
    'acceptedMsForTyping',
    'mistakeRate',
    'accuracyGoalAt',
  ], { CONFIG, clamp, average, wpmInt });

  const target = pace.sessionTargetFor(profile.average, profile.top);
  // The shipped ceiling rule, applied to the cap the page already has. The
  // rule cannot know every caller, so the same function serves the boot cap,
  // the saved cap and an account read with no top in memory.
  CONFIG.wpm.hardCap = pace.ceilingForSession(
    CONFIG.wpm.hardCap,
    profile.ruleTop === undefined ? profile.top : profile.ruleTop,
    target,
    CONFIG.calibration.ceilingMin,
    CONFIG.calibration.ceilingMax,
  );
  CONFIG.guard.maxWpmLegit = CONFIG.wpm.hardCap;
  // The plan cap and the trim cap are the shipped ones: hardCap - 2.
  const cap = CONFIG.wpm.hardCap;
  const ceilingRose = cap > Math.max(Number(profile.ceilingTop || 0), 0);
  const paceCap = () => (Number.isFinite(cap) && cap > 2 ? cap - 2 : Infinity);
  const racePlan = pace.racePlanFor(target, profile.average, 0, CONFIG.calibration.minWpm, cap - 2);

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
    typing: true,
    startedAt: 1000,
    endedAt: 0,
  };

  const deltas = [];
  // One seeded stream for the whole run: the pause rolls and the error rolls
  // must not drift between runs, or the measurement is noise.
  const math = seededMath(profile.seed);
  const seededRandInt = (min, max) => Math.floor(math.random() * (max - min + 1)) + min;
  // The game counts accepted characters, not attempts. The live correction
  // reads that number, so the test feeds it here too.
  const accepted = { value: 0 };
  const sandbox = {
    CONFIG,
    session,
    clamp,
    average,
    randInt: seededRandInt,
    log: () => {},
    raceWpm: () => racePlan,
    // The real script fixes the accuracy goal for the race, so the delay model
    // and the error rolls use one number. Re-rolling the wave here made the
    // error budget move every key and the measurement noise, not the pace.
    raceAccuracyGoal: () => 97,
    sessionTargetWpm: () => target,
    paceCap,
    typingMsForAccepted: pace.typingMsForAccepted,
    acceptedMsForTyping: pace.acceptedMsForTyping,
    mistakeRate: pace.mistakeRate,
    // The live loop reads the clock. Report the simulated time so it measures
    // the pace of this race, exactly as it does in the browser.
    wpmNow: () => (session.endedAt > session.startedAt
      ? (accepted.value * 12000) / (session.endedAt - session.startedAt)
      : 0),
    Math: math,
  };
  const engine = loadFragment('60-pacing.js', ['nextDelay', 'rollError'], sandbox);

  const correction = average(CONFIG.humanize.correctionMs);
  session.total = LESSON.length;
  let correct = 0;
  let attempts = 0;
  let time = 0;
  const limit = profile.seconds * 1000;

  while (time < limit && correct < LESSON.length && attempts < LESSON.length * 2) {
    session.chars = attempts;
    session.endedAt = 1000 + time;
    const fail = engine.rollError(LESSON);
    const delay = engine.nextDelay(LESSON, correct % (LESSON.length - 1), racePlan);
    deltas.push(delay);
    time += delay;
    attempts += 1;
    if (fail) time += correction;
    else {
      correct += 1;
      accepted.value = correct;
    }
  }

  const meanDelay = deltas.reduce((sum, value) => sum + value, 0) / deltas.length;
  const wpm = (correct * 12000) / time;
  return {
    target, racePlan, cap, ceilingRose, meanDelay, wpm,
    accuracy: Math.round(100 * correct / attempts),
    seconds: time / 1000,
  };
}

const PROFILES = [
  // savedCap 145 is the stale saved cap that held this account on its own
  // average while the panel asked for 217.
  { name: '145/230 stale cap 145', average: 145, top: 230, savedCap: 145, seconds: 60, seed: 145230 },
  { name: '145/230 no top in memory', average: 145, top: 230, savedCap: 145, ruleTop: 0, seconds: 60, seed: 145230 },
  { name: '135/230', average: 135, top: 230, seconds: 60, seed: 135230 },
  { name: '45/62', average: 45, top: 62, seconds: 60, seed: 4562 },
];

for (const profile of PROFILES) {
  const run = typeForSeconds(profile);
  console.log(
    `${profile.name}: target ${run.target}, plan ${run.racePlan}, cap ${run.cap}, `
    + `delay ${run.meanDelay.toFixed(2)} ms/key, emitted ${run.wpm.toFixed(1)} WPM `
    + `over ${run.seconds.toFixed(1)} s, accuracy ${run.accuracy}%`
  );
  test(`${profile.name}: the ceiling rises above the target`, () => {
    assert.ok(
      run.cap >= run.target + 2,
      `cap ${run.cap} under target ${run.target}`
    );
    if (profile.ceilingTop) assert.ok(run.ceilingRose, `ceiling stayed on ${profile.ceilingTop}`);
  });
  test(`${profile.name}: the typer emits within 5 WPM of the target in 60 s`, () => {
    assert.ok(run.target > 0, `no target for ${profile.name}`);
    const gap = Math.abs(run.target - run.wpm);
    assert.ok(
      gap <= 5,
      `target ${run.target}, emitted ${run.wpm.toFixed(1)} (gap ${gap.toFixed(1)}), `
      + `delay ${run.meanDelay.toFixed(2)} ms, cap ${run.cap}`
    );
  });
}

// The ceiling is one pure rule now. It must never sit under the target it was
// asked to reach, for any account pair, including the one where target equals
// top (228/230). This is the assertion the old `cap > 120` early exit broke.
const ceiling = loadFragment('24-pace.js', ['sessionTargetFor', 'ceilingForTarget', 'ceilingForSession'], {
  CONFIG: { wpm: { hardCap: 120 }, calibration: { minWpm: 15, halfWidth: 6, rampRaces: 5, maxStepRatio: 1.25, recoveryTopMin: 80, recoveryTopRatio: 0.48, recoveryTopCap: 110, recoveryTopJumpRatio: 1.25, ceilingMin: 120, ceilingMax: 300 } },
  clamp,
  wpmInt,
  average,
});

for (const [averageWpm, topWpm] of [[145, 230], [135, 230], [228, 230], [45, 62], [250, 300]]) {
  const target = ceiling.sessionTargetFor(averageWpm, topWpm);
  const cap = ceiling.ceilingForTarget(topWpm, target, 120, 300, 0.97);
  test(`ceiling ${averageWpm}/${topWpm}: room for target ${target}`, () => {
    assert.ok(cap >= target + 2, `cap ${cap} under target ${target}`);
  });
}

// The target wins over a stale saved max. A ceiling under the target types below
// the number the panel shows, so the target keeps a 2 WPM margin. The
// configured maximum is still a hard bound.
test('a saved max under the target cannot lower the ceiling', () => {
  assert.ok(ceiling.ceilingForTarget(150, 217, 120, 300) >= 219);
  assert.equal(ceiling.ceilingForTarget(150, 217, 120, 200), 200);
});

// The reference account: a 196 target on a 230 top has a 199.92 ceiling, so
// the race can never plan near the top.
test('a 196 target on a 230 top keeps the 199.92 ceiling', () => {
  assert.equal(ceiling.ceilingForTarget(230, 196), 199.92);
  assert.ok(ceiling.ceilingForTarget(230, 196) < 200);
});

// The save record keeps the account top, not the window object. The first fix
// removed the local `top` and the record then held `window.top` as null.
const record = loadFragment('24-pace.js', ['ceilingRecord', 'sessionTargetForLock'], { clamp, wpmInt });
test('the saved ceiling carries the account top that set it', () => {
  const saved = record.ceilingRecord(230.4, 223, 7);
  assert.equal(saved.top, 230);
  assert.equal(saved.cap, 223);
  assert.equal(saved.at, 7);
  assert.equal(record.ceilingRecord(0, 220).top, 0);
  assert.equal(record.ceilingRecord(0, 220).cap, 220);
  assert.equal(record.ceilingRecord(145, 220, 123).at, 123);
});

test('a saved target above the account top is repaired', () => {
  assert.equal(record.sessionTargetForLock(217, 145, 230), 196);
  assert.equal(record.sessionTargetForLock(217, 145, 150), 146);
  assert.equal(record.sessionTargetForLock(217, 145, 0), 217);
  assert.equal(record.sessionTargetForLock(0, 145, 230), 196);
});

test('the profile saves the record from the account top', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'src', '30-profile.js'), 'utf8');
  const start = src.indexOf('function ensureCeilingForTarget');
  const end = src.indexOf('function sessionTargetWpm');
  assert.ok(start > 0 && end > start, 'ensureCeilingForTarget not found');
  const body = src.slice(start, end);
  assert.ok(body.includes('ceilingRecord(accountPaceTop'), 'the saved ceiling does not use the account top');
  assert.ok(!/Math\.round\(top\)/.test(body), 'a bare top is the window, not the account top');
});

// Every way the cap can start a session: the shipped 120, a saved cap from an
// older read, a cap on the target, and no top in memory. None may leave a cap
// under the target. This is the sweep the old guard failed: with no top it
// returned before it looked at the target.
const CAP_STARTS = [0, 120, 145, 217, 223, 230, 300];
const TOPS = [0, 120, 145, 217, 230, 300];
for (const [averageWpm, topWpm] of [[45, 62], [135, 230], [145, 230], [228, 230], [250, 300]]) {
  const target = ceiling.sessionTargetFor(averageWpm, topWpm);
  for (const start of CAP_STARTS) {
    for (const top of TOPS) {
      test(`cap ${start} · top ${top} · ${averageWpm}/${topWpm}: covers target ${target}`, () => {
        const cap = ceiling.ceilingForSession(start, top, target, 120, 300, 0.97);
        if (!(target > 0)) return;
        assert.ok(cap >= target + 2, `cap ${cap} under target ${target}`);
        assert.ok(cap >= start, `cap ${cap} lowered the old cap ${start}`);
      });
    }
  }
}

// The real loop pays about 28 ms for the press and 2 ms for the two DOM
// reads. A relative sleep added those 30 ms on top of the plan: a 217 target
// typed at about 143 WPM. The virtual clock below runs the same planner as the
// loop and keeps the key cost inside the interval.
const keyClock = loadFragment('24-pace.js', ['nextKeyPlan', 'raceCeilingFor', 'racePlanFor'], { clamp, wpmInt });
test('the absolute key clock reaches 217 with 30 ms of key cost', () => {
  const delay = 60000 / (217 * 5);
  let due = 0;
  let now = 1000;
  let keys = 0;
  while (now - 1000 < 60000) {
    const plan = keyClock.nextKeyPlan(due, delay, now);
    now += plan.wait + 28 + 2;
    due = plan.due;
    keys += 1;
  }
  const wpm = (keys / 5) / ((now - 1000) / 60000);
  assert.ok(Math.abs(wpm - 217) <= 5, `target 217, emitted ${wpm.toFixed(1)}`);
});

test('the race plan stays inside the target band', () => {
  for (const drift of [-20, -10, 0, 10, 20]) {
    const plan = keyClock.racePlanFor(196, 145, drift, 15, 220);
    assert.ok(plan >= 187 && plan <= 199, `drift ${drift} planned ${plan}`);
  }
});

test('a stale saved cap cannot hold the race under its target', () => {
  assert.equal(keyClock.raceCeilingFor(145, 217), 220);
  assert.equal(keyClock.raceCeilingFor(230, 217), 230);
  assert.equal(keyClock.raceCeilingFor(0, 59), 62);
});

test('the key clock schedules a future key and names the wait', () => {
  const plan = keyClock.nextKeyPlan(1000, 55, 1000);
  assert.equal(plan.due, 1055);
  assert.equal(plan.wait, 55);
  assert.equal(plan.late, false);
  assert.equal(plan.reason, 'scheduled');
});

test('a key that is due now waits zero and says why', () => {
  const plan = keyClock.nextKeyPlan(1000, 55, 1055);
  assert.equal(plan.due, 1055);
  assert.equal(plan.wait, 0);
  assert.equal(plan.late, false);
  assert.equal(plan.reason, 'due');
});

test('a stall over two keys drops the debt instead of repaying it', () => {
  const plan = keyClock.nextKeyPlan(1000, 55, 1500);
  assert.equal(plan.wait, 0);
  assert.equal(plan.due, 1500);
  assert.equal(plan.late, true);
  assert.equal(plan.reason, 'late');
});

summary('pace target 60s');

