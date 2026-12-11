'use strict';

const assert = require('node:assert/strict');
const { loadFragment } = require('./harness');
const { test, summary } = require('./harness');

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const accuracy = loadFragment('24-pace.js', ['accuracyOffsetFor'], { clamp });

function rolls(count) {
  let seed = 20261211;
  const values = [];
  for (let i = 0; i < count; i += 1) {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    values.push(seed / 4294967296);
  }
  return values;
}

test('a thousand races land between 93 and 100 with a mean near 97', () => {
  const values = rolls(1000).map((roll) => clamp(96.5 + accuracy.accuracyOffsetFor(roll), 93, 100));
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  assert.ok(Math.min(...values) >= 93, `low value ${Math.min(...values)}`);
  assert.ok(Math.max(...values) <= 100, `high value ${Math.max(...values)}`);
  assert.ok(mean >= 96 && mean <= 98, `mean ${mean.toFixed(2)}`);
});

test('five races show at least three different values', () => {
  const values = rolls(1000).map((roll) => clamp(96.5 + accuracy.accuracyOffsetFor(roll), 93, 100));
  let varied = 0;
  for (let i = 0; i + 5 <= values.length; i += 5) {
    if (new Set(values.slice(i, i + 5)).size >= 3) varied += 1;
  }
  assert.ok(varied >= 180, `only ${varied} of 200 windows vary`);
});

summary('accuracy distribution');
