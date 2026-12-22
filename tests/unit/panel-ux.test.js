'use strict';

// UI pass: the panel and the garage read better on every width.
// These checks read the shipped source files, so a later edit cannot drop
// the layout, the state colors, the copy feedback or the narrow rules.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test, summary } = require('./harness');

const ROOT = path.join(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8').replace(/\r\n?/g, '\n');

const css = read('79-panel-css.js');
const html = read('83-panel-html.js');
const live = read('80b2-panel-live.js');
const update = read('80c1-panel-update.js');
const actions = read('80a0-panel-actions.js');
const rail = read('82-panel-rail.js');
const history = read('32-history.js');
const challenges = read('77-panel-challenges.js');
const queue = read('90-queue.js');
const garage = read('89-queue-garage-html.js');

test('the today stats stack the label over the value and never wrap mid-line', () => {
  assert.match(css, /\.best-line, \.target-line, \.target-run \{[^}]*flex-wrap: wrap;/);
  assert.match(css, /\.best-k \{[^}]*flex: 0 0 100%;[^}]*white-space: nowrap;/);
  assert.match(css, /\.form-lines \{[^}]*gap: 8px 10px;/);
});

test('narrow screens keep the big numbers whole and stack the small stats', () => {
  const narrow = css.slice(css.indexOf('@media (max-width: 330px) {\n          .head .mark'));
  assert.ok(narrow.length > 0, 'the narrow block exists');
  assert.match(narrow, /\.head \.mark \{ display: none; \}/);
  assert.match(narrow, /\.v-stats \.hg-live b \{ font-size: 34px; \}/);
  assert.match(narrow, /\.v-stats \.hg-acc b \{ font-size: 26px; \}/);
  assert.match(narrow, /\.races-line \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); \}/);
  assert.match(narrow, /\.form-lines \{ grid-template-columns: 1fr; \}/);
  assert.match(narrow, /\.hist-swing \{ white-space: normal; overflow: visible; \}/);
});

test('the header keeps the status mark and the state fact carries its color', () => {
  const hideRules = css.match(/\.head \.mark \{ display: none; \}/g) || [];
  assert.equal(hideRules.length, 1, 'the mark is hidden only on narrow screens');
  assert.ok(css.indexOf('.head .mark { display: none; }') > css.indexOf('@media (max-width: 330px)'), 'the hide rule lives in the narrow block');
  assert.match(css, /\.v-stats \.live-facts \.fact b\[data-state="racing"\] \{ color: var\(--acc\); \}/);
  assert.match(css, /\.v-stats \.live-facts \.fact b\[data-state="paused"\],\s*\.v-stats \.live-facts \.fact b\[data-state="stopped"\] \{ color: var\(--warn\); \}/);
  assert.match(css, /\.v-stats \.live-facts \.fact b\[data-state="break"\] \{ color: var\(--info\); \}/);
  assert.match(update, /panel\.refs\.factState\.dataset\.state = runState/);
});

test('the live card marks a running race with a border and a live dot', () => {
  assert.match(css, /\.panel\[data-state="running"\] \.v-stats \.live-card \{ border-color: color-mix\(in srgb, var\(--acc\) 30%, transparent\); \}/);
  assert.match(css, /\.panel\[data-state="running"\] \.v-stats \.hg-live span::before \{[^}]*animation: nt-pulse/);
  assert.match(css, /\.panel\[data-motion="standard"\] \.v-stats \.hg-live span::before,/);
  assert.match(css, /\.panel\[data-motion="calm"\] \.v-stats \.hg-live span::before,/);
  assert.match(css, /\.panel \.v-stats \.hg-live span::before,\s*\.panel\[data-theme="rgb"\]/);
});

test('every theme swatch shows its own accent bar', () => {
  assert.match(css, /\.theme i::after \{[^}]*background: var\(--sw, #35ea86\);/);
  for (const [name, color] of [
    ['paper', '#2f6b4f'], ['carbon', '#35ea86'], ['aurora', '#3fe0c5'],
    ['sunset', '#ff9a5c'], ['ice', '#66e3ff'], ['violet', '#c08bff'], ['rgb', '#b06bff'],
  ]) {
    assert.match(css, new RegExp(`\\.theme i\\.sw-${name} \\{[^}]*--sw: ${color};`), `${name} swatch`);
  }
});

test('TUNE section heads stay on top while the list scrolls', () => {
  assert.match(css, /\.tune-sec-h \{[^}]*position: sticky;[^}]*top: 0;[^}]*background: var\(--bg-hi\);/);
});

test('LOG groups its cards under short headings and keeps the history card first', () => {
  for (const label of ['History', 'Sessions', 'Week', 'Rewards', 'Calibration', 'Today']) {
    assert.ok(html.includes(`<div class="log-sec-h"`) && html.includes(`>${label}</div>`), `${label} heading`);
  }
  assert.match(html, /<div class="log-sec-h" data-first="1">History<\/div>\s*<div class="log-sec-h" data-log-sec="sessions">Sessions<\/div>/);
  assert.match(rail, /logView\.querySelector\('\[data-log-sec="sessions"\]'\) \|\| logView\.querySelector\('\.card'\)/);
  assert.match(css, /\.log-sec-h \{[^}]*text-transform: lowercase;[^}]*color: var\(--acc\);/);
});

