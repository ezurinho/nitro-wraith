'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { test, summary } = require('./harness');

const ROOT = path.join(__dirname, '..', '..');
const workflow = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8');
const checkWorkflow = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'check.yml'), 'utf8');
const verifyWorkflow = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'release-verify.yml'), 'utf8');
const release = fs.readFileSync(path.join(ROOT, 'tools', 'release.js'), 'utf8');
const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
const changelog = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
const { latestEntry, render } = require(path.join(ROOT, 'tools', 'readme.js'));
const { tidy, keepSubject, requestedVersion, bumpPatch, compareVersions } = require(path.join(ROOT, 'tools', 'release.js'));

test('CI audits the shipped dependencies', () => {
  assert.match(checkWorkflow, /npm audit --omit=dev --audit-level=high/);
});

test('CI keeps the live Chrome harness with a bounded timeout', () => {
  // A coverage run uses the fake CDP fixture; only this step opens the real
  // browser. Removing it leaves every unit test green and the live path dark.
  assert.match(checkWorkflow, /timeout --signal=KILL 420s npm run test:live/);
  assert.match(checkWorkflow, /live Chrome harness failed or passed 7 minutes/);
});

test('the release waits for the Windows visual job before it publishes', () => {
  const wait = workflow.indexOf('Wait for the Windows visual job');
  const publish = workflow.indexOf('name: Publish release');
  assert.ok(wait >= 0 && publish > wait, 'the visual gate must run before publication');
});

function visualWaitScript() {
  const lines = workflow.split(/\r?\n/);
  const start = lines.findIndex((line) => line.includes('name: Wait for the Windows visual job'));
  if (start < 0) return '';
  const run = lines.findIndex((line, index) => index > start && /^\s+run: \|\s*$/.test(line));
  if (run < 0) return '';
  const indent = lines[run].match(/^\s*/)[0].length;
  const script = [];
  for (let index = run + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.trim() && line.match(/^\s*/)[0].length <= indent) break;
    script.push(line.slice(Math.min(line.length, indent + 2)));
  }
  return script.join('\n');
}

function runVisualWait(state) {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'nitro-gh-'));
  const gh = path.join(bin, 'gh');
  fs.writeFileSync(gh, '#!/bin/sh\nprintf "%s\\n" "$FAKE_STATE"\n');
  fs.chmodSync(gh, 0o755);
  try {
    return spawnSync('bash', ['-c', visualWaitScript()], {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: 20000,
      env: {
        ...process.env,
        PATH: bin + path.delimiter + process.env.PATH,
        FAKE_STATE: state,
        GITHUB_REPOSITORY: 'ezurinho/nitro-wraith',
        GH_TOKEN: 'test',
      },
    });
  } finally {
    fs.rmSync(bin, { recursive: true, force: true });
  }
}

test('a red Windows visual job stops the release script', () => {
  const run = runVisualWait('completed|failure');
  assert.equal(run.status, 1, run.stderr || run.stdout);
  assert.match(run.stdout + run.stderr, /the Windows visual job is red; release blocked/);
});

test('a green Windows visual job lets the release wait script pass', () => {
  const run = runVisualWait('completed|success');
  assert.equal(run.status, 0, run.stderr || run.stdout);
});

test('every published release rechecks its version and cap', () => {
  // The release workflow checks its own upload. A manual release skips that
  // path, so the release event runs the same check on the downloaded assets.
  assert.match(verifyWorkflow, /types: \[published\]/);
  assert.match(verifyWorkflow, /verify-release\.js/);
  assert.match(verifyWorkflow, /gh release download/);
});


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

// `prepare` must refuse a dirty tree and a stale build. The fixture is a real
// git repo whose tools/release.js is the real file, and its build check is a
// stub so the test exercises the guard, not the whole build.
const IDENTITY = [
  '-c', 'user.name=ezurinho',
  '-c', 'user.email=300234059+ezurinho@users.noreply.github.com',
  '-c', 'commit.gpgsign=false',
  '-c', 'tag.gpgsign=false',
];
const GIT_ENV = { ...process.env };
for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY']) {
  delete GIT_ENV[key];
}

