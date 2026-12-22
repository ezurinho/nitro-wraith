'use strict';

// Round 98 / 8.37.0: the Live card "session" row adds the peak WPM the game
// printed on its HUD this session (session.peakSiteWpm) only when the rounded
// peak is above the rounded session average. A peak equal to the average adds
// nothing; junk never invents a number.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const source = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const utils = loadFragment('20-utils.js', ['sessionPeakText', 'wpmInt', 'accInt']);

test('sessionPeakText names the peak only when it beats the average', () => {
  assert.equal(utils.sessionPeakText(101.4, 128), ' · pk 128');
  assert.equal(utils.sessionPeakText(101, 102), ' · pk 102');
  assert.equal(utils.sessionPeakText(101, 101), '');
  assert.equal(utils.sessionPeakText(101.4, 101.2), '');
  assert.equal(utils.sessionPeakText(120, 90), '');
});

test('sessionPeakText never invents a peak from junk', () => {
  assert.equal(utils.sessionPeakText(101, 0), '');
  assert.equal(utils.sessionPeakText(101, null), '');
  assert.equal(utils.sessionPeakText(101, undefined), '');
  assert.equal(utils.sessionPeakText(101, 'abc'), '');
  assert.equal(utils.sessionPeakText(101, -5), '');
  assert.equal(utils.sessionPeakText(0, 0), '');
  assert.equal(utils.sessionPeakText(0, 112.6), ' · pk 113');
});

test('the shipped panel wires the peak into the session row', () => {
  const upd = source('src/80c1-panel-update.js');
  const html = source('src/83-panel-html.js');
  assert.ok(upd.includes("const peakText = tandaAvg ? sessionPeakText(tandaAvg.wpm, session.peakSiteWpm) : '';"));
  assert.ok(upd.includes('`${wpmInt(tandaAvg.wpm)} · ${accInt(tandaAvg.acc)}%${peakText}`'));
  assert.ok(html.includes('pk N is the peak WPM the game printed on its HUD this session'));
  const version = JSON.parse(source('package.json')).version.replace(/\./g, '\\.');
  assert.match(source('nitro-wraith.user.js'), new RegExp('// @version\\s+' + version));
  assert.match(source('nitro-wraith.user.js'), /function sessionPeakText\(avgWpm, peakWpm\)/);
});

summary('session-peak');
