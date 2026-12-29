'use strict';

// Achievements live page: the real /achievements cards have no data ids and
// the claim reward card is a transparent modal with no X. The pure helpers
// live in 37-achievements.js; the queue clicks the live card's own button by
// its text key and 30-profile.js closes the reward modal with Close.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const source = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const normalize = (text) => (text || '').replace(/\s+/g, ' ').trim().toLowerCase();

const helpers = loadFragment('37-achievements.js', [
  'achievementStateFromText',
  'achievementsClassState',
  'achievementsGoldLocked',
  'achievementsClaimButton',
  'achievementIdFromNode',
  'achievementKeyFromNode',
  'achievementsFromDocument',
  'achievementsSummary',
  'achievementsClaimOrder',
  'achievementApiTarget',
  'achievementRewardKind',
  'achievementRewardCloseButton',
  'achievementRewardPick',
], {
  CONFIG: { achievements: { gapMs: [2500, 6500], minGapMs: 2000 } },
  normalize,
  jwtClaims: () => ({ sub: 4242 }),
});

function liveControl(text, attrs = {}) {
  return {
    textContent: text,
    attrs,
    getAttribute(name) { return this.attrs[name] === undefined ? null : this.attrs[name]; },
  };
}

function liveCard(className, text, controls = []) {
  return {
    textContent: text,
    className,
    dataset: {},
    getAttribute: () => null,
    querySelector(selector) {
      if (!String(selector).includes('a[href')) return null;
      return controls.find((control) => control.attrs && control.attrs.href) || null;
    },
    querySelectorAll(selector) {
      return /(button|a|role)/.test(selector) ? controls : [];
    },
  };
}

function fakeDoc(cards) {
  return {
    querySelectorAll: (selector) => (selector === '.achievement' ? cards : []),
  };
}

const X_SELECTOR = 'button.modal-close, button[aria-label="Close"], [data-testid="close"]';
const BTN_SELECTOR = 'button, .btn, [role="button"], a';

function fakeEl(label, options = {}) {
  return {
    textContent: label,
    disabled: options.disabled === true,
    attrs: options.attrs || {},
    width: options.width === undefined ? 120 : options.width,
    height: options.height === undefined ? 32 : options.height,
    getAttribute(name) { return this.attrs[name] === undefined ? null : this.attrs[name]; },
    getBoundingClientRect() { return { width: this.width, height: this.height }; },
  };
}

function fakeModal({ className, inner = '', text = '', x = [], buttons = [] }) {
  return {
    className: className || 'modal is-active',
    innerHTML: inner,
    textContent: text,
    querySelectorAll(selector) {
      if (selector === X_SELECTOR) return x;
      if (selector === BTN_SELECTOR) return buttons;
      return [];
    },
  };
}

test('live cards with no data ids get a text key, the right state and the claim label', () => {
  const readyNode = liveCard(
    'achievement achievement--winning is-claimable',
    'First Racer Finish your first race 1 / 1 Total Races + $ 2,500 ★Claim Prize Now!',
    [liveControl('★Claim Prize Now!')],
  );
  const claimedNode = liveCard(
    'achievement achievement--winning is-complete',
    'First Racer Finish your first race ✔ Completed 2 days ago + $ 2,500',
  );
  const progressNode = liveCard(
    'achievement achievement--winning',
    'Ten Races Win 10 races 3 / 10 Total Races + 250 tokens',
  );
  const goldNode = liveCard(
    'achievement achievement--winning achievement--gold is-claimable-noGold',
    'Win 5 races 0 / 5 Total Races Requires Nitro Gold Membership To Claim! + $ 30,000 Upgrade Now To Claim Learn More',
    [liveControl('Upgrade Now To Claim', { href: '/store/gold' }), liveControl('Learn More', { href: '/store/gold' })],
  );
  const rows = helpers.achievementsFromDocument(fakeDoc([readyNode, claimedNode, progressNode, goldNode]));
  assert.equal(rows.length, 4);
  assert.equal(rows[0].id, '');
  assert.match(rows[0].key, /^t:/);
  assert.equal(rows[0].label, '★claim prize now!');
  assert.equal(rows[0].state, 'ready');
  assert.equal(rows[0].gold, false);
  assert.equal(rows[0].key, helpers.achievementKeyFromNode(readyNode));
  assert.equal(rows[1].state, 'claimed');
  assert.equal(rows[2].state, 'locked');
  assert.equal(rows[3].state, 'locked');
  assert.equal(rows[3].gold, true);
  assert.equal(rows[3].label, '');
  const sum = helpers.achievementsSummary(rows);
  assert.equal(sum.total, 4);
  assert.equal(sum.claimed, 1);
  assert.equal(sum.left, 1);
  assert.equal(sum.locked, 2);
  assert.equal(helpers.achievementsClaimOrder(rows).map((row) => row.key).join(','), rows[0].key);
  assert.equal(helpers.achievementApiTarget(rows), null);
});

