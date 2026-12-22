'use strict';

// 8.37.0: trouble keys — the expected characters missed most across the last
// races with key data (presses and misses per expected key saved in each row).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const { troubleKeys, keyHeatName } = loadFragment('34-history-chart.js', ['troubleKeys', 'keyHeatName'], {
  CONFIG: { historySize: 50 },
});
const source = fs.readFileSync(path.join(ROOT, 'nitro-wraith.user.js'), 'utf8').replace(/\r\n/g, '\n');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

test('the userscript carries the package version and carries the trouble-key code', () => {
  const version = pkg.version.replace(/\./g, '\\.');
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.match(source, new RegExp('// @version\\s+' + version));
  assert.match(source, new RegExp("const VERSION = '" + version + "';"));
  assert.match(source, /function troubleKeys\(/);
  assert.match(source, /data-field="troubleLine"/);
  assert.match(source, /function noteKeyAttempt\(/);
  assert.match(source, /function keyHeatName\(/);
});

test('expected keys missed most come first with misses and accuracy', () => {
  const rows = [
    { keyCounts: { s: 20, e: 10, t: 5 }, missKeys: { s: 2, e: 1, t: 1 } },
    { keyCounts: { s: 20, e: 10 }, missKeys: { s: 2, e: 3 } },
  ];
  const out = troubleKeys(rows);
  assert.equal(out.races, 2);
  assert.equal(out.totalMisses, 9);
  assert.deepEqual(JSON.parse(JSON.stringify(out.keys.map((k) => k.key))), ['e', 's', 't']);
  assert.deepEqual(JSON.parse(JSON.stringify(out.keys[0])), { key: 'e', misses: 4, total: 20, acc: 80 });
  assert.deepEqual(JSON.parse(JSON.stringify(out.keys[1])), { key: 's', misses: 4, total: 40, acc: 90 });
  assert.equal(out.text, 'trouble keys · e 4 misses (80%) · s 4 misses (90%) · t 1 miss (80%)');
});

test('space is shown by name and keys never missed stay out', () => {
  const out = troubleKeys([{ keyCounts: { ' ': 12, a: 30 }, missKeys: { ' ': 1 } }]);
  assert.equal(out.keys.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(out.keys[0])), { key: 'space', misses: 1, total: 12, acc: 92 });
  assert.equal(out.text, 'trouble keys · space 1 miss (92%)');
  assert.equal(troubleKeys([{ keyCounts: { a: 10 }, missKeys: {} }]).text, '');
});

test('rows without key data are skipped and no miss means hidden', () => {
  const rows = [{ wpm: 100, acc: 99 }, { keyCounts: { a: 5 } }, { keyCounts: { a: 4 }, missKeys: { a: 1 } }];
  const out = troubleKeys(rows);
  assert.equal(out.races, 2);
  assert.equal(out.text, 'trouble keys · a 1 miss (89%)');
  assert.deepEqual(JSON.parse(JSON.stringify(troubleKeys([]))), { races: 0, keys: [], totalMisses: 0, text: '' });
  assert.equal(troubleKeys(null).text, '');
});

test('only the newest rows count, the limit applies and bad values are ignored', () => {
  const rows = [
    { keyCounts: { z: 5 }, missKeys: { z: 5 } },
    { keyCounts: { a: 10, b: 10, c: 10 }, missKeys: { a: 1, b: 1, c: 1, '': 4, toolong: 9 } },
    { keyCounts: { a: 10 }, missKeys: { a: 3 } },
  ];
  const out = troubleKeys(rows, 2);
  assert.equal(out.keys.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(out.keys.map((k) => k.key))), ['z', 'a']);
  assert.equal(out.keys[1].misses, 4);
  assert.equal(troubleKeys(rows, 10).keys.some((k) => k.key === 'z'), true);
  assert.equal(keyHeatName(' '), 'space');
  assert.equal(keyHeatName('A'), 'a');
  assert.equal(keyHeatName(null), '');
});

test('a miss with no press count still counts as a press so accuracy stays valid', () => {
  const out = troubleKeys([{ missKeys: { q: 2 } }]);
  assert.deepEqual(JSON.parse(JSON.stringify(out.keys[0])), { key: 'q', misses: 2, total: 2, acc: 0 });
});

summary();
