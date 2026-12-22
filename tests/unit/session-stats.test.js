'use strict';

// Round 100 / 8.37.0: the Live card header has a `copy stats` button that puts
// the session that is open right now on the clipboard as one plain line
// (`sessionStatsLine` in src/20-utils.js). Races is the only required value;
// average, accuracy, peak (only above the average), target, XP and cash are
// added only when they are real, so an empty session copies nothing.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const source = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const utils = loadFragment('20-utils.js', ['sessionStatsLine']);

test('sessionStatsLine prints the full session in one plain line', () => {
  assert.equal(
    utils.sessionStatsLine({
      version: '8.37.0', races: 12, avgWpm: 101.4, acc: 98.2, peak: 128,
      target: 100.2, xp: 4560, cash: 450,
    }),
    'nitro-wraith 8.37.0 session | 12 races | avg 101 wpm | acc 98% | pk 128 | target 100 | 4,560 XP | $450',
  );
  assert.equal(
    utils.sessionStatsLine({ version: '8.37.0', races: 1, avgWpm: 80, acc: 97 }),
    'nitro-wraith 8.37.0 session | 1 race | avg 80 wpm | acc 97%',
  );
});

test('sessionStatsLine drops the optional parts when they are absent or junk', () => {
  assert.equal(
    utils.sessionStatsLine({ version: '8.37.0', races: 3, avgWpm: 90, acc: 96, peak: 88, target: 0, xp: 0, cash: 0 }),
    'nitro-wraith 8.37.0 session | 3 races | avg 90 wpm | acc 96%',
  );
  assert.equal(utils.sessionStatsLine({ races: 2 }), 'nitro-wraith session | 2 races');
  assert.equal(
    utils.sessionStatsLine({ version: '8.37.0', races: 4, avgWpm: 'x', acc: null, peak: -9, target: 'y', xp: -5, cash: 'z' }),
    'nitro-wraith 8.37.0 session | 4 races',
  );
});

test('sessionStatsLine returns nothing for an empty session', () => {
  assert.equal(utils.sessionStatsLine({ version: '8.37.0', races: 0, avgWpm: 100, acc: 98 }), '');
  assert.equal(utils.sessionStatsLine({ version: '8.37.0' }), '');
  assert.equal(utils.sessionStatsLine(null), '');
  assert.equal(utils.sessionStatsLine('abc'), '');
});

test('the shipped panel wires copy stats into the Live header', () => {
  const html = source('src/83-panel-html.js');
  const refs = source('src/80a0-panel-refs.js');
  const actions = source('src/80a0-panel-actions.js');
  const live = source('src/80b2-panel-live.js');
  assert.ok(html.includes('data-field="sessCopy"'), 'Live header has the copy stats button');
  assert.ok(refs.includes("sessCopy: pick('[data-field=\"sessCopy\"]')"), 'refs map sessCopy');
  assert.match(actions, /panel\.refs\.sessCopy\.addEventListener\('click'/, 'copy stats has a click handler');
  assert.match(live, /function copySessionStats\(\)/, 'copy handler exists');
  assert.ok(live.includes('sessionStatsLine(sessionStatsInfo())'), 'handler uses the pure line helper');
  const version = JSON.parse(source('package.json')).version.replace(/\./g, '\\.');
  assert.match(source('nitro-wraith.user.js'), new RegExp('// @version\\s+' + version));
  assert.match(source('nitro-wraith.user.js'), /function sessionStatsLine\(v\)/);
});

summary('session-stats');
