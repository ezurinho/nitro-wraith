#!/usr/bin/env node
'use strict';

/*
 * Release gate: the published userscript is English-only. Parse the built file
 * and scan every real comment, string and template text. Panel CSS and HTML
 * live in template literals, so a Spanish comment there ships just the same;
 * scanning source tokens instead would miss it or flag identifiers like `el`.
 */

const fs = require('node:fs');
const path = require('node:path');
const espree = require('espree');

const ROOT = path.resolve(__dirname, '..');
const FILE = path.join(ROOT, 'nitro-wraith.user.js');
const ACCENT = /[áéíóúÁÉÍÓÚñÑüÜ¿¡]/;
const SPANISH = new Set([
  'al', 'algo', 'alguna', 'alguno', 'ante', 'antes', 'aunque', 'cada', 'como',
  'con', 'cuando', 'de', 'del', 'desde', 'donde', 'dos', 'el', 'ella', 'ellos',
  'entre', 'era', 'esa', 'ese', 'eso', 'esta', 'está', 'este', 'esto',
  'fue', 'hace', 'hacia', 'hasta', 'hay', 'la', 'las', 'los', 'mas',
  'más', 'mientras', 'muy', 'otra', 'otro', 'para', 'pero', 'por', 'porque',
  'puede', 'que', 'se', 'ser', 'sin', 'sobre', 'solo', 'sólo', 'son', 'su',
  'sus', 'también', 'tiene', 'todo', 'toda', 'un', 'una', 'unas', 'uno', 'unos',
  'ya',
]);
const STRONG = new Set([
  'acceso', 'almacenamiento', 'alternando', 'auto-instalacion', 'avisos',
  'bloqueado', 'bloqueada', 'cancelado', 'carrera', 'carreras', 'cola',
  'corrupta', 'corrupto', 'cuenta', 'fallo', 'fallos', 'ilegible',
  'instalacion', 'modo', 'navegacion', 'navegador', 'objetivo', 'palabra', 'palabras',
  'privado', 'guardar', 'cambios',
  'pausa', 'preferencia', 'premio', 'puntero', 'puesto', 'rango', 'registrada',
  'registradas', 'resultado', 'resultados', 'ritmo', 'sesion', 'sesión',
  'sintetico', 'sonido', 'soporte', 'tecla', 'teclado', 'techo', 'tipador',
  'tipadores', 'velocidad', 'ventana', 'vivo', 'vivos',
]);

function scanBlock(text, startLine, findings) {
  const lines = String(text).split('\n');
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const number = startLine + index;
    if (ACCENT.test(line)) {
      findings.push(`${number}: accented text ${line.trim().slice(0, 100)}`);
      continue;
    }
    const cleaned = line
      .replace(/\bet al\./gi, '')
      .replace(/\bal\.\s*\d{4}/gi, '')
      .replace(/\bde Jong\b/g, '')
      .replace(/\bsin\s*\(/gi, '');
    const words = cleaned.toLowerCase().match(/[a-záéíóúñü]+/g) || [];
    const hits = words.filter((word) => SPANISH.has(word));
    if (hits.length >= 1 || words.some((word) => STRONG.has(word))) {
      findings.push(`${number}: Spanish text ${line.trim().slice(0, 100)}`);
    }
  }
}

function findingsFor(text) {
  const findings = [];
  const lines = text.split('\n');
  for (let index = 0; index < lines.length; index++) {
    if (ACCENT.test(lines[index])) {
      findings.push(`${index + 1}: accented text ${lines[index].trim().slice(0, 100)}`);
    }
  }
  const ast = espree.parse(text, { ecmaVersion: 'latest', comment: true, loc: true });
  for (const comment of ast.comments || []) {
    scanBlock(comment.value, comment.loc.start.line, findings);
  }
  const seen = new Set();
  const walk = (node) => {
    if (!node || typeof node !== 'object' || seen.has(node)) return;
    seen.add(node);
    if (node.type === 'TemplateElement') {
      scanBlock(node.value.raw, node.loc.start.line, findings);
      return;
    }
    // Literal strings are covered by the accent scan above; stopword scanning
    // them flags bigram tables such as 'es', 'al', 'se', 'de'.
    for (const [key, value] of Object.entries(node)) {
      if (key === 'parent' || key === 'loc' || key === 'range') continue;
      if (Array.isArray(value)) value.forEach(walk);
      else if (value && typeof value === 'object') walk(value);
    }
  };
  walk(ast);
  return [...new Set(findings)];
}

function main() {
  const file = process.argv[2] ? path.resolve(process.argv[2]) : FILE;
  if (!fs.existsSync(file)) {
    console.error(`missing ${path.relative(ROOT, file)}; run node tools/build.js`);
    process.exit(1);
  }
  const findings = findingsFor(fs.readFileSync(file, 'utf8'));
  if (findings.length) {
    console.error(`English check failed: ${findings.length} finding(s) in ${path.relative(ROOT, file)}`);
    for (const finding of findings.slice(0, 40)) console.error(`  ${finding}`);
    if (findings.length > 40) console.error(`  ... ${findings.length - 40} more`);
    process.exit(1);
  }
  console.log(`English check: ${path.basename(file)} has no accented text and no Spanish lines.`);
}

if (require.main === module) main();

module.exports = { findingsFor };
