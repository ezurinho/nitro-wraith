'use strict';

// The Live view draws one bar per saved race and a dashed target line. The
// geometry is pure, so this checks the scale, the fit and the target states
// without a browser. It also proves a missing result stays a gap.

const assert = require('node:assert/strict');
const { loadFragment } = require('./harness');

const { formStripFrom } = loadFragment('34-history-chart.js', ['formStripFrom']);

const rows = [
  { wpm: 190, target: 196 },
  { wpm: 196, target: 196 },
  { wpm: 205, target: 196 },
  { wpm: null, target: 196 },
  { wpm: 200, target: 0 },
];
const strip = formStripFrom(rows, 300, 44, 3, 10);

assert.equal(strip.rows, 4, 'a row without a real WPM is not a bar');
assert.equal(strip.bars.length, 4, 'one bar per measured race');
assert.equal(strip.bars[0].state, 'below', 'a race under the target is below');
assert.equal(strip.bars[1].state, 'on', 'a race on the target is on');
assert.equal(strip.bars[2].state, 'above', 'a race over the target is above');
assert.equal(strip.bars[3].state, 'plain', 'a race without a target stays plain');
assert.match(strip.targetPath, /^\d+(\.\d+)?,\d+(\.\d+)?/, 'the target line has points');
assert.ok(strip.on >= 1, 'the summary counts races on target');
assert.match(strip.text, /within 2 wpm/, 'the caption names the rule it counts');
assert.match(strip.text, /^last 4 races · avg \d+ wpm · 1 within 2 wpm$/, 'the caption names its window and count');
assert.ok(strip.bars.every((bar) => bar.h >= 1), 'every bar has a visible height');
const last = strip.bars[strip.bars.length - 1];
assert.ok(last.x + last.w <= 300 - 3 + 1.5, 'the last bar fits inside the chart');
assert.ok(strip.min < 190 && strip.max > 205, 'the scale covers every point with margin');

const one = formStripFrom([{ wpm: 200, target: 196 }]);
assert.equal(one.rows, 0, 'one race is not a trend');
assert.equal(one.bars.length, 0, 'no bars under two races');
assert.equal(one.targetPath, '', 'no target line under two races');

const capped = formStripFrom(Array.from({ length: 30 }, (_, i) => ({ wpm: 180 + i, target: 196 })), 300, 44, 3, 10);
assert.equal(capped.rows, 10, 'the strip keeps the last ten races');

console.log('form strip ok     4 bars, target states and a ten-race cap');
