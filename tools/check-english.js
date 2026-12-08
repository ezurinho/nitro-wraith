#!/usr/bin/env node
'use strict';

/*
 * Release gate: the published userscript is English-only. Fail on any accented
 * Latin text (which is a Spanish leftover in this project) and on comments that
 * still read as Spanish sentences without accents.
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const FILE = path.join(ROOT, 'nitro-wraith.user.js');
const ACCENT = /[áéíóúÁÉÍÓÚñÑüÜ¿¡]/g;
const SPANISH = new Set([
  'al', 'algo', 'alguna', 'alguno', 'ante', 'antes', 'aunque', 'cada', 'como',
  'con', 'cuando', 'de', 'del', 'desde', 'donde', 'dos', 'el', 'ella', 'ellos',
  'entre', 'era', 'es', 'esa', 'ese', 'eso', 'esta', 'está', 'este', 'esto',
  'fue', 'hace', 'hacia', 'hasta', 'hay', 'la', 'las', 'lo', 'los', 'mas',
  'más', 'mientras', 'muy', 'otra', 'otro', 'para', 'pero', 'por', 'porque',
  'puede', 'que', 'se', 'ser', 'sin', 'sobre', 'solo', 'sólo', 'son', 'su',
  'sus', 'también', 'tiene', 'todo', 'toda', 'un', 'una', 'unas', 'uno', 'unos',
  'ya',
]);

function collectComments(text) {
  const comments = [];
  let i = 0;
  let line = 1;
  let quote = '';
  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];
    if (quote) {
      if (ch === '\\') i += 2;
      else {
        if (ch === quote) quote = '';
        if (ch === '\n') line += 1;
        i += 1;
      }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '/') {
      const start = i;
      while (i < text.length && text[i] !== '\n') i += 1;
      comments.push({ line, text: text.slice(start, i) });
      continue;
    }
    if (ch === '/' && next === '*') {
      const start = i;
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) {
        if (text[i] === '\n') line += 1;
        i += 1;
      }
      i += 2;
      comments.push({ line, text: text.slice(start, i) });
      continue;
    }
    if (ch === '\n') line += 1;
    i += 1;
  }
  return comments;
}

function spanishHits(comment) {
  const cleaned = comment.replace(/\bet al\./gi, '').replace(/\bde Jong\b/g, '');
  const words = cleaned.toLowerCase().match(/[a-záéíóúñü]+/g) || [];
  return words.filter((word) => SPANISH.has(word));
}

function main() {
  if (!fs.existsSync(FILE)) {
    console.error(`missing ${path.relative(ROOT, FILE)}; run node tools/build.js`);
    process.exit(1);
  }
  const text = fs.readFileSync(FILE, 'utf8');
  const findings = [];

  for (const match of text.matchAll(ACCENT)) {
    const line = text.slice(0, match.index).split('\n').length;
    findings.push(`${line}: accented text "${match[0]}"`);
  }

  for (const comment of collectComments(text)) {
    const hits = spanishHits(comment.text);
    if (hits.length >= 2) {
      findings.push(`${comment.line}: Spanish comment (${[...new Set(hits)].join(', ')}) ${comment.text.trim().slice(0, 100)}`);
    }
  }

  if (findings.length) {
    console.error(`English check failed: ${findings.length} finding(s) in ${path.relative(ROOT, FILE)}`);
    for (const finding of findings.slice(0, 40)) console.error(`  ${finding}`);
    if (findings.length > 40) console.error(`  ... ${findings.length - 40} more`);
    process.exit(1);
  }
  console.log(`English check: ${path.basename(FILE)} has no accented text and no Spanish comments.`);
}

main();
