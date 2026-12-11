'use strict';

// The garage is part of the product UI. It is flat: solid fills, one-pixel
// lines, no gradients and no shadows. This guard scans the source and the
// built userscript, so a later style edit cannot bring them back silently.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const source = fs.readFileSync(path.join(ROOT, 'src/89-queue-garage-html.js'), 'utf8');
const asset = fs.readFileSync(path.join(ROOT, 'nitro-wraith.user.js'), 'utf8');
const start = asset.indexOf('function garagePanelHtml');
const end = asset.indexOf('\n}', start);
assert.ok(start > 0 && end > start, 'the built asset has no garage panel');
const shipped = asset.slice(start, end);
const banned = ['linear-gradient', 'radial-gradient', 'conic-gradient',
  'box-shadow', 'text-shadow', 'drop-shadow'];

for (const [name, text] of [['garage source', source], ['built garage', shipped]]) {
  for (const token of banned) {
    assert.equal(text.includes(token), false, `${name} still has ${token}`);
  }
}

console.log('flat panel ok    no gradients or shadows in the garage CSS');
