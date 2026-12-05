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
// The account addresses of the history, shared with the tests.
const OWNER_MAILS = new Set(
  [...IDENTITIES].map((who) => who.slice(who.indexOf('<') + 1, -1)),
);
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

// The co-author and footer rule of a commit message: an empty string when the
// message may be there, the offending line otherwise. The vendor name is built
// from parts so this file does not match its own scan.
const VENDOR = 'code' + 'buff';
const AI = [
  new RegExp(`generated with (?:${VENDOR}|claude|chatgpt|copilot|openai|anthropic)`, 'i'),
  new RegExp(`co-authored-by:[^\n]*(?:${VENDOR}|claude|chatgpt|copilot|openai|anthropic)`, 'i'),
  /noreply@anthropic\.com/i,
  new RegExp(VENDOR + '[.]com', 'i'),
  /\u{1F916}/u,
];

function messageProblem(body) {
  for (const line of String(body || '').split('\n')) {
    const trailer = /^\s*co-authored-by:\s*(.*?)\s*<([^>]+)>\s*$/i.exec(line);
    if (trailer) {
      if (trailer[1].trim().toLowerCase() !== 'ezurinho' ||
          !OWNER_MAILS.has(trailer[2].trim().toLowerCase())) {
        return `unexpected co-author: ${line.trim()}`;
      }
    }
    for (const pattern of AI) {
      if (pattern.test(line)) return `AI attribution found: ${line.trim()}`;
    }
  }
  return '';
}

module.exports = {
  GITHUB_MERGE, IDENTITIES, AUTOMATION, OWNER_MAILS, isProposal, identityProblem, messageProblem,
};
