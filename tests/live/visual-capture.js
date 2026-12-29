'use strict';

/*
 * Screenshot of the panel for visual regression.
 *
 * It lived inside tests/live/run.js until the bench went past 7k lines. It
 * shares no state with the checks: it only needs the CDP, the frozen clock,
 * the photos directory and three helpers (sleep, waitFor, captureShot). That
 * is why it enters as a factory with explicit dependencies and the function
 * bodies moved as they were, without rewriting a line.
 *
 * const capture = createCapture({ fs, os, path, sleep, waitFor, captureShot,
 * SCRIPT, SCRIPT_VERSION, SHOT_DIR, VISUAL_CAPTURE, VISUAL_FROZEN_AT,
 * VISUAL_NARROW });
 * await capture.capturePanelThemes(cdp, appUrl);
 */

function chooseVisualTarget(read, targetFor) {
  const average = Number(read && read.average);
  const top = Number(read && read.top);
  if (!(average > 0) || !(top > average)) return null;
  const target = Math.round(Number(targetFor(top, average)));
  if (!(target >= Math.ceil(average + 1) && target <= Math.floor(top))) return null;
  return target;
}

module.exports = function createCapture(deps) {
  const {
    fs, os, path, sleep, waitFor, captureShot,
    SCRIPT, SCRIPT_VERSION, SHOT_DIR, VISUAL_CAPTURE, VISUAL_FROZEN_AT, VISUAL_NARROW,
  } = deps;

// The panel is measured with the view already mounted and the iframe is given that height:
// the
// panel is fixed to the bottom edge and, if the frame falls short, the header
// I would go out of the photo. With `width` the frame is narrowed BEFORE measuring:
// the panel cuts its width to `100vw - 32px` and that is the layout that is
// documents; The height is remeasured because the column grows by wrapping.
// The version is read from the shipped UI, not pinned: a wrong version label is
// a product defect and the visual check must be able to catch it.

async function seedLogNotices(cdp) {
  const seeded = await cdp.evaluate(`(() => {
    const w = document.querySelector('iframe').contentWindow;
    const d = w && w.__ntaDebug;
    if (!d || typeof d.seedNotices !== 'function') return false;
    if (d.freezeNotices) d.freezeNotices(true);
    const now = Date.now();
    d.seedNotices([
      { at: now, text: 'Theme: Sunset.' },
      { at: now, text: 'Theme: Ice.' },
      { at: now, text: 'Theme: Violet.' },
      { at: now, text: 'Theme: RGB.' },
      { at: now, text: 'Theme: Carbon.' },
    ]);
    d.paint(true);
    return true;
  })()`);
  if (!seeded) throw new Error('could not seed the visual notices');
}

async function unfreezeLogNotices(cdp) {
  await cdp.evaluate(`(() => {
    const d = document.querySelector('iframe').contentWindow.__ntaDebug;
    if (d && d.freezeNotices) d.freezeNotices(false);
    return true;
  })()`);
}

// The version label is product text, not layout: a release bump used to
// invalidate all 30 baselines at once. It is pinned to `v0.0.0` for the shot,
// and the real label is asserted once, so a wrong version is still a failure
// without touching a single pixel.
async function pinVersionLabel(cdp) {
  return cdp.evaluate(`(() => {
    const root = document.querySelector('iframe').contentWindow.document
      .getElementById('nt-autotyper-panel').shadowRoot;
    if (!root) return [];
    const pattern = /^v?\\d+\\.\\d+\\.\\d+$/;
    const hits = [];
    for (const node of root.querySelectorAll('*')) {
      if (node.children.length) continue;
      const text = (node.textContent || '').trim();
      if (!pattern.test(text)) continue;
      hits.push(text);
      // Same character count as the real label: a shorter placeholder moved
      // the header and made five shots fail on width alone.
      node.textContent = text.replace(/\d/g, '0');
    }
    return hits;
  })()`);
}

async function shootViewState(cdp, label, file, width) {
  const frozeNotices = String(label).startsWith('log/');
  if (frozeNotices) {
    try {
      await seedLogNotices(cdp);
    } catch (error) {
      try {
        await unfreezeLogNotices(cdp);
      } catch {
        // Keep the seed error: it is the one that explains the failed capture.
      }
      throw error;
    }
  }
  const widthPx = Number(width) > 0 ? Math.round(Number(width)) : 0;
  const heightOfPanel = `(() => {
    const frame = document.querySelector('iframe');
    ${widthPx ? `frame.style.width = '${widthPx}px';` : ''}
    const panel = frame.contentWindow.document
      .getElementById('nt-autotyper-panel').shadowRoot.querySelector('.panel');
    // A click leaves the focus on the rail button and the :focus-visible tooltip
    // paints over the view. The shot documents the layout, not the focus.
    try { frame.contentWindow.document.activeElement.blur(); } catch { /* no focus */ }
    try { document.activeElement.blur(); } catch { /* no focus */ }
    return panel ? Math.ceil(panel.getBoundingClientRect().height) + 48 : 0;
  })()`;
  // A loaded runner measures the panel mid-paint: two reads that agree before
  // clipping keep a shot from changing size alone.
  let frameHeight = 0;
  let previous = -1;
  for (let attempt = 0; attempt < 6 && frameHeight !== previous; attempt += 1) {
    previous = frameHeight;
    if (attempt) await sleep(150);
    frameHeight = await cdp.evaluate(heightOfPanel);
  }
  if (!frameHeight || frameHeight <= 48) throw new Error(`panel height not found: ${label}`);
  await cdp.evaluate(`(() => {
    const frame = document.querySelector('iframe');
    frame.style.height = '${frameHeight}px';
    document.body.style.minHeight = '${frameHeight}px';
    return true;
  })()`);
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 520, height: Math.max(1200, frameHeight + 24), deviceScaleFactor: 2, mobile: false,
  });
  await sleep(150);
  await cdp.evaluate('(() => document.querySelector(\'iframe\').contentWindow.__ntaDebug.paint(true))()');
  await sleep(120);

  const labels = await pinVersionLabel(cdp);
  if (!labels.length) throw new Error(`version label not found: ${label}`);
  // The first shot still carries the shipped label; the later ones are
  // already pinned, so the real check runs once per capture run.
  const real = labels.filter((value) => !/^v?0+([.\u2013]0+)*$/.test(value));
  if (real.length && !real.includes(`v${SCRIPT_VERSION}`)) {
    throw new Error(`version label ${real.join(', ')} does not match v${SCRIPT_VERSION}`);
  }

  const clip = await cdp.evaluate(`(() => {
    const frame = document.querySelector('iframe');
    const root = frame.contentWindow.document
      .getElementById('nt-autotyper-panel').shadowRoot;
    const panel = root.querySelector('.panel');
    if (!panel) return null;
    if (typeof panel.getAnimations === 'function') {
      for (const anim of panel.getAnimations({ subtree: true })) {
        try { anim.pause(); anim.currentTime = 0; } catch { /* already cancelled */ }
      }
    }
    const status = root.querySelector('[data-field="status"]');
    if (status) status.textContent = 'Live · auto pace';
    // The update text is pinned after the paint: the real text can wrap to a
    // second line at 300 px and change the panel height from one run to another.
    for (const field of ['healthUpdate', 'up', 'upInfo']) {
      const node = root.querySelector('[data-field="' + field + '"]');
      if (node) node.textContent = 'ok · now';
    }
    const f = frame.getBoundingClientRect();
    const r = panel.getBoundingClientRect();
    return {
      x: Math.max(0, Math.round(f.left + r.left - 18)),
      y: Math.max(0, Math.round(f.top + r.top - 18)),
      width: Math.ceil(r.width + 36),
      height: Math.ceil(r.height + 36),
    };
  })()`);
  if (!clip) throw new Error(`panel clip not found: ${label}`);
  try {
    await captureShot(cdp, path.join(SHOT_DIR, file), clip);
  } finally {
    if (frozeNotices) await unfreezeLogNotices(cdp);
  }
  return frameHeight;
}

// The update probe reads GitHub over the network: a failed read turns the
// health center from 7/7 to 6/7 and adds a review line at 300 px, so two runs
// of the same code can differ by one line. A fresh good stamp keeps the photo
// on the same state, like the frozen clock keeps the relative times.
async function pinUpdateOk(cdp) {
  await cdp.evaluate(`(() => {
    const w = document.querySelector('iframe').contentWindow;
    const now = Date.now();
    w.localStorage.setItem('nta:update', JSON.stringify({
      at: now, status: 200, latest: ${JSON.stringify(SCRIPT_VERSION)}, via: 'gist',
    }));
    if (w.__ntaDebug && w.__ntaDebug.paint) w.__ntaDebug.paint(true);
    return true;
  })()`);
  await sleep(120);
}

