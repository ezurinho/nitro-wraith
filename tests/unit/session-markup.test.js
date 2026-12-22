'use strict';

// 8.37.0: the "Logout Warning" modal, checked against the live site bundle
// (2026-12-20): .modal-overlay > .modal-container > .modal-body with
// button.btn.btn--light.btn--thin "Yes, I'm here!".
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const source = fs.readFileSync(path.join(ROOT, 'nitro-wraith.user.js'), 'utf8');
const dom = fs.readFileSync(path.join(ROOT, 'src', '40-dom.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

test('the userscript carries the package version', () => {
  const version = pkg.version.replace(/\./g, '\\.');
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.match(source, new RegExp('// @version\\s+' + version));
  assert.match(source, new RegExp("const VERSION = '" + version + "';"));
});

test('the watcher looks inside the real modal classes', () => {
  assert.match(dom, /el\.closest\('\.modal, \.modal-container, \.modal-body, \.modal-overlay, \[role="dialog"\]'\)/);
  assert.match(dom, /Logout Warning/);
  assert.match(dom, /Yes, I'm here!/);
  assert.match(source, /\.modal-container, \.modal-body, \.modal-overlay/);
});

test('the button matcher uses the cleaned helper and presses the button', () => {
  assert.ok(dom.includes("if (!sessionWarningHit(raw, '')) {"), 'real label matcher present');
  assert.ok(source.includes('function sessionWarningHit(rawLabel, contextText)'), 'matcher helper shipped');
  assert.match(source, /button\.click\(\)/);
  assert.ok(dom.includes('btn btn--light btn--thin'), 'real button classes documented');
});

summary();
