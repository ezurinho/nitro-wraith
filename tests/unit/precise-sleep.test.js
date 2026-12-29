'use strict';

/*
 * Typing clock tests outside the browser.
 *
 * Each key click waits with a Worker so the cadence does not depend
 * on the page timer queue, which is clamped to ~1/s with a
 * hidden tab. If the Worker fails, the waits already queued have to
 * fall back to the page clock with the time left, not stay until their
 * grace cap: that is 1.5 s extra per key and even worse for the
 * queue timers.
 *
 *   node tests/unit/precise-sleep.test.js
 */

const assert = require('node:assert/strict');
const test = require('node:test');

const { loadFragment } = require('./harness');

function load(WorkerClass) {
  return loadFragment('20-utils.js', ['preciseSleep'], {
    Worker: WorkerClass,
    URL: { createObjectURL: () => 'blob:fake', revokeObjectURL: () => {} },
    Blob: class {},
    setTimeout,
    clearTimeout,
  }).preciseSleep;
}

test('a worker that cannot take the message falls back to the page clock at once', async () => {
  class DeadWorker {
    constructor() {
      this.onmessage = null;
      this.onerror = null;
    }
    postMessage() {
      throw new Error('worker is gone');
    }
    terminate() {}
  }

  const preciseSleep = load(DeadWorker);
  const started = Date.now();
  await preciseSleep(40);
  const took = Date.now() - started;

  // Without the failure, this wait resolved at 40 + 1500 ms of the cap.
  assert.ok(took < 500, `a failed postMessage waited ${took} ms`);
});

test('a worker error settles the wait already in flight', async () => {
  let fake = null;
  class SilentWorker {
    constructor() {
      fake = this;
      this.onmessage = null;
      this.onerror = null;
    }
    postMessage() {}
    terminate() {}
  }

  const preciseSleep = load(SilentWorker);
  const started = Date.now();
  const wait = preciseSleep(60).then(() => Date.now() - started);

  // The Worker dies at 20 ms, with the key still waiting.
  await new Promise((resolve) => setTimeout(resolve, 20));
  fake.onerror();

  const took = await wait;
  // Without settling the wait, the cap resolved it at 60 + 1500 ms.
  assert.ok(took < 500, `an error settled the wait after ${took} ms`);
});

test('a late worker reply after a degradation does not double-run the wait', async () => {
  let fake = null;
  const ids = [];
  class SilentWorker {
    constructor() {
      fake = this;
      this.onmessage = null;
      this.onerror = null;
    }
    postMessage(data) {
      ids.push(data[0]);
    }
    terminate() {}
  }

  const preciseSleep = load(SilentWorker);
  let runs = 0;
  const started = Date.now();
  const waits = [
    preciseSleep(20).then(() => { runs += 1; }),
    preciseSleep(30).then(() => { runs += 1; }),
  ];

  // The clock dies with both waits inside and the cap does not resolve them.
  await new Promise((resolve) => setTimeout(resolve, 10));
  fake.onerror();
  await Promise.all(waits);
  const took = Date.now() - started;
  assert.ok(took < 500, `a dead clock kept two waits ${took} ms`);

  // Late replies from the dead Worker: the wait cannot count twice.
  for (const id of ids) fake.onmessage({ data: id });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(runs, 2);
});
