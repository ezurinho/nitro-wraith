'use strict';

/*
 * Offline checks for the verified auto-update path.
 *
 * The script reads the latest GitHub release, downloads the tag-pinned
 * userscript, checks its SHA-256 and its version, and only then hands the
 * release asset URL to the installer. Every bad case must fail closed.
 *
 *   npm test
 */

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment } = require('./harness');

const ROOT = path.join(__dirname, '..', '..');
const SRC = path.join(ROOT, 'src');
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const NEWER = '9.0.0';

const store = new Map();
const storage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => { store.set(key, String(value)); },
  removeItem: (key) => { store.delete(key); },
};

const calls = { fetch: [], log: [], flight: [], notify: [], opened: [], assigned: [] };
let fetchHandler = async () => response(404, '');

function response(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  };
}

const sandbox = {
  window: {
    open: (url) => { calls.opened.push(url); },
  },
  document: {},
  panel: { refs: {} },
  localStorage: storage,
  fetch: (...args) => {
    calls.fetch.push(args);
    return fetchHandler(...args);
  },
  crypto: crypto.webcrypto,
  TextEncoder,
  AbortController,
  setTimeout,
  clearTimeout,
  Date,
  location: { assign: (url) => { calls.assigned.push(url); } },
  refusedTopNavigation: () => false,
  log: (line) => { calls.log.push(String(line)); },
  noteFlight: (kind, detail) => { calls.flight.push(`${kind}:${detail}`); },
  notifyUser: (title, body) => { calls.notify.push({ title, body }); },
};

const api = loadFragment('10-config.js', [
  'parseAssetDigest',
  'parseShaSums',
  'userscriptVersion',
  'releaseAssetMeta',
  'updateVerifyPlan',
  'updateVerifyErrorText',
  'sha256Hex',
  'verifyUpdateText',
  'verifyUpdateDownload',
  'updateBootNote',
  'updateState',
  'updateInfo',
  'checkForUpdate',
  'verifyUpdateForInstall',
  'installUpdate',
  'openUpdateDownload',
  'autoUpdateState',
  'noteUpdateBoot',
  'setAutoUpdate',
], sandbox);

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

function scriptFor(version) {
  return [
    '// ==UserScript==',
    `// @version      ${version}`,
    '// ==/UserScript==',
    `const VERSION = '${version}';`,
    '',
  ].join('\n');
}

