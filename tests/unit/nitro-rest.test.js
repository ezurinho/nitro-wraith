'use strict';

// Daily challenge nitro rest: a pending "without nitro" challenge turns auto
// nitro off until it completes. A pending "use nitro" challenge goes first.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const source = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const policy = loadFragment('36-queue-policy.js', [
  'nitroChallengeRest', 'challengeHeaderText',
]);

test('a pending no-nitro challenge turns auto nitro off', () => {
  const streak = policy.nitroChallengeRest([
    { type: 'consecWithoutNitro', short: 'Race', title: '5 Races in a Row Without Nitro', progress: 2, goal: 5 },
    { type: 'races', short: 'Race', title: 'Complete 13 Races', progress: 3, goal: 13 },
  ]);
  assert.equal(streak.rest, true);
  assert.equal(streak.type, 'consecWithoutNitro');
  assert.equal(streak.reason, '5 Races in a Row Without Nitro');
  const wins = policy.nitroChallengeRest([
    { type: 'winsWithoutNitro', short: 'Win', title: 'Get 3 Wins Without Nitros', progress: 0, goal: 3 },
  ]);
  assert.equal(wins.rest, true);
  const byTitle = policy.nitroChallengeRest([
    { short: 'Win', title: 'Get 2 Wins Without Nitro', progress: 0, goal: 2 },
  ]);
  assert.equal(byTitle.rest, true);
});

test('completed, empty, junk and disabled lists never rest', () => {
  assert.equal(policy.nitroChallengeRest([
    { type: 'consecWithoutNitro', progress: 5, goal: 5 },
  ]).rest, false);
  assert.equal(policy.nitroChallengeRest([]).rest, false);
  assert.equal(policy.nitroChallengeRest(null).rest, false);
  assert.equal(policy.nitroChallengeRest('junk').rest, false);
  assert.equal(policy.nitroChallengeRest([
    { type: 'winsWithoutNitro', progress: 0, goal: 3 },
  ], false).rest, false);
  assert.equal(policy.nitroChallengeRest([
    { type: 'races', progress: 1, goal: 13 },
  ]).rest, false);
  assert.equal(policy.nitroChallengeRest([
    { type: 'consecWithoutNitro', progress: 2, goal: 0 },
  ]).rest, false);
});

test('a pending use-nitro challenge goes before the rest', () => {
  const both = policy.nitroChallengeRest([
    { type: 'nitros', short: 'Nitro', title: 'Use 5 Nitros', progress: 2, goal: 5 },
    { type: 'winsWithoutNitro', short: 'Win', title: 'Get 3 Wins Without Nitros', progress: 0, goal: 3 },
  ]);
  assert.equal(both.rest, false);
  assert.equal(both.type, 'nitros');
  const afterUse = policy.nitroChallengeRest([
    { type: 'nitros', short: 'Nitro', title: 'Use 5 Nitros', progress: 5, goal: 5 },
    { type: 'winsWithoutNitro', short: 'Win', title: 'Get 3 Wins Without Nitros', progress: 0, goal: 3 },
  ]);
  assert.equal(afterUse.rest, true);
});

test('the challenge header names the rest without changing the old text', () => {
  assert.equal(policy.challengeHeaderText(2, 3, 0), '2/3');
  assert.equal(policy.challengeHeaderText(2, 3, 4), '2/3 · +4');
  assert.equal(policy.challengeHeaderText(2, 3, 0, true), '2/3 · no nitro');
  assert.equal(policy.challengeHeaderText(2, 3, 4, true), '2/3 · +4 · no nitro');
  assert.equal(policy.challengeHeaderText(2, 3, 4, false), '2/3 · +4');
});

test('the shipped code wires the nitro rest into pacing and the panel', () => {
  const config = source('src/10-config.js');
  const pacing = source('src/60-pacing.js');
  const challenges = source('src/77-panel-challenges.js');
  const accuracy = source('src/76-panel-accuracy.js');
  assert.ok(config.includes('nitroRest: true'));
  assert.ok(pacing.includes('function nitroRestNow()'));
  assert.ok(pacing.includes('nitroChallengeRest(challengeProgressAll(), true)'));
  assert.ok(pacing.includes('const allowed = CONFIG.useNitro && !rest.rest;'));
  assert.ok(pacing.includes('if (!allowed || !canTry) return false;'));
  assert.ok(challenges.includes("type: String(challenge.type || '')"));
  assert.ok(challenges.includes('nitroChallengeRest(list, CONFIG.challenges.nitroRest !== false)'));
  assert.ok(challenges.includes('Auto nitro rests until'));
  assert.ok(accuracy.includes('nitroRest = () => nitroRestNow()'));
  const pkg = JSON.parse(source('package.json'));
  assert.ok(String(pkg.scripts.test).includes('tests/unit/nitro-rest.test.js'));
  assert.ok(String(pkg.scripts['test:unit']).includes('tests/unit/nitro-rest.test.js'));
  const version = pkg.version.replace(/\./g, '\\.');
  assert.match(source('nitro-wraith.user.js'), new RegExp('// @version\\s+' + version));
  assert.match(source('nitro-wraith.user.js'), /function nitroChallengeRest\(/);
  assert.match(source('nitro-wraith.user.js'), /function nitroRestNow\(/);
});

summary('nitro rest');
