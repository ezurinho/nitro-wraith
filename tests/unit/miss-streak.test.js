'use strict';

// Wrong keys in a row: a correct key clears the current run and the worst run
// stays for the race. The panel uses these two values, so the test reads the
// real utility fragment.

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

const { nextMissStreak, nextMissWorst, missRunText } = loadFragment(
  '20-utils.js',
  ['nextMissStreak', 'nextMissWorst', 'missRunText'],
  {
    window: {},
    location: { origin: '' },
    URL: { createObjectURL: () => '', revokeObjectURL: () => {} },
    Blob: class {},
    Worker: class {},
  }
);

test('wrong keys add one and a correct key clears the run', () => {
  assert.equal(nextMissStreak(0, false), 1);
  assert.equal(nextMissStreak(1, false), 2);
  assert.equal(nextMissStreak(4, true), 0);
});

test('the worst run keeps the largest value of the race', () => {
  assert.equal(nextMissWorst(0, 3), 3);
  assert.equal(nextMissWorst(3, 1), 3);
  assert.equal(nextMissWorst(3, 5), 5);
  assert.equal(nextMissWorst(0, 0), 0);
});

test('bad input does not produce a negative or decimal streak', () => {
  assert.equal(nextMissStreak(-4, false), 1);
  assert.equal(nextMissStreak(2.9, false), 3);
  assert.equal(nextMissWorst(-1, 2.9), 2);
});

test('the label uses the singular for one miss', () => {
  assert.equal(missRunText(1), '1 miss in a row');
  assert.equal(missRunText(4), '4 misses in a row');
  assert.equal(missRunText(0), '0 misses in a row');
});

summary('miss-streak');
