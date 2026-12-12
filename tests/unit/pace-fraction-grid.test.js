'use strict';

/*
 * A wide grid of fractional account reads through the planner.
 *
 * One read is not proof. This loop covers every average from 20.1 to 219.9 in
 * steps of 0.1 and tops from average + 0.1 to average + 6.0 in steps of 0.2,
 * and runs
 * every pair through the same chain a race runs: accountTarget ->
 * sessionTargetFor -> sessionTargetBounds -> sessionRampTarget -> racePlanFor,
 * plus the manual clamp.
 *
 * The rule for every case: the target is 0 (no whole number fits) or it sits
 * strictly above the average and at or under the top. A steady race (drift 0)
 * types the target, so it also stays under the top. The five percent race band
 * may go over the top with a positive drift; that is the documented band, not a
 * target under the average.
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
  'sessionRampTarget',
  'racePlanFor',
  'ceilingForTarget',
], {
  CONFIG: { wpm: { hardCap: 230 }, calibration: { minWpm: 15, rampRaces: 6 } },
  clamp,
  average,
  wpmInt,
});

const HARD = 228;
const DRIFTS = [-4, 0, 4];

// Tenths as whole numbers, so the grid has no floating-point drift. 20.1 is
// 201 and 219.9 is 2199; a top offset of 0.2 is 2 and 6.0 is 60. The average
// keeps the tenth step; the offset takes every 0.2 to keep the test near three
// seconds, which is enough for a gate that runs on every change.
function cases() {
  const out = [];
  for (let avg = 201; avg <= 2199; avg += 1) {
    for (let offset = 2; offset <= 60; offset += 2) {
      out.push([avg / 10, (avg + offset) / 10]);
    }
  }
  return out;
}

test('every fractional read plans above the average and under the top', () => {
  let checked = 0;
  let planned = 0;
  let refused = 0;
  for (const [avg, top] of cases()) {
    const bounds = pace.sessionTargetBounds(avg, top);
    const target = pace.sessionTargetFor(avg, top);
    const account = pace.accountTarget(avg, top);

    if (target === 0) {
      refused += 1;
      assert.equal(account, 0, `account ${avg}/${top} must refuse with the target`);
      // The fragment lives in its own context, so compare the fields, not the
      // object identity.
      assert.equal(bounds.floor, 0, `floor ${avg}/${top}`);
      assert.equal(bounds.ceiling, 0, `ceiling ${avg}/${top}`);
      assert.equal(
        pace.racePlanFor(0, avg, 0, 15, HARD),
        0,
        `plan from a missing target ${avg}/${top}`
      );
      assert.equal(
        pace.sessionRampTarget(avg, target, 1, 6),
        0,
        `ramp from a missing target ${avg}/${top}`
      );
      assert.equal(pace.clampManualTarget(Math.ceil(avg + 1) + 7, top, avg), 0);
      checked += 1;
      continue;
    }

    planned += 1;
    assert.ok(target >= avg, `target ${target} sits under the average ${avg}`);
    assert.ok(target <= top, `target ${target} sits over the top ${top}`);
    assert.ok(bounds.floor >= avg, `floor ${bounds.floor} under ${avg}`);
    assert.ok(bounds.ceiling <= top, `ceiling ${bounds.ceiling} over ${top}`);
    assert.ok(bounds.floor <= target && target <= bounds.ceiling);

    const ramp = pace.sessionRampTarget(avg, target, 1, 6);
    // Equal to a whole average is fine; under it is not. 20 on a 20.05 read
    // was the old defect.
    assert.ok(ramp >= Math.ceil(avg), `ramp ${ramp} under ${avg}`);
    assert.ok(ramp <= target, `ramp ${ramp} over the target ${target}`);

    for (const drift of DRIFTS) {
      const plan = pace.racePlanFor(ramp, avg, drift, 15, HARD);
      assert.ok(plan >= avg, `plan ${plan} under ${avg} at drift ${drift}`);
      assert.ok(plan <= HARD, `plan ${plan} over the hard cap`);
    }

    // A steady race types the target. It must not leave the top on the way.
    const steady = pace.racePlanFor(ramp, avg, 0, 15, HARD);
    assert.ok(steady >= avg, `steady plan ${steady} under ${avg}`);
    assert.ok(steady <= top, `steady plan ${steady} over the top ${top}`);

    if (Math.ceil(avg + 1) <= Math.floor(top)) {
      const manual = pace.clampManualTarget(Math.ceil(avg + 1) + 7, top, avg);
      assert.ok(manual > avg && manual <= top, `manual ${manual} outside ${avg}..${top}`);
    }
    checked += 1;
  }
  assert.ok(checked >= 50000, `the grid covered only ${checked} cases`);
  assert.ok(planned > 5000 && refused > 1000, `${planned} planned, ${refused} refused`);
  console.log(`pace grid: ${checked} reads, ${planned} with a target, ${refused} refused`);
});

summary();
