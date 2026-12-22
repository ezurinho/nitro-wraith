'use strict';

// 8.37.0: the WPM consistency line under the seven-day summary.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const { wpmConsistency } = loadFragment('34-history-chart.js', ['wpmConsistency'], {
  CONFIG: { historySize: 50 },
});
const source = fs.readFileSync(path.join(ROOT, 'nitro-wraith.user.js'), 'utf8').replace(/\r\n/g, '\n');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

test('the userscript carries the package version and exposes wpmConsistency', () => {
  const version = pkg.version.replace(/\./g, '\\.');
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.match(source, new RegExp('// @version\\s+' + version));
  assert.match(source, new RegExp("const VERSION = '" + version + "';"));
  assert.match(source, /function wpmConsistency\(/);
  assert.match(source, /data-field="consistency"/);
});

test('three or more races give a spread, mean and label', () => {
  const rows = [{ wpm: 98 }, { wpm: 100 }, { wpm: 102 }];
  const out = wpmConsistency(rows);
  assert.equal(out.races, 3);
  assert.equal(out.mean, 100);
  assert.equal(out.spread, 1.6);
  assert.equal(out.label, 'steady');
  assert.match(out.text, /^consistency · ±1\.6 wpm · steady \(last 3 races\)$/);
});

test('spread above 3 is uneven and above 7 is erratic', () => {
  const uneven = wpmConsistency([{ wpm: 90 }, { wpm: 100 }, { wpm: 110 }]);
  assert.equal(uneven.spread, 8.2);
  assert.equal(uneven.label, 'erratic');
  const mild = wpmConsistency([{ wpm: 94 }, { wpm: 100 }, { wpm: 106 }]);
  assert.equal(mild.spread, 4.9);
  assert.equal(mild.label, 'uneven');
});

test('fewer than three measured races hide the line', () => {
  assert.equal(wpmConsistency([]).text, '');
  assert.equal(wpmConsistency([{ wpm: 80 }, { wpm: 90 }]).text, '');
  assert.equal(wpmConsistency([{ wpm: 80 }, { wpm: 90 }, { acc: 99 }]).races, 2);
});

test('only the newest rows count and bad WPM values stay out', () => {
  const rows = [
    { wpm: 10 }, { wpm: 10 }, { wpm: 10 },
    { wpm: 100 }, { wpm: 100 }, { wpm: 100 },
  ];
  const out = wpmConsistency(rows, 3);
  assert.equal(out.races, 3);
  assert.equal(out.mean, 100);
  assert.equal(out.spread, 0);
  assert.equal(out.label, 'steady');
  assert.equal(wpmConsistency([{ wpm: 80 }, { wpm: 'n/a' }, { wpm: 0 }, { wpm: 90 }, { wpm: 100 }]).races, 3);
});

summary();
