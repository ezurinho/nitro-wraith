'use strict';

// Alt+Shift+T cycles the RGB hue speed through the TUNE ring (0.5x -> 1x -> 2x)
// and saves it. The ring is read from the shipped fragment and the three call
// sites (race frame, top window, boot log and key table) are checked, so a dead
// or unforwarded key fails here.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment } = require('./harness');

const root = path.resolve(__dirname, '..', '..');
const sandbox = {
  RGB_SPEEDS: [0.5, 1, 2],
  visualPrefs: { rgbSpeed: 1 },
  setVisualPref(key, value) {
    sandbox.saved = { key, value };
    sandbox.visualPrefs[key] = value;
    return true;
  },
  log() {},
  THEMES: [],
  THEME_LABELS: {},
  KEYS: {},
  disk: { get() { return ''; }, set() {} },
  window: {},
  addEventListener() {},
};
const api = loadFragment('81-panel-theme.js', ['nextRgbSpeed', 'cycleRgbSpeed'], sandbox);

assert.equal(api.nextRgbSpeed(0.5), 1, '0.5x moves to 1x');
assert.equal(api.nextRgbSpeed(1), 2, '1x moves to 2x');
assert.equal(api.nextRgbSpeed(2), 0.5, '2x wraps back to 0.5x');
assert.equal(api.nextRgbSpeed('1'), 2, 'a numeric string uses the same ring');
assert.equal(api.nextRgbSpeed(undefined), 0.5, 'a missing value starts the ring');
assert.equal(api.cycleRgbSpeed(), 2, 'the first press goes from 1x to 2x');
assert.deepEqual(sandbox.saved, { key: 'rgbSpeed', value: 2 }, 'the speed is saved through setVisualPref');
assert.equal(api.cycleRgbSpeed(), 0.5, 'the next press wraps to 0.5x');
assert.equal(api.cycleRgbSpeed(), 1, 'and back to 1x');

const frame = fs.readFileSync(path.join(root, 'src', '70-session.js'), 'utf8');
const top = fs.readFileSync(path.join(root, 'src', '90-queue.js'), 'utf8');
const boot = fs.readFileSync(path.join(root, 'src', '97-boot.js'), 'utf8');
const markup = fs.readFileSync(path.join(root, 'src', '83-panel-html.js'), 'utf8');
assert.match(frame, /alt && info\.shiftKey && info\.code === 'KeyT'[\s\S]{0,40}cycleRgbSpeed\(\)/,
  'the race frame maps Alt+Shift+T to the RGB speed ring');
assert.ok(frame.indexOf("info.shiftKey && info.code === 'KeyT'") < frame.indexOf("alt && info.code === 'KeyT'"),
  'the RGB speed branch runs before the plain Alt+T theme cycle');
assert.match(top, /if \(event\.code === 'KeyT'\) \{\s*if \(event\.shiftKey\) cycleRgbSpeed\(\);/,
  'the top window sends Alt+Shift+T to the RGB speed ring');
assert.match(boot, /Alt\+Shift\+T cycles the RGB speed/, 'the boot log names Alt+Shift+T');
assert.match(markup, /<kbd>Alt\+Shift\+T<\/kbd>/, 'the INFO key table lists Alt+Shift+T');

console.log('rgb hotkey ok  Alt+Shift+T cycles the RGB hue speed');
