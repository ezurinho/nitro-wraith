'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test, summary } = require('./harness');

const TOOL = path.join(__dirname, '..', '..', 'tools', 'check-english.js');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nt-english-'));

function run(name, source) {
  const file = path.join(dir, name);
  fs.writeFileSync(file, source);
  return spawnSync(process.execPath, [TOOL, file], { encoding: 'utf8' });
}

test('a clean userscript passes the English gate', () => {
  const result = run('clean.js', 'const text = "race target";\nconst css = `/* panel layout */`;\n');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /no accented text and no Spanish/);
});

test('an accented string fails the English gate', () => {
  const result = run('accent.js', 'const label = "rápido";\n');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /accented text/);
});

test('a Spanish comment inside a template literal fails the English gate', () => {
  const result = run('template.js', 'const css = `<!-- Las vistas que no estan activas se montan al abrirlas. Asi el primer segundo solo cuesta la vista Live, no las cuatro. -->`;\n');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Spanish text/);
});

test('a Spanish JS comment fails the English gate', () => {
  const result = run('comment.js', '// dos ids alternando = dos tipadores vivos\nconst a = 1;\n');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Spanish text/);
});

test('single-word Spanish leftovers fail the English gate', () => {
  const result = run('single.js', '// sin acceso\n// almacenamiento bloqueado\n// Auto-instalacion\n// navegacion SPA\n// modo privado\n// guardar cambios\nconst a = 1;\n');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /6 finding/);
});

fs.rmSync(dir, { recursive: true, force: true });
summary('check english');
