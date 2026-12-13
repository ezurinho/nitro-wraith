'use strict';

// The race panel must be light even when the saved panel theme is dark. This
// reads the shipped CSS fragment, so deleting the race skin fails here.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const css = fs.readFileSync(path.join(root, 'src', '79-panel-css.js'), 'utf8');
const panelUpdate = fs.readFileSync(path.join(root, 'src', '80c1-panel-update.js'), 'utf8');
const start = css.indexOf('.panel[data-state="running"] {');
assert.ok(start >= 0, 'the race skin exists');
const end = css.indexOf('\n        }', start);
assert.ok(end > start, 'the race skin has a block');
const block = css.slice(start, end);
assert.match(block, /color-scheme:\s*light/, 'race skin is a light scheme');
assert.match(block, /--ink:\s*#1d1f1c/, 'race skin uses dark ink');
assert.match(block, /background:\s*#f7f5ef !important/, 'race skin has a light background');
assert.match(css, /\.panel\[data-state="running"\] \.hg \{ background: #fff; border-color: var\(--line\); \}/, 'race skin uses light number cards');
assert.match(css, /\.panel\[data-state="running"\] \.hg b,\n        \.panel\[data-state="running"\] \.hg-live b \{ color: var\(--ink\); \}/, 'race skin uses dark number text');
assert.equal(block.includes('gradient'), false, 'race skin has no gradient');
assert.equal(block.includes('box-shadow'), false, 'race skin has no shadow');
assert.match(css, /\.panel\[data-state="running"\]\[data-collapsed="true"\]/, 'collapsed race panel keeps the light skin');
assert.match(panelUpdate, /panel\.root\.dataset\.state = state/, 'the running state is applied to the panel');

console.log('race skin ok      light panel while the race runs');
