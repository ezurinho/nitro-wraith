'use strict';

// Round 67: day off for the active window. One local date (YYYY-MM-DD) that
// drops its own span of the schedule without touching the weekly mask. The
// window math is exercised in Node with fixed local dates; the TUNE wiring is
// read from the shipped fragments.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const HOUR = 3600000;
const WEEKDAYS = 0x3e;

// March 2026: the 13th is a Friday, the 14th a Saturday, the 15th a Sunday
// and the 16th a Monday. Local time, the same clock the window reads.
function march(day, hour, minute = 0) {
  return new Date(2026, 2, day, hour, minute, 0, 0).getTime();
}

const policy = loadFragment('36-queue-policy.js', [
  'activeWindowAt', 'activeDaysMask', 'activeDaysText',
  'dayKeyOf', 'dayOffKey', 'dayOffActive',
  'ACTIVE_DAYS_ALL', 'WEEKDAY_MASK', 'WEEKEND_MASK',
]);

test('a day key is the local calendar date of the timestamp', () => {
  assert.equal(policy.dayKeyOf(march(13, 0, 0)), '2026-03-13');
  assert.equal(policy.dayKeyOf(march(14, 23, 59)), '2026-03-14');
  assert.equal(policy.dayKeyOf(new Date(2026, 0, 5, 1, 2, 3).getTime()), '2026-01-05');
  assert.equal(policy.dayKeyOf('nope'), '');
  assert.equal(policy.dayKeyOf(NaN), '');
});

test('a stored day off is a date or nothing', () => {
  assert.equal(policy.dayOffKey('2026-03-14'), '2026-03-14');
  assert.equal(policy.dayOffKey('  2026-03-14  '), '2026-03-14');
  assert.equal(policy.dayOffKey(''), '');
  assert.equal(policy.dayOffKey(null), '');
  assert.equal(policy.dayOffKey(undefined), '');
  assert.equal(policy.dayOffKey('today'), '');
  assert.equal(policy.dayOffKey('2026-3-4'), '');
  assert.equal(policy.dayOffKey(20260314), '');
});

test('a day off only matches its own local date', () => {
  assert.equal(policy.dayOffActive('2026-03-14', march(14, 9)), true);
  assert.equal(policy.dayOffActive('2026-03-14', march(15, 0, 0)), false);
  assert.equal(policy.dayOffActive('2026-03-13', march(14, 9)), false);
  assert.equal(policy.dayOffActive('', march(14, 9)), false);
  assert.equal(policy.dayOffActive('nope', march(14, 9)), false);
});

test('a day off closes the window for that date and names the next opening', () => {
  const open = policy.activeWindowAt({ on: true, start: 8, end: 23, days: 127 }, march(14, 12));
  assert.equal(open.open, true);
  assert.equal(open.offToday, false);

  const off = policy.activeWindowAt({ on: true, start: 8, end: 23, days: 127, off: '2026-03-14' }, march(14, 12));
  assert.equal(off.open, false);
  assert.equal(off.offDay, '2026-03-14');
  assert.equal(off.offToday, true);
  assert.equal(off.todayOpen, false);
  assert.equal(off.nextText, 'Sun 08:00');
  assert.equal(off.msUntilOpen, 20 * HOUR);

  // The same stored date on the next day has aged out: the window opens.
  const tomorrow = policy.activeWindowAt({ on: true, start: 8, end: 23, days: 127, off: '2026-03-14' }, march(15, 9));
  assert.equal(tomorrow.open, true);
  assert.equal(tomorrow.offToday, false);
  assert.equal(tomorrow.msUntilClose, 14 * HOUR);
});

test('a day off before the start hour keeps the whole day closed', () => {
  const early = policy.activeWindowAt({ on: true, start: 8, end: 23, days: 127, off: '2026-03-13' }, march(13, 7));
  assert.equal(early.open, false);
  assert.equal(early.offToday, true);
  assert.equal(early.nextText, 'Sat 08:00');
  assert.equal(early.msUntilOpen, 25 * HOUR);
});

test('a day off on a weekday skips to the next scheduled day', () => {
  const fridayOff = policy.activeWindowAt({ on: true, start: 8, end: 23, days: WEEKDAYS, off: '2026-03-13' }, march(13, 10));
  assert.equal(fridayOff.open, false);
  assert.equal(fridayOff.nextText, 'Mon 08:00');
  assert.equal(fridayOff.msUntilOpen, 70 * HOUR);
  // A Saturday day off changes nothing when Saturday is not a scheduled day.
  const saturdayOff = policy.activeWindowAt({ on: true, start: 8, end: 23, days: WEEKDAYS, off: '2026-03-14' }, march(14, 12));
  assert.equal(saturdayOff.offToday, true);
  assert.equal(saturdayOff.nextText, 'Mon 08:00');
});

test('a crossing-midnight span belongs to the day it started, day off included', () => {
  const saturdayOnly = 1 << 6;
  // Sunday off: the window that started Saturday 22:00 is still open at 01:00.
  const sundayOff = policy.activeWindowAt({ on: true, start: 22, end: 2, days: saturdayOnly, off: '2026-03-15' }, march(15, 1));
  assert.equal(sundayOff.open, true);
  assert.equal(sundayOff.msUntilClose, HOUR);
  // Saturday off: its own span is gone, so 23:00 stays closed until next week.
  const saturdayOff = policy.activeWindowAt({ on: true, start: 22, end: 2, days: saturdayOnly, off: '2026-03-14' }, march(14, 23));
  assert.equal(saturdayOff.open, false);
  assert.equal(saturdayOff.offToday, true);
  assert.equal(saturdayOff.nextText, 'Sat 22:00');
  assert.equal(saturdayOff.msUntilOpen, 7 * 24 * HOUR - HOUR);
});

