'use strict';

// Renders the real hit-rate node with saved races. The test fails when the line
// disappears or when the -5%/+2% rule changes.

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

const { historyHitRate } = loadFragment('34-history-chart.js', ['historyHitRate'], {
  CONFIG: { historySize: 50 },
});
const { paintHistoryHitRate } = loadFragment('80d-panel-history.js', ['paintHistoryHitRate'], {
  historyHitRate,
});

function node() {
  return { textContent: '', title: '', style: {} };
}

test('the hit-rate line paints the real rate and count', () => {
  const target = node();
  const hit = paintHistoryHitRate(target, [
    { wpm: 95, target: 100 },
    { wpm: 102, target: 100 },
    { wpm: 120, target: 100 },
  ]);
  assert.equal(hit.rate, 67);
  assert.equal(target.textContent, 'target hit rate 67% · 2/3');
  assert.equal(target.style.display, 'block');
  assert.match(target.title, /Last ten races/);
});

test('an empty history hides the node instead of painting 0%', () => {
  const target = node();
  paintHistoryHitRate(target, []);
  assert.equal(target.textContent, '');
  assert.equal(target.style.display, 'none');
});

test('the last ten races with a target set the rate', () => {
  const rows = [];
  for (let i = 0; i < 9; i += 1) rows.push({ wpm: 100, target: 100 });
  rows.push({ wpm: 130, target: 100 });
  rows.push({ wpm: 200, target: null });
  const target = node();
  paintHistoryHitRate(target, rows);
  assert.equal(target.textContent, 'target hit rate 90% · 9/10');
});

summary('history render');
