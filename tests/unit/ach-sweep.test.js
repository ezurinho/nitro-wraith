'use strict';

/*
 * Round 94 unit checks: achievements category sweep. The achievements list is
 * split across tabs (/achievements/winning, /achievements/nitro-addiction and
 * so on); full auto now walks every tab before it goes back to racing. The
 * helpers are pure and the DOM part runs against a tiny fake document.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const helpers = loadFragment('37-achievements.js', [
  'achievementsCategoryLinks',
  'achSweepNext',
  'achSweepLine',
  'achSweepSummary',
  'achAutoPlan',
  'achAutoLine',
], {
  CONFIG: { achievements: { gapMs: [2500, 6500], minGapMs: 2000, maxPerRun: 5 } },
  normalize: (text) => (text || '').replace(/\s+/g, ' ').trim().toLowerCase(),
});

const ROOT = path.resolve(__dirname, '..', '..');
const source = fs.readFileSync(path.join(ROOT, 'nitro-wraith.user.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

function fakeDoc(hrefs) {
  const links = hrefs.map((href) => ({ getAttribute: (name) => (name === 'href' ? href : null) }));
  return { querySelectorAll: (selector) => (selector === 'a[href]' ? links : []) };
}

test('the userscript carries the package version and the category sweep code', () => {
  const version = pkg.version.replace(/\./g, '\\.');
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.match(source, new RegExp('// @version\\s+' + version));
  assert.match(source, new RegExp("const VERSION = '" + version + "';"));
  assert.match(source, /function achievementsCategoryLinks\(/);
  assert.match(source, /function achSweepNext\(/);
  assert.match(source, /function achSweepLine\(/);
  assert.match(source, /function achSweepSummary\(/);
  assert.match(source, /const ACH_SWEEP = 'achSweep';/);
  assert.match(source, /const ACH_SWEEP_LAST = 'achSweepLast';/);
  assert.match(source, /achSweepLine\(visited\.length - 1, totalPages\)/);
  assert.match(source, /achSweepSummary\(sweptDone, achClaimsThisVisit\)/);
});

test('category links keep only same-site category tabs, in page order', () => {
  const doc = fakeDoc([
    '/achievements',
    '/achievements/winning',
    'https://www.nitrotype.com/achievements/king-of-the-race/',
    '/achievements/winning?sort=new#top',
    '/achievements/savings-earnings',
    'https://nitrotype.com/achievements/Nitro-Addiction',
    '/api/achievements/claim/id/42',
    '/achievements/winning/claims',
    'https://evil.example/achievements/winning',
    '//evil.example/achievements/winning',
    '/garage',
    '',
  ]);
  const links = helpers.achievementsCategoryLinks(doc, '/achievements');
  assert.equal(links.join(','), '/achievements/winning,/achievements/king-of-the-race,/achievements/savings-earnings,/achievements/nitro-addiction');
});

test('the current category is never listed and the cap holds', () => {
  const doc = fakeDoc(['/achievements/a', '/achievements/b', '/achievements/c', '/achievements/d', '/achievements/e']);
  assert.equal(helpers.achievementsCategoryLinks(doc, '/achievements/b').join(','), '/achievements/a,/achievements/c,/achievements/d,/achievements/e');
  assert.equal(helpers.achievementsCategoryLinks(doc, '/achievements/b', 2).join(','), '/achievements/a,/achievements/c');
  assert.equal(helpers.achievementsCategoryLinks(null, '/achievements').length, 0);
});

test('the sweep walks each unvisited tab once and then stops', () => {
  const tabs = ['/achievements/winning', '/achievements/king-of-the-race', '/achievements/savings-earnings'];
  const seen = ['/achievements'];
  const first = helpers.achSweepNext(tabs, seen, '/achievements');
  assert.equal(first, '/achievements/winning');
  seen.push(first);
  const second = helpers.achSweepNext(tabs, seen, '/achievements/winning');
  assert.equal(second, '/achievements/king-of-the-race');
  seen.push(second);
  const third = helpers.achSweepNext(tabs, seen, '/achievements/king-of-the-race');
  assert.equal(third, '/achievements/savings-earnings');
  seen.push(third);
  assert.equal(helpers.achSweepNext(tabs, seen, '/achievements/savings-earnings'), null);
});

test('the sweep never returns the page it is on and tolerates junk', () => {
  assert.equal(helpers.achSweepNext(['/achievements/winning', '/achievements/winning/'], ['/achievements'], '/achievements/winning/'), null);
  assert.equal(helpers.achSweepNext(['/achievements/winning'], [], '/achievements'), '/achievements/winning');
  assert.equal(helpers.achSweepNext(null, null, '/achievements'), null);
  assert.equal(helpers.achSweepNext(['', '/achievements'], ['/achievements'], '/achievements'), null);
  assert.equal(helpers.achSweepNext(['/achievements/winning'], [], '/achievements'), '/achievements/winning');
});

test('the sweep line names the category position', () => {
  assert.equal(helpers.achSweepLine(2, 7), 'full auto · checking category 2/7');
  assert.equal(helpers.achSweepLine(0, 0), 'full auto · checking category 1/1');
  assert.equal(helpers.achSweepLine(5, 2), 'full auto · checking category 5/5');
});

test('a category with nothing to claim still plans the return that starts the sweep', () => {
  const plan = helpers.achAutoPlan({
    enabled: true, armed: true, signedIn: true, online: true,
    onAchievements: true, racing: false, between: false, claimsThisVisit: 0,
    maxPerRun: 5, gapLeft: 0, ready: 0, nextAt: 0, now: 1000000, blocked: '',
  });
  assert.equal(plan.action, 'return');
  assert.equal(plan.reason, 'nothing left to claim');
});

test('the sweep summary counts unique categories and claims without zeros', () => {
  assert.equal(helpers.achSweepSummary(['/achievements', '/achievements/winning', '/achievements/winning/'], 2).text, 'swept 2 categories · 2 claimed');
  assert.equal(helpers.achSweepSummary(['/achievements'], 0).text, 'swept 1 category');
  assert.equal(helpers.achSweepSummary(['/achievements/winning', '/achievements/winning/'], 1).text, 'swept 1 category · 1 claimed');
  const empty = helpers.achSweepSummary([], 3);
  assert.equal(empty.text, '');
  assert.equal(empty.categories, 0);
  assert.equal(empty.claimed, 3);
  const one = helpers.achSweepSummary(['/achievements/winning', '/achievements/winning/'], 1);
  assert.equal(one.categories, 1);
  assert.equal(one.claimed, 1);
  assert.equal(helpers.achSweepSummary(null, -1).text, '');
  assert.equal(helpers.achSweepSummary(['', '/'], 0).text, '');
});

test('the full auto row names the last sweep only while waiting or returning', () => {
  const wait = { action: 'wait', reason: 'next check later' };
  assert.equal(helpers.achAutoLine(wait, 600000, 0), 'full auto · next check in 10m');
  assert.equal(helpers.achAutoLine(wait, 600000, 0, 'swept 5 categories · 2 claimed'), 'full auto · next check in 10m · swept 5 categories · 2 claimed');
  assert.equal(helpers.achAutoLine(wait, 600000, 0, '   '), 'full auto · next check in 10m');
  assert.equal(helpers.achAutoLine({ action: 'return', reason: 'nothing left to claim' }, 0, 0, 'swept 3 categories'), 'full auto · back to racing (nothing left to claim) · swept 3 categories');
  assert.equal(helpers.achAutoLine({ action: 'return', reason: 'nothing left to claim' }, 0, 0), 'full auto · back to racing (nothing left to claim)');
  // The summary never leaks onto the visit or claim lines.
  assert.equal(helpers.achAutoLine({ action: 'visit', reason: 'scheduled check' }, 0, 0, 'swept 3 categories'), 'full auto · going to collect now');
  assert.equal(helpers.achAutoLine({ action: 'claim', reason: 'reward ready' }, 0, 0, 'swept 3 categories'), 'full auto · claiming rewards');
  assert.match(source, /boxStore\.set\(ACH_SWEEP_LAST, sweepDone\.text \? sweepDone : null\)/);
  assert.match(source, /boxStore\.set\(ACH_SWEEP_LAST, null\)/);
  assert.match(source, /achAutoLine\(plan, nextAt, Date\.now\(\), sweepText\)/);
});

summary('achievements category sweep');
