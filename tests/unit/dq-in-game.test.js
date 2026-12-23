'use strict';

// The site's "Disqualified! You are already in a game." card (the account is
// in a race somewhere else) is a DQ modal too. The matcher lives in
// 20-utils.js; the frame and the queue exit through the garage.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const source = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const utils = loadFragment('20-utils.js', ['looksDisqualified']);

test('the in-game DQ card is recognized', () => {
  assert.equal(utils.looksDisqualified('Disqualified! You are already in a game.'), true);
  assert.equal(utils.looksDisqualified('Disqualified! You joined a game on Nitro Type. We do not support playing simultaneously on the same account.'), true);
  assert.equal(utils.looksDisqualified('You are already in a game.'), true);
  assert.equal(utils.looksDisqualified('You joined a game on Nitro Math.'), true);
  assert.equal(utils.looksDisqualified('We do not support playing simultaneously on the same account.'), true);
});

test('the existing DQ texts still match', () => {
  assert.equal(utils.looksDisqualified('You have been disqualified due to inactivity.'), true);
  assert.equal(utils.looksDisqualified('Too Many Disqualifications'), true);
  assert.equal(utils.looksDisqualified('Disqualified! Too many errors!'), true);
});

test('the in-race notice and junk are not a DQ', () => {
  assert.equal(utils.looksDisqualified('Currently in a Race'), false);
  assert.equal(utils.looksDisqualified('You are currently engaged in an active race. You must wait a moment until you are disqualified from that race before you can continue.'), false);
  assert.equal(utils.looksDisqualified(''), false);
  assert.equal(utils.looksDisqualified(null), false);
  assert.equal(utils.looksDisqualified('junk'), false);
});

test('the shipped code wires the new matcher and the live check', () => {
  const utilsSource = source('src/20-utils.js');
  assert.ok(utilsSource.includes("t.includes('disqualified!')"));
  assert.ok(utilsSource.includes("t.includes('already in a game')"));
  assert.ok(utilsSource.includes("t.includes('you joined a game on')"));
  assert.ok(utilsSource.includes("t.includes('playing simultaneously on the same account')"));
  const live = source('tests/live/run.js');
  assert.ok(live.includes('the in-game DQ card leaves through the garage, not Race Again'));
  const pkg = JSON.parse(source('package.json'));
  assert.ok(String(pkg.scripts.test).includes('tests/unit/dq-in-game.test.js'));
  assert.ok(String(pkg.scripts['test:unit']).includes('tests/unit/dq-in-game.test.js'));
  assert.ok(String(pkg.scripts.check).includes('tests/unit/dq-in-game.test.js'));
  const version = pkg.version.replace(/\./g, '\\.');
  assert.match(source('nitro-wraith.user.js'), new RegExp('// @version\\s+' + version));
  assert.match(source('nitro-wraith.user.js'), /t\.includes\('already in a game'\)/);
});

summary('dq in game');
