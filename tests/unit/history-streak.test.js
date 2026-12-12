'use strict';

/*
 * The streak reads the saved place of each race. A missing place must not count
 * as a win or as a loss: it breaks the current run and stays out of the count.
 *
 *   npm test
 */

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

const sandbox = { CONFIG: { historySize: 50 } };
const { historyWinStreak } = loadFragment('34-history-chart.js', ['historyWinStreak'], sandbox);
const plain = (rows) => JSON.parse(JSON.stringify(historyWinStreak(rows)));

test('three wins at the end are the current streak', () => {
  assert.deepEqual(plain([{ place: 2 }, { place: 1 }, { place: 1 }, { place: 1 }]), {
    races: 4, current: 3, best: 3, text: 'win streak 3 · best 3',
  });
});

test('a loss ends the current streak but keeps the best one', () => {
  assert.deepEqual(plain([{ place: 1 }, { place: 1 }, { place: 2 }, { place: 1 }]), {
    races: 4, current: 1, best: 2, text: 'win streak 1 · best 2',
  });
});

test('a missing place breaks the run instead of counting as a win', () => {
  assert.deepEqual(plain([{ place: 1 }, {}, { place: 1 }, { place: 1 }]), {
    races: 3, current: 2, best: 2, text: 'win streak 2 · best 2',
  });
});

test('no first place says so and still reports the saved races', () => {
  assert.deepEqual(plain([{ place: 3 }, { place: 2 }]), {
    races: 2, current: 0, best: 0, text: 'no win streak · best 0',
  });
});

test('empty history has no line', () => {
  assert.deepEqual(plain([]), { races: 0, current: 0, best: 0, text: '' });
});

summary('history streak');
