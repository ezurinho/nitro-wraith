'use strict';

// Round 68: LOG history table filters/sorts, consistency score and per-race
// detail sheet. Pure helpers plus the shipped wiring, no DOM.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const api = loadFragment('34-history-chart.js', [
  'historyConsistency',
  'historyFilterValue',
  'historySortValue',
  'historyFilterRows',
  'historyDetail',
], { CONFIG: { historySize: 50 } });

function source(file) {
  return fs.readFileSync(path.join(ROOT, file), 'utf8');
}

const rows = [
  { wpm: 90, target: 100, acc: 90, errors: 5, at: 1000 },
  { wpm: 100, target: 100, acc: 98, errors: 0, at: 2000 },
  { wpm: 110, target: 100, acc: 96, errors: 2, at: 3000 },
  { wpm: 101, target: 100, acc: 97, errors: 0, at: 4000 },
  { wpm: 95, target: null, acc: 94, errors: 1, at: 5000 },
  { wpm: null, target: 100, acc: 99, errors: '', at: 6000 },
];

test('filters use the same target bands as the card and skip rows without the field', () => {
  assert.equal(api.historyFilterValue('on-target'), 'on-target');
  assert.equal(api.historyFilterValue('CLEAN'), 'clean');
  assert.equal(api.historyFilterValue('bogus'), 'all');
  assert.equal(api.historyFilterValue(null), 'all');
  assert.equal(api.historySortValue('fastest'), 'fastest');
  assert.equal(api.historySortValue('bogus'), 'newest');

  const onTarget = api.historyFilterRows(rows, 'on-target', 'newest');
  assert.equal(onTarget.rows.map((row) => row.wpm).join(','), '101,100');
  assert.equal(onTarget.matched, 2);
  assert.equal(onTarget.text, '2 of 6 races match · avg 101 wpm · best 101 · 98% acc · 0 misses');

  const below = api.historyFilterRows(rows, 'below', 'newest');
  assert.equal(below.rows.map((row) => row.wpm).join(','), '90');
  const above = api.historyFilterRows(rows, 'above', 'newest');
  assert.equal(above.rows.map((row) => row.wpm).join(','), '110');

  const clean = api.historyFilterRows(rows, 'clean', 'newest');
  assert.equal(clean.rows.map((row) => row.wpm).join(','), '101,100');
  assert.equal(clean.matched, 2);
});

test('sorts newest, fastest, slowest and most misses with stable ties', () => {
  const newest = api.historyFilterRows(rows, 'all', 'newest');
  assert.equal(newest.total, 6);
  assert.equal(newest.rows[0].at, 6000);
  assert.equal(newest.rows[1].at, 5000);

  const fastest = api.historyFilterRows(rows, 'all', 'fastest');
  assert.equal(fastest.rows.map((row) => row.wpm).join(','), '110,101,100,95,90,');
  const slowest = api.historyFilterRows(rows, 'all', 'slowest');
  assert.equal(slowest.rows.map((row) => row.wpm).join(','), '90,95,100,101,110,');
  const misses = api.historyFilterRows(rows, 'all', 'most-misses');
  assert.equal(misses.rows.map((row) => row.errors).join(','), '5,2,1,0,0,');

  const tie = api.historyFilterRows([
    { wpm: 100, errors: 1, at: 1 },
    { wpm: 100, errors: 1, at: 2 },
  ], 'all', 'fastest');
  assert.equal(tie.rows[0].at, 2);
});

test('summary covers every matched row and an empty match stays clear', () => {
  const all = api.historyFilterRows(rows, 'all', 'newest');
  assert.equal(all.summary.avgWpm, 99);
  assert.equal(all.summary.bestWpm, 110);
  assert.equal(all.summary.avgAcc, 95);
  assert.equal(all.summary.misses, 8);
  assert.equal(all.text, '6 of 6 races · avg 99 wpm · best 110 · 95% acc · 8 misses');
  assert.match(api.historyFilterRows(rows, 'fastest', 'newest').text, /^6 of 6 races · avg 99 wpm/);

  const none = api.historyFilterRows([{ wpm: 110, target: 100 }], 'below', 'newest');
  assert.equal(none.matched, 0);
  assert.equal(none.rows.length, 0);
  assert.equal(none.text, '0 of 1 race match');
  assert.equal(api.historyFilterRows([], 'all', 'newest').text, '0 of 0 races');
  assert.equal(api.historyFilterRows(null, 'all', 'newest').matched, 0);
});

test('eleven or more matches show ten rows while the summary keeps all of them', () => {
  const many = Array.from({ length: 12 }, (_, i) => ({ wpm: 100 + i, errors: 0, at: i }));
  const result = api.historyFilterRows(many, 'all', 'newest');
  assert.equal(result.matched, 12);
  assert.equal(result.rows.length, 10);
  assert.equal(result.rows[0].wpm, 111);
  assert.equal(result.summary.avgWpm, 106);
  assert.match(result.text, /showing 10/);
});

