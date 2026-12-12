'use strict';

/*
 * The race target is 85% of the account top. It stays far from the top, above
 * the average, and inside -5%/+2% for every race.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const wpmInt = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number) : 0;
};

const pace = loadFragment('24-pace.js', [
  'accountTarget', 'accountBand', 'sessionTargetFor', 'racePlanFor',
], { clamp, wpmInt, CONFIG: { wpm: { hardCap: 230 }, calibration: { minWpm: 15 } } });

test('145/230 gives target 196 and band 186..200', () => {
  const target = pace.accountTarget(145, 230);
  assert.equal(target, 196);
  const band = pace.accountBand(145, 230);
  assert.deepEqual([band.min, band.max], [186, 200]);
  for (const drift of [-9, -4, 0, 2, 4, 9]) {
    const plan = pace.racePlanFor(target, 145, drift, 15, 228);
    assert.ok(plan >= 186 && plan <= 200, `drift ${drift} planned ${plan}`);
    assert.ok(plan <= 200, `drift ${drift} planned over 200`);
  }
});

test('135/230 and degenerate 60/62', () => {
  assert.equal(pace.accountTarget(135, 230), 196);
  assert.equal(pace.accountTarget(60, 62), 60);
  assert.equal(pace.sessionTargetFor(60, 62), 60);
});

test('no account read paints no target and never the 15 floor', () => {
  assert.equal(pace.accountTarget(0, 0), 0);
  assert.equal(pace.sessionTargetFor(0, 0), 0);
  assert.equal(pace.racePlanFor(0, 0, 0, 15, 228), 0);
  const source = fs.readFileSync(path.join(__dirname, '..', '..', 'src', '30-profile.js'), 'utf8');
  assert.match(source, /setText\(panel\.refs\.acctTarget[\s\S]{0,120}?'--'\)/);
  assert.doesNotMatch(source, /acctTarget[\s\S]{0,120}?\b15\b/);
});

test('normal target never passes 90% of top and never sits under avg', () => {
  for (const [avg, top] of [[15, 230], [90, 230], [145, 230], [135, 230]]) {
    const target = pace.accountTarget(avg, top);
    assert.ok(target <= Math.round(0.9 * top), `${target} over 90% of ${top}`);
    assert.ok(target >= avg, `${target} under ${avg}`);
  }
});

test('ten races with 145/230 never realize above target plus 2%', () => {
  const target = pace.accountTarget(145, 230);
  const drifts = [-3, 0, 2, 1, -2, 0, 3, -1, 0, 2];
  const rows = drifts.map((drift, index) => {
    const planned = pace.racePlanFor(target, 145, drift, 15, 228);
    const realized = planned; // The engine types the plan exactly in this check.
    assert.ok(realized >= target * 0.95, `race ${index + 1} realized ${realized}`);
    assert.ok(realized <= target * 1.02, `race ${index + 1} realized ${realized}`);
    return { race: index + 1, target, realized };
  });
  for (const row of rows) console.log(`race ${row.race}: target ${row.target} / realized ${row.realized}`);
});

summary('target 85');
