#!/usr/bin/env node
'use strict';

/*
 * RGB proof: two panel shots on the rgb skin, 3.2 seconds apart, in docs/renders.
 * The harness throws when the hue animation is not running, when the title is
 * transparent, or when the colour is the same in both moments. The two PNGs
 * must also differ byte for byte. Baselines are not touched: SHOT_DIR is a
 * temp folder.
 *
 *   npm run rgb:proof
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'docs', 'renders');
const TMP_DIR = path.join(os.tmpdir(), 'nitro-wraith-rgb-proof');

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.rmSync(TMP_DIR, { recursive: true, force: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

console.log('rgb: proof on the rgb skin (two moments, 3.2 s apart)...');
const result = spawnSync(process.execPath, [path.join(ROOT, 'tests', 'live', 'run.js')], {
  cwd: ROOT,
  stdio: 'inherit',
  env: {
    ...process.env,
    SHOT_DIR: TMP_DIR,
    VISUAL_CAPTURE: '1',
    VISUAL_ONLY: '1',
    VISUAL_RGB_DIR: OUT_DIR,
  },
});
if (result.error) {
  console.error(`rgb: ${result.error.message}`);
  process.exit(1);
}
if (result.status !== 0) {
  console.error(`rgb: the harness failed with exit ${result.status}`);
  process.exit(result.status || 1);
}

const a = path.join(OUT_DIR, 'rgb-proof-t0.png');
const b = path.join(OUT_DIR, 'rgb-proof-t1.png');
for (const file of [a, b]) {
  if (!fs.existsSync(file) || fs.statSync(file).size < 4096) {
    console.error(`rgb: missing ${path.basename(file)}`);
    process.exit(1);
  }
}
if (fs.readFileSync(a).equals(fs.readFileSync(b))) {
  console.error('rgb: the two shots are identical; the colour did not change');
  process.exit(1);
}
fs.rmSync(TMP_DIR, { recursive: true, force: true });
console.log('rgb: rgb-proof-t0.png and rgb-proof-t1.png are in docs/renders/ and they differ');
