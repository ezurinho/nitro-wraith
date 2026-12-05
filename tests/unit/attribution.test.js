'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { test, summary } = require('./harness');

const ROOT = path.join(__dirname, '..', '..');
const AUTHOR = 'co-authored-by: ezurinho <300234059+ezurinho@users.noreply.github.com>';
const IDENTITIES = new Set([
  'ezurinho <300234059+ezurinho@users.noreply.github.com>',
  'ezur <300234059+ezurinho@users.noreply.github.com>',
  'ezur <olaesteban9@gmail.com>',
]);
const GITHUB_MERGE = 'github <noreply@github.com>';
// No file, and no commit message, may carry another tool's name as credit. The
// pattern is built from parts so this file does not match itself.
const VENDOR = new RegExp('code' + 'buff', 'i');
const TEXT_FILE = /\.(js|md|json|ya?ml|html|txt|svg|sh)$/;

// The dependency bots: GitHub signs their pull-request commits with a `[bot]`
// account and its noreply address.
const AUTOMATION = new Set([
  'dependabot[bot] <49699333+dependabot[bot]@users.noreply.github.com>',
  'renovate[bot] <29139614+renovate[bot]@users.noreply.github.com>',
  'github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>',
]);

// GitHub sets GITHUB_BASE_REF on a pull request: a dependency bot may open
// one, a person still may not. The default branch keeps the strict rule.
function isProposal() {
  return Boolean(String(process.env.GITHUB_BASE_REF || '').trim());
}

test('a dependency bot may open a pull request, a person may not', () => {
  const record = (author, committer) => `abcdef0\x01${author}\x01${committer}\x01\x00`;
  const bot = record('dependabot[bot] <49699333+dependabot[bot]@users.noreply.github.com>',
    'GitHub <noreply@github.com>');
  const person = record('Someone <someone@example.com>', 'GitHub <noreply@github.com>');
  // The suite also runs on a pull request, where GitHub already sets the ref.
  const real = process.env.GITHUB_BASE_REF;
  delete process.env.GITHUB_BASE_REF;
  try {
    assert.match(identityProblem(bot), /identity/, 'the default branch stays strict');
    process.env.GITHUB_BASE_REF = 'main';
    try {
      assert.equal(identityProblem(bot), '', 'a bot may open a pull request');
      assert.match(identityProblem(person), /identity/, 'a person still may not');
    } finally {
      if (real === undefined) delete process.env.GITHUB_BASE_REF;
      else process.env.GITHUB_BASE_REF = real;
    }
  } finally {
    if (real === undefined) delete process.env.GITHUB_BASE_REF;
    else process.env.GITHUB_BASE_REF = real;
  }
});

// The identity rule of one `git log` of records: an empty string when every
// author and committer may be there, the first one that may not otherwise.
function identityProblem(records) {
  for (const record of records.split('\0')) {
    if (!record.trim()) continue;
    const [, author, committer, parents] = record.split('\x01');
    const isMerge = parents.trim().split(/\s+/).filter(Boolean).length >= 2;
    for (const [isAuthor, identity] of [[true, author], [false, committer]]) {
      const text = identity.trim().toLowerCase();
      // GitHub is a legitimate committer for web commits, and the author of a
      // synthetic pull-request merge only.
      if (text === GITHUB_MERGE && (!isAuthor || isMerge)) continue;
      const bot = isProposal() && AUTOMATION.has(text);
      if (!IDENTITIES.has(text) && !bot) {
        return `unexpected commit identity: ${identity.trim()}`;
      }
    }
  }
  return '';
}

test('commit messages carry no external attribution', () => {
  const log = execFileSync('git', ['log', '--format=%B%x00'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  const records = execFileSync(
    'git',
    ['log', '--format=%H%x01%an <%ae>%x01%cn <%ce>%x01%P%x00'],
    { cwd: ROOT, encoding: 'utf8' },
  );
  const problem = identityProblem(records);
  if (problem) assert.fail(problem);

  for (const message of log.split('\0')) {
    if (VENDOR.test(message)) assert.fail('a vendor credit is in a commit message');
    for (const line of message.split('\n')) {
      const text = line.trim().toLowerCase();
      if (text.startsWith('co-authored-by:') && text !== AUTHOR) {
        assert.fail(`unexpected co-author trailer: ${line.trim()}`);
      }
      if (text.startsWith('generated with ')) {
        assert.fail(`unexpected generated-with footer: ${line.trim()}`);
      }
    }
  }
});

test('no tracked file credits another tool', () => {
  const files = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' })
    .trim()
    .split('\n')
    .filter((name) => TEXT_FILE.test(name));
  for (const file of files) {
    if (VENDOR.test(fs.readFileSync(path.join(ROOT, file), 'utf8'))) {
      assert.fail(`vendor attribution in ${file}`);
    }
  }
});

summary('attribution');
