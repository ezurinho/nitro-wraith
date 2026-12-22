'use strict';

// Round 101 / 8.37.0: the Live card header shows the age of the run that is
// open right now (session.tandaStartedAt) in a small chip: `45s`, `12m`,
// `2h 05m`. A missing start or a clock before the start hides the chip
// (`sessionAgeText` in src/20-utils.js).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const source = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const utils = loadFragment('20-utils.js', ['sessionAgeText']);

test('sessionAgeText formats seconds, minutes and hours compactly', () => {
  assert.equal(utils.sessionAgeText(1000, 1000 + 45 * 1000), '45s');
  assert.equal(utils.sessionAgeText(1000, 1000 + 59 * 1000), '59s');
  assert.equal(utils.sessionAgeText(1000, 1000 + 60 * 1000), '1m');
  assert.equal(utils.sessionAgeText(1000, 1000 + 12 * 60000 + 30000), '12m');
  assert.equal(utils.sessionAgeText(1000, 1000 + 59 * 60000), '59m');
  assert.equal(utils.sessionAgeText(1000, 1000 + 60 * 60000), '1h');
  assert.equal(utils.sessionAgeText(1000, 1000 + 125 * 60000), '2h 05m');
});

test('sessionAgeText stays empty without a real start', () => {
  assert.equal(utils.sessionAgeText(0, 500000), '');
  assert.equal(utils.sessionAgeText(-5, 500000), '');
  assert.equal(utils.sessionAgeText(5000, 5000), '');
  assert.equal(utils.sessionAgeText(5000, 1000), '');
  assert.equal(utils.sessionAgeText(null, 500000), '');
  assert.equal(utils.sessionAgeText('abc', 500000), '');
});

test('the shipped panel wires the session age into the Live header', () => {
  const html = source('src/83-panel-html.js');
  const refs = source('src/80a0-panel-refs.js');
  const live = source('src/80b2-panel-live.js');
  assert.ok(html.includes('data-field="sessAge"'), 'Live header has the session age chip');
  assert.ok(refs.includes("sessAge: pick('[data-field=\"sessAge\"]')"), 'refs map sessAge');
  assert.ok(live.includes('sessionAgeText(session.tandaStartedAt, Date.now())'), 'chip uses the pure helper and the run start');
  const version = JSON.parse(source('package.json')).version.replace(/\./g, '\\.');
  assert.match(source('nitro-wraith.user.js'), new RegExp('// @version\\s+' + version));
  assert.match(source('nitro-wraith.user.js'), /function sessionAgeText\(startedAt, now\)/);
});

summary('session-age');
