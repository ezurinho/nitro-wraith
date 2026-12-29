#!/usr/bin/env node
'use strict';

/*
 * Verifies the frozen working records against docs/ARCHIVE.md.
 *
 * The archive promises that each file is kept verbatim and pins its bytes with
 * a SHA-256 hash. Without this check the promise is only a comment: the next
 * nightly cycle could edit `docs/NIGHT-LOG.md` and silently invalidate the
 * evidence it cites.
 *
 *   node tools/archive.js check
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const ARCHIVE = path.join(ROOT, 'docs', 'ARCHIVE.md');
const ROW = /^\|\s*\[`?([^`\]]+)`?\]\(([^)]+)\)\s*\|\s*`([0-9a-f]{64})`\s*\|/gm;
// The list is part of the contract: deleting a row must fail, not silently
// shrink the archive to the files that happen to remain.
const REQUIRED = [
  'docs/PLAN.md',
  'docs/RESEARCH.md',
  'docs/NIGHT-LOG.md',
  'DEEP_RESEARCH_NITRO_WRAITH_2026-11-24.md',
];

function check(root = ROOT) {
  const archive = path.join(root, 'docs', 'ARCHIVE.md');
  const text = fs.readFileSync(archive, 'utf8');
  const rows = [...text.matchAll(ROW)];
  if (!rows.length) throw new Error('docs/ARCHIVE.md has no hashed files.');
  const labels = new Set(rows.map(([, label]) => label));
  for (const required of REQUIRED) {
    if (!labels.has(required)) {
      throw new Error(`docs/ARCHIVE.md dropped the frozen record for ${required}.`);
    }
  }

  for (const [, label, link, expected] of rows) {
    const file = path.resolve(path.dirname(archive), link);
    if (!fs.existsSync(file)) throw new Error(`Archived file is missing: ${label}`);
    const actual = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    if (actual !== expected) {
      throw new Error(
        `${label} changed: expected ${expected}, got ${actual}. Frozen records must stay verbatim.`,
      );
    }
  }

  return rows.length;
}

if (require.main === module) {
  try {
    const command = process.argv[2] || 'check';
    if (command === 'check') {
      const count = check();
      console.log(`archive: ${count} frozen records match their hashes.`);
    } else throw new Error(`Unknown command: ${command}`);
  } catch (error) {
    console.error(`archive: ${error.message}`);
    process.exit(1);
  }
}

module.exports = { check };
