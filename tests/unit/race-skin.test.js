'use strict';

// The race panel keeps the saved panel theme (carbon by default) in every race
// state: waiting, paused, stopped and folded. The race marker only stops the
// ambient filters and gradients, and it never declares a palette of its own.
// The garage sheet has its own paper skin only when the user picks paper.
// These checks read the shipped CSS fragments, so a hardcoded light skin fails
// here.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const css = fs.readFileSync(path.join(root, 'src', '79-panel-css.js'), 'utf8');
const markup = fs.readFileSync(path.join(root, 'src', '83-panel-html.js'), 'utf8');
const update = fs.readFileSync(path.join(root, 'src', '80c1-panel-update.js'), 'utf8');
const garage = fs.readFileSync(path.join(root, 'src', '89-queue-garage-html.js'), 'utf8');

const race = css.split('\n').filter((line) => line.includes('data-race="1"')).join('\n');
assert.ok(race.length > 0, 'the race marker rules exist');
assert.equal(/\.panel\[data-race="1"\]\s*\{/.test(css), false,
  'the race marker does not declare a palette block');
assert.equal(race.includes('color-scheme'), false, 'the race marker does not force a scheme');
assert.equal(/--(acc|ink|dim|card|bg-hi|bg-lo)\s*:/.test(race), false,
  'the race marker does not override a theme token');
assert.equal(/#f7f5ef|#fbfaf6|#f4f2eb|#faf9f4|#f5f3ec|background:\s*#fff\b/i.test(race), false,
  'the race marker has no hardcoded light colour');
assert.equal(race.includes('gradient'), false, 'the race marker has no gradient');
assert.equal(race.includes('box-shadow'), false, 'the race marker has no shadow');
assert.match(css, /\.panel\[data-race="1"\] \*,\s*\.panel\[data-race="1"\] \*::before,/,
  'the race marker still stops the ambient filters');
assert.match(markup, /data-race="0"/, 'the panel starts with the saved theme outside the race route');
assert.match(update, /\^\\\/race/, 'the race route decides the marker');
assert.match(update, /dataset\.race = raceFlag/, 'every paint keeps the race marker current');

// The garage sheet uses the same paper colours when the saved theme is paper.
const paper = /\.p\[data-theme="paper"\] \{([^}]*)\}/.exec(garage);
assert.ok(paper, 'the garage paper skin exists');
assert.match(paper[1], /--ink:\s*#1d1f1c/, 'garage paper ink is dark');
assert.match(paper[1], /--bg-hi:\s*#fbfaf6/, 'garage paper fill is light');
assert.match(paper[1], /color-scheme:\s*light/, 'garage paper scheme is light');
assert.match(garage, /\.p\s*\{[^}]*background:\s*var\(--bg-hi\)/, 'the garage root uses its theme fill');
assert.match(garage, /\.p\[data-theme="paper"\] \.h \{ background: #f4f2eb; \}/, 'the garage paper header is not black');

// Short windows: the sheet scrolls inside itself and the header stays in view,
// so the drag handle never leaves the screen at 768 px.
assert.match(garage, /\.p\s*\{[^}]*max-height:\s*calc\(100vh - 24px\)/,
  'the garage sheet caps its height to the window');
assert.match(garage, /\.p\s*\{[^}]*overflow-y:\s*auto/,
  'the garage sheet scrolls inside itself');
assert.match(garage, /\.h \{[^}]*position:\s*sticky/,
  'the garage header stays in view while the sheet scrolls');
assert.equal(/box-shadow|linear-gradient/.test(garage), false,
  'the garage has no shadow and no gradient');

console.log('race skin ok      race panel follows the theme, garage paper is opt-in');
