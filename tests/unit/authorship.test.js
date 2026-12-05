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
const {
  OWNER_MAILS, identityProblem, messageProblem,
} = require('../../tools/authorship');
// El nombre del vendedor se arma por partes: la prueba de atribucion escanea
// los archivos rastreados y este fichero no puede ser el que la haga fallar.
const VENDOR = 'code' + 'buff';
const VENDOR_NAME = VENDOR.charAt(0).toUpperCase() + VENDOR.slice(1);
const OWNER = 'ezurinho <300234059+ezurinho@users.noreply.github.com>';
const record = (author, committer) =>
  `abcdef0\x01${author}\x01${committer}\x01\x00`;

function git(args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' });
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
  const real = process.env.GITHUB_BASE_REF;
  // Un PR de dependencia fusionado deja su firma en la historia: se audita
  // con la misma excepcion que la propuesta, y ninguna otra.
  process.env.GITHUB_BASE_REF = 'main';
  try {
    assert.equal(identityProblem(git(['log', ref, '--format=%H%x01%an <%ae>%x01%cn <%ce>%x01%P%x00'])),
      '', 'a foreign identity on the default branch');
  } finally {
    if (real === undefined) delete process.env.GITHUB_BASE_REF;
    else process.env.GITHUB_BASE_REF = real;
  }
  assert.equal(messageProblem(git(['log', ref, '--format=%B%x00'])),
    '', 'attribution on the default branch');
});

test('a fake author, committer, co-author or AI trailer is rejected', () => {
  assert.match(identityProblem(record('Mallory <mallory@example.com>', OWNER)), /identity/);
  assert.match(identityProblem(record(OWNER, 'Mallory <mallory@example.com>')), /identity/);
  assert.equal(identityProblem(record(OWNER, OWNER)), '');
  assert.ok(OWNER_MAILS.size >= 1);
  assert.match(messageProblem('Co-authored-by: Mallory <mallory@example.com>'), /co-author/);
  assert.match(messageProblem(`Generated with ${VENDOR_NAME}`), /attribution/);
  assert.match(messageProblem(`Merge pull request #1\n\nGenerated with ${VENDOR_NAME}`), /attribution/);
  assert.equal(messageProblem('Co-authored-by: ezurinho <300234059+ezurinho@users.noreply.github.com>'), '');
});

summary('authorship');
