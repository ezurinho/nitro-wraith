'use strict';

/*
 * El panel se estira como una ventana. El tamano se recorta al viewport, y el
 * clamp vive en 85-queue-helpers.js para que el panel de carrera y el garaje
 * compartan los mismos limites sin abrir Chrome.
 *
 *   npm run test:unit
 */

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

const helpers = loadFragment('85-queue-helpers.js', [
  'panelSizeClamp',
  'panelSizeParse',
  'panelSizeLabel',
  'PANEL_SIZE_MIN_WIDTH',
  'PANEL_SIZE_MIN_HEIGHT',
]);

test('a dragged size is clamped between the minimum and the viewport', () => {
  const small = helpers.panelSizeClamp(10, 10, 1280, 800);
  assert.equal(small.width, helpers.PANEL_SIZE_MIN_WIDTH);
  assert.equal(small.height, helpers.PANEL_SIZE_MIN_HEIGHT);

  const big = helpers.panelSizeClamp(5000, 4000, 1280, 800);
  assert.equal(big.width, 1264);
  assert.equal(big.height, 784);
});

test('the same stored size is clamped again on a narrow screen', () => {
  const narrow = helpers.panelSizeClamp(800, 600, 320, 480);
  assert.equal(narrow.width, 304, '320 px minus the two 8 px margins');
  assert.equal(narrow.height, 464);
});

test('the live size label is plain ASCII and rounds', () => {
  assert.equal(helpers.panelSizeLabel(340, 260), '340 x 260');
  assert.equal(helpers.panelSizeLabel(340.4, 260.4), '340 x 260');
  assert.equal(helpers.panelSizeLabel(NaN, -5), '0 x 0');
});

test('a stored size is read back and junk is ignored', () => {
  const parsed = helpers.panelSizeParse('{"width":360,"height":300}');
  assert.equal(parsed.width, 360);
  assert.equal(parsed.height, 300);
  assert.equal(helpers.panelSizeParse(''), null);
  assert.equal(helpers.panelSizeParse('{}'), null);
  assert.equal(helpers.panelSizeParse('not json'), null);
});

summary('panel size');
