#!/usr/bin/env node
'use strict';

/*
 * The README must describe the command that ships.
 *
 * The launcher is built from launcher/ and asked for its real `--help`; the
 * README flags are compared with that output. The README version is compared
 * with package.json and the generated userscript, and every `npm run` command
 * in the README must exist in package.json.
 *
 *   node tools/readme-truth.js
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const README = path.join(ROOT, 'README.md');
const PACKAGE = path.join(ROOT, 'package.json');
const SCRIPT = path.join(ROOT, 'nitro-wraith.user.js');
const LAUNCHER = path.join(ROOT, 'launcher');
const HELPER_FLAGS = new Set(['--help', '-h']);
const FLAG = /(?<![\w-])--[a-z][a-z0-9-]*/g;
const NPM_RUN = /\bnpm run ([a-z0-9:-]+)/g;

function fail(message) {
  throw new Error(message);
}

function read(file) {
  return fs.readFileSync(file, 'utf8');
}

function versions(text, pkg, script) {
  const badge = text.match(/version-(\d+\.\d+\.\d+)-/);
  const release = text.match(/\*\*\[(\d+\.\d+\.\d+)\]\(/);
  if (!badge) fail('README.md has no version badge.');
  if (!release) fail('README.md has no current release heading.');
  if (!pkg.version) fail('package.json has no version.');
  if (!script) fail('nitro-wraith.user.js has no @version.');
  const all = {
    package: pkg.version,
    userscript: script,
    badge: badge[1],
    release: release[1],
  };
  const expected = pkg.version;
  const wrong = Object.entries(all).filter(([, value]) => value !== expected);
  if (wrong.length) {
    fail(`version mismatch: ${wrong.map(([key, value]) => `${key}=${value}`).join(', ')} (expected ${expected}).`);
  }
  return expected;
}

function launcherHelp() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'nitro-readme-'));
  const binary = path.join(temp, process.platform === 'win32' ? 'launcher.exe' : 'launcher');
  try {
    // The launcher embeds this file. It is generated and ignored by git.
    fs.copyFileSync(SCRIPT, path.join(LAUNCHER, 'assets', 'userscript.js'));
    const go = process.env.GO || 'go';
    const build = spawnSync(go, ['build', '-trimpath', '-o', binary, '.'], {
      cwd: LAUNCHER,
      encoding: 'utf8',
    });
    if (build.error) fail(`cannot run ${go}: ${build.error.message}`);
    if (build.status !== 0) {
      fail(`launcher build failed: ${(build.stderr || build.stdout || '').trim()}`);
    }
    const help = spawnSync(binary, ['--help'], { encoding: 'utf8' });
    if (help.error) fail(`cannot run the launcher: ${help.error.message}`);
    if (help.status !== 0) {
      fail(`launcher --help exited ${help.status}: ${(help.stderr || '').trim()}`);
    }
    return `${help.stdout || ''}\n${help.stderr || ''}`;
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

function helpFlags(text) {
  const flags = new Set();
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s+-([a-z][a-z0-9-]*)/);
    if (match) flags.add(`--${match[1]}`);
  }
  return flags;
}

function readmeFlags(text) {
  return new Set([...text.matchAll(FLAG)].map((match) => match[0]));
}

function npmCommands(text) {
  return new Set([...text.matchAll(NPM_RUN)].map((match) => match[1]));
}

function main() {
  const text = read(README);
  const pkg = JSON.parse(read(PACKAGE));
  const scriptVersion = (read(SCRIPT).match(/^\/\/ @version\s+(\S+)/m) || [])[1];
  const version = versions(text, pkg, scriptVersion);

  const scripts = new Set(Object.keys(pkg.scripts || {}));
  const commands = npmCommands(text);
  const missingCommands = [...commands].filter((name) => !scripts.has(name)).sort();
  if (missingCommands.length) {
    fail(`README.md names npm scripts that do not exist: ${missingCommands.join(', ')}`);
  }

  const advertised = readmeFlags(text);
  const accepted = helpFlags(launcherHelp());
  for (const flag of HELPER_FLAGS) {
    advertised.delete(flag);
    accepted.delete(flag);
  }
  const unknown = [...advertised].filter((flag) => !accepted.has(flag)).sort();
  const missing = [...accepted].filter((flag) => !advertised.has(flag)).sort();
  const errors = [];
  if (unknown.length) errors.push(`README.md names launcher flags the command rejects: ${unknown.join(', ')}`);
  if (missing.length) errors.push(`README.md misses launcher flags: ${missing.join(', ')}`);
  if (errors.length) fail(errors.join('\n'));

  console.log(`readme-truth: ${version}; ${accepted.size} launcher flags; ${commands.size} npm commands`);
}

try {
  main();
} catch (error) {
  console.error(`readme-truth: ${error.message}`);
  process.exit(1);
}
