'use strict';

/*
 * A successful update check is the truth about the published version. A higher
 * saved version used to win forever, so a release rollback or a corrected meta
 * left the panel advertising a build that no longer existed. The fallback
 * mirror may lag behind the primary release, so it keeps a higher notice.
 *
 *   npm test
 */

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

const sandbox = {
  window: {},
  document: {},
  localStorage: { getItem: () => null, setItem: () => {} },
};

const cfg = loadFragment(
  '10-config.js',
  ['versionNewer', 'nextLatestVersion', 'updateSeenText'],
  sandbox,
);

test('a primary check replaces a higher stale notice', () => {
  assert.equal(cfg.nextLatestVersion('8.14.300', '8.14.267', 'github', '8.14.266'), '8.14.267');
});

test('a lagging fallback mirror keeps the higher notice', () => {
  assert.equal(cfg.nextLatestVersion('8.14.300', '8.14.267', 'gist', '8.14.266'), '8.14.300');
});

test('a rollback below the installed version clears the notice', () => {
  assert.equal(cfg.nextLatestVersion('8.14.300', '8.14.260', 'github', '8.14.266'), '8.14.260');
});

test('the installed version is stored as current, not as an update', () => {
  assert.equal(cfg.nextLatestVersion('8.14.300', '8.14.266', 'github', '8.14.266'), '8.14.266');
});

test('a first check has no previous notice to keep', () => {
  assert.equal(cfg.nextLatestVersion(null, '8.14.267', 'github', '8.14.266'), '8.14.267');
  assert.equal(cfg.nextLatestVersion(undefined, '', 'github', '8.14.266'), '');
});

test('the badge age is short and never negative', () => {
  assert.equal(cfg.updateSeenText(0), 'just now');
  assert.equal(cfg.updateSeenText(15000), 'just now');
  assert.equal(cfg.updateSeenText(90000), '2 min ago');
  assert.equal(cfg.updateSeenText(45 * 60000), '45 min ago');
  assert.equal(cfg.updateSeenText(3600000), '1 h ago');
  assert.equal(cfg.updateSeenText(NaN), 'just now');
  assert.equal(cfg.updateSeenText(-5), 'just now');
});

summary('update latest');