test('focus rings stay visible on the filter, what-if and config fields', () => {
  assert.equal(/\.whatif-field \.num:focus \{ outline: none;/.test(css), false, 'what-if focus keeps its ring');
  assert.match(css, /\.whatif-field \.num:focus-visible \{ outline: 2px solid var\(--acc\); outline-offset: 1px; \}/);
  assert.match(css, /\.cfg-text:focus-visible \{ outline: 2px solid var\(--acc\); outline-offset: 1px;/);
  assert.match(css, /\.tune-search:focus-within \{[^}]*outline: 2px solid var\(--acc\);/);
  assert.match(css, /\.log-search:focus-within \{[^}]*outline: 2px solid var\(--acc\);/);
});

test('copy buttons say copied for a moment and then go back', () => {
  assert.match(live, /function flashCopied\(button, ok = true\)/);
  assert.match(live, /button\.textContent = ok \? 'copied' : 'failed';/);
  assert.match(live, /button\.dataset\.copied = ok \? '1' : '0';/);
  assert.match(live, /flashCopied\(panel\.refs && panel\.refs\.recapCopy\)/);
  assert.match(live, /flashCopied\(panel\.refs && panel\.refs\.sessCopy\)/);
  assert.match(history, /flashCopied\(panel\.refs && panel\.refs\.weekCopy\)/);
  assert.match(challenges, /function exportConfig\(button\)/);
  assert.match(challenges, /function exportDiagnostics\(button\)/);
  assert.match(challenges, /flashCopied\(button, false\)/);
  assert.match(actions, /exportConfig\(chip\)/);
  assert.match(actions, /exportDiagnostics\(chip\)/);
  assert.match(css, /\.act\[data-copied="1"\], \.act\[data-copied="1"\]:hover \{ color: var\(--acc\); border-color: var\(--acc\); background: var\(--acc-dim\); \}/);
});

test('copy stats sits in the action row where the Live view can reach it', () => {
  const actionsBlock = html.slice(html.indexOf('<div class="actions">'), html.indexOf('<div class="grip"'));
  assert.ok(actionsBlock.includes('data-field="sessCopy"'), 'copy stats is in the action row');
  assert.equal(html.includes('class="act sess-copy" type="button" data-field="sessCopy" title="Copy this session\'s stats to the clipboard: races, average WPM, accuracy, peak, target, XP and cash">copy stats</button>'), false, 'the hidden header copy is gone');
  assert.match(css, /\.actions \.sess-copy \{ flex: none; padding: 9px 10px; font-size: 9px; \}/);
  assert.equal(/\.v-stats \.live-card \.sess-copy \{ display: none; \}/.test(css), false, 'the Live view no longer hides it');
});

test('the garage puts the main action first and groups its rows', () => {
  const acts = garage.slice(garage.indexOf('<div class="acts">'), garage.indexOf('<div class="made">'));
  const order = ['data-act="race"', 'data-act="resume"', 'data-act="box"', 'data-act="afk"', 'data-act="stop"', 'data-act="diag"'];
  let at = -1;
  for (const token of order) {
    const next = acts.indexOf(token);
    assert.ok(next > at, `${token} comes after the previous action`);
    at = next;
  }
  assert.match(queue, /qpanel\.acts\.insertBefore\(primaryButton, qpanel\.acts\.firstElementChild\)/);
  assert.match(queue, /acts: root\.querySelector\('\.acts'\)/);
  assert.match(garage, /\.act\.primary, \.act\.ghost\.primary \{ flex-basis: 100%; color: var\(--ink\);/);
  assert.match(garage, /\.act \{ flex: 1 1 calc\(50% - 4px\);/);
  assert.match(garage, /\.r\[data-f="boxRow"\], \.r\[data-f="dayRow"\], \.r\[data-f="themeRow"\] \{/);
  assert.ok(garage.includes('data-f="boxRow"'), 'mystery box row starts the rewards group');
  assert.ok(garage.includes('data-f="themeRow"'), 'theme row starts the panel group');
});

test('the garage fits a narrow screen and confirms a copy', () => {
  assert.match(garage, /\.h > span:nth-child\(2\) \{ min-width: 0; flex: 1 1 auto; \}/);
  assert.match(garage, /\.t \{[^}]*white-space: nowrap;/);
  const narrowAt = garage.indexOf('@media (max-width: 360px)');
  assert.ok(narrowAt > 0, 'the narrow block exists');
  const narrow = garage.slice(narrowAt, garage.indexOf('</style>', narrowAt));
  assert.ok(narrow.includes('.h .mark { display: none; }'), 'the mark hides on narrow screens');
  assert.ok(narrow.includes('.t { font-size: 13px; letter-spacing: .08em; }'), 'the title shrinks on narrow screens');
  assert.ok(narrow.includes('.gc-copy b { white-space: normal; }'), 'the context title wraps on narrow screens');
  assert.ok(narrow.includes('.qhero span { font-size: 11px; letter-spacing: .06em; }'), 'the hero label shrinks on narrow screens');
  assert.match(garage, /\.act\[data-copied="1"\] \{ color: var\(--acc\); border-color: var\(--acc\); background: var\(--acc-dim\); \}/);
  assert.match(queue, /refs\.diagBtn\.dataset\.copied = copied \? '1' : '0';/);
});

summary('panel ux');
