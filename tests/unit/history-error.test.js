'use strict';

// 8.20.0: errors line in the Last 7 days card: average errors per race, share
// of clean races and the worst race across the last saved races that carry an
// error count.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const { historyErrorLine } = loadFragment('34-history-chart.js', ['historyErrorLine'], {
  CONFIG: { historySize: 50 },
});

test('historyErrorLine averages the errors, counts clean races and names the worst', () => {
  const rows = [
    { wpm: 90, errors: 0 },
    { wpm: 91, errors: 2 },
    { wpm: 92, errors: 1 },
    { wpm: 93, errors: 0 },
    { wpm: 94, errors: 6 },
  ];
  const result = historyErrorLine(rows);
  assert.equal(result.races, 5);
  assert.equal(result.avg, 1.8);
  assert.equal(result.clean, 2);
  assert.equal(result.cleanPct, 40);
  assert.equal(result.worst, 6);
  assert.equal(result.text, 'errors \u00b7 1.8/race \u00b7 40% clean \u00b7 worst 6');
});

test('historyErrorLine prints nothing when no race has an error count', () => {
  assert.equal(historyErrorLine([]).text, '');
  assert.equal(historyErrorLine(null).text, '');
  assert.equal(historyErrorLine(undefined).text, '');
  assert.equal(historyErrorLine([{ wpm: 90 }, { wpm: 91, errors: null }, { wpm: 92, errors: '' }]).text, '');
  assert.equal(historyErrorLine([{ wpm: 90, errors: 'x' }, { wpm: 91, errors: -1 }]).text, '');
});

test('historyErrorLine uses the last ten rows with a count', () => {
  const rows = [];
  for (let i = 0; i < 12; i += 1) rows.push({ wpm: 90, errors: i === 0 ? 50 : 0 });
  rows.push({ wpm: 90 });
  const result = historyErrorLine(rows);
  assert.equal(result.races, 10, 'only the last ten counted rows take part');
  assert.equal(result.worst, 0, 'a row outside the window is ignored');
  assert.equal(result.cleanPct, 100);
  assert.equal(result.avg, 0);
});

test('historyErrorLine accepts a smaller limit and clamps bad input', () => {
  const rows = [{ errors: 4 }, { errors: 0 }, { errors: 2 }];
  assert.equal(historyErrorLine(rows, 2).races, 2);
  assert.equal(historyErrorLine(rows, 2).avg, 1);
  assert.equal(historyErrorLine(rows, 2).worst, 2);
  assert.equal(historyErrorLine(rows, 0).races, 3, 'a zero limit falls back to ten');
  assert.equal(historyErrorLine(rows, 'x').races, 3);
});

test('shipped wiring: error line row, ref, paint and function', () => {
  const html = fs.readFileSync(path.join(ROOT, 'src', '83-panel-html.js'), 'utf8');
  const refs = fs.readFileSync(path.join(ROOT, 'src', '80a0-panel-refs.js'), 'utf8');
  const paint = fs.readFileSync(path.join(ROOT, 'src', '77-panel-challenges.js'), 'utf8');
  const chart = fs.readFileSync(path.join(ROOT, 'src', '34-history-chart.js'), 'utf8');
  assert.match(html, /data-field="errorLine"/);
  assert.match(refs, /errorLine: pick\('\[data-field="errorLine"\]'\)/);
  assert.match(paint, /historyErrorLine\(raceHistory\)/);
  assert.match(paint, /setDisplay\(panel\.refs\.errorLine, Boolean\(err\.text\)\)/);
  assert.match(chart, /function historyErrorLine\(rows, limit = 10\)/);
  assert.match(chart, /text: `errors . \$\{parts\.join\(' . '\)\}`/);
});

summary();