test('a claimed live card counts as claimed by class or by Completed text', () => {
  assert.equal(helpers.achievementStateFromText('Completed 2 days ago'), 'claimed');
  assert.equal(helpers.achievementStateFromText('Claimed'), 'claimed');
  const byClass = liveCard('achievement achievement--x is-complete', 'First race + 100 cash');
  const byText = liveCard('achievement achievement--x', 'Win 10 races 10 / 10 Completed 5 minutes ago');
  const rows = helpers.achievementsFromDocument(fakeDoc([byClass, byText]));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].state, 'claimed');
  assert.equal(rows[1].state, 'claimed');
  assert.equal(helpers.achievementsSummary(rows).claimed, 2);
  assert.equal(helpers.achievementsSummary(rows).left, 0);
});

test('a description with "still" never marks a ready live card as locked', () => {
  assert.equal(helpers.achievementStateFromText('Checked twice and still on top.'), 'ready');
  assert.equal(helpers.achievementStateFromText('Locked'), 'locked');
  assert.equal(helpers.achievementStateFromText('In progress'), 'locked');
  assert.equal(helpers.achievementsClassState('achievement achievement--season achievement--gold is-claimable'), 'ready');
  assert.equal(helpers.achievementsClassState('achievement achievement--season achievement--gold is-complete'), 'claimed');
  assert.equal(helpers.achievementsClassState('achievement achievement--season achievement--gold is-claimable-noGold'), 'locked');
  assert.equal(helpers.achievementsClassState('achievement achievement--season'), '');
  const readyNode = liveCard(
    'achievement achievement--season achievement--gold is-claimable',
    'Gold Seasonal Checked twice and still on top. Nitro Gold Member + $ 30,000 ★Claim Prize Now!',
    [liveControl('★Claim Prize Now!')],
  );
  const rows = helpers.achievementsFromDocument(fakeDoc([readyNode]));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].state, 'ready');
  assert.equal(rows[0].gold, false);
  assert.equal(rows[0].label, '★claim prize now!');
  assert.equal(helpers.achievementsSummary(rows).left, 1);

  const plainNode = liveCard(
    'achievement achievement--season is-claimable',
    'Season Goal Checked twice and still on top. + 250 tokens ★Claim Prize Now!',
    [liveControl('★Claim Prize Now!')],
  );
  const plainRows = helpers.achievementsFromDocument(fakeDoc([plainNode]));
  assert.equal(plainRows[0].state, 'ready');
  assert.equal(plainRows[0].gold, false);

  const classWins = liveCard(
    'achievement achievement--season is-claimable',
    'Season Goal Still in progress + 250 tokens ★Claim Prize Now!',
    [liveControl('★Claim Prize Now!')],
  );
  assert.equal(helpers.achievementsFromDocument(fakeDoc([classWins]))[0].state, 'ready');

  const classGold = liveCard(
    'achievement achievement--season achievement--gold is-claimable-noGold',
    'Gold Seasonal Checked twice and still on top. + $ 30,000',
  );
  const classGoldRows = helpers.achievementsFromDocument(fakeDoc([classGold]));
  assert.equal(classGoldRows[0].state, 'locked');
  assert.equal(classGoldRows[0].gold, true);
});

