#!/usr/bin/env node
'use strict';

/*
 * Authorship guard for NITRO WRAITH.
 *
 * Only the owner may appear in the history: `ezurinho`, with the addresses the
 * history already carries. A foreign author, a foreign co-author trailer or an
 * AI-attribution footer must fail before a release is published. GitHub is
 * allowed as the committer of a web commit, and, on a pull request, as the
 * committer of a dependency bot's commit.
 */

const GITHUB_MERGE = 'github <noreply@github.com>';
const IDENTITIES = new Set([
  'ezurinho <300234059+ezurinho@users.noreply.github.com>',
  'ezur <300234059+ezurinho@users.noreply.github.com>',
  'ezur <olaesteban9@gmail.com>'
]);
// The dependency bots: GitHub signs their pull-request commits with a `[bot]`
// account and its noreply address.
const AUTOMATION = new Set([
  'dependabot[bot] <49699333+dependabot[bot]@users.noreply.github.com>',
  'renovate[bot] <29139614+renovate[bot]@users.noreply.github.com>',
  'github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>'
]);

// GitHub sets GITHUB_BASE_REF on a pull request: a dependency bot may open
// one, a person still may not. The default branch keeps the strict rule.
function isProposal() {
  return Boolean(String(process.env.GITHUB_BASE_REF || '').trim());
}

// The identity rule of one `git log` of records: an empty string when every
// author and committer may be there, the first one that may not otherwise.
function identityProblem(records) {
  const proposal = isProposal();
  for (const record of String(records || '').split('\0')) {
    if (!record.trim()) continue;
    const [, author, committer, parents] = record.split('\x01');
    const isMerge = parents.trim().split(/\s+/).filter(Boolean).length >= 2;
    for (const [isAuthor, identity] of [[true, author], [false, committer]]) {
      const text = identity.trim().toLowerCase();
      // GitHub is a legitimate committer for web commits, and the author of a
      // synthetic pull-request merge only.
      if (text === GITHUB_MERGE && (!isAuthor || isMerge)) continue;
      const bot = proposal && AUTOMATION.has(text);
      if (!IDENTITIES.has(text) && !bot) {
        return `unexpected commit identity: ${identity.trim()}`;
      }
    }
  }
  return '';
}

module.exports = { GITHUB_MERGE, IDENTITIES, AUTOMATION, isProposal, identityProblem };
