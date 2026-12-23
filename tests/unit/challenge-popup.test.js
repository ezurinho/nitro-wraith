'use strict';

// Daily Challenge Progress card: the site draws its action as a `div.btn`
// (`.daily-challenge-completed-notification--cta`) with "Claim Bonus XP" or
// "Continue", not a `<button>`. The pure helper lives in 36-queue-policy.js;
// the runtime in 30-profile.js presses that button.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const source = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const policy = loadFragment('36-queue-policy.js', ['challengePopupButton']);

function fakeButton(label, className, options = {}) {
  return {
    textContent: label,
    className: className || '',
    disabled: options.disabled === true,
    attrs: options.attrs || {},
    width: options.width === undefined ? 120 : options.width,
    height: options.height === undefined ? 32 : options.height,
    getAttribute(name) { return this.attrs[name] === undefined ? null : this.attrs[name]; },
    getBoundingClientRect() { return { width: this.width, height: this.height }; },
  };
}

function fakeRoot(buttons) {
  return {
    querySelectorAll(selector) {
      return selector === 'button, [role="button"], a, .btn, [class*="cta"]' ? buttons : [];
    },
  };
}

test('the real div.btn CTA is found and Claim Bonus XP is a claim', () => {
  const cta = fakeButton('Claim Bonus XP', 'daily-challenge-completed-notification--cta btn btn--tertiary');
  const pick = policy.challengePopupButton(fakeRoot([cta]));
  assert.equal(pick.candidate, cta);
  assert.equal(pick.label, 'Claim Bonus XP');
  assert.equal(pick.claim, true);
});

test('a Continue CTA closes the card and disabled or hidden buttons are skipped', () => {
  const cta = fakeButton('Continue', 'daily-challenge-completed-notification--cta btn btn--tertiary');
  const pick = policy.challengePopupButton(fakeRoot([cta]));
  assert.equal(pick.candidate, cta);
  assert.equal(pick.claim, false);
  const disabled = fakeButton('Claim Bonus XP', 'daily-challenge-completed-notification--cta btn', { disabled: true });
  const aria = fakeButton('Continue', 'daily-challenge-completed-notification--cta btn', { attrs: { 'aria-disabled': 'true' } });
  const tiny = fakeButton('Continue', 'daily-challenge-completed-notification--cta btn', { width: 2, height: 2 });
  assert.equal(policy.challengePopupButton(fakeRoot([disabled, aria, tiny])), null);
});

test('a claim beats a plain close and unrelated labels are ignored', () => {
  const cont = fakeButton('Continue', 'btn btn--tertiary');
  const collect = fakeButton('Collect', 'btn btn--primary');
  const race = fakeButton('Race Again', 'btn btn--primary');
  const pick = policy.challengePopupButton(fakeRoot([race, cont, collect]));
  assert.equal(pick.candidate, collect);
  assert.equal(pick.claim, true);
  assert.equal(policy.challengePopupButton(fakeRoot([race])), null);
});

test('junk input has no button', () => {
  assert.equal(policy.challengePopupButton(null), null);
  assert.equal(policy.challengePopupButton('junk'), null);
  assert.equal(policy.challengePopupButton({}), null);
  assert.equal(policy.challengePopupButton({ querySelectorAll: () => [] }), null);
});

test('the shipped code wires the challenge popup helper and the live check', () => {
  const profile = source('src/30-profile.js');
  const policySource = source('src/36-queue-policy.js');
  const queue = source('src/90-queue.js');
  assert.ok(policySource.includes('function challengePopupButton(root)'));
  assert.ok(policySource.includes("'button, [role=\"button\"], a, .btn, [class*=\"cta\"]'"));
  assert.ok(policySource.includes('daily-challenge-completed-notification--cta'));
  assert.ok(profile.includes('const pick = challengePopupButton(root);'));
  assert.ok(profile.includes('|finished)'));
  assert.ok(queue.includes('window.__ntaDebug.challengePopup = () => closeChallengePopup();'));
  const live = source('tests/live/run.js');
  assert.ok(live.includes('the real Daily Challenge Progress card closes through its div.btn CTA'));
  const pkg = JSON.parse(source('package.json'));
  assert.ok(String(pkg.scripts.test).includes('tests/unit/challenge-popup.test.js'));
  assert.ok(String(pkg.scripts['test:unit']).includes('tests/unit/challenge-popup.test.js'));
  assert.ok(String(pkg.scripts.check).includes('tests/unit/challenge-popup.test.js'));
  const version = pkg.version.replace(/\./g, '\\.');
  assert.match(source('nitro-wraith.user.js'), new RegExp('// @version\\s+' + version));
  assert.match(source('nitro-wraith.user.js'), /function challengePopupButton\(/);
});

summary('challenge popup');
