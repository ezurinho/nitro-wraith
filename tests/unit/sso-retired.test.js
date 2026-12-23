'use strict';

// Facebook login was retired by Nitro Type on December 10, 2026. The auto
// re-login list only offers Google, ClassLink and Clever; a saved facebook
// choice falls back to the configured provider.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const source = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

test('the login provider list has no Facebook', () => {
  const queue = source('src/90-queue.js');
  const match = queue.match(/const LOGIN_PROVIDERS = \[([^\]]+)\];/);
  assert.ok(match, 'LOGIN_PROVIDERS is present');
  const list = match[1].split(',').map((item) => item.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
  assert.deepEqual(list, ['google', 'classlink', 'clever']);
  assert.ok(!list.includes('facebook'));
});

test('the SSO labels have no Facebook', () => {
  const queue = source('src/90-queue.js');
  const block = queue.match(/const SSO_LABEL = \{([\s\S]*?)\};/);
  assert.ok(block, 'SSO_LABEL is present');
  assert.ok(block[1].includes("google: 'Google'"));
  assert.ok(block[1].includes("classlink: 'ClassLink'"));
  assert.ok(block[1].includes("clever: 'Clever'"));
  assert.ok(!/facebook/i.test(block[1]));
});

test('the config and header docs no longer offer Facebook', () => {
  const config = source('src/10-config.js');
  const header = source('src/00-header.js');
  assert.ok(!/facebook/i.test(config));
  assert.ok(!/also google, clever and\s+facebook/i.test(header));
  assert.ok(header.includes('Facebook login was retired'));
  assert.ok(header.includes('falls back to Google'));
});

test('a saved Facebook choice falls back to the configured provider', () => {
  const queue = source('src/90-queue.js');
  assert.ok(queue.includes('return SSO_LABEL[saved.method] ? saved.method : null;'));
  assert.ok(queue.includes("const wanted = String(CONFIG.queue.sso || 'google').toLowerCase();"));
  assert.ok(queue.includes("return SSO_LABEL[wanted] ? wanted : 'google';"));
});

test('the live login test uses a current provider and checks the retired fallback', () => {
  const live = source('tests/live/run.js');
  assert.ok(!live.includes('btn--facebook'));
  assert.ok(!live.includes('Log In with Facebook'));
  assert.ok(live.includes("const retired = seeded('facebook', now);"));
  assert.ok(live.includes('a retired Facebook sign-in falls back to CONFIG'));
  assert.ok(live.includes('class="btn--clever" type="button" value="Log In with Clever"'));
});

test('the built userscript has no Facebook provider and the new version', () => {
  const pkg = JSON.parse(source('package.json'));
  const built = source('nitro-wraith.user.js');
  assert.ok(!built.includes("facebook: 'Facebook'"));
  assert.ok(!built.includes("'google', 'classlink', 'clever', 'facebook'"));
  const version = pkg.version.replace(/\./g, '\\.');
  assert.match(built, new RegExp('// @version\\s+' + version));
  assert.ok(String(pkg.scripts.test).includes('tests/unit/sso-retired.test.js'));
  assert.ok(String(pkg.scripts['test:unit']).includes('tests/unit/sso-retired.test.js'));
  assert.ok(String(pkg.scripts.check).includes('tests/unit/sso-retired.test.js'));
});

summary('sso retired');
