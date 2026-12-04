'use strict';

/*
 * Pruebas del reloj de tecleo fuera del navegador.
 *
 * El clic de una tecla espera con un Worker para que la cadencia no dependa
 * de la cola de temporizadores de la pagina, que se clampa a ~1/s con la
 * pestana oculta. Si el Worker falla, las esperas ya encoladas tienen que
 * volver al reloj de la pagina con lo que les falta, no quedarse hasta su
 * tope de gracia: eso es 1,5 s de mas por tecla y peor aun para los
 * temporizadores de la cola.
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

  // Sin la caida, esta espera se resolvia a los 40 + 1500 ms del tope.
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

  // El Worker muere a los 20 ms, con la tecla todavia esperando.
  await new Promise((resolve) => setTimeout(resolve, 20));
  fake.onerror();

  const took = await wait;
  // Sin asentar la espera, el tope la resolvia a los 60 + 1500 ms.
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

  // El reloj muere con las dos esperas dentro y el tope no las resuelve.
  await new Promise((resolve) => setTimeout(resolve, 10));
  fake.onerror();
  await Promise.all(waits);
  const took = Date.now() - started;
  assert.ok(took < 500, `a dead clock kept two waits ${took} ms`);

  // Respuestas tardias del Worker muerto: la espera no puede contar dos veces.
  for (const id of ids) fake.onmessage({ data: id });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(runs, 2);
});
