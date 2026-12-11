#!/usr/bin/env node
'use strict';

/*
 * The README must describe the command that ships.
 *
 * The README version is compared with package.json and the generated
 * userscript, and every `npm run` command in the README must exist in
 * package.json.
 *
 *   node tools/readme-truth.js
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const README = path.join(ROOT, 'README.md');
const PACKAGE = path.join(ROOT, 'package.json');
const SCRIPT = path.join(ROOT, 'nitro-wraith.user.js');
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

  console.log(`readme-truth: ${version}; ${commands.size} npm commands`);
}

try {
  main();
} catch (error) {
  console.error(`readme-truth: ${error.message}`);
  process.exit(1);
}
