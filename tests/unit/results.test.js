'use strict';

/*
 * El premio de una carrera son las lineas que suma el marcador del juego, con
 * el mismo tope que `loadHistory` aplica al leer. Sin el, un paquete roto deja
 * en la fila y en el resumen del dia un numero que la proxima carga borraria
 * de la fila: los dos paneles dejarian de contar la misma carrera.
 *
 * Tambien prueba el paquete de resultado atado a su carrera (un paquete tardio
 * llena su propia fila y no la siguiente) y el handler que se desuscribe del
 * server al que se ato, no del global.
 *
 *   npm test
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadFragment, test, summary } = require('./harness');

const sandbox = {
  raceHistory: [],
  session: {},
  todayBump: () => {},
  noteSessionXp: () => {},
  log: () => {},
  KEYS: {},
  disk: { get: () => null, set: () => {} },
  panel: {},
  MAX_RACE_CASH: 1000000,
  MAX_RACE_XP: 100000,
};

const { raceReward } = loadFragment('72-results.js', ['raceReward'], sandbox);

const SRC = path.join(__dirname, '..', '..', 'src');

function readSource(name) {
  return fs.readFileSync(path.join(SRC, name), 'utf8').replace(/\r\n?/g, '\n');
}

// Loads the real history and results fragments in one shared scope, like the
// build does, so `recordRace` and `applyRaceResult` talk through the real
// pending state.
function loadResultsAndHistory(overrides = {}) {
  const bumps = [];
  const xps = [];
  const session = {
    startedAt: 0,
    siteStartStamp: 0,
    races: 0,
    sumRaces: 0,
    sumWpm: 0,
    sumTarget: 0,
    sumAcc: 0,
    sumWpmLedger: [],
    ...(overrides.session || {}),
  };
  const context = {
    raceHistory: [],
    session,
    todayBump: (delta) => { bumps.push(delta); },
    noteSessionXp: (xp) => { xps.push(xp); },
    log: () => {},
    KEYS: { history: 'h', tandaLog: 't' },
    disk: { get: () => null, set: () => true },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    panel: {},
    MAX_RACE_CASH: 1000000,
    MAX_RACE_XP: 100000,
    invalidateChallengeProgress: () => {},
    noteAccuracyDelta: () => {},
    progressWpm: (progress) => {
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
    },
    saveJsonList: (key, rows) => rows,
    updatePanel: () => {},
    renderHistory: () => {},
    saveCounters: () => {},
    wpmNow: () => 100,
    accuracyNow: () => 98,
    hudMetrics: () => ({ wpm: 100, accuracy: 98 }),
    raceWpm: () => 100,
    raceTimeMs: (start, end) => (start > 0 && end > start ? Math.min(30 * 60000, end - start) : 0),
    CONFIG: { historySize: 100, calibration: { minWpm: 15 } },
    clamp: (value, min, max) => Math.min(max, Math.max(min, value)),
    siteDelayScaleStep: (current) => current,
    wpmInt: (value) => Math.round(Number(value) || 0),
    accountPaceAverage: 100,
    accountPaceTop: 0,
    trimFor: (value) => value,
    document: { getElementById: () => null },
    getFiber: () => null,
    siteUser: () => null,
    window: {},
    ...overrides,
  };
  const source = ['32-history.js', '72-results.js'].map(readSource).join('');
  const epilogue = `\n;({
    recordRace, applyRaceResult, applyServerWpm, takePendingResult, dropPendingResult,
    watchRaceResults, raceReward,
    getHistory: () => raceHistory,
    setHistory: (rows) => { raceHistory = rows; },
  });`;
  const api = vm.runInNewContext(source + epilogue, context, { filename: 'results-history' });
  return { api, session, bumps, xps, context };
}

function seedRace(session, startedAt, endedAt = startedAt + 60000) {
  session.startedAt = startedAt;
  session.endedAt = endedAt;
  session.correct = 100;
  session.chars = 100;
  session.errors = 0;
}

test('a hostile reward line cannot exceed the cap the history accepts', () => {
  const reward = raceReward({ rewards: { cashBonuses: { a: 5e6 }, xpBonuses: { b: 5e5 } } });
  assert.equal(reward.cash, 1000000);
  assert.equal(reward.xp, 100000);
});

test('a normal reward passes through unchanged', () => {
  const reward = raceReward({ rewards: { cashBonuses: { a: 120, b: 30 }, xpBonuses: { c: 90 } } });
  assert.equal(reward.cash, 150);
  assert.equal(reward.xp, 90);
});

test('the old `bonuses` map is read and capped the same way', () => {
  assert.equal(raceReward({ rewards: { bonuses: { a: 2e6 } } }).cash, 1000000);
});

test('no rewards is zero, not a cap', () => {
  const reward = raceReward(null);
  assert.equal(reward.cash, 0);
  assert.equal(reward.xp, 0);
});

test('a late result fills its own row instead of sticking to the next race', () => {
  const { api, session, bumps, xps } = loadResultsAndHistory();
  const startedAt = 1000;
  session.startedAt = startedAt;
  api.setHistory([{ wpm: 100, acc: 98, startedAt, at: Date.now() - 60000 }]);

  api.applyRaceResult({ place: 2, cash: 500, xp: 700 }, 'server');

  const row = api.getHistory()[0];
  assert.equal(row.place, 2);
  assert.equal(row.cash, 500);
  assert.equal(row.xp, 700);
  assert.deepEqual(JSON.parse(JSON.stringify(bumps)), [{ cash: 500 }, { xp: 700 }]);
  assert.deepEqual(xps, [700]);
  assert.equal(api.takePendingResult(2000).result, null);
});

test('a result that arrives before its row waits for its own race, not the next one', () => {
  const { api, session, bumps } = loadResultsAndHistory();
  session.startedAt = 1000;
  api.applyRaceResult({ place: 1, cash: 100, xp: 200 }, 'server');

  seedRace(session, 2000);
  assert.equal(api.recordRace(), true);

  const row = api.getHistory()[0];
  assert.equal(row.startedAt, 2000);
  assert.equal(row.place, undefined);
  assert.equal(row.cash, undefined);
  assert.equal(row.xp, undefined);
  assert.deepEqual(bumps, []);
});

test('a pending result is delivered to the row of its own race', () => {
  const { api, session, bumps, xps } = loadResultsAndHistory();
  session.startedAt = 1000;
  api.applyRaceResult({ place: 3, cash: 250, xp: 300 }, 'server');

  seedRace(session, 1000);
  assert.equal(api.recordRace(), true);

  const row = api.getHistory()[0];
  assert.equal(row.place, 3);
  assert.equal(row.cash, 250);
  assert.equal(row.xp, 300);
  assert.deepEqual(JSON.parse(JSON.stringify(bumps)), [{ cash: 250 }, { xp: 300 }]);
  assert.deepEqual(xps, [300]);
});

test('a second pending packet fills the gaps instead of overwriting the first', () => {
  const { api, session, bumps, xps } = loadResultsAndHistory();
  session.startedAt = 1000;
  api.applyRaceResult({ cash: 500, xp: 700 }, 'server');
  api.applyRaceResult({ place: 2, cash: 0 }, 'server');

  seedRace(session, 1000);
  assert.equal(api.recordRace(), true);

  const row = api.getHistory()[0];
  assert.equal(row.place, 2);
  assert.equal(row.cash, 500);
  assert.equal(row.xp, 700);
  assert.deepEqual(JSON.parse(JSON.stringify(bumps)), [{ cash: 500 }, { xp: 700 }]);
  assert.deepEqual(xps, [700]);
});

test('a late result for an older race fills that row, not the newest one', () => {
  const { api, session, bumps } = loadResultsAndHistory();
  api.setHistory([
    { wpm: 100, acc: 98, startedAt: 1000, at: Date.now() - 120000 },
    { wpm: 101, acc: 99, startedAt: 2000, at: Date.now() - 1000 },
  ]);
  session.startedAt = 2000;

  api.applyRaceResult({ place: 4, cash: 80, xp: 90 }, 'server', 1000);

  const [older, newer] = api.getHistory();
  assert.equal(older.place, 4);
  assert.equal(older.cash, 80);
  assert.equal(older.xp, 90);
  assert.equal(newer.place, undefined);
  assert.equal(newer.cash, undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(bumps)), [{ cash: 80 }, { xp: 90 }]);
});

test('a late packet keyed by the site start clock fills its own row', () => {
  const { api, session, bumps } = loadResultsAndHistory();
  api.setHistory([
    { wpm: 100, acc: 98, startedAt: 5000, siteStartStamp: 9000, at: Date.now() - 120000 },
    { wpm: 101, acc: 99, startedAt: 6000, siteStartStamp: 9500, at: Date.now() - 1000 },
  ]);
  session.startedAt = 6000;
  session.siteStartStamp = 9500;

  api.applyRaceResult({ place: 2, cash: 40, xp: 50 }, 'server', 9000);

  const [older, newer] = api.getHistory();
  assert.equal(older.place, 2);
  assert.equal(older.cash, 40);
  assert.equal(newer.place, undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(bumps)), [{ cash: 40 }, { xp: 50 }]);
});

test('a pending official WPM is stamped only on its own race', () => {
  const { api, session } = loadResultsAndHistory();
  session.startedAt = 1000;
  assert.equal(api.applyServerWpm(70, 'k1'), false);

  seedRace(session, 2000);
  assert.equal(api.recordRace(), true);

  const row = api.getHistory()[0];
  assert.equal(row.serverWpm, undefined);
  assert.equal(row.wpm, 100);
});

test('a pending official WPM is stamped on the row of its own race', () => {
  const { api, session } = loadResultsAndHistory();
  session.startedAt = 1000;
  assert.equal(api.applyServerWpm(70, 'k1'), false);

  seedRace(session, 1000);
  assert.equal(api.recordRace(), true);

  const row = api.getHistory()[0];
  assert.equal(row.serverWpm, 70);
  assert.equal(row.wpm, 70);
});

function makeServer() {
  const listeners = [];
  return {
    listeners,
    on(name, fn) {
      if (name === 'update') listeners.push(fn);
    },
    off(name, fn) {
      if (name !== 'update') return;
      const index = listeners.indexOf(fn);
      if (index >= 0) listeners.splice(index, 1);
    },
  };
}

function loadResultsWatcher() {
  let node = null;
  let user = 1;
  const container = {};
  const { api, session } = loadResultsAndHistory({
    document: { getElementById: (id) => (id === 'raceContainer' ? container : null) },
    getFiber: (el) => (el === container && node
      ? { stateNode: node, return: null }
      : null),
    siteUser: () => ({ userID: user }),
  });
  return {
    api,
    session,
    setServer(server) {
      if (!node) node = { props: { user: { userID: user } } };
      node.server = server;
      node.props.user = { userID: user };
    },
    setUser(next) {
      user = next;
      if (node) node.props.user = { userID: next };
    },
  };
}

test('the result handler unsubscribes from the server it was bound to', () => {
  const watcher = loadResultsWatcher();
  const oldServer = makeServer();
  const newServer = makeServer();
  watcher.setServer(oldServer);
  watcher.api.watchRaceResults();
  assert.equal(oldServer.listeners.length, 1);
  const oldHandler = oldServer.listeners[0];

  // The game replaces the server and the heartbeat subscribes the new one.
  watcher.setServer(newServer);
  watcher.api.watchRaceResults();
  assert.equal(newServer.listeners.length, 1);
  assert.equal(oldServer.listeners.length, 0);

  // The old server still emits (its off failed): the old handler fires with a
  // different user. It must detach from its own server and leave the new
  // subscription alone, or the next heartbeat adds a duplicate handler.
  oldServer.listeners.push(oldHandler);
  watcher.setUser(2);
  oldHandler({ racers: [] });

  assert.equal(oldServer.listeners.length, 0);
  assert.equal(newServer.listeners.length, 1);
  watcher.api.watchRaceResults();
  assert.equal(newServer.listeners.length, 1);
});

test('a user change detaches the handler from its own server', () => {
  const watcher = loadResultsWatcher();
  const server = makeServer();
  watcher.setServer(server);
  watcher.api.watchRaceResults();
  assert.equal(server.listeners.length, 1);

  watcher.setUser(2);
  server.listeners[0]({ racers: [] });
  assert.equal(server.listeners.length, 0);

  watcher.api.watchRaceResults();
  assert.equal(server.listeners.length, 1);
});

function resultRacer(startStamp, completeStamp, cash = 500, xp = 700) {
  return {
    userID: 1,
    progress: {
      completeStamp,
      startStamp,
      typed: 350,
      skipped: 0,
      errors: 3,
    },
    rewards: { cashBonuses: { a: cash }, xpBonuses: { b: xp } },
  };
}

test('a late packet from a sampled-clock race does not contaminate an estimated-clock race', () => {
  const watcher = loadResultsWatcher();
  const server = makeServer();
  watcher.setServer(server);
  watcher.api.watchRaceResults();
  assert.equal(server.listeners.length, 1);

  // Race A was recorded with its site clock sampled.
  const raceAStart = 1000000;
  const raceASite = 1000500;
  watcher.api.setHistory([
    { wpm: 100, acc: 98, startedAt: raceAStart, siteStartStamp: raceASite, at: Date.now() - 30000 },
  ]);
  // Race B started through the estimate fallback: no site clock sampled.
  watcher.session.startedAt = 2000000;
  watcher.session.siteStartStamp = 0;

  server.listeners[0]({ racers: [resultRacer(raceASite, raceASite + 60000)] });

  const rowA = watcher.api.getHistory()[0];
  assert.equal(rowA.place, 1);
  assert.equal(rowA.cash, 500);
  assert.equal(rowA.xp, 700);
  assert.equal(rowA.serverWpm, 70);
  const pendingB = watcher.api.takePendingResult(2000000);
  assert.equal(pendingB.result, null);
  assert.equal(pendingB.wpm, null);
});

test('a late packet from an estimated-clock row matches that row by its start clock', () => {
  const watcher = loadResultsWatcher();
  const server = makeServer();
  watcher.setServer(server);
  watcher.api.watchRaceResults();

  // Race A was recorded through the estimate fallback: no site clock on the row.
  watcher.api.setHistory([
    { wpm: 100, acc: 98, startedAt: 1000000, siteStartStamp: 0, at: Date.now() - 30000 },
  ]);
  watcher.session.startedAt = 2000000;
  watcher.session.siteStartStamp = 0;

  server.listeners[0]({ racers: [resultRacer(1000500, 1060500, 300, 400)] });

  const rowA = watcher.api.getHistory()[0];
  assert.equal(rowA.place, 1);
  assert.equal(rowA.cash, 300);
  assert.equal(rowA.xp, 400);
  assert.equal(rowA.serverWpm, 70);
  const pendingB = watcher.api.takePendingResult(2000000);
  assert.equal(pendingB.result, null);
  assert.equal(pendingB.wpm, null);
});

test('a late packet whose row is gone is not queued for the current race', () => {
  const watcher = loadResultsWatcher();
  const server = makeServer();
  watcher.setServer(server);
  watcher.api.watchRaceResults();

  const raceAStart = 1700000000000;
  const raceAFinish = raceAStart + 60000;
  const raceBStart = raceAFinish + 40000;
  watcher.api.setHistory([]);
  watcher.session.startedAt = raceBStart;
  watcher.session.siteStartStamp = 0;

  server.listeners[0]({ racers: [resultRacer(raceAStart, raceAFinish)] });

  // The packet keeps its own key (race A), so it can never be delivered to B.
  const pendingA = watcher.api.takePendingResult(raceAStart);
  assert.equal(pendingA.result && pendingA.result.cash, 500);
  assert.equal(pendingA.wpm, 70);
  const pendingB = watcher.api.takePendingResult(raceBStart);
  assert.equal(pendingB.result, null);
  assert.equal(pendingB.wpm, null);
});

summary('results');
