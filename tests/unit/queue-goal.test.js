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

const { goalProgressFor, goalNext, goalEtaText, goalClockText } = loadFragment(
  '36-queue-policy.js',
  ['goalProgressFor', 'goalNext', 'goalEtaText', 'goalClockText']
);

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

test('a hand-edited Infinity is not a goal or a day count', () => {
  const goal = goalProgressFor({ races: 'Infinity' }, 'Infinity');
  assert.equal(goal.on, false);
  assert.equal(goal.goal, 0);
  assert.equal(goal.races, 0);
  assert.equal(goal.text, '');
  assert.equal(goalNext(Infinity), 5, 'junk starts from off and offers the first step');
  assert.equal(goalEtaText(Infinity, 20), '');
  assert.equal(goalEtaText(4, Infinity), '');
  assert.equal(goalClockText(Infinity, 20), '');
  assert.equal(goalClockText(4, Infinity), '');
});

test('the goal says the clock time it should finish', () => {
  const now = new Date(2026, 0, 2, 15, 0).getTime();
  assert.equal(goalClockText(4, 20, now), 'by 15:12');
  assert.equal(goalClockText(0, 20, now), '');
  assert.equal(goalClockText(4, 0, now), '');
  assert.equal(
    goalClockText(60, 2, new Date(2026, 0, 2, 23, 0).getTime()),
    'by 05:00 on 1/4',
    'a goal that crosses midnight names the day'
  );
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

test('a day with an impossible figure is read as zero, not Infinity', () => {
  // `Number('Infinity') || 0` kept Infinity, and the garage painted
  // "Infinity · NaN wpm" because the average divided it by itself.
  const store = new Map();
  const today = new Date();
  const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  store.set('ntQueue:today', JSON.stringify({
    date: key, races: 'Infinity', sumWpm: 'NaN', xp: 40,
  }));
  const out = loadFragment('10-config.js', ['todayRead'], configSandbox(store));
  const day = out.todayRead();
  assert.equal(day.races, 0);
  assert.equal(day.sumWpm, 0);
  assert.equal(day.xp, 40, 'a real figure next to the corrupt one is kept');
});

test('a corrupt saved goal falls back to the config', () => {
  const store = new Map([['ntQueue:raceGoal', 'Infinity']]);
  const out = loadFragment('85-queue-helpers.js', ['goalValue', 'goalWrite'], {
    CONFIG: { goals: { racesPerDay: 15 } },
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    },
  });
  assert.equal(out.goalValue(), 15);
  assert.equal(out.goalWrite('Infinity'), 0);
});

test('a corrupt day count never becomes Infinity', () => {
  const out = loadFragment('20-utils.js', ['dailyRaceCounts', 'pruneDailyRaces'], {});
  const counts = out.dailyRaceCounts({ '2026-12-13': 'Infinity' }, new Date(2026, 11, 13));
  assert.equal(counts.today, 0);
  assert.equal(counts.week, 0);
  assert.equal(counts.best, 0);
  assert.equal(counts.bestDay, '');
  assert.deepEqual(
    JSON.parse(JSON.stringify(out.pruneDailyRaces({ '2026-12-13': 'Infinity' }))),
    { '2026-12-13': 0 }
  );
});

test('the goal says how long the rest should take at the measured pace', () => {
  assert.equal(goalEtaText(4, 20), '~12 min');
  assert.equal(goalEtaText(2, 4), '~30 min');
  assert.equal(goalEtaText(5, 2), '~2 h 30 min');
  assert.equal(goalEtaText(1, 1), '~1 h');
  assert.equal(goalEtaText(1, 60), '~1 min', 'a fast pace never says zero minutes');
  // Without races left or a measured pace there is no estimate to print.
  assert.equal(goalEtaText(0, 20), '');
  assert.equal(goalEtaText(4, 0), '');
  assert.equal(goalEtaText(4, null), '');
  assert.equal(goalEtaText(-3, 20), '');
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
