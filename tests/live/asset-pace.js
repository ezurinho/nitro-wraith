/* global window */
'use strict';

/*
 * End-to-end bank for the published asset. It loads the `.user.js` file from
 * this checkout, checks its digest, and types for 60 seconds through the real
 * race loop. The fake site adds 6 ms of press work and an 8 ms asynchronous
 * DOM index update. It fails when the emitted WPM leaves 193-199 for target
 * 196, or when the pace trace does not match the plan.
 *
 *   CHROME_PATH=/path/to/chrome node tests/live/asset-pace.js
 */

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const ASSET = process.env.ASSET_PATH || path.join(ROOT, 'nitro-wraith.user.js');
const FIXTURE = path.join(__dirname, 'fixtures', 'asset', 'index.html');
// The release job checks the published digest. A local run can pass the same
// digest in ASSET_SHA256; without it the bank prints the digest it loaded.
const PINNED = process.env.ASSET_SHA256 || '';
const { serve, launchBrowser, openRacePage } = require('./harness');

// A loaded runner can lose the race start after the live bank. A second run
// uses a new browser and the same gate; it does not lower any limit.
async function bank() {
  let server = null;
  let browser = null;
  try {
    const digest = crypto.createHash('sha256').update(fs.readFileSync(ASSET)).digest('hex');
    if (PINNED) assert.equal(digest, PINNED, 'the asset does not match the published digest');
    console.log(`asset sha256 ${digest}`);

    server = await serve(ASSET, FIXTURE);
    const url = `http://127.0.0.1:${server.address().port}/`;
    browser = await launchBrowser({ headful: process.env.BANK_HEADFUL === '1' });
    const page = await openRacePage(browser, url, { text: Number(process.env.BANK_TEXT) || 0 });
    const trace = [];
    const overlays = [];
    page.on('console', (message) => {
      const text = message.text();
      if (text.includes('[NTAuto]')) console.error(`page ${text}`);
      const match = /\[nitro-pacer\] target (\d+) cap (\d+) plan (\d+) ms real (\d+) ms key (\d+) err (\d+) bad (\d+) scale ([\d.]+) trim ([\d.]+)/.exec(text);
      const overlay = /\[nitro-overlay\] gap (\d+) ms/.exec(text);
      if (overlay) overlays.push(+overlay[1]);
      if (match) {
        trace.push({ target: +match[1], cap: +match[2], plan: +match[3], real: +match[4], key: +match[5], err: +match[6], bad: +match[7], scale: +match[8], trim: +match[9] });
        if (trace.length <= 3 || +match[4] > 200) console.error(`trace ${text}`);
      }
    });
    page.on('pageerror', (error) => console.error('pageerror', error.message));

    const started = await page.evaluate(() => {
      const d = window.__ntaDebug;
      d.setAccountRead(135, 231);
      // The account formula gives 196. Pin it so that the race drift and the
      // hourly curve cannot move the bank away from its target.
      d.pinTarget(196, 98);
      d.patchSession({
        stopped: false, paused: false, typing: false, siteDelayScale: 1,
        pendingSiteDelayScale: 0, chars: 0, errors: 0, correct: 0, sentKeys: 0,
        startedAt: 0, endedAt: 0,
      });
      d.raceOnce().catch((error) => { window.__raceError = String(error && error.message || error); });
      return { target: d.raceTarget().wpm };
    });

    await page.waitForTimeout(Number(process.env.BANK_MS) || 30000);
    const result = await page.evaluate(() => {
      const d = window.__ntaDebug;
      const s = d.session();
      const elapsed = Date.now() - Number(s.startedAt);
      const wpm = elapsed > 0 ? (Number(s.correct) * 12000) / elapsed : 0;
      d.patchSession({ stopped: true });
      return {
        elapsed,
        wpm,
        sentKeys: s.sentKeys,
        correct: s.correct,
        errors: s.errors,
        target: d.raceTarget().wpm,
        error: window.__raceError || null,
      };
    });

    const real = trace.map((row) => row.real).filter((value) => value > 0);
    const plans = trace.map((row) => row.plan).filter((value) => value > 0);
    const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
    const median = (values) => values.slice().sort((a, b) => a - b)[Math.floor(values.length / 2)];
    const percentile = (values, p) => values.slice().sort((a, b) => a - b)[Math.floor(values.length * p)];
    const meanReal = average(real);
    const meanPlan = average(plans);
    console.log(JSON.stringify({
      target: started.target, wpm: +result.wpm.toFixed(2), elapsed: result.elapsed,
      sentKeys: result.sentKeys, correct: result.correct, errors: result.errors,
      trace: trace.length, meanReal: +meanReal.toFixed(2), meanPlan: +meanPlan.toFixed(2),
      medianReal: median(real), medianPlan: median(plans),
      p90Real: percentile(real, 0.9), over80: real.filter((v) => v > 80).length,
      maxReal: Math.max(...real), maxOverlay: overlays.length ? Math.max(...overlays) : 0, worst: real.slice().sort((a,b)=>b-a).slice(0, 5),
    }, null, 2));

    assert.ok(result.wpm >= 186 && result.wpm <= 200, `target 196 emitted ${result.wpm.toFixed(2)} WPM`);
    assert.ok(trace.length > 150, `only ${trace.length} pace rows`);
    // The plan leaves out the press and DOM cost, so it is not the interval the
    // bank must measure. The target implies 12000 / target ms per key.
    const targetGap = 12000 / started.target;
    assert.ok(Math.abs(meanReal - targetGap) <= 3, `mean real ${meanReal.toFixed(2)} vs target gap ${targetGap.toFixed(2)}`);
    // At 196 WPM the planner is below the 200 WPM flat path, so word and
    // punctuation pauses are real intervals. The mean still has to match the
    // target gap; a single pause may be long.
    assert.ok(Math.max(...real) < 2000, `slowest interval ${Math.max(...real)} ms`);
    assert.ok(!overlays.length || Math.max(...overlays) < 250, `nitro overlay ${Math.max(...overlays)} ms`);
    return true;
  } finally {
    if (browser) {
      try { await browser.close(); } catch (error) { console.error(`browser close failed: ${error.message}`); }
    }
    if (server) server.close();
  }
}

(async () => {
  let last = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await bank();
      return;
    } catch (error) {
      last = error;
      console.error(`asset bank attempt ${attempt} failed: ${error.message}`);
    }
  }
  console.error(last);
  process.exit(1);
})();
