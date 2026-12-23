'use strict';

// Event car modal: while an event is on and the account is not driving an
// event car, "Race Now" opens this card instead of the race. It has no close
// button; "Race Without Event Car" closes it and opens the race, and
// "Go to the Shop" is never pressed. The matcher lives in 36-queue-policy.js;
// the queue handles it in handleModal (90-queue.js).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const source = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const policy = loadFragment('36-queue-policy.js', ['isEventCarModal']);

test('the event car modal text is recognized', () => {
  assert.equal(policy.isEventCarModal('Looks like you aren\u2019t using an event car! Head to the shop and buy the B.U.S. to join the event! You\u2019ll score 25 more cash and XP until January 10, 2027. Go to the Shop Race Without Event Car'), true);
  assert.equal(policy.isEventCarModal('Race Without Event Car'), true);
  assert.equal(policy.isEventCarModal('event car'), true);
});

test('other modals and junk are not the event car modal', () => {
  assert.equal(policy.isEventCarModal('Disqualified! You are already in a game.'), false);
  assert.equal(policy.isEventCarModal('There was an error communicating with the race server.'), false);
  assert.equal(policy.isEventCarModal('Currently in a Race'), false);
  assert.equal(policy.isEventCarModal(''), false);
  assert.equal(policy.isEventCarModal(null), false);
  assert.equal(policy.isEventCarModal('junk'), false);
});

test('the shipped code presses Race Without Event Car and never Go to the Shop', () => {
  const queue = source('src/90-queue.js');
  const policySource = source('src/36-queue-policy.js');
  assert.ok(policySource.includes('function isEventCarModal(text)'));
  assert.ok(queue.includes('if (isEventCarModal(modalBody)) {'));
  assert.ok(queue.includes("findButton((label) => label.includes('race without event car'))"));
  assert.ok(queue.includes("queuePress('eventCar', target)"));
  assert.ok(queue.includes('window.__ntaDebug.eventCarModal = () => handleModal(modalText());'));
  const branch = queue.slice(queue.indexOf('if (isEventCarModal(modalBody)) {'), queue.indexOf('if (isEventCarModal(modalBody)) {') + 500);
  assert.ok(!/go to the shop/i.test(branch));
  const live = source('tests/live/run.js');
  assert.ok(live.includes('the event car modal presses Race Without Event Car, never Go to the Shop'));
  const pkg = JSON.parse(source('package.json'));
  assert.ok(String(pkg.scripts.test).includes('tests/unit/event-car-modal.test.js'));
  assert.ok(String(pkg.scripts['test:unit']).includes('tests/unit/event-car-modal.test.js'));
  assert.ok(String(pkg.scripts.check).includes('tests/unit/event-car-modal.test.js'));
  const version = pkg.version.replace(/\./g, '\\.');
  assert.match(source('nitro-wraith.user.js'), new RegExp('// @version\\s+' + version));
  assert.match(source('nitro-wraith.user.js'), /function isEventCarModal\(/);
});

summary('event car modal');
