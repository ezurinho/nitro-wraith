'use strict';

// Round 97 / 8.32.0: the Live card "today" row shows the XP the game paid and
// the cash earned today, both from todayRead() (same daily summary as the 7-day
// card). Only real values are printed; no fake zero.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const source = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const utils = loadFragment('20-utils.js', ['dayTodayText']);

test('dayTodayText prints XP, cash or both, never a fake zero', () => {
  assert.equal(utils.dayTodayText({ xp: 777, cash: 0 }), '777 XP');
  assert.equal(utils.dayTodayText({ xp: 0, cash: 450 }), '$450');
  assert.equal(utils.dayTodayText({ xp: 2400, cash: 1250 }), '2,400 XP · $1,250');
  assert.equal(utils.dayTodayText({ xp: 0, cash: 0 }), '—');
  assert.equal(utils.dayTodayText({}), '—');
  assert.equal(utils.dayTodayText(null), '—');
  assert.equal(utils.dayTodayText(undefined), '—');
  assert.equal(utils.dayTodayText('nope'), '—');
});

test('dayTodayText clamps junk and rounds real numbers', () => {
  assert.equal(utils.dayTodayText({ xp: -50, cash: -10 }), '—');
  assert.equal(utils.dayTodayText({ xp: '777.6', cash: '99.4' }), '778 XP · $99');
  assert.equal(utils.dayTodayText({ xp: NaN, cash: 'abc' }), '—');
  assert.equal(utils.dayTodayText({ xp: 1000000, cash: 9999999 }), '1,000,000 XP · $9,999,999');
});

test('the shipped panel wires dayTodayText into the today row', () => {
  const upd = source('src/80c1-panel-update.js');
  const html = source('src/83-panel-html.js');
  assert.ok(upd.includes('setText(panel.refs.dayXp, dayTodayText(today));'));
  assert.ok(upd.includes('const row = panel.refs.dayXp.parentElement || panel.refs.dayXp;'));
  assert.ok(html.includes('XP and cash the game paid today'));
  assert.ok(html.includes('data-field="dayXp"'));
  const version = JSON.parse(source('package.json')).version.replace(/\./g, '\\.');
  assert.match(source('nitro-wraith.user.js'), new RegExp('// @version\\s+' + version));
  assert.match(source('nitro-wraith.user.js'), /function dayTodayText\(day\)/);
});

summary('day-cash');