// Full-page renders for docs: the race page at 1920, 1440, 1366 and 390 wide,
// the panel on its carbon skin at the top-left, plus the LOG view scrolled to
// the points goal and what-if block at 1920, 1440 and 390.
// Runs only when the docs render tool sets VISUAL_FULL_DIR; the baselines never
// read these files.
async function captureFullPage(cdp) {
  const dir = process.env.VISUAL_FULL_DIR;
  if (!dir) return;
  const sizes = [
    { width: 1920, height: 1080, file: 'page-1920x1080-carbon.png' },
    { width: 1440, height: 900, file: 'page-1440x900-carbon.png' },
    { width: 1366, height: 768, file: 'page-1366x768-carbon.png' },
    { width: 390, height: 844, file: 'page-390x844-carbon.png' },
  ];
  const logSizes = [
    { width: 1920, height: 1080, file: 'log-1920x1080-carbon.png' },
    { width: 1440, height: 900, file: 'log-1440x900-carbon.png' },
    { width: 390, height: 844, file: 'log-390x844-carbon.png' },
  ];
  const prepare = async (size, tab) => {
    await pinUpdateOk(cdp);
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: size.width, height: size.height, deviceScaleFactor: 1, mobile: false,
    });
    const fit = await cdp.evaluate(`(() => {
      const frame = document.querySelector('iframe');
      const doc = frame.contentWindow.document;
      const root = doc.getElementById('nt-autotyper-panel').shadowRoot;
      const expand = root.getElementById('nta-visual-expand');
      if (expand) expand.remove();
      for (const id of ['nta-narrow', 'nta-visual-narrow']) {
        const node = root.getElementById(id);
        if (node) node.remove();
      }
      frame.style.width = '100%';
      frame.style.height = '${size.height}px';
      document.body.style.minHeight = '${size.height}px';
      document.body.style.margin = '0';
      const w = frame.contentWindow;
      const d = w.__ntaDebug;
      if (d && d.setTheme) d.setTheme('carbon');
      if ('${tab}' === 'log') {
        const now = Date.now();
        if (d && d.seedHistory) {
          d.seedHistory([
            { wpm: 100, target: 100, acc: 98, errors: 1, at: now - 5 * 60000 },
            { wpm: 110, target: 104, acc: 99, errors: 0, at: now - 4 * 60000, place: 1, xp: 700 },
            { wpm: 105, target: 102, acc: 97, errors: 2, at: now - 3 * 60000, place: 2, xp: 610 },
          ]);
        }
        try {
          w.localStorage.setItem('autoTyperScoreGoal', '150');
          w.localStorage.removeItem('autoTyperScoreWpm');
          w.localStorage.removeItem('autoTyperScoreAcc');
        } catch { /* storage blocked */ }
      }
      const panelEl = root.querySelector('.panel');
      const modeBtn = root.querySelector('[data-field="uiMode"]');
      const wantAdvanced = '${tab}' === 'log';
      if (panelEl && modeBtn && (panelEl.dataset.ui === 'advanced') !== wantAdvanced) modeBtn.click();
      const tab = root.querySelector('[data-tab-btn="${tab}"]');
      if (tab) tab.click();
      if (d && d.paint) d.paint(true);
      return true;
    })()`);
    if (!fit) throw new Error(`full page render not prepared: ${size.file}`);
    await sleep(450);
    if (tab === 'log') {
      await cdp.evaluate(`(() => {
        const frame = document.querySelector('iframe');
        const root = frame.contentWindow.document.getElementById('nt-autotyper-panel').shadowRoot;
        const views = root.querySelector('.views');
        const points = root.querySelector('[data-field="scoreBox"]');
        if (views && points) {
          const vr = views.getBoundingClientRect();
          const pr = points.getBoundingClientRect();
          views.scrollTop = Math.max(0, views.scrollTop + pr.top - vr.top - 62);
        }
        return true;
      })()`);
      await sleep(180);
    }
  };
  const capture = async (size, label) => {
    const box = await cdp.evaluate(`(() => {
      const frame = document.querySelector('iframe');
      const r = frame.getBoundingClientRect();
      const root = frame.contentWindow.document.getElementById('nt-autotyper-panel').shadowRoot;
      const panel = root.querySelector('.panel');
      if (!panel) return null;
      const p = panel.getBoundingClientRect();
      return {
        theme: panel.dataset.theme,
        left: Math.round(r.left + p.left), top: Math.round(r.top + p.top),
        right: Math.round(r.left + p.right), bottom: Math.round(r.top + p.bottom),
        viewport: { width: window.innerWidth, height: window.innerHeight },
        bodyScroll: document.documentElement.scrollWidth,
      };
    })()`);
    if (!box) throw new Error(`panel not found for ${size.file}`);
    if (box.theme !== 'carbon') throw new Error(`full page render is not carbon: ${box.theme}`);
    if (box.left < 0 || box.top < 0 || box.right > size.width || box.bottom > size.height) {
      throw new Error(`panel does not fit ${size.width}x${size.height}: ${JSON.stringify(box)}`);
    }
    await captureShot(cdp, path.join(dir, size.file), {
      x: 0, y: 0, width: size.width, height: size.height, scale: 1,
    });
    console.log(`render: ${size.file} · carbon · ${label} · panel ${box.right - box.left}x${box.bottom - box.top} inside ${size.width}x${size.height}`);
  };
  for (const size of sizes) {
    await prepare(size, 'stats');
    await capture(size, 'stats');
  }
  // Advanced mode: the same page with the rail and every card open.
  for (const size of sizes) {
    await prepare(size, 'stats');
    await cdp.evaluate(`(() => {
      const root = document.querySelector('iframe').contentWindow.document
        .getElementById('nt-autotyper-panel').shadowRoot;
      const panelEl = root.querySelector('.panel');
      const modeBtn = root.querySelector('[data-field="uiMode"]');
      if (panelEl && modeBtn && panelEl.dataset.ui !== 'advanced') modeBtn.click();
      return true;
    })()`);
    await sleep(220);
    await capture({ ...size, file: size.file.replace('page-', 'advanced-') }, 'advanced');
  }
  for (const size of logSizes) {
    await prepare(size, 'log');
    await capture(size, 'log');
    // The clock line lives in the Last 7 days card below the goal block: scroll
    // it into the panel view and prove it is painted, not hidden or clipped.
    const clock = await cdp.evaluate(`(() => {
      const frame = document.querySelector('iframe');
      const root = frame.contentWindow.document.getElementById('nt-autotyper-panel').shadowRoot;
      const views = root.querySelector('.views');
      const line = root.querySelector('[data-field="clockLine"]');
      if (!views || !line) return { missing: true };
      const vr = views.getBoundingClientRect();
      const lr = line.getBoundingClientRect();
      views.scrollTop = Math.max(0, views.scrollTop + lr.top - vr.top - 80);
      const after = line.getBoundingClientRect();
      const v2 = views.getBoundingClientRect();
      const style = frame.contentWindow.getComputedStyle(line);
      return {
        text: line.textContent,
        shown: style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0,
        inside: after.top >= v2.top - 1 && after.bottom <= v2.bottom + 1 && after.left >= v2.left - 1 && after.right <= v2.right + 1,
        width: Math.round(after.width), right: Math.round(after.right), limit: Math.round(v2.right),
        peakHour: line.dataset.peakHour || '', bestWeekday: line.dataset.bestWeekday || '',
      };
    })()`);
    if (!clock || clock.missing) throw new Error(`clock line not found for ${size.file}`);
    if (!clock.shown) throw new Error(`clock line is hidden at ${size.width}: ${JSON.stringify(clock)}`);
    if (!clock.inside) throw new Error(`clock line is clipped at ${size.width}: ${JSON.stringify(clock)}`);
    if (!/^clock · /.test(clock.text)) throw new Error(`clock line is empty at ${size.width}: ${JSON.stringify(clock)}`);
    await sleep(200);
    await captureShot(cdp, path.join(dir, size.file.replace('log-', 'clock-')), {
      x: 0, y: 0, width: size.width, height: size.height, scale: 1,
    });
    console.log(`render: ${size.file.replace('log-', 'clock-')} · ${clock.text}`);
    // The days line sits right under the clock line: same scroll, same proof.
    const days = await cdp.evaluate(`(() => {
      const frame = document.querySelector('iframe');
      const root = frame.contentWindow.document.getElementById('nt-autotyper-panel').shadowRoot;
      const views = root.querySelector('.views');
      const line = root.querySelector('[data-field="daysLine"]');
      if (!views || !line) return { missing: true };
      const style = frame.contentWindow.getComputedStyle(line);
      const lr = line.getBoundingClientRect();
      const v2 = views.getBoundingClientRect();
      return {
        text: line.textContent,
        shown: style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0,
        inside: lr.top >= v2.top - 1 && lr.bottom <= v2.bottom + 1 && lr.left >= v2.left - 1 && lr.right <= v2.right + 1,
        width: Math.round(lr.width), right: Math.round(lr.right), limit: Math.round(v2.right),
        days: line.dataset.days || '', streak: line.dataset.streak || '', lastDay: line.dataset.lastDay || '',
      };
    })()`);
    if (!days || days.missing) throw new Error(`days line not found for ${size.file}`);
    if (!days.shown) throw new Error(`days line is hidden at ${size.width}: ${JSON.stringify(days)}`);
    if (!days.inside) throw new Error(`days line is clipped at ${size.width}: ${JSON.stringify(days)}`);
    if (!/^days · [0-7]\/7 days · best streak [0-7]/.test(days.text)) throw new Error(`days line is empty at ${size.width}: ${JSON.stringify(days)}`);
    await captureShot(cdp, path.join(dir, size.file.replace('log-', 'days-')), {
      x: 0, y: 0, width: size.width, height: size.height, scale: 1,
    });
    console.log(`render: ${size.file.replace('log-', 'days-')} · ${days.text}`);
    // The milestone line sits under the days line: same scroll, same proof.
    const milestone = await cdp.evaluate(`(() => {
      const frame = document.querySelector('iframe');
      const root = frame.contentWindow.document.getElementById('nt-autotyper-panel').shadowRoot;
      const views = root.querySelector('.views');
      const line = root.querySelector('[data-field="milestoneLine"]');
      if (!views || !line) return { missing: true };
      const style = frame.contentWindow.getComputedStyle(line);
      const lr = line.getBoundingClientRect();
      const v2 = views.getBoundingClientRect();
      return {
        text: line.textContent,
        shown: style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0,
        inside: lr.top >= v2.top - 1 && lr.bottom <= v2.bottom + 1 && lr.left >= v2.left - 1 && lr.right <= v2.right + 1,
        width: Math.round(lr.width), right: Math.round(lr.right), limit: Math.round(v2.right),
        races: line.dataset.races || '', nextRaces: line.dataset.nextRaces || '', nextWpm: line.dataset.nextWpm || '',
      };
    })()`);
    if (!milestone || milestone.missing) throw new Error(`milestone line not found for ${size.file}`);
    if (!milestone.shown) throw new Error(`milestone line is hidden at ${size.width}: ${JSON.stringify(milestone)}`);
    if (!milestone.inside) throw new Error(`milestone line is clipped at ${size.width}: ${JSON.stringify(milestone)}`);
    if (!/^next · \d+ races? to \d+/.test(milestone.text)) throw new Error(`milestone line is empty at ${size.width}: ${JSON.stringify(milestone)}`);
    await captureShot(cdp, path.join(dir, size.file.replace('log-', 'milestone-')), {
      x: 0, y: 0, width: size.width, height: size.height, scale: 1,
    });
    console.log(`render: ${size.file.replace('log-', 'milestone-')} · ${milestone.text}`);
    // The pace line sits at the end of the Last 7 days card: scroll it into the
    // panel view and prove it is painted, unclipped and reads the saved rows.
    await cdp.evaluate(`(() => {
      const frame = document.querySelector('iframe');
      const root = frame.contentWindow.document.getElementById('nt-autotyper-panel').shadowRoot;
      const views = root.querySelector('.views');
      const line = root.querySelector('[data-field="paceLine"]');
      if (!views || !line) return false;
      const vr = views.getBoundingClientRect();
      const lr = line.getBoundingClientRect();
      views.scrollTop = Math.max(0, views.scrollTop + lr.bottom - vr.bottom + 24);
      return true;
    })()`);
    await sleep(220);
    const pace = await cdp.evaluate(`(() => {
      const frame = document.querySelector('iframe');
      const root = frame.contentWindow.document.getElementById('nt-autotyper-panel').shadowRoot;
      const views = root.querySelector('.views');
      const line = root.querySelector('[data-field="paceLine"]');
      if (!views || !line) return { missing: true };
      const style = frame.contentWindow.getComputedStyle(line);
      const lr = line.getBoundingClientRect();
      const v2 = views.getBoundingClientRect();
      return {
        text: line.textContent,
        shown: style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0,
        inside: lr.top >= v2.top - 1 && lr.bottom <= v2.bottom + 1 && lr.left >= v2.left - 1 && lr.right <= v2.right + 1,
        width: Math.round(lr.width), right: Math.round(lr.right), limit: Math.round(v2.right),
        races: line.dataset.races || '', avgWpm: line.dataset.avgWpm || '', avgAcc: line.dataset.avgAcc || '', best: line.dataset.best || '',
      };
    })()`);
    if (!pace || pace.missing) throw new Error(`pace line not found for ${size.file}`);
    if (!pace.shown) throw new Error(`pace line is hidden at ${size.width}: ${JSON.stringify(pace)}`);
    if (!pace.inside) throw new Error(`pace line is clipped at ${size.width}: ${JSON.stringify(pace)}`);
    if (!/^pace \u00b7 avg \d+ wpm( \u00b7 \d+% acc)? \u00b7 best \d+ wpm$/.test(pace.text)) throw new Error(`pace line is empty at ${size.width}: ${JSON.stringify(pace)}`);
    await captureShot(cdp, path.join(dir, size.file.replace('log-', 'pace-')), {
      x: 0, y: 0, width: size.width, height: size.height, scale: 1,
    });
    console.log(`render: ${size.file.replace('log-', 'pace-')} · ${pace.text}`);
    // 8.22.0: the daily goal line and bar sit right under the pace line.
    await cdp.evaluate(`(() => {
      const frame = document.querySelector('iframe');
      const root = frame.contentWindow.document.getElementById('nt-autotyper-panel').shadowRoot;
      const views = root.querySelector('.views');
      const line = root.querySelector('[data-field="dailyGoal"]');
      if (!views || !line) return false;
      const vr = views.getBoundingClientRect();
      const lr = line.getBoundingClientRect();
      views.scrollTop = Math.max(0, views.scrollTop + lr.bottom - vr.bottom + 24);
      return true;
    })()`);
    await sleep(220);
    const goal = await cdp.evaluate(`(() => {
      const frame = document.querySelector('iframe');
      const root = frame.contentWindow.document.getElementById('nt-autotyper-panel').shadowRoot;
      const views = root.querySelector('.views');
      const line = root.querySelector('[data-field="dailyGoal"]');
      const bar = root.querySelector('[data-field="dailyGoalBar"]');
      const fill = root.querySelector('[data-field="dailyGoalFill"]');
      if (!views || !line || !bar || !fill) return { missing: true };
      const style = frame.contentWindow.getComputedStyle(line);
      const lr = line.getBoundingClientRect();
      const br = bar.getBoundingClientRect();
      const v2 = views.getBoundingClientRect();
      return {
        text: line.textContent,
        shown: style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0,
        barShown: frame.contentWindow.getComputedStyle(bar).display !== 'none' && br.width > 20 && br.height > 0,
        inside: lr.top >= v2.top - 1 && lr.bottom <= v2.bottom + 1 && lr.left >= v2.left - 1 && lr.right <= v2.right + 1,
        transform: fill.style.transform || '',
        races: line.dataset.races || '', goal: line.dataset.goal || '', pct: line.dataset.pct || '',
      };
    })()`);
    if (!goal || goal.missing) throw new Error(`daily goal line not found for ${size.file}`);
    if (!goal.shown) throw new Error(`daily goal line is hidden at ${size.width}: ${JSON.stringify(goal)}`);
    if (!goal.barShown) throw new Error(`daily goal bar is not painted at ${size.width}: ${JSON.stringify(goal)}`);
    if (!goal.inside) throw new Error(`daily goal line is clipped at ${size.width}: ${JSON.stringify(goal)}`);
    if (!/^today \d+\/\d+ races \u00b7 \d+%( \u00b7 goal met)?$/.test(goal.text)) throw new Error(`daily goal line is empty at ${size.width}: ${JSON.stringify(goal)}`);
    if (!/^scaleX\((0?\.\d+|1)\)$/.test(goal.transform)) throw new Error(`daily goal bar has no scale at ${size.width}: ${JSON.stringify(goal)}`);
    await captureShot(cdp, path.join(dir, size.file.replace('log-', 'goal-')), {
      x: 0, y: 0, width: size.width, height: size.height, scale: 1,
    });
    console.log(`render: ${size.file.replace('log-', 'goal-')} · ${goal.text} · ${goal.transform}`);
    // 8.23.0: WPM per day chart and the rewards log line under the daily goal.
    await cdp.evaluate(`(() => {
      const frame = document.querySelector('iframe');
      const w = frame.contentWindow;
      const d = w.__ntaDebug;
      try {
        const now = Date.now();
        const day = 86400000;
        w.localStorage.setItem('ntQueue:achLog', JSON.stringify([
          { at: now - 2 * day, id: 'a' }, { at: now - 60000, id: 'b' }, { at: now - 30000, id: 'c' },
        ]));
        if (d && typeof d.seedHistory === 'function') {
          d.seedHistory([
            { wpm: 104, target: 100, acc: 98, errors: 1, at: now - 5 * day },
            { wpm: 108, target: 100, acc: 98, errors: 1, at: now - 4 * day },
            { wpm: 102, target: 100, acc: 97, errors: 2, at: now - 3 * day },
            { wpm: 112, target: 100, acc: 99, errors: 0, at: now - 2 * day, keyCounts: { space: 30, e: 40, s: 35, t: 30, a: 28 }, missKeys: { space: 2, e: 1, a: 1 } },
            { wpm: 110, target: 100, acc: 98, errors: 1, at: now - 1 * day, keyCounts: { space: 30, e: 38, s: 36, t: 30, a: 30 }, missKeys: { space: 1, e: 2, t: 1 } },
            { wpm: 106, target: 100, acc: 98, errors: 1, at: now - 4 * 60000, keyCounts: { space: 28, e: 36, s: 34, t: 28, a: 26 }, missKeys: { space: 1, e: 1, s: 1 } },
            { wpm: 116, target: 100, acc: 99, errors: 0, at: now - 2 * 60000, keyCounts: { space: 32, e: 40, s: 36, t: 30, a: 28 }, missKeys: { e: 1 } },
          ]);
        }
        if (d && typeof d.paint === 'function') d.paint(true);
      } catch { /* keep going */ }
      const root = w.document.getElementById('nt-autotyper-panel').shadowRoot;
      const views = root.querySelector('.views');
      const line = root.querySelector('[data-field="dailyChart"]');
      if (!views || !line) return false;
      const vr = views.getBoundingClientRect();
      const lr = line.getBoundingClientRect();
      views.scrollTop = Math.max(0, views.scrollTop + lr.bottom - vr.bottom + 160);
      return true;
    })()`);
    await sleep(700);
    const chart = await cdp.evaluate(`(() => {
      const frame = document.querySelector('iframe');
      const root = frame.contentWindow.document.getElementById('nt-autotyper-panel').shadowRoot;
      const views = root.querySelector('.views');
      const box = root.querySelector('[data-field="dailyChart"]');
      const reward = root.querySelector('[data-field="rewardLog"]');
      if (!views || !box || !reward) return { missing: true };
      const style = frame.contentWindow.getComputedStyle(box);
      const rect = box.getBoundingClientRect();
      const v2 = views.getBoundingClientRect();
      const svg = box.querySelector('svg');
      const poly = box.querySelector('polyline');
      const rr = reward.getBoundingClientRect();
      return {
        text: box.textContent,
        svg: Boolean(svg), points: poly ? (poly.getAttribute('points') || '') : '',
        shown: style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0,
        inside: rect.top >= v2.top - 1 && rect.bottom <= v2.bottom + 1 && rect.left >= v2.left - 1 && rect.right <= v2.right + 1,
        reward: reward.textContent,
        rewardShown: frame.contentWindow.getComputedStyle(reward).display !== 'none' && rr.width > 0,
        rewardInside: rr.top >= v2.top - 1 && rr.bottom <= v2.bottom + 1 && rr.right <= v2.right + 1,
      };
    })()`);
    if (!chart || chart.missing) throw new Error(`daily chart not found for ${size.file}`);
    if (!chart.shown) throw new Error(`daily chart is hidden at ${size.width}: ${JSON.stringify(chart)}`);
    if (!chart.svg || !chart.points) throw new Error(`daily chart has no svg line at ${size.width}: ${JSON.stringify(chart)}`);
    if (!chart.inside) throw new Error(`daily chart is clipped at ${size.width}: ${JSON.stringify(chart)}`);
    if (!/^wpm by day \u00b7 low \d+ \u00b7 high \d+$/.test(chart.text.trim())) throw new Error(`daily chart line is odd at ${size.width}: ${JSON.stringify(chart.text)}`);
    if (!chart.rewardShown || !chart.rewardInside) throw new Error(`rewards log line is hidden at ${size.width}: ${JSON.stringify(chart)}`);
    if (!/^rewards \u00b7 \d+ today \u00b7 \d+ this week \u00b7 last \d\d:\d\d$/.test(chart.reward.trim())) throw new Error(`rewards log line is odd at ${size.width}: ${JSON.stringify(chart.reward)}`);
    await captureShot(cdp, path.join(dir, size.file.replace('log-', 'chart-')), {
      x: 0, y: 0, width: size.width, height: size.height, scale: 1,
    });
    console.log(`render: ${size.file.replace('log-', 'chart-')} · ${chart.text.trim()} · ${chart.reward.trim()}`);
  }
  await cdp.send('Emulation.clearDeviceMetricsOverride');
}

