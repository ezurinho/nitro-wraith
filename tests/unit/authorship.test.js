'use strict';

/*
 * El unico contribuidor del repositorio es su dueno. Esta prueba lo vigila en el
 * historial (autores y co-autores) y rechaza cualquier atribucion de una
 * herramienta o agente: la regla de AGENTS.md deja de depender de la memoria.
 *
 *   npm run test:unit
 */

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const {
  OWNER_MAILS, identityProblem, messageProblem,
} = require('../../tools/authorship');
// The vendor name is built from parts: the attribution test scans tracked
// files and this one cannot be the file that fails it.
const VENDOR = 'code' + 'buff';
const VENDOR_NAME = VENDOR.charAt(0).toUpperCase() + VENDOR.slice(1);
const OWNER = 'ezurinho <300234059+ezurinho@users.noreply.github.com>';
const record = (author, committer) =>
  `abcdef0\x01${author}\x01${committer}\x01\x00`;

function git(args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' });
}

// The default branch is resolved, not assumed: a pull-request checkout has no
// local `main`, only `origin/main`, and `git log main` failed with "ambiguous
// argument 'main'" before reading anything.
function defaultBranchRef() {
  for (const ref of ['origin/main', 'main', 'origin/master', 'master']) {
    try {
      execFileSync('git', ['rev-parse', '--verify', '--quiet', ref],
        { cwd: ROOT, stdio: 'ignore' });
      return ref;
    } catch {
      // The ref is not in this checkout: try the next one.
    }
  }
  return '';
}

// GitHub's contributors page counts the default branch, not abandoned old
// branches: reading those would ask for history nobody asked to rewrite. This
// reads the authors, committers and merges of the branch.
test('every commit on the default branch is authored and committed only by ezurinho', () => {
  const ref = defaultBranchRef();
  // A checkout without the default branch is a shorter fetch, not a proposal:
  // without this failure the guard turned into a silent no-op.
  assert.ok(ref, 'the default branch is not in this checkout: fetch it with depth 0');
  const real = process.env.GITHUB_BASE_REF;
  // A merged dependency pull request leaves its signature in the history: the
  // history is audited with the proposal's exemption, and no other.
  process.env.GITHUB_BASE_REF = 'main';
  try {
    assert.equal(identityProblem(git(['log', ref, '--format=%H%x01%an <%ae>%x01%cn <%ce>%x01%P%x00'])),
      '', 'a foreign identity on the default branch');
  } finally {
    if (real === undefined) delete process.env.GITHUB_BASE_REF;
    else process.env.GITHUB_BASE_REF = real;
  }
  assert.equal(messageProblem(git(['log', ref, '--format=%B%x00'])),
    '', 'attribution on the default branch');
});

test('a fake author, committer, co-author or AI trailer is rejected', () => {
  assert.match(identityProblem(record('Mallory <mallory@example.com>', OWNER)), /identity/);
  assert.match(identityProblem(record(OWNER, 'Mallory <mallory@example.com>')), /identity/);
  assert.equal(identityProblem(record(OWNER, OWNER)), '');
  assert.ok(OWNER_MAILS.has('300234059+ezurinho@users.noreply.github.com'));
  assert.match(messageProblem('Co-authored-by: Mallory <mallory@example.com>'), /co-author/);
  assert.match(messageProblem(`Generated with ${VENDOR_NAME}`), /attribution/);
  assert.match(messageProblem(`Merge pull request #1\n\nGenerated with ${VENDOR_NAME}`), /attribution/);
  assert.equal(messageProblem('Co-authored-by: ezurinho <300234059+ezurinho@users.noreply.github.com>'), '');
});

summary('authorship');
