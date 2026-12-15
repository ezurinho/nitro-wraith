'use strict';

// Alt+1..7 picks a panel skin by its place in the TUNE grid, so a player can
// jump to RGB or paper straight away instead of cycling with Alt+T. The
// mapping is read from the shipped fragment and the three call sites (race
// frame, top window, boot log) are checked, so a dead key fails here.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment } = require('./harness');

const root = path.resolve(__dirname, '..', '..');
const THEMES = ['carbon', 'aurora', 'sunset', 'ice', 'violet', 'rgb', 'paper'];
const sandbox = {
  THEMES,
  THEME_LABELS: { carbon: 'Carbon', paper: 'Paper' },
  KEYS: {},
  disk: { get() { return ''; }, set() {} },
  window: {},
  addEventListener() {},
};
const api = loadFragment('81-panel-theme.js', ['themeForShortcut'], sandbox);

for (let i = 0; i < THEMES.length; i += 1) {
  assert.equal(api.themeForShortcut(`Digit${i + 1}`), THEMES[i],
    `Digit${i + 1} picks ${THEMES[i]}`);
}
for (const code of ['Digit0', 'Digit8', 'Digit9', 'Numpad1', 'KeyT', '', null, undefined]) {
  assert.equal(api.themeForShortcut(code), '', `${String(code)} is not a theme shortcut`);
}

const frame = fs.readFileSync(path.join(root, 'src', '70-session.js'), 'utf8');
const top = fs.readFileSync(path.join(root, 'src', '90-queue.js'), 'utf8');
const boot = fs.readFileSync(path.join(root, 'src', '97-boot.js'), 'utf8');
assert.match(frame, /alt \? themeForShortcut\(info\.code\)/, 'the race frame resolves Alt+digit to a theme');
assert.match(frame, /if \(digitTheme\) \{\s*setTheme\(digitTheme\);/, 'the race frame applies the picked theme');
assert.match(top, /themeForShortcut\(event\.code\)/, 'the top window resolves Alt+digit to a theme');
assert.match(top, /if \(digitTheme\) \{\s*setTheme\(digitTheme\);/, 'the top window applies the picked theme');
assert.match(boot, /Alt\+1\.\.7 picks a skin directly/, 'the boot log names the shortcut');

console.log('theme hotkeys ok  Alt+1..7 picks the seven skins by grid order');
