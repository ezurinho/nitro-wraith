'use strict';

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

const { rhythmSpread } = loadFragment('80b2-panel-live.js', ['rhythmSpread']);

test('three recent samples describe a real spread', () => {
  const spread = rhythmSpread([190, 200, 210]);
  assert.equal(spread.samples, 3);
  assert.equal(spread.mean, 200);
  assert.equal(Math.round(spread.sd), 8);
  assert.equal(spread.text, '±8 wpm');
});

test('a flat streak has a zero spread', () => {
  const spread = rhythmSpread([196, 196, 196, 196]);
  assert.equal(spread.sd, 0);
  assert.equal(spread.text, '±0 wpm');
});

test('fewer than three good samples stays quiet', () => {
  assert.equal(rhythmSpread([]), null);
  assert.equal(rhythmSpread([196, 198]), null);
  assert.equal(rhythmSpread([196, 198, 0, null, 'x']), null);
});

test('junk samples do not change the mean', () => {
  const spread = rhythmSpread([190, 200, 210, 0, null, 'x']);
  assert.equal(spread.samples, 3);
  assert.equal(spread.mean, 200);
});

summary('rhythm spread');
