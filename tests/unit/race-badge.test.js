'use strict';

// The header badge repeats the race number from the Live fact. It is the one
// number that must stay visible when the panel is folded, so the text rule is
// checked without a browser.
const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

const { raceBadgeText } = loadFragment('75-panel-config.js', ['raceBadgeText']);

test('no race yet gives no badge', () => {
  assert.equal(raceBadgeText(0, false, 0), '');
  assert.equal(raceBadgeText(NaN, false, 0), '');
});

test('a live race counts as the next number', () => {
  assert.equal(raceBadgeText(0, true, 0), '#1');
  assert.equal(raceBadgeText(7, true, 0), '#8');
});

test('a finished race uses the saved count, not one more', () => {
  assert.equal(raceBadgeText(7, true, 123), '#7');
  assert.equal(raceBadgeText(7, false, 0), '#7');
});

summary('race badge');
