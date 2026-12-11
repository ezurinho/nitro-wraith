/* global window */
'use strict';

/*
 * Headless pace-trace contract. The site fixture is the same one the published
 * asset bank uses. The flag is set before the script loads, so this exercises
 * the real `nta:paceTrace=1` path without a Nitro Type account.
 *
 * Every row must say what the clock expected: the planned interval, the wait
 * it asked for, the absolute due time and why the row was scheduled or late.
 */

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');

const ROOT = path.resolve(__dirname, '..', '..');
const ASSET = process.env.ASSET_PATH || path.join(ROOT, 'nitro-wraith.user.js');
const FIXTURE = path.join(__dirname, 'fixtures', 'asset', 'index.html');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
      const file = pathname === '/nitro-wraith.user.js' ? ASSET : FIXTURE;
      fs.readFile(file, (error, data) => {
        if (error) { res.writeHead(500).end(); return; }
        res.writeHead(200, {
          'content-type': TYPES[path.extname(file)] || 'text/plain',
          'cache-control': 'no-store',
        });
        res.end(data);
      });
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

(async () => {
  const digest = crypto.createHash('sha256').update(fs.readFileSync(ASSET)).digest('hex');
  console.log(`trace asset sha256 ${digest}`);
  const server = await serve();
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    channel: process.env.CHROME_PATH ? undefined : 'chrome',
    headless: true,
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.addInitScript(() => localStorage.setItem('nta:paceTrace', '1'));
  const rows = [];
  page.on('console', (message) => {
    const text = message.text();
    const match = /\[nitro-pacer\] target (\d+) cap (\d+) plan (\d+) ms real (\d+) ms key (\d+) err (\d+) bad ([01]) scale ([\d.]+) trim ([\d.]+) wait (\d+) late ([01]) why ([a-z]+) due (\d+)/.exec(text);
    if (match) {
      rows.push({
        target: +match[1], cap: +match[2], plan: +match[3], real: +match[4],
        key: +match[5], err: +match[6], bad: +match[7], scale: +match[8],
        trim: +match[9], wait: +match[10], late: +match[11], why: match[12], due: +match[13],
      });
    }
  });
  page.on('pageerror', (error) => console.error('pageerror', error.message));
  await page.goto(`${url}?text=0`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__ntaDebug && window.__ntaDebug.raceOnce, null, { timeout: 15000 });
  await page.evaluate(() => {
    const d = window.__ntaDebug;
    d.setAccountRead(135, 231);
    d.pinTarget(217, 98);
    d.patchSession({
      stopped: false, paused: false, typing: false, siteDelayScale: 1,
      pendingSiteDelayScale: 0, chars: 0, errors: 0, correct: 0, sentKeys: 0,
      startedAt: 0, endedAt: 0,
    });
    d.raceOnce().catch((error) => { window.__raceError = String(error && error.message || error); });
  });
  await page.waitForTimeout(Number(process.env.TRACE_MS) || 8000);
  await page.evaluate(() => window.__ntaDebug.patchSession({ stopped: true }));
  await browser.close();
  server.close();

  assert.ok(rows.length > 60, `only ${rows.length} trace rows`);
  assert.equal(rows[0].target, 217, 'trace target');
  assert.equal(rows[0].cap, 231, 'trace cap');
  const reasons = new Set(['scheduled', 'due', 'late']);
  for (const row of rows) {
    assert.ok(row.plan >= 10 && row.plan <= 72, `plan ${row.plan} ms`);
    assert.ok(row.wait >= 0 && row.wait <= row.plan, `wait ${row.wait} ms for plan ${row.plan} ms`);
    assert.ok(Number.isFinite(row.due) && row.due > 0, 'due time');
    assert.ok(reasons.has(row.why), `unknown reason ${row.why}`);
    assert.equal(row.late, row.why === 'late' ? 1 : 0, 'late flag and reason');
  }
  assert.ok(rows.some((row) => row.why === 'scheduled'), 'no scheduled row');
  const summary = {
    rows: rows.length,
    target: rows[0].target,
    cap: rows[0].cap,
    meanPlan: +(rows.reduce((sum, row) => sum + row.plan, 0) / rows.length).toFixed(2),
    meanWait: +(rows.reduce((sum, row) => sum + row.wait, 0) / rows.length).toFixed(2),
    reasons: [...new Set(rows.map((row) => row.why))].sort(),
    first: rows[0],
  };
  console.log(JSON.stringify(summary, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