// Proof for the RGB theme: two shots of the same panel a few seconds apart on
// the rgb skin. The hue must differ between the two: the title colour and the
// computed --nt-hue are compared, and the run throws when the colour is stuck.
// Runs only when the proof tool sets VISUAL_RGB_DIR.
async function captureRgbProof(cdp) {
  const dir = process.env.VISUAL_RGB_DIR;
  if (!dir) return;
  await pinUpdateOk(cdp);
  // The gallery leaves a freeze style in the root with animation:none for every
  // element; the proof needs the real animations, so it is taken out.
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
  });
  await cdp.evaluate(`(() => {
    const root = document.querySelector('iframe').contentWindow.document
      .getElementById('nt-autotyper-panel').shadowRoot;
    const freeze = root.getElementById('nta-visual-freeze');
    if (freeze) freeze.remove();
    return !root.getElementById('nta-visual-freeze');
  })()`);
  const read = () => cdp.evaluate(`(() => {
    const w = document.querySelector('iframe').contentWindow;
    const root = w.document.getElementById('nt-autotyper-panel').shadowRoot;
    const panel = root.querySelector('.panel');
    const title = root.querySelector('.panel .title');
    const cs = w.getComputedStyle(panel);
    const tcs = title ? w.getComputedStyle(title) : null;
    return {
      theme: panel.dataset.theme,
      hue: cs.getPropertyValue('--nt-hue').trim(),
      titleColor: tcs ? tcs.color : '',
      titleFill: tcs ? tcs.webkitTextFillColor : '',
      anim: cs.animationName,
    };
  })()`);
  await cdp.evaluate(`(() => {
    const w = document.querySelector('iframe').contentWindow;
    const root = w.document.getElementById('nt-autotyper-panel').shadowRoot;
    const d = w.__ntaDebug;
    if (d && d.setTheme) d.setTheme('rgb');
    const tab = root.querySelector('[data-tab-btn="stats"]');
    if (tab) tab.click();
    if (d && d.paint) d.paint(true);
    return true;
  })()`);
  await sleep(300);
  const clip = await cdp.evaluate(`(() => {
    const frame = document.querySelector('iframe');
    const root = frame.contentWindow.document.getElementById('nt-autotyper-panel').shadowRoot;
    const panel = root.querySelector('.panel');
    if (!panel) return null;
    const f = frame.getBoundingClientRect();
    const r = panel.getBoundingClientRect();
    return {
      x: Math.max(0, Math.round(f.left + r.left - 18)),
      y: Math.max(0, Math.round(f.top + r.top - 18)),
      width: Math.ceil(r.width + 36),
      height: Math.ceil(r.height + 36),
    };
  })()`);
  if (!clip) throw new Error('rgb proof: panel not found');
  const first = await read();
  await captureShot(cdp, path.join(dir, 'rgb-proof-t0.png'), clip);
  await sleep(3200);
  const second = await read();
  await captureShot(cdp, path.join(dir, 'rgb-proof-t1.png'), clip);
  console.log(`rgb proof: ${first.titleColor} (hue ${first.hue}) -> ${second.titleColor} (hue ${second.hue})`);
  if (first.theme !== 'rgb' || second.theme !== 'rgb') {
    throw new Error(`rgb proof: the skin is not rgb (${first.theme} / ${second.theme})`);
  }
  if (!second.anim || !/nt-rgb-hue/.test(second.anim)) {
    throw new Error(`rgb proof: the hue animation is not running (${second.anim})`);
  }
  if (first.titleColor === second.titleColor || first.hue === second.hue) {
    throw new Error(`rgb proof: the colour did not change (${first.titleColor} -> ${second.titleColor})`);
  }
  if (/rgba?\(0, 0, 0, 0\)/.test(second.titleColor) || /rgba?\(0, 0, 0, 0\)/.test(second.titleFill)) {
    throw new Error('rgb proof: the title is transparent');
  }

  // Restart the panel: reload the page and check the rgb skin is still saved
  // and that its hue keeps moving after the restart. Two more shots show the
  // skin still cycling, not just the stored preference.
  await cdp.send('Page.reload', { ignoreCache: true });
  await waitFor(async () => {
    try {
      return await cdp.evaluate(`(() => {
        const frame = document.querySelector('iframe');
        return Boolean(frame && frame.contentWindow.__ntaDebug
          && frame.contentWindow.document.getElementById('nt-autotyper-panel'));
      })()`);
    } catch {
      return false;
    }
  }, 15000, 'the panel after the rgb proof reload');
  await cdp.evaluate(`(() => {
    const root = document.querySelector('iframe').contentWindow.document
      .getElementById('nt-autotyper-panel').shadowRoot;
    const tab = root.querySelector('[data-tab-btn="stats"]');
    if (tab) tab.click();
    return true;
  })()`);
  await sleep(400);
  const clipAfter = await cdp.evaluate(`(() => {
    const frame = document.querySelector('iframe');
    const root = frame.contentWindow.document.getElementById('nt-autotyper-panel').shadowRoot;
    const panel = root.querySelector('.panel');
    if (!panel) return null;
    const f = frame.getBoundingClientRect();
    const r = panel.getBoundingClientRect();
    return {
      x: Math.max(0, Math.round(f.left + r.left - 18)),
      y: Math.max(0, Math.round(f.top + r.top - 18)),
      width: Math.ceil(r.width + 36),
      height: Math.ceil(r.height + 36),
    };
  })()`);
  if (!clipAfter) throw new Error('rgb proof after restart: panel not found');
  const third = await read();
  await captureShot(cdp, path.join(dir, 'rgb-proof-t2-after-restart.png'), clipAfter);
  await sleep(3200);
  const fourth = await read();
  await captureShot(cdp, path.join(dir, 'rgb-proof-t3-after-restart.png'), clipAfter);
  console.log(`rgb proof after restart: ${third.titleColor} (hue ${third.hue}) -> ${fourth.titleColor} (hue ${fourth.hue})`);
  if (third.theme !== 'rgb' || fourth.theme !== 'rgb') {
    throw new Error(`rgb proof after restart: the saved skin was lost (${third.theme} / ${fourth.theme})`);
  }
  if (!fourth.anim || !/nt-rgb-hue/.test(fourth.anim)) {
    throw new Error(`rgb proof after restart: the hue animation is not running (${fourth.anim})`);
  }
  if (third.titleColor === fourth.titleColor || third.hue === fourth.hue) {
    throw new Error(`rgb proof after restart: the colour is frozen (${third.titleColor} -> ${fourth.titleColor})`);
  }
  if (/rgba?\(0, 0, 0, 0\)/.test(fourth.titleColor) || /rgba?\(0, 0, 0, 0\)/.test(fourth.titleFill)) {
    throw new Error('rgb proof after restart: the title is transparent');
  }
}

