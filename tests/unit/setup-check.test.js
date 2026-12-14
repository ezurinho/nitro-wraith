'use strict';

/*
 * The setup button must name the cause, not only say "checking". The pure
 * helper is the source of the sentence the panel paints. The history row and
 * the best line read one rule, so both are checked here.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const { setupCheckFrom, historyRowText } = loadFragment('75-panel-config.js',
  ['setupCheckFrom', 'historyRowText']);
const dayKey = (date) => {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const { bestToday, bestGapText, weekTargets, targetRun } = loadFragment('32-history.js',
  ['bestToday', 'bestGapText', 'weekTargets', 'targetRun'], { dayKey });

test('a complete setup says all clear with every measured fact', () => {
  const result = setupCheckFrom({
    account: true,
    accountText: '120 avg · 42 races',
    updateOk: true,
    updateText: 'latest 8.14.274',
    afkOk: true,
    afkText: 'visible-only',
    storageOk: true,
    storageText: 'local settings readable',
    historyOk: true,
    historyText: '12 saved · best 204 wpm',
  });
  assert.equal(result.summary, 'all clear');
  assert.equal(result.failed.length, 0);
  assert.equal(result.passed, 7);
  assert.equal(result.total, 7);
  assert.equal(result.score, '7/7');
  assert.match(result.note, /account 120 avg/);
  assert.match(result.note, /history 12 saved · best 204 wpm/);
  assert.match(result.note, /storage local settings readable/);
});

test('a failed setup names each cause and the count', () => {
  const result = setupCheckFrom({
    account: false,
    accountText: 'no data',
    updateOk: false,
    updateText: 'check failed',
    afkOk: false,
    afkText: 'blocked · off',
    storageOk: true,
    storageText: 'local settings readable',
    historyOk: false,
    historyText: 'no saved races yet',
  });
  assert.equal(result.summary, '4 to review');
  assert.equal(result.failed.length, 4);
  assert.equal(result.score, '3/7');
  assert.match(result.note, /account \(no data\)/);
  assert.match(result.note, /update \(check failed\)/);
  assert.match(result.note, /afk \(blocked · off\)/);
  assert.match(result.note, /history \(no saved races yet\)/);
  assert.doesNotMatch(result.note, /storage/);
});

test('a storage failure is reported even when the other facts pass', () => {
  const result = setupCheckFrom({
    account: true,
    accountText: '120 avg',
    updateOk: true,
    updateText: 'latest',
    afkOk: true,
    afkText: 'visible-only',
    storageOk: false,
    storageText: 'write blocked',
    historyOk: true,
    historyText: '3 saved · best 198 wpm',
  });
  assert.equal(result.summary, '1 to review');
  assert.match(result.note, /storage \(write blocked\)/);
});

test('a missing panel and a failed claim are named', () => {
  const result = setupCheckFrom({
    account: true,
    accountText: '120 avg',
    updateOk: true,
    updateText: 'latest',
    afkOk: true,
    afkText: 'visible-only',
    panelOk: false,
    panelText: 'not mounted',
    claimOk: false,
    claimText: 'on · last attempt failed; retry later',
    historyOk: true,
    historyText: '3 saved · best 198 wpm',
  });
  assert.equal(result.summary, '2 to review');
  assert.match(result.note, /panel \(not mounted\)/);
  assert.match(result.note, /claim \(on · last attempt failed; retry later\)/);
  assert.equal(result.rows.length, 7, 'seven setup facts are checked');
  assert.equal(result.score, '5/7');
});

test('the best of today ignores other days, a bad row and a missing sample', () => {
  const now = new Date(2026, 11, 14, 12, 0, 0).getTime();
  const rows = [
    { wpm: 190, target: 196, at: now - 3600e3 },
    { wpm: 204.4, target: 196, at: now - 600e3 },
    { wpm: 999, target: 196, at: now - 86400e3 },
    { wpm: null, target: 196, at: now - 60e3 },
    { wpm: 120, at: now - 30e3 },
  ];
  const best = bestToday(rows, now);
  assert.equal(best.wpm, 204.4);
  assert.equal(best.target, 196);
  assert.equal(bestGapText(best), 'wpm · +8 vs target');
  assert.equal(bestToday([], now), null);
  assert.equal(bestToday([{ wpm: 180, target: 196, at: now - 86400e3 }], now), null);
});

test('the seven-day target share counts only races with a real target', () => {
  const now = new Date(2026, 11, 14, 12, 0, 0).getTime();
  const rows = [
    { wpm: 200, target: 196, at: now - 3600e3 },
    { wpm: 190, target: 196, at: now - 7200e3 },
    { wpm: 198, target: 196, at: now - 86400e3 },
    { wpm: 210, target: 196, at: now - 8 * 86400e3 },
    { wpm: 250, target: 0, at: now - 60e3 },
    { wpm: 205, at: now - 120e3 },
    { wpm: null, target: 196, at: now - 180e3 },
  ];
  const week = weekTargets(rows, now);
  assert.equal(week.races, 3, 'a missing target, a missing WPM and an old row are not counted');
  assert.equal(week.on, 2);
  assert.equal(week.pct, 67);
  assert.equal(weekTargets([], now), null);
  assert.equal(weekTargets([{ wpm: 210, target: 196, at: now - 8 * 86400e3 }], now), null);
});

test('the target run counts back from the latest race and keeps the best of the week', () => {
  const now = new Date(2026, 11, 14, 12, 0, 0).getTime();
  const rows = [
    { wpm: 200, target: 196, at: now - 5 * 3600e3 },
    { wpm: 200, target: 196, at: now - 4 * 3600e3 },
    { wpm: 190, target: 196, at: now - 3 * 3600e3 },
    { wpm: 199, target: 196, at: now - 2 * 3600e3 },
    { wpm: 198, target: 196, at: now - 3600e3 },
  ];
  const run = targetRun(rows, now);
  assert.equal(run.run, 2, 'the two latest races met the target; the miss breaks the run');
  assert.equal(run.best, 2, 'the first two races are the longest run');
  assert.equal(run.races, 5);
  assert.equal(targetRun([], now), null);
  assert.equal(targetRun([{ wpm: 190, target: 196, at: now - 600e3 }], now), null,
    'a week without an on-target race hides the line');
});

test('a target run is read in order even when the saved rows are not', () => {
  const now = new Date(2026, 11, 14, 12, 0, 0).getTime();
  const rows = [
    { wpm: 198, target: 196, at: now - 600e3 },
    { wpm: 190, target: 196, at: now - 1800e3 },
    { wpm: 200, target: 196, at: now - 1200e3 },
  ];
  const run = targetRun(rows, now);
  assert.equal(run.run, 2, 'the latest two rows are on target after sorting, not in file order');
  assert.equal(run.best, 2);
});

test('a target run ignores old rows, a missing target and a broken WPM', () => {
  const now = new Date(2026, 11, 14, 12, 0, 0).getTime();
  const rows = [
    { wpm: 210, target: 196, at: now - 8 * 86400e3 },
    { wpm: 250, target: 0, at: now - 60e3 },
    { wpm: null, target: 196, at: now - 120e3 },
    { wpm: 200, target: 196, at: now - 200e3 },
    { wpm: 201, target: 196, at: now - 300e3 },
  ];
  const run = targetRun(rows, now);
  assert.equal(run.races, 2, 'only the two counted races of the window are data');
  assert.equal(run.run, 2);
  assert.equal(run.best, 2);
  assert.equal(targetRun([{ wpm: 250, target: 0, at: now - 60e3 }], now), null);
});

test('the run falls to zero when the last counted race missed its target', () => {
  const now = new Date(2026, 11, 14, 12, 0, 0).getTime();
  const rows = [
    { wpm: 200, target: 196, at: now - 3 * 3600e3 },
    { wpm: 200, target: 196, at: now - 2 * 3600e3 },
    { wpm: 188, target: 196, at: now - 3600e3 },
  ];
  const run = targetRun(rows, now);
  assert.equal(run.run, 0, 'a miss is zero now, not the old run');
  assert.equal(run.best, 2, 'the week still reports its best run');
});

test('the history row counts saved races, not only today', () => {
  assert.equal(historyRowText(0, null, null, null), 'no saved races yet');
  assert.equal(historyRowText(9, null, { pct: 67 }, { run: 2 }),
    '9 saved · none today · 67% on target · run 2');
  assert.equal(historyRowText(4, { wpm: 204.4 }, { pct: 75 }, { run: 0 }),
    '4 saved · best 204.4 wpm · 75% on target · run 0');
  assert.equal(historyRowText(2, null, null, null), '2 saved · none today');
});

test('the best line, the target line and the history row are wired into the shipped UI', () => {
  const root = path.resolve(__dirname, '..', '..');
  const panel = fs.readFileSync(path.join(root, 'src', '83-panel-html.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'src', '79-panel-css.js'), 'utf8');
  const config = fs.readFileSync(path.join(root, 'src', '75-panel-config.js'), 'utf8');
  const live = fs.readFileSync(path.join(root, 'src', '80b2-panel-live.js'), 'utf8');
  assert.match(panel, /class="best-line" data-field="bestLine" hidden/);
  assert.match(panel, /data-field="bestWpm"/);
  assert.match(panel, /data-field="bestNote"/);
  assert.match(panel, /class="target-line" data-field="targetLine" hidden/);
  assert.match(panel, /data-field="targetPct"/);
  assert.match(panel, /data-field="targetNote"/);
  assert.match(panel, /class="form-lines"/);
  assert.match(css, /\.best-line/);
  assert.match(css, /\.best-line b \{ font: 700 15px/);
  assert.match(css, /\.target-line b, \.target-run b \{ font: 700 15px/);
  assert.match(css, /\.form-lines \{ display: grid/);
  assert.match(config, /\$\{week\.pct\}% on target/);
  assert.match(panel, /class="target-run" data-field="targetRunLine" hidden/);
  assert.match(panel, /data-field="targetRun"/);
  assert.match(panel, /data-field="targetRunNote"/);
  assert.match(css, /\.target-run\[data-span="1"\] \{ grid-column: 1 \/ -1; \}/);
  assert.match(live, /const run = targetRun\(raceHistory\)/);
  assert.match(live, /in a row · best \$\{run\.best\}/);
  assert.match(config, /const run = targetRun\(raceHistory\)/);
  assert.match(config, /historyText = historyRowText\(saved, best, week, run\)/);
  assert.match(config, /historyOk,/);
  assert.doesNotMatch(css, /linear-gradient|box-shadow/);
});

test('the setup strip, the health score and the garage row are wired', () => {
  const root = path.resolve(__dirname, '..', '..');
  const panel = fs.readFileSync(path.join(root, 'src', '83-panel-html.js'), 'utf8');
  const garage = fs.readFileSync(path.join(root, 'src', '89-queue-garage-html.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'src', '79-panel-css.js'), 'utf8');
  assert.match(panel, /class="setup-strip"/);
  assert.match(panel, /data-act="setup-check"/);
  assert.match(panel, /data-field="setupScore"/);
  assert.match(panel, /data-field="setupNote"/);
  assert.match(panel, /data-field="healthScore"/);
  assert.match(garage, /data-f="setupRow"/);
  assert.match(garage, /data-f="setupScore"/);
  assert.match(css, /\.setup-strip/);
  assert.match(css, /\.setup-scoreline/);
  assert.doesNotMatch(css, /linear-gradient|box-shadow/);
});

summary('setup check');
