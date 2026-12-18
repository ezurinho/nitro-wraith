#!/usr/bin/env node
'use strict';

/*
 * Full-page docs renders: the race page at 1920x1080, 1440x900, 1366x768 and
 * 390x844 with the panel on its carbon skin, plus the LOG view scrolled to
 * the points goal and what-if block at 1920, 1440 and 390. Goes through the
 * same harness as the visual baselines, with SHOT_DIR in a temp folder so the
 * baselines are untouched; the PNGs land in docs/renders/. The harness throws
 * when the panel is not carbon or leaves the viewport.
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

console.log('renders: capturing the race page at 1920, 1440, 1366 and 390 wide plus the LOG card at 1920, 1440 and 390...');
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
for (const file of [
  'page-1920x1080-carbon.png', 'page-1440x900-carbon.png', 'page-1366x768-carbon.png', 'page-390x844-carbon.png',
  'advanced-1920x1080-carbon.png', 'advanced-1440x900-carbon.png', 'advanced-1366x768-carbon.png', 'advanced-390x844-carbon.png',
  'log-1920x1080-carbon.png', 'log-1440x900-carbon.png', 'log-390x844-carbon.png',
  'clock-1920x1080-carbon.png', 'clock-1440x900-carbon.png', 'clock-390x844-carbon.png',
  'days-1920x1080-carbon.png', 'days-1440x900-carbon.png', 'days-390x844-carbon.png',
  'milestone-1920x1080-carbon.png', 'milestone-1440x900-carbon.png', 'milestone-390x844-carbon.png',
  'pace-1920x1080-carbon.png', 'pace-1440x900-carbon.png', 'pace-390x844-carbon.png',
  'goal-1920x1080-carbon.png', 'goal-1440x900-carbon.png', 'goal-390x844-carbon.png',
  'chart-1920x1080-carbon.png', 'chart-1440x900-carbon.png', 'chart-390x844-carbon.png',
]) {
  const p = path.join(OUT_DIR, file);
  if (!fs.existsSync(p) || fs.statSync(p).size < 4096) {
    console.error(`renders: missing ${file}`);
    missing += 1;
  }
}
fs.rmSync(TMP_DIR, { recursive: true, force: true });
if (missing) process.exit(1);
console.log('renders: page and LOG renders at 1920, 1440, 1366 and 390 are in docs/renders/');
