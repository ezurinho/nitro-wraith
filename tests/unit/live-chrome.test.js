'use strict';

/*
 * The live harness starts its own Chrome: a loaded runner can be slower than
 * the wait, so the launch is retried with a fresh profile. This test injects
 * the spawn and the wait, so the retry cannot regress into a flaky job.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, summary } = require('./harness');
const { launchChrome } = require('../live/chrome');

const PORT = 47123;

function tempProfile() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'nta-launch-'));
}

// A stand-in Chrome: it writes the DevTools port or not, and records what the
// profile looked like when it started.
function fakeChrome(writes) {
  const calls = [];
  const seen = [];
  const spawnImpl = (chromePath, args) => {
    const flag = args.find((arg) => arg.startsWith('--user-data-dir='));
    const profile = flag.split('=')[1];
    calls.push({ chromePath, args });
    seen.push({
      profile,
      leftovers: fs.existsSync(profile) ? fs.readdirSync(profile).length : 0,
    });
    if (writes[calls.length - 1]) {
      fs.mkdirSync(profile, { recursive: true });
      fs.writeFileSync(path.join(profile, 'DevToolsActivePort'), `${PORT}\n/devtools/browser/x\n`);
    }
    return { pid: 0, killed: false, kill() { this.killed = true; } };
  };
  return { calls, seen, spawnImpl };
}

test('the harness launch returns the port Chrome writes', async () => {
  const profile = tempProfile();
  const fake = fakeChrome([true]);
  const started = await launchChrome('/chrome', profile, { spawnImpl: fake.spawnImpl, readyMs: 300 });
  assert.equal(started.port, PORT);
  assert.equal(fake.calls.length, 1);
  assert.ok(fake.calls[0].args.includes('--headless=new'));
  assert.ok(fake.calls[0].args.includes('--remote-debugging-port=0'));
  fs.rmSync(profile, { recursive: true, force: true });
});

test('a launch without the port is retried once with a fresh profile', async () => {
  const profile = tempProfile();
  fs.writeFileSync(path.join(profile, 'stale'), 'from the first launch');
  const fake = fakeChrome([false, true]);
  const started = await launchChrome('/chrome', profile, { spawnImpl: fake.spawnImpl, readyMs: 300 });
  assert.equal(started.port, PORT);
  assert.equal(fake.calls.length, 2);
  // The retry starts with the first launch's profile already gone.
  assert.equal(fake.seen[1].leftovers, 0);
  fs.rmSync(profile, { recursive: true, force: true });
});

test('two launches without the port fail instead of hanging', async () => {
  const profile = tempProfile();
  const fake = fakeChrome([false, false]);
  await assert.rejects(
    () => launchChrome('/chrome', profile, { spawnImpl: fake.spawnImpl, readyMs: 300 }),
    /did not open DevTools/,
  );
  assert.equal(fake.calls.length, 2);
  fs.rmSync(profile, { recursive: true, force: true });
});

summary('live-chrome');
