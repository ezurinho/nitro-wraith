'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test, summary } = require('./harness');

const ROOT = path.join(__dirname, '..', '..');
const workflow = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8');
const release = fs.readFileSync(path.join(ROOT, 'tools', 'release.js'), 'utf8');

test('release shell never interpolates remote Gist output directly', () => {
  assert.ok(!workflow.includes('${{ steps.gist.outputs.GIST_VERSION }}'),
    'the mutable Gist version must not be pasted into shell source');
  assert.ok(!workflow.includes('${{ steps.gist.outputs.GIST_VERSION'),
    'no Gist output may be interpolated into a run block');
});

test('release shell consumes only a validated Gist version from env', () => {
  assert.match(workflow, /SAFE_GIST_VERSION/);
  assert.match(workflow, /SAFE_GIST_VERSION:\s*\$\{\{ steps\.gist\.outputs\.SAFE_GIST_VERSION \}\}/);
  assert.match(workflow, /\[\[.*gist_version.*=~/);
  assert.match(workflow, /\[ "\$SAFE_GIST_VERSION" != "\$version" \]/);
});

test('the release bump owns every version marker, including the lockfile', () => {
  assert.match(release, /lock: 'package-lock\.json'/);
  assert.match(release, /lockRoot:/, 'the nested packages[""] version must be checked too');
  assert.match(release, /split\(`"version": "\$\{previous\}"`\)/,
    'the lockfile rewrite must target the previous project version, not every dependency');
  assert.match(workflow, /git add [^\n]*package-lock\.json/,
    'the release commit must stage the lockfile');
});

summary('release workflow safety');
