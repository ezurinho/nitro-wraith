'use strict';

/*
 * Live test mode.
 *
 * It does not launch Chrome or create a profile: it connects to the Chrome you
 * already have open with `--remote-debugging-port=9222` and to the Nitro Type
 * session that is already started. It presses `Race Now` if needed and waits
 * for the `Accuracy model` line that the userscript prints at the end of the
 * race.
 *
 *   npm run live
 *   npm run live -- --dry-run
 *   npm run live -- --inject
 *   npm run live -- --dry-run --inject
 *   LIVE_RACES=5 npm run live
 *   LIVE_TOLERANCE=2.5 npm run live
 *   CDP_PORT=9333 npm run live
 *   LIVE_TIMEOUT_MS=240000 npm run live
 *
 * `LIVE_RACES=N` chains N races and summarizes the spread of model Δ (mean,
 * standard deviation and range). Each race has to leave exactly one sample.
 * `--dry-run` validates the port, tab, session, userscript version and Race
 * Now without starting the race or writing the history. `--inject` registers
 * the userscript in the CDP session for profiles without Tampermonkey;
 * together with `--dry-run`, it reloads the garage in probe mode to check the
 * version without pressing anything.
 */

const fs = require('fs');
const http = require('http');
const path = require('path');
const { PANEL_READ } = require('./panel-read');
const { appendHistory } = require('./history');
const { formatHistory } = require('./report');

const PORT = Number(process.env.CDP_PORT || 9222);
const TIMEOUT_MS = Math.max(30000, Number(process.env.LIVE_TIMEOUT_MS || 180000));
const RACES = Math.max(1, Math.floor(Number(process.env.LIVE_RACES || 1)) || 1);
const TOLERANCE = Math.abs(Number(process.env.LIVE_TOLERANCE || 2)) || 2;
// The userscript saves a maximum of 20 samples of model Δ: when reaching the top,
// A new race enters and displaces the oldest one, it does not make the array grow.
const SAMPLE_CAP = 20;
const DRY = process.argv.includes('--dry-run') || process.env.LIVE_DRY === '1';
const INJECT = process.argv.includes('--inject') || process.env.LIVE_INJECT === '1';
const SCRIPT_PATH = path.join(__dirname, '..', '..', 'nitro-wraith.user.js');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function bail(message) {
  console.error(`\nlive: ${message}\n`);
  process.exit(2);
}

// The panel fields are already formatted text; the JSON of the report preserves
// exactly what you see, so as not to invent a tier that the card does not paint.
function seasonFromPanel(panel) {
  if (!panel || !panel.seasonTier || panel.seasonTier === '—') return null;
  return {
    name: panel.seasonName || '',
    tier: panel.seasonTier || '',
    xp: panel.seasonXp || '',
    next: panel.seasonNext || '',
    pace: panel.seasonPace || '',
    ends: panel.seasonEnds || '',
    tag: panel.seasonTag || '',
  };
}

function httpJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try { resolve(JSON.parse(data)); } catch (error) { reject(error); }
      });
    }).on('error', reject);
  });
}

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let seq = 0;
  const pending = new Map();
  const consoleLines = [];

  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);

    if (message.id && pending.has(message.id)) {
      const entry = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
      else entry.resolve(message.result);
      return;
    }

    if (message.method === 'Runtime.consoleAPICalled') {
      const text = (message.params.args || [])
        .map((arg) => (arg.value !== undefined ? String(arg.value) : (arg.description || '')))
        .join(' ');
      consoleLines.push(`[${message.params.type}] ${text}`);
    } else if (message.method === 'Runtime.exceptionThrown') {
      const details = message.params.exceptionDetails;
      consoleLines.push(`[exception] ${details.text} ${details.exception?.description || ''}`);
    }
  };

  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });

  return new Promise((resolve, reject) => {
    ws.onopen = () => resolve({
      send,
      consoleLines,
      async evaluate(expression, awaitPromise = false) {
        const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise });
        if (result.exceptionDetails) {
          throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
        }
        return result.result.value;
      },
      close() { ws.close(); },
    });
    ws.onerror = () => reject(new Error('CDP websocket failed'));
  });
}

