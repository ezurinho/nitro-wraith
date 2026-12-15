'use strict';

// Alt+P pauses or resumes the loop from the keyboard, the same as the footer
// button. The mapping is pure, so it is checked here directly; the race frame,
// the top window forwarding list, the boot log and the INFO key table are read
// from the shipped fragments so a dead or unforwarded key fails this test.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment } = require('./harness');

const root = path.resolve(__dirname, '..', '..');
const sandbox = {
  THEMES: [],
  THEME_LABELS: {},
  KEYS: {},
  disk: { get() { return ''; }, set() {} },
  window: {},
  addEventListener() {},
};
const api = loadFragment('81-panel-theme.js', ['pauseHotkeyCommand'], sandbox);

assert.equal(api.pauseHotkeyCommand({ altKey: true, code: 'KeyP' }, false), 'toggle',
  'Alt+P flips the pause while the session is alive');
assert.equal(api.pauseHotkeyCommand({ altKey: true, code: 'KeyP' }, true), 'ignore',
  'Alt+P is consumed but does nothing when the session is stopped');
for (const info of [
  { altKey: false, code: 'KeyP' },
  { altKey: true, code: 'KeyP', ctrlKey: true },
  { altKey: true, code: 'KeyP', metaKey: true },
  { altKey: true, code: 'KeyO' },
  { altKey: true, code: 'KeyS' },
  { altKey: true, code: '' },
  null,
  undefined,
]) {
  assert.equal(api.pauseHotkeyCommand(info, false), '', `${JSON.stringify(info)} is not the pause key`);
}

const frame = fs.readFileSync(path.join(root, 'src', '70-session.js'), 'utf8');
const top = fs.readFileSync(path.join(root, 'src', '90-queue.js'), 'utf8');
const boot = fs.readFileSync(path.join(root, 'src', '97-boot.js'), 'utf8');
const markup = fs.readFileSync(path.join(root, 'src', '83-panel-html.js'), 'utf8');
assert.match(frame, /pauseHotkeyCommand\(info, Boolean\(session\.stopped\)\)/, 'the race frame asks the pause mapping');
assert.match(frame, /if \(pauseAction === 'toggle'\) setPaused\(!session\.paused\);/, 'the race frame toggles setPaused');
assert.match(top, /if \(!\/\^Key\[AMNPRSHW\]\$\/\.test\(event\.code \|\| ''\)\) return;/, 'the top window forwards KeyP to the race frame');
assert.match(boot, /Alt\+P pauses or resumes/, 'the boot log names Alt+P');
assert.match(markup, /<kbd>Alt\+P<\/kbd>/, 'the INFO key table lists Alt+P');

console.log('pause hotkey ok  Alt+P toggles pause, forwarded from the top window');
