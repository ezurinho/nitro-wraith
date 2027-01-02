'use strict';

// Pit Wall is the 8.70.0 visual identity: deep ink navy, warm chalk ink,
// signal orange, a slanted number plate, a horizontal tab bar, a timing-board
// hero with an accuracy ring and chamfered one-click presets. These checks
// pin the parts that make it a new system instead of a palette swap.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8').replace(/\r\n?/g, '\n');
const src = (name) => read(path.join('src', name));

const css = src('79-panel-css.js');
const garage = src('89-queue-garage-html.js');
const html = src('83-panel-html.js');
const live = src('80b2-panel-live.js');
const design = read('DESIGN.md');
const readme = read('README.md');

test('the palette is a new dark navy and signal orange identity', () => {
  assert.match(css, /\.panel\s*\{[^}]*--acc:\s*#ff6b35;/);
  assert.match(css, /\.panel\s*\{[^}]*--acc-2:\s*#ffc266;/);
  assert.match(css, /\.panel\s*\{[^}]*--ink:\s*#f4efe2;/);
  assert.match(css, /\.panel\s*\{[^}]*--info:\s*#56d9e8;/);
  assert.match(css, /\.panel\s*\{[^}]*background:\s*#07121b;/);
  assert.match(css, /\.hg\s*\{[^}]*background:\s*#0a1722;/);
  assert.match(css, /--font-ui:\s*'Bahnschrift'/);
  assert.match(css, /--font-mono:\s*var\(--font-ui\);/);
  assert.match(garage, /--acc:\s*#ff6b35;/);
  assert.match(garage, /--font-ui:\s*'Bahnschrift'/);
  assert.match(garage, /--font-mono:\s*var\(--font-ui\);/);
});

test('the header uses a slanted number plate and uppercase wordmark', () => {
  assert.match(css, /\.panel \.mark \{[^}]*clip-path:\s*polygon\(14% 0, 100% 0, 86% 100%, 0 100%\);/);
  assert.match(css, /\.panel \.mark \{[^}]*background:\s*var\(--acc\);/);
  assert.match(css, /\.panel \.title \{[^}]*text-transform:\s*uppercase;/);
  assert.match(css, /\.panel \.title \{[^}]*letter-spacing:\s*\.05em;/);
  assert.match(html, /<span class="mark" aria-hidden="true">\s*<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-linecap="square"/);
  assert.match(garage, /\.p \.mark \{[^}]*clip-path:\s*polygon\(14% 0, 100% 0, 86% 100%, 0 100%\);/);
});

test('the vertical rail became a horizontal tab bar with visible labels', () => {
  assert.match(css, /\.panel \.rail \{[^}]*flex-direction:\s*row;/);
  assert.match(css, /\.panel \.rail-btn \{[^}]*display:\s*flex;/);
  assert.match(css, /\.panel \.rail-btn::after \{[^}]*content:\s*attr\(data-label\);/);
  assert.match(css, /\.panel \.rail-btn::after \{[^}]*position:\s*static;/);
  assert.match(css, /\.panel \.rail-glide \{[^}]*bottom:\s*0;/);
  assert.match(css, /\.panel \.rail\[data-index="3"\] \.rail-glide \{ transform: translateX\(300%\); \}/);
});

test('the hero is a timing board with an accuracy ring painted from live data', () => {
  assert.match(html, /<svg class="acc-ring" viewBox="0 0 44 44"/);
  assert.match(html, /data-field="accRing"[^>]*pathLength="100"[^>]*stroke-dasharray="0 100"/);
  assert.match(css, /\.panel \.v-stats \.hg-live b \{[^}]*font-size:\s*46px;/);
  assert.match(css, /\.panel \.hg-acc \{[^}]*display:\s*grid;/);
  assert.match(css, /\.panel \.acc-ring-fill \{[^}]*stroke:\s*var\(--acc\);/);
  assert.match(live, /panel\.refs\.accRing\.style\.strokeDasharray = `\$\{pct\} 100`;/);
  assert.match(src('80a0-panel-refs.js'), /accRing: pick\('\[data-field="accRing"\]'\)/);
});

test('presets and cards use flat chamfered geometry instead of rounded glass', () => {
  assert.match(css, /\.panel \.preset \{[^}]*clip-path:\s*polygon\(0 0, calc\(100% - 5px\) 0, 100% 5px, 100% 100%, 0 100%\);/);
  assert.match(css, /\.panel \.preset\[aria-pressed="true"\] \{[^}]*background:\s*var\(--acc\);/);
  assert.match(css, /\.panel \.card \{[^}]*border-radius:\s*2px;/);
  assert.match(css, /\.panel \.toggle \{[^}]*clip-path:\s*polygon\(0 0, calc\(100% - 9px\) 0, 100% 9px, 100% 100%, 0 100%\);/);
  assert.match(garage, /\.p \.preset \{[^}]*clip-path:\s*polygon/);
  const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(/gradient|shadow/i.test(strip(css.slice(css.indexOf('8.70.0: Pit Wall')))), false, 'the Pit Wall block stays flat');
  assert.equal(/gradient|shadow/i.test(strip(garage.slice(garage.indexOf('8.70.0: Pit Wall')))), false, 'the garage Pit Wall block stays flat');
});

test('the footer is neutral and the first run explains itself', () => {
  assert.ok(html.includes('NITRO WRAITH · MIT'));
  assert.ok(garage.includes('NITRO WRAITH · MIT'));
  assert.ok(html.includes('class="made"') && garage.includes('class="made"'));
  assert.ok(html.includes('Sign in to Nitro Type, pick a preset, press Start.'));
  assert.ok(html.includes('class="card setup-card"') && html.includes('class="setup-steps"'));
  assert.ok(html.includes('First run') && html.includes('Nothing personal is stored in the script.'));
});

test('docs describe the new identity, presets and setup', () => {
  assert.ok(design.includes('Pit Wall'));
  assert.ok(design.includes('Bahnschrift'));
  assert.ok(design.includes('one family'));
  assert.ok(design.includes('--font-mono'));
  assert.ok(design.includes('#ff6b35'));
  assert.ok(design.includes('horizontal tab bar') || design.includes('horizontal tabs'));
  assert.ok(design.includes('accuracy ring'));
  assert.ok(design.includes('presets'));
  assert.ok(readme.includes('Pit Wall'));
  assert.ok(readme.includes('preset'));
  assert.ok(readme.includes('First run') || readme.includes('first run'));
  assert.ok(readme.includes('NITRO WRAITH · MIT'));
});

test('the live card shows the warm-up ramp, sector ticks and focus ring', () => {
  assert.ok(html.includes('data-field="rampLine"') && html.includes('data-field="rampStep"'), 'ramp markup');
  assert.ok(html.includes('class="prog-ticks"'), 'sector ticks markup');
  const refs = src('80a0-panel-refs.js');
  assert.ok(refs.includes('rampLine: pick') && refs.includes('rampStep: pick'), 'ramp refs');
  assert.ok(live.includes('sessionRampWpm(session.races)'), 'ramp paint uses the real ramp target');
  assert.ok(live.includes('session.races < rampRaces'), 'ramp hides after the ramp races');
  assert.ok(css.includes('.panel .ramp-line') && css.includes('.panel .ramp-line[hidden]'), 'ramp style');
  assert.ok(css.includes('.panel .prog-ticks') && css.includes('.panel .prog-ticks b'), 'sector tick style');
  assert.ok(css.includes('.panel .preset:focus-visible'), 'preset focus ring');
  assert.ok(css.includes('100dvh'), 'dynamic mobile viewport height');
  assert.ok(html.includes('data-field="focusAnnounce"'), 'live region stays for preset announcements');
});


test('mobile controls use touch manipulation and micro breaks have their own state copy', () => {
  assert.match(css, /\.panel button, \.panel \[role="button"\][^{]*\{[^}]*touch-action:\s*manipulation;/);
  assert.match(css, /-webkit-tap-highlight-color:\s*transparent;/);
  assert.match(garage, /\.p button, \.p \[role="button"\][^{]*\{[^}]*touch-action:\s*manipulation;/);
  assert.match(live, /if \(input\.microBreak\)/);
  assert.match(live, /title: 'Micro break'/);
  assert.match(live, /Stand up for 1 min/);
  assert.match(live, /microBreak: session\.microBreak === true/);
  assert.match(html, /1 min micro breaks at 20 and 41 min/);
});

summary('pit wall');
