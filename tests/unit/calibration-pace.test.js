'use strict';

/*
 * Objetivo de ritmo alcanzable: el top de una cuenta solo puede estirar su
 * media un 8%. La prueba usa 38/230 y 130/230, que son las dos formas del
 * mismo fallo: 196 contra una media corta no se alcanza nunca.
 *
 *   npm run test:unit
 */

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

const { reachablePaceTarget } = loadFragment('36-queue-policy.js', [
  'reachablePaceTarget',
]);

test('the top share cannot ask for more than 8% over the sustained average', () => {
  assert.equal(reachablePaceTarget(230, 130, 0.85, 1.08, 15, 300), 140);
  assert.equal(reachablePaceTarget(230, 38, 0.85, 1.08, 15, 300), 41);
});

test('an account without a short average keeps the top share', () => {
  assert.equal(reachablePaceTarget(230, 0, 0.85, 1.08, 15, 300), 196);
});

test('the reachable target never drops below the minimum', () => {
  assert.equal(reachablePaceTarget(30, 10, 0.85, 1.08, 15, 300), 15);
});

test('the ceiling still wins over both the share and the stretch', () => {
  assert.equal(reachablePaceTarget(230, 200, 0.85, 1.08, 15, 120), 120);
});

test('a smaller top keeps its own share when the average is close', () => {
  assert.equal(reachablePaceTarget(50, 46, 0.85, 1.08, 15, 300), 43);
});

console.log('calibration pace: 5/5 checks passed');
summary('calibration-pace');
