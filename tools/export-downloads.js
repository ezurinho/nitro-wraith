'use strict';

/*
 * Copies the userscript as .txt to two places: the Downloads folder and the
 * project folder (the chat one).
 *
 *   npm run export
 *   EXPORT_DIR=... EXPORT_LOCAL_DIR=... npm run export
 *
 * Downloads keeps the usual name:
 *   NITRO WRAITH.txt
 *
 * The chat uses the short name by which the file is recognized:
 *   Nitro Type userscript.txt
 *
 * The content is the userscript byte for byte, in UTF-8, and each export
 * overwrites the file instead of leaving one copy per version. Old copies
 * with the version in the name (`...-7.41.0.txt`) delete themselves in
 * both destinations. In the chat, the old copy with the long Downloads
 * name is also removed, so there are not two .txt files of the same script.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
// A test can point at an immutable copy so a concurrent build cannot change
// the bytes between reading and exporting them.
const SCRIPT = path.resolve(process.env.EXPORT_SCRIPT || path.join(ROOT, 'nitro-wraith.user.js'));
const DOWNLOAD_NAME = 'NITRO WRAITH';
const CHAT_NAME = 'Nitro Type userscript';

// Only `...-<numbers>.txt`: a note called `...-notes.txt` stays.
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const legacyFor = (name) => new RegExp(`^${escape(name)}-\\d+(?:\\.\\d+)*\\.txt$`);

const source = fs.readFileSync(SCRIPT, 'utf8');
const version = (source.match(/@version\s+(\S+)/) || [])[1];

if (!version) {
  console.error('export: could not read @version from the userscript.');
  process.exit(1);
}

const seen = new Set();
const targets = [
  {
    label: 'Downloads',
    dir: process.env.EXPORT_DIR || path.join(os.homedir(), 'Downloads'),
    name: DOWNLOAD_NAME,
    drop: [],
  },
  {
    label: 'chat',
    dir: process.env.EXPORT_LOCAL_DIR || ROOT,
    name: CHAT_NAME,
    drop: [`${DOWNLOAD_NAME}.txt`],
  },
];

let failures = 0;

for (const item of targets) {
  const dir = path.resolve(item.dir);
  if (seen.has(dir)) continue;
  seen.add(dir);

  const file = `${item.name}.txt`;

  try {
    fs.mkdirSync(dir, { recursive: true });
    const target = path.join(dir, file);
    fs.writeFileSync(target, source, 'utf8');
    console.log(`${item.label}: ${target}`);
    console.log(`  ${Buffer.byteLength(source, 'utf8')} bytes · @version ${version}`);

    const removed = [];
    const legacy = legacyFor(item.name);
    for (const name of fs.readdirSync(dir)) {
      if (!legacy.test(name)) continue;
      fs.rmSync(path.join(dir, name), { force: true });
      removed.push(name);
    }
    for (const name of item.drop) {
      if (name === file) continue;
      const old = path.join(dir, name);
      if (!fs.existsSync(old)) continue;
      fs.rmSync(old, { force: true });
      removed.push(name);
    }
    if (removed.length) {
      console.log(`  old copies removed: ${removed.join(' · ')}`);
    }
  } catch (error) {
    failures++;
    console.error(`${item.label}: ${error.message}`);
  }
}

if (failures) {
  console.error(`export: ${failures} destination(s) failed.`);
  process.exitCode = 1;
}
