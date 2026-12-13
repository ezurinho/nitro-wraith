'use strict';

/*
 * Ritmo local del garaje: carreras por hora y minutos quietos en la ultima
 * hora, medidos con el arranque armado y el final de cada carrera medida.
 * La cuenta es pura (36-queue-policy.js) y esto prueba sus bordes.
 *
 *   npm run test:unit
 */

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

const { racePaceFor, resumableBreak } = loadFragment(
  '36-queue-policy.js', ['racePaceFor', 'resumableBreak']
);

const AT = 1800000000000;
const MIN = 60000;

function pacePage(initial) {
  let who = initial;
  const store = new Map();
  const page = loadFragment('32-history.js', ['racePaceLog', 'noteRacePace'], {
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    },
    readAccountIdentity: () => who,
  });
  return { page, store, setWho: (id) => { who = id; } };
}

test('an empty log over a measured hour has no races and no idle', () => {
  const pace = racePaceFor([], { armedAt: AT - 60 * MIN, at: AT });
  assert.equal(pace.races, 0);
  assert.equal(pace.ready, true);
  assert.equal(pace.racesPerHour, 0);
  assert.equal(pace.idleMinutes, 60);
});

test('three one-minute races in half an hour read six per hour', () => {
  const pace = racePaceFor([
    { at: AT - 10 * MIN, ms: MIN },
    { at: AT - 20 * MIN, ms: MIN },
    { at: AT - 30 * MIN, ms: MIN },
  ], { armedAt: AT - 30 * MIN, at: AT });
  assert.equal(pace.races, 3);
  assert.equal(pace.racesPerHour, 6);
  assert.equal(pace.idleMinutes, 27);
});

test('entries outside the window and after now do not count', () => {
  const pace = racePaceFor([
    { at: AT - 90 * MIN, ms: MIN },
    { at: AT + MIN, ms: MIN },
    { at: AT - 5 * MIN, ms: MIN },
  ], { armedAt: AT - 60 * MIN, at: AT });
  assert.equal(pace.races, 1);
  assert.equal(pace.idleMinutes, 59);
});

test('a duration longer than the window is clamped, not trusted', () => {
  const pace = racePaceFor([{ at: AT - MIN, ms: 4 * 60 * MIN }], {
    armedAt: AT - 60 * MIN,
    at: AT,
  });
  assert.equal(pace.races, 1);
  assert.equal(pace.idleMinutes, 0);
});

test('less than five minutes armed is not a rate yet', () => {
  const pace = racePaceFor([{ at: AT - MIN, ms: MIN }], {
    armedAt: AT - 2 * MIN,
    at: AT,
  });
  assert.equal(pace.ready, false);
  assert.equal(pace.racesPerHour, null);
  assert.equal(pace.idleMinutes, 1);
});

test('a race logged for one account is never shown to another', () => {
  const now = Date.now();
  const owner = pacePage('alpha');
  owner.page.noteRacePace(now - 5 * MIN, now - 4 * MIN);
  assert.equal(owner.page.racePaceLog().length, 1, 'alpha sees her own race');

  owner.setWho('bravo');
  assert.equal(owner.page.racePaceLog().length, 0, 'bravo does not inherit alpha');
  assert.equal(owner.store.has('ntQueue:raceLog'), false, 'the old log is cleared');
  assert.equal(owner.store.has('ntQueue:raceLogAccount'), false, 'with its account mark');

  owner.page.noteRacePace(now - 3 * MIN, now - 2 * MIN);
  assert.equal(owner.page.racePaceLog().length, 1, 'bravo logs her own');
  owner.setWho('alpha');
  assert.equal(owner.page.racePaceLog().length, 0, 'alpha does not inherit bravo');

  owner.setWho('');
  owner.page.noteRacePace(now - MIN, now - 30 * 1000);
  assert.equal(owner.page.racePaceLog().length, 1, 'a signed-out guest keeps a guest pace');
  owner.setWho('alpha');
  assert.equal(owner.page.racePaceLog().length, 0, 'the account does not inherit the guest');
});

test('a saved break days ahead is not resumed', () => {
  // A session snapshot with a break in 2030 used to freeze the queue after a
  // reload: the panel called it a human break and no race ever started.
  const now = Date.parse('2026-12-13T10:00:00Z');
  const siteMax = 91 * MIN;
  assert.equal(resumableBreak(now + 5 * MIN, now - MIN, now, siteMax), now + 5 * MIN);
  assert.equal(resumableBreak(now + 5 * 24 * 60 * MIN, now - MIN, now, siteMax), 0);
});

test('a break saved by a clock that was ahead is not resumed', () => {
  const now = Date.parse('2026-12-13T10:00:00Z');
  const siteMax = 91 * MIN;
  assert.equal(resumableBreak(now + 5 * MIN, now + 10 * MIN, now, siteMax), 0);
  assert.equal(resumableBreak(now + 5 * MIN, now - 2 * MIN, now, siteMax), now + 5 * MIN);
});

test('an expired or unreadable break is no break', () => {
  const now = Date.parse('2026-12-13T10:00:00Z');
  assert.equal(resumableBreak(now - MIN, now - 2 * MIN, now), 0);
  assert.equal(resumableBreak('soon', now - MIN, now), 0);
});

summary('queue pace');
