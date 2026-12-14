'use strict';

// The update card shows one short line from the release body. The parser must
// drop markdown noise and never return an empty line, and the panel must paint
// it from the saved update state.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const { releaseNoteLine } = loadFragment('10-config.js', ['releaseNoteLine'], {
  window: {},
  document: {},
  localStorage: { getItem: () => null, setItem: () => {} },
  Date,
});

test('a markdown heading becomes one plain line', () => {
  assert.equal(releaseNoteLine('## Finish ETA\n\nMore text'), 'Finish ETA');
});

test('a bullet keeps its words and drops the link syntax', () => {
  assert.equal(
    releaseNoteLine('- show [the finish row](https://x.test) in `lowercase`\n\nmore'),
    'show the finish row in lowercase',
  );
});

test('an empty or missing body has no line', () => {
  assert.equal(releaseNoteLine(''), '');
  assert.equal(releaseNoteLine(null), '');
  assert.equal(releaseNoteLine('#\n\n-'), '');
});

test('a long line is cut to a panel-sized line', () => {
  assert.equal(releaseNoteLine('x'.repeat(300)).length, 120);
});

test('the update card asks for the note row', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', '..', 'src', '83-panel-html.js'), 'utf8');
  const refs = fs.readFileSync(path.join(__dirname, '..', '..', 'src', '80a0-panel-refs.js'), 'utf8');
  assert.match(html, /data-field="upNotes"/);
  assert.match(refs, /upNotes:/);
});

summary('update-notes');
