'use strict';

/*
 * The two skins live in different fragments: the big panel declares its
 * themes in `src/79-panel-css.js` and the garage repeats them in
 * `src/89-queue-garage-html.js`
 * because each has its own shadow root. Copying by hand invites a
 * theme to end up half-done between panels, so this test compares the two
 * declarations token by token without opening Chrome.
 *
 * Carbon case: the garage does not declare `[data-theme="carbon"]`; that theme lives in
 * its base `.p` block, with two deliberate differences this test pins:
 * `--dim` goes up to be readable on the race page and the tokens that the
 * garage does not draw (medals, card, ink over accent) are not repeated.
 *
 *   npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test, summary } = require('./harness');

const SRC = path.join(__dirname, '..', '..', 'src');

const THEMED = ['aurora', 'sunset', 'ice', 'violet', 'rgb'];

const PANEL_ONLY = ['--card', '--card-rule', '--ink-on-acc', '--ink-warn-hi', '--medal-1', '--medal-2', '--medal-3'];

function read(name) {
  return fs.readFileSync(path.join(SRC, name), 'utf8').replace(/\r\n?/g, '\n');
}

function tokens(body) {
  const clean = body.replace(/\/\*[\s\S]*?\*\//g, '');
  const map = new Map();
  for (const m of clean.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) map.set(m[1], m[2].trim());
  return map;
}

function themeBlocks(text, selector) {
  const blocks = new Map();
  const re = new RegExp(selector + '\\[data-theme="([a-z]+)"\\]\\s*\\{([^}]*)\\}', 'g');
  for (const m of text.matchAll(re)) blocks.set(m[1], tokens(m[2]));
  return blocks;
}

function baseBlock(text, selector) {
  const match = new RegExp('\\n[ \\t]*' + selector + ' \\{').exec(text);
  assert.ok(match, `missing ${selector}`);
  const open = text.indexOf('{', match.index);
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth += 1;
    else if (text[i] === '}' && --depth === 0) return tokens(text.slice(open + 1, i));
  }
  throw new Error(`unbalanced ${selector}`);
}

const panel = read('79-panel-css.js');
const garage = read('89-queue-garage-html.js');

test('the garage repeats every themed palette token for token', () => {
  const panelThemes = themeBlocks(panel, '\\.panel');
  const garageThemes = themeBlocks(garage, '\\.p');
  for (const theme of THEMED) {
    const fromPanel = panelThemes.get(theme) || new Map();
    const fromGarage = garageThemes.get(theme) || new Map();
    assert.ok(fromPanel.size > 0, `the panel does not theme ${theme}`);
    assert.ok(fromGarage.size > 0, `the garage does not theme ${theme}`);
    const diffs = [];
    for (const [name, value] of fromPanel) {
      if (fromGarage.get(name) !== value) diffs.push(`${name}: panel ${value} vs garage ${fromGarage.get(name) || 'missing'}`);
    }
    for (const name of fromGarage.keys()) if (!fromPanel.has(name)) diffs.push(`${name}: only in the garage`);
    assert.deepEqual(diffs, [], `${theme} drifted between the sheets`);
  }
});

test('the carbon base agrees apart from the garage\'s lifted dim', () => {
  const fromPanel = baseBlock(panel, '\\.panel');
  const fromGarage = baseBlock(garage, '\\.p');
  const drift = [...fromPanel.keys()].filter((name) => name !== '--dim'
    && fromGarage.has(name) && fromGarage.get(name) !== fromPanel.get(name));
  assert.deepEqual(drift, [], 'carbon drifted between the sheets');
  const missing = [...fromPanel.keys()].filter((name) => !fromGarage.has(name)).sort();
  assert.deepEqual(missing, [...PANEL_ONLY].sort(), 'the garage stops repeating a base token');
  assert.deepEqual([...fromGarage.keys()].filter((name) => !fromPanel.has(name)), [],
    'the garage declares a base token the panel does not');
});

test('a new install opens on the dark base skin', () => {
  const profile = read('30-profile.js');
  const order = /const THEMES = \[([^\]]+)\]/.exec(profile);
  assert.ok(order, 'the theme order is missing');
  assert.equal(order[1].split(',')[0].trim().replace(/'/g, ''), 'carbon',
    'carbon is not the first theme');
  assert.match(profile, /disk\.get\(KEYS\.panelTheme, 'carbon'\)/,
    'the saved theme does not fall back to carbon');
  assert.match(profile, /return THEMES\.includes\(saved\) \? saved : 'carbon'/,
    'an unknown saved theme does not fall back to carbon');
  assert.match(profile, /saved === 'paper' && !disk\.get\(KEYS\.themeDarkOnce/,
    'the old paper default is not moved to carbon once');
  // The first move wrote its marker even when the user never picked paper, so
  // a profile that still says paper needs a second, separate migration.
  assert.match(profile, /saved === 'paper' && !disk\.get\(KEYS\.themeCarbonOnce/,
    'a profile still on paper is not moved to carbon again');
  assert.match(profile, /disk\.set\(KEYS\.themeCarbonOnce, '1'\)/,
    'the second migration does not write its own marker');
  assert.doesNotMatch(profile, /disk\.set\(KEYS\.panelTheme, 'paper'\)/,
    'the profile still forces paper');
  const carbon = baseBlock(panel, '\\.panel');
  assert.ok(carbon.size > 10, 'the panel base skin is not a full palette');
  const light = themeBlocks(panel, '\\.panel').get('paper');
  assert.ok(light && light.size > 0, 'paper is not an opt-in block');
  assert.notEqual(carbon.get('--bg-hi'), light.get('--bg-hi'), 'the light and dark bases match');
});

summary('palette parity');