test('an all-day window with a day off waits for the next date', () => {
  const off = policy.activeWindowAt({ on: true, start: 8, end: 8, days: 127, off: '2026-03-14' }, march(14, 12));
  assert.equal(off.open, false);
  assert.equal(off.nextText, 'Sun 00:00');
});

test('a window that is off ignores the day off', () => {
  const win = policy.activeWindowAt({ on: false, start: 8, end: 23, days: 127, off: '2026-03-14' }, march(14, 12));
  assert.equal(win.open, true);
  assert.equal(win.allDay, true);
  assert.equal(win.offToday, true);
});

test('junk in the stored day off never closes the window', () => {
  for (const off of ['', 'nope', '2026-13-40', '  ', null, undefined]) {
    const win = policy.activeWindowAt({ on: true, start: 8, end: 23, days: 127, off }, march(14, 12));
    assert.equal(win.open, true, `${String(off)} keeps the window open`);
    assert.equal(win.offToday, false, `${String(off)} is not today`);
  }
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

test('the hours gate names the day off and the real opening', () => {
  const off = policy.activeWindowAt({ on: true, start: 8, end: 23, days: 127, off: '2026-03-14' }, march(14, 12));
  const gate = gateFromActiveWindow(off);
  assert.equal(gate.label, 'hours 08:00–23:00 · day off');
  assert.equal(gate.reason, 'active hours 08:00–23:00, day off; opens at Sun 08:00');
  assert.equal(gate.nextText, 'Sun 08:00');
  assert.equal(gate.left, 20 * HOUR);

  const weekdayOff = policy.activeWindowAt({ on: true, start: 8, end: 23, days: WEEKDAYS, off: '2026-03-13' }, march(13, 10));
  const both = gateFromActiveWindow(weekdayOff);
  assert.equal(both.label, 'hours 08:00–23:00 · weekdays · day off');
  assert.match(both.reason, /\(weekdays\), day off; opens at Mon 08:00/);

  // A window that is open has no gate, day off or not.
  const open = policy.activeWindowAt({ on: true, start: 8, end: 23, days: 127 }, march(14, 12));
  assert.equal(gateFromActiveWindow(open), null);
});

const files = {
  config: '10-config.js',
  state: '50-state.js',
  refs: '80a0-panel-refs.js',
  actions: '80a0-panel-actions.js',
  update: '80c1-panel-update.js',
  markup: '83-panel-html.js',
  panelConfig: '75-panel-config.js',
  challenges: '77-panel-challenges.js',
  theme: '81-panel-theme.js',
  queue: '90-queue.js',
  accuracy: '76-panel-accuracy.js',
};
const src = {};
for (const [name, file] of Object.entries(files)) {
  src[name] = fs.readFileSync(path.join(ROOT, 'src', file), 'utf8');
}

test('the key, the state and the setters are wired', () => {
  assert.match(src.config, /dayOff: 'autoTyperDayOff'/, 'the storage key exists');
  assert.match(src.state, /dayOff: dayOffKey\(disk\.get\(KEYS\.dayOff\)\)/, 'the state reads the key');
  assert.match(src.state, /off: session\.dayOff,/, 'the window receives the day off');
  assert.match(src.state, /function setDayOff\(value, quiet = false\)/, 'setDayOff exists');
  assert.match(src.state, /function toggleDayOff\(quiet = false\)/, 'toggleDayOff exists');
  assert.match(src.state, /dayOffActive\(session\.dayOff\) \? '' : dayKeyOf\(\)/, 'one click sets today, a second clears it');
  assert.match(src.state, /disk\.set\(KEYS\.dayOff, next\)/, 'the date is saved');
  assert.match(src.state, /disk\.remove\(KEYS\.dayOff\)/, 'clearing removes the key');
});

test('the TUNE card carries the day off row', () => {
  assert.match(src.markup, /data-field="activeDayOffRow"/, 'the button is in the markup');
  assert.match(src.markup, /data-field="dayOff"/, 'the value node is in the markup');
  assert.match(src.refs, /activeDayOffRow: pick\('\[data-field="activeDayOffRow"\]'\)/, 'refs map the button');
  assert.match(src.refs, /dayOff: pick\('\[data-field="dayOff"\]'\)/, 'refs map the value');
  assert.match(src.actions, /toggleDayOff\(\);/, 'the click toggles the day off');
  assert.match(src.update, /win\.offToday \? 'today' : 'off'/, 'the row shows today when it is set');
  assert.match(src.update, /Day off today: no races until/, 'the now row names the day off');
});

test('config export, import and the diagnostic report carry the day off', () => {
  assert.match(src.panelConfig, /off: dayOffKey\(session\.dayOff\),/, 'the exported config carries it');
  assert.match(src.challenges, /if \(hours\.off !== undefined\) setDayOff\(hours\.off, true\);/, 'import applies it');
  assert.match(src.challenges, /schedule: \(\(\) => \{/, 'the diagnostic report has a schedule block');
  assert.match(src.challenges, /dayOffToday: win\.offToday,/, 'the report names the day off state');
});

test('the windows sync the day off and the debug hook exposes it', () => {
  assert.match(src.theme, /if \(key === KEYS\.dayOff\) \{/, 'the race panel listens for the key');
  assert.match(src.queue, /if \(key === KEYS\.dayOff\) \{/, 'the garage listens for the key');
  assert.match(src.theme, /session\.dayOff = dayOffKey\(event\.newValue\)/, 'the race panel normalizes the value');
  assert.match(src.queue, /session\.dayOff = dayOffKey\(event\.newValue\)/, 'the garage normalizes the value');
  assert.match(src.accuracy, /dayOff: session\.dayOff,/, 'the debug session shows it');
});

summary('day off');
