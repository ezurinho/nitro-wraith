'use strict';

// The whole panel and garage are product UI. They are flat: solid fills, one
// pixel lines, no gradients and no shadows. This guard scans every shipped
// source fragment and the built userscript, so a later style edit cannot bring
// them back silently.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const SRC = path.join(ROOT, 'src');
const banned = ['linear-gradient', 'radial-gradient', 'conic-gradient',
  'box-shadow', 'text-shadow', 'drop-shadow'];
const files = fs.readdirSync(SRC)
  .filter((name) => name.endsWith('.js'))
  .sort()
  .map((name) => [`src/${name}`, fs.readFileSync(path.join(SRC, name), 'utf8')]);
files.push(['built userscript', fs.readFileSync(path.join(ROOT, 'nitro-wraith.user.js'), 'utf8')]);

for (const [name, text] of files) {
  for (const token of banned) {
    assert.equal(text.includes(token), false, `${name} still has ${token}`);
  }
}

console.log('flat panel ok    no gradients or shadows in any shipped UI source');
