'use strict';

/*
 * A fractional account read. The site prints whole WPM, but a read can carry a
 * decimal from a computed average. When the top is barely above the average, no
 * whole number sits above the average and under the top. The old clamp returned
 * the top's floor, which was under the average: a plan under the account.
 */

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const wpmInt = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number) : 0;
};

const pace = loadFragment('24-pace.js', [
  'accountTarget',
  'accountBand',
  'clampManualTarget',
  'sessionTargetBounds',
  'sessionTargetFor',
], { clamp, wpmInt, CONFIG: { wpm: { hardCap: 230 }, calibration: { minWpm: 15 } } });

test('no whole target exists between 45.2 and 45.9', () => {
  assert.equal(pace.accountTarget(45.2, 45.9), 0);
  assert.equal(pace.sessionTargetFor(45.2, 45.9), 0);
  const bounds = pace.sessionTargetBounds(45.2, 45.9);
  assert.equal(bounds.floor, 0);
  assert.equal(bounds.ceiling, 0);
  assert.equal(pace.accountBand(45.2, 45.9), null);
});

test('a manual target cannot land under the average either', () => {
  assert.equal(pace.clampManualTarget(46, 45.9, 45.2), 0);
});

test('the target still sits above the average and under the top', () => {
  const target = pace.accountTarget(135, 230);
  assert.equal(target, 196);
  const live = pace.sessionTargetBounds(45, 62);
  assert.equal(live.floor, 45);
  assert.equal(live.ceiling, 62);
  assert.equal(pace.sessionTargetFor(45, 62), 53);
  assert.equal(pace.clampManualTarget(60, 62, 45), 60);
});

test('every whole pair keeps the target above the average', () => {
  for (let average = 20; average <= 220; average += 7) {
    for (let top = average + 1; top <= average + 40; top += 3) {
      const target = pace.accountTarget(average, top);
      assert.ok(target === 0 || (target >= average && target <= top),
        `target ${target} for ${average}/${top}`);
    }
  }
});

summary('pace fraction');