async function captureViewStates(cdp) {
  const expanded = await cdp.evaluate(`(() => {
    const root = document.querySelector('iframe').contentWindow.document
      .getElementById('nt-autotyper-panel').shadowRoot;
    if (!root || root.getElementById('nta-visual-expand')) return false;
    const modeBtn = root.querySelector('[data-field="uiMode"]');
    const panelEl = root.querySelector('.panel');
    if (modeBtn && panelEl && panelEl.dataset.ui !== 'advanced') modeBtn.click();
    const style = document.createElement('style');
    style.id = 'nta-visual-expand';
    // Without the panel height stop: with the view without scroll but the panel
    // cropped at 100vh, the foot and actions (sticky) were painted ON TOP of
    // The cards and the photo documented a layout that no one sees. With the high
    // in auto the entire column flows and the photo is the real UI.
    style.textContent = '.views{max-height:none!important;overflow:visible!important;}'
      + '.panel{height:auto!important;max-height:none!important;}';
    root.appendChild(style);
    return true;
  })()`);
  if (!expanded) throw new Error('could not expand the views for screenshots');

  // Carbon: TUNE/LOG baselines cannot depend on the last topic you
  // I toured the gallery.
  // The theme chips only exist in the TUNE view, so on STATS there is no
  // button to click. The stored key plus the storage notice is the same path
  // another tab uses to repaint the panel.
  await pinUpdateOk(cdp);
  const carbon = await cdp.evaluate(`(() => {
    const w = document.querySelector('iframe').contentWindow;
    const root = w.document.getElementById('nt-autotyper-panel').shadowRoot;
    const d = w.__ntaDebug;
    if (d && d.setTheme) d.setTheme('carbon');
    if (d && d.paint) d.paint(true);
    const panel = root.querySelector('.panel');
    return panel ? panel.dataset.theme : null;
  })()`);
  if (carbon !== 'carbon') throw new Error(`the view states are not on carbon: ${carbon}`);

  // The Live view is also photographed outside of the theme list: its
  // states and the narrow width are exercised here, not only at 520.
  const views = ['stats', 'tune', 'log'];
  const states = ['idle', 'racing', 'stopped'];
  for (const view of views) {
    const shown = await cdp.evaluate(`(() => {
      const root = document.querySelector('iframe').contentWindow.document
        .getElementById('nt-autotyper-panel').shadowRoot;
      const button = root.querySelector('[data-tab-btn="${view}"]');
      if (!button) return false;
      button.click();
      return true;
    })()`);
    if (!shown) throw new Error(`tab not found: ${view}`);

    for (const state of states) {
      await cdp.evaluate(`(() => {
        const w = document.querySelector('iframe').contentWindow;
        const d = w.__ntaDebug;
        const now = Date.now();
        const stop = { at: now - 120000, reason: 'limit 50 races', holdMs: 600000 };
        if ('${state}' === 'stopped') {
          w.localStorage.setItem('ntQueue:stoppedAt', JSON.stringify(stop));
          w.localStorage.setItem('ntQueue:lastStop', JSON.stringify({ ...stop, clearedAt: 0, clearedBy: '' }));
          d.patchSession({
            races: 128, raceLimit: 310, xp: 1240,
            sumRaces: 128, sumWpm: 13696, sumTarget: 13696, sumAcc: 12633.6,
            chars: 550, correct: 543, errors: 7,
            startedAt: now - 60000, endedAt: now - 3000, clockDone: true,
            typing: false, stopped: 1, closed: 1, lastAcceptedAt: now - 3000,
            breakUntil: 0, carefulRaces: 0,
          });
        } else if ('${state}' === 'racing') {
          w.localStorage.removeItem('ntQueue:stoppedAt');
          w.localStorage.removeItem('ntQueue:lastStop');
          d.patchSession({
            races: 128, raceLimit: 310, xp: 1240,
            sumRaces: 128, sumWpm: 13696, sumTarget: 13696, sumAcc: 12633.6,
            chars: 550, correct: 543, errors: 7,
            startedAt: now - 60000, endedAt: 0, clockDone: true,
            typing: true, stopped: 0, closed: 0, lastAcceptedAt: now - 200,
            raceWpmDrift: 0, raceAccDrift: 0, breakUntil: 0, carefulRaces: 0,
          });
          d.seedLiveRecent(([
              { at: now - 5400, typed: 502, errors: 7 },
              { at: now - 2800, typed: 526, errors: 7 },
              { at: now - 200, typed: 550, errors: 7 },
            ]));
        } else {
          w.localStorage.removeItem('ntQueue:stoppedAt');
          w.localStorage.removeItem('ntQueue:lastStop');
          d.patchSession({
            races: 0, raceLimit: 310, xp: 0,
            sumRaces: 0, sumWpm: 0, sumTarget: 0, sumAcc: 0,
            chars: 0, correct: 0, errors: 0,
            startedAt: 0, endedAt: 0, clockDone: false,
            typing: false, stopped: 0, closed: 0, lastAcceptedAt: 0,
            breakUntil: 0, carefulRaces: 0,
          });
        }
        const shadow = w.document.getElementById('nt-autotyper-panel').shadowRoot;
        const status = shadow.querySelector('[data-field="status"]');
        if (status) status.textContent = 'Live · auto pace';
        d.paint(true);
        return true;
      })()`);
      await sleep(120);

      const defaultHeight = await shootViewState(cdp, `${view}/${state}`, `view-${view}-${state}.png`);
      // Same status with the narrow frame: the panel limits its width to
      // `100vw - 32px`, so only in this way is the adjustment of the column exercised.
      // The height left by the narrow pass is greater (the column wraps), and
      // the panel is trimmed at 100vh: the frame must be returned to the box
      // normal photo or the next capture comes out with another crop.
      if (VISUAL_NARROW) {
        await shootViewState(cdp, `${view}/${state} · narrow`,
          `narrow-view-${view}-${state}.png`, Number(VISUAL_NARROW.width));
        await cdp.evaluate(`(() => {
          const frame = document.querySelector('iframe');
          frame.style.width = '420px';
          frame.style.height = '${defaultHeight}px';
          document.body.style.minHeight = '${defaultHeight}px';
          return true;
        })()`);
        await sleep(120);
      }
    }
  }
}

