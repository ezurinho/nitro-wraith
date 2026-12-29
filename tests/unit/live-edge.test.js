'use strict';

// Live edge cases: the site paints only the first three active Daily
// Challenges, the race page has error cards beyond the connection and asset
// notices, and a new account sees the qualifying race cards. The pure helpers
// live in 36-queue-policy.js and 20-utils.js.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const source = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const policy = loadFragment('36-queue-policy.js', [
  'dailyChallengeActive',
  'accuracyChallengeFloor',
  'nitroChallengeRest',
  'winChallengeBoost',
  'sessionChallengeFloor',
]);
const utils = loadFragment('20-utils.js', ['raceErrorKind', 'looksLikeConnectionError', 'qualifyingScreenKind', 'cashGiftModal', 'cashGiftSummary']);
const queueHelpers = loadFragment('85-queue-helpers.js', ['giftApiNext']);

test('dailyChallengeActive keeps the first three live challenges and drops expired ones', () => {
  const now = 1798080000;
  const defs = [
    { challengeID: 1, type: 'semiAccurateRaces', expiration: now + 3600 },
    { challengeID: 2, type: 'placedRaces', expiration: now + 3600 },
    { challengeID: 3, type: 'races', expiration: now + 3600 },
    { challengeID: 4, type: 'accurateRaces', expiration: now + 90000 },
    { challengeID: 5, type: 'nitros', expiration: now + 90000 },
    { challengeID: 6, type: 'racesWithSticker', expiration: now + 90000 },
  ];
  const active = policy.dailyChallengeActive(defs, now);
  assert.equal(active.length, 3);
  assert.deepEqual(active.map((item) => item.challengeID), [1, 2, 3]);
  assert.equal(policy.dailyChallengeActive(defs, now + 4000).length, 3);
  assert.equal(policy.dailyChallengeActive([
    { challengeID: 7, type: 'races', expiration: now - 1 },
    { challengeID: 8, type: 'races', expiration: now },
  ], now).map((item) => item.challengeID).join(','), '8');
  assert.equal(policy.dailyChallengeActive(null, now).length, 0);
  assert.equal(policy.dailyChallengeActive('junk', now).length, 0);
});

test('tomorrow challenges do not drive today assists', () => {
  const now = 1798080000;
  const defs = [
    { challengeID: 1, type: 'semiAccurateRaces', goal: 9, expiration: now + 3600 },
    { challengeID: 2, type: 'placedRaces', goal: 6, expiration: now + 3600 },
    { challengeID: 3, type: 'races', goal: 13, expiration: now + 3600 },
    { challengeID: 4, type: 'accurateRaces', goal: 3, expiration: now + 90000 },
    { challengeID: 5, type: 'nitros', goal: 13, expiration: now + 90000 },
    { challengeID: 6, type: 'racesWithSticker', goal: 10, expiration: now + 90000 },
  ];
  const active = policy.dailyChallengeActive(defs, now).map((item) => ({
    type: item.type, title: item.type, progress: 0, goal: item.goal,
  }));
  assert.equal(policy.accuracyChallengeFloor(active).floor, 96);
  assert.equal(policy.winChallengeBoost(active).kind, 'top3');
  assert.equal(policy.sessionChallengeFloor(active).floor, 0);
  const noNitro = active.concat([{ type: 'winsWithoutNitro', title: 'Win without nitro', progress: 0, goal: 2 }]);
  assert.equal(policy.nitroChallengeRest(noNitro).rest, true);
});

test('raceErrorKind names the live race error cards', () => {
  assert.equal(utils.raceErrorKind('Connection Lost'), 'connection');
  assert.equal(utils.raceErrorKind('Accuracy Too Low Oops, your accuracy is only 61%, which is too low to qualify in a race!'), 'accuracy');
  assert.equal(utils.raceErrorKind('Race Is Full The race you are attempting to join is already full.'), 'full');
  assert.equal(utils.raceErrorKind('Invalid Session Something appears to be wrong with your session.'), 'session');
  assert.equal(utils.raceErrorKind('You Are Not Logged In To race with friends you must first log in.'), 'session');
  assert.equal(utils.raceErrorKind('Cookies Required It appears that your browser has cookies disabled.'), 'cookies');
  assert.equal(utils.raceErrorKind('Unable to Join Race Friends races can only contain a single guest-racer.'), 'join');
  assert.equal(utils.raceErrorKind('Race Host Left The host left the race track before starting the race. If you would like to try joining again, click Race Again below.'), 'join');
  assert.equal(utils.raceErrorKind('Invite-Only Race The host has set the friends race to Invite-Only mode. You must have an invitation to join.'), 'join');
  assert.equal(utils.raceErrorKind('Problem Loading Game Files A required game file failed to load.'), '');
  assert.equal(utils.raceErrorKind(''), '');
  assert.equal(utils.raceErrorKind(null), '');
  assert.equal(utils.looksLikeConnectionError('Connection Lost'), true);
  assert.equal(utils.looksLikeConnectionError('Connection Closed'), true);
});