function sha(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function reset() {
  store.clear();
  calls.fetch.length = 0;
  calls.log.length = 0;
  calls.flight.length = 0;
  calls.notify.length = 0;
  calls.opened.length = 0;
  calls.assigned.length = 0;
  sandbox.window.__ntaAutoUpdateDryRun = false;
  sandbox.window.__ntaAutoUpdateLast = null;
  fetchHandler = async () => response(404, '');
}

function releaseJson(version, digest, extra = {}) {
  return {
    tag_name: `v${version}`,
    body: '## Changes\n\n- A new thing.',
    assets: [
      {
        name: 'nitro-wraith.user.js',
        size: 1234,
        digest: digest ? `sha256:${digest}` : '',
        browser_download_url: `https://github.com/ezurinho/nitro-wraith/releases/download/v${version}/nitro-wraith.user.js`,
      },
      {
        name: 'SHA256SUMS.txt',
        digest: `sha256:${sha('sums')}`,
        browser_download_url: `https://github.com/ezurinho/nitro-wraith/releases/download/v${version}/SHA256SUMS.txt`,
      },
    ],
    ...extra,
  };
}

test('parseAssetDigest accepts sha256 and plain hex and rejects junk', () => {
  const hex = 'a'.repeat(64);
  assert.equal(api.parseAssetDigest(`sha256:${hex}`), hex);
  assert.equal(api.parseAssetDigest(hex.toUpperCase()), hex);
  assert.equal(api.parseAssetDigest(`sha512:${hex}`), '');
  assert.equal(api.parseAssetDigest('a'.repeat(63)), '');
  assert.equal(api.parseAssetDigest(''), '');
  assert.equal(api.parseAssetDigest(null), '');
});

test('parseShaSums reads the line for one file and ignores the rest', () => {
  const one = '1'.repeat(64);
  const two = '2'.repeat(64);
  const text = `${one} *nitro-wraith.user.js\n${two}  nitro-wraith.meta.js\nnot a line\n`;
  assert.equal(api.parseShaSums(text, 'nitro-wraith.user.js'), one);
  assert.equal(api.parseShaSums(text, 'nitro-wraith.meta.js'), two);
  assert.equal(api.parseShaSums(text, 'other.js'), '');
  assert.equal(api.parseShaSums('bad line', 'nitro-wraith.user.js'), '');
  assert.equal(api.parseShaSums(text, ''), '');
});

test('userscriptVersion needs the header and the constant to agree', () => {
  assert.equal(api.userscriptVersion(scriptFor('9.0.0')), '9.0.0');
  assert.equal(api.userscriptVersion('// ==UserScript==\n// @version 9.0.0\n// ==/UserScript==\n'), '9.0.0');
  assert.equal(api.userscriptVersion('// ==UserScript==\n// @version 9.0.0\n// ==/UserScript==\nconst VERSION = \'9.0.1\';'), '');
  assert.equal(api.userscriptVersion('const VERSION = \'9.0.0\';'), '');
  assert.equal(api.userscriptVersion(''), '');
});

test('sha256Hex matches Node crypto', async () => {
  const text = scriptFor('9.0.0');
  assert.equal(await api.sha256Hex(text), sha(text));
  assert.equal(await api.sha256Hex(''), sha(''));
});

test('releaseAssetMeta reads the tag, body, digest, size and asset URLs', () => {
  const digest = 'b'.repeat(64);
  const meta = api.releaseAssetMeta(releaseJson('9.0.0', digest));
  assert.equal(meta.version, '9.0.0');
  assert.equal(meta.body, '## Changes\n\n- A new thing.');
  assert.equal(meta.digest, digest);
  assert.equal(meta.size, 1234);
  assert.match(meta.assetUrl, /releases\/download\/v9\.0\.0\/nitro-wraith\.user\.js$/);
  assert.equal(meta.sumsDigest, sha('sums'));
  assert.match(meta.sumsUrl, /releases\/download\/v9\.0\.0\/SHA256SUMS\.txt$/);
  assert.equal(api.releaseAssetMeta({ tag_name: 'canary' }), null);
  assert.equal(api.releaseAssetMeta(null), null);
  const bare = api.releaseAssetMeta({ tag_name: 'v9.0.0' });
  assert.equal(bare.digest, '');
  assert.equal(bare.size, 0);
});

test('updateVerifyPlan pins the raw files and the install URL to the tag', () => {
  const plan = api.updateVerifyPlan({ latest: NEWER, digest: `sha256:${'c'.repeat(64)}` });
  assert.equal(plan.target, NEWER);
  assert.equal(plan.rawUrl, `https://raw.githubusercontent.com/ezurinho/nitro-wraith/v${NEWER}/nitro-wraith.user.js`);
  assert.equal(plan.sumsUrl, `https://raw.githubusercontent.com/ezurinho/nitro-wraith/v${NEWER}/SHA256SUMS.txt`);
  assert.equal(plan.installUrl, `https://github.com/ezurinho/nitro-wraith/releases/download/v${NEWER}/nitro-wraith.user.js`);
  assert.equal(plan.digest, 'c'.repeat(64));
  assert.equal(api.updateVerifyPlan({ latest: VERSION }), null);
  assert.equal(api.updateVerifyPlan({ latest: '8.0.0' }), null);
  assert.equal(api.updateVerifyPlan({ latest: '9.0.0.1' }), null);
  assert.equal(api.updateVerifyPlan(null), null);
});

test('verifyUpdateText fails closed on every bad file', () => {
  const text = scriptFor(NEWER);
  const digest = sha(text);
  const good = api.verifyUpdateText({ target: NEWER, current: VERSION, expectedDigest: digest, actualDigest: digest, userText: text });
  assert.equal(good.ok, true);
  assert.equal(good.sha256, digest);
  assert.equal(api.verifyUpdateText({ target: VERSION, current: VERSION, expectedDigest: digest, actualDigest: digest, userText: text }).reason, 'downgrade');
  assert.equal(api.verifyUpdateText({ target: NEWER, current: VERSION, expectedDigest: digest, actualDigest: digest, userText: 'hello' }).reason, 'not-userscript');
  assert.equal(api.verifyUpdateText({ target: NEWER, current: VERSION, expectedDigest: digest, actualDigest: digest, userText: scriptFor('9.0.1') }).reason, 'version-mismatch');
  assert.equal(api.verifyUpdateText({ target: NEWER, current: VERSION, expectedDigest: '', actualDigest: digest, userText: text }).reason, 'checksum-missing');
  assert.equal(api.verifyUpdateText({ target: NEWER, current: VERSION, expectedDigest: digest, actualDigest: '', userText: text }).reason, 'hash-failed');
  assert.equal(api.verifyUpdateText({ target: NEWER, current: VERSION, expectedDigest: 'd'.repeat(64), actualDigest: digest, userText: text }).reason, 'checksum-mismatch');
});

test('verifyUpdateDownload accepts a file that matches the release digest', async () => {
  reset();
  const text = scriptFor(NEWER);
  const digest = sha(text);
  fetchHandler = async (url) => {
    if (url.endsWith(`/v${NEWER}/nitro-wraith.user.js`)) return response(200, text);
    return response(404, '');
  };
  const result = await api.verifyUpdateDownload({ latest: NEWER, digest: `sha256:${digest}` });
  assert.equal(result.ok, true);
  assert.equal(result.sha256, digest);
  assert.equal(result.url, `https://github.com/ezurinho/nitro-wraith/releases/download/v${NEWER}/nitro-wraith.user.js`);
  assert.equal(calls.fetch.length, 1);
});

test('verifyUpdateDownload falls back to the tag SHA256SUMS.txt when the API has no digest', async () => {
  reset();
  const text = scriptFor(NEWER);
  const digest = sha(text);
  fetchHandler = async (url) => {
    if (url.endsWith(`/v${NEWER}/nitro-wraith.user.js`)) return response(200, text);
    if (url.endsWith(`/v${NEWER}/SHA256SUMS.txt`)) return response(200, `${digest} *nitro-wraith.user.js\n`);
    return response(404, '');
  };
  const result = await api.verifyUpdateDownload({ latest: NEWER });
  assert.equal(result.ok, true);
  assert.equal(result.sha256, digest);
  assert.equal(calls.fetch.length, 2);
});

test('verifyUpdateDownload stops on a checksum mismatch, missing sums, wrong version or bad download', async () => {
  reset();
  const text = scriptFor(NEWER);
  const digest = sha(text);
  fetchHandler = async (url) => (url.endsWith('.user.js') ? response(200, text) : response(404, ''));
  assert.equal((await api.verifyUpdateDownload({ latest: NEWER, digest: 'e'.repeat(64) })).reason, 'checksum-mismatch');
  assert.equal((await api.verifyUpdateDownload({ latest: NEWER })).reason, 'checksum-missing');

  reset();
  fetchHandler = async (url) => (url.endsWith('.user.js') ? response(200, scriptFor('9.0.1')) : response(404, ''));
  assert.equal((await api.verifyUpdateDownload({ latest: NEWER, digest })).reason, 'version-mismatch');

  reset();
  fetchHandler = async () => response(404, '');
  const missing = await api.verifyUpdateDownload({ latest: NEWER, digest });
  assert.equal(missing.ok, false);
  assert.equal(missing.reason, 'download-failed');
  assert.equal(missing.detail, 'HTTP 404');
});

test('verifyUpdateDownload refuses old versions, unsupported versions and huge files', async () => {
  reset();
  assert.equal((await api.verifyUpdateDownload({ latest: VERSION })).reason, 'downgrade');
  assert.equal((await api.verifyUpdateDownload({ latest: '8.0.0' })).reason, 'downgrade');
  assert.equal((await api.verifyUpdateDownload({ latest: '9.0.0.1' })).reason, 'unsupported');
  assert.equal((await api.verifyUpdateDownload(null)).reason, 'no-update');

  const text = scriptFor(NEWER);
  fetchHandler = async () => response(200, text);
  const huge = await api.verifyUpdateDownload({ latest: NEWER, digest: sha(text) }, { maxBytes: 10 });
  assert.equal(huge.ok, false);
  assert.equal(huge.reason, 'download-failed');
  assert.equal(huge.detail, 'too large');
});

test('verifyUpdateDownload stops on a hung network', async () => {
  reset();
  fetchHandler = (url, options) => new Promise((resolve, reject) => {
    const signal = options && options.signal;
    if (!signal) return;
    signal.addEventListener('abort', () => {
      const error = new Error('aborted');
      error.name = 'AbortError';
      reject(error);
    });
  });
  const result = await api.verifyUpdateDownload({ latest: NEWER, digest: 'f'.repeat(64) }, { timeoutMs: 10 });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'download-failed');
  assert.equal(result.detail, 'timeout');
});

