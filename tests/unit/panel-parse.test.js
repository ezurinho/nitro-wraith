'use strict';

/*
 * La temporada lee el XP de la foto de `ntUser`, que es un arbol con la cuenta,
 * amigos y equipo dentro. El campo `experience` tiene que ser un numero (o una
 * cadena numerica): un booleano o una lista convierten a 0 con `Number` y
 * paraban la busqueda en el primer nodo que los tuviera, dejando la temporada
 * en 0 XP con el dato real mas abajo.
 *
 *   npm test
 */

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

// El fragmento del panel toca el DOM al cargarse; el banco le pasa los globals
// que necesita y prueba solo la funcion pura.
const sandbox = {
  VERSION: '0.0.0',
  CONFIG: {},
  session: {},
  panel: { refs: null },
  disk: { get: () => null, set: () => {}, remove: () => {} },
  log: () => {},
  wpmInt: (value) => value,
  setText: () => {},
  document: {
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => ({ classList: { add: () => {} }, style: {}, appendChild: () => {} }),
    body: {},
  },
  window: {},
  location: { href: '', origin: '' },
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {}, length: 0, key: () => null },
  setInterval: () => 0,
  setTimeout: () => 0,
  clearTimeout: () => {},
  addEventListener: () => {},
  CSS: { escape: (value) => value },
  CSSStyleSheet: class {},
};

const { parseNtUserXp } = loadFragment('80-panel.js', ['parseNtUserXp'], sandbox);

test('a boolean is not an XP count and does not stop the search', () => {
  const raw = JSON.stringify({ user: { experience: false }, real: { experience: 123456 } });
  assert.equal(parseNtUserXp(raw), 123456);
});

test('an empty list is not an XP count either', () => {
  const raw = JSON.stringify({ user: { experience: [] }, real: { experience: 42 } });
  assert.equal(parseNtUserXp(raw), 42);
});

test('a numeric string still counts', () => {
  assert.equal(parseNtUserXp('{"user":{"experience":"1234"}}'), 1234);
});

test('no experience anywhere is null, not zero', () => {
  assert.equal(parseNtUserXp('{"user":{}}'), null);
  assert.equal(parseNtUserXp('not json'), null);
  assert.equal(parseNtUserXp('null'), null);
});

summary('panel parse');
