'use strict';

// Repo for everyone: the shipped product UI and setup docs must not carry a
// personal name, handle or account value. Public repository URLs and package
// metadata are distribution identity, not product copy.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8').replace(/\r\n?/g, '\n');

const SRC = fs.readdirSync(path.join(ROOT, 'src')).filter((name) => name.endsWith('.js')).sort();
const shippedUi = ['src/83-panel-html.js', 'src/89-queue-garage-html.js', 'src/79-panel-css.js', 'src/60-pacing.js'];
const docs = ['README.md', 'DESIGN.md', 'docs/VERIFY.md', 'docs/SUITES.md'];

test('no personal branding in the shipped UI copy', () => {
  for (const file of shippedUi) {
    const text = read(file);
    assert.equal(/made by ezur/i.test(text), false, `${file} still says made by ezur`);
    assert.equal(/\bezur\b/i.test(text), false, `${file} still names the author in UI copy`);
    assert.equal(/stbn|esteban/i.test(text), false, `${file} still has a personal name`);
  }
  for (const file of SRC) {
    const text = read(path.join('src', file));
    assert.equal(/made by ezur/i.test(text), false, `${file} still says made by ezur`);
    assert.equal(/stbn|esteban/i.test(text), false, `${file} still has a personal name`);
  }
});

test('no personal values in docs, setup copy or presets', () => {
  for (const file of docs) {
    const text = read(file);
    assert.equal(/made by ezur/i.test(text), false, `${file} still says made by ezur`);
    assert.equal(/stbn|esteban/i.test(text), false, `${file} still has a personal name`);
  }
  const presets = read('src/29-presets.js');
  assert.equal(/ezur|stbn|esteban|300234059|@users\.noreply/i.test(presets), false, 'presets carry no personal data');
  const html = read('src/83-panel-html.js');
  assert.equal(/300234059|noreply|gist\.githubusercontent/i.test(html), false, 'panel copy carries no personal account or gist');
});

test('a new user gets setup steps and a first-run card', () => {
  const readme = read('README.md');
  const install = readme.slice(readme.indexOf('## Install'), readme.indexOf('## Auto-update'));
  assert.ok(install.includes('Install') && install.includes('sign in') && install.includes('preset'), 'install steps for anyone');
  assert.ok(readme.includes('## First run') || readme.includes('### First run'), 'README has a first-run section');
  assert.ok(/Nothing personal is stored in the script/i.test(read('src/83-panel-html.js')), 'first-run card says nothing personal is stored');
  assert.ok(/Sign in to Nitro Type, pick a preset, press Start/i.test(read('src/83-panel-html.js')), 'waiting banner teaches the first step');
});

test('public distribution metadata stays intact', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.author, 'ezurinho');
  assert.ok(pkg.repository.url.includes('github.com/ezurinho/nitro-wraith'));
  const header = read('src/00-header.js');
  assert.ok(header.includes('github.com/ezurinho/nitro-wraith/releases/latest/download/nitro-wraith.user.js'));
  assert.ok(header.includes('github.com/ezurinho/nitro-wraith'));
});

summary('repo for everyone');
