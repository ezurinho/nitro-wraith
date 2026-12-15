'use strict';

// Alt+W cycles the pace profile (soft -> balanced -> fast) from the keyboard,
// the same ring the TUNE segment uses. The ring is pure, so it is checked
// here directly; the race frame, the top window forwarding list, the TUNE
// action, the boot log and the TUNE row titles are read from the shipped
// fragments so a dead or unforwarded key fails this test.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment } = require('./harness');

const root = path.resolve(__dirname, '..', '..');
const api = loadFragment('20-utils.js', ['nextPaceProfile', 'PACE_ORDER']);

assert.deepEqual([...api.PACE_ORDER], ['soft', 'balanced', 'fast'], 'the ring is soft, balanced, fast');
assert.equal(api.nextPaceProfile('soft'), 'balanced', 'soft moves to balanced');
assert.equal(api.nextPaceProfile('balanced'), 'fast', 'balanced moves to fast');
assert.equal(api.nextPaceProfile('fast'), 'soft', 'fast wraps to soft');
for (const name of ['normal', '', null, undefined, 'turbo']) {
  assert.equal(api.nextPaceProfile(name), 'balanced', `${String(name)} starts from balanced`);
}

const frame = fs.readFileSync(path.join(root, 'src', '70-session.js'), 'utf8');
const top = fs.readFileSync(path.join(root, 'src', '90-queue.js'), 'utf8');
const boot = fs.readFileSync(path.join(root, 'src', '97-boot.js'), 'utf8');
const markup = fs.readFileSync(path.join(root, 'src', '83-panel-html.js'), 'utf8');
const actions = fs.readFileSync(path.join(root, 'src', '80a0-panel-actions.js'), 'utf8');
assert.match(frame, /if \(alt && info\.code === 'KeyW'\) \{\s*cyclePaceProfile\(\);\s*return true;/, 'the race frame cycles the pace profile on Alt+W');
assert.match(top, /if \(!\/\^Key\[AMNPRSHW\]\$\/\.test\(event\.code \|\| ''\)\) return;/, 'the top window forwards KeyW to the race frame');
assert.match(boot, /Alt\+W cycles the pace profile/, 'the boot log names Alt+W');
assert.equal((markup.match(/Alt\+W cycles/g) || []).length, 3, 'the three TUNE pace buttons name Alt+W in their title');
assert.match(actions, /setPaceProfile\(nextPaceProfile\(paceProfile\)\);/, 'the TUNE pace chip uses the same ring');

console.log('pace hotkey ok  Alt+W cycles soft -> balanced -> fast');
