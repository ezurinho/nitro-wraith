'use strict';

// Round 99 / 8.37.0: the "Logout Warning" notice ("Yes, I'm here!") pressed
// by itself. sessionWarningHit cleans zero-width characters, non-breaking
// spaces and typographic apostrophes before matching the label, and the
// press retries once if the notice is still on screen after the first click.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const source = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const utils = loadFragment('20-utils.js', ['sessionWarningHit']);
const ZW = '\u200B';

test('sessionWarningHit accepts the real notice button and its variants', () => {
  assert.equal(utils.sessionWarningHit("Yes, I'm here!", ''), 'label');
  assert.equal(utils.sessionWarningHit('Yes I\u2019m here', ''), 'label');
  assert.equal(utils.sessionWarningHit('  YES,  I\u2019M HERE!  ', ''), 'label');
  assert.equal(utils.sessionWarningHit('Yes,\u00a0I\u2019m here!', ''), 'label');
  assert.equal(utils.sessionWarningHit(`Yes, I${ZW}'m he${ZW}re!`, ''), 'label');
  assert.equal(utils.sessionWarningHit('Stay signed in', ''), 'label');
  assert.equal(utils.sessionWarningHit('Stay logged in', ''), 'label');
});

test('sessionWarningHit uses the notice context only for a yes/here button', () => {
  const notice = 'Logout Warning Your session will expire soon. Do you want to stay logged in?';
  assert.equal(utils.sessionWarningHit('Yes, I am here!', notice), 'context');
  assert.equal(utils.sessionWarningHit('Yes, I am here!', ''), '');
  assert.equal(utils.sessionWarningHit('Continue', notice), '');
  assert.equal(utils.sessionWarningHit('Yes, I am here!', 'Daily challenge finished'), '');
});

test('sessionWarningHit ignores junk and empty labels', () => {
  assert.equal(utils.sessionWarningHit('', ''), '');
  assert.equal(utils.sessionWarningHit(null, null), '');
  assert.equal(utils.sessionWarningHit(undefined, 'Logout Warning'), '');
  assert.equal(utils.sessionWarningHit(`${ZW}${ZW}`, 'Logout Warning'), '');
  assert.equal(utils.sessionWarningHit('Yes I am here', 'stay logged in'), 'context');
});

test('the shipped watcher uses the helper and retries the press once', () => {
  const dom = source('src/40-dom.js');
  const bundle = source('nitro-wraith.user.js');
  assert.ok(dom.includes('if (!sessionWarningHit(raw, \'\')) {'), 'fast label path in the watcher');
  assert.ok(dom.includes("if (!sessionWarningHit(raw, (scope && scope.textContent) || '')) continue;"), 'context path in the watcher');
  assert.ok(dom.includes('if (attempt === 0 && button.isConnected) {'), 'retry guard after the first press');
  assert.ok(dom.includes('Session warning still on screen after the first press; pressing again.'), 'retry log line');
  const version = JSON.parse(source('package.json')).version.replace(/\./g, '\\.');
  assert.match(bundle, new RegExp('// @version\\s+' + version));
  assert.ok(bundle.includes('function sessionWarningHit(rawLabel, contextText)'));
  assert.ok(bundle.includes('function findSessionWarningButton(doc)'));
});

summary('session-warning');
