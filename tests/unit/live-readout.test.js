'use strict';

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

const api = loadFragment('85-queue-helpers.js', ['liveReadoutActive']);

test('an active race paints the live readout', () => {
  assert.equal(api.liveReadoutActive({ startedAt: 1, chars: 20 }, false, false), true);
});

test('a finished race does not repaint the final numbers four times a second', () => {
  assert.equal(api.liveReadoutActive({ startedAt: 1, chars: 20, endedAt: 2 }, false, false), false);
});

test('hidden, collapsed and idle panels are skipped', () => {
  assert.equal(api.liveReadoutActive({ startedAt: 1, chars: 20 }, true, false), false);
  assert.equal(api.liveReadoutActive({ startedAt: 1, chars: 20 }, false, true), false);
  assert.equal(api.liveReadoutActive({ startedAt: 0, chars: 0 }, false, false), false);
});

summary('live readout');
