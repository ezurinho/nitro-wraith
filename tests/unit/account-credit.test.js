'use strict';

/*
 * El watchdog de acreditacion se retiro: si el bot hace carreras, las hace.
 *
 * Esta prueba vigila las dos mitades de esa decision: el codigo no puede
 * volver, y la parada de 24 h que dejo escrita no puede sobrevivir a la
 * actualizacion y retener la cola por un motivo que ya no existe.
 *
 *   npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const STOP_MARK = 'ntQueue:stoppedAt';
const LAST_STOP = 'ntQueue:lastStop';
const NOTICE = 'ntQueue:notice';

// El codigo, no la prosa: un comentario que explique por que se quito no es una
// reintroduccion, y la prueba no puede convertirse en un veto a documentarlo.
function code(file) {
  return fs.readFileSync(path.join(ROOT, 'src', file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
}

function sandbox(store) {
  return {
    STOP_MARK,
    LAST_STOP,
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    },
  };
}

test('the credit watchdog is gone from the code, not just unwired', () => {
  const profile = code('30-profile.js');
  const config = code('10-config.js');
  assert.ok(!/creditVerdict|noteAccountCredit|readCreditMark|writeCreditMark/.test(profile));
  assert.ok(!/not crediting races/i.test(profile));
  assert.ok(!/creditMinRaces|accountCredit/.test(config));
});

test('a retired credit stop is cleared and a real stop still holds', () => {
  const store = new Map();
  const page = loadFragment('86-queue-page.js', ['stoppedInfo', 'clearRetiredCreditStop'], sandbox(store));
  const now = Date.now();
  const retired = 'account not crediting races (local 6, remote 0)';

  store.set(STOP_MARK, JSON.stringify({ at: now, reason: retired, holdMs: 86400000 }));
  store.set(LAST_STOP, JSON.stringify({ at: now, reason: retired, holdMs: 86400000, clearedAt: 0 }));
  store.set(NOTICE, JSON.stringify({ text: 'Account watchdog: the site stopped crediting races.', at: now }));
  store.set('autoTyperAccountCredit', JSON.stringify({ account: 'a', state: 'stale' }));
  store.set('ntQueue:stopHistory', JSON.stringify([
    { at: now, reason: retired, holdMs: 86400000 },
    { at: now, reason: 'too many disqualifications', holdMs: 900000 },
  ]));

  assert.equal(page.stoppedInfo(), null, 'the retired stop does not hold the queue');
  assert.equal(store.has(STOP_MARK), false, 'and the mark is gone');
  assert.equal(store.has(LAST_STOP), false, 'with its last-stop card');
  assert.equal(store.has(NOTICE), false, 'and its stale notice');
  assert.equal(store.has('autoTyperAccountCredit'), false, 'and its orphan key');
  const history = JSON.parse(store.get('ntQueue:stopHistory'));
  assert.equal(history.length, 1, 'and its seven-day stop history entry');
  assert.equal(history[0].reason, 'too many disqualifications', 'a real DQ entry stays');

  store.set(STOP_MARK, JSON.stringify({ at: now, reason: 'stopped from the garage', holdMs: 600000 }));
  const manual = page.stoppedInfo();
  assert.equal(manual && manual.reason, 'stopped from the garage', 'a real stop still holds');
});

test('the retirement cleanup has one declaration, not two', () => {
  const sources = [code('70-session.js'), code('86-queue-page.js')].join('\n');
  const declarations = sources.match(/function clearRetiredCreditStop\s*\(/g) || [];
  assert.equal(declarations.length, 1, 'exactly one definition survives');
});

summary('account credit');
