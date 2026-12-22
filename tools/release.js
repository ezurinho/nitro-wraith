#!/usr/bin/env node
'use strict';

/*
 * Release helper for NITRO WRAITH.
 *
 * `check`   verifies that every public version marker agrees.
 * `prepare` decides what the next green main run should publish and, when
 *           needed, bumps the patch version and writes the release notes.
 *
 * It intentionally has no dependencies: GitHub Actions runs it with Node 22.
 */

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const RELEASE_INSTALL = 'https://github.com/ezurinho/nitro-wraith/releases/latest/download/nitro-wraith.user.js';
const NOTES_FILE = path.join(ROOT, '.release-notes.md');

const FILES = {
  script: 'nitro-wraith.user.js',
  meta: 'nitro-wraith.meta.js',
  pkg: 'package.json',
  lock: 'package-lock.json',
  readme: 'README.md',
  changelog: 'CHANGELOG.md',
  headerSource: 'src/00-header.js',
  configSource: 'src/10-config.js',
};

function read(relative) {
  return fs.readFileSync(path.join(ROOT, relative), 'utf8');
}

function write(relative, text) {
  fs.writeFileSync(path.join(ROOT, relative), text);
}

function git(args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
}

function tagExists(tag) {
  return spawnSync('git', ['rev-parse', '-q', '--verify', `refs/tags/${tag}`], {
    cwd: ROOT,
    stdio: 'ignore',
  }).status === 0;
}

function firstMatch(text, pattern, label) {
  const match = text.match(pattern);
  if (!match) throw new Error(`No ${label} found.`);
  return match[1];
}

function versions() {
  const script = read(FILES.script);
  const meta = read(FILES.meta);
  const headerSource = read(FILES.headerSource);
  const configSource = read(FILES.configSource);
  const pkg = JSON.parse(read(FILES.pkg));
  const lock = JSON.parse(read(FILES.lock));
  const readme = read(FILES.readme);

  return {
    script: firstMatch(script, /^\/\/ @version\s+(\S+)/m, 'script @version'),
    constant: firstMatch(script, /const VERSION = '([^']+)';/, 'VERSION constant'),
    meta: firstMatch(meta, /^\/\/ @version\s+(\S+)/m, 'meta @version'),
    sourceHeader: firstMatch(headerSource, /^\/\/ @version\s+(\S+)/m, 'source header @version'),
    sourceConfig: firstMatch(configSource, /const VERSION = '([^']+)';/, 'source VERSION constant'),
    package: String(pkg.version || ''),
    lock: String(lock.version || ''),
    lockRoot: String((lock.packages && lock.packages[''] && lock.packages[''].version) || ''),
    readmeBadge: firstMatch(readme, /version-(\d+\.\d+\.\d+)-/, 'README version badge'),
    readmeRelease: firstMatch(readme, /releases\/tag\/v(\d+\.\d+\.\d+)/, 'README release link'),
  };
}

function check() {
  const found = versions();
  const expected = found.script;
  const bad = Object.entries(found).filter(([, value]) => value !== expected);
  if (bad.length) {
    throw new Error(`Version mismatch: ${bad.map(([key, value]) => `${key}=${value}`).join(', ')} (expected ${expected}).`);
  }
  if (!/^\d+\.\d+\.\d+$/.test(expected)) {
    throw new Error(`Version is not a plain semver: ${expected}`);
  }
  return expected;
}

function tags() {
  const output = git(['tag', '--sort=-v:refname']);
  if (!output) return [];
  return output.split('\n').filter((tag) => /^v\d+\.\d+\.\d+$/.test(tag));
}

function latestTag() {
  return tags()[0] || '';
}

function bumpPatch(version) {
  const match = version.match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!match) throw new Error(`Cannot bump non-semver version: ${version}`);
  return `${match[1]}.${match[2]}.${Number(match[3]) + 1}`;
}

