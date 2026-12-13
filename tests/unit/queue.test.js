'use strict';

/*
 * Pruebas del motor de cola fuera del navegador.
 *
 * Cubren la politica que decide cuando se puede correr y que ensena el garaje:
 * ventana de horas, topes diarios y de sesion, la curva del dia y la
 * maquina de estado del panel pequeno. Se ejecuta el texto real de los
 * fragmentos en un contexto `vm`, asi que un cambio en `src/` que rompa una
 * decision rompe estas pruebas sin abrir Chrome.
 *
 *   npm run test:unit
 */

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

const policy = loadFragment('36-queue-policy.js', [
  'activeWindowAt', 'padHour', 'dailyCapsFor', 'sessionLimitReached',
  'timeLimitLeftFor', 'deriveGarageContext', 'garagePrimaryFor',
  'challengeHeaderText',
]);

const utils = loadFragment('20-utils.js', ['absentValue', 'numberOr', 'sessionLimitsFrom', 'limitMinutesText', 'limitXpText']);
const helpers = loadFragment('85-queue-helpers.js', [
  'shortWait', 'sessionClockText', 'boxRewardText',
], { absentValue: utils.absentValue });

const calendar = loadFragment('35-calendar.js', [
  'dayCurve', 'dayCurveAt', 'localDayKey',
], {
  clamp: (value, min, max) => Math.min(max, Math.max(min, value)),
});

test('session limits read a saved zero and migrate a legacy race cap', () => {
  const config = { raceLimit: 25, timeLimit: 30, xpLimit: 5000 };
  const keys = {
    raceLimit: 'r', timeLimit: 't', xpLimit: 'x',
    dailyRaceLimit: 'dr', dailyXpLimit: 'dx',
  };
  const saved = new Map();
  const disk = {
    get: (key) => (saved.has(key) ? saved.get(key) : null),
    set: (key, value) => saved.set(key, value),
  };
  const limits = utils.sessionLimitsFrom(disk, config, keys);
  assert.equal(limits.raceLimit, 25, 'sin datos cargan el default');
  assert.equal(limits.timeLimit, 30);
  assert.equal(limits.xpLimit, 5000);
  assert.equal(limits.dailyRaceLimit, 0);
  assert.equal(limits.dailyXpLimit, 0);
  saved.set('r', '0');
  saved.set('t', '0');
  saved.set('x', '0');
  assert.equal(utils.sessionLimitsFrom(disk, config, keys).raceLimit, 0, 'un 0 guardado es sin tope');
  assert.equal(utils.sessionLimitsFrom(disk, config, keys).timeLimit, 0);
  saved.set('r', '10');
  const migrated = utils.sessionLimitsFrom(disk, config, keys);
  assert.equal(migrated.raceLimit, 25, 'la preferencia vieja 10 sube a 25');
  assert.equal(saved.get('r'), '25', 'la migracion se guarda de una vez');
});

test('a saved zero limit survives a reload, an empty value does not', () => {
  assert.equal(utils.numberOr('0', 25), 0, 'sin tope guardado no vuelve al default');
  assert.equal(utils.numberOr(0, 25), 0);
  assert.equal(utils.numberOr('', 25), 25);
  assert.equal(utils.numberOr(null, 25), 25);
  assert.equal(utils.numberOr(undefined, 25), 25);
  assert.equal(utils.numberOr('nope', 25), 25);
  assert.equal(utils.numberOr('120', 25), 120);
});


test('limit text says free for a saved zero and formats the rest', () => {
  assert.equal(utils.limitMinutesText(0), 'free');
  assert.equal(utils.limitMinutesText(30), '30m');
  assert.equal(utils.limitMinutesText(120), '2h');
  assert.equal(utils.limitMinutesText(90), '1h 30m');
  assert.equal(utils.limitXpText(0), 'free');
  assert.equal(utils.limitXpText(500), '500');
  assert.equal(utils.limitXpText(5000), '5k');
});


