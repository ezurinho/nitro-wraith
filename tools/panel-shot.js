/* global document */

'use strict';

/*
 * Capture the race panel at a real window size for docs/VERIFY.md.
 *
 * The photo is the whole window at the given viewport, not a crop of a wider
 * shot, so the file shows what the user sees at 360 px.
 *
 *   CHROME_PATH=/path/to/chrome node tools/panel-shot.js 1440 900
 *   CHROME_PATH=/path/to/chrome node tools/panel-shot.js 360 720
 *
 * The userscript mounts the race panel only inside the race frame, so the page
 * is the local fixture with a full-window frame that loads it. The fixture's
 * garage panel is hidden in the photo; it is not the subject and it would sit
 * over the frame. The saved race rows are seeded before load: three on-target
 * races across the week and two today, so the run reads 2 and its best 3.
 * The panel starts folded at narrow widths; --expanded presses its own header
 * button, because the body is hidden while folded.
 */

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { launchBrowser } = require('../tests/live/harness');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'docs', 'screenshots');

// The race panel mounts only inside the race frame. This server answers `/`
// with a frame holder that has no script of its own, so the queue never runs on
// the top page and cannot reload it.
function serveFramed(asset, fixture) {
  const harness = '<!doctype html><html><head><meta charset="utf-8"><title>panel shot</title>'
    + '<style>html,body{margin:0;height:100%;background:#f4f1e8}'
    + 'iframe{position:fixed;inset:0;width:100%;height:100%;border:0}</style></head>'
    + '<body><iframe src="/race?text=0" title="race"></iframe></body></html>';
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
      if (pathname === '/') {
        res.writeHead(200, { 'content-type': types['.html'], 'cache-control': 'no-store' });
        res.end(harness);
        return;
      }
      const file = pathname === '/nitro-wraith.user.js' ? asset : fixture;
      fs.readFile(file, (error, data) => {
        if (error) { res.writeHead(500).end(); return; }
        res.writeHead(200, {
          'content-type': types[path.extname(file)] || 'text/plain',
          'cache-control': 'no-store',
        });
        res.end(data);
      });
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function rows(now) {
  const day = 86400e3;
  return [
    { wpm: 190, acc: 96, target: 196, at: now - 6 * day },
    { wpm: 200, acc: 97, target: 196, at: now - 5 * day },
    { wpm: 197, acc: 97, target: 196, at: now - 4 * day },
    { wpm: 201, acc: 98, target: 196, at: now - 3 * day },
    { wpm: 199, acc: 97, target: 196, at: now - day },
    { wpm: 198, acc: 98, target: 196, at: now - 7200e3 },
    { wpm: 196, acc: 98, target: 196, at: now - 3600e3 },
  ];
}

(async () => {
  const width = Number(process.argv[2]) || 1440;
  const height = Number(process.argv[3]) || 900;
  const expanded = process.argv.includes('--expanded');
  const name = `panel-target-run-${width}x${height}${expanded ? '-expanded' : ''}.png`;

  const server = await serveFramed(
    path.join(ROOT, 'nitro-wraith.user.js'),
    path.join(ROOT, 'tests/live/fixtures/race/index.html'),
  );
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.addInitScript((list) => {
      localStorage.setItem('autoTyperRaceHistory', JSON.stringify(list));
      localStorage.setItem('autoTyperPanelCollapsed', '0');
      localStorage.removeItem('autoTyperGarageFolded');
    }, rows(Date.now()));
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => {
      const frame = document.querySelector('iframe');
      const doc = frame && frame.contentDocument;
      const host = doc && doc.getElementById('nt-autotyper-panel');
      return host && host.shadowRoot && host.shadowRoot.querySelector('.panel');
    }, null, { timeout: 20000 });
    await page.waitForTimeout(1400);

    if (expanded) {
      await page.evaluate(() => {
        const doc = document.querySelector('iframe').contentDocument;
        const root = doc.getElementById('nt-autotyper-panel').shadowRoot;
        const panel = root.querySelector('.panel');
        if (panel.dataset.fold === '1') root.querySelector('[data-act="expand"]').click();
      });
      await page.waitForTimeout(400);
    }

    const state = await page.evaluate(() => {
      const frame = document.querySelector('iframe');
      const doc = frame.contentDocument;
      const root = doc.getElementById('nt-autotyper-panel').shadowRoot;
      const panel = root.querySelector('.panel');
      const text = (field) => {
        const node = root.querySelector(`[data-field="${field}"]`);
        return node ? node.textContent.trim() : null;
      };
      const rect = panel.getBoundingClientRect();
      return {
        fold: panel.dataset.fold,
        panel: { width: Math.round(rect.width), height: Math.round(rect.height) },
        scrollWidth: doc.documentElement.scrollWidth,
        clientWidth: doc.documentElement.clientWidth,
        runLine: text('targetRunLine') && !root.querySelector('[data-field="targetRunLine"]').hidden
          ? `${text('targetRun')} ${text('targetRunNote')}` : null,
        bestLine: text('bestWpm') && text('bestNote') ? `${text('bestWpm')} ${text('bestNote')}` : null,
        targetLine: text('targetPct') && text('targetNote') ? `${text('targetPct')} ${text('targetNote')}` : null,
        overflow: Math.round(rect.bottom) > doc.defaultView.innerHeight
          || Math.round(rect.right) > doc.defaultView.innerWidth,
      };
    });

    await page.screenshot({ path: path.join(OUT, name) });
    console.log(`${name} ${JSON.stringify(state)}`);
    if (!state.runLine && state.fold !== '1') throw new Error('the target run line is not visible in this shot');
    if (state.scrollWidth > state.clientWidth + 1) throw new Error('the page scrolls sideways');
    if (state.overflow) throw new Error('the panel leaves the window');
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => {
  console.error(error && error.message ? error.message : error);
  process.exitCode = 1;
});
