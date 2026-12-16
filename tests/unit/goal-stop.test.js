'use strict';

// Round 68: stop at goal. The daily goal is normally only a target. With the opt-in
// switch on, reaching today's measured races closes the day like a daily
// budget hit. The helper, the saved flag and the wiring are checked here.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const { goalProgressFor, goalStopHit } = loadFragment('36-queue-policy.js', [
  'goalProgressFor', 'goalStopHit',
]);

const store = new Map();
const { goalStopValue, goalStopWrite } = loadFragment('85-queue-helpers.js', [
  'goalStopValue', 'goalStopWrite',
], {
  localStorage: {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
  },
  CONFIG: {},
});

function source(file) {
  return fs.readFileSync(path.join(__dirname, '..', '..', file), 'utf8');
}

test('an off switch never stops the day', () => {
  assert.equal(goalStopHit({ races: 25 }, 20, false), false);
  assert.equal(goalStopHit({ races: 25 }, 20, undefined), false);
  assert.equal(goalStopHit({ races: 25 }, 20, 'true'), false);
});

test('with the switch on, the goal stops only once it is reached', () => {
  assert.equal(goalStopHit({ races: 9 }, 10, true), false);
  assert.equal(goalStopHit({ races: 10 }, 10, true), true);
  assert.equal(goalStopHit({ races: 14 }, 10, true), true);
});

test('an off goal does not stop even with the switch on', () => {
  assert.equal(goalStopHit({ races: 25 }, 0, true), false);
  assert.equal(goalStopHit(null, 10, true), false);
  assert.equal(goalStopHit({ races: 25 }, -10, true), false);
});

test('the stop flag is saved as one plain localStorage bit', () => {
  assert.equal(goalStopValue(), false);
  assert.equal(goalStopWrite(true), true);
  assert.equal(store.get('ntQueue:goalStop'), '1');
  assert.equal(goalStopValue(), true);
  assert.equal(goalStopWrite(false), false);
  assert.equal(store.get('ntQueue:goalStop'), '0');
  assert.equal(goalStopValue(), false);
  assert.equal(goalStopWrite('yes'), false);
});

test('the panel switch, the garage row and both limit checks are wired', () => {
  assert.match(source('src/83-panel-html.js'), /data-toggle="goalStop"/);
  assert.match(source('src/83-panel-html.js'), /data-field="goalStop"/);
  assert.match(source('src/80a0-panel-refs.js'), /goalStop: pick\('\[data-field="goalStop"\]'\)/);
  assert.match(source('src/80a0-panel-actions.js'), /chip\.dataset\.toggle === 'goalStop'/);
  assert.match(source('src/50-state.js'), /dailyGoalStopHit/);
  assert.match(source('src/50-state.js'), /daily goal \$\{goal\.goal\} races/);
  assert.match(source('src/90-queue.js'), /event\.shiftKey/);
  assert.match(source('src/85-queue-helpers.js'), /GOAL_STOP_KEY = 'ntQueue:goalStop'/);
  assert.equal(goalProgressFor({ races: 20 }, 20).done, true);
});

summary('goal-stop');
