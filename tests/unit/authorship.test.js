'use strict';

/*
 * El unico contribuidor del repositorio es su dueno. Esta prueba lo vigila en el
 * historial (autores y co-autores) y rechaza cualquier atribucion de una
 * herramienta o agente: la regla de AGENTS.md deja de depender de la memoria.
 *
 *   npm run test:unit
 */

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const { IDENTITIES } = require('../../tools/authorship');

const OWNER = 'ezurinho';
// Los correos salen del modulo del guardia: un cambio de cuenta se arregla en
// un solo sitio, no en dos.
const OWNER_MAILS = new Set(
  [...IDENTITIES].map((who) => who.slice(who.indexOf('<') + 1, -1)),
);
// El nombre del vendedor se arma por partes: la prueba de atribucion escanea
// los archivos rastreados y este fichero no puede ser el que la haga fallar.
const VENDOR = 'code' + 'buff';
const VENDOR_NAME = VENDOR.charAt(0).toUpperCase() + VENDOR.slice(1);
const AI = [
  new RegExp(`generated with (?:${VENDOR}|claude|chatgpt|copilot|openai|anthropic)`, 'i'),
  new RegExp(`co-authored-by:\s*(?:${VENDOR}|claude|chatgpt|copilot|openai|anthropic)`, 'i'),
  /noreply@anthropic\.com/i,
  new RegExp(VENDOR + '[.]com', 'i'),
  /\u{1F916}/u,
];

function git(args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' });
}

function assertIdentities(text) {
  for (const line of String(text || '').split('\n').filter(Boolean)) {
    const match = /^(.*?)\s*<([^>]+)>$/.exec(line.trim());
    assert.ok(match, `unreadable identity line: ${line}`);
    assert.equal(match[1].trim(), OWNER, `another author or committer: ${line.trim()}`);
    assert.ok(OWNER_MAILS.has(match[2].trim()), `another identity email: ${line.trim()}`);
  }
}

function assertBodies(text) {
  for (const line of String(text || '').split('\n')) {
    const trailer = /^\s*co-authored-by:\s*(.*?)\s*<([^>]+)>\s*$/i.exec(line);
    if (trailer) {
      assert.equal(trailer[1].trim(), OWNER, `another co-author: ${line.trim()}`);
      assert.ok(OWNER_MAILS.has(trailer[2].trim()), `another co-author email: ${line.trim()}`);
    }
    for (const pattern of AI) {
      assert.ok(!pattern.test(line), `AI attribution found: ${line.trim()}`);
    }
  }
}

// La rama por defecto se resuelve, no se asume: en el checkout de un pull
// request no hay `main` local, solo `origin/main`, y `git log main` fallaba con
// «ambiguous argument 'main'» antes de mirar nada.
function defaultBranchRef() {
  for (const ref of ['origin/main', 'main', 'origin/master', 'master']) {
    try {
      execFileSync('git', ['rev-parse', '--verify', '--quiet', ref],
        { cwd: ROOT, stdio: 'ignore' });
      return ref;
    } catch {
      // La ref no esta en este checkout: se prueba la siguiente.
    }
  }
  return '';
}

// La pagina de contribuidores de GitHub cuenta la rama por defecto, no las
// ramas viejas abandonadas: mirar esas refs pediria reescribir historia que
// nadie pidio. Se miran autores, committers y fusiones de la rama.
test('every commit on the default branch is authored and committed only by ezurinho', () => {
  const ref = defaultBranchRef();
  // Un checkout sin la rama por defecto es un fetch-depth mas corto, no una
  // propuesta: sin este fallo la guardia se volvia un no-op silencioso.
  assert.ok(ref, 'the default branch is not in this checkout: fetch it with depth 0');
  assertIdentities(git(['log', ref, '--format=%an <%ae>%n%cn <%ce>']));
  assertBodies(git(['log', ref, '--format=%B']));
});

test('a fake author, committer, co-author or AI trailer is rejected', () => {
  assert.throws(() => assertIdentities('Mallory <mallory@example.com>'));
  assert.throws(() => assertIdentities(
    `${OWNER} <300234059+ezurinho@users.noreply.github.com>\nMallory <mallory@example.com>`
  ));
  assert.throws(() => assertBodies(`Co-authored-by: ${VENDOR_NAME} <noreply@${VENDOR}.com>`));
  assert.throws(() => assertBodies(`Generated with ${VENDOR_NAME}`));
  assert.throws(() => assertBodies(`Merge pull request #1\n\nGenerated with ${VENDOR_NAME}`));
});

summary('authorship');