// The small garage panel lives in the upstairs window. It is planted one day
// fixed and erases what the evidence left behind; then the three force each other
// queue states: armed (running), waiting (waiting) and stopped.
async function captureGarageStates(cdp, appUrl) {
  const garageUrl = new URL('/garage/', appUrl).toString();
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 520, height: 1200, deviceScaleFactor: 2, mobile: false,
  });

  await cdp.evaluate(`(() => {
    const now = ${VISUAL_FROZEN_AT};
    const version = '${SCRIPT_VERSION}';
    const frozen = new Date(now);
    const todayKey = frozen.getFullYear() + '-'
      + String(frozen.getMonth() + 1).padStart(2, '0') + '-'
      + String(frozen.getDate()).padStart(2, '0');
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
    for (const key of keys) {
      if (!key) continue;
      if (key.startsWith('ntQueue:todayPart:') || key.startsWith('ntQueue:dayHist:')
        || key.startsWith('ntQueue:box')
        || key === 'ntQueue:stoppedAt' || key === 'ntQueue:lastStop'
        || key === 'ntQueue:stopHistory' || key === 'ntQueue:banClearHold'
        || key === 'ntQueue:lastLogin' || key === 'ntQueue:notice'
        || key === 'ntQueue:lastFail' || key === 'ntQueue:stuckAt'
        || key === 'player_token') {
        localStorage.removeItem(key);
      }
    }
    sessionStorage.removeItem('ntQueue:armedAt');
    localStorage.setItem('autoTyperPanelTheme', 'carbon');
    localStorage.setItem('autoTyperUiMode', 'advanced');
    localStorage.setItem('autoTyperCalibrationAccount', '7');
    localStorage.setItem('autoTyperCalibratedRange', JSON.stringify({ min: 103, max: 117 }));
    // The capture fixes the photo of the demo, not a reading: the mark remains
    // within the refresh window (5 min) so that the boot does not ask
    // a reading that the capture cannot answer.
    localStorage.setItem('autoTyperCalibrationAt', String(now - 60000));
    localStorage.setItem('autoTyperCalibrationVersion', version);
    localStorage.setItem('persist:nt', JSON.stringify({
      user: JSON.stringify({
        username: 'visual', userID: 7,
        avgSpeed: 110, avgAcc: 98.7, highestSpeed: 230, racesPlayed: 48756,
      }),
    }));
    localStorage.setItem('autoTyperSeason', JSON.stringify({
      v: 2, at: now, auto: true, source: 'user', seasonID: 73,
      seasonName: 'Spirit Racers', tier: 6, nextTier: 7,
      progress: 34, xp: 76701, currentXp: 70000, nextXp: 90000,
      endsAt: now + 27 * 86400000, endsText: 'Nov 29',
    }));
    // A fresh check state keeps the update row still for the whole capture.
    // A one-minute-old stamp could age out during the run and start a network
    // check that the fixture cannot answer, which made two shots flaky.
    localStorage.setItem('nta:update', JSON.stringify({
      at: now, status: 200, latest: version, via: 'gist',
    }));
    localStorage.setItem('ntQueue:todayPart:visual', JSON.stringify({
      date: todayKey, races: 128, sumWpm: 14080, sumTarget: 14080,
      boxes: 2, dq: 0, xp: 1240, clean: 120, firstAt: now - 7200000,
      lastAt: now, dqAt: 0, updatedAt: now,
    }));
    return true;
  })()`);

  // The garage fixture does not load the userscript in the window above:
  // bank injects it. It is done after browsing so that the small panel
  // have the correct path from boot.
  const bootGarage = async () => {
    await waitFor(async () => {
      try {
        return await cdp.evaluate(`location.pathname === '/garage/' && document.readyState === 'complete'`);
      } catch {
        return false;
      }
    }, 10000, 'the garage page');
    await cdp.evaluate(fs.readFileSync(SCRIPT, 'utf8'));
    await waitFor(async () => {
      try {
        return await cdp.evaluate(`(() => {
          const host = document.getElementById('nt-queue-panel');
          return Boolean(host && host.shadowRoot && host.shadowRoot.querySelector('.p'));
        })()`);
      } catch {
        return false;
      }
    }, 15000, 'the garage panel for screenshots');
    // The fixture race iframe does not exist in the actual garage and its panel
    // large would peek out of the margin of the photo. It hides itself (its timers and its
    // __ntaFrame publication are still alive).
    await cdp.evaluate(`(() => {
      const frame = document.querySelector('iframe');
      if (frame) frame.style.display = 'none';
      return true;
    })()`);
  };

  await cdp.send('Page.navigate', { url: garageUrl });
  await bootGarage();
  await waitFor(async () => {
    try {
      return await cdp.evaluate(`(() => {
        const host = document.getElementById('nt-queue-panel');
        const p = host && host.shadowRoot && host.shadowRoot.querySelector('.p');
        return Boolean(p && p.dataset.armed === '1');
      })()`);
    } catch {
      return false;
    }
  }, 10000, 'the garage queue to arm');

  if (SHOT_DIR) {
    // The garage is photographed with the summary of the day planted. If the seed does not
    // arrives, the photo is still valid but it comes out empty: the baselines leave
    // to mean the same thing and the visual gate goes blind without warning. Failure
    // here, with the reason, instead of saving a photo that documents nothing.
    const state = await cdp.evaluate(`(() => {
      const day = window.__ntaDebug && window.__ntaDebug.diagnostic
        ? (window.__ntaDebug.diagnostic().day || null) : null;
      const host = document.getElementById('nt-queue-panel');
      const root = host && host.shadowRoot;
      const row = root ? root.querySelector('[data-f="dayRow"]') : null;
      const parts = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (key && key.startsWith('ntQueue:todayPart:')) parts.push(key);
      }
      return { day, hidden: row ? row.hidden : null, parts };
    })()`);
    const races = state.day ? Number(state.day.races) : -1;
    if (races !== 128 || state.hidden !== false) {
      throw new Error('the visual seed did not reach the garage panel'
        + ` (races ${races}, dayRow hidden ${state.hidden}, parts ${JSON.stringify(state.parts)})`);
    }
  }

  // The garage fades its body in when the day summary lands. Freezing the
  // animations before that reveal finishes leaves the body at opacity 0 and
  // the photo documents an empty panel, so let the reveal end first.
  await sleep(450);

  // No entrance animation or color transitions: the LED changes state
  // between captures and a halfway transition is not a regression.
  await cdp.evaluate(`(() => {
    const root = document.getElementById('nt-queue-panel').shadowRoot;
    if (!root || root.getElementById('nta-visual-freeze')) return false;
    const style = document.createElement('style');
    style.id = 'nta-visual-freeze';
    style.textContent = '*,*::before,*::after{animation:none!important;transition:none!important;}';
    root.appendChild(style);
    return true;
  })()`);

  const garageClip = () => cdp.evaluate(`(() => {
    const host = document.getElementById('nt-queue-panel');
    const panel = host && host.shadowRoot && host.shadowRoot.querySelector('.p');
    if (!panel) return null;
    // The fixture opens the garage folded. A baseline of the header alone
    // documents nothing, so the shot shows the whole panel.
    panel.dataset.fold = '0';
    if (typeof panel.getAnimations === 'function') {
      for (const anim of panel.getAnimations({ subtree: true })) {
        try { anim.pause(); anim.currentTime = 0; } catch { /* already cancelled */ }
      }
    }
    const r = panel.getBoundingClientRect();
    return {
      x: Math.max(0, Math.round(r.left - 18)),
      y: Math.max(0, Math.round(r.top - 18)),
      width: Math.ceil(r.width + 36),
      height: Math.ceil(r.height + 36),
    };
  })()`);
  const garagePaint = () => cdp.evaluate(
    '(() => { if (window.__ntaDebug && window.__ntaDebug.garagePaint) window.__ntaDebug.garagePaint(); return true; })()',
  );

  const captureGarageShot = async (name) => {
    await garagePaint();
    await sleep(150);
    const clip = await garageClip();
    if (!clip) throw new Error(`garage clip not found: ${name}`);
    await captureShot(cdp, path.join(SHOT_DIR, `view-garage-${name}.png`), clip);

    // The garage leaf also limits its width to `100vw - 32px`: the capture
    // It narrows the window and measures its box again.
    if (VISUAL_NARROW) {
      const width = Math.round(Number(VISUAL_NARROW.width));
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width, height: 1200, deviceScaleFactor: 2, mobile: false,
      });
      await sleep(180);
      await garagePaint();
      await sleep(120);
      const narrowClip = await garageClip();
      if (!narrowClip) throw new Error(`narrow garage clip not found: ${name}`);
      await captureShot(cdp, path.join(SHOT_DIR, `narrow-view-garage-${name}.png`), narrowClip);
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: 520, height: 1200, deviceScaleFactor: 2, mobile: false,
      });
      await sleep(120);
    }
  };

  await cdp.evaluate(`(() => {
    const frame = document.querySelector('iframe');
    const typer = frame && frame.contentWindow && frame.contentWindow.__ntaDebug;
    if (typer && typer.patchSession) typer.patchSession({ raceWpmDrift: 0, raceAccDrift: 0 });
    const root = document.getElementById('nt-queue-panel').shadowRoot;
    const style = document.createElement('style');
    style.id = 'nta-visual-fixed-racing';
    style.textContent = '.p{height:540px!important;}';
    root.appendChild(style);
    return true;
  })()`);
  await captureGarageShot('racing');
  await cdp.evaluate(`(() => {
    const root = document.getElementById('nt-queue-panel').shadowRoot;
    const style = root.querySelector('#nta-visual-fixed-racing');
    if (style) style.remove();
    return true;
  })()`);

  // Waiting: the iframe typer is declared stopped, which is the condition that
  // It really stops the automatic rearming of the garage, and the armed is released. So
  // the LED turns amber and the status says "waiting · starts by itself" without a
  // real stop nor an invented door.
  await cdp.evaluate(`(() => {
    const frame = document.querySelector('iframe');
    const typer = frame && frame.contentWindow && frame.contentWindow.__ntaDebug;
    if (typer && typer.patchSession) typer.patchSession({ typing: 0, stopped: 1, endedAt: 0 });
    const d = window.__ntaDebug;
    if (d && d.armedReset) d.armedReset();
    // The queue notice says "queue armed" from the previous capture; waiting
    // There is nothing to announce and the "why" row hides itself.
    try { sessionStorage.removeItem('ntQueue:why'); } catch { /* blocked */ }
    if (d && d.garagePaint) d.garagePaint();
    return true;
  })()`);
  await sleep(400);
  await captureGarageShot('idle');

  // A stop in progress: the queue does not arm itself and the panel shows the rows
  // "waiting on" and "stopped". It is reloaded so that garageAutoDone starts again.
  // start and respect the brand.
  await cdp.evaluate(`(() => {
    const now = Date.now();
    const stop = { at: now - 120000, reason: 'limit 50 races', holdMs: 600000 };
    localStorage.setItem('ntQueue:stoppedAt', JSON.stringify(stop));
    localStorage.setItem('ntQueue:lastStop', JSON.stringify({ ...stop, clearedAt: 0, clearedBy: '' }));
    return true;
  })()`);
  await cdp.send('Page.reload');
  await bootGarage();
  await waitFor(async () => {
    try {
      return await cdp.evaluate(`(() => {
        const host = document.getElementById('nt-queue-panel');
        const root = host && host.shadowRoot;
        const p = root && root.querySelector('.p');
        const row = root && root.querySelector('[data-f="stopRow"]');
        return Boolean(p && p.dataset.armed === '0' && row && !row.hidden);
      })()`);
    } catch {
      return false;
    }
  }, 10000, 'the stopped garage panel');
  await cdp.evaluate(`(() => {
    const root = document.getElementById('nt-queue-panel').shadowRoot;
    if (!root || root.getElementById('nta-visual-freeze')) return false;
    const style = document.createElement('style');
    style.id = 'nta-visual-freeze';
    style.textContent = '*,*::before,*::after{animation:none!important;transition:none!important;}';
    root.appendChild(style);
    return true;
  })()`);
  await captureGarageShot('stopped');
}

