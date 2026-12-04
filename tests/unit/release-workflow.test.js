'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test, summary } = require('./harness');

const ROOT = path.join(__dirname, '..', '..');
const workflow = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8');
const release = fs.readFileSync(path.join(ROOT, 'tools', 'release.js'), 'utf8');
const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
const changelog = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
const { latestEntry } = require(path.join(ROOT, 'tools', 'readme.js'));
const { tidy, keepSubject } = require(path.join(ROOT, 'tools', 'release.js'));

test('a release bullet drops the prefix a commit needs', () => {
  assert.equal(tidy('fix(history): leave missing DQ empty'), 'Leave missing DQ empty.');
  assert.equal(tidy('docs: explain it'), 'Explain it.');
  assert.equal(tidy('Keep the sentence.'), 'Keep the sentence.');
});

test('release notes keep product and hand-written docs subjects', () => {
  assert.equal(keepSubject('fix(history): leave missing DQ empty'), true);
  assert.equal(keepSubject('docs(readme): explain the boot budget'), true);
  assert.equal(keepSubject('docs: trim the 8.14.125 note'), true);
  assert.equal(keepSubject('docs(readme): refresh the panel preview and theme montage for 8.14.131.'), false);
  assert.equal(keepSubject('test(visual): recapture the Windows baselines for 8.14.131.'), false);
  assert.equal(keepSubject('ci: bump the action'), false);
  assert.equal(keepSubject('chore(tooling): narrow the filter'), false);
});

test('a wrapped changelog bullet keeps its continuation line', () => {
  const entry = latestEntry([
    '## 9.9.9 — 2026-01-01',
    '',
    '- The first line stops,',
    '  and the second line finishes it.',
    '',
    '## 9.9.8 — 2026-01-01',
    '',
    '- Older',
    '',
  ].join('\n'));
  assert.equal(entry.bullets.length, 1);
  assert.equal(entry.bullets[0], '- The first line stops,\n  and the second line finishes it.');
});

test('the README release notes keep a wrapped changelog bullet whole', () => {
  const lines = changelog.split(/\r?\n/);
  const start = lines.findIndex((line) => /^## \d+\.\d+\.\d+ — /.test(line));
  assert.ok(start >= 0, 'CHANGELOG.md needs a dated release heading');
  const entry = [];
  for (let i = start + 1; i < lines.length && !lines[i].startsWith('## '); i += 1) entry.push(lines[i]);
  for (const line of entry.filter((item) => /^\s{2,}\S/.test(item))) {
    assert.ok(readme.includes(line), `a wrapped release note is missing from README.md: ${line.trim().slice(0, 60)}`);
  }
});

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