test('qualifyingScreenKind names the new-account start and result cards', () => {
  assert.equal(utils.qualifyingScreenKind("Let's get a feel for your typing speed Start the Race!"), 'start');
  assert.equal(utils.qualifyingScreenKind('Let’s get a feel for your typing speed Start the Race!'), 'start');
  assert.equal(utils.qualifyingScreenKind('Start the Race!'), 'start');
  assert.equal(utils.qualifyingScreenKind('Start racing other players to earn: Keep Racing Go to Garage'), 'result');
  assert.equal(utils.qualifyingScreenKind('Keep Racing'), '');
  assert.equal(utils.qualifyingScreenKind('Keep racing and try and finish each daily challenge! Close'), '');
  assert.equal(utils.qualifyingScreenKind('Race Again'), '');
  assert.equal(utils.qualifyingScreenKind(''), '');
  assert.equal(utils.qualifyingScreenKind(null), '');
});

test('cashGiftModal names the cash gift card and not the Mystery Box', () => {
  assert.equal(utils.cashGiftModal("You've Got Cash From: Travis A gift of: $15,000 Claim Your Gift"), true);
  assert.equal(utils.cashGiftModal('You’ve Got Cash From: Travis A gift of: $15,000 Claim Your Gift'), true);
  assert.equal(utils.cashGiftModal("You've Got Cash"), true);
  assert.equal(utils.cashGiftModal('You’ve Got Cash'), true);
  assert.equal(utils.cashGiftModal("You've Got Cash From: Travis"), true);
  assert.equal(utils.cashGiftModal('Claim Your Gift'), true);
  assert.equal(utils.cashGiftModal('Daily Reward You Earned $ 1,500! Check back tomorrow for your next Mystery Reward! Close'), false);
  assert.equal(utils.cashGiftModal('Mystery Box opened! You earned 750 cash. Claim'), false);
  assert.equal(utils.cashGiftModal(''), false);
  assert.equal(utils.cashGiftModal(null), false);
});

test('cashGiftSummary names the sender and amount for the panel notice', () => {
  assert.equal(utils.cashGiftSummary([{ amount: 15000, displayName: 'Travis' }]), '$15,000 from Travis');
  assert.equal(utils.cashGiftSummary([{ amount: 15000, username: 'travis' }]), '$15,000 from travis');
  assert.equal(utils.cashGiftSummary([{ amount: 15000, displayName: 'Travis' }, { amount: 5000, displayName: 'Ana' }]), '2 gifts ($20,000)');
  assert.equal(utils.cashGiftSummary([{ amount: 0, displayName: 'Travis' }]), 'cash from Travis');
  assert.equal(utils.cashGiftSummary([{ amount: 0 }, { amount: 0 }]), '2 gifts');
  assert.equal(utils.cashGiftSummary([]), '');
  assert.equal(utils.cashGiftSummary(null), '');
  assert.equal(utils.cashGiftSummary('junk'), '');
});

test('giftApiNext keeps the later of the saved and in-memory deadlines', () => {
  assert.equal(queueHelpers.giftApiNext(0, 0), 0);
  assert.equal(queueHelpers.giftApiNext(5000, 0), 5000);
  assert.equal(queueHelpers.giftApiNext(0, 7000), 7000);
  assert.equal(queueHelpers.giftApiNext(5000, 7000), 7000);
  assert.equal(queueHelpers.giftApiNext(9000, 7000), 9000);
  assert.equal(queueHelpers.giftApiNext('junk', 7000), 7000);
  assert.equal(queueHelpers.giftApiNext(null, undefined), 0);
});

