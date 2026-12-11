'use strict';

/*
 * Pure helpers for the panel visual comparison.
 *
 * The CLI in `visual.js` owns the browser capture and the report. These
 * functions only read and compare PNG files, so a local test can run them
 * without a browser. The tolerance is a parameter, never a hidden constant.
 */

const fs = require('fs');
const zlib = require('zlib');

const PNG_SIGNATURE = 0x89504e47;

function decodePng(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 33 || buffer.readUInt32BE(0) !== PNG_SIGNATURE) {
    throw new Error('not a PNG');
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idat = [];

  for (let offset = 8; offset + 8 <= buffer.length;) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const start = offset + 8;
    const end = start + length;
    if (end + 4 > buffer.length) throw new Error('truncated PNG chunk');

    if (type === 'IHDR') {
      width = buffer.readUInt32BE(start);
      height = buffer.readUInt32BE(start + 4);
      bitDepth = buffer[start + 8];
      colorType = buffer[start + 9];
      interlace = buffer[start + 12];
    } else if (type === 'IDAT') {
      idat.push(buffer.subarray(start, end));
    } else if (type === 'IEND') {
      break;
    }

    offset = end + 4;
  }

  if (!width || !height) throw new Error('PNG without a usable IHDR');
  if (bitDepth !== 8) throw new Error(`unsupported PNG bit depth ${bitDepth}`);
  if (interlace !== 0) throw new Error('interlaced PNG is not supported');
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error(`unsupported PNG color type ${colorType}`);
  if (!idat.length) throw new Error('PNG without IDAT');

  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const pixels = Buffer.alloc(stride * height);
  let pos = 0;

  for (let y = 0; y < height; y++) {
    const filter = raw[pos];
    pos += 1;
    const row = raw.subarray(pos, pos + stride);
    pos += stride;
    if (row.length !== stride) throw new Error('truncated PNG scanline');
    const out = pixels.subarray(y * stride, (y + 1) * stride);
    const prev = y ? pixels.subarray((y - 1) * stride, y * stride) : null;

    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? out[x - channels] : 0;
      const b = prev ? prev[x] : 0;
      const c = prev && x >= channels ? prev[x - channels] : 0;
      let value = row[x];

      if (filter === 1) value += a;
      else if (filter === 2) value += b;
      else if (filter === 3) value += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        value += pa <= pb && pa <= pc ? a : (pb <= pc ? b : c);
      } else if (filter !== 0) {
        throw new Error(`unsupported PNG filter ${filter}`);
      }

      out[x] = value & 0xff;
    }
  }

  return { width, height, channels, pixels };
}

function rgbaAt(image, x, y) {
  const index = (y * image.width + x) * image.channels;
  const p = image.pixels;
  if (image.channels === 1) return [p[index], p[index], p[index], 255];
  if (image.channels === 2) return [p[index], p[index], p[index], p[index + 1]];
  if (image.channels === 3) return [p[index], p[index + 1], p[index + 2], 255];
  return [p[index], p[index + 1], p[index + 2], p[index + 3]];
}

function crc32Table() {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
}
const CRC_TABLE = crc32Table();

function crc32(buffer) {
  let c = -1;
  for (let i = 0; i < buffer.length; i++) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function comparePair(baselineFile, currentFile, thresholds) {
  const baseline = decodePng(fs.readFileSync(baselineFile));
  const current = decodePng(fs.readFileSync(currentFile));

  if (baseline.width !== current.width || baseline.height !== current.height) {
    return {
      ok: false,
      reason: 'size',
      baseline: { width: baseline.width, height: baseline.height },
      current: { width: current.width, height: current.height },
      changed: null,
      pixels: null,
      ratio: 1,
    };
  }

  const total = baseline.width * baseline.height;
  const overlay = Buffer.alloc(total * 4);
  let changed = 0;
  let minX = baseline.width;
  let minY = baseline.height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < baseline.height; y++) {
    for (let x = 0; x < baseline.width; x++) {
      const a = rgbaAt(baseline, x, y);
      const b = rgbaAt(current, x, y);
      const delta = Math.max(
        Math.abs(a[0] - b[0]),
        Math.abs(a[1] - b[1]),
        Math.abs(a[2] - b[2]),
        Math.abs(a[3] - b[3]),
      );
      const index = (y * baseline.width + x) * 4;

      if (delta > thresholds.channelTolerance) {
        changed += 1;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        overlay[index] = 255;
        overlay[index + 1] = 47;
        overlay[index + 2] = 88;
        overlay[index + 3] = 255;
      } else {
        const gray = Math.round((a[0] + a[1] + a[2]) / 3 * 0.28);
        overlay[index] = gray;
        overlay[index + 1] = gray;
        overlay[index + 2] = gray;
        overlay[index + 3] = 255;
      }
    }
  }

  const ratio = changed / total;
  return {
    ok: ratio <= thresholds.maxDiffRatio,
    reason: ratio <= thresholds.maxDiffRatio ? null : 'pixels',
    width: baseline.width,
    height: baseline.height,
    pixels: total,
    changed,
    ratio,
    bbox: changed ? { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 } : null,
    overlay,
  };
}

function failureMessage(failed, total, thresholds, diffDir) {
  const ratio = (Number(thresholds.maxDiffRatio) * 100).toFixed(2);
  const channel = Number(thresholds.channelTolerance);
  return `visual: ${failed}/${total} shots outside the declared threshold ${ratio}% `
    + `(channel ${channel}/255). Diff images are in ${diffDir}.`;
}

module.exports = { comparePair, decodePng, encodePng, failureMessage };
