/* global window */
'use strict';

/*
 * Shared setup for the two browser banks. Both load the published asset from
 * the same fixture, so the server and trace flag live here once.
 */

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
};

function serve(asset, fixture) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
      const file = pathname === '/nitro-wraith.user.js' ? asset : fixture;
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

function launchBrowser({ headful = false } = {}) {
  return chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    channel: process.env.CHROME_PATH ? undefined : 'chrome',
    headless: !headful,
  });
}

async function openRacePage(browser, url, { text = 0 } = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.addInitScript(() => {
    localStorage.setItem('nta:paceTrace', '1');
    // The bank proves the full panel. The real site folds itself under 1500 px.
    localStorage.setItem('autoTyperPanelCollapsed', '0');
  });
  await page.goto(`${url}?text=${text}`, { waitUntil: 'load' });
  await page.waitForFunction(
    () => window.__ntaDebug && window.__ntaDebug.raceOnce,
    null,
    { timeout: 15000 },
  );
  return page;
}

module.exports = { serve, launchBrowser, openRacePage };
