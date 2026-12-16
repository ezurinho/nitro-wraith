'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..', '..');
const source = fs.readFileSync(path.join(ROOT, 'src', '20-utils.js'), 'utf8') + '\n' + fs.readFileSync(path.join(ROOT, 'src', '33-history-csv.js'), 'utf8');
const context = vm.createContext({ Date, JSON, Number, String, Math, Array, RegExp });
vm.runInContext(`${source}\n;globalThis.__csv = { buildHistoryCsv, historyCsvCell };`, context);
const { buildHistoryCsv, historyCsvCell } = context.__csv;

test('the CSV has a header and one row per session, day and race', () => {
  const csv = buildHistoryCsv(
    [{
      at: 1700000000000,
      races: 4,
      wpm: 111,
      target: 110,
      acc: 98.5,
      dq: 0,
      xp: 1240,
      reason: 'manual stop, "user" asked',
    }],
    [{ date: '2026-10-31', races: 6, sumWpm: 666, sumTarget: 660, dq: 2, boxes: 1, xp: 900 }],
    [{
      at: 1700000001000,
      wpm: 113.25,
      target: 110,
      acc: 99.1,
      place: 2,
      cash: 45,
      xp: 320,
      nitroWords: 3,
      nitroChars: 22,
      ms: 14250,
      errors: 3,
      typedChars: 410,
    }]
  );

  const lines = csv.split('\r\n');
  assert.equal(lines[0], 'kind,at,races,wpm,target_wpm,deviation_pct,accuracy_pct,dq,boxes,xp,reason,place,cash,nitro_words,nitro_chars,model_wpm,server_wpm,game_wpm,duration_s,misses,typed_chars');
  assert.equal(lines.length, 4);
  assert.equal(lines[1], 'session,2023-11-14T22:13:20.000Z,4,111.00,110.00,0.91,98.50,0,,1240,"manual stop, ""user"" asked",,,,,,,,,,');
  assert.equal(lines[2], 'day,2026-10-31,6,111.00,110.00,0.91,,2,1,900,,,,,,,,,,,');
  assert.equal(lines[3], 'race,2023-11-14T22:13:21.000Z,1,113.25,110.00,2.95,99.10,,,320,,2,45,3,22,,,,14.3,3,410');
});

test('a formula in a text cell is stored as text, not as a formula', () => {
  // The export opens in a spreadsheet, and a leading =, + or @ runs there.
  // The reason and the day come from local storage, which a user can edit.
  const csv = buildHistoryCsv(
    [{ at: 1700000000000, races: 2, wpm: 100, target: 100, reason: '=1+1' }],
    [{ date: '+SUM(A1)', races: 2, sumWpm: 200, sumTarget: 200 }],
    [{ at: 1700000000000, wpm: 100, target: 100 }]
  );
  const lines = csv.split('\r\n');
  assert.equal(lines[1].split(',')[10], "'=1+1", 'the reason is text, not a formula');
  assert.equal(lines[2].split(',')[1], "'+SUM(A1)", 'the day is text too');
  assert.equal(historyCsvCell('@cmd'), "'@cmd");
  assert.equal(historyCsvCell('\t=1+1'), "'\t=1+1");
  // A plain negative number stays a number so the column can be summed.
  assert.equal(historyCsvCell('-18.18'), '-18.18');
  assert.equal(historyCsvCell('-1+1'), "'-1+1");
});


test('a missing race sample is skipped and a missing field stays empty', () => {
  const csv = buildHistoryCsv([], [], [
    { at: 0, wpm: null, acc: 99 },
    { at: 0, wpm: 100, acc: 99 },
  ]);
  const lines = csv.split('\r\n');
  assert.equal(lines.length, 2);
  const cells = lines[1].split(',');
  assert.equal(cells.length, 21);
  assert.deepEqual(cells, ['race', '', '1', '100.00', '', '', '99.00', '', '', '', '', '', '', '', '', '', '', '', '', '', '']);
  assert.equal(historyCsvCell('a,b'), '"a,b"');
  assert.equal(historyCsvCell('a"b'), '"a""b"');
});

test('whitespace samples stay empty and do not create a fake deviation', () => {
  const csv = buildHistoryCsv(
    [{ at: 1700000000000, races: 1, wpm: ' ', target: 110, acc: ' ', xp: ' ' }],
    [],
    [
      { at: 0, wpm: ' ', target: 110 },
      { at: 0, wpm: 90, target: 110, place: 0 },
    ]
  );
  const lines = csv.split('\r\n');
  assert.equal(lines.length, 3, 'header, session, and one race; the blank race is skipped');
  const session = lines[1].split(',');
  assert.equal(session[3], '', 'missing wpm is empty');
  assert.equal(session[4], '110.00', 'the target is still known');
  assert.equal(session[5], '', 'no wpm means no deviation');
  assert.equal(session[6], '', 'missing accuracy is empty');
  assert.equal(session[7], '', 'missing dq is empty, not a measured zero');
  assert.equal(session[8], '', 'missing boxes is empty');
  assert.equal(session[9], '', 'missing xp is empty');
  const race = lines[2].split(',');
  assert.equal(race[11], '', 'a zero place is not a placing');
  assert.equal(race[5], '-18.18');
});

test('a boolean is not a sample: it stays empty and does not create a race', () => {
  // `Number(true)` is 1: before this, a corrupt boolean was exported as a
  // 1 WPM race dated 1970, while the panel already showed it as missing.
  const csv = buildHistoryCsv(
    [{ at: true, races: 1, wpm: true, target: 110, acc: true, dq: true, xp: true, reason: 'x' }],
    [],
    [{ at: true, wpm: true, acc: 99, xp: true }]
  );
  const lines = csv.split('\r\n');
  assert.equal(lines.length, 2, 'header and session only: the boolean race is skipped');
  const session = lines[1].split(',');
  assert.equal(session[1], '', 'a boolean timestamp is not a date');
  assert.equal(session[3], '', 'a boolean wpm is not a number');
  assert.equal(session[5], '', 'and it creates no deviation');
  assert.equal(session[6], '', 'a boolean accuracy is not a number');
  assert.equal(session[7], '', 'a boolean dq is not a measured zero');
  assert.equal(session[9], '', 'a boolean xp is not a number');
});
