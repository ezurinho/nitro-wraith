'use strict';

/*
 * waitForRaceStart must not report a race as started when the app on screen is
 * already at the end of its lesson (the results screen still mounted or another
 * copy typed it). Returning true there skipped the session init and entered the
 * typing loop with stale state. It waits briefly for a remount and, if the
 * screen stays finished, closes it through finishRace and waits for the new
 * race before initializing the session.
 *
 *   npm test
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test, summary } = require('./harness');

const SRC = path.join(__dirname, '..', '..', 'src');

function loadSession(overrides = {}) {
  const logs = [];
  const calls = { finishRace: 0, resetRaceState: 0, noteRaceStart: 0, noteKeystroke: 0, press: 0 };
  const session = {
    stopped: false,
    typing: false,
    chars: 0,
    correct: 0,
    errors: 0,
    startedAt: 0,
    endedAt: 0,
    sentKeys: 0,
    acceptedKeys: 0,
    total: 0,
    pos: 0,
    startIndex: 0,
    races: 0,
    ...(overrides.session || {}),
  };
  let app = overrides.app || null;
  const context = {
    window: { addEventListener: () => {} },
    document: {},
    location: { pathname: '/race', origin: 'https://www.nitrotype.com' },
    session,
    CONFIG: {
      maxWaitStartMs: 80,
      pollMs: 1,
      probeMs: 1,
      startLagMaxMs: 10,
      remountGraceMs: 10,
      calibration: { rampRaces: 5 },
      accuracy: { min: 90, max: 98 },
      guard: { standbyRescueMs: 4000 },
      queue: { connectionFreshMs: 1000 },
      ...(overrides.CONFIG || {}),
    },
    log: (message) => { logs.push(String(message)); },
    hasAccountRead: () => true,
    waitWhilePaused: async () => {},
    countdownSticker: () => {},
    connErrorSeenAt: 0,
    typingLockHeld: false,
    lastTypingLockNoteAt: 0,
    standbyActive: () => false,
    releaseTypingLock: () => {},
    acquireTypingLock: async () => true,
    takeTypingTurn: () => {},
    findTypingApp: () => app,
    getContent: (target) => (target && typeof target.content === 'string' ? target.content : ''),
    getIndex: (target) => (target && Number.isFinite(target.index) ? target.index : -1),
    preciseSleep: async (ms) => {
      await new Promise((resolve) => setTimeout(resolve, Math.min(ms, 2)));
      if (overrides.onSleep) overrides.onSleep();
    },
    press: (target, key) => {
      calls.press += 1;
      if (overrides.onPress) return overrides.onPress(target, key);
      target.index += 1;
      return true;
    },
    waitForIndexChange: async (target, before) => target.index !== before,
    findRaceState: () => null,
    clamp: (value, min, max) => Math.min(max, Math.max(min, value)),
    noteRaceStart: () => { calls.noteRaceStart += 1; },
    noteKeystroke: () => { calls.noteKeystroke += 1; },
    rollRaceDrift: () => ({ wpm: 100, accuracy: 95, wpmDrift: 0 }),
    sessionTargetWpm: () => 100,
    accInt: (value) => Math.round(Number(value) || 0),
    finishRace: async (target) => {
      calls.finishRace += 1;
      if (overrides.onFinishRace) return overrides.onFinishRace(target);
      return false;
    },
    resetRaceState: () => {
      calls.resetRaceState += 1;
      session.typing = false;
      session.chars = 0;
      session.correct = 0;
      session.startedAt = 0;
      session.endedAt = 0;
      session.sentKeys = 0;
      session.acceptedKeys = 0;
      session.total = 0;
      session.pos = 0;
      session.startIndex = 0;
    },
  };
  const source = fs.readFileSync(path.join(SRC, '70-session.js'), 'utf8').replace(/\r\n?/g, '\n');
  const api = vm.runInNewContext(`${source}\n;({ waitForRaceStart });`, context, {
    filename: '70-session.js',
  });
  return { api, session, logs, calls, setApp: (next) => { app = next; } };
}

test('an app already at the end of its lesson does not start a race with stale state', async () => {
  const app = { content: 'finished lesson', index: 15 };
  const env = loadSession({ app });

  const started = await env.api.waitForRaceStart(app);

  assert.equal(started, false);
  assert.equal(env.session.typing, false);
  assert.equal(env.session.startedAt, 0);
  assert.equal(env.session.sentKeys, 0);
  assert.equal(env.calls.finishRace, 1);
  assert.equal(env.calls.press, 0);
});

test('a finished screen that opens a new race initializes the session before typing', async () => {
  const app = { content: 'finished lesson', index: 15 };
  const env = loadSession({
    app,
    onFinishRace: (target) => {
      target.content = 'new lesson';
      target.index = 0;
      return true;
    },
  });

  const started = await env.api.waitForRaceStart(app);

  assert.equal(started, true);
  assert.equal(env.calls.finishRace, 1);
  assert.equal(env.calls.resetRaceState, 1);
  assert.equal(env.session.typing, true);
  assert.ok(env.session.startedAt > 0);
  assert.equal(env.session.sentKeys, 1);
  assert.equal(env.session.acceptedKeys, 1);
  assert.equal(env.session.chars, 1);
  assert.equal(env.session.correct, 1);
  assert.equal(env.session.total, 'new lesson'.length);
  assert.equal(env.session.pos, 1);
  assert.equal(env.session.startIndex, 0);
  assert.equal(env.calls.noteRaceStart, 1);
  assert.equal(env.calls.noteKeystroke, 1);
  assert.equal(env.calls.press, 1);
});

test('a finished screen that remounts a new race starts without closing it', async () => {
  const app = { content: 'finished lesson', index: 15 };
  let remounted = false;
  const env = loadSession({
    app,
    onSleep: () => {
      if (!remounted) {
        remounted = true;
        app.content = 'fresh lesson';
        app.index = 0;
      }
    },
  });

  const started = await env.api.waitForRaceStart(app);

  assert.equal(started, true);
  assert.equal(env.calls.finishRace, 0);
  assert.equal(env.session.typing, true);
  assert.ok(env.session.startedAt > 0);
  assert.equal(env.session.sentKeys, 1);
  assert.equal(env.session.startIndex, 0);
  assert.equal(env.session.total, 'fresh lesson'.length);
});

test('a fresh race still initializes the session and starts typing', async () => {
  const app = { content: 'hello', index: 0 };
  const env = loadSession({ app });

  const started = await env.api.waitForRaceStart(app);

  assert.equal(started, true);
  assert.equal(env.session.typing, true);
  assert.equal(env.session.sentKeys, 1);
  assert.equal(env.calls.finishRace, 0);
});

test('a finished screen that stays finished after finishRace is not closed twice', async () => {
  const app = { content: 'finished lesson', index: 15 };
  const env = loadSession({
    app,
    onFinishRace: () => true,
  });

  const started = await env.api.waitForRaceStart(app);

  assert.equal(started, false);
  assert.equal(env.calls.finishRace, 1);
  assert.equal(env.session.typing, false);
  assert.equal(env.session.startedAt, 0);
});

summary('race start');
