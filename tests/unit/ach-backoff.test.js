'use strict';

/*
 * Round 112 unit checks: achievements full auto respects the pauses the claim
 * loop stores (HTTP 429 -> 15 min, refused claim -> 30 min). The next-look
 * helper never returns earlier than those backoffs, and the category sweep
 * keeps them instead of clearing the timer and the retry time.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const helpers = loadFragment('37-achievements.js', ['achAutoNextLook']);

const ROOT = path.join(__dirname, '..', '..');
const SCRIPT = fs.readFileSync(path.join(ROOT, 'nitro-wraith.user.js'), 'utf8');
const QUEUE = fs.readFileSync(path.join(ROOT, 'src', '90-queue.js'), 'utf8');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

const NOW = 5000000;

test('the shipped script carries the package version and wires the backoff helper', () => {
  const version = PKG.version.replace(/\./g, '\\.');
  assert.match(PKG.version, /^\d+\.\d+\.\d+$/);
  assert.match(SCRIPT, new RegExp('// @version\\s+' + version));
  assert.match(SCRIPT, new RegExp("const VERSION = '" + version + "';"));
  assert.match(SCRIPT, /function achAutoNextLook\(/);
  assert.match(SCRIPT, /achAutoNextLook\(Date\.now\(\), wait, every, savedBackoff\)/);
  assert.match(QUEUE, /const held = view\.state === 'limited' \|\| view\.state === 'error';/);
  assert.match(QUEUE, /const savedBackoff = Math\.max\(/);
});

test('the routine next look is the return delay plus the full-auto interval', () => {
  assert.equal(helpers.achAutoNextLook(NOW, 1800, 600000, 0), NOW + 601800);
  assert.equal(helpers.achAutoNextLook(NOW, 2500, 300000, 0), NOW + 302500);
  assert.equal(helpers.achAutoNextLook(NOW, 0, 0, 0), NOW + 1800 + 600000);
  assert.equal(helpers.achAutoNextLook(NOW, 200, 600000, 0), NOW + 600 + 600000);
});

test('a saved backoff later than the routine look is kept', () => {
  const limit = NOW + 900000; // HTTP 429: 15 min
  assert.equal(helpers.achAutoNextLook(NOW, 1800, 600000, limit), limit);
  const refused = NOW + 1800000; // refused claim: 30 min
  assert.equal(helpers.achAutoNextLook(NOW, 1800, 600000, refused), refused);
});

test('stale, smaller or absurd saved values never move the routine look', () => {
  assert.equal(helpers.achAutoNextLook(NOW, 1800, 600000, NOW - 1000), NOW + 601800);
  assert.equal(helpers.achAutoNextLook(NOW, 1800, 600000, NOW + 300000), NOW + 601800);
  assert.equal(helpers.achAutoNextLook(NOW, 1800, 600000, NOW + 86400000 + 1), NOW + 601800);
  assert.equal(helpers.achAutoNextLook(NOW, 1800, 600000, 'junk'), NOW + 601800);
});

test('the sweep keeps a limited or error pause and clears an ordinary empty page', () => {
  const sweepStart = QUEUE.indexOf('const held = view.state');
  assert.ok(sweepStart > 0, 'sweep block present');
  const block = QUEUE.slice(sweepStart, sweepStart + 700);
  assert.match(block, /Math\.max\(Number\(boxStore\.get\(ACH_NEXT, 0\)\) \|\| 0, view\.retryAt \|\| 0\)/);
  assert.match(block, /boxStore\.set\(ACH_NEXT, 0\)/);
  assert.match(block, /achSet\('waiting', \{/);
});

summary('achievements backoff in full auto');
