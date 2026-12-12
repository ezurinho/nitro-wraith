'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { chooseVisualTarget } = require('../live/visual-capture');

test('a low account keeps the target between its average and top', () => {
  const target = chooseVisualTarget({ average: 15, top: 230 }, () => 198);
  assert.strictEqual(target, 198);
  assert.ok(target > 15 && target <= 230);
});

test('a high account can use its top', () => {
  const target = chooseVisualTarget({ average: 228, top: 230 }, () => 230);
  assert.strictEqual(target, 230);
});

test('an empty account has no target and invents no fallback', () => {
  let called = false;
  const target = chooseVisualTarget({ average: 0, top: 0 }, () => {
    called = true;
    return 120;
  });
  assert.strictEqual(target, null);
  assert.strictEqual(called, false);
});

test('the visual capture has one version owner', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'live', 'visual-capture.js'), 'utf8');
  assert.doesNotMatch(source, /const version = '\d+\.\d+/);
  assert.match(source, /const version = '\$\{SCRIPT_VERSION\}'/);
});

test('a target outside the account bounds is rejected', () => {
  const target = chooseVisualTarget({ average: 135, top: 230 }, () => 120);
  assert.strictEqual(target, null);
});
