'use strict';

/*
 * When the browser blocks localStorage, the panel said the setting was saved
 * and lost it on reload. This runs the real `disk` object and checks that the
 * first failed write leaves one visible notice and later failures stay quiet.
 *
 * It also covers the list writer: a full quota gets one shorter try, so the
 * newest rows survive instead of the whole history disappearing.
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

function loadDisk({ blocked = false, capacity = Infinity } = {}) {
  const store = new Map();
  const notices = [];
  const sandbox = {
    KEYS: { calibrationAt: 'nta:calibrationAt', history: 'nta:history' },
    countReadCache: new Map(),
    calibrationReadAt: 0,
    clearPersistRaw: () => {},
    log: (...args) => notices.push(args.join(' ')),
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => {
        if (blocked || String(value).length > capacity) throw new Error('QuotaExceededError');
        store.set(key, String(value));
      },
      removeItem: (key) => store.delete(key),
      key: (index) => Array.from(store.keys())[index] ?? null,
      get length() { return store.size; },
    },
  };
  const api = vm.runInNewContext(`${diskBlock}\n;({ disk, saveJsonList, storageReport });`, sandbox, {
    filename: '30-profile.js',
  });
  return { ...api, notices };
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
  const { disk, notices } = loadDisk();
  assert.equal(disk.set('nta:prefs', '{}'), true);
  assert.equal(notices.length, 0);
});

test('a full storage keeps the newest rows instead of losing the write', () => {
  const rows = Array.from({ length: 10 }, (_, index) => ({ index, pad: 'x'.repeat(8) }));
  const capacity = JSON.stringify(rows.slice(-5)).length + 1;
  const { saveJsonList, notices } = loadDisk({ capacity });

  const kept = saveJsonList('nta:history', rows);

  assert.equal(kept.length, 5);
  assert.equal(kept[kept.length - 1].index, 9);
  assert.equal(notices.length, 1);
  assert.match(notices[0], /kept the newest 5 rows/);
  assert.doesNotMatch(notices[0], /could not be saved/);
});

test('a very full storage keeps a short newest tail', () => {
  const rows = Array.from({ length: 10 }, (_, index) => ({ index, pad: 'x'.repeat(8) }));
  // The newest two rows fit; three do not, so the old single half try failed.
  const capacity = JSON.stringify(rows.slice(-2)).length;
  const { saveJsonList, notices } = loadDisk({ capacity });

  const kept = saveJsonList('nta:history', rows);

  assert.equal(kept.length, 2);
  assert.deepEqual(kept.map((row) => row.index), [8, 9]);
  assert.equal(notices.length, 1);
  assert.match(notices[0], /kept the newest 2 rows/);
});

test('the storage report counts the saved history rows', () => {
  const { disk, storageReport } = loadDisk();
  disk.set('nta:history', JSON.stringify([{ index: 1 }, { index: 2 }, { index: 3 }]));

  assert.equal(storageReport().history_rows, 3);
});

test('the storage report does not trust a corrupt history list', () => {
  const { disk, storageReport } = loadDisk();
  disk.set('nta:history', '{not json');

  assert.equal(storageReport().history_rows, null);
});

test('the storage report counts only this script keys', () => {
  const { disk, storageReport } = loadDisk();
  disk.set('nta:prefs', '{"a":1}');
  disk.set('ntQueue:notice', 'x');
  disk.set('other:key', 'ignored');

  const report = storageReport();

  assert.equal(report.keys, 2);
  assert.equal(report.bytes, 'nta:prefs'.length + 7 + 'ntQueue:notice'.length + 1);
  assert.equal(report.write_failed, false);
});

test('the storage report remembers a failed write', () => {
  const { disk, storageReport } = loadDisk({ blocked: true });
  disk.set('nta:prefs', '{}');

  assert.equal(storageReport().write_failed, true);
});

test('a blocked storage still reports one warning and no rows', () => {
  const rows = [{ index: 1 }, { index: 2 }];
  const { saveJsonList, notices } = loadDisk({ blocked: true });

  assert.equal(saveJsonList('nta:history', rows), null);
  assert.equal(notices.length, 1);
  assert.match(notices[0], /could not be saved/);
});

// The day count used a raw setItem before: a full quota dropped it without the
// warning every other setting already showed.
const historySource = fs.readFileSync(
  path.join(__dirname, '..', '..', 'src', '32-history.js'),
  'utf8'
);
const bumpStart = historySource.indexOf('  function bumpDailyRaces');
const bumpEnd = historySource.indexOf('  function dailyRacesNow', bumpStart);
assert.ok(bumpStart > 0 && bumpEnd > bumpStart, 'bumpDailyRaces is where the test expects it');
const bumpBlock = historySource.slice(bumpStart, bumpEnd);

test('the day count is saved through the guarded writer', () => {
  const calls = [];
  const sandbox = {
    KEYS: { dailyRaces: 'nta:dailyRaces' },
    disk: {
      set: (key, value) => {
        calls.push([key, value]);
        return true;
      },
    },
    readDailyRaces: () => ({ '2026-12-13': 4 }),
    dayKey: () => '2026-12-13',
    pruneDailyRaces: (map) => map,
  };
  const { bumpDailyRaces } = vm.runInNewContext(`${bumpBlock}\n;({ bumpDailyRaces });`, sandbox, {
    filename: '32-history.js',
  });

  const kept = bumpDailyRaces(Date.now());

  assert.equal(kept['2026-12-13'], 5);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'nta:dailyRaces');
});

summary('storage write');
