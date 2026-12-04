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
const OWNER = 'ezurinho';
const OWNER_MAILS = new Set([
  '300234059+ezurinho@users.noreply.github.com',
  'ezurinho@users.noreply.github.com',
]);
const AI = [
  /generated with (?:codebuff|claude|chatgpt|copilot|openai|anthropic)/i,
  /co-authored-by:\s*(?:codebuff|claude|chatgpt|copilot|openai|anthropic)/i,
  /noreply@anthropic\.com/i,
  /codebuff\.com/i,
  /\u{1F916}/u,
];

function git(args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' });
}

function assertAuthors(text) {
  for (const line of String(text || '').split('\n').filter(Boolean)) {
    const match = /^(.*?)\s*<([^>]+)>$/.exec(line.trim());
    assert.ok(match, `unreadable author line: ${line}`);
    assert.equal(match[1].trim(), OWNER, `another author: ${line.trim()}`);
    assert.ok(OWNER_MAILS.has(match[2].trim()), `another author email: ${line.trim()}`);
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

test('every non-merge commit is authored and co-authored only by ezurinho', () => {
  assertAuthors(git(['log', '--no-merges', '--format=%an <%ae>']));
  assertBodies(git(['log', '--no-merges', '--format=%B']));
});

test('a fake author, a fake co-author or an AI trailer is rejected', () => {
  assert.throws(() => assertAuthors('Mallory <mallory@example.com>'));
  assert.throws(() => assertBodies('Co-authored-by: Codebuff <noreply@codebuff.com>'));
  assert.throws(() => assertBodies('Generated with Codebuff'));
});

summary('authorship');