test('checkForUpdate stores the release digest and keeps it when a later check fails', async () => {
  reset();
  const digest = '1'.repeat(64);
  fetchHandler = async (url) => {
    if (url.includes('/releases/latest')) return response(200, releaseJson(NEWER, digest));
    return response(404, '');
  };
  const ok = await api.checkForUpdate(true);
  assert.equal(ok, true);
  const state = api.updateState();
  assert.equal(state.latest, NEWER);
  assert.equal(state.digest, digest);
  assert.equal(state.size, 1234);
  assert.equal(state.error, null);
  assert.equal(state.via, 'github');
  assert.equal(api.updateInfo().notes, 'Changes');
  assert.equal(api.updateInfo().digest, digest);
  assert.equal(calls.notify.length, 1);

  fetchHandler = async () => response(404, '');
  const failed = await api.checkForUpdate(true);
  assert.equal(failed, false);
  const kept = api.updateState();
  assert.equal(kept.error, 'HTTP 404');
  assert.equal(kept.latest, NEWER);
  assert.equal(kept.digest, digest);
  assert.equal(api.updateInfo().notes, 'Changes');
});

test('checkForUpdate falls back to the raw meta and clears the notice on the current version', async () => {
  reset();
  fetchHandler = async (url) => {
    if (url.includes('/releases/latest')) return response(404, '');
    if (url.includes('raw.githubusercontent.com')) return response(200, `// @version ${NEWER}`);
    return response(404, '');
  };
  const ok = await api.checkForUpdate(true);
  assert.equal(ok, true);
  const state = api.updateState();
  assert.equal(state.latest, NEWER);
  assert.equal(state.via, 'raw');
  assert.equal(state.digest, '');

  reset();
  fetchHandler = async (url) => {
    if (url.includes('/releases/latest')) return response(200, releaseJson(VERSION, '2'.repeat(64)));
    return response(404, '');
  };
  await api.checkForUpdate(true);
  assert.equal(api.updateState().latest, VERSION);
  assert.equal(api.updateInfo(), null);
});