const HOUR = 3600000;
const MINUTE = 60000;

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

/* ------------------------------------------------------------------------- */
/* Ventana de horas activas                                                   */
/* ------------------------------------------------------------------------- */

function at(hour, minute = 0, day = 15) {
  return new Date(2026, 0, day, hour, minute, 0, 0).getTime();
}

test('an off window never blocks and says all day', () => {
  const win = policy.activeWindowAt({ on: false, start: 8, end: 17 }, at(3));
  assert.equal(win.on, false);
  assert.equal(win.open, true);
  assert.equal(win.allDay, true);
  assert.equal(win.msUntilOpen, 0);
  assert.equal(win.msUntilClose, 0);
});

test('start equal to end means the whole day', () => {
  const win = policy.activeWindowAt({ on: true, start: 8, end: 8 }, at(3));
  assert.equal(win.allDay, true);
  assert.equal(win.open, true);
  assert.equal(win.startText, '08:00');
  assert.equal(win.endText, '08:00');
});

test('inside a normal window reports the close countdown', () => {
  const win = policy.activeWindowAt({ on: true, start: 8, end: 17 }, at(10));
  assert.equal(win.open, true);
  assert.equal(win.msUntilClose, 7 * HOUR);
  assert.equal(win.msUntilOpen, 0);
});

test('before a normal window reports the open countdown', () => {
  const win = policy.activeWindowAt({ on: true, start: 8, end: 17 }, at(7, 30));
  assert.equal(win.open, false);
  assert.equal(win.msUntilOpen, 30 * MINUTE);
  assert.equal(win.msUntilClose, 0);
});

test('the end hour closes the window and waits for tomorrow', () => {
  const win = policy.activeWindowAt({ on: true, start: 8, end: 17 }, at(17));
  assert.equal(win.open, false);
  assert.equal(win.msUntilOpen, 15 * HOUR);
});

test('a window crossing midnight opens late and closes early', () => {
  const late = policy.activeWindowAt({ on: true, start: 22, end: 2 }, at(23));
  assert.equal(late.open, true);
  assert.equal(late.allDay, false);
  assert.equal(late.msUntilClose, 3 * HOUR);

  const early = policy.activeWindowAt({ on: true, start: 22, end: 2 }, at(1));
  assert.equal(early.open, true);
  assert.equal(early.msUntilClose, 1 * HOUR);

  const noon = policy.activeWindowAt({ on: true, start: 22, end: 2 }, at(12));
  assert.equal(noon.open, false);
  assert.equal(noon.msUntilOpen, 10 * HOUR);
});

test('hours outside 0..23 are clamped and padded', () => {
  const win = policy.activeWindowAt({ on: true, start: 25, end: -3 }, at(12));
  assert.equal(win.start, 23);
  assert.equal(win.end, 0);
  assert.equal(win.startText, '23:00');
  assert.equal(win.endText, '00:00');
  assert.equal(win.open, false);
  assert.equal(win.msUntilOpen, 11 * HOUR);
});

test('missing settings fall back to an open window', () => {
  const win = policy.activeWindowAt(undefined, at(12));
  assert.equal(win.on, false);
  assert.equal(win.open, true);
  assert.equal(policy.padHour(7), '07:00');
  assert.equal(policy.padHour(0), '00:00');
});

/* ------------------------------------------------------------------------- */
/* Topes diarios y de sesion                                                  */
/* ------------------------------------------------------------------------- */

test('daily caps stay free when both limits are zero', () => {
  const daily = policy.dailyCapsFor({ races: 12, xp: 9000 }, { raceCap: 0, xpCap: 0 });
  assert.equal(daily.raceHit, false);
  assert.equal(daily.xpHit, false);
  assert.equal(daily.warn, false);
  assert.equal(daily.races, 12);
  assert.equal(daily.xp, 9000);
});

