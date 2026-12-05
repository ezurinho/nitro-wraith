'use strict';

/*
 * Las reglas de calibracion son puras y viven en `src/24-pace.js`: este banco
 * las prueba sin navegador, con lo que se publica. Si una vuelve a atar el
 * objetivo a la media (el 1.08x de 8.14.152) o pierde el paso del 25%, la
 * suite falla aqui en un segundo en vez de esperar a la suite del navegador.
 */

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

function build(overrides = {}) {
  const CONFIG = {
    wpm: { hardCap: 300, ...(overrides.wpm || {}) },
    calibration: {
      minWpm: 15,
      halfWidth: 6,
      topFloorWpm: 30,
      topHeadroomRatio: 1.15,
      topShare: 0.85,
      maxStepRatio: 1.25,
      recoveryTopMin: 80,
      recoveryTopRatio: 0.48,
      recoveryTopCap: 110,
      recoveryTopJumpRatio: 1.25,
      ...(overrides.calibration || {}),
    },
  };
  const utils = loadFragment('20-utils.js', ['clamp', 'wpmInt']);
  return loadFragment('24-pace.js', [
    'wpmRangeFor',
    'topPaceTarget',
    'recoveryPaceFloor',
    'effectivePaceCenter',
    'climbedCenter',
  ], { CONFIG, ...utils });
}

test('the target follows the account top, not its short average', () => {
  const d = build();
  assert.equal(d.topPaceTarget(230, 90), 196);
  const center = d.effectivePaceCenter({ wpm: 90, currentWpm: 90, bestWpm: 230 });
  assert.equal(center.average, 90);
  assert.equal(center.center, 196);
  assert.equal(center.floor, 110);
  assert.equal(center.top, 196);
});

test('before an account read the 120 fallback ceiling still holds', () => {
  const d = build({ wpm: { hardCap: 120 } });
  assert.equal(d.topPaceTarget(230, 90), 118);
});

test('the average recovery floor only lifts the average', () => {
  const d = build();
  assert.equal(d.recoveryPaceFloor(38, 230), 48);
  assert.equal(d.recoveryPaceFloor(50, 230), 63);
  assert.equal(d.recoveryPaceFloor(100, 230), 110);
  assert.equal(d.recoveryPaceFloor(38, 50), 0);
  assert.equal(d.effectivePaceCenter({ wpm: 38, bestWpm: 230 }).center, 196);
});

test('a beginner account stays around its own top', () => {
  const d = build();
  assert.equal(d.topPaceTarget(50, 43), 43);
  assert.equal(d.effectivePaceCenter({ wpm: 43, bestWpm: 50 }).center, 43);
});

test('a low top with no headroom does not set the target', () => {
  const d = build();
  assert.equal(d.topPaceTarget(230, 220), 0);
  assert.equal(d.effectivePaceCenter({ wpm: 220, bestWpm: 230 }).center, 220);
});

test('one read cannot climb past 25% of the saved center', () => {
  const d = build();
  assert.equal(d.climbedCenter(94, 196, 1.25), 118);
  assert.equal(d.climbedCenter(196, 196, 1.25), 196);
  assert.equal(d.climbedCenter(null, 196, 1.25), 196);
  assert.equal(d.climbedCenter(94, 196, 0), 196);
});

test('a 196 target is stored as a 190-202 range', () => {
  const d = build();
  const range = d.wpmRangeFor(196);
  assert.equal(range.min, 190);
  assert.equal(range.max, 202);
  assert.equal(range.center, 196);
});

summary('calibration pace');
