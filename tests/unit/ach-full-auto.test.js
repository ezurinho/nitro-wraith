'use strict';

/*
 * Round 93 unit checks: achievements full auto (start, play, collect, repeat)
 * and the Gold-locked rows that never carry a claim. The helpers are pure;
 * the DOM scan runs against a tiny fake document so no browser is needed.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const normalize = (text) => (text || '').replace(/\s+/g, ' ').trim().toLowerCase();

const helpers = loadFragment('37-achievements.js', [
  'achievementsGoldLocked',
  'achievementsClaimButton',
  'achievementIdFromNode',
  'achievementsFromDocument',
  'achievementsSummary',
  'achievementsClaimOrder',
  'achAutoPlan',
  'achAutoReturnPath',
  'achAutoLine',
], {
  CONFIG: { achievements: { gapMs: [2500, 6500], minGapMs: 2000, maxPerRun: 5 } },
  normalize,
  jwtClaims: () => ({ sub: 4242 }),
});

const README = fs.readFileSync(path.join(__dirname, '..', '..', 'nitro-wraith.user.js'), 'utf8');
const PKG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf8'));

test('the userscript carries the package version and the full auto code', () => {
  const version = PKG.version.replace(/\./g, '\\.');
  assert.match(PKG.version, /^\d+\.\d+\.\d+$/);
  assert.match(README, new RegExp('// @version\\s+' + version));
  assert.match(README, new RegExp("const VERSION = '" + version + "';"));
  assert.match(README, /function achAutoPlan\(/);
  assert.match(README, /function achAutoTick\(/);
  assert.match(README, /data-field="achAuto"/);
  assert.match(README, /data-toggle="achAuto"/);
  assert.match(README, /ntQueue:achAuto/);
  assert.match(README, /const ACH_RETURN = 'achReturn';/);
});

test('Gold rows are locked and never ready, whatever their link says', () => {
  assert.equal(helpers.achievementsGoldLocked('Requires Nitro Gold Membership To Claim!'), true);
  assert.equal(helpers.achievementsGoldLocked('Upgrade Now To Claim'), true);
  assert.equal(helpers.achievementsGoldLocked('Win 10 races 30,000 cash'), false);
});

function fakeCard(id, text, labels) {
  const controls = labels.map((label) => ({ textContent: label }));
  return {
    textContent: text,
    className: 'achievement-card',
    dataset: { achievementId: id },
    getAttribute: (name) => (name === 'data-achievement-id' ? id : null),
    querySelectorAll: (selector) => (/(button|a|role)/.test(selector) ? controls : []),
  };
}

function fakeDoc(cards) {
  return {
    querySelectorAll: (selector) => (selector === '.achievement-card' ? cards : []),
  };
}

test('scan marks a Gold row locked and keeps a real Claim row ready', () => {
  const doc = fakeDoc([
    fakeCard('g1', 'Win 5 races 0 / 5 Total Races Requires Nitro Gold Membership To Claim! + $30,000', ['Upgrade Now To Claim']),
    fakeCard('r1', 'Win 10 races 10 / 10 Total Races Claim + 250 tokens', ['Claim']),
    fakeCard('l1', 'Win 20 races 3 / 20 Total Races', []),
    fakeCard('c1', 'First race Claimed', ['Claimed']),
  ]);
  const rows = helpers.achievementsFromDocument(doc);
  const byId = Object.fromEntries(rows.map((row) => [row.id, row]));
  assert.equal(byId.g1.state, 'locked');
  assert.equal(byId.g1.gold, true);
  assert.equal(byId.g1.label, '');
  assert.equal(byId.r1.state, 'ready');
  assert.equal(byId.r1.label, 'claim');
  assert.equal(byId.l1.state, 'locked');
  assert.equal(byId.c1.state, 'claimed');
  const sum = helpers.achievementsSummary(rows);
  assert.equal(sum.total, 4);
  assert.equal(sum.claimed, 1);
  assert.equal(sum.left, 1);
  assert.equal(sum.locked, 2);
  const order = helpers.achievementsClaimOrder(rows).map((row) => row.id);
  assert.equal(order.join(','), 'r1');
});

const base = {
  enabled: true,
  armed: true,
  signedIn: true,
  online: true,
  onAchievements: false,
  racing: false,
  between: true,
  claimsThisVisit: 0,
  maxPerRun: 5,
  gapLeft: 0,
  ready: 0,
  nextAt: 0,
  now: 1000000,
  blocked: '',
};

test('full auto visits between races only when a look is due', () => {
  assert.equal(helpers.achAutoPlan(base).action, 'visit');
  assert.equal(helpers.achAutoPlan({ ...base, nextAt: base.now + 4000 }).action, 'wait');
  assert.equal(helpers.achAutoPlan({ ...base, nextAt: base.now + 4000 }).reason, 'next check later');
  assert.equal(helpers.achAutoPlan({ ...base, ready: 2 }).reason, 'rewards waiting');
});

test('full auto never abandons a live race, a break or a missing arm', () => {
  assert.equal(helpers.achAutoPlan({ ...base, racing: true }).action, 'wait');
  assert.equal(helpers.achAutoPlan({ ...base, between: false }).action, 'wait');
  assert.equal(helpers.achAutoPlan({ ...base, between: false }).reason, 'no safe moment between races');
  assert.equal(helpers.achAutoPlan({ ...base, armed: false }).action, 'idle');
  assert.equal(helpers.achAutoPlan({ ...base, signedIn: false }).action, 'idle');
  assert.equal(helpers.achAutoPlan({ ...base, online: false }).action, 'wait');
  assert.equal(helpers.achAutoPlan({ ...base, enabled: false }).action, 'off');
  assert.equal(helpers.achAutoPlan({ ...base, blocked: 'site block' }).action, 'wait');
});

test('on /achievements full auto claims one reward per human gap, then returns', () => {
  const on = { ...base, onAchievements: true, ready: 3 };
  assert.equal(helpers.achAutoPlan(on).action, 'claim');
  assert.equal(helpers.achAutoPlan({ ...on, gapLeft: 3000 }).action, 'wait');
  assert.equal(helpers.achAutoPlan({ ...on, gapLeft: 3000 }).reason, 'human pause after claim');
  assert.equal(helpers.achAutoPlan({ ...on, ready: 0 }).action, 'return');
  assert.equal(helpers.achAutoPlan({ ...on, ready: 0 }).reason, 'nothing left to claim');
  assert.equal(helpers.achAutoPlan({ ...on, claimsThisVisit: 5 }).action, 'return');
  assert.equal(helpers.achAutoPlan({ ...on, claimsThisVisit: 5 }).reason, 'visit claims cap reached');
});

test('return path stays on the site and never points back at achievements or login', () => {
  assert.equal(helpers.achAutoReturnPath('/race', '/garage'), '/race');
  assert.equal(helpers.achAutoReturnPath('/race?x=1', '/garage'), '/race?x=1');
  assert.equal(helpers.achAutoReturnPath('', '/race'), '/race');
  assert.equal(helpers.achAutoReturnPath('/achievements', '/race'), '/race');
  assert.equal(helpers.achAutoReturnPath('/login?next=/race', '/race'), '/race');
  assert.equal(helpers.achAutoReturnPath('https://evil.example/', '/race'), '/race');
  assert.equal(helpers.achAutoReturnPath('//evil.example/', '/race'), '/race');
  assert.equal(helpers.achAutoReturnPath('/garage', null), '/garage');
});

test('full auto line names what it is doing and when it looks again', () => {
  assert.equal(helpers.achAutoLine({ action: 'off' }, 0, 0), 'full auto · off');
  assert.match(helpers.achAutoLine({ action: 'idle', reason: 'bot not armed' }, 0, 0), /^full auto · ready \(bot not armed\)$/);
  assert.equal(helpers.achAutoLine({ action: 'visit' }, 0, 0), 'full auto · going to collect now');
  assert.equal(helpers.achAutoLine({ action: 'claim' }, 0, 0), 'full auto · claiming rewards');
  assert.equal(helpers.achAutoLine({ action: 'return', reason: 'nothing left to claim' }, 0, 0), 'full auto · back to racing (nothing left to claim)');
  assert.equal(helpers.achAutoLine({ action: 'wait', reason: 'next check later' }, 1000000 + 240000, 1000000), 'full auto · next check in 4m');
  assert.equal(helpers.achAutoLine({ action: 'wait', reason: 'race in progress' }, 0, 0), 'full auto · waiting (race in progress)');
});

function linkCard(href, extra = {}) {
  const link = { textContent: 'Claim', getAttribute: (name) => (name === 'href' ? href : null) };
  const controls = [link];
  return {
    textContent: extra.text || 'Win 10 races 10 / 10 Total Races Claim',
    className: extra.className || 'achievement-card',
    dataset: extra.dataset || {},
    getAttribute: (name) => (extra.attrs && extra.attrs[name]) || null,
    querySelector: (selector) => (selector.includes('a[href') ? link : null),
    querySelectorAll: (selector) => (/(button|a|role)/.test(selector) ? controls : []),
  };
}

test('a card id found in the claim link is read the same way by the scan and the button lookup', () => {
  const byLink = linkCard('/achievements/claim/id/123');
  assert.equal(helpers.achievementIdFromNode(byLink), '123');
  assert.equal(helpers.achievementIdFromNode(linkCard('/api/achievements/claim/id/456')), '456');
  assert.equal(helpers.achievementIdFromNode(linkCard('/achievements/77')), '77');
  assert.equal(helpers.achievementIdFromNode(linkCard('/achievements?x=1&id=55')), '55');
  assert.equal(helpers.achievementIdFromNode(linkCard('/garage')), '');
  assert.equal(helpers.achievementIdFromNode(null), '');

  // A data attribute still wins over the link.
  const both = linkCard('/achievements/claim/id/999', { dataset: { achievementId: 'data-1' } });
  assert.equal(helpers.achievementIdFromNode(both), 'data-1');

  const rows = helpers.achievementsFromDocument(fakeDoc([byLink]));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, '123');
  assert.equal(rows[0].state, 'ready');
});

test('the queue button lookup uses the shared id rule for cards without data attributes', () => {
  const queueSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'src', '90-queue.js'), 'utf8');
  assert.match(queueSrc, /function achievementsScanButton\(id\)/);
  assert.match(queueSrc, /const key = achievementIdFromNode\(card\);/);
  assert.match(queueSrc, /\.achievement-card/);
  assert.match(queueSrc, /function achWaitForClaim\(id, timeoutMs\) \{\s*if \(!id\) return Promise\.resolve\(false\);/);
});

summary('achievements full auto');
