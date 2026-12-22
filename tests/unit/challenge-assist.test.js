'use strict';

// Daily challenge assist: accuracy floor, session race warning and reward
// left. The pure helpers live in 36-queue-policy.js; the race goal, the panel
// and the garage read them.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const source = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const policy = loadFragment('36-queue-policy.js', [
  'accuracyChallengeFloor', 'accuracyGoalWithFloor', 'sessionChallengeGap',
  'challengeRewardLeft', 'challengeHeaderText',
]);

test('a pending accuracy challenge sets the floor', () => {
  const accurate = policy.accuracyChallengeFloor([
    { type: 'accurateRaces', short: 'Race', title: '3 Races with 98%+ Accuracy', progress: 1, goal: 3 },
  ]);
  assert.equal(accurate.floor, 98);
  assert.equal(accurate.type, 'accurateRaces');
  assert.equal(accurate.reason, '3 Races with 98%+ Accuracy');
  const semi = policy.accuracyChallengeFloor([
    { type: 'semiAccurateRaces', short: 'Race', title: '5 Races with 96%+ Accuracy', progress: 0, goal: 5 },
  ]);
  assert.equal(semi.floor, 96);
  const both = policy.accuracyChallengeFloor([
    { type: 'semiAccurateRaces', title: '5 Races with 96%+ Accuracy', progress: 0, goal: 5 },
    { type: 'accurateRaces', title: '3 Races with 98%+ Accuracy', progress: 0, goal: 3 },
  ]);
  assert.equal(both.floor, 98);
  const byTitle = policy.accuracyChallengeFloor([
    { type: 'custom', title: '4 Races with 97%+ Accuracy', progress: 0, goal: 4 },
  ]);
  assert.equal(byTitle.floor, 97);
});

test('completed, other, disabled and junk lists have no floor', () => {
  assert.equal(policy.accuracyChallengeFloor([
    { type: 'accurateRaces', title: '3 Races with 98%+ Accuracy', progress: 3, goal: 3 },
  ]).floor, 0);
  assert.equal(policy.accuracyChallengeFloor([
    { type: 'races', title: 'Complete 13 Races', progress: 1, goal: 13 },
  ]).floor, 0);
  assert.equal(policy.accuracyChallengeFloor([
    { type: 'custom', title: 'Reach 100% accuracy', progress: 40, goal: 100 },
  ]).floor, 0);
  assert.equal(policy.accuracyChallengeFloor([
    { type: 'accurateRaces', title: '3 Races with 98%+ Accuracy', progress: 0, goal: 3 },
  ], false).floor, 0);
  assert.equal(policy.accuracyChallengeFloor(null).floor, 0);
  assert.equal(policy.accuracyChallengeFloor('junk').floor, 0);
  assert.equal(policy.accuracyChallengeFloor([{ type: 'accurateRaces', progress: 0, goal: 0 }]).floor, 0);
});

test('the floor raises the race goal and wins over the long-race point', () => {
  assert.equal(policy.accuracyGoalWithFloor(94, 98, 93, 100), 98);
  assert.equal(policy.accuracyGoalWithFloor(99, 98, 93, 100), 99);
  assert.equal(policy.accuracyGoalWithFloor(97, 98, 93, 97), 98);
  assert.equal(policy.accuracyGoalWithFloor(94, 0, 93, 100), 94);
  assert.equal(policy.accuracyGoalWithFloor(101, 0, 93, 100), 100);
  assert.equal(policy.accuracyGoalWithFloor(90, 0, 93, 100), 93);
  assert.equal(policy.accuracyGoalWithFloor(94, 200, 93, 100), 100);
  assert.equal(policy.accuracyGoalWithFloor(94, 'junk', 93, 100), 94);
});

test('a session challenge above the session limit names the gap', () => {
  const gap = policy.sessionChallengeGap([
    { type: 'sessionRaces', short: 'Race', title: '13 Session Races', progress: 2, goal: 13 },
  ], 10);
  assert.equal(gap.needed, 13);
  assert.equal(gap.limit, 10);
  assert.equal(gap.reason, '13 Session Races');
  const byTitle = policy.sessionChallengeGap([
    { type: 'custom', title: '25 Session Races', progress: 0, goal: 25 },
  ], 10);
  assert.equal(byTitle.needed, 25);
});

test('no gap without a limit, at the limit, when done or with junk', () => {
  const list = [{ type: 'sessionRaces', title: '13 Session Races', progress: 2, goal: 13 }];
  assert.equal(policy.sessionChallengeGap(list, 0).needed, 0);
  assert.equal(policy.sessionChallengeGap(list, 13).needed, 0);
  assert.equal(policy.sessionChallengeGap(list, 25).needed, 0);
  assert.equal(policy.sessionChallengeGap([
    { type: 'sessionRaces', title: '13 Session Races', progress: 13, goal: 13 },
  ], 10).needed, 0);
  assert.equal(policy.sessionChallengeGap([
    { type: 'races', title: 'Complete 13 Races', progress: 0, goal: 13 },
  ], 10).needed, 0);
  assert.equal(policy.sessionChallengeGap(null, 10).needed, 0);
  assert.equal(policy.sessionChallengeGap('junk', 10).needed, 0);
});