test('consistency uses the coefficient of variation and needs three races', () => {
  assert.equal(api.historyConsistency([]).text, '');
  assert.equal(api.historyConsistency([{ wpm: 100 }, { wpm: 110 }]).consistency, null);
  const steady = api.historyConsistency([{ wpm: 100 }, { wpm: 110 }, { wpm: 90 }]);
  assert.equal(steady.races, 3);
  assert.equal(steady.mean, 100);
  assert.equal(steady.sd, 8.2);
  assert.equal(steady.consistency, 92);
  assert.equal(steady.label, 'steady');
  assert.equal(steady.tone, 'good');
  assert.equal(steady.text, 'consistency 92% · steady · 3 races · avg 100 wpm · ±8.2');

  const uneven = api.historyConsistency([
    { wpm: 1 }, { wpm: 1000 }, { wpm: 1 }, { wpm: 1000 },
  ]);
  assert.equal(uneven.consistency, 0);
  assert.equal(uneven.label, 'uneven');
  assert.equal(uneven.tone, 'bad');

  const withMissing = api.historyConsistency([
    { wpm: 100 }, { wpm: 110 }, { wpm: 90 }, { wpm: null }, { wpm: '' }, { wpm: 0 },
  ]);
  assert.equal(withMissing.races, 3);
});

test('race detail lists only the fields the saved row carries', () => {
  const full = api.historyDetail({
    at: new Date(2026, 11, 16, 14, 3).getTime(),
    result: 'win',
    wpm: 110,
    target: 100,
    acc: 97.5,
    errors: 3,
    ms: 14900,
    place: 2,
    xp: 590,
    cash: 25,
    typedChars: 120,
    nitroWords: 1,
    nitroChars: 8,
    modelWpm: 108,
    serverWpm: 110,
  });
  const byKey = Object.fromEntries(full.lines.map((line) => [line.key, line.value]));
  assert.equal(full.title, 'race detail · 14:03');
  assert.equal(byKey.time, '14:03');
  assert.equal(byKey.result, 'win');
  assert.equal(byKey.wpm, '110');
  assert.equal(byKey.target, '100 wpm');
  assert.equal(byKey.delta, '+10%');
  assert.equal(byKey.acc, '98%');
  assert.equal(byKey.misses, '3');
  assert.equal(byKey.duration, '14.9 s');
  assert.equal(byKey.place, '#2');
  assert.equal(byKey.xp, '+590');
  assert.equal(byKey.cash, '+$25');
  assert.equal(byKey.typed, '120');
  assert.equal(byKey.nitro, '1 word · 8 ch');
  assert.equal(byKey.model, '108');
  assert.equal(byKey.server, '110');
  assert.match(full.text, /wpm 110 · target 100 wpm · delta \+10% · accuracy 98%/);

  const sparse = api.historyDetail({ wpm: 95, target: 100, acc: 0, errors: null });
  assert.equal(sparse.lines.map((line) => line.key).join(','), 'wpm,target,delta');
  assert.equal(sparse.lines.find((line) => line.key === 'delta').value, '-5%');
  assert.equal(api.historyDetail(null).lines.length, 0);
  assert.equal(api.historyDetail('bad').title, 'race detail');
});

test('the filter, sort, consistency and detail sheet are wired in the panel', () => {
  const html = source('src/83-panel-html.js');
  for (const field of ['historyFilter', 'historySort', 'historyFilterNote', 'historyConsistency', 'historyDetail']) {
    assert.match(html, new RegExp(`data-field="${field}"`), `${field} markup`);
  }
  const refs = source('src/80a0-panel-refs.js');
  for (const field of ['historyFilter', 'historySort', 'historyFilterNote', 'historyConsistency', 'historyDetail']) {
    assert.match(refs, new RegExp(`${field}: pick`), `${field} ref`);
  }
  const actions = source('src/80a0-panel-actions.js');
  assert.match(actions, /setHistoryFilter\(panel\.refs\.historyFilter\.value\)/);
  assert.match(actions, /setHistorySort\(panel\.refs\.historySort\.value\)/);
  assert.match(actions, /closeHistoryDetail\(\)/);
  const config = source('src/10-config.js');
  assert.match(config, /historyFilter: 'autoTyperHistoryFilter'/);
  assert.match(config, /historySort: 'autoTyperHistorySort'/);
  const history = source('src/32-history.js');
  assert.match(history, /function currentHistoryFilter\(\)/);
  assert.match(history, /function setHistoryFilter\(value\)/);
  assert.match(history, /function currentHistorySort\(\)/);
  assert.match(history, /function setHistorySort\(value\)/);
  const painter = source('src/80d-panel-history.js');
  assert.match(painter, /function paintHistoryConsistency\(rows\)/);
  assert.match(painter, /function paintHistoryDetail\(item\)/);
  assert.match(painter, /no races match this filter/);
  assert.match(painter, /historyFilterRows\(raceHistory, filterValue, sortValue\)/);
  const css = source('src/79-panel-css.js');
  assert.match(css, /\.hist-detail \{/);
  assert.match(css, /@keyframes histDetailIn/);
  assert.match(css, /prefers-reduced-motion: reduce/);
});

summary('history filter and detail');
