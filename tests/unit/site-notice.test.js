'use strict';

// Site notice cards: league update, season and event announcements, season
// ending, feature unlocked and sale cards. They cover the garage and some
// have a button that goes to the shop, the event or the leagues page. The
// pure helpers live in 36-queue-policy.js; the runtime in 30-profile.js
// presses the card's own close control.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const source = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const policy = loadFragment('36-queue-policy.js', ['siteNoticeKind', 'siteNoticeCloseButton', 'siteNoticePick']);

function fakeEl(label, className, options = {}) {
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

const X_SELECTOR = 'button.modal-close, button[aria-label="Close"], [data-testid="close"]';
const BTN_SELECTOR = 'button, .btn, [role="button"], a';

function fakeModal({ className, inner = '', text = '', x = [], buttons = [] }) {
  return {
    className: className || 'modal is-active modal--a modal--s',
    innerHTML: inner,
    textContent: text,
    querySelectorAll(selector) {
      if (selector === X_SELECTOR) return x;
      if (selector === BTN_SELECTOR) return buttons;
      return [];
    },
  };
}

test('the league update card closes with its own X, never Go to Leagues', () => {
  const x = fakeEl('', 'modal-close');
  const ok = fakeEl('OK', 'btn btn--tertiary');
  const leagues = fakeEl('Go to Leagues', 'btn btn--secondary');
  const modal = fakeModal({
    inner: '<div class="modal--league-update"><div class="actions"><div class="btn btn--tertiary">OK</div><div class="btn btn--secondary">Go to Leagues</div></div></div>',
    text: 'League Update You have been promoted to Gold League Nicely done! Keep racing to stay ahead in the league! OK Go to Leagues',
    x: [x],
    buttons: [ok, leagues],
  });
  const pick = policy.siteNoticePick(modal);
  assert.equal(pick.kind, 'league');
  assert.equal(pick.button, x);
  assert.equal(pick.label, 'Close');
});

test('a league update card without an X uses OK and never Go to Leagues', () => {
  const ok = fakeEl('OK', 'btn btn--tertiary');
  const leagues = fakeEl('Go to Leagues', 'btn btn--secondary');
  const modal = fakeModal({
    inner: '<div class="modal--league-update"></div>',
    text: 'League Update You have maintained your position in Silver League That was a close one! OK Go to Leagues',
    buttons: [leagues, ok],
  });
  const pick = policy.siteNoticePick(modal);
  assert.equal(pick.button, ok);
  assert.equal(pick.label, 'OK');
  assert.equal(policy.siteNoticePick(fakeModal({ inner: '<div class="modal--league-update"></div>', text: 'League Update OK Go to Leagues', buttons: [leagues] })), null);
});

test('the season announcement lets Go and the event announcement never joins', () => {
  const go = fakeEl("Let's Go!", 'modal-btn-learn-more btn btn--primary btn--fw');
  const season = fakeModal({
    inner: '<div class="modal--season-announcement modal--season-announcement--xmaxx"></div>',
    text: 'The new season starts now! Head on over to the Seasons Page to check out all the sweet loot you can earn. Let\'s Go!',
    buttons: [go],
  });
  assert.equal(policy.siteNoticeKind(season), 'season');
  assert.equal(policy.siteNoticePick(season).button, go);

  const join = fakeEl('Join the Xmaxx Event!', 'btn btn--primary');
  const event = fakeModal({
    inner: '<div class="modal--event-announcement"></div>',
    text: 'Xmaxx 2025 Is Going On Now! Start racing to earn XP and complete unique event achievements. Join the Xmaxx Event!',
    buttons: [join],
  });
  assert.equal(policy.siteNoticeKind(event), 'event');
  assert.equal(policy.siteNoticePick(event), null);
  const eventX = fakeEl('', 'modal-close');
  assert.equal(policy.siteNoticePick(fakeModal({
    inner: '<div class="modal--event-announcement"></div>',
    text: event.textContent,
    x: [eventX],
    buttons: [join],
  })).button, eventX);
});

test('the Nitro Math announcement card closes with its own X, never Play Now!', () => {
  const x = fakeEl('', 'modal-close');
  const play = fakeEl('Play Now!', 'btn btn--primary btn--fw');
  const modal = fakeModal({
    inner: '<div class="modal--nitro-math-announcement"><div class="modal--nitro-math-announcement--content"><h2>Nitro Math Beta is Here!</h2>'
      + '<p>Try open world Nitro Math gameplay using all your Nitro Type cars and loot!</p>'
      + '<div class="btn btn--primary btn--fw">Play Now!</div></div></div>',
    text: 'Nitro Math Beta is Here! Try open world Nitro Math gameplay using all your Nitro Type cars and loot! Play Now!',
    x: [x],
    buttons: [play],
  });
  assert.equal(policy.siteNoticeKind(modal), 'nitro-math');
  assert.equal(policy.siteNoticePick(modal).button, x);
  assert.equal(policy.siteNoticePick(fakeModal({ inner: '<div class="modal--nitro-math-announcement"></div>', text: modal.textContent, buttons: [play] })), null);
  assert.equal(policy.siteNoticeKind(fakeModal({ text: 'Nitro Math Beta is Here! Play Now!', buttons: [play] })), 'nitro-math');
});

test('the season ending card never presses the store link', () => {
  const store = fakeEl('Upgrade to Keep 3 Items!', 'btn btn--gold twb', { attrs: { href: '/store/gold' } });
  const close = fakeEl('Close', 'btn btn--primary');
  const modal = fakeModal({
    inner: '<div class="modal--season-ending-announcement"></div>',
    text: "Don't Lose Your Gold Rewards! You earned 3 Gold items this season! Upgrade to Nitro Gold before time runs out — or they could be gone forever! Upgrade to Keep 3 Items!",
    buttons: [store, close],
  });
  assert.equal(policy.siteNoticeKind(modal), 'season-ending');
  assert.equal(policy.siteNoticePick(modal).button, close);
  const noClose = fakeModal({ inner: '<div class="modal--season-ending-announcement"></div>', text: modal.textContent, buttons: [store] });
  assert.equal(policy.siteNoticePick(noClose), null);
});

test('sale cards close with the X and never press the purchase button', () => {
  const x = fakeEl('', 'modal-close');
  const unlock = fakeEl('Unlock Nitro Gold', 'btn btn--fw btn--gold btn--xl');
  const gold = fakeModal({
    inner: '<div class="modal--gold-sale"></div>',
    text: 'NITRO GOLD HOLIDAY SALE Unlock Nitro Gold Sale ends December 31st -- Hurry now!',
    x: [x],
    buttons: [unlock],
  });
  assert.equal(policy.siteNoticeKind(gold), 'sale');
  assert.equal(policy.siteNoticePick(gold).button, x);
  assert.equal(policy.siteNoticePick(fakeModal({ inner: '<div class="modal--gold-sale"></div>', text: gold.textContent, buttons: [unlock] })), null);

  const upgrade = fakeEl('Upgrade to Gold!', 'btn btn--gold btn--xl');
  const sale = fakeModal({
    inner: '<div class="modal--limited-time-sale--xmaxx"></div>',
    text: 'Get Nitro Gold up to 30% off! Available December 5th - December 31st! Upgrade to Gold!',
    x: [x],
    buttons: [upgrade],
  });
  assert.equal(policy.siteNoticeKind(sale), 'sale');
  assert.equal(policy.siteNoticePick(sale).button, x);

  const buy = fakeEl('Buy Bundle', 'btn btn--primary');
  const bundle = fakeModal({
    inner: '<div class="modal--bundle-offer"></div>',
    text: 'Starter bundle 50% off Buy Bundle Pay with Mobile Cancel Purchase',
    x: [x],
    buttons: [buy],
  });
  assert.equal(policy.siteNoticePick(bundle).button, x);
  const enjoy = fakeEl('Start Enjoying Nitro Gold!', 'btn btn--shimmer');
  const gift = fakeModal({
    inner: '<div class="modal--gift-subscription"></div>',
    text: 'Enjoy your Nitro Gold membership! Start Enjoying Nitro Gold!',
    buttons: [enjoy],
  });
  assert.equal(policy.siteNoticeKind(gift), 'sale');
  assert.equal(policy.siteNoticePick(gift).button, enjoy);
});

test('the feature unlocked season card chooses Close, not View Season Content', () => {
  const view = fakeEl('View Season Content', 'btn btn--secondary');
  const close = fakeEl('Close', 'btn btn--primary');
  const modal = fakeModal({
    inner: '<div class="modal--ftue-season-content"></div>',
    text: 'Feature Unlocked Season Content Each race you finish earns you some experience that gets you a little closer to your next season reward! Keep racing to earn the next reward! View Season Content Close',
    buttons: [view, close],
  });
  assert.equal(policy.siteNoticeKind(modal), 'season-ftue');
  assert.equal(policy.siteNoticePick(modal).button, close);
  assert.equal(policy.siteNoticePick(fakeModal({ inner: '<div class="modal--ftue-season-content"></div>', text: modal.textContent, buttons: [view] })), null);
});

test('the Daily Challenges feature unlocked card uses its class and Close', () => {
  const close = fakeEl('Close', 'btn btn--primary');
  const modal = fakeModal({
    inner: '<div class="modal--ftue-daily-challenges"><div class="modal--ftue-daily-challenges--actions">'
      + '<button class="btn btn--primary">Close</button></div></div>',
    text: 'Feature Unlocked Daily Challenges Each race you finish earns you some experience that gets you a little closer to your next season reward! Keep racing and try and finish each Daily Challenge! Close',
    buttons: [close],
  });
  assert.equal(policy.siteNoticeKind(modal), 'daily-ftue');
  assert.equal(policy.siteNoticePick(modal).button, close);
  assert.equal(policy.siteNoticeKind(fakeModal({
    inner: '<div class="modal--ftue-daily-challenges"></div>',
    text: 'Daily Challenges Close',
    buttons: [close],
  })), 'daily-ftue');
});

test('the Friends Race card closes with its own X, never Start or Join', () => {
  const x = fakeEl('', 'modal-close');
  const start = fakeEl('Start a Friends Race', 'btn btn--fw btn--primary');
  const join = fakeEl('Join', 'btn btn--primary');
  const modal = fakeModal({
    inner: '<div class="modal--friends-race"><div class="modal-body pts pbxs modal--friends-race">'
      + 'Friends Race Host Join Start a Friends Race</div></div>',
    text: 'Friends Race Host Join Start a Friends Race',
    x: [x],
    buttons: [start, join],
  });
  assert.equal(policy.siteNoticeKind(modal), 'friends-race');
  assert.equal(policy.siteNoticePick(modal).button, x);
  assert.equal(policy.siteNoticePick(fakeModal({
    inner: '<div class="modal--friends-race"></div>',
    text: modal.textContent,
    buttons: [start, join],
  })), null);
});

test('cards handled elsewhere and unknown modals are not touched', () => {
  const close = fakeEl('Close', 'modal-close');
  const cases = [
    { text: 'Looks like you aren\'t using an event car! Go to the Shop Race Without Event Car', inner: '<div class="modal--event"></div>' },
    { text: 'Disqualified! You are already in a game. Race Again', inner: '' },
    { text: 'Logout Warning Your session will expire soon. Do you want to stay logged in?', inner: '' },
    { text: 'Currently in a Race You are currently engaged in an active race.', inner: '' },
    { text: 'Mystery Box You Earned 500 Nitro Cash! Claim Now!', inner: '<div class="modal--mysterybox"></div>' },
    { text: 'Sorry, something went wrong. Please try again.', inner: '' },
  ];
  for (const item of cases) {
    assert.equal(policy.siteNoticeKind(fakeModal({ inner: item.inner, text: item.text, x: [close] })), null, item.text);
    assert.equal(policy.siteNoticePick(fakeModal({ inner: item.inner, text: item.text, x: [close] })), null, item.text);
  }
  assert.equal(policy.siteNoticeKind(fakeModal({ className: 'events--rewards is-visible', text: 'Season reward Next Reward', x: [close] })), null);
  assert.equal(policy.siteNoticeKind(fakeModal({ text: 'You have been promoted to Gold League', x: [close] })), 'league');
  assert.equal(policy.siteNoticePick(null), null);
  assert.equal(policy.siteNoticePick({}), null);
  assert.equal(policy.siteNoticePick(fakeModal({ inner: '<div class="modal--league-update"></div>', text: 'League Update OK', x: [fakeEl('Close', 'modal-close', { disabled: true })] })), null);
});

test('the shipped code wires the site notice closer in the queue and the frame', () => {
  const profile = source('src/30-profile.js');
  const policySource = source('src/36-queue-policy.js');
  const queue = source('src/90-queue.js');
  const boot = source('src/97-boot.js');
  const config = source('src/10-config.js');
  assert.ok(policySource.includes('function siteNoticeKind(root)'));
  assert.ok(policySource.includes('function siteNoticeCloseButton(root)'));
  assert.ok(policySource.includes('function siteNoticePick(root)'));
  assert.ok(config.includes('sitePopups: {'));
  assert.ok(profile.includes('function closeSiteNotice()'));
  assert.ok(profile.includes('function queueArmedNow()'));
  assert.ok(profile.includes("const pick = siteNoticePick(root);"));
  assert.ok(profile.includes("if (pick.kind === 'friends-race' && !queueArmedNow()) continue;"));
  assert.ok(profile.includes('CONFIG.sitePopups'));
  assert.ok(policySource.includes("if (/modal--ftue-daily-challenges/.test(classes)) return 'daily-ftue';"));
  assert.ok(policySource.includes("if (/modal--friends-race/.test(classes)) return 'friends-race';"));
  assert.ok(queue.includes('if (closeSiteNotice()) return;'));
  assert.ok(queue.indexOf('if (closeSiteNotice()) return;') > queue.indexOf('if (await handleMysteryBox()) return;'));
  assert.ok(queue.includes('window.__ntaDebug.siteNotice = () => closeSiteNotice();'));
  assert.ok(boot.includes("heart('siteModal', closeSiteNotice);"));
  const live = source('tests/live/run.js');
  assert.ok(live.includes('the league update card closes with its own X, never Go to Leagues'));
  assert.ok(live.includes('the gold sale card closes with its own X, never Unlock Nitro Gold'));
  assert.ok(live.includes('the Nitro Math announcement card closes with its own X, never Play Now!'));
  assert.ok(live.includes('the Friends Race card closes with its own X, never Start or Join'));
  assert.ok(live.includes('the Daily Challenges feature unlocked card closes with Close'));
  const pkg = JSON.parse(source('package.json'));
  assert.ok(String(pkg.scripts.test).includes('tests/unit/site-notice.test.js'));
  assert.ok(String(pkg.scripts['test:unit']).includes('tests/unit/site-notice.test.js'));
  assert.ok(String(pkg.scripts.check).includes('tests/unit/site-notice.test.js'));
  const version = pkg.version.replace(/\./g, '\\.');
  assert.match(source('nitro-wraith.user.js'), new RegExp('// @version\\s+' + version));
  assert.match(source('nitro-wraith.user.js'), /function siteNoticeKind\(/);
  assert.match(source('nitro-wraith.user.js'), /function closeSiteNotice\(/);
});

summary('site notice');
