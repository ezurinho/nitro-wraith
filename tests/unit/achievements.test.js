'use strict';

/*
 * Round 76 unit checks for the achievements rewards helpers (src/37-achievements.js).
 * The helpers are pure: rows in, summary / state / line / claim URLs out.
 */

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

const helpers = loadFragment('37-achievements.js', [
  'achievementsHeaders',
  'achievementStateFromText',
  'achievementsSummary',
  'achievementClaimAccepted',
  'achievementClaimUrls',
  'achievementApiTarget',
  'achievementsLine',
  'achievementsDelay',
  'achievementsStatusText',
], {
  CONFIG: { achievements: { gapMs: [2500, 6500], minGapMs: 2000 } },
  jwtClaims: () => ({ sub: 4242 }),
});

const rows = [
  { id: 'a1', text: 'first race', label: 'claimed', state: 'claimed' },
  { id: 'a2', text: 'ten races', label: 'claim', state: 'ready' },
  { id: 'a3', text: 'hundred races', label: 'locked', state: 'locked' },
  { id: 'a4', text: 'fifty races', label: 'claim', state: 'ready' },
];

test('summary counts claimed, left and locked rows', () => {
  const s = helpers.achievementsSummary(rows);
  assert.equal(s.total, 4);
  assert.equal(s.claimed, 1);
  assert.equal(s.left, 2);
  assert.equal(s.locked, 1);
  assert.equal(JSON.stringify(helpers.achievementsSummary(null)), JSON.stringify({ total: 0, claimed: 0, left: 0, locked: 0 }));
});

test('state text recognizes claimed, locked and ready', () => {
  assert.equal(helpers.achievementStateFromText('Claimed'), 'claimed');
  assert.equal(helpers.achievementStateFromText('Locked'), 'locked');
  assert.equal(helpers.achievementStateFromText('In progress'), 'locked');
  assert.equal(helpers.achievementStateFromText('Claim'), 'ready');
});

test('claim accepted only on a 2xx success or reward body', () => {
  assert.equal(helpers.achievementClaimAccepted({ success: true }, 200), true);
  assert.equal(helpers.achievementClaimAccepted({ data: { reward: true } }, 200), true);
  assert.equal(helpers.achievementClaimAccepted({ success: false }, 200), false);
  assert.equal(helpers.achievementClaimAccepted({ error: 'no' }, 200), false);
  assert.equal(helpers.achievementClaimAccepted({ success: true }, 429), false);
});

test('claim URLs try v2 first by default and legacy first for version 1', () => {
  const urls = helpers.achievementClaimUrls('a2', 2);
  assert.ok(urls[0].startsWith('/api/v2/achievements/claim/'));
  assert.ok(urls.includes('/api/achievements/claim/id/a2'));
  assert.equal(helpers.achievementClaimUrls('a2', 1)[0], '/api/achievements/claim/id/a2');
  assert.equal(helpers.achievementClaimUrls('', 2).length, 0);
  assert.equal(helpers.achievementClaimUrls(null, 2).length, 0);
});

test('api target is the first ready row with an id', () => {
  assert.equal(helpers.achievementApiTarget(rows).id, 'a2');
  assert.equal(helpers.achievementApiTarget([{ id: '', state: 'ready' }]), null);
});

test('line names claimed, left and state', () => {
  assert.equal(
    helpers.achievementsLine(helpers.achievementsSummary(rows), 'ready'),
    'achievements rewards: 1 claimed · 2 left · 1 locked · ready',
  );
});

test('delay stays inside the human gap and the minimum floor', () => {
  const lo = helpers.achievementsDelay(() => 0);
  const hi = helpers.achievementsDelay(() => 1);
  assert.equal(lo, 2500);
  assert.equal(hi, 6500);
  const floor = helpers.achievementsDelay(() => 0, [0, 0]);
  assert.equal(floor, 2000);
});

test('headers add the bearer and the uid when a token exists', () => {
  const withToken = helpers.achievementsHeaders('a.b.c');
  assert.equal(withToken.Authorization, 'Bearer a.b.c');
  assert.equal(withToken['x-uid'], '4242');
  assert.equal(helpers.achievementsHeaders('').Authorization, undefined);
  assert.equal(helpers.achievementsHeaders('').accept, 'application/json, text/plain, */*');
});

test('status text for the panel states', () => {
  assert.equal(helpers.achievementsStatusText({ enabled: false }), 'off');
  assert.equal(helpers.achievementsStatusText({ enabled: true, state: 'running' }), 'claiming');
  assert.equal(helpers.achievementsStatusText({ enabled: true, state: 'empty' }), 'no unclaimed rewards');
  assert.equal(helpers.achievementsStatusText({ enabled: true, state: 'limited', retryMin: 15 }),
    'rate-limited, retry in 15m');
});

summary('achievements');