test('verifyUpdateForInstall records the error and installUpdate stays on the current copy', async () => {
  reset();
  const text = scriptFor(NEWER);
  const goodDigest = sha(text);
  store.set('nta:update', JSON.stringify({
    at: Date.now(), latest: NEWER, status: 200, error: null, via: 'github', digest: '0'.repeat(64),
  }));
  fetchHandler = async (url) => (url.endsWith('.user.js') ? response(200, text) : response(404, ''));
  sandbox.window.__ntaAutoUpdateDryRun = true;
  const bad = await api.installUpdate();
  assert.equal(bad, null);
  assert.equal(api.updateState().verifyError, 'checksum mismatch');
  assert.equal(api.autoUpdateState().verifyError, 'checksum mismatch');
  assert.equal(sandbox.window.__ntaAutoUpdateLast, null);
  assert.equal(calls.assigned.length, 0);

  reset();
  api.setAutoUpdate(true);
  store.set('nta:update', JSON.stringify({
    at: Date.now(), latest: NEWER, status: 200, error: null, via: 'github', digest: goodDigest,
  }));
  fetchHandler = async (url) => (url.endsWith('.user.js') ? response(200, text) : response(404, ''));
  sandbox.window.__ntaAutoUpdateDryRun = true;
  const url = await api.installUpdate();
  assert.equal(url, `https://github.com/ezurinho/nitro-wraith/releases/download/v${NEWER}/nitro-wraith.user.js`);
  assert.equal(api.updateState().verifyError, null);
  assert.equal(sandbox.window.__ntaAutoUpdateLast.url, url);
  assert.equal(sandbox.window.__ntaAutoUpdateLast.sha256, goodDigest);
  assert.equal(JSON.parse(store.get('nta:update')).install.version, NEWER);
});

test('openUpdateDownload verifies first and opens the release page on a bad file', async () => {
  reset();
  const text = scriptFor(NEWER);
  const digest = sha(text);
  store.set('nta:update', JSON.stringify({
    at: Date.now(), latest: NEWER, status: 200, error: null, via: 'github', digest,
  }));
  fetchHandler = async (url) => (url.endsWith('.user.js') ? response(200, text) : response(404, ''));
  const url = await api.openUpdateDownload();
  assert.equal(url, `https://github.com/ezurinho/nitro-wraith/releases/download/v${NEWER}/nitro-wraith.user.js`);
  assert.deepEqual(calls.opened, [url]);

  reset();
  store.set('nta:update', JSON.stringify({
    at: Date.now(), latest: NEWER, status: 200, error: null, via: 'github', digest: '0'.repeat(64),
  }));
  fetchHandler = async (url) => (url.endsWith('.user.js') ? response(200, text) : response(404, ''));
  const bad = await api.openUpdateDownload();
  assert.equal(bad, null);
  assert.deepEqual(calls.opened, ['https://github.com/ezurinho/nitro-wraith/releases/latest']);
});

