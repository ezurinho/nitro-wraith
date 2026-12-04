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

const { racePaceFor } = loadFragment('36-queue-policy.js', ['racePaceFor']);

const AT = 1800000000000;
const MIN = 60000;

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

summary('queue pace');
