'use strict';

// Reward popup: the season, event, achievement and perk reward card opens with
// a primary "Next Reward" button (one per reward) and a "Close" button on the
// last one. The pure helpers live in 36-queue-policy.js; the runtime in
// 30-profile.js presses that primary button and never "Equip ...".

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const source = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const policy = loadFragment('36-queue-policy.js', ['rewardPopupButton', 'takeoverCloseButton']);

function fakeButton(label, className, options = {}) {
  return {
    textContent: label,
    className: className || '',
    disabled: options.disabled === true,
    attrs: options.attrs || {},
    getAttribute(name) { return this.attrs[name] === undefined ? null : this.attrs[name]; },
  };
}

function fakeActions(buttons) {
  return {
    querySelectorAll(selector) {
      return selector === '.btn, button, [role="button"]' ? buttons : [];
    },
  };
}

function fakeReward(buttons) {
  return {
    querySelector(selector) {
      return selector === '.events--rewards--actions' ? fakeActions(buttons) : null;
    },
  };
}

function fakeTakeover(found) {
  return {
    querySelector(selector) {
      return found[selector] || null;
    },
  };
}

test('the primary button is Next Reward or Close and Equip is never chosen', () => {
  const equip = fakeButton('Equip Sticker', 'btn btn--tertiary');
  const next = fakeButton('Next Reward', 'btn btn--primary');
  const pick = policy.rewardPopupButton(fakeReward([equip, next]));
  assert.equal(pick.button, next);
  assert.equal(pick.label, 'Next Reward');
  assert.equal(pick.kind, 'next');
  const close = fakeButton('Close', 'btn btn--primary');
  const done = policy.rewardPopupButton(fakeReward([equip, close]));
  assert.equal(done.button, close);
  assert.equal(done.kind, 'close');
});

test('a disabled primary is skipped and a text button is the fallback', () => {
  const disabled = fakeButton('Next Reward', 'btn btn--primary', { disabled: true });
  const close = fakeButton('Close', 'btn');
  const pick = policy.rewardPopupButton(fakeReward([disabled, close]));
  assert.equal(pick.button, close);
  assert.equal(pick.kind, 'close');
  const aria = fakeButton('Next Reward', 'btn btn--primary', { attrs: { 'aria-disabled': 'true' } });
  assert.equal(policy.rewardPopupButton(fakeReward([aria])), null);
  const equip = fakeButton('Equip Car', 'btn btn--tertiary');
  const cont = fakeButton('Continue', 'btn');
  assert.equal(policy.rewardPopupButton(fakeReward([equip, cont])).kind, 'close');
  assert.equal(policy.rewardPopupButton(fakeReward([equip])), null);
});

test('a card without actions or with junk input has no button', () => {
  assert.equal(policy.rewardPopupButton(null), null);
  assert.equal(policy.rewardPopupButton('junk'), null);
  assert.equal(policy.rewardPopupButton({}), null);
  assert.equal(policy.rewardPopupButton({ querySelector: () => null }), null);
  assert.equal(policy.rewardPopupButton({ querySelector: () => ({ querySelectorAll: () => [] }) }), null);
});

test('the takeover close control is found and disabled ones are skipped', () => {
  const close = fakeButton('', 'close');
  assert.equal(policy.takeoverCloseButton(fakeTakeover({ '[data-testid="close"]': close })), close);
  const aria = fakeButton('', 'x', { attrs: { 'aria-label': 'Close' } });
  assert.equal(policy.takeoverCloseButton(fakeTakeover({ 'button[aria-label="Close"]': aria })), aria);
  const disabled = fakeButton('', 'close', { disabled: true });
  assert.equal(policy.takeoverCloseButton(fakeTakeover({ 'button[class*="close"]': disabled })), null);
  assert.equal(policy.takeoverCloseButton(null), null);
  assert.equal(policy.takeoverCloseButton('junk'), null);
});

test('the shipped code wires the reward popup into the queue, the frame and the config', () => {
  const config = source('src/10-config.js');
  const profile = source('src/30-profile.js');
  const queue = source('src/90-queue.js');
  const boot = source('src/97-boot.js');
  assert.ok(config.includes('rewards: {'));
  assert.ok(config.includes('popup: true'));
  assert.ok(config.includes('popupDelayMs: [500, 1300]'));
  assert.ok(config.includes('popupCooldownMs: 1200'));
  assert.ok(config.includes('popupScanMs: 1000'));
  assert.ok(config.includes('rewardScans: 0'));
  assert.ok(profile.includes('function closeRewardPopup()'));
  assert.ok(profile.includes('const cfg = CONFIG.rewards || {};'));
  assert.ok(profile.includes('if (cfg.popup === false) return false;'));
  assert.ok(profile.includes('rewardPopupButton(node)'));
  assert.ok(profile.includes('takeoverCloseButton(node)'));
  assert.ok(profile.includes("root.closest('.events--rewards, .takeoverTemp')"));
  assert.ok(queue.includes('if (closeRewardPopup()) return;'));
  assert.ok(queue.indexOf('if (closeRewardPopup()) return;') < queue.indexOf('if (closeChallengePopup()) return;'));
  assert.ok(queue.includes('window.__ntaDebug.rewardPopup = () => closeRewardPopup();'));
  assert.ok(boot.includes("heart('reward', closeRewardPopup);"));
  const pkg = JSON.parse(source('package.json'));
  assert.ok(String(pkg.scripts.test).includes('tests/unit/reward-popup.test.js'));
  assert.ok(String(pkg.scripts['test:unit']).includes('tests/unit/reward-popup.test.js'));
  assert.ok(String(pkg.scripts.check).includes('tests/unit/reward-popup.test.js'));
  const version = pkg.version.replace(/\./g, '\\.');
  assert.match(source('nitro-wraith.user.js'), new RegExp('// @version\\s+' + version));
  assert.match(source('nitro-wraith.user.js'), /function rewardPopupButton\(/);
  assert.match(source('nitro-wraith.user.js'), /function takeoverCloseButton\(/);
  assert.match(source('nitro-wraith.user.js'), /function closeRewardPopup\(/);
});

summary('reward popup');
