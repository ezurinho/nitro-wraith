'use strict';

// Fake race page: the countdown has a sticker bar but no race typing yet.
// The test checks the real fragment: one key before GO, none after GO, and
// silence when the switch is off or the bar is empty.

const { loadFragment, test, summary } = require('./harness');

function page({ autoSticker = true, choice = 2, options = 3, typing = false, enabled = true } = {}) {
  const keys = [];
  const nodes = Array.from({ length: options }, () => ({ isConnected: true }));
  const sandbox = {
    CONFIG: { stickers: { enabled, autoSticker, autoStickerChoice: choice } },
    session: { typing, chars: typing ? 4 : 0, stopped: false, autoStickerSent: false },
    window: { __ntaDebug: {} },
    document: {
      querySelectorAll: () => nodes,
      body: {
        dispatchEvent: (event) => {
          keys.push(event.key);
          return true;
        },
      },
    },
    KeyboardEvent: class {
      constructor(type, init) {
        this.type = type;
        Object.assign(this, init);
      }
    },
    log: () => {},
    standbyActive: () => false,
    setInterval: () => 0,
  };
  const { countdownSticker } = loadFragment('95-stickers.js', ['countdownSticker'], sandbox);
  return { countdownSticker, keys };
}

test('one sticker key is pressed before GO and never twice', () => {
  const race = page({ choice: 2 });
  const first = race.countdownSticker();
  const second = race.countdownSticker();
  if (first !== true || second !== false) throw new Error(`returned ${first}/${second}`);
  if (race.keys.length !== 1 || race.keys[0] !== '2') throw new Error(`keys ${JSON.stringify(race.keys)}`);
});

test('no key is pressed after GO', () => {
  const race = page({ typing: true });
  if (race.countdownSticker() !== false || race.keys.length !== 0) {
    throw new Error(`keys ${JSON.stringify(race.keys)}`);
  }
});

test('no key is pressed when auto sticker is off', () => {
  const race = page({ autoSticker: false });
  if (race.countdownSticker() !== false || race.keys.length !== 0) {
    throw new Error(`keys ${JSON.stringify(race.keys)}`);
  }
});

test('no key is pressed when stickers are muted', () => {
  const race = page({ enabled: false });
  if (race.countdownSticker() !== false || race.keys.length !== 0) {
    throw new Error(`keys ${JSON.stringify(race.keys)}`);
  }
});

test('no key is pressed when no sticker is equipped', () => {
  const race = page({ options: 0 });
  if (race.countdownSticker() !== false || race.keys.length !== 0) {
    throw new Error(`keys ${JSON.stringify(race.keys)}`);
  }
});

test('the chosen key stays inside 1 to 8', () => {
  const race = page({ choice: 12 });
  race.countdownSticker();
  if (race.keys[0] !== '8') throw new Error(`key ${race.keys[0]}`);
});

summary('countdown-sticker');
