'use strict';

/*
 * The visual comparison has a declared tolerance. This test runs the same
 * pixel compare locally with small PNGs, so a broken threshold or a missing
 * failure sentence is caught before the Windows job.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { comparePair, encodePng, failureMessage } = require('../../tools/visual-compare.js');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nta-visual-'));
const baseFile = path.join(dir, 'base.png');
const sameFile = path.join(dir, 'same.png');
const oneFile = path.join(dir, 'one.png');
const smallFile = path.join(dir, 'small.png');

function solid(width, height, rgba) {
  const pixels = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    for (let c = 0; c < 4; c += 1) pixels[i * 4 + c] = rgba[c];
  }
  return pixels;
}

const white = [255, 255, 255, 255];
const base = solid(20, 20, white);
fs.writeFileSync(baseFile, encodePng(20, 20, base));
fs.writeFileSync(sameFile, encodePng(20, 20, base));

const one = Buffer.from(base);
one[0] = 0;
one[1] = 0;
one[2] = 0;
fs.writeFileSync(oneFile, encodePng(20, 20, one));
fs.writeFileSync(smallFile, encodePng(19, 20, solid(19, 20, white)));

const strict = { maxDiffRatio: 0.0024, channelTolerance: 12 };
const declared = { maxDiffRatio: 0.0025, channelTolerance: 12 };

const same = comparePair(baseFile, sameFile, strict);
assert.equal(same.ok, true);
assert.equal(same.changed, 0);
assert.equal(same.reason, null);

const onePixel = comparePair(baseFile, oneFile, declared);
assert.equal(onePixel.changed, 1);
assert.equal(onePixel.pixels, 400);
assert.equal(onePixel.ratio, 0.0025);
assert.equal(onePixel.ok, true, 'one dark pixel sits on the declared edge');
assert.deepEqual(onePixel.bbox, { x: 0, y: 0, width: 1, height: 1 });

const over = comparePair(baseFile, oneFile, strict);
assert.equal(over.ok, false);
assert.equal(over.reason, 'pixels');
assert.equal(over.changed, 1);

const size = comparePair(baseFile, smallFile, declared);
assert.equal(size.ok, false);
assert.equal(size.reason, 'size');
assert.deepEqual(size.baseline, { width: 20, height: 20 });
assert.deepEqual(size.current, { width: 19, height: 20 });

const message = failureMessage(1, 30, declared, 'tests/visual/current');
assert.match(message, /1\/30 shots outside the declared threshold 0\.25%/);
assert.match(message, /channel 12\/255/);
assert.match(message, /tests\/visual\/current/);

fs.rmSync(dir, { recursive: true, force: true });
console.log('visual compare: threshold, pixel and size cases hold');
