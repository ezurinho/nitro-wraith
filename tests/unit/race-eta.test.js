'use strict';

/*
 * The finish row answers one question during a race: at this pace, how long
 * is left. The arithmetic uses the standard five-character word, so 240 keys
 * at 120 wpm is 24 seconds, not 2 minutes.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const { raceEtaText, raceEtaSeconds } = loadFragment('20-utils.js',
  ['raceEtaText', 'raceEtaSeconds']);

test('240 keys at 120 wpm is 24 seconds', () => {
  assert.equal(raceEtaSeconds(240, 120), 24);
  assert.equal(raceEtaText(240, 120), '~0:24');
});

test('500 keys at 100 wpm is one minute', () => {
  assert.equal(raceEtaSeconds(500, 100), 60);
  assert.equal(raceEtaText(500, 100), '~1:00');
});

test('a longer race carries the minutes', () => {
  assert.equal(raceEtaText(1200, 100), '~2:24');
});

test('no keys left says done', () => {
  assert.equal(raceEtaText(0, 120), 'done');
});

test('an unknown speed stays unknown', () => {
  assert.equal(raceEtaText(240, 0), '—');
  assert.equal(raceEtaText(240, NaN), '—');
  assert.equal(raceEtaText(null, 100), '—');
  assert.equal(raceEtaText(-5, 100), '—');
});

test('the panel paints the row from the race progress', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', '..', 'src', '83-panel-html.js'), 'utf8');
  const refs = fs.readFileSync(path.join(__dirname, '..', '..', 'src', '80a0-panel-refs.js'), 'utf8');
  const live = fs.readFileSync(path.join(__dirname, '..', '..', 'src', '80b2-panel-live.js'), 'utf8');
  assert.match(html, /data-field="finishEta"/);
  assert.match(refs, /finishEta:/);
  assert.match(live, /raceEtaText\(Math\.max\(0, total - pos\), wpm\)/);
});

summary('race-eta');
