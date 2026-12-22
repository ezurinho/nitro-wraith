'use strict';

/*
 * Full race cycle, end to end, with the real fragments in one shared scope:
 *
 *   race typed and finished -> row in history -> server result packet
 *   -> place, cash and XP in the row -> day summary -> reload -> export
 *
 * The unit tests around results and history each check one piece. This file
 * checks that the pieces agree: the same race is counted once in the row, in
 * the day summary and in the saved history, and a late or repeated packet
 * never lands on another race.
 *
 *   npm test
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test, summary } = require('./harness');

const SRC = path.join(__dirname, '..', '..', 'src');

// Real fragments, in build order: config (day summary and KEYS), utils,
// history, CSV, chart and results.
const REAL_FRAGMENTS = [
  '10-config.js',
  '20-utils.js',
  '32-history.js',
  '33-history-csv.js',
  '34-history-chart.js',
  '72-results.js',
];

function makeStore() {
  const map = new Map();
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
    get length() { return map.size; },
    key: (index) => Array.from(map.keys())[index] ?? null,
  };
}

function progressWpm(progress) {
  if (!progress || typeof progress !== 'object') return null;
  const direct = Number(progress.wpm ?? progress.speed);
  if (Number.isFinite(direct) && direct >= 10 && direct <= 400) return Math.round(direct * 10) / 10;
  const typed = Number(progress.typed);
  const skipped = Number(progress.skipped) || 0;
  const chars = typed - skipped;
  const end = Number(progress.completeStamp ?? progress.endStamp);
  let start = 0;
  for (const field of ['startStamp', 'startedAt', 'startTime', 'start']) {
    const value = Number(progress[field]);
    if (Number.isFinite(value) && value > 0) { start = value; break; }
  }
  if (!(chars > 0) || !(end > 0) || !(start > 0) || end <= start) return null;
  const minutes = (end - start) / 60000;
  if (minutes < 0.1) return null;
  const wpm = (chars / 5) / minutes;
  if (!(wpm >= 10 && wpm <= 400)) return null;
  return Math.round(wpm * 10) / 10;
}

// Loads the real fragments like tools/build.js does and wires a small, clean
// world: one signed-in account, one race server, real day summary and export.
function loadCycle(overrides = {}) {
  const store = makeStore();
  const logs = [];
  const xps = [];
  const session = {
    startedAt: 0,
    endedAt: 0,
    siteStartStamp: 0,
    races: 0,
    sumRaces: 0,
    sumWpm: 0,
    sumTarget: 0,
    sumAcc: 0,
    sumWpmLedger: [],
    correct: 0,
    chars: 0,
    errors: 0,
    nitroWords: 0,
    nitroChars: 0,
    sentKeys: 0,
    lastHudWpm: 0,
    ...(overrides.session || {}),
  };
  const sandbox = {
    window: {},
    document: {
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {},
    },
    localStorage: store,
    navigator: { onLine: true, userAgent: 'node' },
    location: {
      href: 'https://www.nitrotype.com/garage',
      pathname: '/garage',
      origin: 'https://www.nitrotype.com',
      search: '',
    },
    MutationObserver: class { observe() {} disconnect() {} },
    globalThis: {},
    console: {
      log: (...args) => { logs.push(args.map((part) => String(part)).join(' ')); },
      warn: () => {},
      error: () => {},
    },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    fetch: async () => ({ ok: false, status: 0, json: async () => ({}) }),
    AbortController,
    Date,
    Math,
    JSON,
    Number,
    String,
    Array,
    Object,
    RegExp,
    Promise,
    Error,
    Map,
    Set,
    WeakMap,
    WeakSet,
    Symbol,
    Boolean,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    encodeURIComponent,
    decodeURIComponent,
    disk: {
      get: (key, fallback = null) => (store.map.has(key) ? store.map.get(key) : fallback),
      set: (key, value) => { store.map.set(key, String(value)); return true; },
      remove: (key) => { store.map.delete(key); return true; },
    },
    log: (message) => { logs.push(String(message)); },
    noteStorageRead: () => {},
    countReadCache: new Map(),
    clearPersistRaw: () => {},
    invalidateTodayCache: () => {},
    siteDelayScaleStep: (value) => value,
    trimFor: (value) => value,
    accountPaceAverage: 100,
    accountPaceTop: 0,
    wpmInt: (value) => Math.round(Number(value) || 0),
    clamp: (value, min, max) => Math.min(max, Math.max(min, value)),
    getFiber: () => null,
    siteUser: () => null,
    saveJsonList: (key, rows) => {
      store.map.set(key, JSON.stringify(rows));
      return rows;
    },
    saveCounters: () => {},
    updatePanel: () => {},
    renderHistory: () => {},
    wpmNow: () => 100,
    accuracyNow: () => 98,
    hudMetrics: () => ({ wpm: 100, accuracy: 98 }),
    raceWpm: () => 100,
    raceTimeMs: (start, end) => (start > 0 && end > start ? Math.min(30 * 60000, end - start) : 0),
    noteSessionXp: (amount) => { xps.push(amount); },
    invalidateChallengeProgress: () => {},
    noteAccuracyDelta: () => {},
    progressWpm,
    readAccountIdentity: () => 'acct',
    panel: {},
    session,
    ...(overrides.sandbox || {}),
  };
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  const source = REAL_FRAGMENTS
    .map((name) => fs.readFileSync(path.join(SRC, name), 'utf8').replace(/\r\n?/g, '\n'))
    .join('\n');
  const epilogue = `\n;this.__cycle = {
    CONFIG, KEYS, todayBump, todayRead, recordRace, applyRaceResult, applyServerWpm,
    takePendingResult, watchRaceResults, loadHistory, buildHistoryCsv, buildHistoryJson,
    lastRaceReport, historyChartSeries,
    getHistory: () => raceHistory,
    setHistory: (rows) => { raceHistory = rows; },
  };`;
  vm.runInContext(source + epilogue, context, { filename: 'cycle' });
  return { api: sandbox.__cycle, store, session, logs, xps, sandbox };
}

// One measured race: fills the session like the typing loop does at the end
// and records the row. This is what finishRace does around countRace and the
// day bump, without a browser.
function finishRace(cycle, startedAt, options = {}) {
  const { session, api } = cycle;
  const ms = options.ms || 60000;
  const endedAt = startedAt + ms;
  session.startedAt = startedAt;
  session.endedAt = endedAt;
  session.siteStartStamp = options.siteStartStamp === undefined ? startedAt : options.siteStartStamp;
  session.correct = options.correct === undefined ? 100 : options.correct;
  session.chars = options.chars === undefined ? 100 : options.chars;
  session.errors = options.errors === undefined ? 2 : options.errors;
  session.nitroWords = 0;
  session.nitroChars = 0;
  const counted = api.recordRace();
  if (counted) {
    api.todayBump({
      races: 1,
      sumWpm: 100,
      sumTarget: 100,
      best: 100,
      bestAcc: 98,
      clean: 1,
      raceMs: ms,
      at: endedAt,
    });
  }
  return counted;
}

test('a full cycle records the race, fills its result and adds the reward once', () => {
  const cycle = loadCycle();
  const { api } = cycle;
  const startedAt = Date.now() - 90000;

  assert.equal(finishRace(cycle, startedAt), true);
  const rows = api.getHistory();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].startedAt, startedAt);
  assert.equal(rows[0].wpm, 100);
  assert.equal(rows[0].acc, 98);
  assert.equal(rows[0].ms, 60000);

  api.applyRaceResult({ place: 2, cash: 500, xp: 700 }, 'server', startedAt);
  const row = api.getHistory()[0];
  assert.equal(row.place, 2);
  assert.equal(row.cash, 500);
  assert.equal(row.xp, 700);
  assert.equal(row.source, 'server');

  let day = api.todayRead();
  assert.equal(day.races, 1);
  assert.equal(day.cash, 500);
  assert.equal(day.xp, 700);
  assert.deepEqual(cycle.xps, [700]);
  assert.ok(cycle.logs.some((line) => line.includes('Race result (server): 2nd · +$500 · +700 xp')));

  // The same packet again is a repeat: the row and the day stay the same.
  api.applyRaceResult({ place: 2, cash: 500, xp: 700 }, 'server', startedAt);
  day = api.todayRead();
  assert.equal(api.getHistory()[0].cash, 500);
  assert.equal(api.getHistory()[0].xp, 700);
  assert.equal(day.cash, 500);
  assert.equal(day.xp, 700);
  assert.deepEqual(cycle.xps, [700]);
});

test('a result packet that arrives before the row waits for its own race', () => {
  const cycle = loadCycle();
  const { api } = cycle;
  const first = 1000;

  cycle.session.startedAt = first;
  api.applyRaceResult({ place: 1, cash: 100, xp: 200 }, 'server', first);
  assert.equal(api.todayRead().cash, 0, 'nothing is added before the row exists');

  assert.equal(finishRace(cycle, first), true);
  const row = api.getHistory()[0];
  assert.equal(row.startedAt, first);
  assert.equal(row.place, 1);
  assert.equal(row.cash, 100);
  assert.equal(row.xp, 200);
  assert.equal(api.todayRead().cash, 100);
  assert.equal(api.todayRead().xp, 200);

  // The next race is clean: the pending packet did not leak into it.
  assert.equal(finishRace(cycle, 2000), true);
  const next = api.getHistory()[1];
  assert.equal(next.startedAt, 2000);
  assert.equal(next.place, undefined);
  assert.equal(next.cash, undefined);
  assert.equal(next.xp, undefined);
  assert.equal(api.todayRead().cash, 100);
});

test('a late packet for an older race fills that row, not the current one', () => {
  const cycle = loadCycle();
  const { api } = cycle;

  assert.equal(finishRace(cycle, 1000, { siteStartStamp: 9000 }), true);
  assert.equal(finishRace(cycle, 2000, { siteStartStamp: 9500 }), true);
  cycle.session.startedAt = 2000;
  cycle.session.siteStartStamp = 9500;

  api.applyRaceResult({ place: 3, cash: 80, xp: 90 }, 'server', 9000);

  const [older, newer] = api.getHistory();
  assert.equal(older.place, 3);
  assert.equal(older.cash, 80);
  assert.equal(older.xp, 90);
  assert.equal(newer.place, undefined);
  assert.equal(newer.cash, undefined);
  assert.equal(api.todayRead().cash, 80);
  assert.equal(api.todayRead().xp, 90);
});

test('the real server handler feeds the same history row and day summary', () => {
  const container = {};
  let node = null;
  const listeners = [];
  const server = {
    on(name, fn) { if (name === 'update') listeners.push(fn); },
    off(name, fn) {
      if (name !== 'update') return;
      const index = listeners.indexOf(fn);
      if (index >= 0) listeners.splice(index, 1);
    },
  };
  const cycle = loadCycle({
    sandbox: {
      document: {
        getElementById: (id) => (id === 'raceContainer' ? container : null),
        querySelector: () => null,
        querySelectorAll: () => [],
        addEventListener: () => {},
      },
      getFiber: (el) => (el === container && node ? { stateNode: node, return: null } : null),
      siteUser: () => ({ userID: 1 }),
    },
  });
  const { api } = cycle;
  node = { server, props: { user: { userID: 1 } } };

  const startedAt = Date.now() - 70000;
  assert.equal(finishRace(cycle, startedAt, { siteStartStamp: 0 }), true);
  api.watchRaceResults();
  assert.equal(listeners.length, 1);

  listeners[0]({
    racers: [{
      userID: 1,
      progress: { startStamp: startedAt, completeStamp: startedAt + 60000, typed: 350, skipped: 0, errors: 3 },
      rewards: { cashBonuses: { a: 400 }, xpBonuses: { b: 600 } },
    }],
  });

  const row = api.getHistory()[0];
  assert.equal(row.place, 1);
  assert.equal(row.cash, 400);
  assert.equal(row.xp, 600);
  assert.ok(row.serverWpm > 0, 'the official WPM lands on its own row');
  assert.equal(api.todayRead().cash, 400);
  assert.equal(api.todayRead().xp, 600);

  // Reload the history from storage: the reloaded row is the same race.
  const reloaded = api.loadHistory();
  assert.equal(reloaded.length, 1);
  assert.equal(reloaded[0].cash, 400);
  assert.equal(reloaded[0].xp, 600);
  assert.equal(reloaded[0].place, 1);
});

test('the saved history, the day summary and the exports show the same races', () => {
  const cycle = loadCycle();
  const { api } = cycle;
  const now = Date.now();

  assert.equal(finishRace(cycle, now - 180000, { siteStartStamp: 31000 }), true);
  assert.equal(finishRace(cycle, now - 60000, { siteStartStamp: 32000 }), true);
  api.applyRaceResult({ place: 2, cash: 500, xp: 700 }, 'server', 31000);
  api.applyRaceResult({ place: 1, cash: 350, xp: 500 }, 'server', 32000);

  const history = api.loadHistory();
  assert.equal(history.length, 2);
  assert.equal(history[0].cash, 500);
  assert.equal(history[1].cash, 350);
  assert.equal(history[0].xp + history[1].xp, api.todayRead().xp);
  assert.equal(history[0].cash + history[1].cash, api.todayRead().cash);

  const day = api.todayRead();
  const sessions = [{ at: now, races: 2, wpm: 100, acc: 98, xp: 1200, reason: 'stop' }];
  const days = [{ date: day.date, races: day.races, sumWpm: day.sumWpm, sumTarget: day.sumTarget, xp: day.xp }];
  const csv = api.buildHistoryCsv(sessions, days, history);
  const raceLines = csv.split('\r\n').filter((line) => line.startsWith('race,'));
  assert.equal(raceLines.length, 2);
  assert.match(raceLines[1], /,60\.0,2,100$/, 'duration, misses and typed chars are exported');

  const json = api.buildHistoryJson(sessions, days, history, now);
  assert.equal(json.schema, 'nitro-wraith-history');
  assert.equal(json.races.length, 2);
  assert.equal(json.races[1].place, 1);

  const report = api.lastRaceReport(history);
  assert.match(report.text, /^last race · 100 wpm · 98% acc · 2 misses · 60\.0 s · \+0 vs target$/);

  const chart = api.historyChartSeries(history);
  assert.equal(chart.wpm.length, 2);
  assert.equal(chart.wpm[0].value, 100);
});

summary('cycle integration');
