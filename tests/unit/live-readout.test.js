'use strict';

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

const api = loadFragment('85-queue-helpers.js', ['liveReadoutActive', 'raceSafePath']);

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


test('a race frame never follows a profile link', () => {
  assert.equal(api.raceSafePath('/profile/edward', '/race'), '/race');
  assert.equal(api.raceSafePath('/racer/edward', '/race'), '/race');
  assert.equal(api.raceSafePath('/garage', '/race'), '/garage');
  assert.equal(api.raceSafePath('/profile/edward', '/garage'), '/profile/edward');
  const fs = require('node:fs');
  const path = require('node:path');
  const queue = fs.readFileSync(path.join(__dirname, '..', '..', 'src', '90-queue.js'), 'utf8');
  assert.match(queue, /path = raceSafePath\(path\)/, 'navigate() uses the race guard');
});

summary('live readout');
