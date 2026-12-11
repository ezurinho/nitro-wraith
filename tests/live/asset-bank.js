/* global process */
'use strict';

/*
 * Run the published asset bank on all three texts. The old npm script used
 * `BANK_TEXT=1 node ...`, which is shell syntax and fails on Windows.
 */

const { spawnSync } = require('node:child_process');
const path = require('node:path');

const script = path.join(__dirname, 'asset-pace.js');
for (let text = 0; text < 3; text += 1) {
  const run = spawnSync(process.execPath, [script], {
    env: { ...process.env, BANK_TEXT: String(text) },
    stdio: 'inherit',
  });
  if (run.error) {
    console.error(run.error.message);
    process.exit(1);
  }
  if (run.status !== 0) process.exit(run.status || 1);
}
