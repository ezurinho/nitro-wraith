'use strict';

// Nitro Type renders the ready box as:
// .mysteryBox.is-here > .mysteryBox-action > button.btn--gold "Claim Now!"
// The button can arrive a few hundred ms after the card. These checks use that
// shape and a delayed node, not a selector guessed from the outside.

const assert = require('node:assert/strict');
const { loadFragment } = require('./harness');

let button = null;
const delayed = { id: 'claim' };
const old = {
  querySelector(selector) {
    if (selector === '.mysteryBox.is-here .mysteryBox-action button' && button) return button;
    return null;
  },
  querySelectorAll() { return []; },
};
const sandbox = {
  document: old,
  location: { pathname: '/garage' },
  localStorage: { getItem() { return null; } },
  normalize: (value) => String(value || '').trim().toLowerCase(),
  usable: (el) => el === button,
  isVisible: () => true,
  getComputedStyle: () => ({ display: 'block', visibility: 'visible', pointerEvents: 'auto' }),
  setTimeout,
};
const api = loadFragment('86-queue-page.js', ['boxButton', 'waitForBoxButton'], sandbox);

assert.equal(api.boxButton(), null, 'no button before the site paints it');
setTimeout(() => { button = delayed; }, 120);
api.waitForBoxButton(900).then((found) => {
  assert.equal(found, delayed, 'waitForBoxButton returns the delayed real button');
  assert.equal(api.boxButton(), delayed, 'the ready card is found by its production selector');
  console.log('claim button ok   real markup and delayed node');
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
