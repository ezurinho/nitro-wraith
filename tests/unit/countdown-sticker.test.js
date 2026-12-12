'use strict';

// Fake race page: the countdown has a sticker bar and the real typing
// component. The test checks the handler the game reads (handleKeyPress), not a
// DOM event: the game drops untrusted keyboard events before that handler.

const { loadFragment, test, summary } = require('./harness');

function page({ autoSticker = true, choice = 2, options = 3, typing = false, enabled = true, app = true, throws = false } = {}) {
  const keys = [];
  const nodes = Array.from({ length: options }, () => ({ isConnected: true }));
  const sandbox = {
    CONFIG: { stickers: { enabled, autoSticker, autoStickerChoice: choice } },
    session: { typing, chars: typing ? 4 : 0, stopped: false, autoStickerSent: false },
    window: { __ntaDebug: {} },
    document: {
      querySelectorAll: () => nodes,
      body: {
        dispatchEvent: () => {
          throw new Error('countdown sticker must not dispatch a DOM event');
        },
      },
    },
    findTypingApp: () => (app ? {
      handleKeyPress: (type, event) => {
        if (throws) throw new Error('remounted');
        keys.push({ type, key: event.key });
        return false;
      },
    } : null),
    log: () => {},
    standbyActive: () => false,
    setInterval: () => 0,
  };
  const { countdownSticker } = loadFragment('95-stickers.js', ['countdownSticker'], sandbox);
  return { countdownSticker, keys };
}

test('one sticker key reaches the game handler before GO and never twice', () => {
  const race = page({ choice: 2 });
  const first = race.countdownSticker();
  const second = race.countdownSticker();
  if (first !== true || second !== false) throw new Error(`returned ${first}/${second}`);
  if (race.keys.length !== 1) throw new Error(`keys ${JSON.stringify(race.keys)}`);
  if (race.keys[0].type !== 'keydown' || race.keys[0].key !== '2') {
    throw new Error(`event ${JSON.stringify(race.keys[0])}`);
  }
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

test('no key is pressed when the typing component is not mounted', () => {
  const race = page({ app: false });
  if (race.countdownSticker() !== false || race.keys.length !== 0) {
    throw new Error(`keys ${JSON.stringify(race.keys)}`);
  }
});

test('the chosen key stays inside 1 to 8', () => {
  const race = page({ choice: 12, options: 10 });
  race.countdownSticker();
  if (race.keys[0].key !== '8') throw new Error(`key ${race.keys[0].key}`);
});

test('the chosen key stays inside the equipped stickers', () => {
  const race = page({ choice: 5, options: 2 });
  race.countdownSticker();
  if (race.keys[0].key !== '2') throw new Error(`key ${race.keys[0].key}`);
});

test('a handler that throws does not mark the sticker as sent', () => {
  const race = page({ throws: true });
  if (race.countdownSticker() !== false || race.keys.length !== 0) {
    throw new Error(`keys ${JSON.stringify(race.keys)}`);
  }
});

summary('countdown-sticker');