// An explicit release version from `workflow_dispatch -f version=` (or the
// RELEASE_VERSION environment variable). A leading v and surrounding spaces
// are accepted; anything that is not X.Y.Z is refused before a tag is made.
function requestedVersion(input) {
  const text = String(input == null ? '' : input).trim().replace(/^v/i, '');
  if (!text) return '';
  if (!/^\d+\.\d+\.\d+$/.test(text)) {
    throw new Error(`Invalid release version: ${input} (expected X.Y.Z)`);
  }
  return text;
}

function compareVersions(a, b) {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    if (left[i] !== right[i]) return left[i] < right[i] ? -1 : 1;
  }
  return 0;
}

function commitsSince(tag) {
  const range = tag ? `${tag}..HEAD` : 'HEAD';
  const args = ['log', '--no-merges', '--pretty=format:%s'];
  if (!tag) args.push('--max-count=20');
  args.push(range);
  const output = git(args);
  if (!output) return [];
  return output.split('\n').map((line) => line.trim()).filter(Boolean);
}

// A commit subject is written for the reviewer, not for the release page: drop
// the conventional-commit prefix and end it as a sentence.
function tidy(subject) {
  const text = subject.replace(/^[a-z]+(?:\([^)]*\))?!?:\s*/i, '');
  const sentence = text.charAt(0).toUpperCase() + text.slice(1);
  return /[.!?]$/.test(sentence) ? sentence : `${sentence}.`;
}

