'use strict';

// 8.37.0: the seven-day WPM summary line under the daily chart.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const { dailyWpmSummary } = loadFragment('34-history-chart.js', ['dailyWpmSummary'], {
  CONFIG: { historySize: 50 },
});
const source = fs.readFileSync(path.join(ROOT, 'nitro-wraith.user.js'), 'utf8').replace(/\r\n/g, '\n');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

const at = new Date(2026, 11, 19, 12, 0, 0).getTime();
const day = (offset, hour = 12) => new Date(2026, 11, 19 - offset, hour, 0, 0).getTime();

test('the userscript carries the package version and exposes dailyWpmSummary', () => {
  const version = pkg.version.replace(/\./g, '\\.');
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.match(source, new RegExp('// @version\\s+' + version));
  assert.match(source, new RegExp("const VERSION = '" + version + "';"));
  assert.match(source, /function dailyWpmSummary\(/);
  assert.match(source, /data-field="dailySummary"/);
});

test('summarises races, average, best day and week delta', () => {
  const rows = [
    { at: day(0), wpm: 70 },
    { at: day(0), wpm: 80 },
    { at: day(2), wpm: 95 },
    { at: day(9), wpm: 60 },
    { at: day(10), wpm: 64 },
  ];
  const out = dailyWpmSummary(rows, at);
  assert.equal(out.races, 3);
  assert.equal(out.avg, 82);
  assert.match(out.bestDay, /^\d{4}-\d{2}-17$/);
  assert.equal(out.bestWpm, 95);
  assert.equal(out.delta, 20);
  assert.match(out.text, /^7 days \u00b7 3 races \u00b7 avg 82 wpm \u00b7 best day 12-17 \(95\) \u00b7 \+20 vs prior week$/);
});

test('no prior week leaves the delta out and empty history is blank', () => {
  const out = dailyWpmSummary([{ at: day(1), wpm: 75 }], at);
  assert.equal(out.races, 1);
  assert.equal(out.delta, null);
  assert.doesNotMatch(out.text, /vs prior week/);
  assert.match(out.text, /1 race \u00b7/);
  const empty = dailyWpmSummary([], at);
  assert.equal(empty.text, '');
  assert.equal(empty.races, 0);
});

test('rows without a measured wpm or outside the window stay out', () => {
  const rows = [
    { at: day(0), wpm: null },
    { at: day(0), wpm: 0 },
    { at: day(0) },
    { at: day(30), wpm: 99 },
    { at: day(3), wpm: 88 },
  ];
  const out = dailyWpmSummary(rows, at);
  assert.equal(out.races, 1);
  assert.equal(out.avg, 88);
  assert.equal(out.bestWpm, 88);
});

summary();
