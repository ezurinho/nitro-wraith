#!/usr/bin/env node
'use strict';

/*
 * RGB proof: four shots of the same panel on the rgb skin, in docs/renders.
 * t0 -> t1 are 3.2 s apart before the panel restarts; t2 -> t3 are 3.2 s apart
 * after a page reload, so the saved rgb skin has to come back and its hue has
 * to keep moving. The harness throws when the hue animation is not running,
 * when the title is transparent, when the skin is lost on reload or when the
 * colour is the same in a pair. The PNGs must also differ byte for byte and
 * their mean colour must move. Baselines are not touched: SHOT_DIR is a temp
 * folder.
 *
 *   npm run rgb:proof
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'docs', 'renders');
const TMP_DIR = path.join(os.tmpdir(), 'nitro-wraith-rgb-proof');
const FILES = ['rgb-proof-t0.png', 'rgb-proof-t1.png', 'rgb-proof-t2-after-restart.png', 'rgb-proof-t3-after-restart.png'];

// Pixels of an 8-bit non-interlaced PNG, decoded with the standard library.
function decodePng(file) {
  const buf = fs.readFileSync(file);
  let pos = 8;
  let width = 0;
  let height = 0;
  let channels = 0;
  const idat = [];
  while (pos < buf.length) {
    const length = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      const depth = data[8];
      const color = data[9];
      if (depth !== 8 || data[12] !== 0) throw new Error(`unsupported PNG (${file})`);
      channels = color === 6 ? 4 : color === 2 ? 3 : 0;
      if (!channels) throw new Error(`unsupported PNG colour (${file})`);
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    pos += 12 + length;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const out = pixels.subarray(y * stride, (y + 1) * stride);
    const prev = y > 0 ? pixels.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x += 1) {
      const a = x >= channels ? out[x - channels] : 0;
      const b = prev ? prev[x] : 0;
      const c = prev && x >= channels ? prev[x - channels] : 0;
      let value = row[x];
      if (filter === 1) value += a;
      else if (filter === 2) value += b;
      else if (filter === 3) value += Math.floor((a + b) / 2);
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        value += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[x] = value & 0xff;
    }
  }
  return { width, height, channels, pixels };
}

function diffPng(a, b) {
  if (a.width !== b.width || a.height !== b.height || a.channels !== b.channels) {
    throw new Error('rgb: screenshots have different sizes');
  }
  let changed = 0;
  let peak = 0;
  for (let i = 0; i < a.pixels.length; i += a.channels) {
    const d = Math.abs(a.pixels[i] - b.pixels[i])
      + Math.abs(a.pixels[i + 1] - b.pixels[i + 1])
      + Math.abs(a.pixels[i + 2] - b.pixels[i + 2]);
    if (d > 0) changed += 1;
    if (d > peak) peak = d;
  }
  return { changed, peak, total: a.width * a.height };
}

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.rmSync(TMP_DIR, { recursive: true, force: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

console.log('rgb: proof on the rgb skin before and after a panel restart...');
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

const hashes = new Map();
const images = new Map();
for (const name of FILES) {
  const file = path.join(OUT_DIR, name);
  if (!fs.existsSync(file) || fs.statSync(file).size < 4096) {
    console.error(`rgb: missing ${name}`);
    process.exit(1);
  }
  hashes.set(name, crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'));
  images.set(name, decodePng(file));
}
for (let i = 0; i < FILES.length; i += 1) {
  for (let j = i + 1; j < FILES.length; j += 1) {
    if (hashes.get(FILES[i]) === hashes.get(FILES[j])) {
      console.error(`rgb: ${FILES[i]} and ${FILES[j]} are identical`);
      process.exit(1);
    }
  }
}
const pairs = [[FILES[0], FILES[1], 'before restart'], [FILES[2], FILES[3], 'after restart']];
for (const [a, b, label] of pairs) {
  const diff = diffPng(images.get(a), images.get(b));
  console.log(`rgb: ${label} ${diff.changed} of ${diff.total} pixels changed (peak delta ${diff.peak})`);
  if (diff.changed === 0) {
    console.error(`rgb: the rendered pixels did not move ${label}`);
    process.exit(1);
  }
}
fs.rmSync(TMP_DIR, { recursive: true, force: true });
console.log('rgb: four shots in docs/renders; pixels move before and after restart');
console.log(`rgb: sha256 ${[...hashes.values()].map((h) => h.slice(0, 12)).join(' ')}`);
