'use strict';
/* global document, window, localStorage, location */

// Real-site captures for the panel fit. The script uses a clean Chromium
// profile, opens nitrotype.com/race as a guest and injects the built userscript
// in every frame. Cloudflare serves this profile; if it ever blocks it, the
// test fails instead of writing a fixture screenshot with a real-site name.
//
// The userscript panel lives in the race iframe on /race. The top frame only
// shows the garage panel on /garage. The script records the panel and race
// rectangles for each width, so an overlap or a horizontal scroll fails.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const SHOTS = path.join(ROOT, 'docs/screenshots');
const SCRIPT = path.join(ROOT, 'nitro-wraith.user.js');
// The large viewport is last: the first race load in a clean profile is the
// slowest, and a cold 1920 race can miss the panel. The 1366 and 360 loads warm
// the profile, then 1920 captures the open panel.
const WIDTHS = [
  [1366, 768, 'site-1366x768.png'],
  [360, 800, 'site-360x800.png'],
  [1920, 1080, 'site-1920x1080.png'],
];

function playwright() {
  return require(process.env.PLAYWRIGHT_PATH || 'playwright');
}

function overlap(a, b) {
  const w = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const h = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return Math.round(w * h);
}

function seedToday() {
  try {
    const now = Date.now();
    const date = new Date();
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    localStorage.setItem('ntQueue:today', JSON.stringify({
      date: key,
      races: 7,
      sumWpm: 1372,
      sumTarget: 1344,
      boxes: 1,
      dq: 0,
      xp: 777,
      clean: 7,
      firstAt: now - 3 * 3600000,
      lastAt: now - 60000,
      dqAt: 0,
      updatedAt: now,
    }));
    localStorage.setItem('autoTyperDailyRaces', JSON.stringify({ [key]: 7 }));
  } catch { /* about:blank and blocked storage */ }
}

function measureFrame(frame, width, height) {
  return frame.evaluate(({ w, h }) => {
    const host = document.getElementById('nt-autotyper-panel');
    const root = host && host.shadowRoot;
    const panel = root && root.querySelector('.panel');
    const badge = root && root.querySelector('.race-badge');
    const text = [...document.querySelectorAll('div, span, p')]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 120 && r.height > 12
          && el.innerText && el.innerText.includes('quick brown');
      })
      .sort((a, b) => {
        const ar = a.getBoundingClientRect();
        const br = b.getBoundingClientRect();
        return ar.width * ar.height - br.width * br.height;
      })[0] || document.querySelector('textarea, [contenteditable="true"], .raceText, .race-text')
      || document.querySelector('canvas');
    const toRect = (r) => r && ({
      left: Math.round(r.left), top: Math.round(r.top),
      right: Math.round(r.right), bottom: Math.round(r.bottom),
      width: Math.round(r.width), height: Math.round(r.height),
    });
    return {
      url: location.href,
      width: w,
      height: h,
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      innerHeight: window.innerHeight,
      panel: panel ? { ...toRect(panel.getBoundingClientRect()), fold: panel.dataset.collapsed || '0' } : null,
      badge: badge ? {
        text: badge.textContent,
        visible: Boolean(badge.getBoundingClientRect().width),
        width: Math.round(badge.getBoundingClientRect().width),
      } : null,
      raceText: text ? toRect(text.getBoundingClientRect()) : null,
      wpm: root && root.querySelector('.hg-live b') ? root.querySelector('.hg-live b').textContent : null,
      today: root && root.querySelector('[data-field="racesToday"]') ? root.querySelector('[data-field="racesToday"]').textContent : null,
    };
  }, { w: width, h: height });
}

