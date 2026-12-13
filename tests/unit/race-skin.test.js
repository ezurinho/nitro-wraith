'use strict';

// The race panel must be light in every race state, even when the saved panel
// theme is dark. The garage sheet has its own paper skin. These checks read the
// shipped CSS fragments, so deleting the light skin fails here.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const css = fs.readFileSync(path.join(root, 'src', '79-panel-css.js'), 'utf8');
const markup = fs.readFileSync(path.join(root, 'src', '83-panel-html.js'), 'utf8');
const update = fs.readFileSync(path.join(root, 'src', '80c1-panel-update.js'), 'utf8');
const garage = fs.readFileSync(path.join(root, 'src', '89-queue-garage-html.js'), 'utf8');

const start = css.indexOf('.panel[data-race="1"] {');
assert.ok(start >= 0, 'the race skin exists');
const end = css.indexOf('\n        }', start);
assert.ok(end > start, 'the race skin has a block');
const block = css.slice(start, end);
const selector = css.slice(start, css.indexOf('{', start));

assert.match(block, /color-scheme:\s*light/, 'race skin is a light scheme');
assert.match(block, /--ink:\s*#1d1f1c/, 'race skin uses dark ink');
assert.match(block, /--bg-hi:\s*#fbfaf6/, 'race skin uses a warm paper fill');
assert.match(block, /background:\s*#f7f5ef !important/, 'race skin has a light background');
assert.equal(/\[data-state=/.test(selector), false, 'the light skin does not depend on the typing state');
assert.match(css, /\.panel\[data-race="1"\] \.hg \{ background: #fff; border-color: var\(--line\); \}/, 'race skin uses light number cards');
assert.ok(css.includes('.panel[data-race="1"] .hg-live b { color: var(--ink); }'), 'race skin uses dark number text');
assert.equal(block.includes('gradient'), false, 'race skin has no gradient');
assert.equal(block.includes('box-shadow'), false, 'race skin has no shadow');
assert.match(css, /\.panel\[data-race="1"\]\[data-collapsed="true"\]/, 'collapsed race panel keeps the light skin');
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

console.log('race skin ok      light panel in every race state, light garage paper');
