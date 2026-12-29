'use strict';

/*
 * The season reads XP from the `ntUser` snapshot, which is a tree with the account,
 * friends and team inside. The `experience` field has to be a number (or a
 * numeric string): a boolean or a list converts to 0 with `Number` and
 * stopped the search at the first node that had one, leaving the season
 * at 0 XP with the real data further down.
 *
 *   npm test
 */

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

// The panel fragment touches the DOM when loaded; the bench passes the globals
// it needs and tests only the pure function.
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
