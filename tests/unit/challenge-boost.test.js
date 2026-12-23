'use strict';

// Daily challenge boost: win / top-3 pace boost and session race limit raise.
// The pure helpers live in 36-queue-policy.js; the race plan, the limit and
// the panel read them.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const source = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const policy = loadFragment('36-queue-policy.js', [
  'winChallengeBoost', 'winBoostWpm', 'sessionChallengeFloor',
  'sessionLimitWithFloor', 'sessionChallengeGap', 'challengeHeaderText',
]);

test('a pending win or top-3 challenge turns the boost on', () => {
  const win = policy.winChallengeBoost([
    { type: 'wins', short: 'Win', title: 'Get 5 Wins', progress: 1, goal: 5 },
  ]);
  assert.equal(win.boost, true);
  assert.equal(win.kind, 'win');
  assert.equal(win.type, 'wins');
  assert.equal(win.reason, 'Get 5 Wins');
  const place = policy.winChallengeBoost([
    { type: 'placedRaces', short: 'Race', title: '5 Races 1st through 3rd Place', progress: 0, goal: 5 },
  ]);
  assert.equal(place.boost, true);
  assert.equal(place.kind, 'top3');
  assert.equal(place.type, 'placedRaces');
  const both = policy.winChallengeBoost([
    { type: 'placedRaces', title: '5 Races 1st through 3rd Place', progress: 0, goal: 5 },
    { type: 'wins', title: 'Get 5 Wins', progress: 0, goal: 5 },
  ]);
  assert.equal(both.kind, 'win');
  const byTitle = policy.winChallengeBoost([
    { type: 'custom', title: 'Get 4 Wins', progress: 0, goal: 4 },
  ]);
  assert.equal(byTitle.kind, 'win');
  const placeTitle = policy.winChallengeBoost([
    { type: 'custom', title: '3 Races 1st through 3rd Place', progress: 0, goal: 3 },
  ]);
  assert.equal(placeTitle.kind, 'top3');
});

test('completed, no-nitro, other and junk lists have no boost', () => {
  assert.equal(policy.winChallengeBoost([
    { type: 'wins', title: 'Get 5 Wins', progress: 5, goal: 5 },
  ]).boost, false);
  assert.equal(policy.winChallengeBoost([
    { type: 'winsWithoutNitro', title: '5 Wins Without Nitros', progress: 0, goal: 5 },
  ]).boost, false);
  assert.equal(policy.winChallengeBoost([
    { type: 'custom', title: '5 Wins Without Nitros', progress: 0, goal: 5 },
  ]).boost, false);
  assert.equal(policy.winChallengeBoost([
    { type: 'races', title: 'Complete 13 Races', progress: 0, goal: 13 },
    { type: 'sessionRaces', title: '13 Session Races', progress: 0, goal: 13 },
    { type: 'nitros', title: 'Use 5 Nitros', progress: 0, goal: 5 },
    { type: 'racesWithSticker', title: '5 Races with a Sticker', progress: 0, goal: 5 },
    { type: 'accurateRaces', title: '3 Races with 98%+ Accuracy', progress: 0, goal: 3 },
  ]).boost, false);
  assert.equal(policy.winChallengeBoost([
    { type: 'wins', title: 'Get 5 Wins', progress: 0, goal: 5 },
  ], false).boost, false);
  assert.equal(policy.winChallengeBoost(null).boost, false);
  assert.equal(policy.winChallengeBoost('junk').boost, false);
  assert.equal(policy.winChallengeBoost([{ type: 'wins', progress: 0, goal: 0 }]).boost, false);
});

test('the boost target is the account ceiling and never slows a race down', () => {
  assert.equal(policy.winBoostWpm(196, 231), 229);
  assert.equal(policy.winBoostWpm(100, 120), 118);
  assert.equal(policy.winBoostWpm(196, 120), 196);
  assert.equal(policy.winBoostWpm(196, 0), 196);
  assert.equal(policy.winBoostWpm(196, 'junk'), 196);
  assert.equal(policy.winBoostWpm(0, 231), 0);
  assert.equal(policy.winBoostWpm('junk', 231), 0);
  assert.equal(policy.winBoostWpm(230, 231), 230);
});

test('a pending session challenge sets the race limit floor', () => {
  const floor = policy.sessionChallengeFloor([
    { type: 'sessionRaces', short: 'Race', title: '13 Session Races', progress: 2, goal: 13 },
  ]);
  assert.equal(floor.floor, 13);
  assert.equal(floor.type, 'sessionRaces');
  assert.equal(floor.reason, '13 Session Races');
  const byTitle = policy.sessionChallengeFloor([
    { type: 'custom', title: '25 Session Races', progress: 0, goal: 25 },
  ]);
  assert.equal(byTitle.floor, 25);
  const both = policy.sessionChallengeFloor([
    { type: 'sessionRaces', title: '13 Session Races', progress: 0, goal: 13 },
    { type: 'custom', title: '20 Session Races', progress: 0, goal: 20 },
  ]);
  assert.equal(both.floor, 20);
});

