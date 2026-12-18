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

let savedUpdate = null;
const sandbox = {
  window: {},
  document: {},
  localStorage: {
    getItem: (key) => (key === 'nta:update' ? savedUpdate : null),
    setItem: (key, value) => { if (key === 'nta:update') savedUpdate = value; },
  },
  Date,
};

const cfg = loadFragment(
  '10-config.js',
  ['versionNewer', 'nextLatestVersion', 'mergedUpdateVia', 'updateSeenText',
    'nextCheckText', 'updateDue', 'updateState', 'updateDownloadFor', 'updateViaName'],
  sandbox,
);

test('the release API is the primary source and raw main is the CORS-safe fallback', () => {
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', '..', 'src', '10-config.js'), 'utf8');
  assert.match(source, /UPDATE_API_URL = 'https:\/\/api\.github\.com\/repos\/ezurinho\/nitro-wraith\/releases\/latest'/);
  assert.match(source, /UPDATE_RAW_META_URL = 'https:\/\/raw\.githubusercontent\.com\/ezurinho\/nitro-wraith\/main\/nitro-wraith\.meta\.js'/);
  const api = source.indexOf("readRelease(UPDATE_API_URL, 'github')");
  const raw = source.indexOf("readMeta(UPDATE_RAW_META_URL, 'raw')");
  assert.ok(api > 0 && raw > api, 'API first, raw fallback second');
});

test('each notice source downloads from its own mirror', () => {
  assert.match(cfg.updateDownloadFor({ via: 'github' }), /releases\/latest\/download\/nitro-wraith\.user\.js$/);
  assert.match(cfg.updateDownloadFor({ via: 'raw' }), /raw\.githubusercontent\.com\/ezurinho\/nitro-wraith\/main\/nitro-wraith\.user\.js$/);
  assert.match(cfg.updateDownloadFor({ via: 'gist' }), /gist\.githubusercontent\.com/);
  assert.equal(cfg.updateDownloadFor(null), cfg.updateDownloadFor({ via: 'github' }));
  assert.equal(cfg.updateViaName('github'), 'GitHub');
  assert.equal(cfg.updateViaName('raw'), 'the raw mirror');
  assert.equal(cfg.updateViaName('gist'), 'the Gist mirror');
});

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

test('a kept notice keeps the source that produced it', () => {
  const previous = { latest: '8.14.300', via: 'github' };
  // The Gist answered with a stale version, so the GitHub notice survives.
  assert.equal(cfg.mergedUpdateVia(previous, '8.14.300', 'gist'), 'github');
  // A fresh Gist version is a Gist download, even over an older GitHub notice.
  assert.equal(cfg.mergedUpdateVia(previous, '8.14.301', 'gist'), 'gist');
  // A kept Gist notice stays on the mirror.
  assert.equal(cfg.mergedUpdateVia({ latest: '8.14.300', via: 'gist' }, '8.14.300', 'gist'), 'gist');
  // No previous notice: the check that just ran names the source.
  assert.equal(cfg.mergedUpdateVia(null, '8.14.301', 'github'), 'github');
  assert.equal(cfg.mergedUpdateVia({}, '8.14.300', 'gist'), 'gist');
});

test('a saved check from the future is due instead of blocking every later one', () => {
  const now = Date.now();
  assert.equal(cfg.updateDue(0, now, 300000), true, 'no saved check');
  assert.equal(cfg.updateDue(NaN, now, 300000), true, 'unreadable check');
  assert.equal(cfg.updateDue(now - 60000, now, 300000), false, 'still inside the wait');
  assert.equal(cfg.updateDue(now - 300000, now, 300000), true, 'wait is over');
  assert.equal(cfg.updateDue(now + 24 * 3600000, now, 300000), true, 'clock moved back');
});

test('a future update stamp is named and does not age backwards', () => {
  savedUpdate = JSON.stringify({
    at: Date.now() + 24 * 3600000, status: 200, latest: '9.9.9', via: 'gist',
  });
  const future = cfg.updateState();
  assert.equal(future.future, true);
  assert.equal(future.ageMs, 300000);
  savedUpdate = JSON.stringify({
    at: Date.now() - 60000, status: 200, latest: '9.9.9', via: 'github',
  });
  const recent = cfg.updateState();
  assert.equal(recent.future, false);
  assert.ok(recent.ageMs >= 60000);
});

test('the next check is named as a short wait', () => {
  assert.equal(cfg.nextCheckText(0, 300000), 'next 5 min');
  assert.equal(cfg.nextCheckText(240000, 300000), 'next 1 min');
  assert.equal(cfg.nextCheckText(299000, 300000), 'next <1 min');
  assert.equal(cfg.nextCheckText(300000, 300000), 'due now');
  assert.equal(cfg.nextCheckText(500000, 300000), 'due now');
  assert.equal(cfg.nextCheckText(NaN, 300000), 'next soon');
  assert.equal(cfg.nextCheckText(0, 0), 'next soon');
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
