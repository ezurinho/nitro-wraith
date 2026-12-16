'use strict';

// Round 66: active days (weekly schedule for the active window) and the
// natural pauses switch. The policy helpers are exercised in Node with fixed
// local dates; the TUNE wiring is read from the shipped fragments.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const HOUR = 3600000;
const WEEKDAYS = 0x3e;
const WEEKENDS = 0x41;

// March 2026: the 13th is a Friday, the 14th a Saturday, the 15th a Sunday
// and the 16th a Monday. Local time, the same clock the window reads.
function march(day, hour, minute = 0) {
  return new Date(2026, 2, day, hour, minute, 0, 0).getTime();
}

const policy = loadFragment('36-queue-policy.js', [
  'activeWindowAt', 'activeDaysMask', 'activeDayOpen', 'activeDaysText',
  'ACTIVE_DAYS_ALL', 'WEEKDAY_MASK', 'WEEKEND_MASK',
]);

test('the mask normalizes junk and an empty mask back to every day', () => {
  assert.equal(policy.activeDaysMask(undefined), 127);
  assert.equal(policy.activeDaysMask('nope'), 127);
  assert.equal(policy.activeDaysMask(0), 127);
  assert.equal(policy.activeDaysMask(255), 127);
  assert.equal(policy.activeDaysMask(1), 1);
  assert.equal(policy.activeDaysMask(WEEKDAYS), WEEKDAYS);
});

test('the mask text names presets and lists single days', () => {
  assert.equal(policy.activeDaysText(127), 'all days');
  assert.equal(policy.activeDaysText(0), 'all days');
  assert.equal(policy.activeDaysText(WEEKDAYS), 'weekdays');
  assert.equal(policy.activeDaysText(WEEKENDS), 'weekends');
  assert.equal(policy.activeDaysText(1 << 0), 'Sun');
  assert.equal(policy.activeDaysText((1 << 1) | (1 << 3) | (1 << 5)), 'Mon Wed Fri');
});

test('activeDayOpen reads the local weekday bit', () => {
  const saturday = new Date(2026, 2, 14, 12, 0, 0, 0);
  const monday = new Date(2026, 2, 16, 12, 0, 0, 0);
  assert.equal(saturday.getDay(), 6);
  assert.equal(monday.getDay(), 1);
  assert.equal(policy.activeDayOpen(WEEKDAYS, saturday.getTime()), false);
  assert.equal(policy.activeDayOpen(WEEKDAYS, monday.getTime()), true);
  assert.equal(policy.activeDayOpen(WEEKENDS, saturday.getTime()), true);
  assert.equal(policy.activeDayOpen(127, saturday.getTime()), true);
});

test('a weekday schedule closes on Saturday and opens Monday at the start hour', () => {
  const win = policy.activeWindowAt({ on: true, start: 8, end: 23, days: WEEKDAYS }, march(14, 12));
  assert.equal(win.open, false);
  assert.equal(win.todayOpen, false);
  assert.equal(win.daysText, 'weekdays');
  assert.equal(win.nextText, 'Mon 08:00');
  assert.equal(win.msUntilOpen, 44 * HOUR);
  const friday = policy.activeWindowAt({ on: true, start: 8, end: 23, days: WEEKDAYS }, march(13, 10));
  assert.equal(friday.open, true);
  assert.equal(friday.msUntilClose, 13 * HOUR);
});

test('a weekend schedule skips the weekdays', () => {
  const monday = policy.activeWindowAt({ on: true, start: 8, end: 23, days: WEEKENDS }, march(16, 9));
  assert.equal(monday.open, false);
  assert.equal(monday.nextText, 'Sat 08:00');
  const sunday = policy.activeWindowAt({ on: true, start: 8, end: 23, days: WEEKENDS }, march(15, 9));
  assert.equal(sunday.open, true);
  assert.equal(sunday.msUntilClose, 14 * HOUR);
});

test('a crossing-midnight window keeps Sunday 01:00 open after a Saturday start', () => {
  const saturdayOnly = 1 << 6;
  const early = policy.activeWindowAt({ on: true, start: 22, end: 2, days: saturdayOnly }, march(15, 1));
  assert.equal(early.open, true);
  assert.equal(early.msUntilClose, HOUR);
  const later = policy.activeWindowAt({ on: true, start: 22, end: 2, days: saturdayOnly }, march(15, 3));
  assert.equal(later.open, false);
  assert.equal(later.nextText, 'Sat 22:00');
});