test('the shipped code uses the active challenge window and the race error exits', () => {
  const built = source('nitro-wraith.user.js');
  const pkg = JSON.parse(source('package.json'));
  const version = pkg.version.replace(/\./g, '\\.');
  const challenges = source('src/77-panel-challenges.js');
  const session = source('src/70-session.js');
  const queue = source('src/90-queue.js');
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.match(built, new RegExp('// @version\\s+' + version));
  assert.match(built, new RegExp("const VERSION = '" + version + "';"));
  assert.match(built, /function dailyChallengeActive\(/);
  assert.match(built, /function raceErrorKind\(/);
  assert.match(built, /function qualifyingScreenKind\(/);
  assert.match(built, /function cashGiftModal\(/);
  assert.match(challenges, /const active = dailyChallengeActive\(defs, now\);/);
  assert.match(challenges, /chAllCache = challengeEntries\(active, progress, types\);/);
  assert.match(challenges, /chCache = chAllCache;/);
  assert.match(session, /const raceError = raceErrorKind\(frameText\);/);
  assert.match(session, /const qualifying = qualifyingScreenKind\(frameText\);/);
  assert.match(session, /clickByText\(\['start the race!'\]\)/);
  assert.match(session, /clickByText\(\['keep racing'\]\)/);
  assert.match(session, /clickByText\(\['race again', 'play again', 'next race', 'keep racing'\]\)/);
  assert.match(session, /window\.__ntaDebug\.qualifyingScreen = \(\) => handleBlockingModal\(\);/);
  assert.match(session, /notifyTopNeedLogin\(\);/);
  assert.match(session, /notifyTopNeedGarage\(raceError\);/);
  assert.match(queue, /const raceError = raceErrorKind\(modalBody\);/);
  assert.match(queue, /if \(cashGiftModal\(modalBody\)\) \{/);
  assert.match(queue, /findButton\(\(label\) => label === 'claim your gift'\)/);
  assert.match(queue, /if \(cashGiftModal\(text\)\) continue;/);
  assert.match(queue, /window\.__ntaDebug\.cashGift = \(\) => handleModal\(modalText\(\)\);/);
  assert.match(queue, /window\.__ntaDebug\.cashGiftApi = \(\) => claimGiftByApi\(\);/);
  assert.match(queue, /function claimGiftByApi\(/);
  assert.match(queue, /'\/api\/v2\/players\/receive-cash'/);
  assert.match(queue, /function handleCashGiftApi\(/);
  assert.match(queue, /if \(await handleCashGiftApi\(\)\) return;/);
  assert.match(queue, /cashGiftSummary\(list\)/);
  assert.match(queue, /let giftApiNextMemory = 0;/);
  assert.match(queue, /giftApiNext\(boxStore\.get\(GIFT_API_AT, 0\), giftApiNextMemory\)/);
  assert.match(queue, /giftApiNextMemory = next;/);
  assert.match(source('src/85-queue-helpers.js'), /function giftApiNext\(stored, memory\)/);
  assert.match(source('src/10-config.js'), /apiFallback: true/);
  assert.match(queue, /markStopped\('cookies required; queue stopped', STOP_HOLD_MAX\);/);
  for (const key of ['test', 'test:unit']) {
    assert.ok(String(pkg.scripts[key]).includes('tests/unit/live-edge.test.js'), key);
  }
  assert.ok(String(pkg.scripts.check).includes('npm test'));
});

test('the account read understands the live summary and garage pages', () => {
  const built = source('nitro-wraith.user.js');
  const profile = source('src/30-profile.js');
  const pace = source('src/24-pace.js');
  const boot = source('src/97-boot.js');
  const queue = source('src/90-queue.js');
  const results = source('src/72-results.js');
  assert.match(pace, /function summaryAccountStats\(data\)/);
  assert.match(profile, /const summary = summaryAccountStats\(data\);/);
  assert.match(profile, /\|\| \(summary && summary\.wpm\) \|\| null;/);
  assert.match(profile, /\|\| \(summary && summary\.top\) \|\| null;/);
  assert.match(profile, /\|\| \(summary && summary\.accuracy\) \|\| null;/);
  assert.match(profile, /body && body\.data && body\.data\.logs,/);
  assert.match(profile, /body && body\.logs,/);
  assert.match(profile, /doc\.querySelectorAll\('\.pane-userStat'\)/);
  assert.match(profile, /doc\.querySelectorAll\('\.speedometer-text'\)/);
  assert.match(profile, /const live = harvestLive\(document, 'page:dom'\);/);
  assert.match(boot, /maybeCalibrate\(\);\n      \/\/ Dry-run probe/);
  assert.match(queue, /if \(!hasAccountRead\(\)\) \{\n        clearRaceNow\(\);\n        maybeCalibrate\(\);/);
  assert.match(queue, /Garage: waiting for the account read before opening a race\./);
  assert.match(results, /if \(!hasAccountRead\(\)\) \{\n      if \(!accountWaitLoggedAt/);
  assert.match(results, /notifyTopNeedGarage\('account not read'\)/);
  assert.match(built, /function summaryAccountStats\(data\)/);
  assert.match(built, /Garage: waiting for the account read before opening a race\./);
});

summary('live edge cases');
