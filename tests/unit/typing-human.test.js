'use strict';

// Round 75: the per-bigram cadence model. Letter repetition (the same key
// twice) is its own case, faster than a hand change: Dhakal et al. 2018 (CHI,
// 136 million keystrokes) reports 176 ms mean IKI for repetition against
// 198 ms for hand alternation. Same-hand pairs stay slower than alternating
// pairs and a common English bigram stays a little faster than a rare one.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const STORE = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
  length: 0,
  key: () => null,
};
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const average = ([min, max]) => (min + max) / 2;

const CONFIG = loadFragment('10-config.js', ['CONFIG'], { window: {}, localStorage: STORE }).CONFIG;
const { digraphFactor } = loadFragment('60-pacing.js', ['digraphFactor'], { CONFIG, clamp, average });

test('a repeated key is faster than a hand change and uses the repetition factor', () => {
  const h = CONFIG.humanize;
  assert.ok(h.repetitionFactor > 0 && h.repetitionFactor < 1, 'repetition factor stays between 0 and 1');
  assert.equal(digraphFactor('l', 'l'), h.repetitionFactor);
  assert.ok(digraphFactor('l', 'l') < digraphFactor('s', 'k'), 'same key twice beats left-then-right');
  assert.ok(digraphFactor('l', 'l') < digraphFactor('s', 'd'), 'same key twice beats same-hand two keys');
  assert.equal(digraphFactor('E', 'E'), h.repetitionFactor, 'case is folded');
});

test('same-hand pairs are slower than alternating pairs and common bigrams faster', () => {
  assert.ok(digraphFactor('s', 'd') > digraphFactor('s', 'k'), 'two left keys over left-right');
  assert.ok(digraphFactor('t', 'h') < digraphFactor('t', 'j'), 'a common bigram is faster than a rare one');
  assert.equal(digraphFactor('t', 'h'), CONFIG.humanize.alternateHandFactor * CONFIG.humanize.commonBigramFactor);
});

test('non-letters and missing neighbours stay neutral', () => {
  assert.equal(digraphFactor(' ', 't'), 1);
  assert.equal(digraphFactor('t', ' '), 1);
  assert.equal(digraphFactor('', 'a'), 1);
  assert.equal(digraphFactor(null, 'a'), 1);
  assert.equal(digraphFactor('1', '1'), 1);
});

test('a junk repetition knob never breaks the cadence', () => {
  const saved = CONFIG.humanize.repetitionFactor;
  try {
    CONFIG.humanize.repetitionFactor = 0;
    assert.equal(digraphFactor('a', 'a'), 1);
    CONFIG.humanize.repetitionFactor = 'x';
    assert.equal(digraphFactor('a', 'a'), 1);
  } finally {
    CONFIG.humanize.repetitionFactor = saved;
  }
});

test('shipped wiring: repetition factor in the config and the repetition branch in the pacer', () => {
  const configSrc = fs.readFileSync(path.join(ROOT, 'src', '10-config.js'), 'utf8');
  const pacingSrc = fs.readFileSync(path.join(ROOT, 'src', '60-pacing.js'), 'utf8');
  assert.match(configSrc, /repetitionFactor: 0\.89,/);
  assert.match(configSrc, /Dhakal et al\. 2018/);
  assert.match(pacingSrc, /if \(a === b\) \{/);
  assert.match(pacingSrc, /repetitionFactor > 0 \? repetitionFactor : 1/);
});

summary('typing human');