test('daily caps hit exactly at the limit and warn at eighty percent', () => {
  const under = policy.dailyCapsFor({ races: 79, xp: 39999 }, { raceCap: 100, xpCap: 50000 });
  assert.equal(under.raceHit, false);
  assert.equal(under.xpHit, false);
  assert.equal(under.warn, false);

  const warning = policy.dailyCapsFor({ races: 80, xp: 0 }, { raceCap: 100, xpCap: 0 });
  assert.equal(warning.warn, true);
  assert.equal(warning.raceHit, false);

  const hit = policy.dailyCapsFor({ races: 100, xp: 50000 }, { raceCap: 100, xpCap: 50000 });
  assert.equal(hit.raceHit, true);
  assert.equal(hit.xpHit, true);
});

test('daily caps coerce garbage and negative counts to zero', () => {
  const daily = policy.dailyCapsFor({ races: -5, xp: 'abc' }, { raceCap: '200', xpCap: undefined });
  assert.equal(daily.races, 0);
  assert.equal(daily.xp, 0);
  assert.equal(daily.raceCap, 200);
  assert.equal(daily.xpCap, 0);
  assert.equal(daily.raceHit, false);
});

test('the session race limit stops at the exact race', () => {
  assert.equal(policy.sessionLimitReached({ races: 9, raceLimit: 10 }, {}), false);
  assert.equal(policy.sessionLimitReached({ races: 10, raceLimit: 10 }, {}), true);
  assert.equal(policy.sessionLimitReached({ races: 50, raceLimit: 0 }, {}), false);
});

test('the time limit only counts from the first race of the tanda', () => {
  const start = at(10);
  assert.equal(policy.sessionLimitReached(
    { timeLimit: 30, tandaStartedAt: start }, {}, start + 29 * MINUTE), false);
  assert.equal(policy.sessionLimitReached(
    { timeLimit: 30, tandaStartedAt: start }, {}, start + 30 * MINUTE), true);
  assert.equal(policy.sessionLimitReached(
    { timeLimit: 30, tandaStartedAt: 0 }, {}, start + 300 * MINUTE), false);
});

test('session xp limit and daily caps both stop the queue', () => {
  assert.equal(policy.sessionLimitReached({ xp: 999, xpLimit: 1000 }, {}), false);
  assert.equal(policy.sessionLimitReached({ xp: 1000, xpLimit: 1000 }, {}), true);
  assert.equal(policy.sessionLimitReached({}, { raceHit: true }), true);
  assert.equal(policy.sessionLimitReached({}, { xpHit: true }), true);
  assert.equal(policy.sessionLimitReached({}, undefined), false);
});

test('time left mirrors the limit math', () => {
  assert.equal(policy.timeLimitLeftFor({ timeLimit: 0, tandaStartedAt: 0 }, at(10)), null);
  assert.equal(policy.timeLimitLeftFor({ timeLimit: 30, tandaStartedAt: 0 }, at(10)), 30 * MINUTE);
  assert.equal(policy.timeLimitLeftFor(
    { timeLimit: 30, tandaStartedAt: at(10) }, at(10) + 10 * MINUTE), 20 * MINUTE);
  assert.equal(policy.timeLimitLeftFor(
    { timeLimit: 30, tandaStartedAt: at(10) }, at(10) + 99 * MINUTE), 0);
});

/* ------------------------------------------------------------------------- */
/* Maquina de estado del garaje                                               */
/* ------------------------------------------------------------------------- */

