'use strict';

// The live card warns when the last seconds are well under the race target.
// The panel uses this helper; a value under the threshold is not a warning.

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

const { paceDropPct } = loadFragment(
  '20-utils.js',
  ['paceDropPct'],
  {
    window: {},
    location: { origin: '' },
    URL: { createObjectURL: () => '', revokeObjectURL: () => {} },
    Blob: class {},
    Worker: class {},
  }
);

test('a recent pace 8% or more under target reports the drop', () => {
  assert.equal(paceDropPct(92, 100), 8);
  assert.equal(paceDropPct(180, 220), 18);
  assert.equal(paceDropPct(40, 80), 50);
});

test('a pace close to target does not warn', () => {
  assert.equal(paceDropPct(100, 100), null);
  assert.equal(paceDropPct(95, 100), null);
  assert.equal(paceDropPct(120, 100), null);
});

test('missing or invalid numbers do not warn', () => {
  assert.equal(paceDropPct(0, 100), null);
  assert.equal(paceDropPct(100, 0), null);
  assert.equal(paceDropPct(null, 100), null);
  assert.equal(paceDropPct(100, null), null);
  assert.equal(paceDropPct('abc', 100), null);
});

summary('pace-drop');