test('a Gold member sees Nitro Gold Member and can claim the Gold card', () => {
  assert.equal(helpers.achievementsGoldLocked('Nitro Gold Member'), false);
  assert.equal(helpers.achievementsGoldLocked('Requires Nitro Gold Membership To Claim!'), true);
  assert.equal(helpers.achievementsGoldLocked('Upgrade Now To Claim'), true);
  assert.equal(helpers.achievementsGoldLocked('Win 10 races 30,000 cash'), false);
  const memberNode = liveCard(
    'achievement achievement--winning achievement--gold is-claimable',
    'Win 5 races 5 / 5 Total Races Nitro Gold Member + $ 30,000 ★Claim Prize Now!',
    [liveControl('★Claim Prize Now!')],
  );
  const rows = helpers.achievementsFromDocument(fakeDoc([memberNode]));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].gold, false);
  assert.equal(rows[0].state, 'ready');
  assert.equal(rows[0].label, '★claim prize now!');
});

test('the queue scan button and wait helpers use the shared text key', () => {
  const queue = source('src/90-queue.js');
  assert.match(queue, /function achievementsScanButtonByKey\(key\)/);
  assert.match(queue, /achievementKeyFromNode\(card\) !== String\(key\)/);
  assert.match(queue, /function achWaitForClaimKey\(key, timeoutMs\) \{\s*if \(!key\) return Promise\.resolve\(false\);/);
  assert.match(queue, /achievementsScanButton\(target\.id\) \|\| achievementsScanButtonByKey\(target\.key\)/);
  assert.match(queue, /achWaitForClaimKey\(target\.key, 8000\)/);
  assert.match(queue, /function achievementsScanButton\(id\)/);
  assert.match(queue, /function achWaitForClaim\(id, timeoutMs\) \{\s*if \(!id\) return Promise\.resolve\(false\);/);
});

const CLOSE_CASES = [
  {
    name: 'cash',
    className: 'modal is-active modal--achmoney modal--undefined',
    inner: '<div class="modal-achBox"><div class="modal-achInterior"><p class="tc-ts mbxxs tsi">Nice! You have earned</p>'
      + '<div class="modal-achMoneyEarned">+<span class="as-nitro-cash--prefix">$</span>30,000</div>'
      + '<button type="button" class="btn btn--thin btn--primary">Close</button></div>'
      + '<div class="modal-achBG"><div class="modal-achBGInterior">You now have $ 30,000</div></div></div>',
    text: 'Claimed First Racer Nice! You have earned + $ 30,000 Close',
    buttons: ['Close'],
  },
  {
    name: 'car',
    className: 'modal is-active modal--achcar modal--undefined',
    inner: '<div class="modal-achInterior"><p>Whoa! You have unlocked</p><div class="modal-achCar"></div>'
      + '<div class="h3">Car Name</div><div class="has-btn"><button type="button" class="btn btn--negative btn--thin">Close</button>'
      + '<button class="btn btn--positive">Equip Car</button></div></div>',
    text: 'Whoa! You have unlocked Car Name Close Equip Car',
    buttons: ['Close', 'Equip Car'],
  },
  {
    name: 'title',
    className: 'modal is-active modal--achloot modal--undefined',
    inner: '<p class="tc-ts mbxxs tsi">Awesome! You have unlocked the title</p>'
      + '<div class="modal-achNewTitle"><span class="type-gold">"Title"</span></div>'
      + '<button type="button" class="btn btn--thin btn--negative btn--thin">Close</button>'
      + '<button class="btn btn--positive btn--thin">Equip Title Now</button>',
    text: 'Awesome! You have unlocked the title "Title" Close Equip Title Now',
    buttons: ['Close', 'Equip Title Now'],
  },
  {
    name: 'sticker',
    className: 'modal is-active modal--achloot modal--undefined',
    inner: '<div class="modal-achInterior"><p>Cool! You have earned a new sticker!</p><img class="modal-achSticker">'
      + '<button type="button" class="btn btn--negative btn--thin">Close</button>'
      + '<a href="/garage/customizer/stickers" class="btn btn--positive">Equip Your Sticker</a></div>',
    text: 'Cool! You have earned a new sticker! Sticker Close Equip Your Sticker',
    buttons: ['Close', 'Equip Your Sticker', 'customizer page'],
  },
  {
    name: 'trail',
    className: 'modal is-active modal--achloot modal--undefined',
    inner: '<div class="modal-achInterior"><p>Cool! You have earned a new trail!</p><img class="modal-achSticker">'
      + '<button type="button" class="btn btn--thin btn--negative btn--thin">Close</button>'
      + '<button class="btn btn--positive btn--thin">Equip Trail Now</button></div>',
    text: 'Cool! You have earned a new trail! Trail Close Equip Trail Now',
    buttons: ['Close', 'Equip Trail Now'],
  },
];

test('the achievement reward modal closes with Close and never Equip or Learn More', () => {
  for (const item of CLOSE_CASES) {
    const close = fakeEl('Close');
    const controls = [close].concat(item.buttons.slice(1).map((label) => fakeEl(label, { width: 140 })));
    if (item.name === 'sticker') {
      controls.push(fakeEl('Equip Your Sticker', { attrs: { href: '/garage/customizer/stickers' } }));
      controls.push(fakeEl('customizer page', { attrs: { href: '/garage/customizer' } }));
    }
    const modal = fakeModal({ className: item.className, inner: item.inner, text: item.text, buttons: controls });
    assert.equal(helpers.achievementRewardKind(modal), 'achievement', item.name);
    const pick = helpers.achievementRewardPick(modal);
    assert.ok(pick, item.name);
    assert.equal(pick.button, close, item.name);
    assert.equal(pick.label, 'Close', item.name);
  }
});

test('the reward modal is named by its text and a closed X or Close is the only pick', () => {
  const close = fakeEl('Close');
  const textOnly = fakeModal({
    text: 'Nice! You have earned + $ 30,000 Close',
    buttons: [fakeEl('Equip Car'), close],
  });
  assert.equal(helpers.achievementRewardKind(textOnly), 'achievement');
  assert.equal(helpers.achievementRewardPick(textOnly).button, close);

  const innerOnly = fakeModal({
    inner: '<div class="modal-achInterior"><p>Nice! You have earned</p></div>',
    text: 'Nice! You have earned',
    buttons: [close],
  });
  assert.equal(helpers.achievementRewardKind(innerOnly), 'achievement');

  const x = fakeEl('');
  const withX = fakeModal({
    className: 'modal is-active modal--achcar',
    text: 'Whoa! You have unlocked Car Name Close Equip Car',
    x: [x],
    buttons: [fakeEl('Equip Car'), close],
  });
  const pickX = helpers.achievementRewardPick(withX);
  assert.equal(pickX.button, x);
  assert.equal(pickX.x, true);

  const equipOnly = fakeModal({
    className: 'modal is-active modal--achcar',
    text: 'Whoa! You have unlocked Car Name Equip Car',
    buttons: [fakeEl('Equip Car')],
  });
  assert.equal(helpers.achievementRewardPick(equipOnly), null);
});

test('other modals and cards never match the achievement reward picker', () => {
  const daily = fakeModal({
    className: 'modal is-active daily-challenge-completed-notification',
    inner: '<div class="daily-challenge-completed-notification--cta">Collect</div>',
    text: 'Daily Challenge Complete! You have earned 3,200 XP Collect Continue',
    buttons: [fakeEl('Collect'), fakeEl('Continue'), fakeEl('Close')],
  });
  assert.equal(helpers.achievementRewardKind(daily), null);
  assert.equal(helpers.achievementRewardPick(daily), null);

  const box = fakeModal({
    className: 'modal is-active modal--mysteryBox',
    text: 'Mystery Box You have earned a reward! Open Close',
    buttons: [fakeEl('Open'), fakeEl('Close')],
  });
  assert.equal(helpers.achievementRewardPick(box), null);

  const eventCar = fakeModal({
    className: 'modal is-active modal--event-car',
    text: 'Whoa! You have unlocked the event car Race Without Event Car Go to the Shop',
    buttons: [fakeEl('Race Without Event Car'), fakeEl('Go to the Shop')],
  });
  assert.equal(helpers.achievementRewardPick(eventCar), null);

  const dq = fakeModal({
    className: 'modal is-active modal--raceError modal--s',
    text: 'Disqualified! You have earned a DQ. Close',
    buttons: [fakeEl('Close')],
  });
  assert.equal(helpers.achievementRewardPick(dq), null);

  const season = fakeModal({
    className: 'events--rewards is-visible',
    text: 'You have earned a season reward Close',
    buttons: [fakeEl('Close')],
  });
  assert.equal(helpers.achievementRewardPick(season), null);

  const plain = fakeModal({
    className: 'modal is-active modal--settings',
    text: 'Settings Close',
    buttons: [fakeEl('Close')],
  });
  assert.equal(helpers.achievementRewardPick(plain), null);
  assert.equal(helpers.achievementRewardPick(null), null);
  assert.equal(helpers.achievementRewardPick('junk'), null);
});

test('the shipped code wires the live achievements fix, the reward closer and the version markers', () => {
  const built = source('nitro-wraith.user.js');
  const pkg = JSON.parse(source('package.json'));
  const version = pkg.version.replace(/\./g, '\\.');
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.match(built, new RegExp('// @version\\s+' + version));
  assert.match(built, new RegExp("const VERSION = '" + version + "';"));
  assert.match(built, /function achievementKeyFromNode\(/);
  assert.match(built, /function achievementsScanButtonByKey\(/);
  assert.match(built, /function achWaitForClaimKey\(/);
  assert.match(built, /function achievementRewardKind\(/);
  assert.match(built, /function achievementRewardCloseButton\(/);
  assert.match(built, /function achievementRewardPick\(/);
  assert.match(built, /function closeAchievementReward\(/);
  assert.match(built, /if \(closeAchievementReward\(\)\) return;/);
  assert.match(built, /window\.__ntaDebug\.achievementReward = \(\) => closeAchievementReward\(\);/);
  assert.match(built, /heart\('achievementReward', closeAchievementReward\);/);
  const queue = source('src/90-queue.js');
  assert.ok(queue.indexOf('if (closeRewardPopup()) return;') < queue.indexOf('if (closeAchievementReward()) return;'));
  assert.ok(queue.indexOf('if (closeAchievementReward()) return;') < queue.indexOf('if (closeChallengePopup()) return;'));
  const profile = source('src/30-profile.js');
  assert.ok(profile.includes('if (CONFIG.achievements && CONFIG.achievements.enabled === false) return false;'));
  assert.ok(profile.includes('achievementRewardPick(root)'));
  for (const key of ['test', 'test:unit', 'check']) {
    assert.ok(String(pkg.scripts[key]).includes('tests/unit/achievements-live.test.js'), key);
  }
});

test('the reward modal helper skips tiny, disabled or external Close controls', () => {
  const base = {
    className: 'modal is-active modal--achcar',
    inner: '<div class="modal-achInterior"><p>Whoa! You have unlocked</p></div>',
    text: 'Whoa! You have unlocked Car Name Close Equip Car',
  };
  assert.equal(helpers.achievementRewardPick(fakeModal({
    ...base,
    buttons: [fakeEl('Close', { disabled: true }), fakeEl('Equip Car')],
  })), null);
  assert.equal(helpers.achievementRewardPick(fakeModal({
    ...base,
    buttons: [fakeEl('Close', { width: 0, height: 0 }), fakeEl('Equip Car')],
  })), null);
  assert.equal(helpers.achievementRewardPick(fakeModal({
    ...base,
    buttons: [fakeEl('Close', { attrs: { 'aria-disabled': 'true' } }), fakeEl('Equip Car')],
  })), null);
  assert.equal(helpers.achievementRewardPick(fakeModal({
    ...base,
    buttons: [fakeEl('Close', { attrs: { href: '/garage' } }), fakeEl('Equip Car')],
  })), null);
  const hashClose = fakeEl('Close', { attrs: { href: '#' } });
  assert.equal(helpers.achievementRewardPick(fakeModal({ ...base, buttons: [hashClose] })).button, hashClose);
});

summary('achievements live page');