function parseSamples(raw) {
  try {
    const list = JSON.parse(raw || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

// Official WPM results screen. It is the number that the game shows
// when finished, not the last live HUD reading (which can go a second
// late and is not the one who gets the result). If the race lives in a
// iframe, read from your document; If it is the entire page, of the top document.
const GAME_WPM_READ = `(() => {
  // In the real race the userscript lives in the top document; you only look at one
  // iframe if there is no __ntaDebug above. Before, the first iframe of the
  // page (an ad) and the results screen never appeared.
  const frame = window.__ntaDebug ? null : document.querySelector('iframe');
  const doc = frame && frame.contentDocument ? frame.contentDocument : document;
  const box = doc.querySelector('.race-results .dash-metrics');
  if (!box) return null;
  for (const item of box.querySelectorAll('.list-item')) {
    const label = item.querySelector('.tsxs');
    const value = item.querySelector('.h4');
    if (!label || !value) continue;
    if (!/^wpm$/i.test(label.textContent.trim())) continue;
    const n = parseFloat(value.textContent.replace(/[^0-9.]/g, ''));
    if (Number.isFinite(n)) return n;
  }
  return null;
})()`;

// The userscript line ends in "-> +0.0 pts." (or "-0.4 pts.").
function parseDelta(line) {
  const match = String(line || '').match(/->\s*([+-]?\d+(?:\.\d+)?)\s*pts/);
  return match ? Number(match[1]) : null;
}

function signed(value, digits = 1) {
  return `${value >= 0 ? '+' : ''}${value.toFixed(digits)}`;
}

// Sample mean and standard deviation (n-1): with two races the population
// It would come out flatter than it is.
function summarize(values) {
  const n = values.length;
  const mean = values.reduce((sum, value) => sum + value, 0) / n;
  const variance = n > 1
    ? values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (n - 1)
    : 0;

  return { n, mean, sd: Math.sqrt(variance), min: Math.min(...values), max: Math.max(...values) };
}

// The userscript publishes __ntaVersion to any window it runs on. It is read
// Also the panel in case an old version does not have the handshake.
async function scriptVersion(cdp) {
  try {
    return await cdp.evaluate(`(() => {
      const version = String(window.__ntaVersion || (window.__ntaDebug && window.__ntaDebug.version) || '').trim();
      const panel = document.getElementById('nt-autotyper-panel');
      const panelVersion = panel && panel.shadowRoot
        ? ((panel.shadowRoot.querySelector('[data-field="ver"]') || {}).textContent || '').trim()
        : '';
      return { version, panel: Boolean(panel), panelVersion };
    })()`);
  } catch {
    return null; // The document may be browsing
  }
}

async function waitForScriptVersion(cdp, ms) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const found = await scriptVersion(cdp);
    if (found && found.version) return found;
    await sleep(500);
  }
  return null;
}

(async () => {
  if (typeof WebSocket !== 'function') {
    bail(`Node 22+ is required (global WebSocket missing). Current: ${process.version}`);
  }

  let targets;
  try {
    targets = await httpJson(`http://127.0.0.1:${PORT}/json/list`);
  } catch {
    bail(`Chrome is not listening on port ${PORT}. Close Chrome and open it with --remote-debugging-port=${PORT}, with the Nitro Type session signed in.`);
  }

  const target = targets.find((item) => item.type === 'page' && /nitrotype\.com/.test(item.url));
  if (!target) {
    bail('No nitrotype.com tab. Open https://www.nitrotype.com/garage in that Chrome.');
  }

  const cdp = await connect(target.webSocketDebuggerUrl);
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');

  const who = await cdp.evaluate(`(() => {
    try {
      const raw = localStorage.getItem('persist:nt');
      if (!raw) return { ok: false, reason: 'no persist:nt in this tab' };
      const store = JSON.parse(raw);
      const user = typeof store.user === 'string' ? JSON.parse(store.user) : store.user;
      const name = user && (user.username || user.userID);
      // A guest (g0.*) also lets persist:nt; It is not a session with
      // that can be run, so it should not pass validation.
      const guest = Boolean(user && (user.loggedIn === false || /^g0\./i.test(String(name || ''))));
      return {
        ok: Boolean(name && !guest),
        guest,
        username: name,
        reason: guest ? 'the tab is a guest' : 'no user with a session',
      };
    } catch (error) {
      return { ok: false, reason: String(error) };
    }
  })()`);
  if (!who.ok) {
    const detail = who.guest
      ? `the tab is a guest (${who.username || 'Guest Racer'})`
      : who.reason;
    bail(`The tab has no valid session (${detail}). Sign in to Nitro Type in that Chrome.`);
  }
  console.log(`Nitro Type · session of ${who.username}${RACES > 1 ? ` · ${RACES} races` : ''}`);

  // The button changes text and frame: Race Now in the garage or lobby,
  // Race Again in the results, and the game paints it inside an iframe of the
  // same origin. The frames and shadow roots are explored; is discarded
  // hidden (the header has a Race Now of 0x0) and Race Again is preferred to
  // Race foot loose link. `click` separates the dry-run probe from the click.
  const raceButton = (click) => cdp.evaluate(`(() => {
    const nodes = [];
    const visit = (root, depth) => {
      if (!root || depth > 4) return;
      nodes.push(...root.querySelectorAll('button, a, [role="button"]'));
      for (const el of root.querySelectorAll('*')) {
        if (el.shadowRoot) visit(el.shadowRoot, depth + 1);
      }
      for (const frame of root.querySelectorAll('iframe')) {
        try { if (frame.contentDocument) visit(frame.contentDocument, depth + 1); } catch { /* marco ajeno */ }
      }
    };
    visit(document, 0);

    const scoreOf = (node) => {
      const text = (node.textContent || '').replace(/\\s+/g, ' ').trim().toLowerCase();
      let score = 0;
      if (text === 'race again' || text === 'play again') score = 5;
      else if (text === 'start race') score = 4;
      else if (text === 'race now') score = 3;
      else if (text === 'race') score = 2;
      else if (/race again|race now|start race/.test(text)) score = 1;
      if (!score || node.disabled) return 0;
      if (node.closest('header, nav, .header, .navbar, .site-header')) score -= 4;
      const rect = node.getBoundingClientRect();
      const view = node.ownerDocument.defaultView;
      const style = view ? view.getComputedStyle(node) : null;
      const visible = rect.width >= 2 && rect.height >= 2
        && (!style || (style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0.05));
      return visible ? score : score - 10;
    };

    let best = null;
    let bestScore = 0;
    for (const node of nodes) {
      const score = scoreOf(node);
      if (score > bestScore) { best = node; bestScore = score; }
    }

    if (!best) {
      return {
        ok: false,
        buttons: nodes.slice(0, 20).map((node) => (node.textContent || '').trim()).filter(Boolean),
      };
    }
    const text = (best.textContent || '').replace(/\\s+/g, ' ').trim();
    ${click ? 'best.click();' : ''}
    return { ok: true, text, score: bestScore };
  })()`);

  // The results screen may take a few seconds: wait for the button
  // instead of giving it up for lost at the first beat.
  const waitForRaceButton = async (click, timeoutMs = 20000) => {
    const until = Date.now() + timeoutMs;
    let last = { ok: false, buttons: [] };
    while (Date.now() < until) {
      last = await raceButton(click);
      if (last.ok) return last;
      await sleep(750);
    }
    return last;
  };

  const alreadyRacing = await cdp.evaluate(`location.pathname.includes('/race')`);

  // A dedicated profile does not have to have Tampermonkey. With --inject the
  // userscript registers in this same CDP session, which is still alive during the
  // race: new document and iframe from /race receive it on upload.
  if (INJECT) {
    const source = fs.readFileSync(SCRIPT_PATH, 'utf8');

    // In dry-run the garage is reloaded to check the version without pressing
    // Race Now: The probe disables the queue in the window above.
    if (DRY && !alreadyRacing) {
      await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__ntaDryProbe = true;' });
    }
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source });
    console.log(`Userscript injected into this session (${source.length} bytes).`);

    if (DRY && !alreadyRacing) {
      await cdp.send('Page.reload', { ignoreCache: false });
      const detected = await waitForScriptVersion(cdp, 10000);
      if (!detected) {
        bail('Injected the userscript but it did not report its version in 10 s. Check the tab console.');
      }
    }
  }

  // Dry-run: validates port, tab, session, userscript version and button, and
  // It leaves without touching anything. It does not read samples or write the CSV.
  if (DRY) {
    const bot = await waitForScriptVersion(cdp, 5000);
    if (!bot || !bot.version) {
      bail('Did not find the active userscript in the tab (is Tampermonkey up to date?). Install it in this profile or validate the project with: npm run live -- --dry-run --inject');
    }

    const version = /^v/i.test(bot.version) ? bot.version : `v${bot.version}`;
    if (bot.panelVersion) {
      const panelVersion = /^v/i.test(bot.panelVersion) ? bot.panelVersion : `v${bot.panelVersion}`;
      if (panelVersion !== version) {
        bail(`The panel shows ${bot.panelVersion} and the userscript reports ${bot.version}. Reload the tab.`);
      }
    }
    const scriptLabel = `userscript ${version}`;

    if (alreadyRacing) {
      console.log(`dry-run OK: port ${PORT} · Nitro Type tab · session ${who.username} · ${scriptLabel} · race already open.`);
    } else {
      const found = await waitForRaceButton(false, 4000);
      if (!found.ok) {
        bail(`Did not find Race Now. Visible buttons: ${found.buttons.join(' | ') || '(none)'}. Open the garage with the session signed in and the userscript active.`);
      }
      console.log(`dry-run OK: port ${PORT} · Nitro Type tab · session ${who.username} · ${scriptLabel} · button "${found.text}".`);
    }
    cdp.close();
    return;
  }

  if (alreadyRacing) {
    // /race is also the lobby and results screen: if there is a Race
    // Again visible, the previous race ended and the next one starts.
    // A "Race" released from the foot is NOT pressed: you could abandon a live race.
    const found = await waitForRaceButton(false, 1500);
    if (found.ok && /race again|play again/i.test(found.text)) {
      const clicked = await waitForRaceButton(true, 5000);
      if (!clicked.ok) {
        bail(`Did not find Race Again. Visible buttons: ${clicked.buttons.join(' | ') || '(none)'}.`);
      }
      console.log(`Clicked: ${clicked.text} (results)`);
    } else {
      console.log('A race is already open; observing it.');
    }
  } else {
    const clicked = await waitForRaceButton(true, 5000);
    if (!clicked.ok) {
      bail(`Did not find Race Now. Visible buttons: ${clicked.buttons.join(' | ') || '(none)'}. Open the garage with the session signed in and the userscript active.`);
    }
    console.log(`Clicked: ${clicked.text}`);
  }

  const before = parseSamples(await cdp.evaluate(`localStorage.getItem('autoTyperAccDeltas') || '[]'`));
  const deltas = [];
  const gameWpms = [];

  for (let race = 1; race <= RACES; race++) {
    const logStart = cdp.consoleLines.length;
    const until = Date.now() + TIMEOUT_MS;
    let sampleLines = [];

    while (Date.now() < until) {
      await sleep(1000);

      const fresh = cdp.consoleLines.slice(logStart);
      sampleLines = fresh.filter((line) => /Accuracy model/.test(line));
      if (sampleLines.length) break;

      const missing = fresh.find((line) => /Accuracy delta:/.test(line));
      if (missing) {
        bail(`Race ${race}/${RACES}: the update event has no typed/skipped/errors; model Δ cannot measure. Console: ${missing}`);
      }
    }

    if (!sampleLines.length) {
      console.log('Last console lines:');
      for (const line of cdp.consoleLines.slice(-12)) console.log(`  ${line}`);
      bail(`Race ${race}/${RACES}: no Accuracy model line arrived in ${Math.round(TIMEOUT_MS / 1000)} s. Is the bot running? Press Alt+A in the race tab.`);
    }

    const after = parseSamples(await cdp.evaluate(`localStorage.getItem('autoTyperAccDeltas') || '[]'`));
    const expected = Math.min(before.length + race, SAMPLE_CAP);
    const full = before.length >= SAMPLE_CAP;
    const delta = parseDelta(sampleLines[0]);

    console.log(`\nRace ${race}/${RACES}: ${sampleLines.length} line(s) · samples ${after.length}/${expected}${full ? ' · buffer full' : ''}`);
    for (const line of sampleLines) console.log(`  ${line}`);

    // The official result sometimes appears a few hundred more after the
    // line: it is polled for up to 2 s, without blocking the stroke.
    let gameWpm = null;
    for (let attempt = 0; attempt < 8 && gameWpm === null; attempt++) {
      if (attempt) await sleep(250);
      gameWpm = await cdp.evaluate(GAME_WPM_READ).catch(() => null);
    }
    gameWpms.push({ race, value: Number.isFinite(gameWpm) ? gameWpm : null });
    if (Number.isFinite(gameWpm)) console.log(`  game ${gameWpm} WPM`);

    // Nitro is not always spent (depends on the lesson), but it is spent
    // This line says it with the word skipped. It is printed, not required.
    const nitroLines = cdp.consoleLines.slice(logStart).filter((line) => /Nitro: skipped/.test(line));
    for (const line of nitroLines) console.log(`  ${line}`);
    if (delta !== null) deltas.push({ race, value: delta });

    if (sampleLines.length !== 1) {
      bail(`Race ${race}/${RACES}: expected exactly 1 sample and got ${sampleLines.length}.`);
    }
    if (after.length !== expected) {
      bail(`Race ${race}/${RACES}: expected ${expected} saved samples (cap ${SAMPLE_CAP}) and found ${after.length}.`);
    }

    // With the buffer full the count cannot grow: proof that the
    // sample between is that the last one in the array is the delta of this race.
    // If the array holds objects (such as the fake CDP), this part is omitted.
    const lastValue = after.length && typeof after[after.length - 1] === 'number'
      ? after[after.length - 1]
      : null;
    if (full && Number.isFinite(delta) && lastValue !== null && Math.abs(lastValue - delta) > 0.05) {
      bail(`Race ${race}/${RACES}: the buffer is full and its last sample (${lastValue}) is not from this race (${delta}).`);
    }

    if (race < RACES) {
      const clicked = await waitForRaceButton(true, 30000);
      if (!clicked.ok) {
        bail(`Race ${race}/${RACES}: did not find the next button (${clicked.buttons.join(' | ') || 'none'}).`);
      }
      console.log(`  next: ${clicked.text}`);
    }
  }

  // What the panel says about the batch, read from the frame where it lives. It's an extra:
  // If the userscript is not active, it is warned and continues, because the verification
  // What matters is the samples.
  const panel = await cdp.evaluate(PANEL_READ).catch(() => null);
  const season = seasonFromPanel(panel);

  if (panel) {
    console.log(`\nPanel ${panel.version || '(no version)'}`);
    console.log(`  races ${panel.races || '—'} · session ${panel.session || '—'} · today ${panel.dayXp || '—'}`);
    if (panel.result) console.log(`  last result ${panel.result}`);
    if (panel.delta) console.log(`  model delta ${panel.delta}`);
    if (season) {
      console.log(`  season ${season.tag || season.tier} · ${season.xp || '—'}`
        + `${season.pace ? ` · ${season.pace}` : ''}`
        + `${season.name ? ` · ${season.name}` : ''}`);
    }
  } else {
    console.log('\nPanel: not in the race frame (is the userscript active?).');
  }

  // Official WPM vs. Model. `serverWpm` (own clock) is preferred.
  // meta package, exact); then the results screen and, finally,
  // `gameWpm` (the last HUD reading, rounded to the nearest integer). It is the
  // checking that the calibrated watch is neither short nor long.
  const recentRaw = await cdp.evaluate(`(() => {
    try {
      const h = JSON.parse(localStorage.getItem('autoTyperRaceHistory') || '[]');
      return JSON.stringify(h.slice(-${RACES}));
    } catch { return '[]'; }
  })()`).catch(() => '[]');
  const recent = parseSamples(recentRaw);

  const wpmRows = recent.map((race, index) => {
    if (!race || !Number.isFinite(race.wpm)) return null;

    const served = Number(race.serverWpm);
    const results = gameWpms[index] && Number.isFinite(gameWpms[index].value) ? gameWpms[index].value : null;
    const hud = Number(race.gameWpm);
    // The row already saves the officer as `wpm`; The model goes in `modelWpm`.
    // It compares against that one so it does not compare the official value with
    // itself.
    const storedModel = Number(race.modelWpm);
    const model = Number.isFinite(storedModel) && storedModel > 0 ? storedModel : race.wpm;

    if (Number.isFinite(served) && served > 0) {
      return { race: index + 1, source: 'server', official: served, model };
    }
    if (results !== null) {
      return { race: index + 1, source: 'results', official: results, model };
    }
    if (Number.isFinite(hud) && hud > 0) {
      return { race: index + 1, source: 'hud', official: hud, model };
    }
    return null;
  }).filter(Boolean);

  if (wpmRows.length) {
    console.log('\nOfficial WPM vs model');
    for (const row of wpmRows) {
      const diff = row.model - row.official;
      console.log(`  race ${row.race}: ${row.source} ${row.official} WPM · model ${row.model} WPM`
        + ` (${diff >= 0 ? '+' : ''}${diff.toFixed(1)})`);
    }
  }

  const values = deltas.map((item) => item.value);
  const stats = values.length ? summarize(values) : null;
  const outside = deltas.filter((item) => Math.abs(item.value) > TOLERANCE);

  if (stats) {
    console.log(`\nmodel Δ: ${values.map((value) => signed(value)).join(', ')}`);
    console.log(`  mean ${signed(stats.mean, 2)} pts · sd ${stats.sd.toFixed(2)} · `
      + `range ${signed(stats.min)} .. ${signed(stats.max)} · n=${stats.n}`);

    // The band that matters: a loose sample outside ±2 pts already says that the
    // model is separating itself from the game, although the average is centered.
    if (outside.length) {
      console.log(`  WARN: ${outside.length}/${stats.n} samples outside ±${TOLERANCE} pts`
        + ` (${outside.map((item) => `race ${item.race}: ${signed(item.value)}`).join(', ')})`);
    } else {
      console.log(`  all inside ±${TOLERANCE} pts`);
    }

    if (stats.n < RACES) {
      console.log(`  warning: could only read the delta in ${stats.n}/${RACES} lines.`);
    }
  } else {
    console.log('\nmodel Δ: could not read the delta from the lines (different format?).');
  }

  // One row per pass, with the deltas already formatted: the spreadsheet sees
  // numbers and comparing sessions does not depend on reading yesterday's console.
  const saved = appendHistory({
    at: new Date().toISOString(),
    races: RACES,
    samples: values.length,
    stats,
    outside: outside.length,
    tolerance: TOLERANCE,
    user: who.username,
    version: panel ? panel.version : '',
    deltas: values,
  });
  console.log(saved
    ? `\nSaved: ${path.relative(process.cwd(), saved) || saved}`
    : '\nSaved: no (could not write the CSV)');

  console.log(RACES === 1
    ? '\nPASS: one sample for one race.'
    : `\nPASS: ${RACES} races, one sample per race.`);

  // The historical report, with the pass that was just saved: the drift
  // is seen without opening the panel or executing another command. It's an extra: if the
  // reading fails, the already measured pass is not touched.
  if (saved) {
    try {
      const reportFile = process.env.LIVE_JSON
        || path.join(path.dirname(saved), 'live-history.json');
      const history = formatHistory(fs.readFileSync(saved, 'utf8'), {
        file: path.relative(process.cwd(), saved) || saved,
        limit: 5,
        season,
        // The official WPM of these races travels to the report and its JSON; the
        // CSV doesn't save it because it's a read from this pass, not a column
        // more historical.
        wpm: wpmRows,
      });

      if (history.error) {
        console.log(`\nHistory: ${history.error}`);
      } else {
        console.log('');
        for (const line of history.lines) console.log(line);

        // The same report, readable by other scripts, is rewritten along with the
        // CSV. It is not a historical parallel: it is the photo of the last pass.
        try {
          fs.writeFileSync(reportFile, `${JSON.stringify(history.data, null, 2)}\n`);
          console.log(`Report: ${path.relative(process.cwd(), reportFile) || reportFile}`);
        } catch (error) {
          console.log(`Report: could not write it (${error.message})`);
        }
      }
    } catch {
      console.log('\nHistory: could not read it for the report.');
    }
  }

  cdp.close();
})().catch((error) => {
  console.error('\nlive error:', error.message || error);
  process.exitCode = 2;
});
