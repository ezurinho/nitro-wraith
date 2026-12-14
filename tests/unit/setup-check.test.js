'use strict';

/*
 * The setup button must name the cause, not only say "checking". The pure
 * helper is the source of the sentence the panel paints.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const { setupCheckFrom } = loadFragment('75-panel-config.js', ['setupCheckFrom']);

test('a complete setup says all clear with every measured fact', () => {
  const result = setupCheckFrom({
    account: true,
    accountText: '120 avg · 42 races',
    updateOk: true,
    updateText: 'latest 8.14.274',
    afkOk: true,
    afkText: 'visible-only',
    storageOk: true,
    storageText: 'local settings readable',
  });
  assert.equal(result.summary, 'all clear');
  assert.equal(result.failed.length, 0);
  assert.equal(result.passed, 6);
  assert.equal(result.total, 6);
  assert.equal(result.score, '6/6');
  assert.match(result.note, /account 120 avg/);
  assert.match(result.note, /storage local settings readable/);
});

test('a failed setup names each cause and the count', () => {
  const result = setupCheckFrom({
    account: false,
    accountText: 'no data',
    updateOk: false,
    updateText: 'check failed',
    afkOk: false,
    afkText: 'blocked · off',
    storageOk: true,
    storageText: 'local settings readable',
  });
  assert.equal(result.summary, '3 to review');
  assert.equal(result.failed.length, 3);
  assert.equal(result.score, '3/6');
  assert.match(result.note, /account \(no data\)/);
  assert.match(result.note, /update \(check failed\)/);
  assert.match(result.note, /afk \(blocked · off\)/);
  assert.doesNotMatch(result.note, /storage/);
});

test('a storage failure is reported even when the other facts pass', () => {
  const result = setupCheckFrom({
    account: true,
    accountText: '120 avg',
    updateOk: true,
    updateText: 'latest',
    afkOk: true,
    afkText: 'visible-only',
    storageOk: false,
    storageText: 'write blocked',
  });
  assert.equal(result.summary, '1 to review');
  assert.match(result.note, /storage \(write blocked\)/);
});

test('a missing panel and a failed claim are named', () => {
  const result = setupCheckFrom({
    account: true,
    accountText: '120 avg',
    updateOk: true,
    updateText: 'latest',
    afkOk: true,
    afkText: 'visible-only',
    panelOk: false,
    panelText: 'not mounted',
    claimOk: false,
    claimText: 'on · last attempt failed; retry later',
  });
  assert.equal(result.summary, '2 to review');
  assert.match(result.note, /panel \(not mounted\)/);
  assert.match(result.note, /claim \(on · last attempt failed; retry later\)/);
  assert.equal(result.rows.length, 6, 'six setup facts are checked');
  assert.equal(result.score, '4/6');
});

test('the setup strip, the health score and the garage row are wired', () => {
  const root = path.resolve(__dirname, '..', '..');
  const panel = fs.readFileSync(path.join(root, 'src', '83-panel-html.js'), 'utf8');
  const garage = fs.readFileSync(path.join(root, 'src', '89-queue-garage-html.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'src', '79-panel-css.js'), 'utf8');
  assert.match(panel, /class="setup-strip"/);
  assert.match(panel, /data-act="setup-check"/);
  assert.match(panel, /data-field="setupScore"/);
  assert.match(panel, /data-field="setupNote"/);
  assert.match(panel, /data-field="healthScore"/);
  assert.match(garage, /data-f="setupRow"/);
  assert.match(garage, /data-f="setupScore"/);
  assert.match(css, /\.setup-strip/);
  assert.match(css, /\.setup-scoreline/);
  assert.doesNotMatch(css, /linear-gradient|box-shadow/);
});

summary('setup check');