test('updateBootNote reports installed, pending and stale installs', () => {
  const now = 1000000;
  const note = (saved) => JSON.parse(JSON.stringify(api.updateBootNote(saved, VERSION, now)));
  assert.deepEqual(note({}), { state: 'none' });
  assert.deepEqual(note({ install: { version: VERSION, at: now } }), { state: 'installed', version: VERSION });
  assert.deepEqual(note({ install: { version: NEWER, at: now - 1000 } }), { state: 'pending', version: NEWER });
  assert.deepEqual(note({ install: { version: NEWER, at: now - 25 * 3600000 } }), { state: 'stale', version: NEWER });
  assert.deepEqual(note({ install: { version: '8.0.0', at: now } }), { state: 'stale', version: '8.0.0' });
});

test('noteUpdateBoot clears a finished install and blocks a pending one', () => {
  reset();
  store.set('nta:update', JSON.stringify({
    at: Date.now(), latest: NEWER, status: 200, error: null, via: 'github',
    install: { version: NEWER, at: Date.now() },
  }));
  const pending = api.noteUpdateBoot();
  assert.equal(pending.state, 'pending');
  assert.equal(api.autoUpdateState().phase, 'waiting');

  reset();
  store.set('nta:update', JSON.stringify({
    at: Date.now(), latest: VERSION, status: 200, error: null, via: 'github',
    install: { version: VERSION, at: Date.now() },
  }));
  const installed = api.noteUpdateBoot();
  assert.equal(installed.state, 'installed');
  assert.equal(JSON.parse(store.get('nta:update')).install, null);
  assert.ok(calls.log.some((line) => line.includes(`Update installed: v${VERSION}`)));
});

test('updateVerifyErrorText names every failure in short words', () => {
  assert.equal(api.updateVerifyErrorText('checksum-mismatch'), 'checksum mismatch');
  assert.equal(api.updateVerifyErrorText('checksum-missing'), 'checksum missing');
  assert.equal(api.updateVerifyErrorText('download-failed'), 'download failed');
  assert.equal(api.updateVerifyErrorText('version-mismatch'), 'version mismatch');
  assert.equal(api.updateVerifyErrorText('hash-failed'), 'sha256 unavailable');
  assert.equal(api.updateVerifyErrorText('downgrade'), 'not newer');
  assert.equal(api.updateVerifyErrorText('unknown'), 'check failed');
});

test('the shipped source wires the verified update path', () => {
  const config = fs.readFileSync(path.join(SRC, '10-config.js'), 'utf8');
  const boot = fs.readFileSync(path.join(SRC, '97-boot.js'), 'utf8');
  const build = fs.readFileSync(path.join(ROOT, 'tools', 'build.js'), 'utf8');
  const workflow = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8');
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.match(config, /function verifyUpdateDownload\(/);
  assert.match(config, /function verifyUpdateText\(/);
  assert.match(config, /SHA256SUMS\.txt/);
  assert.match(config, /UPDATE_RAW_TAG_BASE/);
  assert.match(config, /const result = await verifyUpdateForInstall\(info\);/);
  assert.ok(config.indexOf('verifyUpdateForInstall(info)') < config.indexOf('location.assign(url)'));
  assert.match(boot, /noteUpdateBoot\(\);/);
  assert.match(build, /SHA256SUMS\.txt/);
  assert.match(workflow, /git add [^\n]*SHA256SUMS\.txt/);
  assert.match(workflow, /steps\.publish\.outputs\.published == '1'/);
  assert.match(pkg.scripts.test, /tests\/unit\/update-verify\.test\.js/);
  assert.match(pkg.scripts['test:unit'], /tests\/unit\/update-verify\.test\.js/);
  assert.match(pkg.scripts.check, /node --check tests\/unit\/update-verify\.test\.js/);
});

(async () => {
  let passed = 0;
  for (const item of tests) {
    try {
      await item.fn();
      passed += 1;
    } catch (error) {
      console.error(`FAIL ${item.name}`);
      console.error(`     ${String(error && error.message || error).split('\n').slice(0, 8).join('\n     ')}`);
      process.exitCode = 1;
    }
  }
  if (passed === tests.length) {
    console.log(`update verify: ${passed}/${tests.length} checks passed`);
  } else {
    console.error(`update verify: ${passed}/${tests.length} checks passed`);
  }
})();