test('the garage context follows one priority order', () => {
  assert.equal(policy.deriveGarageContext({ social: true, banned: true }).key, 'read');
  assert.equal(policy.deriveGarageContext({ banned: true }).key, 'banned');
  assert.equal(policy.deriveGarageContext({}).key, 'signin');
  assert.equal(policy.deriveGarageContext({ signed: true, offline: true }).key, 'offline');
  assert.equal(policy.deriveGarageContext({ signed: true, activeStop: true, reason: 'limit hit' }).key, 'stopped');
  assert.equal(policy.deriveGarageContext({ signed: true, activeStop: true }).detail, 'Resume when you are ready.');
  assert.equal(policy.deriveGarageContext({ signed: true, banCleared: true }).key, 'cleared');
  assert.equal(policy.deriveGarageContext({ signed: true, hasRetry: true, retryText: '2m' }).detail, 'Retry in 2m.');
  assert.equal(policy.deriveGarageContext({ signed: true, gates: [{ label: 'rest day', leftText: '6h' }] }).detail, 'Clears in 6h.');
  assert.equal(policy.deriveGarageContext({ signed: true, boxReady: true }).key, 'reward');
  assert.equal(policy.deriveGarageContext({ signed: true }).key, 'stopped');
  assert.equal(policy.deriveGarageContext({ signed: true, armed: true }).key, 'ready');
});

test('the Daily Challenges header adds the boosted sticker sends left', () => {
  assert.equal(policy.challengeHeaderText(2, 3, 4), '2/3 · +4');
  assert.equal(policy.challengeHeaderText(2, 3, 0), '2/3');
  assert.equal(policy.challengeHeaderText(2, 3, -2), '2/3');
  assert.equal(policy.challengeHeaderText('2', '3', '1'), '2/3 · +1');
});


test('only an action that can run is highlighted', () => {
  const reward = policy.deriveGarageContext({ signed: true, boxReady: true });
  const stopped = policy.deriveGarageContext({ signed: true });
  const retry = policy.deriveGarageContext({ signed: true, hasRetry: true });
  const ready = policy.deriveGarageContext({ signed: true, armed: true });

  assert.equal(policy.garagePrimaryFor(reward, { box: true }), 'box');
  assert.equal(policy.garagePrimaryFor(reward, {}), '');
  assert.equal(policy.garagePrimaryFor(stopped, { resume: true }), 'resume');
  assert.equal(policy.garagePrimaryFor(retry, { retry: true }), 'retry');
  assert.equal(policy.garagePrimaryFor(ready, { race: true }), 'race');
  assert.equal(policy.garagePrimaryFor(ready, {}), '');
});

/* ------------------------------------------------------------------------- */
/* Calendario: curva diurna y clave del dia                                  */
/* ------------------------------------------------------------------------- */

test('the daily key is stable for the whole date', () => {
  assert.equal(calendar.localDayKey(at(0, 1)), calendar.localDayKey(at(23, 59)));
  assert.equal(calendar.localDayKey(at(10)), '2026-01-15');
});

test('the daytime curve peaks at 13:30 and bottoms at 01:30', () => {
  assert.equal(calendar.dayCurve(13.5), 1);
  assert.equal(calendar.dayCurve(1.5), 0.95);
  const noon = calendar.dayCurve(12);
  assert.ok(noon > 0.95 && noon <= 1, `noon ${noon}`);
  assert.equal(calendar.dayCurve('nope'), calendar.dayCurve(12));
  const fromClock = calendar.dayCurveAt(at(13, 30));
  assert.ok(Math.abs(fromClock - 1) < 0.001, `clock ${fromClock}`);
});

/* ------------------------------------------------------------------------- */
/* Helpers de la cola                                                        */
/* ------------------------------------------------------------------------- */

test('wait text rounds to the unit that reads best', () => {
  assert.equal(helpers.shortWait(10000), 'less than a minute');
  assert.equal(helpers.shortWait(5 * MINUTE), '5 min');
  assert.equal(helpers.shortWait(90 * MINUTE), '2 h');
});

