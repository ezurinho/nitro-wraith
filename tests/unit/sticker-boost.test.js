'use strict';

/*
 * The sticker boost ledger lives in the top window and outlives races, reloads
 * and days. The daily challenge resets at midnight with the same challenge id,
 * so the ledger needs the day it belongs to; otherwise the previous day's
 * sends keep the boost off for the whole new day.
 */

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

const DAY = '2026-12-14';
const { stickerBoostPlan } = loadFragment('95-stickers.js', ['stickerBoostPlan'], {
  window: {},
  localDayKey: () => DAY,
  CONFIG: { stickers: { challengeBoost: true } },
});

test('a finished boost from yesterday does not mute today', () => {
  const ledger = { 7: { baseline: 0, sent: 10, at: 1, day: '2026-12-13' } };
  const plan = stickerBoostPlan({ key: '7', goal: 10, progress: 0 }, ledger);
  assert.equal(plan.boost, true);
  assert.equal(plan.remaining, 10);
  assert.equal(ledger[7].day, DAY);
  assert.equal(ledger[7].sent, 0);
});

test('the same day keeps the sends already made', () => {
  const ledger = { 7: { baseline: 0, sent: 4, at: 1, day: DAY } };
  const plan = stickerBoostPlan({ key: '7', goal: 10, progress: 0 }, ledger);
  assert.equal(plan.boost, true);
  assert.equal(plan.remaining, 6);
  assert.equal(ledger[7].sent, 4);
});

test('a finished boost stays off for the rest of the day', () => {
  const ledger = { 7: { baseline: 0, sent: 10, at: 1, day: DAY } };
  const plan = stickerBoostPlan({ key: '7', goal: 10, progress: 0 }, ledger);
  assert.equal(plan.boost, false);
  assert.equal(plan.remaining, 0);
});

test('the baseline is the progress seen when the day starts', () => {
  const ledger = {};
  const plan = stickerBoostPlan({ key: '7', goal: 10, progress: 3 }, ledger);
  assert.equal(plan.remaining, 7);
  assert.equal(ledger[7].baseline, 3);
  assert.equal(ledger[7].day, DAY);
});

summary('sticker boost');
