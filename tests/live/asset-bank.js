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
    timeout: 120000,
    killSignal: 'SIGKILL',
  });
  if (run.error) {
    console.error(`asset bank text ${text} failed: ${run.error.message}`);
    process.exit(1);
  }
  if (run.signal) {
    console.error(`asset bank text ${text} was killed by ${run.signal} after 120 seconds`);
    process.exit(1);
  }
  if (run.status !== 0) process.exit(run.status || 1);
}
