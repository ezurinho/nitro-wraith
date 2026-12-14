'use strict';

/*
 * La meta diaria es una frase y un interruptor: las carreras medidas del dia
 * contra el objetivo, apagada cuando no hay meta. El recuento ya lo lleva el
 * resumen del dia (una DQ no llega a `races` y la fecha se reinicia a
 * medianoche); aqui se prueba esa union sin navegador.
 *
 *   npm run test:unit
 */

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

const { goalProgressFor, goalNext } = loadFragment('36-queue-policy.js', ['goalProgressFor', 'goalNext']);

function configSandbox(store) {
  return {
    window: {},
    document: undefined,
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    },
    navigator: { onLine: true },
    location: { href: '', search: '' },
    MutationObserver: class {},
    globalThis: {},
  };
}

test('an off goal paints nothing and keeps the day count', () => {
  const goal = goalProgressFor({ races: 7 }, 0);
  assert.equal(goal.on, false);
  assert.equal(goal.text, '');
  assert.equal(goal.races, 7);
  assert.equal(goal.pct, 0);
});

test('a goal shows races over the target and what is left', () => {
  const goal = goalProgressFor({ races: 12 }, 20);
  assert.equal(goal.on, true);
  assert.equal(goal.text, '12/20 races');
  assert.equal(goal.left, 8);
  assert.equal(goal.done, false);
  assert.equal(goal.pct, 60);
});

test('a reached goal is done and never goes negative', () => {
  const goal = goalProgressFor({ races: 25 }, 20);
  assert.equal(goal.done, true);
  assert.equal(goal.left, 0);
  assert.equal(goal.text, '25/20 races');
  assert.equal(goal.pct, 100);
});

test('the bar percent is whole, capped and zero when the goal is off', () => {
  assert.equal(goalProgressFor({ races: 1 }, 3).pct, 33);
  assert.equal(goalProgressFor({ races: 99 }, 20).pct, 100);
  assert.equal(goalProgressFor({ races: 0 }, 20).pct, 0);
  assert.equal(goalProgressFor({ races: 7 }, 0).pct, 0);
});

test('junk values clamp instead of inventing a goal', () => {
  assert.equal(goalProgressFor(null, -3).on, false);
  assert.equal(goalProgressFor(null, -3).races, 0);
  assert.equal(goalProgressFor({ races: -5 }, 10).races, 0);
  assert.equal(goalProgressFor({ races: 3 }, 10.7).goal, 10);
  assert.equal(goalProgressFor({ races: '9' }, '20').text, '9/20 races');
});

test('the day count rolls over at local midnight', () => {
  const store = new Map();
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const key = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
  store.set('ntQueue:today', JSON.stringify({ date: key, races: 9 }));
  const out = loadFragment('10-config.js', ['todayRead'], configSandbox(store));
  const goal = goalProgressFor(out.todayRead(), 20);
  assert.equal(goal.races, 0, 'yesterday does not count against today');
  assert.equal(goal.text, '0/20 races');
});

test('a click cycles off, 5, 10, 15, 20, 25 and back to off', () => {
  assert.equal(goalNext(0), 5);
  assert.equal(goalNext(5), 10);
  assert.equal(goalNext(10), 15);
  assert.equal(goalNext(15), 20);
  assert.equal(goalNext(20), 25);
  assert.equal(goalNext(25), 0, 'the last step turns the goal off');
  assert.equal(goalNext(12), 15, 'a value between steps jumps forward');
  assert.equal(goalNext(-4), 5, 'junk starts from off');
});

summary('queue goal');
