'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test, summary } = require('./harness');

const ROOT = path.join(__dirname, '..', '..');
const queue = fs.readFileSync(path.join(ROOT, 'src', '90-queue.js'), 'utf8');
const guard = fs.readFileSync(path.join(ROOT, 'src', '96-guard.js'), 'utf8');
const profile = fs.readFileSync(path.join(ROOT, 'src', '30-profile.js'), 'utf8');

test('queue side effects use the atomic tab-action lock', () => {
  assert.ok(!queue.includes('claimTabLease('), 'queue actions must not claim the advisory lease directly');
  const callsites = (queue.match(/runTabAction\(/g) || []).length;
  assert.ok(callsites >= 10, `expected all queue action paths to use runTabAction, found ${callsites}`);
});

test('the tab-action lock is short-lived and fails closed', () => {
  assert.match(guard, /const TAB_ACTION_LOCK = 'nta:tab-action'/);
  assert.match(guard, /navigator\.locks\.request\(TAB_ACTION_LOCK, \{ ifAvailable: true \}/);
  assert.match(guard, /if \(!lock\) return false/);
  assert.match(guard, /await claimTabLeaseAtomic\(String\(reason \|\| ''\), false\)/);
  assert.match(guard, /for \(let attempt = 0; attempt < 3; attempt \+= 1\)/);
  assert.match(guard, /await sleep\(TAB_ACTION_LOCK_RETRY_MS\)/);
  assert.match(guard, /const TAB_ACTION_LOCK_WAIT_MS = 2000/);
  assert.match(guard, /const TAB_ACTION_LOCK_RETRY_MS = 20/);
});

test('the tab lease is claimed under a Web Lock and sealed with a token', () => {
  assert.match(guard, /const TAB_LEASE_LOCK = 'nta:tab-lease'/);
  assert.match(guard, /navigator\.locks\.request\(TAB_LEASE_LOCK, \{ ifAvailable: true \}/);
  assert.match(guard, /token,/);
  assert.match(guard, /String\(lease\.token \|\| ''\) === tabLeaseToken/);
});

test('clearing the visual pin returns null and stops overriding the target', () => {
  const start = profile.indexOf('function pinRaceTarget');
  const open = profile.indexOf('{', start);
  let depth = 0;
  let end = -1;
  for (let index = open; index < profile.length; index += 1) {
    if (profile[index] === '{') depth += 1;
    else if (profile[index] === '}') {
      depth -= 1;
      if (depth === 0) { end = index + 1; break; }
    }
  }
  assert.ok(start >= 0 && end > start, 'pinRaceTarget must exist');
  const pin = vm.runInNewContext(`let pinnedRaceTarget = null; ${profile.slice(start, end)}; pinRaceTarget`, {});
  const pinned = pin(120, 98);
  assert.equal(pinned.wpm, 120);
  assert.equal(pinned.accuracy, 98);
  assert.equal(pin(null, null), null);
});

summary('tab action lock');
