'use strict';

/*
 * The flight recorder is shared by the garage, the race frame and another tab
 * with the same profile. Each window used to write its own ring to
 * `nta:flight` and erase the other one, so a report held a random half of the
 * story. These checks run the real fragment over two windows that share one
 * storage and prove the rings are merged, not overwritten.
 *
 *   npm test
 */

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

function fakeStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)); },
    removeItem: (key) => { store.delete(key); },
    raw: () => store.get('nta:flight'),
  };
}

function fakeDate(clock) {
  return class FakeDate extends Date {
    constructor(...args) {
      super(...(args.length ? args : [clock.now]));
    }

    static now() {
      return clock.now;
    }
  };
}

function loadWindow(storage, clock) {
  return loadFragment('20-utils.js', ['noteFlight', 'flightEvents', 'dailyRaceCounts'], {
    localStorage: storage,
    Date: fakeDate(clock),
    setTimeout: () => 1,
    clearTimeout: () => {},
  });
}

test('two windows merge their flight rings instead of erasing each other', () => {
  const storage = fakeStorage();
  const clock = { now: Date.UTC(2026, 11, 13, 5, 0, 0) };
  const garage = loadWindow(storage, clock);
  const race = loadWindow(storage, clock);

  garage.noteFlight('queue', 'opened a race');
  clock.now += 500;
  race.noteFlight('race', 'race started');

  const saved = JSON.parse(storage.raw());
  assert.equal(saved.length, 2);
  assert.deepEqual(saved.map((row) => row.text), ['opened a race', 'race started']);
  assert.deepEqual(Array.from(race.flightEvents(), (row) => row.text), ['opened a race', 'race started']);
});

test('a later save does not repeat the events already on disk', () => {
  const storage = fakeStorage();
  const clock = { now: Date.UTC(2026, 11, 13, 5, 0, 0) };
  const garage = loadWindow(storage, clock);
  const race = loadWindow(storage, clock);

  garage.noteFlight('queue', 'opened a race');
  clock.now += 500;
  race.noteFlight('race', 'race started');
  // Past the 1.5 s save gap, the race window saves again.
  clock.now += 2000;
  race.noteFlight('race', 'first key');
  race.noteFlight('race', 'second key');

  const saved = JSON.parse(storage.raw());
  assert.equal(saved.length, 3);
  assert.equal(new Set(saved.map((row) => row.text)).size, 3);
});

test('the busiest day comes with its date and junk keys do not win', () => {
  const { dailyRaceCounts } = loadFragment('20-utils.js', ['dailyRaceCounts']);
  const at = new Date(2026, 11, 13, 12, 0);

  const counts = dailyRaceCounts({
    '2026-12-01': 4,
    '2026-12-02': 9,
    '2026-12-03': 9,
    broken: 500,
  }, at);

  assert.equal(counts.best, 9);
  assert.equal(counts.bestDay, '2026-12-03');
});

test('no races leaves the best day empty', () => {
  const { dailyRaceCounts } = loadFragment('20-utils.js', ['dailyRaceCounts']);
  const counts = dailyRaceCounts({}, new Date(2026, 11, 13, 12, 0));
  assert.equal(counts.best, 0);
  assert.equal(counts.bestDay, '');
});

summary('flight ring');