function releaseFixture(options = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nitro-release-'));
  const version = '1.0.0';
  const write = (relative, text) => {
    const target = path.join(root, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text);
  };
  const git = (...args) => execFileSync('git', [...IDENTITY, ...args], {
    cwd: root,
    encoding: 'utf8',
    env: GIT_ENV,
  });
  write('tools/release.js', fs.readFileSync(path.join(ROOT, 'tools', 'release.js')));
  write('tools/readme.js', '#!/usr/bin/env node\n');
  write('tools/build.js', options.staleBuild ? 'process.exit(1)\n' : '#!/usr/bin/env node\n');
  write('nitro-wraith.user.js', `// ==UserScript==\n// @version      ${version}\n// ==/UserScript==\nconst VERSION = '${version}';\n`);
  write('nitro-wraith.meta.js', `// ==/UserScript==\n// @version      ${version}\n// ==/UserScript==\n`);
  write('src/00-header.js', `// @version      ${version}\n`);
  write('src/10-config.js', `const VERSION = '${version}';\n`);
  write('package.json', JSON.stringify({ name: 'nitro-wraith', version }, null, 2));
  write('package-lock.json', JSON.stringify({
    name: 'nitro-wraith', version, lockfileVersion: 3,
    packages: { '': { name: 'nitro-wraith', version } },
  }, null, 2));
  write('README.md', `[![version](https://img.shields.io/badge/version-${version}-green.svg)]` +
    `(https://github.com/ezurinho/nitro-wraith/releases/tag/v${version})\n`);
  write('CHANGELOG.md', `# Changelog\n\n## ${version} - 2026-01-01\n\n- First release.\n`);
  write('.gitignore', '.release-notes.md\n');
  write('.release-notes.md', `# NITRO WRAITH ${version}\n`);
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'release: ' + version);
  git('tag', '-a', 'v' + version, '-m', 'NITRO WRAITH ' + version);
  return { root, write, git };
}

function prepareFixture(fixture) {
  return spawnSync(process.execPath, [path.join(fixture.root, 'tools', 'release.js'), 'prepare'], {
    cwd: fixture.root,
    encoding: 'utf8',
    env: GIT_ENV,
  });
}