test('completed, other, disabled and junk session lists have no floor', () => {
  assert.equal(policy.sessionChallengeFloor([
    { type: 'sessionRaces', title: '13 Session Races', progress: 13, goal: 13 },
  ]).floor, 0);
  assert.equal(policy.sessionChallengeFloor([
    { type: 'races', title: 'Complete 13 Races', progress: 0, goal: 13 },
  ]).floor, 0);
  assert.equal(policy.sessionChallengeFloor([
    { type: 'sessionRaces', title: '13 Session Races', progress: 0, goal: 13 },
  ], false).floor, 0);
  assert.equal(policy.sessionChallengeFloor(null).floor, 0);
  assert.equal(policy.sessionChallengeFloor('junk').floor, 0);
  assert.equal(policy.sessionChallengeFloor([{ type: 'sessionRaces', progress: 0, goal: 0 }]).floor, 0);
});

test('the effective limit rises to the floor and a free limit stays free', () => {
  assert.equal(policy.sessionLimitWithFloor(10, 13), 13);
  assert.equal(policy.sessionLimitWithFloor(10, 10), 10);
  assert.equal(policy.sessionLimitWithFloor(25, 13), 25);
  assert.equal(policy.sessionLimitWithFloor(0, 13), 0);
  assert.equal(policy.sessionLimitWithFloor(10, 0), 10);
  assert.equal(policy.sessionLimitWithFloor('junk', 13), 0);
  assert.equal(policy.sessionLimitWithFloor(10, 'junk'), 10);
  assert.equal(policy.sessionChallengeGap([
    { type: 'sessionRaces', title: '13 Session Races', progress: 2, goal: 13 },
  ], 10).needed, 13);
  assert.equal(policy.sessionChallengeGap([
    { type: 'sessionRaces', title: '13 Session Races', progress: 2, goal: 13 },
  ], 13).needed, 0);
});

test('the header adds the win boost chip after the accuracy floor', () => {
  assert.equal(policy.challengeHeaderText(1, 3, 0, false, 0, 'win'), '1/3 · win boost');
  assert.equal(policy.challengeHeaderText(1, 3, 0, false, 0, 'top3'), '1/3 · top 3 boost');
  assert.equal(policy.challengeHeaderText(1, 3, 4, true, 98, 'win'), '1/3 · +4 · no nitro · acc 98%+ · win boost');
  assert.equal(policy.challengeHeaderText(1, 3, 0, false, 0, ''), '1/3');
  assert.equal(policy.challengeHeaderText(1, 3, 0, false, 0, 'junk'), '1/3');
});

test('the shipped code wires the boost into the race plan, the limit and the panel', () => {
  const config = source('src/10-config.js');
  const profile = source('src/30-profile.js');
  const state = source('src/50-state.js');
  const pacing = source('src/60-pacing.js');
  const session = source('src/70-session.js');
  const challenges = source('src/77-panel-challenges.js');
  const limits = source('src/80c0-panel-limits.js');
  const update = source('src/80c1-panel-update.js');
  const queue = source('src/90-queue.js');
  assert.ok(config.includes('winAssist: true'));
  assert.ok(config.includes('sessionAssist: true'));
  assert.ok(profile.includes('function winChallengeBoostNow()'));
  assert.ok(profile.includes('function sessionChallengeFloorNow()'));
  assert.ok(profile.includes('function racePlanBase()'));
  assert.ok(profile.includes('winBoostWpm(planned, CONFIG.wpm.hardCap)'));
  assert.ok(profile.includes('raceWpmAt(racePlanBase(), session.raceWpmDrift)'));
  assert.ok(profile.includes('sessionChallengeFloor(challengeProgressAll(), true).floor'));
  assert.ok(state.includes('function effectiveRaceLimit()'));
  assert.ok(state.includes('raceLimit: effectiveRaceLimit()'));
  assert.ok(state.includes('sessionLimitWithFloor(limit, floor)'));
  assert.ok(state.includes('const limit = effectiveRaceLimit();'));
  assert.ok(pacing.includes('winChallengeBoostNow()'));
  assert.ok(session.includes('target / Math.max(paceCap(), target)'));
  assert.ok(challenges.includes('winChallengeBoost(list, CONFIG.challenges.winAssist !== false)'));
  assert.ok(challenges.includes('sessionChallengeFloor(list, CONFIG.challenges.sessionAssist !== false)'));
  assert.ok(challenges.includes('sessionLimitWithFloor(raceLimit, sessionFloor.floor)'));
  assert.ok(limits.includes('effectiveRaceLimit()'));
  assert.ok(update.includes('effectiveRaceLimit()'));
  assert.ok(queue.includes('winChallengeBoost(challengeList, CONFIG.challenges.winAssist !== false)'));
  assert.ok(queue.includes('sessionChallengeFloor(challengeList, CONFIG.challenges.sessionAssist !== false)'));
  const pkg = JSON.parse(source('package.json'));
  assert.ok(String(pkg.scripts.test).includes('tests/unit/challenge-boost.test.js'));
  assert.ok(String(pkg.scripts['test:unit']).includes('tests/unit/challenge-boost.test.js'));
  assert.ok(String(pkg.scripts.check).includes('tests/unit/challenge-boost.test.js'));
  const version = pkg.version.replace(/\./g, '\\.');
  assert.match(source('nitro-wraith.user.js'), new RegExp('// @version\\s+' + version));
  assert.match(source('nitro-wraith.user.js'), /function winChallengeBoost\(/);
  assert.match(source('nitro-wraith.user.js'), /function winBoostWpm\(/);
  assert.match(source('nitro-wraith.user.js'), /function sessionChallengeFloor\(/);
  assert.match(source('nitro-wraith.user.js'), /function sessionLimitWithFloor\(/);
});

summary('challenge boost');