test('the session clock never shows negative or ragged time', () => {
  assert.equal(helpers.sessionClockText(-5000), '0s');
  assert.equal(helpers.sessionClockText(45000), '45s');
  assert.equal(helpers.sessionClockText(5 * MINUTE + 3000), '5m 03s');
  assert.equal(helpers.sessionClockText(2 * HOUR + 5 * MINUTE), '2h 05m');
  assert.equal(helpers.sessionClockText(NaN), '0s');
  assert.equal(helpers.sessionClockText(undefined), '0s');
  assert.equal(helpers.sessionClockText(Infinity), '0s');
});


test('a malformed wait or reward never prints NaN', () => {
  assert.equal(helpers.shortWait(NaN), 'a moment');
  assert.equal(helpers.shortWait(Infinity), 'a moment');
  assert.equal(helpers.shortWait(-Infinity), 'a moment');
  assert.equal(helpers.boxRewardText({ type: 'money' }), 'money reward');
  assert.equal(helpers.boxRewardText({ type: 'nitros', value: ' ' }), 'nitros reward');
  assert.equal(helpers.boxRewardText({ type: 'money', value: 1500 }), '$1,500');
  // The car branch skipped the same rule: a missing id read as "car #undefined".
  assert.equal(helpers.boxRewardText({ type: 'car' }), 'car reward');
  assert.equal(helpers.boxRewardText({ type: 'car', value: ' ' }), 'car reward');
  assert.equal(helpers.boxRewardText({ type: 'car', value: 42 }), 'car #42');
  assert.equal(helpers.boxRewardText({ type: 'car', value: NaN }), 'car reward');
  assert.equal(helpers.shortWait(''), 'a moment');
  assert.equal(helpers.shortWait(null), 'a moment');
  assert.equal(helpers.shortWait('60000'), '1 min');
  assert.equal(helpers.boxRewardText({ type: 'money', value: '1500' }), '$1,500');
  assert.equal(helpers.boxRewardText({ type: 'nitros', value: '2500' }), '2,500 nitros');
});

test('reward text formats the three reward shapes', () => {
  assert.equal(helpers.boxRewardText(null), 'reward received');
  assert.equal(helpers.boxRewardText({ type: 'money', value: 1500 }), '$1,500');
  assert.equal(helpers.boxRewardText({ type: 'nitros', value: 12 }), '12 nitros');
  assert.equal(helpers.boxRewardText({ type: 'car', value: 7 }), 'car #7');
  assert.equal(helpers.boxRewardText({}), 'reward received');
});

/* ------------------------------------------------------------------------- */
/* AFK interlock                                                             */
/* ------------------------------------------------------------------------- */

// Una pestana oculta sin audio confirmado es la forma mas facil de perder una
// carrera por freeze. El interlock viene encendido de fabrica: la carrera oculta
// espera. El keep-alive sigue apagado hasta el clic de AFK, que es el gesto que
// el navegador exige para el AudioContext.
test('AFK farming is armed with the keep-alive interlock on', () => {
  const out = loadFragment('10-config.js', ['CONFIG'], configSandbox(new Map()));
  assert.equal(out.CONFIG.queue.afkRequireKeepAlive, true);
  assert.equal(out.CONFIG.queue.keepAlive, false);
  assert.equal(out.CONFIG.queue.backgroundFarm, false);
});

// Si hace carreras, las hace: mas carreras entre descansos cortos y raros. El
// retardo entre carrera y carrera no se toca; es el ritmo humano.
test('breaks stay short and rare between long race runs', () => {
  const out = loadFragment('10-config.js', ['CONFIG'], configSandbox(new Map()));
  const { breaks, queue } = out.CONFIG;
  assert.equal(breaks.enabled, true);
  assert.deepEqual([...breaks.afterRaces], [18, 30]);
  assert.deepEqual([...breaks.shortMs], [8000, 24000]);
  assert.deepEqual([...breaks.longMs], [45000, 120000]);
  assert.equal(breaks.longChance, 0.05);
  assert.deepEqual([...queue.continueDelayMs], [2400, 5200]);
});

summary('queue policy');
