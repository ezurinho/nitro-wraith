'use strict';
/* global document, window, localStorage */

// The panel must not cover the race card, the race number or the start button.
// This loads the real userscript in Chromium at the three reported widths. The
// local fixture replaces nitrotype.com because Cloudflare blocks an automated
// load. The garage panel is the one that shows before a race.

const path = require('node:path');
const { serve, launchBrowser } = require('./harness');

const ROOT = path.resolve(__dirname, '../..');
const SHOTS = path.join(ROOT, 'docs/screenshots');
const WIDTHS = [
  [1920, 1080],
  [1366, 768],
  [360, 800],
];

function overlap(a, b) {
  const w = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const h = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return Math.round(w * h);
}

(async () => {
  const server = await serve(
    path.join(ROOT, 'nitro-wraith.user.js'),
    path.join(ROOT, 'tests/live/fixtures/race/index.html'),
  );
  const url = `http://127.0.0.1:${server.address().port}/race?text=0`;
  const browser = await launchBrowser();
  let failed = 0;
  try {
    for (const [width, height] of WIDTHS) {
      const page = await browser.newPage({ viewport: { width, height } });
      await page.addInitScript(() => {
        localStorage.setItem('nta:paceTrace', '1');
        localStorage.removeItem('autoTyperGarageFolded');
        localStorage.removeItem('autoTyperPanelCollapsed');
      });
      await page.goto(url, { waitUntil: 'load' });
      await page.waitForFunction(() => {
        const host = document.getElementById('nt-queue-panel');
        return host && host.shadowRoot && host.shadowRoot.querySelector('.p');
      }, null, { timeout: 20000 });
      await page.waitForTimeout(900);
      const fit = await page.evaluate(() => {
        const host = document.getElementById('nt-queue-panel');
        const root = host.shadowRoot;
        const panel = root.querySelector('.p');
        const rect = (el) => {
          const r = el.getBoundingClientRect();
          return {
            left: Math.round(r.left), top: Math.round(r.top),
            right: Math.round(r.right), bottom: Math.round(r.bottom),
            width: Math.round(r.width), height: Math.round(r.height),
          };
        };
        return {
          folded: panel.dataset.fold,
          panel: rect(panel),
          game: rect(document.getElementById('demo-game')),
          number: rect(document.getElementById('demo-number')),
          start: rect(document.getElementById('demo-start')),
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        };
      });
      const hitGame = overlap(fit.panel, fit.game);
      const hitNumber = overlap(fit.panel, fit.number);
      const hitStart = overlap(fit.panel, fit.start);
      const ok = hitGame === 0 && hitNumber === 0 && hitStart === 0
        && fit.folded === (width < 600 ? '1' : '0')
        && fit.scrollWidth <= fit.clientWidth + 1;
      console.log(`${width}x${height} ${ok ? 'ok' : 'FAIL'} ${JSON.stringify({ ...fit, hitGame, hitNumber, hitStart })}`);
      if (!ok) failed += 1;
      await page.screenshot({ path: path.join(SHOTS, `site-${width}x${height}.png`), fullPage: true });
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  if (failed) {
    console.error(`site fit: ${failed} width(s) failed`);
    process.exit(1);
  }
  console.log('site fit: 1920, 1366 and 360 pass');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
