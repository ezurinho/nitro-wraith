'use strict';

// The live A/B comparison is a second CSV writer. It used to quote cells but
// did not neutralize a leading =, so a tampered username could run in a
// spreadsheet. Both writers now share the cell rule from 20-utils.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFragment } = require('./harness');

const utils = loadFragment('20-utils.js', ['historyCsvCell']);
const { liveCompareCsv } = loadFragment(
  '32-history.js',
  ['liveCompareCsv'],
  { LIVE_DRIFT_LIMIT: 5, historyCsvCell: utils.historyCsvCell }
);

function fields(user) {
  const pair = {
    a: { at: 1700000000000, races: 5, mean: 100, sd: 2, user },
    b: { at: 1700000000000, races: 5, mean: 101, sd: 2, user: 'ok' },
    diff: -1,
  };
  return liveCompareCsv(pair).trim().split('\r\n')[1].split(',');
}

test('a user name that starts a formula is stored as text', () => {
  assert.equal(fields('=cmd')[5], "'=cmd");
  assert.equal(fields('@SUM(A1)')[5], "'@SUM(A1)");
});

test('the negative difference stays a number', () => {
  const row = fields('tester');
  assert.equal(row[5], 'tester');
  assert.equal(row[11], '-1');
  assert.equal(row[12], '0.5');
});