async function main() {
  fs.mkdirSync(SHOTS, { recursive: true });
  const source = fs.readFileSync(SCRIPT, 'utf8');
  const { chromium } = playwright();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'nt-real-profile-'));
  const context = await chromium.launchPersistentContext(profile, {
    headless: true,
    executablePath: process.env.CHROME_PATH || undefined,
    channel: process.env.CHROME_PATH ? undefined : 'chrome',
    args: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
    viewport: { width: 1920, height: 1080 },
    locale: 'en-US',
    bypassCSP: true,
  });
  // The seed must exist before the userscript boots: todayRead caches the
  // amount at startup, and a same-tab write does not fire a storage event.
  await context.addInitScript({ content: `(${seedToday.toString()})();` });
  await context.addInitScript({ content: source });
  let failed = 0;
  try {
    for (const [width, height, shot] of WIDTHS) {
      const page = await context.newPage();
      await page.setViewportSize({ width, height });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto('https://www.nitrotype.com/garage', {
        waitUntil: 'domcontentloaded', timeout: 60000,
      });
      await page.waitForFunction(() => {
        const host = document.getElementById('nt-queue-panel');
        return Boolean(host && host.shadowRoot && host.shadowRoot.querySelector('.p'));
      }, null, { timeout: 30000 });
      await page.evaluate(seedToday);
      // The day cache lives 1.5 s; wait so the garage paint reads the seed.
      await page.waitForTimeout(1700);
      await page.evaluate(() => window.__ntaDebug && window.__ntaDebug.garagePaint());
      await page.waitForTimeout(150);

      // The room can still show the site's loading screen after the panel
      // mounts. Wait for the guest card's Race Now button before the photo so
      // the open garage is visible and not a loader over the panel.
      await page.waitForFunction(() => [...document.querySelectorAll('a, button')]
        .some((el) => /^\s*Race Now\s*$/i.test((el.textContent || '').trim())
          && el.getBoundingClientRect().width > 0
          && el.getBoundingClientRect().height > 0), null, { timeout: 30000 }).catch(() => {});

      // The open garage at 1920 is the panel the user measured. Keep one extra
      // capture of it: the three site shots are the race view.
      if (width === 1920) {
        await page.screenshot({
          path: path.join(SHOTS, 'garage-real-1920x1080.png'),
          timeout: 60000,
        });
      }

      if (!page.url().endsWith('/race')) {
        // The first matching link is sometimes an off-screen menu copy. Use the
        // visible Race Now button; direct click also works at 360, where the
        // site's button sits below the fold.
        const clicked = await page.evaluate(() => {
          const links = [...document.querySelectorAll('a, button')]
            .filter((el) => /^\s*Race Now\s*$/i.test((el.textContent || '').trim()));
          const visible = links.find((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0
              && r.left >= 0 && r.top >= 0
              && r.right <= window.innerWidth && r.bottom <= window.innerHeight;
          });
          const target = visible || links[0];
          if (!target) return false;
          target.click();
          return true;
        });
        if (!clicked) {
          await page.goto('https://www.nitrotype.com/race', {
            waitUntil: 'domcontentloaded', timeout: 60000,
          });
        }
      }
      await page.waitForURL(/\/race$/, { timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(5000);

      // The race app is an iframe with the same /race URL. The panel is created
      // there; the top frame only relays the site fit measurements.
      const findPanel = async (tries = 40) => {
        let found = null;
        for (let i = 0; i < tries && !found; i += 1) {
          for (const candidate of page.frames()) {
            if (candidate === page.mainFrame()) continue;
            if (await candidate.locator('#nt-autotyper-panel').count().catch(() => 0)) {
              found = candidate;
              break;
            }
          }
          if (!found) await page.waitForTimeout(1000);
        }
        return found;
      };
      let frame = await findPanel();
      if (!frame) {
        console.error(`${width}: the race panel did not appear`);
        failed += 1;
        await page.close();
        continue;
      }
      // The race iframe can have its own view of the day cache. Write the seed
      // in this frame too and give the 1.5 s cache time to expire.
      await frame.evaluate(seedToday).catch(() => {});
      await page.waitForTimeout(1700);

      // Read the geometry with the guest race on screen. The panel shows the
      // live HUD when the site prints one; in a guest practice it shows today's
      // average and labels the cell `today avg`. No key is sent here: starting
      // the practice rebuilds the iframe and would remove the panel mid-capture.
      let liveWpm = null;
      const race = await measureFrame(frame, width, height).catch((error) => ({
        error: String(error && error.message || error),
      }));
      if (race.error) {
        console.error(`${width}: measure failed: ${race.error}`);
        failed += 1;
        await page.close();
        continue;
      }
      liveWpm = race.wpm;
      const top = await page.evaluate(() => ({
        url: location.href,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));

      const overlapText = race.panel && race.raceText ? overlap(race.panel, race.raceText) : -1;
      const horizontal = top.scrollWidth > top.clientWidth + 1
        || race.scrollWidth > race.clientWidth + 1;
      const badgeVisible = Boolean(race.badge && race.badge.visible && /^#\d+$/.test(race.badge.text));
      const panelInside = Boolean(race.panel
        && race.panel.left >= 0 && race.panel.right <= race.clientWidth + 1
        && race.panel.top >= 0 && race.panel.bottom <= race.innerHeight + 1);
      const ok = top.url.endsWith('/race') && race.url.endsWith('/race')
        && race.panel && badgeVisible && !horizontal && overlapText === 0;
      if (!ok) failed += 1;
      console.log(`${width}x${height} ${ok ? 'ok' : 'FAIL'} ${JSON.stringify({
        top, race: { ...race, liveWpm, overlapText, horizontal, badgeVisible, panelInside },
        errors: errors.slice(0, 3),
      })}`);
      await page.screenshot({ path: path.join(SHOTS, shot), timeout: 60000 });
      await page.close();
    }
  } finally {
    await context.close();
    fs.rmSync(profile, { recursive: true, force: true });
  }
  if (failed) {
    console.error(`real site capture: ${failed} width(s) failed`);
    process.exit(1);
  }
  console.log('real site capture: 1920, 1366 and 360 pass');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
