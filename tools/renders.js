#!/usr/bin/env node
'use strict';

/*
 * Full-page docs renders: the race page at 1920x1080 and 1366x768 with the
 * panel on its carbon skin. Goes through the same harness as the visual
 * baselines, with SHOT_DIR in a temp folder so the baselines are untouched;
 * the two page PNGs land in docs/renders/. The harness throws when the panel
 * is not carbon or leaves the viewport.
 *
 *   npm run renders
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'docs', 'renders');
const TMP_DIR = path.join(os.tmpdir(), 'nitro-wraith-renders');

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.rmSync(TMP_DIR, { recursive: true, force: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

console.log('renders: capturing the race page at 1920x1080 and 1366x768...');
const result = spawnSync(process.execPath, [path.join(ROOT, 'tests', 'live', 'run.js')], {
  cwd: ROOT,
  stdio: 'inherit',
  env: {
    ...process.env,
    SHOT_DIR: TMP_DIR,
    VISUAL_CAPTURE: '1',
    VISUAL_ONLY: '1',
    VISUAL_FULL_DIR: OUT_DIR,
  },
});
if (result.error) {
  console.error(`renders: ${result.error.message}`);
  process.exit(1);
}
if (result.status !== 0) {
  console.error(`renders: the harness failed with exit ${result.status}`);
  process.exit(result.status || 1);
}

let missing = 0;
for (const file of ['page-1920x1080-carbon.png', 'page-1366x768-carbon.png']) {
  const p = path.join(OUT_DIR, file);
  if (!fs.existsSync(p) || fs.statSync(p).size < 4096) {
    console.error(`renders: missing ${file}`);
    missing += 1;
  }
}
fs.rmSync(TMP_DIR, { recursive: true, force: true });
if (missing) process.exit(1);
console.log('renders: page-1920x1080-carbon.png and page-1366x768-carbon.png are in docs/renders/');