test('prepare refuses a dirty tree before it reads the tag', () => {
  const fixture = releaseFixture();
  try {
    fixture.write('src/10-config.js', `const VERSION = '1.0.0'; // sin commitear\n`);
    const run = prepareFixture(fixture);
    assert.notEqual(run.status, 0, 'prepare must refuse a dirty tree');
    assert.match(run.stderr, /commit or stash/);
  } finally {
    fs.rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('prepare refuses a published file that does not match src', () => {
  const fixture = releaseFixture({ staleBuild: true });
  try {
    fixture.write('nitro-wraith.user.js', `// ==UserScript==\n// @version      1.0.0\n// ==/UserScript==\n// stale\n`);
    fixture.git('add', '-A');
    fixture.git('commit', '-q', '-m', 'fix: a change that was not rebuilt');
    const run = prepareFixture(fixture);
    assert.notEqual(run.status, 0, 'prepare must refuse a stale artifact');
  } finally {
    fs.rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('prepare still skips a clean tree with no script change', () => {
  const fixture = releaseFixture();
  try {
    const run = prepareFixture(fixture);
    assert.equal(run.status, 0, run.stderr || run.stdout);
    assert.match(run.stdout, /^MODE=skip$/m);
  } finally {
    fs.rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('the release workflow declares an optional version input used for the tag and the name', () => {
  assert.match(workflow, /workflow_dispatch:\s*\n\s+inputs:\s*\n\s+version:/,
    'gh workflow run -f version=... needs a declared input');
  assert.match(workflow, /RELEASE_VERSION:\s*\$\{\{ inputs\.version \}\}/,
    'the input reaches prepare through RELEASE_VERSION');
  assert.match(workflow, /tag="\$\{\{ steps\.prepare\.outputs\.TAG \}\}"/,
    'the tag comes from the prepare output');
  assert.match(workflow, /--title "NITRO WRAITH — \$version"/,
    'the release name uses the prepared version');
});

test('requestedVersion accepts X.Y.Z and refuses anything else', () => {
  assert.equal(requestedVersion(''), '');
  assert.equal(requestedVersion(null), '');
  assert.equal(requestedVersion('8.14.301'), '8.14.301');
  assert.equal(requestedVersion('v8.14.301'), '8.14.301');
  assert.equal(requestedVersion(' 8.14.301 '), '8.14.301');
  assert.throws(() => requestedVersion('8.14'), /Invalid release version/);
  assert.throws(() => requestedVersion('next'), /Invalid release version/);
});

test('an explicit requested version ahead of the source bumps to it', () => {
  const fixture = releaseFixture();
  try {
    const run = spawnSync(process.execPath, [path.join(fixture.root, 'tools', 'release.js'), 'prepare'], {
      cwd: fixture.root,
      encoding: 'utf8',
      env: { ...GIT_ENV, RELEASE_VERSION: '1.2.0' },
    });
    assert.equal(run.status, 0, run.stderr || run.stdout);
    assert.match(run.stdout, /^MODE=bump$/m);
    assert.match(run.stdout, /^VERSION=1\.2\.0$/m);
    assert.match(run.stdout, /^TAG=v1\.2\.0$/m);
    assert.match(fs.readFileSync(path.join(fixture.root, 'src', '00-header.js'), 'utf8'), /1\.2\.0/);
    assert.match(fs.readFileSync(path.join(fixture.root, 'CHANGELOG.md'), 'utf8'), /^## 1\.2\.0 /m);
  } finally {
    fs.rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('a requested version behind the source fails before any bump', () => {
  const fixture = releaseFixture();
  try {
    const run = spawnSync(process.execPath, [path.join(fixture.root, 'tools', 'release.js'), 'prepare'], {
      cwd: fixture.root,
      encoding: 'utf8',
      env: { ...GIT_ENV, RELEASE_VERSION: '0.9.0' },
    });
    assert.notEqual(run.status, 0, 'a version behind the source must be refused');
    assert.match(run.stderr, /behind the source/);
  } finally {
    fs.rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('a requested version equal to the source keeps the normal publish decision', () => {
  const fixture = releaseFixture();
  try {
    const run = spawnSync(process.execPath, [path.join(fixture.root, 'tools', 'release.js'), 'prepare'], {
      cwd: fixture.root,
      encoding: 'utf8',
      env: { ...GIT_ENV, RELEASE_VERSION: 'v1.0.0' },
    });
    assert.equal(run.status, 0, run.stderr || run.stdout);
    assert.match(run.stdout, /^MODE=skip$/m);
    assert.match(run.stdout, /^VERSION=1\.0\.0$/m);
  } finally {
    fs.rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('bumpPatch increments only the patch component', () => {
  assert.equal(bumpPatch('8.36.0'), '8.36.1');
  assert.equal(bumpPatch('8.36.9'), '8.36.10');
  assert.equal(bumpPatch('0.0.0'), '0.0.1');
  assert.throws(() => bumpPatch('8.36'), /Cannot bump non-semver version/);
  assert.throws(() => bumpPatch('v8.36.0'), /Cannot bump non-semver version/);
});

test('compareVersions orders numeric components, not strings', () => {
  assert.equal(compareVersions('8.36.0', '8.36.0'), 0);
  assert.equal(compareVersions('8.36.0', '8.36.1'), -1);
  assert.equal(compareVersions('8.36.1', '8.36.0'), 1);
  assert.equal(compareVersions('8.9.0', '8.10.0'), -1);
  assert.equal(compareVersions('9.0.0', '8.99.99'), 1);
  assert.equal(compareVersions('8.36.10', '8.36.9'), 1);
});

test('latestEntry fails loudly on a changelog with no dated heading or no bullets', () => {
  assert.throws(() => latestEntry('# Changelog\n\n## Unreleased\n- draft\n'), /no dated release heading/);
  assert.throws(() => latestEntry('## 8.36.0 — 2026-12-21\n\nprose only\n'), /has no bullets/);
});

test('render keeps the requested EOL between every line of the release block', () => {
  const entry = { version: '8.36.0', date: '2026-12-21', bullets: ['- first', '  wrapped', '- second'] };
  const lf = render(entry, '\n');
  const crlf = render(entry, '\r\n');
  assert.ok(lf.startsWith('<!-- release:start -->\n## Current release\n'));
  assert.ok(lf.includes('**[8.36.0](https://github.com/ezurinho/nitro-wraith/releases/tag/v8.36.0)**'));
  assert.ok(lf.endsWith('\n[Full changelog](CHANGELOG.md)\n<!-- release:end -->'));
  assert.equal(crlf.replace(/\r\n/g, '').includes('\r'), false);
  assert.equal(crlf.replace(/\r\n/g, '\n'), lf);
});

test('the release workflow commits the checksum list and skips a missing release cleanly', () => {
  assert.match(workflow, /git add [^\n]*SHA256SUMS\.txt/);
  assert.match(workflow, /sha256sum -c SHA256SUMS\.txt/);
  assert.match(workflow, /echo "published=0" >> "\$GITHUB_OUTPUT"/);
  assert.match(workflow, /echo "published=1" >> "\$GITHUB_OUTPUT"/);
  assert.match(workflow, /steps\.publish\.outputs\.published == '1'/);
  assert.doesNotMatch(workflow, /sha256sum nitro-wraith\.user\.js nitro-wraith\.meta\.js > SHA256SUMS\.txt/);
});

test('the build tool writes and checks SHA256SUMS.txt for the two release files', () => {
  const build = fs.readFileSync(path.join(ROOT, 'tools', 'build.js'), 'utf8');
  assert.match(build, /function sumsFor\(/);
  assert.match(build, /SHA256SUMS\.txt is stale/);
  const crypto = require('node:crypto');
  const hash = (file) => crypto.createHash('sha256')
    .update(fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n?/g, '\n'), 'utf8')
    .digest('hex');
  const sums = fs.readFileSync(path.join(ROOT, 'SHA256SUMS.txt'), 'utf8').replace(/\r\n?/g, '\n');
  assert.equal(sums, `${hash('nitro-wraith.user.js')} *nitro-wraith.user.js\n${hash('nitro-wraith.meta.js')} *nitro-wraith.meta.js\n`);
});

summary('release workflow safety');
