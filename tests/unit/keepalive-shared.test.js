'use strict';

/*
 * Latido compartido del keep-alive entre ventanas. Una marca escrita con el
 * reloj adelantado se queda en el futuro y `now - at` es negativo, asi que
 * nunca caducaba: el garaje decia "on in another window" para siempre aunque
 * no hubiera ninguna ventana viva. La edad maxima y el margen de futuro ya
 * existian para el estado viejo; aqui se prueban los dos bordes.
 *
 *   npm test
 */

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

const NOW = 1800000000000;
const store = new Map();
const HOUR = 3600000;
const MIN = 60000;

const api = loadFragment(
  '78-panel-afk.js',
  ['keepAliveShared', 'sharedKeepAliveAge', 'keepAliveInfo'],
  {
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    },
    window: { AudioContext: function AudioContext() {} },
    CONFIG: { queue: { keepAlive: true } },
    backgroundFarm: () => true,
    keepAliveSupported: () => true,
    INSTANCE_ID: 'this-window',
    clockSpan: (ms) => `${Math.round(ms / 1000)} s`,
    Date: { now: () => NOW },
  },
);

function seed(at, owner = 'other-window', state = 'running') {
  store.set('nta:keepAliveState', JSON.stringify({ at, owner, state }));
}

test('a fresh heartbeat from another window is shared with its age', () => {
  seed(NOW - 12000);
  const shared = api.keepAliveShared();
  assert.equal(shared.owner, 'other-window');
  assert.equal(shared.state, 'running');
  assert.equal(api.sharedKeepAliveAge(shared), 12000);
  assert.match(api.keepAliveInfo().title, /Last seen 12 s ago/);
});

test('a heartbeat stamped hours ahead is damage, not a live window', () => {
  seed(NOW + 6 * HOUR);
  assert.equal(api.keepAliveShared(), null);
  assert.equal(api.sharedKeepAliveAge({ at: NOW + 6 * HOUR }), null);
  assert.doesNotMatch(api.keepAliveInfo().title, /on in another window/);
});

test('a small clock skew is still accepted', () => {
  seed(NOW + 5000);
  assert.equal(api.keepAliveShared().state, 'running');
  assert.equal(api.sharedKeepAliveAge({ at: NOW + 5000 }), 0);
});

test('a heartbeat older than the two-minute ttl is gone', () => {
  seed(NOW - 3 * MIN);
  assert.equal(api.keepAliveShared(), null);
  assert.equal(api.keepAliveInfo().label, 'ready');
});

summary('keepalive-shared');