test('pending rewards add up and completed or junk rewards do not', () => {
  assert.equal(policy.challengeRewardLeft([
    { progress: 2, goal: 13, reward: 3200 },
    { progress: 0, goal: 3, reward: 1800 },
    { progress: 13, goal: 13, reward: 3200 },
  ]), 5000);
  assert.equal(policy.challengeRewardLeft([
    { progress: 0, goal: 3 },
    { progress: 0, goal: 3, reward: 'junk' },
    { progress: 0, goal: 3, reward: -50 },
  ]), 0);
  assert.equal(policy.challengeRewardLeft(null), 0);
  assert.equal(policy.challengeRewardLeft('junk'), 0);
});

test('the header adds the accuracy floor after the other chips', () => {
  assert.equal(policy.challengeHeaderText(2, 3, 0, false, 98), '2/3 · acc 98%+');
  assert.equal(policy.challengeHeaderText(2, 3, 4, true, 96), '2/3 · +4 · no nitro · acc 96%+');
  assert.equal(policy.challengeHeaderText(2, 3, 0, false, 0), '2/3');
  assert.equal(policy.challengeHeaderText(2, 3, 0, false, 'junk'), '2/3');
  assert.equal(policy.challengeHeaderText(2, 3, 0, false, 200), '2/3 · acc 100%+');
});

test('the shipped code wires the assist into the goal, the panel and the garage', () => {
  const config = source('src/10-config.js');
  const profile = source('src/30-profile.js');
  const challenges = source('src/77-panel-challenges.js');
  const html = source('src/83-panel-html.js');
  const refs = source('src/80a0-panel-refs.js');
  const css = source('src/79-panel-css.js');
  const queue = source('src/90-queue.js');
  const afk = source('src/78-panel-afk.js');
  assert.ok(config.includes('accuracyAssist: true'));
  assert.ok(profile.includes('function accuracyChallengeFloorNow()'));
  assert.ok(profile.includes('accuracyChallengeFloor(challengeProgressAll(), true).floor'));
  assert.ok(profile.includes('accuracyGoalWithFloor(goal - (long ? 1 : 0), floor, CONFIG.accuracy.min, CONFIG.accuracy.max)'));
  assert.ok(challenges.includes('accuracyChallengeFloor(list, CONFIG.challenges.accuracyAssist !== false)'));
  assert.ok(challenges.includes('sessionChallengeGap(list, raceLimit)'));
  assert.ok(challenges.includes('challengeRewardLeft(list)'));
  assert.ok(challenges.includes('reward: Math.max(0, Math.round(Number(challenge.reward) || 0))'));
  assert.ok(challenges.includes("row.className = 'log-item ch-item'"));
  assert.ok(challenges.includes("notifyUser('Nitro Wraith: daily challenge complete', item.title, `challenge-${item.key}`)"));
  assert.ok(challenges.includes('panel.refs.chNote.hidden = !noteText'));
  assert.ok(html.includes('data-field="chNote"'));
  assert.ok(refs.includes("chNote: pick('[data-field=\"chNote\"]')"));
  assert.ok(css.includes('.log-item.ch-item { grid-template-columns: minmax(0, 1fr) auto; }'));
  assert.ok(queue.includes('accuracyChallengeFloor(challengeList, CONFIG.challenges.accuracyAssist !== false)'));
  assert.ok(queue.includes('sessionChallengeGap(challengeList, session.raceLimit)'));
  assert.ok(afk.includes('daily challenge completions'));
  const pkg = JSON.parse(source('package.json'));
  assert.ok(String(pkg.scripts.test).includes('tests/unit/challenge-assist.test.js'));
  assert.ok(String(pkg.scripts['test:unit']).includes('tests/unit/challenge-assist.test.js'));
  assert.ok(String(pkg.scripts.check).includes('tests/unit/challenge-assist.test.js'));
  const version = pkg.version.replace(/\./g, '\\.');
  assert.match(source('nitro-wraith.user.js'), new RegExp('// @version\\s+' + version));
  assert.match(source('nitro-wraith.user.js'), /function accuracyChallengeFloor\(/);
  assert.match(source('nitro-wraith.user.js'), /function accuracyGoalWithFloor\(/);
  assert.match(source('nitro-wraith.user.js'), /function sessionChallengeGap\(/);
  assert.match(source('nitro-wraith.user.js'), /function challengeRewardLeft\(/);
});

summary('challenge assist');