test('an all-day window with a schedule still respects the days', () => {
  const saturdayOnly = 1 << 6;
  const open = policy.activeWindowAt({ on: true, start: 8, end: 8, days: saturdayOnly }, march(14, 12));
  assert.equal(open.open, true);
  const closed = policy.activeWindowAt({ on: true, start: 8, end: 8, days: saturdayOnly }, march(15, 12));
  assert.equal(closed.open, false);
  assert.equal(closed.nextText, 'Sat 00:00');
});

test('turning the window off ignores the days', () => {
  const win = policy.activeWindowAt({ on: false, start: 8, end: 23, days: WEEKDAYS }, march(14, 12));
  assert.equal(win.open, true);
  assert.equal(win.allDay, true);
  assert.equal(win.days, WEEKDAYS);
});

const stateSource = fs.readFileSync(path.join(ROOT, 'src', '50-state.js'), 'utf8');
const gateStart = stateSource.indexOf('  function gateFromActiveWindow');
const gateEnd = stateSource.indexOf('  const activeGate', gateStart);
assert.ok(gateStart > 0 && gateEnd > gateStart, 'gateFromActiveWindow is where the test expects it');
const gateBlock = stateSource.slice(gateStart, gateEnd);
const { gateFromActiveWindow } = vm.runInNewContext(
  `${gateBlock}\n;({ gateFromActiveWindow });`,
  {
    activeDaysMask: policy.activeDaysMask,
    activeDaysText: policy.activeDaysText,
    ACTIVE_DAYS_ALL: policy.ACTIVE_DAYS_ALL,
  },
  { filename: 'nitro-gate.js' },
);

test('the hours gate names the weekly schedule and the real opening', () => {
  const allDays = policy.activeWindowAt({ on: true, start: 8, end: 23, days: 127 }, march(14, 7));
  const plain = gateFromActiveWindow(allDays);
  assert.equal(plain.label, 'hours 08:00–23:00');
  assert.equal(plain.reason, 'active hours 08:00–23:00; opens at 08:00');
  assert.equal(plain.nextText, '08:00');

  const weekday = policy.activeWindowAt({ on: true, start: 8, end: 23, days: WEEKDAYS }, march(14, 12));
  const gated = gateFromActiveWindow(weekday);
  assert.equal(gated.label, 'hours 08:00–23:00 · weekdays');
  assert.match(gated.reason, /\(weekdays\)/);
  assert.match(gated.reason, /opens at Mon 08:00/);
  assert.equal(gated.nextText, 'Mon 08:00');
  assert.equal(gated.left > 0, true);
});

