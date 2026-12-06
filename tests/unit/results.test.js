'use strict';

/*
 * El premio de una carrera son las lineas que suma el marcador del juego, con
 * el mismo tope que `loadHistory` aplica al leer. Sin el, un paquete roto deja
 * en la fila y en el resumen del dia un numero que la proxima carga borraria
 * de la fila: los dos paneles dejarian de contar la misma carrera.
 *
 *   npm test
 */

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

const sandbox = {
  raceHistory: [],
  session: {},
  todayBump: () => {},
  noteSessionXp: () => {},
  log: () => {},
  KEYS: {},
  disk: { get: () => null, set: () => {} },
  panel: {},
  MAX_RACE_CASH: 1000000,
  MAX_RACE_XP: 100000,
};

const { raceReward } = loadFragment('72-results.js', ['raceReward'], sandbox);

test('a hostile reward line cannot exceed the cap the history accepts', () => {
  const reward = raceReward({ rewards: { cashBonuses: { a: 5e6 }, xpBonuses: { b: 5e5 } } });
  assert.equal(reward.cash, 1000000);
  assert.equal(reward.xp, 100000);
});

test('a normal reward passes through unchanged', () => {
  const reward = raceReward({ rewards: { cashBonuses: { a: 120, b: 30 }, xpBonuses: { c: 90 } } });
  assert.equal(reward.cash, 150);
  assert.equal(reward.xp, 90);
});

test('the old `bonuses` map is read and capped the same way', () => {
  assert.equal(raceReward({ rewards: { bonuses: { a: 2e6 } } }).cash, 1000000);
});

test('no rewards is zero, not a cap', () => {
  const reward = raceReward(null);
  assert.equal(reward.cash, 0);
  assert.equal(reward.xp, 0);
});

summary('results');
