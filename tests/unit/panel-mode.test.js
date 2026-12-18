'use strict';

// Round 81: Simple / Advanced view mode. Simple is the default and hides the
// rail, the gear and the other views; Advanced opens every tab and card. The
// choice is saved in localStorage. Also the achievements "today" counter.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');

const { achievementsToday } = loadFragment('37-achievements.js', ['achievementsToday']);

test('achievementsToday counts only claims made on the given local day', () => {
  assert.equal(achievementsToday({ todayKey: '2026-12-18', todayCount: 3 }, '2026-12-18'), 3);
  assert.equal(achievementsToday({ todayKey: '2026-12-17', todayCount: 3 }, '2026-12-18'), 0);
  assert.equal(achievementsToday({ todayKey: '2026-12-18', todayCount: 0 }, '2026-12-18'), 0);
  assert.equal(achievementsToday(null, '2026-12-18'), 0);
  assert.equal(achievementsToday({}, '2026-12-18'), 0);
});

test('shipped wiring: mode toggle, saved choice and simple-mode CSS', () => {
  const html = read('83-panel-html.js');
  const refs = read('80a0-panel-refs.js');
  const state = read('80a2-panel-state.js');
  const actions = read('80a0-panel-actions.js');
  const create = read('80a1-panel-create.js');
  const css = read('79-panel-css.js');
  const config = read('10-config.js');
  assert.match(html, /data-ui="simple"/);
  assert.match(html, /class="uimode" type="button" data-act="ui-mode" data-field="uiMode" aria-pressed="false"/);
  assert.match(refs, /uiMode: pick\('\[data-field="uiMode"\]'\)/);
  assert.match(config, /uiMode: 'autoTyperUiMode'/);
  assert.match(state, /function applyUiMode\(mode, options = \{\}\)/);
  assert.match(state, /function cycleUiMode\(\)/);
  assert.match(state, /disk\.set\(KEYS\.uiMode, next\)/);
  assert.match(actions, /panel\.refs\.uiMode\.addEventListener\('click'/);
  assert.match(create, /applyUiMode\(disk\.get\(KEYS\.uiMode\) === 'advanced' \? 'advanced' : 'simple', \{ persist: false \}\)/);
  assert.match(css, /\.panel\[data-ui="simple"\] \.rail \{ display: none; \}/);
  assert.match(css, /\.panel\[data-ui="simple"\] \.actions \.gear \{ display: none; \}/);
  assert.match(css, /\.panel\[data-ui="simple"\] \.v-tune,/);
  assert.match(css, /\.panel\[data-ui="simple"\] \.v-stats \.recap-card,/);
  assert.match(css, /\.panel\.ui-swap \.views \{ animation: nt-ui-swap \.18s ease both; \}/);
  assert.match(css, /@keyframes nt-ui-swap \{ from \{ opacity: 0; transform: translateY\(4px\); \} to \{ opacity: 1; transform: none; \} \}/);
});

test('shipped wiring: achievements today row and counter', () => {
  const html = read('83-panel-html.js');
  const refs = read('80a0-panel-refs.js');
  const challenges = read('77-panel-challenges.js');
  const queue = read('90-queue.js');
  assert.match(html, /data-field="achToday"/);
  assert.match(refs, /achToday: pick\('\[data-field="achToday"\]'\)/);
  assert.match(challenges, /achievementsToday\(view, todayKey\(\)\)/);
  assert.match(queue, /todayCount: achievementsToday\(now, todayKey\(\)\) \+ 1/);
  assert.match(queue, /todayCount: achievementsToday\(achRead\(\), todayKey\(\)\) \+ 1/);
});

summary('panel mode');