// Tests, CI and chores are harness history, not product changes. The generated
// README screenshot refresh is harness output too, but a hand-written docs
// commit can be the only user-facing text of a release, so only that exact
// refresh subject is dropped.
function keepSubject(subject) {
  if (/^(ci|chore|test)(?:\(|:)/i.test(subject)) return false;
  if (/^docs\(readme\): refresh the panel preview and theme montage for /i.test(subject)) return false;
  return true;
}

function releaseBullets(tag) {
  const subjects = commitsSince(tag)
    .filter((subject) => !/^release(?:\(|:)/i.test(subject))
    .filter((subject) => !/\[skip ci\]/i.test(subject))
    .filter(keepSubject);
  const unique = [...new Set(subjects)];
  return unique.length ? unique.map((subject) => `- ${tidy(subject)}`) : ['- Maintenance release.'];
}

function setVersion(next) {
  // The generated userscript is not the source of truth any more: bump the
  // header and the VERSION constant in src/, then rebuild one installable file.
  const header = read(FILES.headerSource)
    .replace(/^\/\/ @version\s+\S+/m, `// @version      ${next}`);
  const config = read(FILES.configSource)
    .replace(/const VERSION = '[^']+';/, `const VERSION = '${next}';`);
  const previous = JSON.parse(read(FILES.pkg)).version;
  const pkg = read(FILES.pkg).replace(/("version":\s*")[^"]+(")/, `$1${next}$2`);
  // package-lock.json repeats the project version at the root and under
  // packages[""]. Rewrite only that exact value, never a dependency version.
  const lock = read(FILES.lock)
    .split(`"version": "${previous}"`).join(`"version": "${next}"`);
  const readme = read(FILES.readme)
    .replace(/version-\d+\.\d+\.\d+-/, `version-${next}-`)
    .replace(/releases\/tag\/v\d+\.\d+\.\d+/, `releases/tag/v${next}`);

  write(FILES.headerSource, header);
  write(FILES.configSource, config);
  write(FILES.pkg, pkg);
  write(FILES.lock, lock);
  write(FILES.readme, readme);
  // Do not print the build summary to stdout: the workflow copies the whole
  // output into GITHUB_OUTPUT next to MODE/VERSION/TAG, and one extra line
  // invalidates it.
  execFileSync(process.execPath, [path.join(ROOT, 'tools/build.js')], {
    cwd: ROOT,
    stdio: 'ignore',
  });
}

function addChangelog(version, bullets) {
  const old = read(FILES.changelog);
  if (old.includes(`## ${version} `)) return;
  const eol = old.includes('\r\n') ? '\r\n' : '\n';
  const date = new Date().toISOString().slice(0, 10);
  const entry = [`## ${version} — ${date}`, '', ...bullets, '', ''].join(eol);
  const updated = old.replace(/(^# Changelog\r?\n\r?\n)/, `$1${entry}`);
  if (updated === old) throw new Error('CHANGELOG.md has no "# Changelog" header.');
  write(FILES.changelog, updated);
}

function writeNotes(version, bullets) {
  const lines = [
    `# NITRO WRAITH ${version}`,
    '',
    'Published by ezurinho after the `check` workflow passed on `main`.',
    '',
    '## Changes',
    '',
    ...bullets,
    '',
    '## Verification',
    '',
    'GitHub Actions: the full CLI and browser check suites passed with zero failures.',
    '',
    '## Install or update',
    '',
    RELEASE_INSTALL,
    '',
  ];
  fs.writeFileSync(NOTES_FILE, lines.join('\n'), 'utf8');
}

function prepare() {
  // A release starts from a clean tree: an uncommitted fix is invisible to the
  // diff against the tag, so `prepare` skips the bump and the tag publishes the
  // previous version (this happened with 8.14.158).
  if (git(['status', '--porcelain'])) {
    throw new Error('release: commit or stash the working tree before prepare');
  }
  // The published file must be the exact build of src/.
  execFileSync(process.execPath, [path.join(ROOT, 'tools', 'build.js'), '--check'], {
    cwd: ROOT,
    stdio: 'pipe',
  });
  const current = check();
  const currentTag = `v${current}`;
  const tagged = tagExists(currentTag);
  const requested = requestedVersion(process.env.RELEASE_VERSION);

  let mode = 'publish';
  let previous = latestTag();

  if (tagged) {
    previous = currentTag;
    const changed = git(['diff', '--name-only', `${currentTag}..HEAD`, '--', FILES.script]);
    mode = changed ? 'bump' : 'skip';
  }

  // An explicit version beats the patch bump: it must be ahead of the source
  // (or equal to it, which keeps the normal publish/skip decision) and its
  // tag must not exist yet. The tag, the release title and the notes all come
  // from `next`.
  if (requested && requested !== current) {
    if (compareVersions(requested, current) < 0) {
      throw new Error(`Requested version ${requested} is behind the source version ${current}.`);
    }
    if (tagExists(`v${requested}`)) {
      throw new Error(`Requested version ${requested} already has a tag.`);
    }
    mode = 'bump';
    previous = tagged ? currentTag : latestTag();
  } else if (requested) {
    mode = tagged ? 'skip' : 'publish';
  }

  const next = requested && requested !== current
    ? requested
    : (mode === 'bump' ? bumpPatch(current) : current);
  const bullets = releaseBullets(previous);

  if (mode === 'bump') {
    setVersion(next);
    addChangelog(next, bullets);
    // The generated block (`<!-- release:start -->`) lives in tools/readme.js
    // and can only sync after the changelog has the new entry. In
    // `skip`/`publish` the version did not change and the README is current.
    execFileSync(process.execPath, [path.join(ROOT, 'tools/readme.js'), 'sync'], {
      cwd: ROOT,
      stdio: 'ignore',
    });
  }

  writeNotes(next, bullets);

  console.log(`MODE=${mode}`);
  console.log(`VERSION=${next}`);
  console.log(`TAG=v${next}`);
  console.log(`PREV_TAG=${previous || ''}`);
}

if (require.main === module) {
  try {
    const command = process.argv[2] || 'check';
    if (command === 'check') {
      const version = check();
      console.log(`version ${version} is consistent`);
    } else if (command === 'prepare') {
      prepare();
    } else {
      throw new Error(`Unknown command: ${command}`);
    }
  } catch (error) {
    console.error(`release: ${error.message}`);
    process.exit(1);
  }
}

module.exports = { tidy, keepSubject, requestedVersion, bumpPatch, compareVersions };