test('the TUNE markup, refs, actions and config carry the active days', () => {
  const html = fs.readFileSync(path.join(ROOT, 'src', '83-panel-html.js'), 'utf8');
  const refs = fs.readFileSync(path.join(ROOT, 'src', '80a0-panel-refs.js'), 'utf8');
  const actions = fs.readFileSync(path.join(ROOT, 'src', '80a0-panel-actions.js'), 'utf8');
  const update = fs.readFileSync(path.join(ROOT, 'src', '80c1-panel-update.js'), 'utf8');
  const config = fs.readFileSync(path.join(ROOT, 'src', '75-panel-config.js'), 'utf8');
  const challenges = fs.readFileSync(path.join(ROOT, 'src', '77-panel-challenges.js'), 'utf8');
  const theme = fs.readFileSync(path.join(ROOT, 'src', '81-panel-theme.js'), 'utf8');
  const queueSrc = fs.readFileSync(path.join(ROOT, 'src', '90-queue.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'src', '79-panel-css.js'), 'utf8');

  assert.match(html, /data-field="activeDays"/, 'markup has the days row');
  assert.match(html, /data-field="activeDayPicks"/, 'markup has the day picker');
  for (let day = 0; day < 7; day += 1) {
    assert.ok(html.includes(`data-active-day="${day}"`), `markup has the day ${day} button`);
  }
  assert.ok(refs.includes('activeDays: pick(\'[data-field="activeDays"]\')'), 'refs map activeDays');
  assert.ok(refs.includes('activeDayPicks: pick(\'[data-field="activeDayPicks"]\')'), 'refs map the day picker');
  assert.match(actions, /chip\.dataset\.activeDay !== undefined/, 'the click handler catches day buttons');
  assert.match(actions, /toggleActiveDay\(Number\(chip\.dataset\.activeDay\)\)/, 'the click handler toggles the day');
  assert.match(update, /activeDaysMask\(win\.days\)/, 'the refresh reads the mask');
  assert.match(update, /data-active-day/, 'the refresh paints the day buttons');
  assert.match(config, /days: activeDaysMask\(session\.activeDays\)/, 'the exported config carries the days');
  assert.match(challenges, /setActiveDays\(hours\.days, true\)/, 'the import applies the days');
  assert.match(theme, /key === KEYS\.activeDays/, 'the race panel listens for the days key');
  assert.match(queueSrc, /key === KEYS\.activeDays/, 'the garage listens for the days key');
  assert.match(css, /\.day-btn\[data-on="1"\]/, 'the selected day has a style');
  assert.match(stateSource, /function setActiveDays\(/, 'the state exposes setActiveDays');
  assert.match(stateSource, /function toggleActiveDay\(/, 'the state exposes toggleActiveDay');
});

// Natural pauses: same target with or without the word, comma and hesitation
// gaps. The dry run uses the shipped pacer, so the WPM check is real.
const STORE = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
  length: 0,
  key: () => null,
};
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const average = ([min, max]) => (min + max) / 2;
const wpmInt = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number) : 0;
};
function seededMath(seed) {
  let state = seed >>> 0;
  const math = Object.create(Math);
  math.random = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  return math;
}
const CONFIG = loadFragment('10-config.js', ['CONFIG'], { window: {}, localStorage: STORE }).CONFIG;
CONFIG.wpm.hardCap = 120;
CONFIG.guard.maxWpmLegit = 120;
const pace = loadFragment('24-pace.js', [
  'sessionTargetFor', 'ceilingForSession', 'racePlanFor',
  'typingMsForAccepted', 'acceptedMsForTyping', 'mistakeRate', 'accuracyGoalAt',
], { CONFIG, clamp, average, wpmInt });
const target = pace.sessionTargetFor(100, 125);
CONFIG.wpm.hardCap = pace.ceilingForSession(
  CONFIG.wpm.hardCap, 125, target, CONFIG.calibration.ceilingMin, CONFIG.calibration.ceilingMax,
);
CONFIG.guard.maxWpmLegit = CONFIG.wpm.hardCap;
const session = {
  chars: 0, total: 0, errors: 0, errorBudget: 0, lastErrorAt: 0,
  typing: false, startedAt: 0, endedAt: 0, trim: 1, carefulRaces: 0,
  raceAccDrift: 0, raceAccPhase: 0, nitroSpread: 0, siteDelayScale: 1,
  racePlanWpm: 110, pauseKey: 0, pauseSpaces: 0, nextHesitation: 0, nextWordPause: 0,
};
const engineSandbox = {
  CONFIG,
  session,
  clamp,
  average,
  wpmInt,
  randInt: (min) => min,
  log: () => {},
  raceWpm: () => 110,
  raceAccuracyGoal: () => 97,
  sessionTargetWpm: () => target,
  paceCap: () => CONFIG.wpm.hardCap - 2,
  typingMsForAccepted: pace.typingMsForAccepted,
  acceptedMsForTyping: pace.acceptedMsForTyping,
  mistakeRate: pace.mistakeRate,
  wpmNow: () => 0,
  Math: seededMath(7),
};
const engine = loadFragment('60-pacing.js', [
  'modelStats', 'wordPause', 'punctuationPause', 'refreshPauseModel',
  'dryRunSimulate', 'DRY_RUN_TEXT',
], engineSandbox);

test('natural pauses on keeps the pause mean and the gaps', () => {
  CONFIG.humanize.pauses = true;
  engine.refreshPauseModel();
  const sample = 'the quick brown fox jumps, and the race keeps going. a steady pace wins races.';
  assert.ok(engine.modelStats(sample).pausePerChar > 0, 'the mean includes the pauses');
  assert.equal(engine.punctuationPause('hi. there', 4) >= CONFIG.humanize.sentencePauseMs[0], true);
  session.pauseKey = 0;
  session.pauseSpaces = 0;
  session.nextHesitation = 1;
  assert.ok(engine.wordPause(' ') >= CONFIG.humanize.hesitationMs[0], 'a scheduled hesitation lands');
});

test('natural pauses off drops the gaps and the pause mean', () => {
  CONFIG.humanize.pauses = false;
  engine.refreshPauseModel();
  const sample = 'the quick brown fox jumps, and the race keeps going. a steady pace wins races.';
  assert.equal(engine.modelStats(sample).pausePerChar, 0, 'no pause is budgeted');
  assert.equal(engine.punctuationPause('hi. there', 4), 0, 'no punctuation gap');
  session.nextHesitation = 1;
  assert.equal(engine.wordPause(' '), 0, 'no word or hesitation gap');
});

test('the dry run stays on target with the pauses off and restores the switch', () => {
  CONFIG.humanize.pauses = false;
  engine.refreshPauseModel();
  const result = engine.dryRunSimulate(engine.DRY_RUN_TEXT, 110);
  assert.ok(result, 'the dry run returns a result');
  assert.equal(result.chars, engine.DRY_RUN_TEXT.length);
  assert.ok(result.wpm > 98 && result.wpm < 122, `dry run wpm stays near 110, got ${result.wpm}`);
  assert.ok(result.accuracy >= 90 && result.accuracy <= 100, 'accuracy stays near 97');
  assert.equal(CONFIG.humanize.pauses, false, 'the dry run does not change the switch');
  CONFIG.humanize.pauses = true;
  engine.refreshPauseModel();
});

test('the prefs, TUNE markup, export and import carry the pause switch', () => {
  const profile = fs.readFileSync(path.join(ROOT, 'src', '30-profile.js'), 'utf8');
  const panel = fs.readFileSync(path.join(ROOT, 'src', '80-panel.js'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'src', '83-panel-html.js'), 'utf8');
  const configSrc = fs.readFileSync(path.join(ROOT, 'src', '75-panel-config.js'), 'utf8');
  const actions = fs.readFileSync(path.join(ROOT, 'src', '80a0-panel-actions.js'), 'utf8');
  const challenges = fs.readFileSync(path.join(ROOT, 'src', '77-panel-challenges.js'), 'utf8');
  const theme = fs.readFileSync(path.join(ROOT, 'src', '81-panel-theme.js'), 'utf8');
  const queueSrc = fs.readFileSync(path.join(ROOT, 'src', '90-queue.js'), 'utf8');

  assert.match(profile, /humanPauses: saved\.humanPauses !== false/, 'readPrefs defaults the switch on');
  assert.match(profile, /humanPauses: CONFIG\.humanize\.pauses !== false,/, 'savePrefs stores the switch');
  assert.match(profile, /CONFIG\.humanize\.pauses = prefs\.humanPauses/, 'applyPrefs restores the switch');
  assert.match(panel, /function setHumanPauses\(/, 'the panel exposes setHumanPauses');
  assert.match(html, /data-toggle="humanPauses"/, 'TUNE has the switch');
  assert.match(html, /data-sw-txt="humanPauses"/, 'TUNE paints the switch label');
  assert.match(configSrc, /humanPauses: CONFIG\.humanize\.pauses !== false/, 'config paint and snapshot know the switch');
  assert.match(actions, /setHumanPauses\(CONFIG\.humanize\.pauses === false\)/, 'the click handler flips the switch');
  assert.match(challenges, /setHumanPauses\(data\.humanPauses\)/, 'import applies the switch');
  assert.match(theme, /saved\.humanPauses !== false/, 'the storage bridge carries the switch');
  assert.match(queueSrc, /saved\.humanPauses !== false/, 'the garage bridge carries the switch');
});

const panelSource = fs.readFileSync(path.join(ROOT, 'src', '80-panel.js'), 'utf8');
const pauseStart = panelSource.indexOf('  function setHumanPauses');
const pauseEnd = panelSource.indexOf('  // The public names stay', pauseStart);
assert.ok(pauseStart > 0 && pauseEnd > pauseStart, 'setHumanPauses is where the test expects it');
const pauseBlock = panelSource.slice(pauseStart, pauseEnd);

test('setHumanPauses persists, refreshes the model and rolls back on a failed save', () => {
  const sandbox = {
    CONFIG: { humanize: { pauses: true } },
    applyPersistedToggle(label, previous, next, assign, save, repaint) {
      assign(next);
      if (!save || save()) return true;
      assign(previous);
      repaint();
      return false;
    },
    savePrefs: () => false,
    paintConfig: () => {},
    refreshPauseModel: () => { sandbox.refreshed += 1; },
    log: () => {},
    refreshed: 0,
  };
  const { setHumanPauses } = vm.runInNewContext(
    `${pauseBlock}\n;({ setHumanPauses });`,
    sandbox,
    { filename: 'nitro-pauses.js' },
  );
  assert.equal(setHumanPauses(false), false, 'a failed save reports no change');
  assert.equal(sandbox.CONFIG.humanize.pauses, true, 'the switch goes back on');
  assert.equal(sandbox.refreshed, 0, 'the model does not move for a failed save');
  sandbox.savePrefs = () => true;
  assert.equal(setHumanPauses(false), true, 'a saved change succeeds');
  assert.equal(sandbox.CONFIG.humanize.pauses, false);
  assert.equal(sandbox.refreshed, 1, 'the pause mean is recomputed');
  assert.equal(setHumanPauses(false), false, 'no change is a no-op');
});

summary('active days and pauses');
