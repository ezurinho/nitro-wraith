'use strict';

/*
 * A fractional account read through the planner the panel uses.
 *
 * The unit test in pace-fraction.test.js calls the helpers one by one. This test
 * runs the same chain a race runs: the read goes through accountTarget, then
 * sessionTargetFor, then sessionRampTarget, then racePlanFor (the function
 * `raceWpmAt` in 30-profile.js calls). A target under the average cannot pass
 * here, because every number the panel and the engine would use is checked.
 *
 * Case A: average 45.2, top 45.9. No whole number sits above the average and
 * under the top, so the plan must be 0. Case B: average 45.6, top 47.9. One
 * whole number fits, and the plan must sit above the average and under the top.
 */

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const average = ([min, max]) => (min + max) / 2;
const wpmInt = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number) : 0;
};

const pace = loadFragment('24-pace.js', [
  'accountTarget',
  'sessionTargetBounds',
  'sessionTargetFor',
  'clampManualTarget',
  'ceilingForTarget',
  'sessionRampTarget',
  'racePlanFor',
], {
  CONFIG: { wpm: { hardCap: 230 }, calibration: { minWpm: 15, rampRaces: 6 } },
  clamp,
  average,
  wpmInt,
});

// What the panel does with one account read: pick the target, open the ramp,
// then turn the ramp point into the WPM of one race. `start` is the average the
// session starts from and `hard` is the ceiling the engine uses
// (CONFIG.wpm.hardCap - 2), exactly as raceWpmAt does.
function planFromRead(read, drift, races = 1) {
  const avg = Number(read.average);
  const top = Number(read.top);
  const target = pace.sessionTargetFor(avg, top);
  const ramp = pace.sessionRampTarget(avg, target, races, 6);
  const hard = Math.max(16, wpmInt(230) - 2);
  const plan = pace.racePlanFor(ramp, avg, drift, 15, hard);
  return { target, ramp, plan, bounds: pace.sessionTargetBounds(avg, top) };
}

const DRIFTS = [-4, -3, -2, -1, 0, 1, 2, 3, 4];

test('a fractional read with no whole target plans nothing at all', () => {
  const read = { average: 45.2, top: 45.9 };
  // The first whole number above the average is 47; the last under the top is 45.
  assert.ok(Math.ceil(read.average + 1) > Math.floor(read.top));
  for (const drift of DRIFTS) {
    const out = planFromRead(read, drift);
    assert.equal(out.target, 0, `target for drift ${drift}`);
    assert.equal(out.ramp, 0, `ramp for drift ${drift}`);
    assert.equal(out.plan, 0, `plan for drift ${drift}`);
    assert.equal(out.bounds.floor, 0);
    assert.equal(out.bounds.ceiling, 0);
  }
  // No path can produce a small number instead of zero: a manual override and
  // a stray base both refuse, because no plan exists for this account.
  assert.equal(pace.clampManualTarget(46, read.top, read.average), 0);
});

test('every number the panel would show stays at or above the average', () => {
  const read = { average: 45.2, top: 45.9 };
  const floor = Math.ceil(read.average + 1);
  for (const drift of DRIFTS) {
    const out = planFromRead(read, drift);
    for (const value of [out.target, out.ramp, out.plan]) {
      assert.ok(value === 0 || value >= floor,
        `value ${value} sits under the average for drift ${drift}`);
    }
  }
});

test('a whole target that fits plans above the average and under the top', () => {
  const read = { average: 45.6, top: 47.9 };
  const floor = Math.ceil(read.average);
  assert.equal(floor, 46);
  assert.equal(Math.floor(read.top), 47);
  for (const drift of DRIFTS) {
    const out = planFromRead(read, drift);
    assert.equal(out.target, 46, `target for drift ${drift}`);
    // The ramp starts at the average and climbs: it may sit between the
    // average and the first whole step, but never under the average.
    assert.ok(out.ramp > read.average, `ramp ${out.ramp} under the average`);
    assert.ok(out.plan >= floor, `plan ${out.plan} under the average`);
  }
  // The race holds within 5% of the target, so a positive drift may type two
  // WPM over the plan. With no drift the plan is the target, and it sits at or
  // under the top: 47 on a 47.9 best.
  const steady = planFromRead(read, 0);
  assert.equal(steady.plan, 46);
  assert.ok(steady.plan >= read.average && steady.plan <= read.top,
    `plan ${steady.plan} outside ${read.average}..${read.top}`);
  const half = Math.ceil(47 * 0.05);
  for (const drift of DRIFTS) {
    assert.ok(planFromRead(read, drift).plan <= 47 + half,
      `plan with drift ${drift} leaves the 5% band`);
  }
});

test('the account target is unchanged for the reference readings', () => {
  assert.equal(pace.accountTarget(135, 230), 196);
  assert.equal(pace.sessionTargetFor(45, 62), 53);
  // The cap is 2% over the target, with the account top as the hard bound:
  // 196 on a 230 top gives 199.92. The target stays away from the top.
  assert.equal(pace.ceilingForTarget(230, 196), 199.92);
  assert.equal(pace.ceilingForTarget(230, 228), 230);
});

summary('pace fraction end to end');