// Generate the gallery that uses the README. Only runs when manual workflow
// pass SHOT_DIR; The normal check does not write files or change its result.
async function capturePanelThemes(cdp, appUrl) {
  if (!SHOT_DIR) return;
  let pinnedTargetLabel = null;

  // Clock frozen only during visual capture - relative tags
  // ("just now", "27d", "closed 14:05") stop switching between runs.
  // It is injected before sailing and removed when finished, so that the rest of the
  // bank follow with the real clock. The script is also applied to the iframe.
  let freezeId = null;
  if (VISUAL_CAPTURE) {
    const frozen = await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(() => {
        const RealDate = Date;
        const AT = ${VISUAL_FROZEN_AT};
        function FrozenDate(...args) {
          if (!(this instanceof FrozenDate)) return new RealDate(AT).toString();
          return args.length ? new RealDate(...args) : new RealDate(AT);
        }
        FrozenDate.prototype = RealDate.prototype;
        FrozenDate.now = function () { return AT; };
        FrozenDate.parse = RealDate.parse;
        FrozenDate.UTC = RealDate.UTC;
        window.__ntaVisualUnfreeze = function () { window.Date = RealDate; };
        window.Date = FrozenDate;
      })();`,
    });
    freezeId = frozen.identifier || null;
  }

  // The screenshot documents the new feature: a 110 WPM account with top 230.
  // Leave calibration and profile in storage before browsing
  // so that the panel starts as in a real installation, without waiting for the API.
  //
  // You navigate BEFORE sowing: the document that left the rest of the bank alive
  // run with the real clock, and read a summary dated in the frozen instant
  // he takes it for another day and deletes it (it was the reason that the photos of the
  // garage and the log would come out without roots, boxes or alerts). with navigation
  // ahead, the one who sows is already a document with the clock frozen, and the
  // second jump leaves the panel starting on the seeded state: the caches
  // 1.5 seconds do not expire with the clock fixed, so hydrating is not enough.
  const panelReady = `(() => {
    const frame = document.querySelector('iframe');
    return Boolean(frame && frame.contentWindow.__ntaDebug
      && frame.contentWindow.document.getElementById('nt-autotyper-panel'));
  })()`;
  await cdp.send('Page.navigate', { url: appUrl });
  await waitFor(async () => {
    try {
      return await cdp.evaluate(panelReady);
    } catch {
      return false;
    }
  }, 15000, 'the page for screenshots');

  await cdp.evaluate(`(() => {
    localStorage.setItem('autoTyperCalibratedRange', JSON.stringify({ min: 103, max: 117 }));
    localStorage.setItem('persist:nt', JSON.stringify({
      user: JSON.stringify({
        avgSpeed: 110, avgAcc: 98.7, highestSpeed: 230, racesPlayed: 48756,
      }),
    }));
    // Season and summary of the day BEFORE sailing. With the clock frozen
    // 1.5 s caches do not expire, so planting them later would leave the photo
    // with dashes where the real XP should be.
    if (${VISUAL_CAPTURE}) {
      const now = ${VISUAL_FROZEN_AT};
      const version = '${SCRIPT_VERSION}';
      // The tests write days, boxes and a calibration with the real time
      // before getting here. The visual photo needs the same set of data
      // on each run, so those keys are cleaned and seeded by hand.
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key && (key.startsWith('ntQueue:todayPart:') || key.startsWith('ntQueue:dayHist:')
          || key.startsWith('ntQueue:box'))) {
          localStorage.removeItem(key);
        }
      }
      // Pin the Mystery Box for the photo: the next box is an hour away, the
      // ready flag is off and the garage visit is recent. A rerun then paints
      // the same row instead of a countdown left by the previous run.
      localStorage.setItem('ntQueue:boxNextAt', String(now + 3600000));
      localStorage.setItem('ntQueue:boxReadyAt', '0');
      localStorage.setItem('ntQueue:boxVisitAt', String(now));
      // The capture fixes the photo of the demo, not a reading: the mark remains
      // within the refresh window (5 min) so that the boot does not ask
      // a reading that the capture cannot answer.
    localStorage.setItem('autoTyperCalibrationAt', String(now - 60000));
      localStorage.setItem('autoTyperCalibrationVersion', version);
      localStorage.setItem('nta:update', JSON.stringify({
        at: now, status: 200, latest: version, via: 'gist',
      }));
      localStorage.setItem('autoTyperAccDeltas', JSON.stringify([0.3, -0.2, 0.1]));
      localStorage.removeItem('nta:afkFreeze');
      localStorage.setItem('autoTyperSeason', JSON.stringify({
        v: 2, at: now, auto: true, source: 'user', seasonID: 73,
        seasonName: 'Spirit Racers', tier: 6, nextTier: 7,
        progress: 34, xp: 76701, currentXp: 70000, nextXp: 90000,
        endsAt: now + 27 * 86400000, endsText: 'Nov 29',
      }));
      const frozen = new Date(now);
      const todayKey = frozen.getFullYear() + '-'
        + String(frozen.getMonth() + 1).padStart(2, '0') + '-'
        + String(frozen.getDate()).padStart(2, '0');
      localStorage.setItem('ntQueue:todayPart:shot', JSON.stringify({
        date: todayKey, races: 128, sumWpm: 14080, sumTarget: 14080,
        boxes: 2, dq: 0, xp: 1240, clean: 120, firstAt: now - 7200000,
        lastAt: now, dqAt: 0, updatedAt: now,
      }));
      // The LOG view draws the last week; Without this it would depend on the
      // relative keys of the fixture, which fall outside the frozen window.
      const week = [
        { ago: 1, races: 42, wpm: 111, dq: 0, boxes: 1, xp: 5120 },
        { ago: 2, races: 56, wpm: 110, dq: 1, boxes: 1, xp: 6480 },
        { ago: 3, races: 38, wpm: 112, dq: 0, boxes: 0, xp: 4410 },
        { ago: 4, races: 61, wpm: 109, dq: 0, boxes: 1, xp: 7020 },
        { ago: 5, races: 47, wpm: 113, dq: 2, boxes: 0, xp: 5380 },
        { ago: 6, races: 51, wpm: 110, dq: 0, boxes: 1, xp: 5940 },
        { ago: 7, races: 44, wpm: 108, dq: 0, boxes: 1, xp: 4980 },
      ];
      for (const [index, day] of week.entries()) {
        const stamp = new Date(now - day.ago * 86400000);
        const dateKey = stamp.getFullYear() + '-'
          + String(stamp.getMonth() + 1).padStart(2, '0') + '-'
          + String(stamp.getDate()).padStart(2, '0');
        localStorage.setItem('ntQueue:dayHist:' + dateKey + ':shot' + index, JSON.stringify({
          date: dateKey, races: day.races, sumWpm: day.races * day.wpm,
          sumTarget: day.races * 110, boxes: day.boxes, dq: day.dq, xp: day.xp,
          clean: day.races - day.dq, firstAt: now - day.ago * 86400000 - 3600000,
          lastAt: now - day.ago * 86400000, dqAt: 0, updatedAt: now,
        }));
      }
    }
    return true;
  })()`);

  await cdp.send('Page.reload');
  await waitFor(async () => {
    try {
      return await cdp.evaluate(panelReady);
    } catch {
      return false;
    }
  }, 15000, 'the panel for screenshots');
  // Let boot finish loading counters before seeding the demo. I don't know
  // call stop(): in this fixture there is no race to start and the stop
  // I would leave a "debug stop" batch in the LOG view that is not the user's.
  await sleep(900);

  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 520, height: 1200, deviceScaleFactor: 2, mobile: false,
  });
  await sleep(180);

  const seeded = await cdp.evaluate(`(() => {
    const frame = document.querySelector('iframe');
    const w = frame && frame.contentWindow;
    const d = w && w.__ntaDebug;
    if (d && d.hydrateAllViews) d.hydrateAllViews();
    const host = w && w.document.getElementById('nt-autotyper-panel');
    const root = host && host.shadowRoot;
    const panel = root && root.querySelector('.panel');
    if (!d || !panel) return { ready: false };

    frame.style.height = '1200px';
    w.document.body.style.minHeight = '1200px';
    const now = Date.now();
    d.patchSession({
      races: 128, raceLimit: 310, xp: 1240,
      sumRaces: 128, sumWpm: 13696, sumTarget: 13696, sumAcc: 12633.6,
      chars: 550, correct: 543, errors: 7,
      startedAt: now - 60000, endedAt: 0, clockDone: true, typing: true,
      lastAcceptedAt: now - 200,
      stopped: 0, closed: 0,
      dailyRaceLimit: 0, dailyXpLimit: 0, activeOn: 0,
    });
    d.seedHistory([
      { at: now - 90000, wpm: 112.6, acc: 97.1, place: 2, cash: 18, xp: 920 },
      { at: now - 240000, wpm: 109.8, acc: 96.2, place: 4, cash: 11, xp: 780 },
      { at: now - 390000, wpm: 114.9, acc: 98.0, place: 1, cash: 24, xp: 1040 },
    ]);
    d.paintSeason();
    const stats = root.querySelector('[data-tab-btn="stats"]');
    if (stats) stats.click();
    if (panel.dataset.collapsed === 'true') {
      const collapse = root.querySelector('.collapse');
      if (collapse) collapse.click();
    }
    // The compact bar prevents the live state (WPM and precision) from pushing the
    // Footer text outside the fixed width of the panel in the screenshot.
    panel.dataset.foot = 'compact';
    // The harness page remains in the background during the capture: it is requested
    // Forced repaint so that the panel does not depend on document.hidden.
    d.paint(true);
    return { ready: true, theme: panel.dataset.theme, races: d.session().races };
  })()`);
  if (!seeded.ready) throw new Error('the panel is not ready for screenshots');
  // The screenshot target comes from the account it is showing. Clear any
  // manual value first, then read the average and top the panel already has.
  await cdp.evaluate(`(() => {
    const d = document.querySelector('iframe').contentWindow.__ntaDebug;
    if (!d) return false;
    if (d.setCustomWpm) d.setCustomWpm('');
    if (d.setCustomAccuracy) d.setCustomAccuracy(98);
    d.paint(true);
    return true;
  })()`);
  // Row `today` caches 1.5 s; the cache is passed and repainted before
  // photograph so as not to show a script next to a live session.
  await sleep(1700);
  await cdp.evaluate(`(() => document.querySelector('iframe').contentWindow.__ntaDebug.paint(true))()`);

  // A visual regression cannot compare a halfway animation: it
  // turn off animations and transitions within shadow root. The colors of
  // each theme remain intact.
  if (VISUAL_CAPTURE) {
    await cdp.evaluate(`(() => {
      const root = document.querySelector('iframe').contentWindow.document
        .getElementById('nt-autotyper-panel').shadowRoot;
      if (!root) return false;
      const style = document.createElement('style');
      style.id = 'nta-visual-freeze';
      style.textContent = '*,*::before,*::after{animation:none!important;transition:none!important;}'
        + '.panel,.panel[data-theme],.panel[data-theme] *,.panel[data-theme] *::before,.panel[data-theme] *::after,'
        + '.panel[data-theme]::before,.panel[data-theme]::after{animation:none!important;transition:none!important;}';
      root.appendChild(style);
      return true;
    })()`);
    await cdp.evaluate('(() => document.querySelector(\'iframe\').contentWindow.__ntaDebug.paint(true))()');
  }

  // Pin the pace the account formula chose. An empty read has no target, so
  // clear any old pin and show no target instead of inventing a fallback.
  const visualAccount = await cdp.evaluate(`(() => {
    const d = document.querySelector('iframe').contentWindow.__ntaDebug;
    if (!d || typeof d.pinTarget !== 'function') return null;
    const read = d.accountDump().read;
    const target = d.topPaceTarget(read.top, read.average);
    return { read, target };
  })()`);
  if (!visualAccount) throw new Error('the visual target hooks are missing');
  const visualTarget = chooseVisualTarget(visualAccount.read, () => visualAccount.target);
  if (visualTarget) {
    const pinned = await cdp.evaluate(`(() => document.querySelector('iframe').contentWindow.__ntaDebug.pinTarget(${visualTarget}, 98))()`);
    if (!pinned || pinned.wpm !== visualTarget
        || Math.round(pinned.accuracy) !== 98) {
      throw new Error(`could not pin the account target: ${JSON.stringify(pinned)}`);
    }
    pinnedTargetLabel = `${pinned.wpm} · ${pinned.accuracy.toFixed(1)}%`;
  } else {
    await cdp.evaluate('(() => document.querySelector(\'iframe\').contentWindow.__ntaDebug.clearPinTarget())()');
    pinnedTargetLabel = null;
    console.log('visual: account read has no average/top; no target is shown');
  }

  // The theme gallery also shows the LIVE card. A career is left
  // live with the same fixture as the views so that the capture does not come out
  // scripts and the README can show the real telemetry of the panel.
  await cdp.evaluate(`(() => {
    const w = document.querySelector('iframe').contentWindow;
    const d = w.__ntaDebug;
    const now = Date.now();
    w.localStorage.removeItem('ntQueue:stoppedAt');
    w.localStorage.removeItem('ntQueue:lastStop');
    // The panel headlines only the site's own numbers. The fixture therefore
    // provides the same HUD values the screenshot documents; it never asks the
    // panel to print an engine estimate.
    const hud = w.document.createElement('div');
    hud.className = 'dash-metrics';
    hud.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:200px;height:80px;overflow:hidden;';
    hud.innerHTML = '<div class="list-item"><span class="tsxs">WPM</span><span class="h4">200</span></div>'
      + '<div class="list-item"><span class="tsxs">ACC</span><span class="h4">99</span><span class="tsxs">%</span></div>';
    w.document.body.appendChild(hud);
    d.hudStats(true);
    d.patchSession({
      races: 128, raceLimit: 310, xp: 1240,
      sumRaces: 128, sumWpm: 13696, sumTarget: 13696, sumAcc: 12633.6,
      chars: 550, correct: 543, errors: 7,
      startedAt: now - 60000, endedAt: 0, clockDone: true,
      typing: true, stopped: 0, closed: 0, lastAcceptedAt: now - 200,
      raceWpmDrift: 0, raceAccDrift: 0, breakUntil: 0, carefulRaces: 0,
    });
    d.seedLiveRecent([
      { at: now - 5400, typed: 502, errors: 7 },
      { at: now - 2800, typed: 526, errors: 7 },
      { at: now - 200, typed: 550, errors: 7 },
    ]);
    d.paint(true);
    return true;
  })()`);
  await sleep(120);

  // The accent or amber of the two large numbers depends on the objective of the
  // profile, which is bypassed at startup and manual calibration returns to
  // sort out It is fixed to the floor of its band and it is checked in the DOM that the
  // photo
  // comes out in accent: without this, a run saves the LIVE card in amber and the
  // The following compares against a baseline in accent. The fixture types by
  // above any target in the raid, so they are both green.
  const goal = await cdp.evaluate(`(() => {
    const w = document.querySelector('iframe').contentWindow;
    const root = w.document.getElementById('nt-autotyper-panel').shadowRoot;
    const d = w.__ntaDebug;
    if (!root || !d || typeof d.pinProfileGoal !== 'function') return null;
    const pinnedGoal = d.pinProfileGoal(196, 96);
    d.paint(true);
    const live = root.querySelector('[data-field="live"]');
    const acc = root.querySelector('[data-field="acc"]');
    return {
      goal: pinnedGoal,
      live: live ? live.dataset.good : null,
      acc: acc ? acc.dataset.good : null,
    };
  })()`);
  if (!goal || goal.live !== '1' || goal.acc !== '1') {
    throw new Error(`the live card would be captured off-goal: ${JSON.stringify(goal)}`);
  }


  // A documentation capture can show the daily goal bar. The visual baselines
  // never set this flag, so their pixels and the goal-off state stay the same.
  if (process.env.VISUAL_DOC_GOAL === '1') {
    const seeded = await cdp.evaluate(`(() => {
      const w = document.querySelector('iframe').contentWindow;
      const now = new Date();
      const key = now.getFullYear() + '-'
        + String(now.getMonth() + 1).padStart(2, '0') + '-'
        + String(now.getDate()).padStart(2, '0');
      w.localStorage.setItem('autoTyperDailyRaces', JSON.stringify({ [key]: 7 }));
      w.localStorage.setItem('ntQueue:raceGoal', '20');
      if (w.__ntaDebug && w.__ntaDebug.paint) w.__ntaDebug.paint(true);
      return true;
    })()`);
    if (!seeded) throw new Error('could not seed the documentation goal');
    await sleep(120);
  }

  await pinUpdateOk(cdp);
  const themes = ['carbon', 'aurora', 'sunset', 'ice', 'violet', 'rgb'];
  try {
    for (const theme of themes) {
      const changed = await cdp.evaluate(`(() => {
        const root = document.querySelector('iframe').contentWindow.document
          .getElementById('nt-autotyper-panel').shadowRoot;
        const button = root.querySelector('[data-theme-btn="${theme}"]');
        if (!button) return false;
        button.click();
        // The click can miss when the TUNE view was re-rendered; the debug
        // hook puts the skin back on the same path setTheme uses.
        const panel = root.querySelector('.panel');
        if (panel && panel.dataset.theme !== '${theme}') {
          const w = document.querySelector('iframe').contentWindow;
          if (w.__ntaDebug && w.__ntaDebug.setTheme) w.__ntaDebug.setTheme('${theme}');
        }
        return Boolean(panel && panel.dataset.theme === '${theme}');
      })()`);
      if (!changed) throw new Error(`theme button not found or skin not applied: ${theme}`);
      await sleep(300);
      await cdp.evaluate('(() => document.querySelector(\'iframe\').contentWindow.__ntaDebug.paint(true))()');

      const clip = await cdp.evaluate(`(() => {
        const frame = document.querySelector('iframe');
        if (!frame) return null;
        const root = frame.contentWindow.document
          .getElementById('nt-autotyper-panel').shadowRoot;
        const panel = root.querySelector('.panel');
        if (!panel) return null;
        try { frame.contentWindow.document.activeElement.blur(); } catch { /* no focus */ }
        try { document.activeElement.blur(); } catch { /* no focus */ }
        // The RGB theme animates the hue with CSS: every animation is paused at
        // time zero so two captures cannot show a different gradient.
        if (typeof panel.getAnimations === 'function') {
          for (const anim of panel.getAnimations({ subtree: true })) {
            try { anim.pause(); anim.currentTime = 0; } catch { /* animation already cancelled */ }
          }
        }
        const status = root.querySelector('[data-field="status"]');
        if (status) status.textContent = 'Live · auto pace';
        const guardRow = root.querySelector('[data-field="guard"]');
        if (guardRow && guardRow.closest('.row')) {
          guardRow.closest('.row').style.setProperty('display', 'none', 'important');
        }
        const f = frame.getBoundingClientRect();
        const r = panel.getBoundingClientRect();
        return {
          x: Math.max(0, Math.round(f.left + r.left - 18)),
          y: Math.max(0, Math.round(f.top + r.top - 18)),
          width: Math.ceil(r.width + 36),
          height: Math.ceil(r.height + 36),
        };
      })()`);
      if (!clip) throw new Error(`panel clip not found: ${theme}`);
      await captureShot(cdp, path.join(SHOT_DIR, `theme-${theme}.png`), clip);
    }

    // Outside of Live: the views and statuses that the user asked to cover.
    await captureViewStates(cdp);
    await captureRgbProof(cdp);
    // Before the garage page replaces the race fixture: the full-page render
    // is the race page with the panel on carbon.
    await captureFullPage(cdp);
    await captureGarageStates(cdp, appUrl);
  } finally {
    try { await cdp.send('Emulation.clearDeviceMetricsOverride'); } catch { /* already closed */ }

    // The fingerprint says with which browser and platform the photos were taken:
    // sources are not the same everywhere and the report warns this before
    // send anyone to look at a diff that is just text with another font.
    //
    // It also saves the two values that change alone from one run to another and
    // that are not regressions: the version of the script (it rises with each release, it is
    // see on the panel) and the pace target that the panel paints ("110 · 97.0%"),
    // that comes from a series drawn by profile plus the session counter that
    // bank careers advance. With this the report can say "the line
    // The pace changed from 110 to 104" instead of having to cut PNGs.
    if (VISUAL_CAPTURE) {
      try {
        const version = await cdp.send('Browser.getVersion');
        let target = null;
        try {
          target = await cdp.evaluate(`(() => {
            const frame = document.querySelector('iframe');
            const w = frame && frame.contentWindow;
            const host = w && w.document.getElementById('nt-autotyper-panel');
            const root = host && host.shadowRoot;
            const el = root && root.querySelector('[data-field="target"]');
            return el ? el.textContent.trim() : null;
          })()`);
        } catch { /* the view is no longer mounted */ }
        fs.mkdirSync(SHOT_DIR, { recursive: true });
        fs.writeFileSync(path.join(SHOT_DIR, 'fingerprint.json'), `${JSON.stringify({
          at: new Date().toISOString(),
          engine: {
            product: version.product,
            browser: String(version.product || '').split('/')[0],
            platform: `${process.platform} ${os.release()}`,
          },
          viewport: { width: 520, height: 1200, deviceScaleFactor: 2 },
          narrow: VISUAL_NARROW || null,
          // Read the same version the panel shows; a wrong label must fail.
          state: { version: SCRIPT_VERSION, target: pinnedTargetLabel || target },
        }, null, 2)}\n`);
      } catch { /* the capture is already done */ }
    }

    try {
      await cdp.evaluate(`(() => {
        const d = document.querySelector('iframe').contentWindow.__ntaDebug;
        if (d && d.clearPinTarget) d.clearPinTarget();
        if (d && d.clearProfileGoal) d.clearProfileGoal();
        return true;
      })()`);
    } catch { /* the view is no longer mounted */ }

    if (freezeId) {
      try {
        await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: freezeId });
      } catch { /* the target already closed */ }
    }

    // The rest of the bank checks real times (retries, waits). If
    // defrost the watch ON SITE, without navigating: recharging would dismantle the
    // views that the following tests already had hydrated.
    if (VISUAL_CAPTURE) {
      try {
        await cdp.evaluate(`(() => {
          try { if (window.__ntaVisualUnfreeze) window.__ntaVisualUnfreeze(); } catch { /* no frozen clock */ }
          try {
            const frame = document.querySelector('iframe');
            if (frame && frame.contentWindow.__ntaVisualUnfreeze) frame.contentWindow.__ntaVisualUnfreeze();
          } catch { /* no frozen clock */ }
          return true;
        })()`);
      } catch { /* the bench continues with whatever it has */ }
    }
  }
}
  return { captureViewStates, captureGarageStates, capturePanelThemes };
};

module.exports.chooseVisualTarget = chooseVisualTarget;
