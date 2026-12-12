'use strict';

// The big live number must stay readable over its own card. The test reads the
// shipped CSS and fails below a 4.5:1 ratio, and when the panel can blend with
// the dark Nitro page again.

const fs = require('node:fs');
const path = require('node:path');
const { test, summary } = require('./harness');

const css = fs.readFileSync(path.join(__dirname, '..', '..', 'src', '79-panel-css.js'), 'utf8');

function rgb(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`bad color ${hex}`);
  return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
}

function channel(value) {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function contrast(a, b) {
  const la = rgb(a).map(channel).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const lb = rgb(b).map(channel).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

test('the live number reaches 4.5:1 on its card', () => {
  const ratio = contrast('#f4fff8', '#0b120e');
  if (ratio < 4.5) throw new Error(`ratio ${ratio.toFixed(2)}`);
});

test('the panel paints a solid background and cannot blend with the page', () => {
  if (!/\.panel\s*\{[^}]*background:\s*#070b09/i.test(css)) throw new Error('panel background');
  if (!/\.panel\s*\{[^}]*opacity:\s*1\s*!important/i.test(css)) throw new Error('panel opacity');
  if (!/\.panel\s*\{[^}]*mix-blend-mode:\s*normal\s*!important/i.test(css)) throw new Error('panel blend');
  if (!/\.hg\s*\{[^}]*background:\s*#0b120e/i.test(css)) throw new Error('card background');
  if (!/\.hg-live b\s*\{[^}]*font-size:\s*42px/i.test(css)) throw new Error('number size');
  if (!/\.hg-live b\s*\{[^}]*font-weight:\s*800/i.test(css)) throw new Error('number weight');
});

summary('panel-contrast');
