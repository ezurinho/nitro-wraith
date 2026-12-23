'use strict';

// Mystery Box reward text and modal: the live garage card says "You Earned
// $ 1,500!" (with a space), "You Earned 1,500 XP!", "You Earned 2,500 Nitros!"
// or "You Earned <car name>", and opens in a loading state before the reward.
// The pure helpers live in 85-queue-helpers.js; 90-queue.js reads the modal.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const source = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const utils = loadFragment('20-utils.js', ['absentValue']);
const helpers = loadFragment('85-queue-helpers.js', [
  'boxRewardText',
  'boxRewardFromText',
  'boxCarName',
  'boxModalLoading',
], { absentValue: utils.absentValue });

test('boxRewardFromText reads the live money text with a space after the dollar sign', () => {
  assert.equal(
    helpers.boxRewardFromText('Daily Reward You Earned $ 1,500! Check back tomorrow for your next Mystery Reward! Close'),
    '$1,500',
  );
  assert.equal(helpers.boxRewardFromText('You Earned $ 30,000!'), '$30,000');
  assert.equal(helpers.boxRewardFromText('You Earned $1,500!'), '$1,500');
});

test('boxRewardFromText reads XP and nitros amounts', () => {
  assert.equal(
    helpers.boxRewardFromText('Daily Reward You Earned 1,500 XP! Check back tomorrow for your next Mystery Reward! Close'),
    '1,500 XP',
  );
  assert.equal(helpers.boxRewardFromText('You Earned 250 XP!'), '250 XP');
  assert.equal(
    helpers.boxRewardFromText('Daily Reward You Earned 2,500 Nitros! Check back tomorrow for your next Mystery Reward! Close'),
    '2,500 nitros',
  );
  assert.equal(helpers.boxRewardFromText('You Earned 12 Nitros!'), '12 nitros');
});

test('boxRewardFromText reads the car name and ignores ad and loading text', () => {
  assert.equal(
    helpers.boxRewardFromText('Daily Reward You Earned Xmaxx Cruiser Check back tomorrow for your next Mystery Reward! Close'),
    'Xmaxx Cruiser',
  );
  assert.equal(
    helpers.boxRewardFromText('You Earned Race Car Check back tomorrow for your next Mystery Reward!'),
    'Race Car',
  );
  assert.equal(helpers.boxRewardFromText('Your daily reward will be ready in a moment! Remove all ads with Nitro Gold!'), '');
  assert.equal(helpers.boxRewardFromText('Your reward is being delivered'), '');
  assert.equal(helpers.boxRewardFromText('Mystery Box opened! You earned 750 cash. Claim'), '');
  assert.equal(helpers.boxRewardFromText("You've Got Cash From: Travis A gift of: $15,000 Claim Your Gift"), '');
  assert.equal(helpers.boxRewardFromText("You've Got Cash $15,000"), '');
  assert.equal(helpers.boxRewardFromText('You’ve Got Cash $15,000'), '');
  assert.equal(helpers.boxRewardFromText(''), '');
  assert.equal(helpers.boxRewardFromText(null), '');
});

test('boxRewardText formats the live experience reward and keeps the other shapes', () => {
  assert.equal(helpers.boxRewardText({ type: 'experience', value: 1500 }), '1,500 XP');
  assert.equal(helpers.boxRewardText({ type: 'experience', value: '2500' }), '2,500 XP');
  assert.equal(helpers.boxRewardText({ type: 'experience' }), 'XP reward');
  assert.equal(helpers.boxRewardText({ type: 'money', value: 1500 }), '$1,500');
  assert.equal(helpers.boxRewardText({ type: 'nitros', value: 12 }), '12 nitros');
  assert.equal(helpers.boxRewardText({ type: 'car', value: 7 }), 'car #7');
  assert.equal(helpers.boxRewardText({}), 'reward received');
});

test('boxRewardText uses the car name from the bootstrap and ignores the problem card', () => {
  const cars = [
    { id: 1, carID: 1, name: 'Corsa Mephisto SS' },
    { id: 7, carID: 7, name: 'Xmaxx Cruiser' },
  ];
  assert.equal(helpers.boxCarName(7, cars), 'Xmaxx Cruiser');
  assert.equal(helpers.boxCarName('1', cars), 'Corsa Mephisto SS');
  assert.equal(helpers.boxCarName(99, cars), '');
  assert.equal(helpers.boxCarName(7, null), '');
  assert.equal(helpers.boxRewardText({ type: 'car', value: 7 }, 'Xmaxx Cruiser'), 'Xmaxx Cruiser');
  assert.equal(helpers.boxRewardText({ type: 'car', value: 7 }, ''), 'car #7');
  assert.equal(
    helpers.boxRewardFromText('There was a problem claiming your mystery box! Please try logging out and back in.'),
    '',
  );
  assert.equal(
    helpers.boxRewardFromText('Your next Mystery Box will be ready in 2 hours. You already checked your Mystery Box!'),
    '',
  );
});

test('boxModalLoading spots the live loading card and not the reward', () => {
  assert.equal(helpers.boxModalLoading('Daily Reward Your reward is being delivered'), true);
  assert.equal(helpers.boxModalLoading('Your daily reward will be ready in a moment!'), true);
  assert.equal(helpers.boxModalLoading('You Earned $ 1,500! Check back tomorrow for your next Mystery Reward!'), false);
  assert.equal(helpers.boxModalLoading(''), false);
  assert.equal(helpers.boxModalLoading(null), false);
});

test('the shipped code wires the box reward parser, the theme class and the loading wait', () => {
  const built = source('nitro-wraith.user.js');
  const pkg = JSON.parse(source('package.json'));
  const version = pkg.version.replace(/\./g, '\\.');
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.match(built, new RegExp('// @version\\s+' + version));
  assert.match(built, new RegExp("const VERSION = '" + version + "';"));
  assert.match(built, /function boxRewardFromText\(/);
  assert.match(built, /function boxCarName\(/);
  assert.match(built, /function boxModalLoading\(/);
  assert.match(built, /return boxRewardFromText\(text\);/);
  assert.match(built, /if \(reward\.type === 'experience'\)/);
  assert.match(built, /modal--mysterybox/);
  assert.match(built, /window\.__ntaDebug\.boxRewardFromText = \(text\) => boxRewardFromText\(text\);/);
  assert.match(built, /boxRewardText\(data, boxCarName\(/);
  assert.match(built, /problem claiming/);
  for (const key of ['test', 'test:unit', 'check']) {
    assert.ok(String(pkg.scripts[key]).includes('tests/unit/box-reward.test.js'), key);
  }
});

test('the mystery box click flow waits for the reward and never counts the loading card', () => {
  const queue = source('src/90-queue.js');
  assert.match(queue, /const finish = \(triesLeft\) => \{/);
  assert.match(queue, /if \(boxModalLoading\(text\)\) \{/);
  assert.match(queue, /if \(triesLeft > 0\) \{/);
  assert.match(queue, /boxTimer = later\(\(\) => finish\(triesLeft - 1\), 900\);/);
  assert.match(queue, /reason: 'modal: reward still loading'/);
  assert.match(queue, /boxTimer = later\(\(\) => finish\(8\), closeDelay\);/);
  assert.match(queue, /const reward = boxRewardFromModal\(\);/);
  assert.match(queue, /const entry = boxRecord\(reward \|\| 'claimed'\);/);
  assert.match(queue, /const themed = list\.find\(\(item\) => \/modal--mysterybox\/\.test\(String\(item\.modal\.className \|\| ''\)\)\);/);
  assert.match(queue, /if \(themed\) return themed\.modal;/);
});

summary('mystery box reward');
