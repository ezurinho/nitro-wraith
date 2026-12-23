'use strict';

// Desktop alerts when the bot needs a person: a CAPTCHA, a sign-in that did
// not come back on its own, a banned account, a stopped queue or a stuck page.
// notifyUser lives in 78-panel-afk.js and the queue and typer call it with
// their own tag, so the same event seen from two windows sends one notice.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const source = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

function alertSandbox(options = {}) {
  const calls = [];
  const store = {};
  function FakeNotification(title, opts) {
    calls.push({ title, body: opts.body, tag: opts.tag });
    this.close = () => {};
  }
  FakeNotification.permission = options.permission || 'granted';
  const sandbox = {
    window: { Notification: FakeNotification, focus() {} },
    Notification: FakeNotification,
    CONFIG: { notifications: { enabled: options.enabled !== false } },
    localStorage: {
      getItem: (key) => (store[key] === undefined ? null : store[key]),
      setItem: (key, value) => { store[key] = String(value); },
    },
    noteFlight: () => {},
  };
  const { notifyUser } = loadFragment('78-panel-afk.js', ['notifyUser'], sandbox);
  return { notifyUser, calls, store, sandbox };
}

test('notifyUser sends a desktop notice only with the switch on and permission granted', () => {
  const off = alertSandbox({ enabled: false });
  assert.equal(off.notifyUser('Nitro Wraith: CAPTCHA', 'Solve it.', 'captcha'), false);
  assert.equal(off.calls.length, 0);

  const denied = alertSandbox({ permission: 'denied' });
  assert.equal(denied.notifyUser('Nitro Wraith: CAPTCHA', 'Solve it.', 'captcha'), false);
  assert.equal(denied.calls.length, 0);

  const on = alertSandbox();
  assert.equal(on.notifyUser('Nitro Wraith: CAPTCHA', 'Solve it.', 'captcha'), true);
  assert.deepEqual(on.calls, [{ title: 'Nitro Wraith: CAPTCHA', body: 'Solve it.', tag: 'captcha' }]);
});

test('notifyUser keeps one notice per tag every 20 s and lets other tags through', () => {
  const box = alertSandbox();
  assert.equal(box.notifyUser('Nitro Wraith: CAPTCHA', 'Solve it.', 'captcha'), true);
  assert.equal(box.notifyUser('Nitro Wraith: CAPTCHA', 'Solve it again.', 'captcha'), false);
  assert.equal(box.calls.length, 1);
  assert.equal(box.notifyUser('Nitro Wraith: sign in needed', 'Log in.', 'signin'), true);
  assert.equal(box.calls.length, 2);
  box.store['nta:notify:captcha'] = String(Date.now() - 21000);
  assert.equal(box.notifyUser('Nitro Wraith: CAPTCHA', 'Still there.', 'captcha'), true);
  assert.equal(box.calls.length, 3);
});

test('the queue alerts a person for a CAPTCHA, a sign-in, a ban and a stopped or stuck queue', () => {
  const queue = source('src/90-queue.js');
  assert.ok(queue.includes("notifyUser('Nitro Wraith: CAPTCHA', 'Solve the CAPTCHA on the race screen to keep racing.', 'captcha')"));
  assert.ok(queue.includes("notifyUser('Nitro Wraith: CAPTCHA', 'The CAPTCHA is still there. Solve it on the race screen to keep racing.', 'captcha')"));
  assert.ok(queue.includes("notifyUser('Nitro Wraith: sign in needed', 'The Nitro Type session ended. Log in and the bot resumes by itself.', 'signin')"));
  assert.ok(queue.includes("notifyUser('Nitro Wraith: sign in needed', 'The last sign-in used the password form, so the bot will not press an SSO by itself. Sign in and the bot resumes.', 'signin')"));
  assert.ok(queue.includes("notifyUser('Nitro Wraith: sign in needed', 'The login screen is stuck and the reloads are spent. Sign in yourself and the bot resumes.', 'signin')"));
  assert.ok(queue.includes("notifyUser('Nitro Wraith: sign in needed', `${label} did not return a session. Sign in yourself and the bot resumes on its own.`, 'signin')"));
  assert.ok(queue.includes("notifyUser('Nitro Wraith: account banned', 'Nitro Type closed the account. The queue stopped and will not retry.', 'banned')"));
  assert.ok(queue.includes("notifyUser('Nitro Wraith: queue stopped', 'Race Now came back to the garage without a race. Check the session, then press Alt+A.', 'queue-stopped')"));
  assert.ok(queue.includes("notifyUser('Nitro Wraith: queue stuck', 'The bot could not unstick the page after the reloads. Press F5.', 'stuck')"));
  const signinCalls = (queue.match(/'signin'\)/g) || []).length;
  assert.ok(signinCalls >= 4, 'every signed-out path alerts');
});

test('the typer alerts for a banned account, a DQ streak stop and a site block', () => {
  const session = source('src/70-session.js');
  assert.ok(session.includes("notifyUser('Nitro Wraith: account banned', 'Nitro Type closed the account. The bot stopped and will not retry.', 'banned')"));
  assert.ok(session.includes("notifyUser('Nitro Wraith: queue stopped', `Stopped after ${session.dqStreak} disqualifications in a row. Press Alt+A to restart.`, 'dq-stop')"));
  assert.ok(session.includes("notifyUser('Nitro Wraith: site block'"));
  const queue = source('src/90-queue.js');
  assert.ok(queue.includes("notifyUser('Nitro Wraith: site block', `Too many disqualifications; waiting ${minutes} min before racing again.`, 'site-block')"));
});

test('the shipped code wires the alerts, the Nitro Math notice and version 8.45.0', () => {
  const policy = source('src/36-queue-policy.js');
  const afk = source('src/78-panel-afk.js');
  const html = source('src/83-panel-html.js');
  const bundle = source('nitro-wraith.user.js');
  const pkg = JSON.parse(source('package.json'));
  const version = pkg.version.replace(/\./g, '\\.');
  assert.ok(policy.includes('/modal--nitro-math-announcement/.test(classes)'));
  assert.ok(afk.includes('CAPTCHAs, sign-in prompts and a stalled queue'));
  assert.ok(html.includes('a CAPTCHA, a sign-in that needs you and a stalled queue'));
  assert.ok(String(pkg.scripts.test).includes('tests/unit/human-alerts.test.js'));
  assert.ok(String(pkg.scripts['test:unit']).includes('tests/unit/human-alerts.test.js'));
  assert.ok(String(pkg.scripts.check).includes('tests/unit/human-alerts.test.js'));
  assert.ok(String(pkg.scripts.check).includes('node --check tests/unit/human-alerts.test.js'));
  assert.match(bundle, new RegExp('// @version\\s+' + version));
  assert.ok(bundle.includes("'Nitro Wraith: sign in needed'"));
  assert.ok(bundle.includes("'nitro-math'"));
});

summary('human alerts');
