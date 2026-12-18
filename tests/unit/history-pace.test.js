'use strict';

// 8.21.0: pace line in the Last 7 days card: mean WPM, mean accuracy and the
// best WPM across the last saved races that carry a real WPM.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const { historyPaceLine } = loadFragment('34-history-chart.js', ['historyPaceLine'], {
  CONFIG: { historySize: 50 },
});

test('historyPaceLine averages the wpm and accuracy and names the best wpm', () => {
  const rows = [
    { wpm: 58, acc: 96 },
    { wpm: 62, acc: 98 },
    { wpm: 78, acc: 97 },
    { wpm: 60, acc: 95 },
  ];
  const result = historyPaceLine(rows);
  assert.equal(result.races, 4);
  assert.equal(result.avgWpm, 65);
  assert.equal(result.avgAcc, 97);
  assert.equal(result.best, 78);
  assert.equal(result.text, 'pace \u00b7 avg 65 wpm \u00b7 97% acc \u00b7 best 78 wpm');
});

test('historyPaceLine prints nothing when no race has a wpm', () => {
  assert.equal(historyPaceLine([]).text, '');
  assert.equal(historyPaceLine(null).text, '');
  assert.equal(historyPaceLine(undefined).text, '');
  assert.equal(historyPaceLine([{ acc: 97 }, { wpm: null, acc: 98 }, { wpm: '', acc: 99 }]).text, '');
  assert.equal(historyPaceLine([{ wpm: 'x' }, { wpm: -4 }]).text, '');
});

test('historyPaceLine drops accuracy outside the sane range and missing values', () => {
  const rows = [
    { wpm: 60, acc: 98 },
    { wpm: 64 },
    { wpm: 68, acc: 0 },
    { wpm: 70, acc: 150 },
    { wpm: 72, acc: null },
  ];
  const result = historyPaceLine(rows);
  assert.equal(result.races, 5);
  assert.equal(result.avgWpm, 67);
  assert.equal(result.avgAcc, 98, 'only the one real accuracy counts');
  assert.equal(result.best, 72);
  const none = historyPaceLine([{ wpm: 60 }, { wpm: 66 }]);
  assert.equal(none.avgAcc, null);
  assert.equal(none.text, 'pace \u00b7 avg 63 wpm \u00b7 best 66 wpm');
  assert.equal(historyPaceLine([{ wpm: 60.4 }, { wpm: 60.6 }]).avgWpm, 61);
});

test('historyPaceLine uses the last ten rows with a wpm', () => {
  const rows = [];
  for (let i = 0; i < 12; i += 1) rows.push({ wpm: i === 0 ? 200 : 60, acc: 96 });
  rows.push({ acc: 99 });
  const result = historyPaceLine(rows);
  assert.equal(result.races, 10, 'only the last ten measured rows take part');
  assert.equal(result.best, 60, 'a row outside the window is ignored');
  assert.equal(result.avgWpm, 60);
});

test('historyPaceLine accepts a smaller limit and clamps bad input', () => {
  const rows = [{ wpm: 50 }, { wpm: 60 }, { wpm: 70 }];
  assert.equal(historyPaceLine(rows, 2).races, 2);
  assert.equal(historyPaceLine(rows, 2).avgWpm, 65);
  assert.equal(historyPaceLine(rows, 2).best, 70);
  assert.equal(historyPaceLine(rows, 0).races, 3, 'a zero limit falls back to ten');
  assert.equal(historyPaceLine(rows, 'x').races, 3);
});

test('shipped wiring: pace line row, ref, paint, style and function', () => {
  const html = fs.readFileSync(path.join(ROOT, 'src', '83-panel-html.js'), 'utf8');
  const refs = fs.readFileSync(path.join(ROOT, 'src', '80a0-panel-refs.js'), 'utf8');
  const paint = fs.readFileSync(path.join(ROOT, 'src', '77-panel-challenges.js'), 'utf8');
  const chart = fs.readFileSync(path.join(ROOT, 'src', '34-history-chart.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'src', '79-panel-css.js'), 'utf8');
  assert.match(html, /data-field="paceLine"/);
  assert.match(refs, /paceLine: pick\('\[data-field="paceLine"\]'\)/);
  assert.match(paint, /historyPaceLine\(raceHistory\)/);
  assert.match(paint, /setDisplay\(panel\.refs\.paceLine, Boolean\(pace\.text\)\)/);
  assert.match(chart, /function historyPaceLine\(rows, limit = 10\)/);
  assert.match(chart, /text: `pace \u00b7 \$\{parts\.join\(' \u00b7 '\)\}`/);
  assert.match(css, /\.pace-line \{ color: var\(--ink-3\); animation: pace-in 180ms ease both; \}/);
  assert.match(css, /@keyframes pace-in \{ from \{ opacity: 0; transform: translateY\(3px\); \} to \{ opacity: 1; transform: none; \} \}/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.pace-line \{ animation: none; \} \}/);
});

summary();
