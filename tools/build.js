#!/usr/bin/env node
'use strict';

/*
 * The installable artifact is one userscript. The source is split into ordered
 * fragments so the 20k-line file can be worked on without shipping extra files
 * to Tampermonkey.
 *
 * This is intentionally a concatenator, not a module loader: every fragment
 * shares the same IIFE lexical scope, exactly like the old single file. Keep
 * the order in MODULES; dependencies are lexical and order-sensitive.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT = path.join(ROOT, 'nitro-wraith.user.js');
const META = path.join(ROOT, 'nitro-wraith.meta.js');
const SUMS = path.join(ROOT, 'SHA256SUMS.txt');

const MODULES = [
  '00-header.js',
  '10-config.js',
  '20-utils.js',
  '24-pace.js',
  '30-profile.js',
  '32-history.js',
  '33-history-csv.js',
  '34-history-chart.js',
  '35-calendar.js',
  '36-queue-policy.js',
  '37-achievements.js',
  '40-dom.js',
  '50-state.js',
  '60-pacing.js',
  '70-session.js',
  '72-results.js',
  '78-panel-afk.js',
  '74-panel-dom.js',
  '75-panel-config.js',
  '76-panel-accuracy.js',
  '77-panel-challenges.js',
  '79-panel-css.js',
  '80-panel.js',
  '80a0-panel-refs.js',
  '80a0-panel-actions.js',
  '80a1-panel-create.js',
  '80a2-panel-state.js',
  '80b1-panel-season.js',
  '80b2-panel-live.js',
  '80b3-panel-league.js',
  '80c0-panel-limits.js',
  '80c1-panel-update.js',
  '80c2-panel-xp.js',
  '80c3-panel-tail.js',
  '80d-panel-history.js',
  '81-panel-theme.js',
  '82-panel-rail.js',
  '83-panel-html.js',
  '85-queue-helpers.js',
  '86-queue-page.js',
  '89-queue-garage-html.js',
  '90-queue.js',
  '95-stickers.js',
  '96-guard.js',
  '97-boot.js',
];

function normalize(text) {
  // Windows puede guardar los fragmentos o el checkout en CRLF. El artefacto se
  // publica con LF y la comprobacion compara contenido, no finales de linea.
  return text.replace(/\r\n?/g, '\n');
}

function readModule(name) {
  return normalize(fs.readFileSync(path.join(ROOT, 'src', name), 'utf8'));
}

// `next.length` is the number of UTF-16 code units, not bytes: the bundle has
// accented Spanish in the comments, so the two differ by about a kilobyte.
function byteLength(text) {
  return Buffer.byteLength(text, 'utf8');
}

function bundle() {
  return MODULES.map(readModule).join('');
}

function metaHeader(text) {
  const end = text.indexOf('// ==/UserScript==');
  if (end < 0) throw new Error('src/00-header.js has no UserScript header.');
  const lineEnd = text.indexOf('\n', end);
  if (lineEnd < 0) return text.slice(0, end + '// ==/UserScript=='.length) + '\n';
  return text.slice(0, lineEnd + 1);
}

// LF checksum list for the two release files. The update check reads this
// file at the release tag when the release API has no asset digest.
function sumsFor(userText, metaText) {
  const hash = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
  return `${hash(userText)} *nitro-wraith.user.js\n${hash(metaText)} *nitro-wraith.meta.js\n`;
}

function write() {
  const next = bundle();
  const meta = metaHeader(next);
  const raw = fs.existsSync(SCRIPT) ? fs.readFileSync(SCRIPT, 'utf8') : '';
  const rawMeta = fs.existsSync(META) ? fs.readFileSync(META, 'utf8') : '';
  const rawSums = fs.existsSync(SUMS) ? fs.readFileSync(SUMS, 'utf8') : '';
  const old = normalize(raw);
  const oldMeta = normalize(rawMeta);
  const oldSums = normalize(rawSums);
  const sums = sumsFor(next, meta);

  // Solo se reescribe cuando cambia el CONTENIDO. Los finales de linea son
  // cosa de .gitattributes (`*.js text eol=lf`), que ya deja el checkout en LF
  // en cualquier plataforma: reescribir por una diferencia de CRLF/LF movia el
  // archivo bajo los pies de quien lo estuviera leyendo, que es lo que hacia
  // fallar la comprobacion de artefactos estables del harness.
  if (next !== old) fs.writeFileSync(SCRIPT, next);
  if (meta !== oldMeta) fs.writeFileSync(META, meta);
  if (sums !== oldSums) fs.writeFileSync(SUMS, sums);
  console.log(`built ${MODULES.length} modules -> ${path.basename(SCRIPT)} (${byteLength(next)} bytes)`);
}

function check() {
  const next = bundle();
  const meta = metaHeader(next);
  const old = fs.existsSync(SCRIPT) ? normalize(fs.readFileSync(SCRIPT, 'utf8')) : '';
  const oldMeta = fs.existsSync(META) ? normalize(fs.readFileSync(META, 'utf8')) : '';
  const oldSums = fs.existsSync(SUMS) ? normalize(fs.readFileSync(SUMS, 'utf8')) : '';
  const sums = sumsFor(next, meta);

  if (next !== old) {
    throw new Error('nitro-wraith.user.js is stale; run npm run build.');
  }
  if (meta !== oldMeta) {
    throw new Error('nitro-wraith.meta.js is stale; run npm run build.');
  }
  if (sums !== oldSums) {
    throw new Error('SHA256SUMS.txt is stale; run npm run build.');
  }
  console.log(`build is in sync (${MODULES.length} modules, ${byteLength(next)} bytes)`);
}

try {
  if (process.argv[2] === '--check') check();
  else write();
} catch (error) {
  console.error(`build: ${error.message}`);
  process.exit(1);
}
