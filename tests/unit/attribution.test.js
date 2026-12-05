'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { test, summary } = require('./harness');
const { identityProblem } = require('../../tools/authorship');

const ROOT = path.join(__dirname, '..', '..');
const AUTHOR = 'co-authored-by: ezurinho <300234059+ezurinho@users.noreply.github.com>';
// No file, and no commit message, may carry another tool's name as credit. The
// pattern is built from parts so this file does not match itself.
const VENDOR = new RegExp('code' + 'buff', 'i');
const TEXT_FILE = /\.(js|md|json|ya?ml|html|txt|svg|sh)$/;
const record = (author, committer) => `abcdef0\x01${author}\x01${committer}\x01\x00`;

test('a dependency bot may open a pull request, a person may not', () => {
  const bot = record('dependabot[bot] <49699333+dependabot[bot]@users.noreply.github.com>',
    'GitHub <noreply@github.com>');
  const person = record('Someone <someone@example.com>', 'GitHub <noreply@github.com>');
  // The suite also runs on a pull request, where GitHub already sets the ref.
  const real = process.env.GITHUB_BASE_REF;
  delete process.env.GITHUB_BASE_REF;
  try {
    assert.match(identityProblem(bot), /identity/, 'the default branch stays strict');
    process.env.GITHUB_BASE_REF = 'main';
    assert.equal(identityProblem(bot), '', 'a bot may open a pull request');
    assert.match(identityProblem(person), /identity/, 'a person still may not');
  } finally {
    if (real === undefined) delete process.env.GITHUB_BASE_REF;
    else process.env.GITHUB_BASE_REF = real;
  }
});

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
