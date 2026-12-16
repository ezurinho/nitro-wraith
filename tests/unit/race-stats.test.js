'use strict';

// Round 69: per-race speed/accuracy detail, history kept at 50 races, JSON
// export and the last-race report. Pure helpers only, no DOM.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const csvSource = fs.readFileSync(path.join(ROOT, 'src', '20-utils.js'), 'utf8')
  + '\n' + fs.readFileSync(path.join(ROOT, 'src', '33-history-csv.js'), 'utf8');
const csvContext = vm.createContext({ Date, JSON, Number, String, Math, Array, RegExp });
vm.runInContext(`${csvSource}\n;globalThis.__csv = { buildHistoryCsv, buildHistoryJson, historyCsvDuration };`, csvContext);
const { buildHistoryCsv, buildHistoryJson, historyCsvDuration } = csvContext.__csv;

const api = loadFragment('34-history-chart.js', ['lastRaceReport', 'raceSeconds', 'historyChartSeries', 'historyTargetSummary'], {
  CONFIG: { historySize: 50 },
});

test('lastRaceReport prints speed, accuracy, misses, seconds and target gap', () => {
  const report = api.lastRaceReport([
    { wpm: 90, acc: 99 },
    { wpm: 104.2, acc: 98, errors: 3, ms: 14620, target: 105 },
  ]);
  assert.equal(report.text, 'last race · 104 wpm · 98% acc · 3 misses · 14.6 s · -1 vs target');
  const one = api.lastRaceReport([{ wpm: 100, acc: 99, errors: 1, ms: 12000 }]);
  assert.match(one.text, /1 miss ·/);
});

test('lastRaceReport does not invent missing fields or a zero', () => {
  const report = api.lastRaceReport([{ wpm: 100, acc: 99, target: 100 }]);
  assert.equal(report.text, 'last race · 100 wpm · 99% acc · +0 vs target');
  assert.deepEqual(JSON.parse(JSON.stringify(api.lastRaceReport([]))), { row: null, text: '', parts: [] });
  assert.equal(api.raceSeconds({ ms: 0 }), null);
  assert.equal(api.raceSeconds({ ms: 14250 }), 14.3);
});

test('csv appends duration_s, misses and typed_chars for races and leaves them empty elsewhere', () => {
  const csv = buildHistoryCsv(
    [{ at: 1700000000000, races: 1, wpm: 100, acc: 99, reason: 'stop' }],
    [{ date: '2026-12-16', races: 1, sumWpm: 100, sumTarget: 100 }],
    [{ at: 1700000001000, wpm: 104.2, acc: 98, ms: 14250, errors: 3, typedChars: 410 }]
  );
  const lines = csv.split('\r\n');
  assert.match(lines[0], /,duration_s,misses,typed_chars$/);
  assert.equal(lines.length, 4);
  for (const line of lines.slice(1)) assert.equal(line.split(',').length, 21);
  assert.equal(lines[1].split(',').slice(18).join(','), ',,');
  assert.deepEqual(lines[3].split(',').slice(18), ['14.3', '3', '410']);
  assert.equal(historyCsvDuration(null), '');
  assert.equal(historyCsvDuration(true), '');
});

test('json export carries schema, version and races without fake samples', () => {
  const payload = buildHistoryJson(
    [{ at: 1, races: 2 }],
    [{ date: '2026-12-16', races: 2 }],
    [{ wpm: 101.5, acc: 98, ms: 14000, errors: 2, typedChars: 400 }, { wpm: null }],
    1700000000000
  );
  assert.equal(payload.schema, 'nitro-wraith-history');
  assert.equal(payload.version, 1);
  assert.equal(payload.exportedAt, '2023-11-14T22:13:20.000Z');
  assert.equal(payload.races.length, 1);
  assert.equal(payload.races[0].ms, 14000);
  assert.equal(payload.sessions.length, 1);
  assert.equal(payload.days.length, 1);
});

test('history keeps 50 races but the chart and target summary still show the last 10', () => {
  const rows = Array.from({ length: 50 }, (_, i) => ({ wpm: 100 + (i % 5), target: 102 }));
  const chart = api.historyChartSeries(rows);
  assert.equal(chart.rows, 10);
  assert.equal(chart.wpm.length, 10);
  assert.equal(api.historyTargetSummary(rows).races, 10);
});

const config = fs.readFileSync(path.join(ROOT, 'src', '10-config.js'), 'utf8');
test('config keeps 50 races and the panel exports json', () => {
  assert.match(config, /historySize:\s*50\b/);
  const html = fs.readFileSync(path.join(ROOT, 'src', '83-panel-html.js'), 'utf8');
  assert.match(html, /data-act="json"/);
  const history = fs.readFileSync(path.join(ROOT, 'src', '80d-panel-history.js'), 'utf8');
  assert.match(history, /filtered\.rows/);
  assert.match(history, /historyFilterRows\(raceHistory, filterValue, sortValue\)/);
});

summary('race stats');
