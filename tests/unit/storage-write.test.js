'use strict';

/*
 * When the browser blocks localStorage, the panel said the setting was saved
 * and lost it on reload. This runs the real `disk` object and checks that the
 * first failed write leaves one visible notice and later failures stay quiet.
 *
 *   npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test, summary } = require('./harness');

const source = fs.readFileSync(path.join(__dirname, '..', '..', 'src', '30-profile.js'), 'utf8');
const start = source.indexOf('  let storageWriteWarned');
const end = source.indexOf('  function readCount', start);
assert.ok(start > 0 && end > start, 'the disk block is where the test expects it');
const diskBlock = source.slice(start, end);

function loadDisk({ blocked }) {
  const store = new Map();
  const notices = [];
  const sandbox = {
    KEYS: { calibrationAt: 'nta:calibrationAt' },
    countReadCache: new Map(),
    calibrationReadAt: 0,
    clearPersistRaw: () => {},
    log: (...args) => notices.push(args.join(' ')),
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => {
        if (blocked) throw new Error('QuotaExceededError');
        store.set(key, String(value));
      },
      removeItem: (key) => store.delete(key),
    },
  };
  const { disk } = vm.runInNewContext(`${diskBlock}\n;({ disk });`, sandbox, { filename: '30-profile.js' });
  return { disk, notices };
}

test('the first failed write leaves one clear notice', () => {
  const { disk, notices } = loadDisk({ blocked: true });
  assert.equal(disk.set('nta:prefs', '{}'), false);
  assert.equal(disk.set('nta:prefs', '{}'), false);
  assert.equal(notices.length, 1);
  assert.match(notices[0], /could not be saved/);
  assert.match(notices[0], /storage is blocked or full/);
});

test('a successful write stays silent', () => {
  const { disk, notices } = loadDisk({ blocked: false });
  assert.equal(disk.set('nta:prefs', '{}'), true);
  assert.equal(notices.length, 0);
});

summary('storage write');
