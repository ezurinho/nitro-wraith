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
const { historyWinStreak, historyHitRate } = loadFragment('34-history-chart.js', ['historyWinStreak', 'historyHitRate'], sandbox);
const plain = (rows) => JSON.parse(JSON.stringify(historyWinStreak(rows)));
const plainHit = (rows) => JSON.parse(JSON.stringify(historyHitRate(rows)));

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

test('the target hit rate uses -5%/+2% and whole percent', () => {
  assert.deepEqual(plainHit([
    { wpm: 95, target: 100 },
    { wpm: 102, target: 100 },
    { wpm: 103, target: 100 },
  ]), { races: 3, hits: 2, rate: 67, text: 'target hit rate 67% · 2/3' });
});

test('an empty history has no target hit rate', () => {
  assert.deepEqual(plainHit([]), { races: 0, hits: 0, rate: null, text: '' });
});

test('rows without a target stay out and only the last ten count', () => {
  const rows = [
    { wpm: 100, target: 0 }, { wpm: 100, target: null },
    { wpm: 120, target: 100 }, { wpm: 70, target: 100 },
  ];
  for (let i = 0; i < 10; i += 1) rows.push({ wpm: 96, target: 100 });
  assert.deepEqual(plainHit(rows), { races: 10, hits: 10, rate: 100, text: 'target hit rate 100% · 10/10' });
});

summary('history streak');
