'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test, summary } = require('./harness');

const ROOT = path.join(__dirname, '..', '..');
const VERIFY = path.join(ROOT, 'tools', 'verify-release.js');
const SCRIPT = path.join(ROOT, 'nitro-wraith.user.js');
const version = fs.readFileSync(SCRIPT, 'utf8').match(/^\/\/ @version\s+(\S+)/m)[1];

function fixture(name, body) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nitro-asset-'));
  fs.writeFileSync(path.join(dir, name), body);
  return dir;
}

function verify(tag, dir) {
  return spawnSync(process.execPath, [VERIFY, tag, dir], { encoding: 'utf8' });
}

test('the built asset matches its tag and keeps the cap over the target', () => {
  const run = verify(`v${version}`, ROOT);
  assert.equal(run.status, 0, run.stderr || run.stdout);
  assert.match(run.stdout, new RegExp(`user.js ${version.replace(/\./g, '\\.')}`));
});

test('the built asset carries the race ceiling and the frame grace', () => {
  const source = fs.readFileSync(SCRIPT, 'utf8');
  assert.match(source, /function raceCeilingFor\(/);
  assert.match(source, /keyUpdateGraceMs/);
  assert.match(source, /nta:paceTrace/);
});

test('a userscript from another version fails the release', () => {
  const dir = fixture('nitro-wraith.user.js',
    `// ==UserScript==\n// @version      8.14.1\n// ==/UserScript==\n`);
  try {
    const run = verify('v8.14.220', dir);
    assert.notEqual(run.status, 0, 'a stale version must fail');
    assert.match(run.stderr, /release tag is v8\.14\.220/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a fixed 120 cap under a fast target fails the release', () => {
  const dir = fixture('nitro-wraith.user.js', [
    '// ==UserScript==',
    '// @version      8.14.220',
    '// ==/UserScript==',
    'function paceCeilingFor(top, floor = 120) { return floor; }',
    'function ceilingForTarget(top, target) { return paceCeilingFor(top); }',
    'function targetLog() {}',
    'function accountTarget(average, top) { return average === 145 || average === 135 ? 196 : 0; }',
    '',
  ].join('\n'));
  try {
    const run = verify('v8.14.220', dir);
    assert.notEqual(run.status, 0, 'a cap under the target must fail');
    assert.match(run.stderr, /cap 120 is under the target 196 \+ 2/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a cap equal to the target fails the release', () => {
  const dir = fixture('nitro-wraith.user.js', [
    '// ==UserScript==',
    `// @version      ${version}`,
    '// ==/UserScript==',
    'function paceCeilingFor(top, floor = 120) { return 196; }',
    'function ceilingForTarget(top, target) { return paceCeilingFor(top); }',
    'function targetLog() {}',
    'function accountTarget(average, top) { return average === 145 || average === 135 ? 196 : 0; }',
    '',
  ].join('\n'));
  try {
    const run = verify(`v${version}`, dir);
    assert.notEqual(run.status, 0, 'a cap equal to the target must fail');
    assert.match(run.stderr, /cap 196 is under the target 196 \+ 2/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a tag that is not vX.Y.Z fails before any read', () => {
  const run = verify('8.14.220', ROOT);
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /not vX\.Y\.Z/);
});

summary('release asset');
