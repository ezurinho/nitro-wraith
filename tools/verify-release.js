#!/usr/bin/env node
'use strict';

/*
 * Check one published NITRO WRAITH release.
 *
 *   1. The @version in the downloaded userscript matches the release tag.
 *   2. The cap the userscript ships is at least 2 WPM over the target.
 *
 * Usage: node tools/verify-release.js v8.14.220 <dir>
 *
 * The guard runs before the upload and again on the downloaded assets, so a
 * stale build or a stale version cannot reach a user.
 */

const fs = require('node:fs');
const path = require('node:path');

function fail(message) {
  console.error(`verify-release: ${message}`);
  process.exit(1);
}

function functionText(source, name) {
  const start = source.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`the asset has no ${name}()`);
  const open = source.indexOf('{', start);
  if (open < 0) throw new Error(`the asset has no body for ${name}()`);
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`the body of ${name}() does not close`);
}

function capRules(source) {
  const body = ['paceCeilingFor', 'ceilingForTarget']
    .map((name) => functionText(source, name))
    .join('\n');
  const build = new Function('clamp', 'wpmInt', `${body}\nreturn { paceCeilingFor, ceilingForTarget };`);
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const wpmInt = (value) => {
    const number = Number(value);
    return Number.isFinite(number) ? Math.round(number) : 0;
  };
  return build(clamp, wpmInt);
}

const tag = process.argv[2] || '';
const dir = process.argv[3] || '.';

if (!/^v\d+\.\d+\.\d+$/.test(tag)) fail(`the tag is not vX.Y.Z: ${tag || '(empty)'}`);

const file = path.join(dir, 'nitro-wraith.user.js');
let source = '';
try {
  source = fs.readFileSync(file, 'utf8');
} catch {
  fail(`cannot read ${file}`);
}

const versionLine = source.match(/^\/\/ @version\s+(\S+)/m);
const version = versionLine ? versionLine[1] : '';
if (!version) fail('the userscript has no @version line');
if (`v${version}` !== tag) {
  fail(`the userscript says ${version}, but the release tag is ${tag}`);
}

const rules = capRules(source);
const cases = [
  [230, 216],
  [230, 230],
  [230, 214],
  [45, 59],
];
const shown = [];
for (const [top, target] of cases) {
  const cap = rules.ceilingForTarget(top, target);
  if (cap < target + 2) {
    fail(`the published cap ${cap} is under the target ${target} + 2 for a ${top} top`);
  }
  shown.push(`${cap}/${target}`);
}

console.log(`release ${tag}: user.js ${version}, cap/target ${shown.join(', ')}`);
