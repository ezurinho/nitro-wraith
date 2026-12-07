'use strict';

/*
 * A switch cannot stay in the new position when its write failed: the next
 * reload would silently undo it. This runs the real helper and checks that a
 * failed save restores the old value, repaints, and says what to do next.
 *
 *   npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test, summary } = require('./harness');

const source = fs.readFileSync(path.join(__dirname, '..', '..', 'src', '30-profile.js'), 'utf8');
const start = source.indexOf('  function applyPersistedToggle');
const end = source.indexOf('  function savePrefs', start);
assert.ok(start > 0 && end > start, 'the rollback helper is where the test expects it');
const helperBlock = source.slice(start, end);

const panelSource = fs.readFileSync(path.join(__dirname, '..', '..', 'src', '80-panel.js'), 'utf8');
const setterStart = panelSource.indexOf('  function setUseNitro');
const setterEnd = panelSource.indexOf('  function setNitroStrategy', setterStart);
assert.ok(setterStart > 0 && setterEnd > setterStart, 'the Auto nitro setter is where the test expects it');
const setterBlock = panelSource.slice(setterStart, setterEnd);

const visualStart = source.indexOf('  function setVisualPref');
const visualEnd = source.indexOf('  function registerThemeProperties', visualStart);
assert.ok(visualStart > 0 && visualEnd > visualStart, 'the visual-preference setter is where the test expects it');
const visualBlock = source.slice(visualStart, visualEnd);

const stateSource = fs.readFileSync(path.join(__dirname, '..', '..', 'src', '50-state.js'), 'utf8');
const activeStart = stateSource.indexOf('  function setActiveOn');
const activeEnd = stateSource.indexOf('  function setActiveHour', activeStart);
assert.ok(activeStart > 0 && activeEnd > activeStart, 'the active-hours setter is where the test expects it');
const activeBlock = stateSource.slice(activeStart, activeEnd);

const sessionSource = fs.readFileSync(path.join(__dirname, '..', '..', 'src', '70-session.js'), 'utf8');
const budgetStart = sessionSource.indexOf('  function setDailyRaceLimit');
const budgetEnd = sessionSource.indexOf('  function setDailyXpLimit', budgetStart);
assert.ok(budgetStart > 0 && budgetEnd > budgetStart, 'the daily-budget setter is where the test expects it');
const budgetBlock = sessionSource.slice(budgetStart, budgetEnd);

function loadHelper({ saved }) {
  const notices = [];
  let paints = 0;
  const sandbox = {
    paintConfig: () => { paints += 1; },
    log: (...args) => notices.push(args.join(' ')),
  };
  const { applyPersistedToggle } = vm.runInNewContext(
    `${helperBlock}\n;({ applyPersistedToggle });`,
    sandbox,
    { filename: '30-profile.js' },
  );
  return {
    applyPersistedToggle,
    notices,
    paints: () => paints,
    repaint: () => { paints += 1; },
    saved,
  };
}

test('a failed save restores the old value', () => {
  const helper = loadHelper({ saved: false });
  let value = false;
  const changed = helper.applyPersistedToggle(
    'Auto nitro', value, true, (next) => { value = next; }, () => helper.saved, helper.repaint,
  );
  assert.equal(changed, false);
  assert.equal(value, false);
  assert.equal(helper.paints(), 1);
  assert.equal(helper.notices.length, 1);
  assert.match(helper.notices[0], /Auto nitro was not saved and has been reverted/);
  assert.match(helper.notices[0], /Allow site data, then try again/);
});

test('a successful save keeps the new value and stays quiet', () => {
  const helper = loadHelper({ saved: true });
  let value = false;
  const changed = helper.applyPersistedToggle(
    'Auto nitro', value, true, (next) => { value = next; }, () => helper.saved, helper.repaint,
  );
  assert.equal(changed, true);
  assert.equal(value, true);
  assert.equal(helper.paints(), 0);
  assert.equal(helper.notices.length, 0);
});

test('the AFK save wrappers return the disk result', () => {
  const saveStart = source.indexOf('  function saveQueuePref');
  const saveEnd = source.indexOf('  // Se aplica ANTES', saveStart);
  assert.ok(saveStart > 0 && saveEnd > saveStart, 'the AFK save wrappers are where the test expects them');
  const saveBlock = source.slice(saveStart, saveEnd);
  const load = (saved) => {
    const sandbox = {
      KEYS: { prefs: 'prefs' },
      PREFS_SCHEMA: 2,
      disk: { get: () => null, set: () => saved },
    };
    return vm.runInNewContext(
      `${saveBlock}\n;({ saveBackgroundFarmPref, saveKeepAlivePref });`,
      sandbox,
      { filename: 'nitro-save-wrappers.js' },
    );
  };

  const failing = load(false);
  assert.equal(failing.saveBackgroundFarmPref(true), false);
  assert.equal(failing.saveKeepAlivePref(true), false);
  const passing = load(true);
  assert.equal(passing.saveBackgroundFarmPref(true), true);
  assert.equal(passing.saveKeepAlivePref(true), true);
});

test('the Auto nitro setter restores CONFIG when its save fails', () => {
  const config = { useNitro: false, nitroStrategy: 'balanced' };
  const notices = [];
  let paints = 0;
  const sandbox = {
    CONFIG: config,
    paintConfig: () => { paints += 1; },
    log: (...args) => notices.push(args.join(' ')),
    savePrefs: () => false,
  };
  const { setUseNitro } = vm.runInNewContext(
    `${helperBlock}\n${setterBlock}\n;({ setUseNitro });`,
    sandbox,
    { filename: 'nitro-setters.js' },
  );

  assert.equal(setUseNitro(true), false);
  assert.equal(config.useNitro, false, 'the UI state is back at off');
  assert.equal(paints, 1, 'the switch was repainted at the restored value');
  assert.equal(notices.length, 1);
  assert.match(notices[0], /Auto nitro was not saved and has been reverted/);
  assert.doesNotMatch(notices.join('\n'), /Auto nitro: on/);
});

test('the display switch restores its previous visual preferences when the save fails', () => {
  const sandbox = {
    visualPrefs: { highContrast: false, raceFocus: true, motion: 'full' },
    normalizeVisualPrefs: (prefs) => ({ ...prefs }),
    saveVisualPrefs: () => false,
    paintTheme: () => {},
    paintVisualControls: () => {},
    schedulePanelReclamp: () => {},
    log: () => {},
  };
  const { setVisualPref } = vm.runInNewContext(
    `${helperBlock}\n${visualBlock}\n;({ setVisualPref });`,
    sandbox,
    { filename: 'nitro-visuals.js' },
  );

  assert.equal(setVisualPref('highContrast', true), false);
  assert.equal(sandbox.visualPrefs.highContrast, false, 'contrast is back at normal');
  assert.equal(sandbox.visualPrefs.motion, 'full', 'the rest of the preferences did not move');
});

test('the active-hours switch restores its previous state when the save fails', () => {
  const session = { activeOn: false, activeStart: 8, activeEnd: 23 };
  const notices = [];
  let paints = 0;
  let scheduled = 0;
  const sandbox = {
    session,
    disk: { set: () => false },
    KEYS: { activeOn: 'activeOn' },
    updatePanel: () => { paints += 1; },
    log: (...args) => notices.push(args.join(' ')),
    scheduleActiveResume: () => { scheduled += 1; },
  };
  const { setActiveOn } = vm.runInNewContext(
    `${helperBlock}\n${activeBlock}\n;({ setActiveOn });`,
    sandbox,
    { filename: 'nitro-state.js' },
  );

  assert.equal(setActiveOn(true), false);
  assert.equal(session.activeOn, false, 'the switch is back at off');
  assert.equal(paints, 1, 'the queue panel was repainted at the restored value');
  assert.equal(scheduled, 0, 'no resume timer was armed for a setting that did not persist');
  assert.match(notices.join('\n'), /Active hours was not saved and has been reverted/);
});

test('the daily race budget restores its previous value when the save fails', () => {
  const session = { dailyRaceLimit: 100 };
  let paints = 0;
  let counters = 0;
  const sandbox = {
    session,
    clamp: (value, min, max) => Math.min(max, Math.max(min, value)),
    disk: { set: () => false },
    KEYS: { dailyRaceLimit: 'dailyRaceLimit' },
    updatePanel: () => { paints += 1; },
    saveCounters: () => { counters += 1; },
    log: () => {},
  };
  const { setDailyRaceLimit } = vm.runInNewContext(
    `${helperBlock}\n${budgetBlock}\n;({ setDailyRaceLimit });`,
    sandbox,
    { filename: 'nitro-session.js' },
  );

  assert.equal(setDailyRaceLimit(300), false);
  assert.equal(session.dailyRaceLimit, 100, 'the budget is back at its old value');
  assert.equal(paints, 1, 'the panel was repainted at the restored value');
  assert.equal(counters, 0, 'the counters were not saved for a budget that did not persist');
});

test('a caller can repaint its own view after a failed save', () => {
  const helper = loadHelper({ saved: false });
  let value = true;
  let repaints = 0;
  const changed = helper.applyPersistedToggle(
    'Daily Challenge auto-close', value, false, (next) => { value = next; },
    () => helper.saved, () => { repaints += 1; },
  );
  assert.equal(changed, false);
  assert.equal(value, true);
  assert.equal(repaints, 1);
  assert.equal(helper.paints(), 0);
});

test('an unchanged toggle does not write or paint', () => {
  const helper = loadHelper({ saved: false });
  let value = true;
  const changed = helper.applyPersistedToggle(
    'Auto nitro', value, true, (next) => { value = next; }, () => helper.saved, helper.repaint,
  );
  assert.equal(changed, false);
  assert.equal(value, true);
  assert.equal(helper.paints(), 0);
  assert.equal(helper.notices.length, 0);
});

summary('storage rollback');
