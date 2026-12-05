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

// The repository page shows the base branch of a pull request, not the
// proposal: a dependency bot's commit must not fail a gate over history the
// page never lists. GitHub sets GITHUB_BASE_REF for a pull_request, and every
// workflow checks out with fetch-depth 0, so `origin/<base>` is here.
function historyRef(root = ROOT) {
  const base = String(process.env.GITHUB_BASE_REF || '').trim();
  if (!base) return [];
  const remote = `origin/${base}`;
  try {
    execFileSync('git', ['rev-parse', '--verify', '--quiet', remote],
      { cwd: root, stdio: 'ignore' });
  } catch {
    return [];
  }
  return [remote];
}

test('a proposal branch is not the shipped history', () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'attribution-'));
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { stdio: 'ignore' });
  const commit = (message, name, email) => execFileSync('git', ['-C', repo,
    '-c', `user.name=${name}`, '-c', `user.email=${email}`,
    'commit', '-q', '--allow-empty', '-m', message]);
  try {
    git('init', '-q');
    commit('first', 'ezurinho', '300234059+ezurinho@users.noreply.github.com');
    git('update-ref', 'refs/remotes/origin/main', 'HEAD');
    commit('second', 'dependabot[bot]',
      '49699333+dependabot[bot]@users.noreply.github.com');
    assert.deepEqual(historyRef(repo), [], 'a proposal branch is not the history');
    process.env.GITHUB_BASE_REF = 'main';
    try {
      assert.deepEqual(historyRef(repo), ['origin/main']);
    } finally {
      delete process.env.GITHUB_BASE_REF;
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('commit messages carry no external attribution', () => {
  const log = execFileSync('git', ['log', ...historyRef(), '--format=%B%x00'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  const records = execFileSync(
    'git',
    ['log', ...historyRef(), '--format=%H%x01%an <%ae>%x01%cn <%ce>%x01%P%x00'],
    { cwd: ROOT, encoding: 'utf8' },
  );
  for (const record of records.split('\0')) {
    if (!record.trim()) continue;
    const [, author, committer, parents] = record.split('\x01');
    const isMerge = parents.trim().split(/\s+/).filter(Boolean).length >= 2;
    for (const [isAuthor, identity] of [[true, author], [false, committer]]) {
      const text = identity.trim().toLowerCase();
      // GitHub is a legitimate committer for web commits, and the author of a
      // synthetic pull-request merge only.
      if (text === GITHUB_MERGE && (!isAuthor || isMerge)) continue;
      if (!IDENTITIES.has(text)) {
        assert.fail(`unexpected commit identity: ${identity.trim()}`);
      }
    }
  }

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
