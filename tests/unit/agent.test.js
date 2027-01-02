'use strict';

// Round 8.69.0: the repo agent. The pure core is src/agent.js (built into the
// userscript and loaded by tools/agent-cli.mjs). These checks prove the
// learning contract (Laplace rate shrunk by kind confidence, recency that
// fades by age, confidence-weighted scope, streak, time-aware failure-streak
// cut and win-streak boost, stale-kind exploration bonus, cooldown backoff,
// stale block pruning, confidence, win streak, status trend and learned rate),
// the Node checks and actions on a temp copy of the repo (including
// gitignore_guard, fix_gitignore, tool_checks, add_tool_checks, test_checks,
// add_test_checks, lock_meta, sync_lock_meta, suites_doc and fix_suites_doc),
// the CLI commands, the browser adapter, the short viewport CSS and the
// shipped panel line.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const core = require('../../src/agent.js');
const build = require('../../tools/build.js');
const readmeTool = require('../../tools/readme.js');
const CLI = path.join(ROOT, 'tools', 'agent-cli.mjs');
const DOT = '\u00b7';
const source = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n?/g, '\n');
const pkg = JSON.parse(source('package.json'));
const VERSION = pkg.version;

/* ---------------- core tests ---------------- */

function fakeAgent(options) {
  const opts = options || {};
  let memory = opts.memory || core.emptyMemory();
  const writes = [];
  const actions = opts.actions || {
    good: () => ({ ok: true, changed: true, detail: 'fixed' }),
    bad: () => ({ ok: false, changed: false, detail: 'nope' }),
  };
  const agent = core.createAgent({
    now: () => opts.now || '2026-12-29T20:00:00.000Z',
    readMemory: () => (opts.nullMemory ? null : memory),
    writeMemory: (mem) => { memory = mem; writes.push(mem); },
    observe: () => opts.observation || {
      version: VERSION,
      checks: [],
      errors: [],
      tests: { total: 1, passed: 1, failed: 0, skipped: 0, command: 'fake' },
      timestamp: '2026-12-29T20:00:00.000Z',
    },
    rules: opts.rules || [],
    actions: actions,
  });
  return { agent, writes, getMemory: () => memory, setMemory: (m) => { memory = m; } };
}

test('core: initial rate is 0.5 and candidate scores use it', () => {
  const mem = core.emptyMemory();
  assert.equal(core.rate('anything', mem), 0.5, 'a new kind starts at 0.5');
  const rules = [
    () => ({ kind: 'a', context: 'c', title: 'do a', reason: 'r', base: 0.8, expected: 'e' }),
    () => ({ kind: 'b', context: 'c', title: 'do b', reason: 'r', base: 0.6, expected: 'e' }),
  ];
  const { agent } = fakeAgent({ rules, memory: mem });
  const list = agent.decide({ checks: [] });
  assert.equal(list.length, 2);
  assert.deepEqual(Object.keys(list[0]).sort(), ['base', 'context', 'expected', 'id', 'kind', 'reason', 'score', 'title']);
  assert.equal(list[0].kind, 'a');
  assert.equal(list[0].score, 0.8 * (0.25 + 0.75 * 0.5 + core.EXPLORE_BONUS), 'score uses the 0.5 prior and the exploration bonus');
  assert.equal(list[1].score, 0.6 * (0.25 + 0.75 * 0.5 + core.EXPLORE_BONUS));
  assert.equal(list[0].id, 'a:c');
  assert.equal(list[0].context, 'c');
  assert.equal(list[0].expected, 'e');
});

test('core: wins raise the rate and the score and change the chosen action', () => {
  let mem = core.emptyMemory();
  const cand = { kind: 'fix', context: 'repo', score: 0.4 };
  for (let i = 0; i < 3; i += 1) {
    mem = core.applyOutcome(mem, cand, { ok: true, detail: 'fixed' }, '2026-12-29T20:0' + i + ':00.000Z');
  }
  assert.equal(mem.stats.fix.wins, 3);
  assert.equal(mem.stats.fix.tries, 3);
  assert.equal(core.rate('fix', mem), 4 / 5, 'three wins move the rate to 0.8');
  assert.ok(core.score(0.6, core.rate('fix', mem)) > core.score(0.6, 0.5), 'the score rises with the rate');
  const slowCand = { kind: 'slow', context: 'c', score: 0.4 };
  for (let i = 0; i < 3; i += 1) {
    mem = core.applyOutcome(mem, slowCand, { ok: true, detail: 'fixed' }, '2026-12-29T20:1' + i + ':00.000Z');
  }

  const rules = [
    (obs) => (obs.slow ? { kind: 'slow', context: 'c', title: 'slow', reason: 'r', base: 0.6, expected: 'e' } : null),
    (obs) => (obs.fast ? { kind: 'fast', context: 'c', title: 'fast', reason: 'r', base: 0.6, expected: 'e' } : null),
  ];
  const tie = core.rankCandidates({ slow: true, fast: true }, core.emptyMemory(), rules);
  assert.equal(tie[0].kind, 'fast', 'with equal scores the kind name breaks the tie');
  assert.equal(tie[0].score, tie[1].score, 'both start at the same score');
  const learned = core.rankCandidates({ slow: true, fast: true }, mem, rules);
  assert.equal(learned[0].kind, 'slow', 'the learned kind wins');
  assert.ok(learned[0].score > tie[0].score, 'the chosen score is higher after wins');
});

test('core: two failures of the same kind and context block it and a success clears it', () => {
  const cand = { kind: 'bad', context: 'repo', score: 0.9 };
  let mem = core.emptyMemory();
  mem = core.applyOutcome(mem, cand, { ok: false, detail: 'one' }, '2026-12-29T20:00:00.000Z');
  assert.equal(mem.blocked.length, 0, 'one failure does not block');
  mem = core.applyOutcome(mem, cand, { ok: false, detail: 'two' }, '2026-12-29T20:01:00.000Z');
  assert.equal(mem.blocked.length, 1, 'two failures in a row block the action');
  assert.equal(mem.blocked[0].kind, 'bad');
  assert.equal(mem.blocked[0].context, 'repo');
  assert.equal(mem.blocked[0].failures, 2);
  assert.equal(core.isBlocked('bad', 'repo', mem), true);
  assert.equal(core.isBlocked('bad', 'other', mem), false, 'another scope is not blocked');

  const rules = [
    () => ({ kind: 'bad', context: 'repo', title: 'bad action', reason: 'r', base: 0.95, expected: 'e' }),
    () => ({ kind: 'good', context: 'repo', title: 'good action', reason: 'r', base: 0.5, expected: 'e' }),
  ];
  const fake = fakeAgent({ rules, memory: mem, nullMemory: false });
  const report = fake.agent.run_cycle();
  assert.equal(report.candidates[0].kind, 'bad', 'the blocked action still ranks first');
  assert.equal(report.chosen.kind, 'good', 'run_cycle skips the blocked candidate');
  assert.equal(report.result.ok, true);
  assert.equal(report.memory.blocked.length, 1);
  assert.equal(report.report_line, 'agent: good action ' + DOT + ' hit rate 33% (1/3) ' + DOT + ' 1 blocked');

  const cleared = core.applyOutcome(mem, cand, { ok: true, detail: 'fixed' }, '2026-12-29T20:02:00.000Z');
  assert.equal(cleared.blocked.length, 0, 'a success clears the block');
  assert.equal(cleared.stats.bad.wins, 1);
  assert.equal(cleared.stats.bad.losses, 2);
  assert.equal(cleared.stats.bad.tries, 3);
  assert.equal(core.rate('bad', cleared), 2 / 5);
});

test('core: failure streak resets after a success in the history', () => {
  const cand = { kind: 'flaky', context: 'repo', score: 0.5 };
  let mem = core.emptyMemory();
  mem = core.applyOutcome(mem, cand, { ok: false, detail: 'f1' }, '2026-12-29T20:00:00.000Z');
  mem = core.applyOutcome(mem, cand, { ok: true, detail: 'w1' }, '2026-12-29T20:01:00.000Z');
  mem = core.applyOutcome(mem, cand, { ok: false, detail: 'f2' }, '2026-12-29T20:02:00.000Z');
  assert.equal(mem.blocked.length, 0, 'a win between two losses breaks the streak');
  assert.equal(core.failureStreak(mem.history, 'flaky', 'repo'), 1);
});

test('core: recent rate reacts faster than the all-time Laplace rate', () => {
  const cand = { kind: 'flip', context: 'repo', score: 0.5 };
  let mem = core.emptyMemory();
  for (let i = 0; i < 2; i += 1) mem = core.applyOutcome(mem, cand, { ok: false, detail: 'f' + i }, '2026-12-29T20:0' + i + ':00.000Z');
  for (let i = 2; i < 4; i += 1) mem = core.applyOutcome(mem, cand, { ok: true, detail: 'w' + i }, '2026-12-29T20:0' + i + ':00.000Z');
  assert.equal(core.rate('flip', mem), 3 / 6, 'two losses then two wins stay at 0.5 on the all-time rate');
  assert.ok(core.recentRate('flip', mem) > 0.5, 'the recent rate follows the newest wins');
  assert.ok(core.learnedRate('flip', 'repo', mem) > core.rate('flip', mem), 'the blended rate lifts after the wins');
  let back = core.emptyMemory();
  for (let i = 0; i < 2; i += 1) back = core.applyOutcome(back, cand, { ok: true, detail: 'w' + i }, '2026-12-29T20:0' + i + ':00.000Z');
  for (let i = 2; i < 4; i += 1) back = core.applyOutcome(back, cand, { ok: false, detail: 'f' + i }, '2026-12-29T20:0' + i + ':00.000Z');
  assert.equal(core.rate('flip', back), 3 / 6, 'two wins then two losses also stay at 0.5 on the all-time rate');
  assert.ok(core.recentRate('flip', back) < 0.5, 'the recent rate follows the newest losses');
  assert.ok(core.learnedRate('flip', 'repo', back) < core.rate('flip', back), 'the blended rate drops after the losses');
  assert.equal(core.recentRate('unknown', core.emptyMemory()), 0.5, 'an unknown kind still uses the 0.5 prior');
  assert.equal(core.RECENCY_DECAY, 0.75);
});

test('core: context-aware rates score the scope that has worked higher', () => {
  let mem = core.emptyMemory();
  mem = core.applyOutcome(mem, { kind: 'fix', context: 'a', score: 0.5 }, { ok: true, detail: 'ok' }, '2026-12-29T20:00:00.000Z');
  mem = core.applyOutcome(mem, { kind: 'fix', context: 'a', score: 0.5 }, { ok: true, detail: 'ok' }, '2026-12-29T20:01:00.000Z');
  mem = core.applyOutcome(mem, { kind: 'fix', context: 'b', score: 0.5 }, { ok: false, detail: 'no' }, '2026-12-29T20:02:00.000Z');
  assert.equal(core.rate('fix', mem), 3 / 5, 'the kind rate pools both scopes');
  assert.equal(core.contextRate('fix', 'a', mem), 3 / 4, 'scope a has two wins');
  assert.equal(core.contextRate('fix', 'b', mem), 1 / 3, 'scope b has one loss');
  assert.equal(core.contextRate('fix', 'c', mem), null, 'a scope with no rows has no rate yet');
  assert.equal(core.recentContextRate('fix', 'c', mem), null, 'a scope with no rows has no recent rate either');
  assert.equal(core.scopedRate('fix', 'c', mem), null, 'a scope with no rows has no blended rate');
  const rules = [
    () => ({ kind: 'fix', context: 'a', title: 'fix a', reason: 'r', base: 0.8, expected: 'e' }),
    () => ({ kind: 'fix', context: 'b', title: 'fix b', reason: 'r', base: 0.8, expected: 'e' }),
    () => ({ kind: 'fix', context: 'c', title: 'fix c', reason: 'r', base: 0.8, expected: 'e' }),
  ];
  const list = core.rankCandidates({ checks: [] }, mem, rules);
  assert.equal(list[0].context, 'a', 'the scope that worked ranks first');
  assert.equal(list[1].context, 'c', 'a new scope keeps the kind blend');
  assert.equal(list[2].context, 'b', 'the scope that failed ranks last');
  assert.ok(list[0].score > list[1].score && list[1].score > list[2].score);
});

test('core: the scope rate follows recent outcomes inside that scope', () => {
  const cand = (context) => ({ kind: 'fix', context: context, score: 0.5 });
  let recovered = core.emptyMemory();
  for (let i = 0; i < 2; i += 1) recovered = core.applyOutcome(recovered, cand('a'), { ok: false, detail: 'f' + i }, '2026-12-29T20:0' + i + ':00.000Z');
  for (let i = 2; i < 4; i += 1) recovered = core.applyOutcome(recovered, cand('a'), { ok: true, detail: 'w' + i }, '2026-12-29T20:0' + i + ':00.000Z');
  assert.equal(core.contextRate('fix', 'a', recovered), 3 / 6, 'the all-time scope rate stays at 0.5 after two losses and two wins');
  assert.ok(core.recentContextRate('fix', 'a', recovered) > 0.5, 'the recent scope rate follows the newest wins');
  assert.ok(core.scopedRate('fix', 'a', recovered) > core.contextRate('fix', 'a', recovered), 'the blended scope rate lifts after the recovery');
  assert.ok(core.learnedRate('fix', 'a', recovered) > core.rate('fix', recovered), 'the learned rate rises above the all-time rate');
  let broken = core.emptyMemory();
  for (let i = 0; i < 2; i += 1) broken = core.applyOutcome(broken, cand('b'), { ok: true, detail: 'w' + i }, '2026-12-29T20:0' + i + ':00.000Z');
  for (let i = 2; i < 4; i += 1) broken = core.applyOutcome(broken, cand('b'), { ok: false, detail: 'f' + i }, '2026-12-29T20:0' + i + ':00.000Z');
  assert.equal(core.contextRate('fix', 'b', broken), 3 / 6);
  assert.ok(core.recentContextRate('fix', 'b', broken) < 0.5, 'the recent scope rate follows the newest losses');
  assert.ok(core.scopedRate('fix', 'b', broken) < core.contextRate('fix', 'b', broken), 'the blended scope rate drops after the losses');
  assert.ok(core.learnedRate('fix', 'b', broken) < core.rate('fix', broken), 'the learned rate drops below the all-time rate');
});

test('core: an old scope weight fades toward the kind rate', () => {
  const at = '2026-12-01T00:00:00.000Z';
  const month = Date.parse(at) + 30 * 24 * 60 * 60 * 1000;
  let mem = core.emptyMemory();
  for (let i = 0; i < 6; i += 1) mem = core.applyOutcome(mem, { kind: 'fix', context: 'old', score: 0.5 }, { ok: true, detail: 'w' + i }, at);
  const fresh = core.learnedRate('fix', 'old', mem, Date.parse(at));
  const later = core.learnedRate('fix', 'old', mem, month);
  const kindPart = core.learnedRate('fix', 'other', mem, month);
  assert.ok(fresh > later, 'the scope rate fades with age');
  assert.ok(later > kindPart, 'the fresh scope still carries some weight');
  assert.ok(Math.abs(later - kindPart) < Math.abs(fresh - kindPart), 'a month later the kind rate leads again');
});

test('core: old history fades toward the prior with a 7 day half-life', () => {
  const at = '2026-12-01T00:00:00.000Z';
  const week = Date.parse(at) + 7 * 24 * 60 * 60 * 1000;
  const month = Date.parse(at) + 30 * 24 * 60 * 60 * 1000;
  let mem = core.emptyMemory();
  for (let i = 0; i < 4; i += 1) mem = core.applyOutcome(mem, { kind: 'old', context: 'repo', score: 0.5 }, { ok: true, detail: 'w' + i }, at);
  assert.equal(core.RECENCY_HALF_LIFE_MS, 7 * 24 * 60 * 60 * 1000);
  assert.equal(core.ageWeight(at, Date.parse(at)), 1);
  assert.equal(core.ageWeight(at, week), 0.5);
  assert.equal(core.ageWeight('', Date.parse(at)), 1, 'a row without a time keeps its full weight');
  const fresh = core.recentRate('old', mem, null, Date.parse(at));
  const weekLater = core.recentRate('old', mem, null, week);
  const monthLater = core.recentRate('old', mem, null, month);
  assert.equal(core.recentRate('old', mem), fresh, 'without a clock the row order alone sets the weight');
  assert.ok(fresh > weekLater && weekLater > monthLater, 'the recent rate drops as the rows age');
  assert.ok(monthLater > 0.5 && monthLater < fresh, 'old rows fade toward the 0.5 prior');
  const learnedFresh = core.learnedRate('old', 'repo', mem, Date.parse(at));
  const learnedLater = core.learnedRate('old', 'repo', mem, month);
  assert.ok(learnedFresh > learnedLater, 'the learned rate also fades with age');
  const rules = [() => ({ kind: 'old', context: 'repo', title: 'old action', reason: 'r', base: 0.8, expected: 'e' })];
  const listFresh = fakeAgent({ rules, memory: mem, now: at }).agent.decide({ checks: [] });
  const listLater = fakeAgent({ rules, memory: mem, now: new Date(week).toISOString() }).agent.decide({ checks: [] });
  assert.ok(listFresh[0].score > listLater[0].score, 'decide passes the clock to the score');
});

test('core: the kind rate shrinks toward 0.5 while the kind has few tries', () => {
  const mem = core.emptyMemory();
  assert.equal(core.kindTries('fix', mem), 0);
  assert.equal(core.shrinkRate(0.8, 0), 0.5, 'no tries leaves the 0.5 prior');
  assert.equal(core.shrinkRate(0.8, 4), 0.5 + 0.3 * 0.5);
  assert.ok(core.shrinkRate(0.8, 12) > core.shrinkRate(0.8, 1), 'more tries keep more of the rate');
  assert.equal(core.shrinkRate(0.5, 7), 0.5, 'a rate at the prior stays at the prior');
  const oneWin = core.applyOutcome(mem, { kind: 'fix', context: 'repo', score: 0.5 }, { ok: true, detail: 'w' }, '2026-12-29T20:00:00.000Z');
  assert.equal(core.kindTries('fix', oneWin), 1);
  let many = mem;
  for (let i = 0; i < 12; i += 1) many = core.applyOutcome(many, { kind: 'fix', context: 'repo', score: 0.5 }, { ok: true, detail: 'w' + i }, '2026-12-29T20:0' + (i % 10) + ':00.000Z');
  const learnedOne = core.learnedRate('fix', 'repo', oneWin);
  const learnedMany = core.learnedRate('fix', 'repo', many);
  assert.ok(learnedOne < 0.6, 'one win moves the score only a little');
  assert.ok(learnedMany > learnedOne + 0.15, 'a long win history keeps its higher rate');
  assert.ok(core.learnedRate('fresh', 'repo', many) === 0.5, 'a kind with no tries keeps the 0.5 prior');
});

test('core: the scope rate counts more as the scope gains tries', () => {
  let mem = core.emptyMemory();
  for (let i = 0; i < 6; i += 1) {
    mem = core.applyOutcome(mem, { kind: 'fix', context: 'ok', score: 0.5 }, { ok: true, detail: 'ok' + i }, '2026-12-29T20:0' + i + ':00.000Z');
  }
  const kindPart = core.learnedRate('fix', 'new', mem);
  assert.equal(core.contextTries('fix', 'new', mem), 0);
  assert.equal(core.contextTries('fix', 'ok', mem), 6);
  assert.equal(core.scopeWeight(0), 0);
  assert.equal(core.scopeWeight(1), 1 / 5);
  assert.equal(core.scopeWeight(4), 4 / 8);
  assert.equal(core.scopeWeight(12), 12 / 16);
  assert.equal(core.scopeWeight(4, 0), 0, 'a fully stale scope stops counting');
  assert.equal(core.scopeWeight(4, 0.5), 0.25, 'an old scope counts half');
  const oneLoss = core.applyOutcome(mem, { kind: 'fix', context: 'one', score: 0.5 }, { ok: false, detail: 'loss' }, '2026-12-29T20:10:00.000Z');
  const kindPartOne = core.learnedRate('fix', 'new', oneLoss);
  const one = core.learnedRate('fix', 'one', oneLoss);
  const scopedOne = core.scopedRate('fix', 'one', oneLoss);
  const fullBlend = 0.5 * kindPartOne + 0.5 * scopedOne;
  assert.ok(one < kindPartOne, 'one loss lowers the score a little');
  assert.ok(Math.abs(one - kindPartOne) < Math.abs(fullBlend - kindPartOne), 'one scope row counts less than a full half blend');
  let fourLosses = oneLoss;
  for (let i = 1; i < 4; i += 1) {
    fourLosses = core.applyOutcome(fourLosses, { kind: 'fix', context: 'one', score: 0.5 }, { ok: false, detail: 'loss' + i }, '2026-12-29T20:1' + i + ':00.000Z');
  }
  assert.equal(core.contextTries('fix', 'one', fourLosses), 4);
  const four = core.learnedRate('fix', 'one', fourLosses);
  assert.ok(four < one, 'more losses in the same scope pull the score lower');
});

test('core: a blocked action waits for the cooldown, retries once and blocks again on failure', () => {
  const cand = { kind: 'wait', context: 'repo', score: 0.8 };
  let mem = core.emptyMemory();
  mem = core.applyOutcome(mem, cand, { ok: false, detail: 'one' }, '2026-12-29T10:00:00.000Z');
  mem = core.applyOutcome(mem, cand, { ok: false, detail: 'two' }, '2026-12-29T10:01:00.000Z');
  assert.equal(mem.blocked[0].cooldown_ms, core.RETRY_COOLDOWN_MS, 'the first block waits six hours');
  assert.equal(core.isBlocked('wait', 'repo', mem, '2026-12-29T10:05:00.000Z'), true, 'blocked inside the cooldown');
  assert.equal(core.isBlocked('wait', 'repo', mem, '2026-12-29T16:30:00.000Z'), false, 'the cooldown ends after six hours');
  assert.equal(core.retryAt(mem.blocked[0]), '2026-12-29T16:01:00.000Z');
  const rules = [() => ({ kind: 'wait', context: 'repo', title: 'wait then try', reason: 'r', base: 0.8, expected: 'e' })];
  const fake = fakeAgent({ rules, memory: mem, now: '2026-12-29T17:00:00.000Z', actions: { wait: () => ({ ok: false, changed: false, detail: 'still broken' }) } });
  const report = fake.agent.run_cycle();
  assert.equal(report.chosen.kind, 'wait', 'the action gets one more try after the cooldown');
  assert.equal(report.result.ok, false);
  const saved = fake.getMemory();
  assert.equal(saved.blocked.length, 1);
  assert.equal(saved.blocked[0].failures, 3);
  assert.equal(saved.blocked[0].since, '2026-12-29T17:00:00.000Z', 'a failed retry restarts the cooldown');
  assert.equal(saved.blocked[0].cooldown_ms, 12 * 60 * 60 * 1000, 'a failed retry doubles the cooldown');
  assert.equal(core.retryAt(saved.blocked[0]), '2026-12-30T05:00:00.000Z');
  assert.equal(core.isBlocked('wait', 'repo', saved, '2026-12-29T23:30:00.000Z'), true, 'the longer cooldown still holds after six hours');
  assert.equal(core.isBlocked('wait', 'repo', saved, '2026-12-30T05:01:00.000Z'), false, 'the doubled cooldown ends after twelve hours');
  const okFake = fakeAgent({ rules, memory: saved, now: '2026-12-30T06:00:00.000Z', actions: { wait: () => ({ ok: true, changed: true, detail: 'fixed' }) } });
  const cleared = okFake.agent.run_cycle();
  assert.equal(cleared.chosen.kind, 'wait');
  assert.equal(cleared.memory.blocked.length, 0, 'a success after the cooldown clears the block');
});

test('core: the retry cooldown doubles up to 24 hours and resets after a success', () => {
  const cand = { kind: 'backoff', context: 'repo', score: 0.5 };
  let mem = core.emptyMemory();
  mem = core.applyOutcome(mem, cand, { ok: false, detail: 'one' }, '2026-12-29T10:00:00.000Z');
  mem = core.applyOutcome(mem, cand, { ok: false, detail: 'two' }, '2026-12-29T10:01:00.000Z');
  assert.equal(mem.blocked[0].cooldown_ms, core.RETRY_COOLDOWN_MS);
  mem = core.applyOutcome(mem, cand, { ok: false, detail: 'three' }, '2026-12-29T17:00:00.000Z');
  assert.equal(mem.blocked[0].cooldown_ms, core.RETRY_COOLDOWN_MS * 2);
  mem = core.applyOutcome(mem, cand, { ok: false, detail: 'four' }, '2026-12-30T06:00:00.000Z');
  assert.equal(mem.blocked[0].cooldown_ms, core.RETRY_COOLDOWN_MAX_MS, 'the third failure reaches the 24 hour cap');
  mem = core.applyOutcome(mem, cand, { ok: false, detail: 'five' }, '2026-12-31T07:00:00.000Z');
  assert.equal(mem.blocked[0].cooldown_ms, core.RETRY_COOLDOWN_MAX_MS, 'the cooldown never passes the cap');
  assert.equal(core.retryAt(mem.blocked[0]), '2027-01-01T07:00:00.000Z');
  assert.equal(core.isBlocked('backoff', 'repo', mem, '2027-01-01T06:59:00.000Z'), true);
  assert.equal(core.isBlocked('backoff', 'repo', mem, '2027-01-01T07:01:00.000Z'), false);
  mem = core.applyOutcome(mem, cand, { ok: true, detail: 'fixed' }, '2027-01-01T08:00:00.000Z');
  assert.equal(mem.blocked.length, 0, 'a success clears the block and its backoff');
  mem = core.applyOutcome(mem, cand, { ok: false, detail: 'again one' }, '2027-01-02T10:00:00.000Z');
  mem = core.applyOutcome(mem, cand, { ok: false, detail: 'again two' }, '2027-01-02T10:01:00.000Z');
  assert.equal(mem.blocked[0].cooldown_ms, core.RETRY_COOLDOWN_MS, 'a new block starts again at six hours');
  assert.equal(core.nextCooldown(core.RETRY_COOLDOWN_MAX_MS * 2), core.RETRY_COOLDOWN_MAX_MS);
  assert.equal(core.RETRY_COOLDOWN_MAX_MS, 24 * 60 * 60 * 1000);
});

test('core: status shows per-kind confidence, recent rate, streak and retry time', () => {
  let mem = core.emptyMemory();
  for (let i = 0; i < 5; i += 1) mem = core.applyOutcome(mem, { kind: 'steady', context: 'repo', score: 0.5 }, { ok: true, detail: 'ok' }, '2026-12-29T20:0' + i + ':00.000Z');
  mem = core.applyOutcome(mem, { kind: 'bad', context: 'repo', score: 0.5 }, { ok: false, detail: 'one' }, '2026-12-29T20:10:00.000Z');
  mem = core.applyOutcome(mem, { kind: 'bad', context: 'repo', score: 0.5 }, { ok: false, detail: 'two' }, '2026-12-29T20:11:00.000Z');
  const sum = core.summarize(mem, true, { now: '2026-12-29T21:00:00.000Z' });
  assert.equal(sum.per_kind.steady.confidence, 5 / 9, 'confidence grows with tries');
  assert.equal(sum.per_kind.steady.confidence_label, 'medium');
  assert.equal(sum.per_kind.steady.win_streak, 5, 'the win streak counts the consecutive wins');
  assert.equal(sum.per_kind.steady.contexts.repo.confidence, 5 / 9, 'the scope carries its own confidence');
  assert.equal(sum.per_kind.steady.contexts.repo.confidence_label, 'medium');
  assert.equal(sum.per_kind.steady.contexts.repo.win_streak, 5);
  assert.equal(sum.per_kind.bad.confidence, 2 / 6);
  assert.equal(sum.per_kind.bad.confidence_label, 'low');
  assert.equal(sum.per_kind.bad.streak, 2, 'the streak counts the consecutive failures');
  assert.equal(sum.per_kind.bad.win_streak, 0, 'a failure resets the win streak');
  assert.equal(sum.per_kind.bad.contexts.repo.confidence, 2 / 6);
  assert.equal(sum.per_kind.bad.contexts.repo.confidence_label, 'low');
  assert.equal(sum.per_kind.bad.contexts.repo.blocked, true);
  assert.equal(sum.per_kind.bad.contexts.repo.cooling, true);
  assert.equal(sum.per_kind.bad.contexts.repo.retry_at, '2026-12-30T02:11:00.000Z');
  assert.equal(sum.per_kind.bad.contexts.repo.cooldown_ms, core.RETRY_COOLDOWN_MS);
  assert.equal(sum.blocked[0].cooling, true);
  assert.equal(sum.blocked[0].cooldown_ms, core.RETRY_COOLDOWN_MS);
  assert.equal(sum.cooldown_ms, core.RETRY_COOLDOWN_MS);
  const later = core.summarize(mem, false, { now: '2026-12-30T03:00:00.000Z' });
  assert.equal(later.blocked[0].cooling, false, 'after the cooldown the entry is ready to retry');
  const agent = core.createAgent({
    now: () => '2026-12-29T21:00:00.000Z',
    readMemory: () => mem,
    writeMemory: () => {},
    rules: [],
    actions: {},
  });
  assert.equal(agent.status().per_kind.steady.confidence_label, 'medium');
  assert.equal(agent.status().per_kind.steady.win_streak, 5);
  assert.equal(agent.hit_rate(), 5 / 7);
  assert.ok(agent.recent_rate('steady') > 0.5);
  assert.equal(agent.context_rate('bad', 'repo'), 1 / 4);
});

test('core: status shows the trend and the learned score rate', () => {
  let mem = core.emptyMemory();
  for (let i = 0; i < 4; i += 1) mem = core.applyOutcome(mem, { kind: 'move', context: 'repo', score: 0.5 }, { ok: true, detail: 'w' + i }, '2026-12-29T20:0' + i + ':00.000Z');
  for (let i = 0; i < 2; i += 1) mem = core.applyOutcome(mem, { kind: 'move', context: 'repo', score: 0.5 }, { ok: false, detail: 'f' + i }, '2026-12-29T20:1' + i + ':00.000Z');
  assert.equal(core.TREND_STEP, 0.05);
  assert.equal(core.trendOf(0.8, 0.9), 'up');
  assert.equal(core.trendOf(0.8, 0.7), 'down');
  assert.equal(core.trendOf(0.8, 0.82), 'flat');
  const now = '2026-12-29T21:00:00.000Z';
  const sum = core.summarize(mem, false, { now: now });
  const row = sum.per_kind.move;
  assert.equal(row.trend, 'down', 'two recent losses point the trend down');
  assert.equal(row.learned_rate, core.kindScoreRate('move', mem, Date.parse(now)));
  assert.ok(row.learned_rate > 0 && row.learned_rate < 1);
  assert.ok(row.learned_rate < row.rate, 'the score rate follows the recent losses below the all-time rate');
});

test('core: the exploration bonus gives low-confidence kinds a chance', () => {
  assert.equal(core.EXPLORE_BONUS, 0.1);
  assert.equal(core.exploreBonus(0), 0.1);
  assert.equal(core.exploreBonus(4), 0.05);
  assert.ok(core.exploreBonus(12) < core.exploreBonus(1), 'the bonus fades as tries grow');
  let mem = core.emptyMemory();
  for (let i = 0; i < 6; i += 1) mem = core.applyOutcome(mem, { kind: 'known', context: 'repo', score: 0.5 }, { ok: false, detail: 'no' + i }, '2026-12-29T20:0' + i + ':00.000Z');
  const rules = [
    () => ({ kind: 'known', context: 'repo', title: 'known action', reason: 'r', base: 0.7, expected: 'e' }),
    () => ({ kind: 'fresh', context: 'repo', title: 'fresh action', reason: 'r', base: 0.66, expected: 'e' }),
  ];
  const list = core.rankCandidates({ checks: [] }, mem, rules);
  assert.equal(list[0].kind, 'fresh', 'the untried action gets a chance over a failing known one');
  assert.equal(list[0].score, 0.66 * (0.25 + 0.75 * 0.5 + 0.1));
  assert.ok(core.score(0.6, 0.5) > core.score(0.6, 0.5, 4), 'a low-confidence kind scores higher than a well-tried one with the same rate');
});

test('core: a recent failure cuts the score so another action gets a turn', () => {
  assert.equal(core.STREAK_PENALTY, 0.1);
  assert.equal(core.streakFactor(0, false), 1);
  assert.equal(core.streakFactor(1, false), 0.9);
  assert.equal(core.streakFactor(2, false), 0.81);
  assert.equal(core.streakFactor(2, true), 1, 'a blocked action keeps its raw score');
  const rules = [
    () => ({ kind: 'first', context: 'repo', title: 'first action', reason: 'r', base: 0.75, expected: 'e' }),
    () => ({ kind: 'second', context: 'repo', title: 'second action', reason: 'r', base: 0.68, expected: 'e' }),
  ];
  let mem = core.emptyMemory();
  mem = core.applyOutcome(mem, { kind: 'first', context: 'repo', score: 0.5 }, { ok: false, detail: 'no' }, '2026-12-29T20:00:00.000Z');
  const rawFirst = core.score(0.75, core.learnedRate('first', 'repo', mem), core.kindTries('first', mem));
  const rawSecond = core.score(0.68, core.learnedRate('second', 'repo', mem), core.kindTries('second', mem));
  assert.ok(rawFirst > rawSecond, 'without the cut the failed action still edges the fresh one');
  const afterLoss = core.rankCandidates({ checks: [] }, mem, rules);
  assert.equal(afterLoss[0].kind, 'second', 'one failure lets the next action take the turn');
  const first = afterLoss.find((item) => item.kind === 'first');
  assert.ok(Math.abs(first.score - rawFirst * 0.9) < 1e-12, 'the score carries the 10% failure cut');
  mem = core.applyOutcome(mem, { kind: 'first', context: 'repo', score: 0.5 }, { ok: true, detail: 'fixed' }, '2026-12-29T20:01:00.000Z');
  const afterWin = core.rankCandidates({ checks: [] }, mem, rules);
  assert.equal(afterWin[0].kind, 'first', 'a win clears the cut and the action leads again');
  assert.equal(core.streakFactor(core.failureStreak(mem.history, 'first', 'repo'), false), 1);
  mem = core.applyOutcome(mem, { kind: 'first', context: 'repo', score: 0.5 }, { ok: false, detail: 'again' }, '2026-12-29T20:02:00.000Z');
  mem = core.applyOutcome(mem, { kind: 'first', context: 'repo', score: 0.5 }, { ok: false, detail: 'twice' }, '2026-12-29T20:03:00.000Z');
  assert.equal(mem.blocked.length, 1);
  const blocked = core.rankCandidates({ checks: [] }, mem, rules);
  const blockedFirst = blocked.find((item) => item.kind === 'first');
  const rawBlocked = core.score(0.75, core.learnedRate('first', 'repo', mem), core.kindTries('first', mem));
  assert.ok(Math.abs(blockedFirst.score - rawBlocked) < 1e-12, 'the block skips the action instead of cutting its score');
  assert.ok(blockedFirst.score > rawBlocked * 0.81, 'a blocked action keeps its raw score');
});

test('core: a win streak lifts a proven action over a fresh one', () => {
  assert.equal(core.WIN_STREAK_BONUS, 0.05);
  assert.equal(core.WIN_STREAK_CAP, 3);
  assert.equal(core.winFactor(0), 1);
  assert.equal(core.winFactor(1), 1.05);
  assert.equal(core.winFactor(2), 1.1);
  assert.equal(core.winFactor(3), 1.15);
  assert.equal(core.winFactor(7), 1.15, 'the win boost caps after three wins');
  const rules = [
    () => ({ kind: 'proven', context: 'repo', title: 'proven action', reason: 'r', base: 0.68, expected: 'e' }),
    () => ({ kind: 'fresh', context: 'repo', title: 'fresh action', reason: 'r', base: 0.8, expected: 'e' }),
  ];
  let mem = core.emptyMemory();
  for (let i = 0; i < 3; i += 1) {
    mem = core.applyOutcome(mem, { kind: 'proven', context: 'repo', score: 0.5 }, { ok: true, detail: 'fixed' }, '2026-12-29T20:0' + i + ':00.000Z');
  }
  const rawProven = core.score(0.68, core.learnedRate('proven', 'repo', mem), core.kindTries('proven', mem));
  const rawFresh = core.score(0.8, 0.5, 0);
  assert.ok(rawProven < rawFresh, 'without the boost the fresh action edges the proven one');
  const boosted = core.rankCandidates({ checks: [] }, mem, rules);
  assert.equal(boosted[0].kind, 'proven', 'three wins in a row lift the proven action');
  const proven = boosted.find((item) => item.kind === 'proven');
  assert.ok(Math.abs(proven.score - rawProven * 1.15) < 1e-12, 'the score carries the capped 15% win boost');
  assert.ok(Math.abs(boosted.find((item) => item.kind === 'fresh').score - rawFresh) < 1e-12, 'a fresh action has no boost');
  mem = core.applyOutcome(mem, { kind: 'proven', context: 'repo', score: 0.5 }, { ok: false, detail: 'broke' }, '2026-12-29T20:05:00.000Z');
  assert.equal(core.winStreak(mem.history, 'proven', 'repo'), 0, 'a loss clears the win streak');
  const rawAfterLoss = core.score(0.68, core.learnedRate('proven', 'repo', mem), core.kindTries('proven', mem));
  const afterLoss = core.rankCandidates({ checks: [] }, mem, rules);
  assert.equal(afterLoss[0].kind, 'fresh', 'the loss clears the boost and cuts the score');
  const cut = afterLoss.find((item) => item.kind === 'proven');
  assert.ok(Math.abs(cut.score - rawAfterLoss * 0.9) < 1e-12, 'the failure cut replaces the win boost');
  assert.equal(core.winFactor(core.winStreak(mem.history, 'proven', 'repo')), 1);
});

test('core: streak cuts and boosts fade with age', () => {
  assert.equal(core.streakFactor(1, false, 1), 0.9);
  assert.equal(core.streakFactor(1, false, 0.5), 0.95, 'an old failure cuts half as much');
  assert.equal(core.streakFactor(1, false, 0), 1, 'a fully faded failure cuts nothing');
  assert.equal(core.streakFactor(2, false, 0.5), 1 - (1 - 0.81) * 0.5);
  assert.equal(core.winFactor(1, 1), 1.05);
  assert.equal(core.winFactor(1, 0.5), 1.025, 'an old win streak lifts half as much');
  assert.equal(core.winFactor(3, 0.5), 1.075);
  assert.equal(core.winFactor(3, 0), 1, 'a fully faded win streak lifts nothing');

  const at = '2026-12-01T00:00:00.000Z';
  const later = '2026-12-31T00:00:00.000Z';
  const laterMs = Date.parse(later);
  const age = core.ageWeight(at, laterMs);
  assert.ok(age > 0.05 && age < 0.06, '30 days is about 5% of a 7 day half-life');

  const rules = [
    () => ({ kind: 'first', context: 'repo', title: 'first action', reason: 'r', base: 0.76, expected: 'e' }),
    () => ({ kind: 'second', context: 'repo', title: 'second action', reason: 'r', base: 0.68, expected: 'e' }),
  ];
  let mem = core.emptyMemory();
  mem = core.applyOutcome(mem, { kind: 'first', context: 'repo', score: 0.5 }, { ok: false, detail: 'no' }, at);
  assert.equal(core.streakAge(mem.history, 'first', 'repo', laterMs), age);
  const freshLoss = core.rankCandidates({ checks: [] }, mem, rules, Date.parse(at));
  assert.equal(freshLoss[0].kind, 'second', 'a fresh failure still lets the next action take the turn');
  const oldLoss = core.rankCandidates({ checks: [] }, mem, rules, laterMs);
  assert.equal(oldLoss[0].kind, 'first', 'a month later the old failure no longer cuts the score');
  const first = oldLoss.find((item) => item.kind === 'first');
  const rawFirst = core.score(0.76, core.learnedRate('first', 'repo', mem, laterMs), core.kindTries('first', mem), age, core.scopeExploreBonus(core.kindTries('first', mem), core.contextTries('first', 'repo', mem), age));
  assert.ok(Math.abs(first.score - rawFirst * core.streakFactor(1, false, age)) < 1e-12);
  assert.ok(first.score > oldLoss.find((item) => item.kind === 'second').score);

  const winRules = [
    () => ({ kind: 'proven', context: 'repo', title: 'proven action', reason: 'r', base: 0.68, expected: 'e' }),
    () => ({ kind: 'fresh', context: 'repo', title: 'fresh action', reason: 'r', base: 0.8, expected: 'e' }),
  ];
  let wins = core.emptyMemory();
  for (let i = 0; i < 3; i += 1) {
    wins = core.applyOutcome(wins, { kind: 'proven', context: 'repo', score: 0.5 }, { ok: true, detail: 'fixed' }, at);
  }
  const freshWin = core.rankCandidates({ checks: [] }, wins, winRules, Date.parse(at));
  assert.equal(freshWin[0].kind, 'proven', 'three fresh wins lift the proven action');
  const oldWin = core.rankCandidates({ checks: [] }, wins, winRules, laterMs);
  assert.equal(oldWin[0].kind, 'fresh', 'a month later the old win streak no longer lifts the proven action');
  const proven = oldWin.find((item) => item.kind === 'proven');
  const rawProven = core.score(0.68, core.learnedRate('proven', 'repo', wins, laterMs), core.kindTries('proven', wins), age, core.scopeExploreBonus(core.kindTries('proven', wins), core.contextTries('proven', 'repo', wins), age));
  assert.ok(Math.abs(proven.score - rawProven * core.winFactor(3, age)) < 1e-12);
});

test('core: the exploration bonus returns for a stale kind', () => {
  assert.equal(core.exploreBonus(0), core.EXPLORE_BONUS);
  assert.equal(core.exploreBonus(4), 0.05);
  assert.ok(Math.abs(core.exploreBonus(6, 1) - 0.04) < 1e-12, 'a fresh known kind keeps the small bonus');
  assert.ok(Math.abs(core.exploreBonus(6, 0.5) - 0.07) < 1e-12, 'an old known kind gets half of its confidence back');
  assert.equal(core.exploreBonus(6, 0), 0.1, 'a fully stale kind gets the full exploration bonus');
  const at = '2026-12-01T00:00:00.000Z';
  const laterMs = Date.parse('2026-12-31T00:00:00.000Z');
  const age = core.ageWeight(at, laterMs);
  let mem = core.emptyMemory();
  for (let i = 0; i < 6; i += 1) {
    mem = core.applyOutcome(mem, { kind: 'old', context: 'repo', score: 0.5 }, { ok: false, detail: 'f' + i }, at);
  }
  assert.equal(core.streakAge(mem.history, 'old', null, laterMs), age, 'a null context reads the last row of the kind');
  assert.equal(core.streakAge(mem.history, 'old', 'other', laterMs), 1, 'a scope with no rows has age 1');
  const rules = [() => ({ kind: 'old', context: 'repo', title: 'old action', reason: 'r', base: 0.8, expected: 'e' })];
  const later = core.rankCandidates({ checks: [] }, mem, rules, laterMs);
  const rate = core.learnedRate('old', 'repo', mem, laterMs);
  const expected = core.score(0.8, rate, core.kindTries('old', mem), age, core.scopeExploreBonus(core.kindTries('old', mem), core.contextTries('old', 'repo', mem), age));
  assert.ok(Math.abs(later[0].score - expected) < 1e-12, 'rankCandidates passes the kind age to the score');
  assert.ok(later[0].score > core.score(0.8, rate, core.kindTries('old', mem), 1), 'the stale kind scores higher than with fresh confidence');
});

test('core: scopeExploreBonus gives a known kind one try in a new scope', () => {
  assert.equal(core.scopeExploreBonus(0, 0), 0, 'an untried kind keeps only the kind exploration bonus');
  assert.equal(core.scopeExploreBonus(8, 2), 0, 'a tried scope gets no novelty bonus');
  const bonus = core.scopeExploreBonus(8, 0);
  assert.ok(bonus > 0 && bonus < core.EXPLORE_BONUS, 'a known kind gets a small new-scope bonus');
  assert.ok(core.scopeExploreBonus(40, 0) > bonus, 'the bonus grows with kind confidence');
  assert.equal(core.scopeExploreBonus(8, 2, 1), 0, 'a fresh scope try keeps the bonus at zero');
  const stale = core.scopeExploreBonus(8, 2, 0.25);
  assert.ok(stale > 0 && stale < bonus, 'an old scope try fades part of the bonus back');
  assert.equal(core.scopeExploreBonus(8, 2, 0), bonus, 'a fully stale scope gets the full bonus back');
  const plain = core.score(0.8, 0.5, 8, 1);
  const lifted = core.score(0.8, 0.5, 8, 1, bonus);
  assert.ok(lifted > plain, 'the scope bonus lifts the score');
  const mem = core.applyOutcome(core.emptyMemory(), { kind: 'fix', context: 'a', score: 0.5 }, { ok: true, detail: 'ok' }, '2026-12-30T00:00:00.000Z');
  const rules = [
    () => ({ kind: 'fix', context: 'a', title: 'fix a', reason: 'r', base: 0.7, expected: 'e' }),
    () => ({ kind: 'fix', context: 'b', title: 'fix b', reason: 'r', base: 0.7, expected: 'e' }),
  ];
  const ranked = core.rankCandidates({}, mem, rules, Date.parse('2026-12-31T00:00:00.000Z'));
  const b = ranked.find((item) => item.context === 'b');
  const expected = core.score(0.7, core.learnedRate('fix', 'b', mem, Date.parse('2026-12-31T00:00:00.000Z')), core.kindTries('fix', mem), core.streakAge(mem.history, 'fix', null, Date.parse('2026-12-31T00:00:00.000Z')), core.scopeExploreBonus(core.kindTries('fix', mem), 0));
  assert.ok(Math.abs(b.score - expected) < 1e-12, 'rankCandidates passes the new-scope bonus');
});

test('core: a stale block clears when its rule no longer fires', () => {
  let mem = core.emptyMemory();
  const cand = { kind: 'stuck', context: 'repo', score: 0.5 };
  mem = core.applyOutcome(mem, cand, { ok: false, detail: 'one' }, '2026-12-29T20:00:00.000Z');
  mem = core.applyOutcome(mem, cand, { ok: false, detail: 'two' }, '2026-12-29T20:01:00.000Z');
  assert.equal(mem.blocked.length, 1);
  const fake = fakeAgent({
    memory: mem,
    now: '2026-12-29T20:10:00.000Z',
    rules: [() => ({ kind: 'other', context: 'repo', title: 'other action', reason: 'r', base: 0.5, expected: 'e' })],
    actions: { other: () => ({ ok: true, changed: true, detail: 'done' }) },
  });
  const report = fake.agent.run_cycle();
  assert.deepEqual(Array.from(report.pruned_blocked), ['stuck:repo']);
  assert.equal(report.memory.blocked.length, 0, 'the stale block is gone from the summary');
  assert.equal(fake.getMemory().blocked.length, 0, 'the stale block is gone from memory');
  assert.equal(report.report_line, 'agent: other action ' + DOT + ' hit rate 33% (1/3) ' + DOT + ' 0 blocked');
  const kept = fakeAgent({
    memory: mem,
    now: '2026-12-29T20:10:00.000Z',
    rules: [() => ({ kind: 'stuck', context: 'repo', title: 'stuck action', reason: 'r', base: 0.5, expected: 'e' })],
    actions: { stuck: () => ({ ok: true, changed: true, detail: 'fixed' }) },
  });
  const keptReport = kept.agent.run_cycle();
  assert.equal(keptReport.pruned_blocked.length, 0, 'a rule that still fires keeps its block');
  assert.equal(keptReport.memory.blocked.length, 1);
  assert.equal(keptReport.result, null, 'the cooling block still stops the action');
});

test('core: run_cycle explores the next candidate when the top one is blocked', () => {
  let mem = core.emptyMemory();
  const top = { kind: 'top', context: 'repo', score: 0.9 };
  mem = core.applyOutcome(mem, top, { ok: false, detail: 'one' }, '2026-12-29T19:00:00.000Z');
  mem = core.applyOutcome(mem, top, { ok: false, detail: 'two' }, '2026-12-29T19:01:00.000Z');
  const rules = [
    () => ({ kind: 'top', context: 'repo', title: 'top action', reason: 'r', base: 0.9, expected: 'e' }),
    () => ({ kind: 'second', context: 'repo', title: 'second action', reason: 'r', base: 0.6, expected: 'e' }),
    () => ({ kind: 'third', context: 'repo', title: 'third action', reason: 'r', base: 0.5, expected: 'e' }),
  ];
  const fake = fakeAgent({
    rules,
    memory: mem,
    now: '2026-12-29T20:00:00.000Z',
    actions: {
      top: () => ({ ok: true, changed: true, detail: 'top' }),
      second: () => ({ ok: true, changed: true, detail: 'second' }),
      third: () => ({ ok: true, changed: true, detail: 'third' }),
    },
  });
  const report = fake.agent.run_cycle();
  assert.equal(report.candidates[0].kind, 'top');
  assert.equal(report.chosen.kind, 'second', 'the next allowed action is explored');
  assert.equal(report.explored, true);
  assert.deepEqual(Array.from(report.skipped_blocked), ['top:repo']);
  assert.equal(report.result.ok, true);
});

test('core: memory survives a reload with the same stats', () => {
  let saved = null;
  const rules = [() => ({ kind: 'fix', context: 'repo', title: 'fix it', reason: 'r', base: 0.8, expected: 'e' })];
  const first = core.createAgent({
    now: () => '2026-12-29T20:00:00.000Z',
    readMemory: () => saved,
    writeMemory: (mem) => { saved = JSON.parse(JSON.stringify(mem)); },
    observe: () => ({ version: VERSION, checks: [], errors: [], tests: { total: 0, passed: 0, failed: 0, skipped: 0, command: 'fake' }, timestamp: '2026-12-29T20:00:00.000Z' }),
    rules,
    actions: { fix: () => ({ ok: true, changed: true, detail: 'fixed' }) },
  });
  first.run_cycle();
  const before = first.status();
  assert.equal(before.tries, 1);
  assert.equal(before.wins, 1);
  assert.equal(before.hit_rate, 1);
  assert.equal(before.per_kind.fix.rate, 2 / 3);
  const reloaded = core.createAgent({
    now: () => '2026-12-29T20:05:00.000Z',
    readMemory: () => JSON.parse(JSON.stringify(saved)),
    writeMemory: (mem) => { saved = JSON.parse(JSON.stringify(mem)); },
    observe: () => ({ version: VERSION, checks: [], errors: [], tests: { total: 0, passed: 0, failed: 0, skipped: 0, command: 'fake' }, timestamp: '2026-12-29T20:05:00.000Z' }),
    rules,
    actions: { fix: () => ({ ok: true, changed: true, detail: 'fixed' }) },
  });
  const after = reloaded.status();
  const beforeKind = JSON.parse(JSON.stringify(before.per_kind.fix));
  const afterKind = JSON.parse(JSON.stringify(after.per_kind.fix));
  assert.equal(afterKind.wins, beforeKind.wins);
  assert.equal(afterKind.losses, beforeKind.losses);
  assert.equal(afterKind.tries, beforeKind.tries);
  assert.equal(afterKind.rate, beforeKind.rate);
  assert.equal(afterKind.confidence, beforeKind.confidence);
  assert.deepEqual(afterKind.contexts, beforeKind.contexts);
  assert.ok(Math.abs(afterKind.recent_rate - beforeKind.recent_rate) < 0.01, 'the recent rate only fades a little in five minutes');
  assert.equal(after.tries, before.tries);
  assert.equal(after.hit_rate, before.hit_rate);
  reloaded.run_cycle();
  assert.equal(reloaded.status().tries, 2, 'the reloaded agent keeps learning from the saved stats');
});

test('core: dry run does not act, write memory or change the stats', () => {
  const rules = [() => ({ kind: 'fix', context: 'repo', title: 'fix it', reason: 'r', base: 0.8, expected: 'e' })];
  let calls = 0;
  const fake = fakeAgent({ rules, actions: { fix: () => { calls += 1; return { ok: true, changed: true, detail: 'fixed' }; } } });
  const report = fake.agent.run_cycle({ dryRun: true });
  assert.equal(report.dry_run, true);
  assert.equal(report.chosen.kind, 'fix');
  assert.equal(report.result, null);
  assert.equal(calls, 0, 'dry run never calls the action');
  assert.equal(fake.writes.length, 0, 'dry run never writes memory');
  assert.equal(report.memory.tries, 0);
  assert.equal(report.report_line, 'agent: fix it ' + DOT + ' hit rate 0% (0/0) ' + DOT + ' 0 blocked');
});

test('core: validateMemory rejects broken shapes and sanitizeMemory repairs them', () => {
  assert.equal(core.validateMemory(null).ok, false);
  assert.equal(core.validateMemory({ version: 2, stats: {}, blocked: [], history: [] }).ok, false);
  assert.equal(core.validateMemory({ version: 1, stats: {}, blocked: [], history: [] }).ok, true);
  assert.equal(core.validateMemory({ version: 1, stats: { a: { wins: -1, losses: 0, tries: 0, last: '' } }, blocked: [], history: [] }).ok, false);
  assert.equal(core.validateMemory({ version: 1, stats: {}, blocked: [{ kind: 'a', context: 'b', failures: 1, since: '' }], history: [] }).ok, false);
  const clean = core.sanitizeMemory({ stats: { a: { wins: '2', losses: 1, tries: 3, last: 'x' }, bad: 'no' }, blocked: [{ kind: 'k', context: 'c', failures: 1, since: 'x' }], history: [{ kind: 'a', context: 'c', ok: true, ts: 't', score: 0.5, detail: 'd' }, { kind: 'bad' }] });
  assert.equal(clean.stats.a.wins, 2);
  assert.equal(clean.stats.bad, undefined);
  assert.equal(clean.blocked[0].failures, 2);
  assert.equal(clean.history.length, 1);
  const capped = core.sanitizeMemory({ version: 1, stats: {}, blocked: [], history: Array.from({ length: 250 }, (_, i) => ({ kind: 'k', context: 'c', ok: true, ts: String(i), score: 0.5, detail: '' })) });
  assert.equal(capped.history.length, core.HISTORY_MAX);
  assert.equal(capped.history[0].ts, '50', 'the newest entries are kept');
});

/* ---------------- CLI fixture helpers ---------------- */

function makeFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nt-agent-'));
  for (const name of ['package.json', 'package-lock.json', 'README.md', 'DESIGN.md', 'CHANGELOG.md', 'SECURITY.md', 'LICENSE', '.gitignore', 'SHA256SUMS.txt', 'nitro-wraith.user.js', 'nitro-wraith.meta.js', 'DEEP_RESEARCH_NITRO_WRAITH_2026-11-24.md']) {
    fs.copyFileSync(path.join(ROOT, name), path.join(dir, name));
  }
  for (const folder of ['src', 'tools', '.github', path.join('tests', 'unit'), path.join('tests', 'live'), path.join('tests', 'browsers')]) {
    fs.cpSync(path.join(ROOT, folder), path.join(dir, folder), { recursive: true });
  }
  fs.mkdirSync(path.join(dir, 'docs', 'research'), { recursive: true });
  for (const name of fs.readdirSync(path.join(ROOT, 'docs'))) {
    if (name.endsWith('.md')) fs.copyFileSync(path.join(ROOT, 'docs', name), path.join(dir, 'docs', name));
  }
  for (const name of fs.readdirSync(path.join(ROOT, 'docs', 'research'))) {
    if (name.endsWith('.md')) fs.copyFileSync(path.join(ROOT, 'docs', 'research', name), path.join(dir, 'docs', 'research', name));
  }
  fs.mkdirSync(path.join(dir, 'docs', 'screenshots'), { recursive: true });
  for (const name of ['site-1920x1080.png', 'panel-target-run-1440x900.png', 'site-360x800.png', 'garage-real-1920x1080.png']) {
    fs.copyFileSync(path.join(ROOT, 'docs', 'screenshots', name), path.join(dir, 'docs', 'screenshots', name));
  }
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'assets', 'themes.png'), path.join(dir, 'assets', 'themes.png'));
  return dir;
}

function seedMemory(dir) {
  fs.mkdirSync(path.join(dir, '.agent'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.agent', 'memory.json'), JSON.stringify(core.emptyMemory(), null, 2) + '\n');
}

function runCli(dir, args) {
  // 3221225794 (0xC0000142) is a Windows spawn failure when the machine is
  // busy; the child never ran, so one more try is safe.
  let res = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    res = spawnSync(process.execPath, [CLI, ...args, '--root', dir], {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: 120000,
      windowsHide: true,
      maxBuffer: 16 * 1024 * 1024,
    });
    if (res.status !== 3221225794) break;
  }
  return res;
}

function runJson(dir, args) {
  const res = runCli(dir, [...args, '--offline', '--no-tests', '--json']);
  assert.equal(res.status, 0, res.stderr || res.stdout);
  return JSON.parse(res.stdout);
}

function withFixture(fn) {
  const dir = makeFixture();
  try {
    fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/* ---------------- CLI tests ---------------- */

test('cli: the real run cycle checks the repo files and writes .agent/memory.json', () => {
  withFixture((dir) => {
    const first = runJson(dir, ['run']);
    assert.equal(first.dry_run, undefined);
    assert.equal(first.observation.version, VERSION);
    assert.equal(first.observation.tests.command, 'skipped');
    const names = first.observation.checks.map((item) => item.name).join(',');
    assert.equal(names, 'version_sync,package_meta,lock_meta,suites_doc,module_docs,build_fresh,checksums,theme_tokens,readme_release,readme_truth,release_docs,changelog_format,agent_docs,english,memory_valid,memory_health,research_index,research_notes,panel_map,archive,tests,test_manifest,ci_workflows,workflow_pins,workflow_permissions,docs_links,script_paths,gitignore_guard,tool_checks,test_checks,check_report');
    const before = Object.fromEntries(first.observation.checks.map((item) => [item.name, item]));
    assert.equal(before.version_sync.ok, true);
    assert.equal(before.package_meta.ok, true, 'package metadata matches the repo');
    assert.equal(before.package_meta.detail, 'package name, private flag, license, author and repository match the repo');
    assert.equal(before.lock_meta.ok, true, 'package-lock.json metadata matches package.json');
    assert.match(before.lock_meta.detail, /lock name, license, engines and devDependencies match package.json/);
    assert.equal(before.suites_doc.ok, true, 'docs npm commands and the SUITES table match the repo');
    assert.match(before.suites_doc.detail, /docs\/SUITES\.md matches package\.json test \(\d+ unit test files\)/);
    assert.equal(before.module_docs.ok, true, 'src/README.md lists the build modules in order');
    assert.match(before.module_docs.detail, /src\/README\.md lists \d+ modules in build order/);
    assert.equal(before.build_fresh.ok, true);
    assert.equal(before.checksums.ok, true);
    assert.equal(before.readme_release.ok, true);
    assert.equal(before.readme_truth.ok, true);
    assert.equal(before.release_docs.ok, true);
    assert.equal(before.changelog_format.ok, true);
    assert.equal(before.agent_docs.ok, true);
    assert.equal(before.english.ok, true);
    assert.equal(before.panel_map.ok, true);
    assert.equal(before.archive.ok, true);
    assert.equal(before.tests.ok, true);
    assert.equal(before.test_manifest.ok, true, 'every unit test file is listed in the package scripts');
    assert.match(before.test_manifest.detail, /unit test files are listed in the test and test:unit scripts/);
    assert.equal(before.ci_workflows.ok, true);
    assert.equal(before.workflow_pins.ok, true, 'every workflow action is pinned to a SHA with a version label');
    assert.equal(before.workflow_permissions.ok, true, 'every workflow sets top-level permissions');
    assert.match(before.workflow_permissions.detail, /workflows set top-level permissions/);
    assert.equal(before.docs_links.ok, true, 'every relative link in the docs resolves');
    assert.match(before.docs_links.detail, /relative links in \d+ markdown files resolve/);
    assert.equal(before.script_paths.ok, true, 'every package script path exists with no repeats');
    assert.match(before.script_paths.detail, /node paths in \d+ scripts exist with no repeats/);
    assert.equal(before.research_notes.ok, true, 'every research note names its version and has a CHANGELOG entry');
    assert.match(before.research_notes.detail, /research notes match the CHANGELOG and name their version/);
    assert.equal(before.gitignore_guard.ok, true, '.gitignore keeps the required ignore patterns');
    assert.match(before.gitignore_guard.detail, /required ignore patterns are present/);
    assert.equal(before.tool_checks.ok, true, 'every tool file is syntax-checked by the check script');
    assert.match(before.tool_checks.detail, /tool files are syntax-checked by the check script/);
    assert.equal(before.test_checks.ok, true, 'every test file is syntax-checked by the check script');
    assert.match(before.test_checks.detail, /test files are syntax-checked by the check script/);
    assert.equal(before.memory_valid.ok, false, 'memory is missing before the first run');
    assert.equal(before.memory_health.ok, false, 'memory is missing before the first run');
    assert.equal(before.check_report.ok, false, 'the check report is missing before the first run');
    assert.equal(before.check_report.detail, 'check report is missing');
    assert.equal(before.research_index.ok, true, 'the fixture carries docs/research/INDEX.md');
    assert.equal(typeof first.observation.timing.total_ms, 'number');
    assert.ok(first.observation.timing.total_ms >= 0);
    assert.ok(first.observation.timing.build_ms >= 0);
    assert.ok(first.observation.timing.english_ms >= 0);
    assert.equal(first.observation.timing.tests_ms, 0, 'no tests ran in this fixture');
    assert.equal(first.chosen.kind, 'repair_memory');
    assert.equal(first.result.ok, true);
    assert.equal(first.result.changed, true);
    assert.equal(first.report_line, 'agent: repair agent memory ' + DOT + ' hit rate 100% (1/1) ' + DOT + ' 0 blocked');
    const memoryPath = path.join(dir, '.agent', 'memory.json');
    assert.equal(fs.existsSync(memoryPath), true, 'the real cycle writes .agent/memory.json');
    const mem = JSON.parse(fs.readFileSync(memoryPath, 'utf8'));
    assert.equal(core.validateMemory(mem).ok, true);
    assert.equal(mem.stats.repair_memory.wins, 1);
    assert.equal(mem.stats.repair_memory.tries, 1);
    assert.equal(mem.history.length, 1);

    const second = runJson(dir, ['run']);
    assert.equal(second.chosen.kind, 'write_check_report');
    assert.equal(second.chosen.context, 'repo');
    assert.equal(second.result.ok, true);
    assert.equal(second.result.changed, true);
    const report = fs.readFileSync(path.join(dir, '.agent', 'check-report.md'), 'utf8');
    assert.ok(report.includes('# Check report'));
    assert.ok(report.includes('| `version_sync` | yes |'));
    assert.ok(report.includes('| `memory_valid` | yes |'));
    const mem2 = JSON.parse(fs.readFileSync(memoryPath, 'utf8'));
    assert.equal(mem2.history.length, 2, 'the second run reloads the memory saved by the first');

    assert.equal(mem2.stats.repair_memory.wins, 1);
    assert.equal(mem2.stats.write_check_report.wins, 1);
    assert.equal(mem2.stats.write_check_report.tries, 1);
    assert.equal(mem2.blocked.length, 0);
    assert.equal(mem2.history[0].kind, 'repair_memory');
    assert.equal(mem2.history[1].kind, 'write_check_report');
    assert.equal(mem2.history[1].ok, true);
  });
});

test('cli: the dry run writes no files and changes no memory', () => {
  withFixture((dir) => {
    const report = runJson(dir, ['run', '--dry-run']);
    assert.equal(report.dry_run, true);
    assert.equal(report.chosen.kind, 'repair_memory');
    assert.equal(report.result, null);
    assert.equal(report.chosen.score, 0.85 * (0.25 + 0.75 * 0.5 + core.EXPLORE_BONUS));
    assert.equal(report.report_line, 'agent: repair agent memory ' + DOT + ' hit rate 0% (0/0) ' + DOT + ' 0 blocked');
    assert.equal(fs.existsSync(path.join(dir, '.agent', 'memory.json')), false, 'dry run does not create memory');
    assert.equal(fs.existsSync(path.join(dir, '.agent', 'check-report.md')), false, 'dry run does not write the report');
  });
});

test('cli: sync_version aligns config, package and lock to src/00-header.js', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const configPath = path.join(dir, 'src', '10-config.js');
    const pkgPath = path.join(dir, 'package.json');
    const lockPath = path.join(dir, 'package-lock.json');
    fs.writeFileSync(configPath, fs.readFileSync(configPath, 'utf8').replace(/const VERSION = '[^']+';/, "const VERSION = '1.2.3';"));
    fs.writeFileSync(pkgPath, fs.readFileSync(pkgPath, 'utf8').replace('"version": "' + VERSION + '"', '"version": "1.2.3"'));
    fs.writeFileSync(lockPath, fs.readFileSync(lockPath, 'utf8').replace(new RegExp('"version": "' + VERSION.replace(/\./g, '\\.') + '"', 'g'), '"version": "1.2.3"'));
    const report = runJson(dir, ['run']);
    const version = report.observation.checks.find((item) => item.name === 'version_sync');
    assert.equal(version.ok, false);
    assert.ok(version.detail.includes('config 1.2.3'));
    assert.equal(report.chosen.kind, 'sync_version');
    assert.equal(report.result.ok, true);
    assert.equal(report.result.changed, true);
    assert.ok(fs.readFileSync(configPath, 'utf8').includes("const VERSION = '" + VERSION + "';"));
    assert.ok(fs.readFileSync(pkgPath, 'utf8').includes('"version": "' + VERSION + '"'));
    const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    assert.equal(lock.version, VERSION);
    assert.equal(lock.packages[''].version, VERSION);
  });
});

test('cli: build_bundle rebuilds a stale script, meta and checksums', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const utilPath = path.join(dir, 'src', '20-utils.js');
    fs.appendFileSync(utilPath, '\n// agent build test marker\n');
    const report = runJson(dir, ['run']);
    const fresh = report.observation.checks.find((item) => item.name === 'build_fresh');
    assert.equal(fresh.ok, false);
    assert.equal(report.chosen.kind, 'build_bundle');
    assert.equal(report.result.ok, true);
    assert.equal(report.result.changed, true);
    const built = fs.readFileSync(path.join(dir, 'nitro-wraith.user.js'), 'utf8');
    assert.ok(built.includes('// agent build test marker'));
    const meta = fs.readFileSync(path.join(dir, 'nitro-wraith.meta.js'), 'utf8').replace(/\r\n/g, '\n');
    assert.equal(fs.readFileSync(path.join(dir, 'SHA256SUMS.txt'), 'utf8').replace(/\r\n/g, '\n'), build.sumsFor(built.replace(/\r\n/g, '\n'), meta));
    assert.doesNotThrow(() => build.check({ root: dir }), 'the fixture bundle is fresh after the action');
    assert.equal(build.bundle(dir).includes('// agent build test marker'), true);
  });
});

test('cli: refresh_checksums rewrites only SHA256SUMS.txt', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const sumsPath = path.join(dir, 'SHA256SUMS.txt');
    fs.writeFileSync(sumsPath, '0'.repeat(64) + ' *nitro-wraith.user.js\n' + '0'.repeat(64) + ' *nitro-wraith.meta.js\n');
    const report = runJson(dir, ['run']);
    const checksums = report.observation.checks.find((item) => item.name === 'checksums');
    assert.equal(checksums.ok, false);
    assert.equal(report.observation.checks.find((item) => item.name === 'build_fresh').ok, true, 'the bundle itself is fresh');
    assert.equal(report.chosen.kind, 'refresh_checksums');
    assert.equal(report.result.ok, true);
    assert.equal(report.result.changed, true);
    const user = fs.readFileSync(path.join(dir, 'nitro-wraith.user.js'), 'utf8').replace(/\r\n/g, '\n');
    const meta = fs.readFileSync(path.join(dir, 'nitro-wraith.meta.js'), 'utf8').replace(/\r\n/g, '\n');
    assert.equal(fs.readFileSync(sumsPath, 'utf8').replace(/\r\n/g, '\n'), build.sumsFor(user, meta));
  });
});

test('cli: sync_readme_release syncs a stale release block, badge and link', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const readmePath = path.join(dir, 'README.md');
    let text = fs.readFileSync(readmePath, 'utf8');
    text = text.replace('version-' + VERSION + '-', 'version-8.56.0-');
    text = text.replace(/releases\/tag\/v\d+\.\d+\.\d+/g, 'releases/tag/v8.56.0');
    text = text.replace(/^## Current release$/m, '## Current release (stale)');
    fs.writeFileSync(readmePath, text);
    const report = runJson(dir, ['run']);
    const release = report.observation.checks.find((item) => item.name === 'readme_release');
    assert.equal(release.ok, false);
    assert.equal(report.chosen.kind, 'sync_readme_release');
    assert.equal(report.result.ok, true);
    assert.equal(report.result.changed, true);
    const fixed = fs.readFileSync(readmePath, 'utf8');
    assert.ok(fixed.includes('version-' + VERSION + '-'));
    assert.ok(fixed.includes('releases/tag/v' + VERSION));
    assert.ok(fixed.includes('## Current release\n'));
    const block = readmeTool.render(readmeTool.latestEntry(fs.readFileSync(path.join(dir, 'CHANGELOG.md'), 'utf8')), '\n');
    assert.ok(fixed.includes(block), 'the release block matches the changelog renderer');
  });
});

test('cli: sync_readme_release fails honestly when CHANGELOG is not at the version and blocks after two failures', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const memoryPath = path.join(dir, '.agent', 'memory.json');
    let mem = core.emptyMemory();
    mem = core.applyOutcome(mem, { kind: 'sync_readme_release', context: 'README.md', score: 0.5 }, { ok: false, detail: 'first failure' }, '2026-12-29T20:00:00.000Z');
    fs.writeFileSync(memoryPath, JSON.stringify(mem, null, 2) + '\n');
    const changelogPath = path.join(dir, 'CHANGELOG.md');
    fs.writeFileSync(changelogPath, fs.readFileSync(changelogPath, 'utf8').replace(/^## \d+\.\d+\.\d+ — \d{4}-\d{2}-\d{2}/m, '## 8.99.0 — 2026-12-29'));
    const first = runJson(dir, ['run']);
    assert.equal(first.chosen.kind, 'sync_readme_release');
    assert.equal(first.result.ok, false);
    assert.match(first.result.detail, /CHANGELOG\.md is at 8\.99\.0/);
    assert.equal(first.memory.blocked.length, 1, 'the second failure blocks the action');
    assert.equal(first.memory.blocked[0].kind, 'sync_readme_release');
    assert.equal(first.memory.blocked[0].context, 'README.md');
    assert.equal(first.memory.blocked[0].failures, 2);
    const second = runJson(dir, ['run']);
    assert.equal(second.chosen.kind, 'write_check_report');
    assert.equal(second.chosen.context, 'release_docs');
    assert.ok(second.report_line.includes('1 blocked'));
    const saved = JSON.parse(fs.readFileSync(memoryPath, 'utf8'));
    assert.equal(saved.stats.sync_readme_release.losses, 2);
    assert.equal(saved.blocked.length, 1);
    assert.ok(fs.readFileSync(path.join(dir, '.agent', 'check-report.md'), 'utf8').includes('release_docs'));
  });
});

test('cli: fix_readme_truth fails honestly when README names a missing npm script', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const memoryPath = path.join(dir, '.agent', 'memory.json');
    let mem = core.emptyMemory();
    mem = core.applyOutcome(mem, { kind: 'fix_readme_truth', context: 'README.md', score: 0.5 }, { ok: false, detail: 'first failure' }, '2026-12-29T20:00:00.000Z');
    fs.writeFileSync(memoryPath, JSON.stringify(mem, null, 2) + '\n');
    const readmePath = path.join(dir, 'README.md');
    fs.appendFileSync(readmePath, '\n\nRun `npm run nope` to do nothing.\n');
    const first = runJson(dir, ['run']);
    const truth = first.observation.checks.find((item) => item.name === 'readme_truth');
    assert.equal(truth.ok, false);
    assert.ok(truth.detail.includes('nope'));
    assert.equal(first.chosen.kind, 'fix_readme_truth');
    assert.equal(first.result.ok, false);
    assert.match(first.result.detail, /npm scripts that do not exist: nope/);
    assert.equal(first.memory.blocked.length, 1, 'the second failure blocks the action');
    const second = runJson(dir, ['run']);
    assert.equal(second.chosen.kind, 'write_check_report');
    assert.equal(second.chosen.context, 'repo');
    assert.equal(second.memory.blocked.length, 1);
    assert.equal(second.memory.blocked[0].kind, 'fix_readme_truth');
  });
});

test('cli: fix_agent_docs adds the README, src/README and SECURITY agent text', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const readmePath = path.join(dir, 'README.md');
    let readme = fs.readFileSync(readmePath, 'utf8');
    const start = readme.indexOf('## Repo agent');
    const end = readme.indexOf('## What it does not do');
    assert.ok(start >= 0 && end > start);
    readme = readme.slice(0, start) + readme.slice(end);
    fs.writeFileSync(readmePath, readme);
    const srcReadmePath = path.join(dir, 'src', 'README.md');
    fs.writeFileSync(srcReadmePath, fs.readFileSync(srcReadmePath, 'utf8').split('\n').filter((line) => !line.includes('| `agent.js` |')).join('\n'));
    const securityPath = path.join(dir, 'SECURITY.md');
    fs.writeFileSync(securityPath, '# Security policy\n\n## What the script already guarantees\n\n- No telemetry.\n');
    const report = runJson(dir, ['run']);
    const docs = report.observation.checks.find((item) => item.name === 'agent_docs');
    assert.equal(docs.ok, false);
    assert.equal(report.chosen.kind, 'fix_agent_docs');
    assert.equal(report.result.ok, true);
    assert.equal(report.result.changed, true);
    const fixedReadme = fs.readFileSync(readmePath, 'utf8');
    assert.ok(fixedReadme.includes('## Repo agent'));
    assert.ok(fixedReadme.includes('node tools/agent-cli.mjs run'));
    assert.ok(fixedReadme.includes('.agent/memory.json'));
    assert.ok(fixedReadme.includes('hit rate NN% (wins/tries)'));
    assert.ok(fixedReadme.includes('## What it does not do'), 'the rest of the README stays');
    assert.ok(fs.readFileSync(srcReadmePath, 'utf8').includes('| `agent.js` |'));
    const fixedSecurity = fs.readFileSync(securityPath, 'utf8');
    assert.ok(fixedSecurity.includes('nw.agent'));
    assert.ok(fixedSecurity.includes('tools/agent-cli.mjs'));
  });
});

test('cli: repair_memory archives bad memory and starts fresh', () => {
  withFixture((dir) => {
    fs.mkdirSync(path.join(dir, '.agent'), { recursive: true });
    const memoryPath = path.join(dir, '.agent', 'memory.json');
    fs.writeFileSync(memoryPath, '{bad json');
    const report = runJson(dir, ['run']);
    assert.equal(report.chosen.kind, 'repair_memory');
    assert.equal(report.result.ok, true);
    assert.equal(report.result.changed, true);
    assert.match(report.result.detail, /archived to memory\.archive-.*\.json and reset/);
    const archives = fs.readdirSync(path.join(dir, '.agent')).filter((name) => name.startsWith('memory.archive-'));
    assert.equal(archives.length, 1);
    assert.equal(fs.readFileSync(path.join(dir, '.agent', archives[0]), 'utf8'), '{bad json', 'the bad memory is kept in the archive');
    const mem = JSON.parse(fs.readFileSync(memoryPath, 'utf8'));
    assert.equal(core.validateMemory(mem).ok, true);
    assert.equal(mem.stats.repair_memory.wins, 1);
    assert.equal(mem.history.length, 1);
  });
});

test('cli: refresh_research_index creates the index and is idempotent', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const indexPath = path.join(dir, 'docs', 'research', 'INDEX.md');
    fs.rmSync(indexPath, { force: true });
    const first = runJson(dir, ['run']);
    const index = first.observation.checks.find((item) => item.name === 'research_index');
    assert.equal(index.ok, false);
    assert.equal(index.detail, 'docs/research/INDEX.md is missing');
    assert.equal(first.chosen.kind, 'refresh_research_index');
    assert.equal(first.result.ok, true);
    assert.equal(first.result.changed, true);
    const text = fs.readFileSync(indexPath, 'utf8');
    assert.ok(text.startsWith('# Research notes'));
    assert.ok(text.includes('| ' + VERSION + ' | [round-' + VERSION + '.md](round-' + VERSION + '.md) |'));
    assert.ok(text.indexOf('round-' + VERSION + '.md') < text.indexOf('round-8.57.0.md'), 'newest round is listed first');
    const second = runJson(dir, ['run']);
    assert.equal(second.observation.checks.find((item) => item.name === 'research_index').ok, true);
    assert.equal(second.chosen.kind, 'write_check_report');
    assert.equal(second.chosen.context, 'repo');
    fs.appendFileSync(indexPath, '\nstale line\n');
    const stale = runJson(dir, ['run']);
    assert.equal(stale.observation.checks.find((item) => item.name === 'research_index').ok, false);
    assert.equal(stale.chosen.kind, 'refresh_research_index');
    assert.equal(stale.result.changed, true);
    assert.ok(!fs.readFileSync(indexPath, 'utf8').includes('stale line'));
  });
});

test('cli: memory_health catches bad tries and compact_memory fixes it', () => {
  withFixture((dir) => {
    const memoryPath = path.join(dir, '.agent', 'memory.json');
    fs.mkdirSync(path.join(dir, '.agent'), { recursive: true });
    const mem = core.emptyMemory();
    mem.stats.fix = { wins: 2, losses: 1, tries: 9, last: '2026-12-29T20:00:00.000Z' };
    mem.stats.empty = { wins: 0, losses: 0, tries: 0, last: '' };
    mem.history.push(
      { ts: '2026-12-29T20:00:00.000Z', kind: 'fix', context: 'repo', score: 0.5, ok: true, detail: 'ok' },
      { ts: '2026-12-29T20:01:00.000Z', kind: 'fix', context: 'repo', score: 0.5, ok: true, detail: 'ok' },
      { ts: '2026-12-29T20:02:00.000Z', kind: 'fix', context: 'repo', score: 0.5, ok: false, detail: 'no' },
    );
    fs.writeFileSync(memoryPath, JSON.stringify(mem, null, 2) + '\n');
    const first = runJson(dir, ['run']);
    assert.equal(first.observation.checks.find((item) => item.name === 'memory_valid').ok, true, 'the shape is still valid');
    const health = first.observation.checks.find((item) => item.name === 'memory_health');
    assert.equal(health.ok, false);
    assert.match(health.detail, /fix tries 9 != wins \+ losses 3/);
    assert.equal(first.chosen.kind, 'compact_memory');
    assert.equal(first.result.ok, true);
    assert.equal(first.result.changed, true);
    assert.match(first.result.detail, /fixed tries for fix/);
    const saved = JSON.parse(fs.readFileSync(memoryPath, 'utf8'));
    assert.equal(saved.stats.fix.tries, 3);
    assert.equal(saved.stats.empty, undefined, 'the empty kind is dropped');
    assert.equal(saved.stats.compact_memory.wins, 1, 'the agent records its own win');
    assert.equal(core.validateMemory(saved).ok, true);
    const second = runJson(dir, ['run']);
    assert.equal(second.observation.checks.find((item) => item.name === 'memory_health').ok, true);
    assert.equal(second.chosen.kind, 'write_check_report');
    assert.equal(second.chosen.context, 'repo');
  });
});

test('cli: build_fresh failure suppresses the redundant checksum action', () => {
  withFixture((dir) => {
    seedMemory(dir);
    fs.appendFileSync(path.join(dir, 'src', '20-utils.js'), '\n// agent rule test marker\n');
    fs.writeFileSync(path.join(dir, 'SHA256SUMS.txt'), '0'.repeat(64) + ' *nitro-wraith.user.js\n' + '0'.repeat(64) + ' *nitro-wraith.meta.js\n');
    const report = runJson(dir, ['run']);
    assert.equal(report.observation.checks.find((item) => item.name === 'build_fresh').ok, false);
    assert.equal(report.observation.checks.find((item) => item.name === 'checksums').ok, false);
    const kinds = report.candidates.map((item) => item.kind);
    assert.ok(kinds.includes('build_bundle'));
    assert.ok(!kinds.includes('refresh_checksums'), 'build_bundle also refreshes the checksums');
    assert.equal(report.chosen.kind, 'build_bundle');
    assert.equal(report.result.ok, true);
    assert.equal(report.result.changed, true);
  });
});

test('cli: changelog_format catches a bad heading and routes the fix', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const changelogPath = path.join(dir, 'CHANGELOG.md');
    const old = fs.readFileSync(changelogPath, 'utf8');
    fs.writeFileSync(changelogPath, old.replace('## 8.57.0 — 2026-12-29', '## 8.57.0 - 2026-12-29'));
    const first = runJson(dir, ['run']);
    const format = first.observation.checks.find((item) => item.name === 'changelog_format');
    assert.equal(format.ok, false);
    assert.match(format.detail, /bad heading/);
    assert.equal(first.chosen.kind, 'fix_changelog_heading');
    assert.equal(first.chosen.context, 'CHANGELOG.md');
    assert.equal(first.result.ok, true);
    assert.ok(fs.readFileSync(changelogPath, 'utf8').includes('## 8.57.0 — 2026-12-29'));
    fs.writeFileSync(changelogPath, old.replace('## 8.57.0 — 2026-12-29', '## Release notes'));
    const second = runJson(dir, ['run']);
    const bad = second.observation.checks.find((item) => item.name === 'changelog_format');
    assert.equal(bad.ok, false);
    assert.match(bad.detail, /bad heading: ## Release notes/);
    assert.equal(second.chosen.kind, 'write_check_report');
    assert.equal(second.chosen.context, 'changelog_format');
  });
});

test('cli: sort_changelog fixes swapped entries and fails honestly on a version ahead of the userscript', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const changelogPath = path.join(dir, 'CHANGELOG.md');
    const old = fs.readFileSync(changelogPath, 'utf8');
    let swapped = old.replace('## 8.56.0 — 2026-12-29', '## 8.55.0 — 2026-12-29');
    swapped = swapped.replace('## 8.55.0 — 2026-12-29\n\n- League page fallback', '## 8.56.0 — 2026-12-29\n\n- League page fallback');
    fs.writeFileSync(changelogPath, swapped);
    const first = runJson(dir, ['run']);
    const format = first.observation.checks.find((item) => item.name === 'changelog_format');
    assert.equal(format.ok, false);
    assert.match(format.detail, /8\.56\.0 is listed after 8\.55\.0/);
    assert.equal(first.chosen.kind, 'sort_changelog');
    assert.equal(first.chosen.context, 'CHANGELOG.md');
    assert.equal(first.result.ok, true);
    assert.equal(first.result.changed, true);
    assert.match(first.result.detail, /sorted the changelog entries newest first/);
    const sorted = fs.readFileSync(changelogPath, 'utf8');
    assert.ok(sorted.indexOf('## 8.56.0 — 2026-12-29') < sorted.indexOf('## 8.55.0 — 2026-12-29'));
    assert.ok(sorted.indexOf('## ' + VERSION + ' — ') < sorted.indexOf('## 8.59.0 — 2026-12-30'));
    const again = runJson(dir, ['run']);
    assert.equal(again.observation.checks.find((item) => item.name === 'changelog_format').ok, true);
    fs.writeFileSync(changelogPath, old.replace('## 8.57.0 — 2026-12-29', '## 8.99.0 — 2026-12-29'));
    const ahead = runJson(dir, ['run']);
    const bad = ahead.observation.checks.find((item) => item.name === 'changelog_format');
    assert.equal(bad.ok, false);
    assert.match(bad.detail, /8\.99\.0 is listed after/);
    assert.equal(ahead.chosen.kind, 'sort_changelog');
    assert.equal(ahead.result.ok, false);
    assert.match(ahead.result.detail, /8\.99\.0 ahead of the userscript/);
    assert.ok(fs.readFileSync(changelogPath, 'utf8').includes('## 8.99.0 — 2026-12-29'), 'the changelog is left alone');
  });
});

test('cli: docs_links catches a broken relative link and writes a check report', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const readmePath = path.join(dir, 'README.md');
    const old = fs.readFileSync(readmePath, 'utf8');
    fs.appendFileSync(readmePath, '\n\nSee [the missing guide](docs/not-there.md).\n');
    const first = runJson(dir, ['run']);
    const links = first.observation.checks.find((item) => item.name === 'docs_links');
    assert.equal(links.ok, false);
    assert.match(links.detail, /README\.md -> docs\/not-there\.md is missing/);
    assert.equal(first.chosen.kind, 'write_check_report');
    assert.equal(first.chosen.context, 'docs_links');
    assert.equal(first.result.ok, true);
    assert.ok(fs.readFileSync(path.join(dir, '.agent', 'check-report.md'), 'utf8').includes('| `docs_links` | no |'));
    fs.writeFileSync(readmePath, old);
    const fixed = runJson(dir, ['run']);
    const ok = fixed.observation.checks.find((item) => item.name === 'docs_links');
    assert.equal(ok.ok, true);
    assert.match(ok.detail, /relative links in \d+ markdown files resolve/);
    assert.equal(fixed.chosen.kind, 'write_check_report');
    assert.equal(fixed.chosen.context, 'repo');
    assert.equal(fixed.result.changed, true, 'the report is refreshed after the link is fixed');
  });
});

test('cli: script_paths catches duplicate and missing script steps and dedupe_scripts fixes the repeats', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const pkgPath = path.join(dir, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    pkg.scripts.demo = 'node tools/build.js --check && node tools/check-english.js && node tools/build.js --check';
    pkg.scripts.broken = 'node tools/does-not-exist.js';
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
    const first = runJson(dir, ['run']);
    const check = first.observation.checks.find((item) => item.name === 'script_paths');
    assert.equal(check.ok, false);
    assert.match(check.detail, /script demo lists 1 duplicate step/);
    assert.equal(first.chosen.kind, 'dedupe_scripts');
    assert.equal(first.chosen.context, 'package.json');
    assert.equal(first.result.ok, false, 'a missing file still fails honestly after the duplicate is removed');
    assert.equal(first.result.changed, true);
    const nextPkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    assert.equal(nextPkg.scripts.demo, 'node tools/build.js --check && node tools/check-english.js', 'the duplicate step is removed and the order is kept');
    assert.equal(nextPkg.scripts.broken, 'node tools/does-not-exist.js');
    const second = runJson(dir, ['run']);
    const after = second.observation.checks.find((item) => item.name === 'script_paths');
    assert.equal(after.ok, false);
    assert.match(after.detail, /script broken names a missing file tools\/does-not-exist\.js/);
    assert.equal(second.chosen.kind, 'write_check_report');
    assert.equal(second.chosen.context, 'script_paths');
  });
});

test('cli: agent_docs requires the new agent checks in the README', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const readmePath = path.join(dir, 'README.md');
    const old = fs.readFileSync(readmePath, 'utf8');
    assert.ok(old.includes('changelog with `sort_changelog`'));
    assert.ok(old.includes('set top-level workflow permissions with'));
    assert.ok(old.includes('`fix_workflow_permissions`, add missing tool syntax checks with `add_tool_checks`,'));
    assert.ok(old.includes('add missing test syntax checks with `add_test_checks`,'));
    assert.ok(old.includes('remove duplicate script steps with `dedupe_scripts`,'));
    assert.ok(old.includes('the gitignore guard (`gitignore_guard`), the tool syntax'));
    assert.ok(old.includes('(`tool_checks`), the test syntax checks (`test_checks`), the docs'));
    assert.ok(old.includes('(`research_notes`), the English'));
    assert.ok(old.includes('(`test_manifest`). The observation'));
    assert.ok(old.includes('`create_research_note`, add missing unit test files with'));
    assert.ok(old.includes('`add_test_files`, write the check report'));
    assert.ok(old.includes('(`package_meta`), the lock metadata (`lock_meta`), the docs suites check (`suites_doc`),'));
    assert.ok(old.includes('sync the lock metadata with `sync_lock_meta`, rebuild the bundle, refresh'));
    assert.ok(old.includes('sync the docs suites table with `fix_suites_doc`,'));
    assert.ok(old.includes('fix the package metadata with `fix_package_meta`'));
    fs.writeFileSync(readmePath, old.replace('changelog with `sort_changelog`', 'changelog with `sort entries`').replace('`fix_gitignore`, set top-level workflow permissions with', '`ignore fixer`, set top-level workflow permissions with').replace('`fix_workflow_permissions`, add missing tool syntax checks with `add_tool_checks`,', '`workflow fixer`, add missing tool syntax checks with `tool fixer`,').replace('add missing test syntax checks with `add_test_checks`,', 'add missing test syntax checks with `test fixer`,').replace('remove duplicate script steps with `dedupe_scripts`,', 'remove duplicate script steps with `dedupe`,').replace('the gitignore guard (`gitignore_guard`), the tool syntax', 'the ignore guard, the tool syntax').replace('(`tool_checks`), the test syntax checks (`test_checks`), the docs', '(`tool check`), the test syntax checks (`test check`), the docs').replace('(`research_notes`), the English', '(`note check`), the English').replace('(`test_manifest`). The observation', '(`manifest check`). The observation').replace('`create_research_note`, add missing unit test files with', '`note action`, add missing unit test files with').replace('`add_test_files`, write the check report', '`test adder`, write the check report').replace('(`package_meta`), the lock metadata (`lock_meta`), the docs suites check (`suites_doc`),', '(`pkg check`),').replace('sync the lock metadata with `sync_lock_meta`, rebuild the bundle, refresh', 'sync lock meta, rebuild the bundle, refresh').replace('sync the docs suites table with `fix_suites_doc`,', 'sync docs table,').replace('fix the package metadata with `fix_package_meta`', 'fix the package metadata'));
    const first = runJson(dir, ['run']);
    const docs = first.observation.checks.find((item) => item.name === 'agent_docs');
    assert.equal(docs.ok, false);
    assert.match(docs.detail, /README does not mention sort_changelog/);
    assert.match(docs.detail, /README does not mention dedupe_scripts/);
    assert.match(docs.detail, /README does not mention gitignore_guard/);
    assert.match(docs.detail, /README does not mention fix_gitignore/);
    assert.match(docs.detail, /README does not mention tool_checks/);
    assert.match(docs.detail, /README does not mention add_tool_checks/);
    assert.match(docs.detail, /README does not mention test_checks/);
    assert.match(docs.detail, /README does not mention add_test_checks/);
    assert.match(docs.detail, /README does not mention research_notes/);
    assert.match(docs.detail, /README does not mention create_research_note/);
    assert.match(docs.detail, /README does not mention test_manifest/);
    assert.match(docs.detail, /README does not mention add_test_files/);
    assert.match(docs.detail, /README does not mention package_meta/);
    assert.match(docs.detail, /README does not mention lock_meta/);
    assert.match(docs.detail, /README does not mention sync_lock_meta/);
    assert.match(docs.detail, /README does not mention suites_doc/);
    assert.match(docs.detail, /README does not mention fix_suites_doc/);
    assert.match(docs.detail, /README does not mention fix_package_meta/);
    assert.equal(first.chosen.kind, 'fix_agent_docs');
    assert.equal(first.result.ok, true);
    assert.equal(first.result.changed, true);
    const fixedReadme = fs.readFileSync(readmePath, 'utf8');
    assert.ok(fixedReadme.includes('sort_changelog'));
    assert.ok(fixedReadme.includes('dedupe_scripts'));
    assert.ok(fixedReadme.includes('gitignore_guard'));
    assert.ok(fixedReadme.includes('fix_gitignore'));
    assert.ok(fixedReadme.includes('tool_checks'));
    assert.ok(fixedReadme.includes('add_tool_checks'));
    assert.ok(fixedReadme.includes('test_checks'));
    assert.ok(fixedReadme.includes('add_test_checks'));
    assert.ok(fixedReadme.includes('research_notes'));
    assert.ok(fixedReadme.includes('create_research_note'));
    assert.ok(fixedReadme.includes('test_manifest'));
    assert.ok(fixedReadme.includes('add_test_files'));
    assert.ok(fixedReadme.includes('package_meta'));
    assert.ok(fixedReadme.includes('lock_meta'));
    assert.ok(fixedReadme.includes('sync_lock_meta'));
    assert.ok(fixedReadme.includes('suites_doc'));
    assert.ok(fixedReadme.includes('fix_suites_doc'));
    assert.ok(fixedReadme.includes('fix_package_meta'));
    const second = runJson(dir, ['run']);
    assert.equal(second.observation.checks.find((item) => item.name === 'agent_docs').ok, true);
  });
});

test('cli: release_docs routes a missing research note to create_research_note', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const noteRel = path.join('docs', 'research', 'round-' + VERSION + '.md');
    const notePath = path.join(dir, noteRel);
    fs.rmSync(notePath);
    const first = runJson(dir, ['run']);
    const docs = first.observation.checks.find((item) => item.name === 'release_docs');
    assert.equal(docs.ok, false);
    assert.equal(docs.detail, 'missing ' + noteRel.split(path.sep).join('/'));
    assert.equal(first.chosen.kind, 'create_research_note');
    assert.equal(first.chosen.context, 'docs/research');
    assert.equal(first.result.ok, true);
    assert.equal(first.result.changed, true);
    const written = fs.readFileSync(notePath, 'utf8');
    assert.ok(written.includes('# Round ' + VERSION));
    assert.ok(written.includes('## Sources checked'));
    assert.ok(written.includes('## What changed'));
    assert.ok(written.includes('## Verification'));
    const second = runJson(dir, ['run']);
    assert.equal(second.observation.checks.find((item) => item.name === 'release_docs').ok, true);
    assert.equal(second.observation.checks.find((item) => item.name === 'research_notes').ok, true, 'the new note names its version and has a CHANGELOG entry');
  });
});

test('cli: research_notes catches a bad note name and a note without a CHANGELOG entry', () => {
  withFixture((dir) => {
    seedMemory(dir);
    fs.writeFileSync(path.join(dir, 'docs', 'research', 'round-oops.md'), '# Round oops\n');
    const changelogPath = path.join(dir, 'CHANGELOG.md');
    fs.writeFileSync(changelogPath, fs.readFileSync(changelogPath, 'utf8').replace(/^## 8\.60\.0 — 2026-12-30\n\n/m, ''));
    const report = runJson(dir, ['run']);
    const check = report.observation.checks.find((item) => item.name === 'research_notes');
    assert.equal(check.ok, false);
    assert.match(check.detail, /round-8\.60\.0\.md has no CHANGELOG entry/);
    assert.match(check.detail, /round-oops\.md has a bad name/);
    assert.equal(report.chosen.kind, 'write_check_report');
    assert.equal(report.chosen.context, 'research_notes');
  });
});

test('cli: fix_changelog_heading fixes a hyphen heading and fails honestly on other problems', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const changelogPath = path.join(dir, 'CHANGELOG.md');
    const old = fs.readFileSync(changelogPath, 'utf8');
    fs.writeFileSync(changelogPath, old.replace('## 8.57.0 — 2026-12-29', '## 8.57.0 - 2026-12-29'));
    const first = runJson(dir, ['run']);
    const format = first.observation.checks.find((item) => item.name === 'changelog_format');
    assert.match(format.detail, /bad heading: ## 8\.57\.0 - 2026-12-29/);
    assert.equal(first.chosen.kind, 'fix_changelog_heading');
    assert.equal(first.result.ok, true);
    assert.equal(first.result.changed, true);
    assert.match(first.result.detail, /fixed 1 changelog heading/);
    const fixed = fs.readFileSync(changelogPath, 'utf8');
    assert.ok(fixed.includes('## 8.57.0 — 2026-12-29'));
    assert.ok(!fixed.includes('## 8.57.0 - 2026-12-29'));
    const again = runJson(dir, ['run']);
    assert.equal(again.observation.checks.find((item) => item.name === 'changelog_format').ok, true);
    fs.writeFileSync(changelogPath, old.replace('## 8.57.0 — 2026-12-29', '## Release notes'));
    const third = runJson(dir, ['run']);
    const bad = third.observation.checks.find((item) => item.name === 'changelog_format');
    assert.equal(bad.ok, false);
    assert.match(bad.detail, /bad heading: ## Release notes/);
    assert.equal(third.chosen.kind, 'write_check_report');
    assert.equal(third.chosen.context, 'changelog_format');
    assert.equal(third.result.ok, true);
  });
});

test('cli: workflow_pins catches an unpinned action and writes a check report', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const workflowPath = path.join(dir, '.github', 'workflows', 'check.yml');
    const old = fs.readFileSync(workflowPath, 'utf8');
    const pinned = old.match(/uses: actions\/checkout@[0-9a-f]{40} # v7\.0\.1/);
    assert.ok(pinned, 'the fixture has a pinned checkout action');
    fs.writeFileSync(workflowPath, old.replace(pinned[0], 'uses: actions/checkout@v7.0.1'));
    const first = runJson(dir, ['run']);
    const pins = first.observation.checks.find((item) => item.name === 'workflow_pins');
    assert.equal(pins.ok, false);
    assert.match(pins.detail, /check\.yml:\d+ is not pinned to a SHA/);
    assert.equal(first.chosen.kind, 'write_check_report');
    assert.equal(first.chosen.context, 'workflow_pins');
    assert.equal(first.result.ok, true);
    assert.equal(first.result.changed, true);
    const report = fs.readFileSync(path.join(dir, '.agent', 'check-report.md'), 'utf8');
    assert.ok(report.includes('| `workflow_pins` | no |'));
    fs.writeFileSync(workflowPath, old);
    const fixed = runJson(dir, ['run']);
    const ok = fixed.observation.checks.find((item) => item.name === 'workflow_pins');
    assert.equal(ok.ok, true);
    assert.match(ok.detail, /action pins across \d+ workflows are SHA pinned/);
    assert.equal(fixed.chosen.kind, 'write_check_report');
    assert.equal(fixed.chosen.context, 'repo');
    assert.equal(fixed.result.changed, true, 'the report is refreshed after the pin is fixed');
  });
});

test('cli: check_report detects a stale report and refreshes it', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const reportPath = path.join(dir, '.agent', 'check-report.md');
    const first = runJson(dir, ['run']);
    const missing = first.observation.checks.find((item) => item.name === 'check_report');
    assert.equal(missing.ok, false);
    assert.equal(missing.detail, 'check report is missing');
    assert.equal(first.chosen.kind, 'write_check_report');
    assert.equal(first.chosen.context, 'repo');
    assert.equal(first.result.changed, true);
    const report = fs.readFileSync(reportPath, 'utf8');
    assert.ok(report.includes('Version: ' + VERSION));
    assert.ok(report.includes('| `workflow_pins` | yes |'));
    assert.ok(!report.includes('| `check_report` |'), 'the report does not list its own check');
    const second = runJson(dir, ['run']);
    const current = second.observation.checks.find((item) => item.name === 'check_report');
    assert.equal(current.ok, true);
    assert.equal(current.detail, 'check report matches the current checks');
    assert.equal(second.chosen.kind, 'write_check_report');
    assert.equal(second.chosen.context, 'repo');
    assert.equal(second.result.changed, false, 'the report is not rewritten when it matches');
    fs.appendFileSync(reportPath, '\nstale line\n');
    const third = runJson(dir, ['run']);
    assert.equal(third.observation.checks.find((item) => item.name === 'check_report').ok, true, 'extra lines outside the check rows do not make it stale');
    fs.writeFileSync(reportPath, report.replace('| `tests` | yes |', '| `tests` | no |'));
    const fourth = runJson(dir, ['run']);
    const stale = fourth.observation.checks.find((item) => item.name === 'check_report');
    assert.equal(stale.ok, false);
    assert.equal(stale.detail, 'check report is stale for: tests');
    assert.equal(fourth.chosen.kind, 'write_check_report');
    assert.equal(fourth.chosen.context, 'repo');
    assert.equal(fourth.result.changed, true);
    assert.ok(fs.readFileSync(reportPath, 'utf8').includes('| `tests` | yes |'));
  });
});

test('cli: the English check catches a Spanish leftover and writes a check report', () => {
  withFixture((dir) => {
    seedMemory(dir);
    fs.appendFileSync(path.join(dir, 'src', '20-utils.js'), '\n// la carrera\n');
    build.write({ root: dir, quiet: true });
    const report = runJson(dir, ['run']);
    const english = report.observation.checks.find((item) => item.name === 'english');
    assert.equal(english.ok, false);
    assert.ok(english.detail.length > 0);
    assert.equal(report.observation.checks.find((item) => item.name === 'build_fresh').ok, true);
    assert.equal(report.chosen.kind, 'write_check_report');
    assert.equal(report.chosen.context, 'english');
    assert.equal(report.result.ok, true);
    assert.equal(report.result.changed, true);
    const checkReport = fs.readFileSync(path.join(dir, '.agent', 'check-report.md'), 'utf8');
    assert.ok(checkReport.includes('# Check report'));
    assert.ok(checkReport.includes('`english`'));
    assert.ok(checkReport.includes('| `english` | no |'));
    const again = runJson(dir, ['run']);
    assert.equal(again.chosen.kind, 'write_check_report');
    assert.equal(again.chosen.context, 'english');
    assert.equal(again.result.ok, true);
    assert.equal(again.result.changed, false, 'the same report is not rewritten');
  });
});

test('cli: status and reset-memory archive memory and start fresh', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const memoryPath = path.join(dir, '.agent', 'memory.json');
    let mem = core.emptyMemory();
    mem = core.applyOutcome(mem, { kind: 'repair_memory', context: 'memory', score: 0.5 }, { ok: true, detail: 'memory started' }, '2026-12-29T20:00:00.000Z');
    fs.writeFileSync(memoryPath, JSON.stringify(mem, null, 2) + '\n');
    const status = runJson(dir, ['status']);
    assert.equal(status.tries, 1);
    assert.equal(status.wins, 1);
    assert.equal(status.hit_rate, 1);
    assert.equal(status.per_kind.repair_memory.rate, 2 / 3);
    assert.equal(status.per_kind.repair_memory.trend, 'flat');
    assert.ok(status.per_kind.repair_memory.learned_rate > 0.5 && status.per_kind.repair_memory.learned_rate < 0.6, 'one win keeps the learned rate near the prior');
    assert.equal(status.last.kind, 'repair_memory');
    const statusText = runCli(dir, ['status']);
    assert.equal(statusText.status, 0, statusText.stderr || statusText.stdout);
    assert.match(statusText.stdout, /trend flat, learned \d+%/);
    const reset = runJson(dir, ['reset-memory']);
    assert.match(reset.archived, /^\.agent\/memory\.archive-.*\.json$/);
    assert.ok(fs.existsSync(path.join(dir, reset.archived)));
    const archived = JSON.parse(fs.readFileSync(path.join(dir, reset.archived), 'utf8'));
    assert.equal(archived.stats.repair_memory.wins, 1);
    const fresh = JSON.parse(fs.readFileSync(memoryPath, 'utf8'));
    assert.deepEqual(fresh, core.emptyMemory());
    assert.deepEqual(JSON.parse(JSON.stringify(reset.memory)), core.emptyMemory());
  });
});

test('cli: package_meta catches bad metadata and fix_package_meta restores it', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const pkgPath = path.join(dir, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    pkg.name = 'other-name';
    pkg.private = false;
    pkg.license = 'ISC';
    pkg.author = 'someone';
    pkg.repository = { type: 'git', url: 'https://example.com/other.git' };
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
    const first = runJson(dir, ['run']);
    const meta = first.observation.checks.find((item) => item.name === 'package_meta');
    assert.equal(meta.ok, false);
    assert.match(meta.detail, /package name is other-name/);
    assert.match(meta.detail, /package is not private/);
    assert.equal(first.chosen.kind, 'fix_package_meta');
    assert.equal(first.chosen.context, 'package.json');
    assert.equal(first.result.ok, true);
    assert.equal(first.result.changed, true);
    const fixed = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    assert.equal(fixed.name, 'nitro-wraith');
    assert.equal(fixed.private, true);
    assert.equal(fixed.license, 'MIT');
    assert.equal(fixed.author, 'ezurinho');
    assert.equal(fixed.repository.url, 'git+https://github.com/ezurinho/nitro-wraith.git');
    const second = runJson(dir, ['run']);
    assert.equal(second.observation.checks.find((item) => item.name === 'package_meta').ok, true);
  });
});

test('cli: package_meta reports a missing license and writes a check report', () => {
  withFixture((dir) => {
    seedMemory(dir);
    fs.writeFileSync(path.join(dir, 'LICENSE'), 'All rights reserved.\n');
    const first = runJson(dir, ['run']);
    const meta = first.observation.checks.find((item) => item.name === 'package_meta');
    assert.equal(meta.ok, false);
    assert.match(meta.detail, /LICENSE is missing or not MIT/);
    assert.equal(first.chosen.kind, 'write_check_report');
    assert.equal(first.chosen.context, 'package_meta');
    assert.equal(first.result.ok, true);
  });
});

test('cli: lock_meta catches drifted lock metadata and sync_lock_meta restores it', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const lockPath = path.join(dir, 'package-lock.json');
    const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    lock.name = 'other-name';
    delete lock.packages[''].license;
    lock.packages[''].engines = { node: '>=20' };
    lock.packages[''].devDependencies = {};
    fs.writeFileSync(lockPath, JSON.stringify(lock, null, 2) + '\n');
    const first = runJson(dir, ['run']);
    const meta = first.observation.checks.find((item) => item.name === 'lock_meta');
    assert.equal(meta.ok, false);
    assert.match(meta.detail, /lock name is other-name/);
    assert.match(meta.detail, /lock license is missing/);
    assert.match(meta.detail, /lock engines do not match package\.json/);
    assert.equal(first.chosen.kind, 'sync_lock_meta');
    assert.equal(first.chosen.context, 'package-lock.json');
    assert.equal(first.result.ok, true);
    assert.equal(first.result.changed, true);
    assert.match(first.result.detail, /lock metadata updated: name, license, engines, devDependencies/);
    const fixed = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    assert.equal(fixed.name, 'nitro-wraith');
    assert.equal(fixed.packages[''].license, 'MIT');
    assert.deepEqual(fixed.packages[''].engines, pkg.engines);
    assert.deepEqual(fixed.packages[''].devDependencies, pkg.devDependencies);
    const second = runJson(dir, ['run']);
    const after = second.observation.checks.find((item) => item.name === 'lock_meta');
    assert.equal(after.ok, true);
    assert.match(after.detail, /lock name, license, engines and devDependencies match package\.json/);
  });
});

test('cli: suites_doc catches a stale SUITES table and a missing npm script', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const suitesPath = path.join(dir, 'docs', 'SUITES.md');
    const old = fs.readFileSync(suitesPath, 'utf8');
    const stale = old.replace(/\d+ unit test files/, '17 unit test files');
    fs.writeFileSync(suitesPath, stale);
    const pkgPath = path.join(dir, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    pkg.scripts.test = pkg.scripts.test.split(' && ').filter((part) => part.trim() !== 'node tests/live/live.test.js').join(' && ');
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
    const first = runJson(dir, ['run']);
    const check = first.observation.checks.find((item) => item.name === 'suites_doc');
    assert.equal(check.ok, false);
    assert.match(check.detail, /docs\/SUITES\.md says 17 unit test files, package\.json test has \d+/);
    assert.match(check.detail, /docs\/SUITES\.md npm test row names a live test that npm test does not run/);
    assert.equal(first.chosen.kind, 'fix_suites_doc');
    assert.equal(first.chosen.context, 'docs/SUITES.md');
    assert.equal(first.result.ok, true);
    assert.equal(first.result.changed, true);
    assert.match(first.result.detail, /docs\/SUITES\.md updated: npm test row \(\d+ unit test files\)/);
    const fixed = fs.readFileSync(suitesPath, 'utf8');
    const row = fixed.split('\n').find((line) => line.startsWith('| `npm test` |'));
    assert.ok(row.includes('unit test files'));
    assert.ok(!row.includes('tests/live/'));
    const second = runJson(dir, ['run']);
    const after = second.observation.checks.find((item) => item.name === 'suites_doc');
    assert.equal(after.ok, true);
    assert.match(after.detail, /docs\/SUITES\.md matches package\.json test \(\d+ unit test files\)/);
  });
  withFixture((dir) => {
    seedMemory(dir);
    const verifyPath = path.join(dir, 'docs', 'VERIFY.md');
    fs.appendFileSync(verifyPath, '\nRun `npm run nope` to check nothing.\n');
    const report = runJson(dir, ['run']);
    const check = report.observation.checks.find((item) => item.name === 'suites_doc');
    assert.equal(check.ok, false);
    assert.match(check.detail, /docs name a missing npm script: nope \(docs\/VERIFY\.md\)/);
    assert.equal(report.chosen.kind, 'write_check_report');
    assert.equal(report.chosen.context, 'docs_commands');
    assert.equal(report.result.ok, true);
  });
});

test('cli: gitignore_guard catches a missing ignore pattern and fix_gitignore restores it', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const ignorePath = path.join(dir, '.gitignore');
    const old = fs.readFileSync(ignorePath, 'utf8');
    fs.writeFileSync(ignorePath, old.split('\n').filter((line) => line.trim() !== 'node_modules/' && line.trim() !== '.agent/*.tmp').join('\n'));
    const first = runJson(dir, ['run']);
    const guard = first.observation.checks.find((item) => item.name === 'gitignore_guard');
    assert.equal(guard.ok, false);
    assert.match(guard.detail, /\.gitignore is missing node_modules\/, \.agent\/\*\.tmp/);
    assert.equal(first.chosen.kind, 'fix_gitignore');
    assert.equal(first.chosen.context, '.gitignore');
    assert.equal(first.result.ok, true);
    assert.equal(first.result.changed, true);
    assert.match(first.result.detail, /added ignore patterns: node_modules\/, \.agent\/\*\.tmp/);
    const fixed = fs.readFileSync(ignorePath, 'utf8');
    assert.ok(fixed.includes('# Repo agent guard'));
    assert.ok(fixed.split('\n').includes('node_modules/'));
    assert.ok(fixed.split('\n').includes('.agent/*.tmp'));
    const second = runJson(dir, ['run']);
    assert.equal(second.observation.checks.find((item) => item.name === 'gitignore_guard').ok, true);
  });
});

test('cli: tool_checks catches a tool missing from the check script and add_tool_checks adds it', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const pkgPath = path.join(dir, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    const step = 'node --check tools/readme-truth.js';
    assert.ok(pkg.scripts.check.split(' && ').includes(step), 'the fixture check script syntax-checks readme-truth.js');
    pkg.scripts.check = pkg.scripts.check.split(' && ').filter((part) => part.trim() !== step).join(' && ');
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
    const first = runJson(dir, ['run']);
    const toolChecks = first.observation.checks.find((item) => item.name === 'tool_checks');
    assert.equal(toolChecks.ok, false);
    assert.match(toolChecks.detail, /check script does not syntax-check tools\/readme-truth\.js/);
    assert.equal(first.chosen.kind, 'add_tool_checks');
    assert.equal(first.chosen.context, 'package.json');
    assert.equal(first.result.ok, true);
    assert.equal(first.result.changed, true);
    assert.match(first.result.detail, /added tool syntax checks: tools\/readme-truth\.js/);
    const fixed = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    assert.ok(fixed.scripts.check.endsWith(' && node --check tools/readme-truth.js'));
    const second = runJson(dir, ['run']);
    const after = second.observation.checks.find((item) => item.name === 'tool_checks');
    assert.equal(after.ok, true);
    assert.match(after.detail, /tool files are syntax-checked by the check script/);
  });
});

test('cli: test_checks catches a test missing from the check script and add_test_checks adds it', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const pkgPath = path.join(dir, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    const step = 'node --check tests/unit/agent.test.js';
    assert.ok(pkg.scripts.check.split(' && ').includes(step), 'the fixture check script syntax-checks agent.test.js');
    pkg.scripts.check = pkg.scripts.check.split(' && ').filter((part) => part.trim() !== step).join(' && ');
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
    const first = runJson(dir, ['run']);
    const testChecks = first.observation.checks.find((item) => item.name === 'test_checks');
    assert.equal(testChecks.ok, false);
    assert.match(testChecks.detail, /check script does not syntax-check tests\/unit\/agent\.test\.js/);
    assert.equal(first.chosen.kind, 'add_test_checks');
    assert.equal(first.chosen.context, 'package.json');
    assert.equal(first.result.ok, true);
    assert.equal(first.result.changed, true);
    assert.match(first.result.detail, /added test syntax checks: 1 file/);
    const fixed = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    assert.ok(fixed.scripts.check.endsWith(' && node --check tests/unit/agent.test.js'));
    const second = runJson(dir, ['run']);
    const after = second.observation.checks.find((item) => item.name === 'test_checks');
    assert.equal(after.ok, true);
    assert.match(after.detail, /test files are syntax-checked by the check script/);
  });
});

test('cli: test_manifest catches missing unit tests and add_test_files adds them', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const pkgPath = path.join(dir, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    const remove = (script, file) => script.split(' && ').filter((part) => part.trim() !== 'node tests/unit/' + file).join(' && ');
    pkg.scripts.test = remove(pkg.scripts.test, 'race-eta.test.js');
    pkg.scripts['test:unit'] = remove(pkg.scripts['test:unit'], 'race-eta.test.js');
    pkg.scripts['test:unit'] = remove(pkg.scripts['test:unit'], 'flight-ring.test.js');
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
    const first = runJson(dir, ['run']);
    const manifest = first.observation.checks.find((item) => item.name === 'test_manifest');
    assert.equal(manifest.ok, false);
    assert.match(manifest.detail, /tests\/unit\/flight-ring\.test\.js is not in the test:unit script/);
    assert.match(manifest.detail, /tests\/unit\/race-eta\.test\.js is not in the test script/);
    assert.match(manifest.detail, /tests\/unit\/race-eta\.test\.js is not in the test:unit script/);
    assert.equal(first.chosen.kind, 'add_test_files');
    assert.equal(first.chosen.context, 'package.json');
    assert.equal(first.result.ok, true);
    assert.equal(first.result.changed, true);
    assert.match(first.result.detail, /1 to test, 2 to test:unit/);
    const fixed = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    assert.ok(fixed.scripts.test.endsWith('node tests/unit/race-eta.test.js'));
    assert.ok(fixed.scripts['test:unit'].endsWith('node tests/unit/flight-ring.test.js && node tests/unit/race-eta.test.js'));
    const second = runJson(dir, ['run']);
    assert.equal(second.observation.checks.find((item) => item.name === 'test_manifest').ok, true);
  });
});

test('cli: theme_tokens catches garage drift and sync_theme_tokens fixes it', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const garagePath = path.join(dir, 'src', '89-queue-garage-html.js');
    const old = fs.readFileSync(garagePath, 'utf8');
    const drifted = old.replace('.p[data-theme="aurora"] { --acc: #2dd4bf;', '.p[data-theme="aurora"] { --acc: #123456;');
    assert.notEqual(drifted, old, 'the fixture has the aurora token to drift');
    fs.writeFileSync(garagePath, drifted);
    build.write({ root: dir, quiet: true });
    const dry = runJson(dir, ['run', '--dry-run']);
    const check = dry.observation.checks.find((item) => item.name === 'theme_tokens');
    assert.equal(check.ok, false);
    assert.match(check.detail, /aurora --acc: panel #2dd4bf vs garage #123456/);
    assert.equal(dry.chosen.kind, 'sync_theme_tokens');
    assert.equal(dry.chosen.context, 'theme_tokens');
    assert.equal(dry.chosen.base, 0.64);
    const run = runJson(dir, ['run']);
    assert.equal(run.result.ok, true);
    assert.equal(run.result.changed, true);
    assert.match(run.result.detail, /synced the garage theme tokens/);
    const fixed = fs.readFileSync(garagePath, 'utf8');
    assert.ok(fixed.includes('.p[data-theme="aurora"] { --acc: #2dd4bf;'), 'the garage token is restored');
    const after = runJson(dir, ['run', '--dry-run']);
    assert.equal(after.observation.checks.find((item) => item.name === 'theme_tokens').ok, true);
  });
});

test('cli: module_docs catches a missing module row and fix_module_docs restores the order', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const readmePath = path.join(dir, 'src', 'README.md');
    const old = fs.readFileSync(readmePath, 'utf8');
    const row = (old.match(/^\| `29-presets\.js` \|[^\n]*\n/m) || [''])[0];
    assert.ok(row, 'the fixture has the 29-presets.js row');
    fs.writeFileSync(readmePath, old.replace(row, ''));
    const dry = runJson(dir, ['run', '--dry-run']);
    const check = dry.observation.checks.find((item) => item.name === 'module_docs');
    assert.equal(check.ok, false);
    assert.match(check.detail, /src\/README\.md module #5 is 30-profile\.js, build order has 29-presets\.js/);
    assert.equal(dry.chosen.kind, 'fix_module_docs');
    assert.equal(dry.chosen.context, 'src/README.md');
    assert.equal(dry.chosen.base, 0.63);
    const run = runJson(dir, ['run']);
    assert.equal(run.result.ok, true);
    assert.equal(run.result.changed, true);
    assert.match(run.result.detail, /src\/README\.md module table updated \(\d+ modules\)/);
    const fixed = fs.readFileSync(readmePath, 'utf8');
    assert.ok(fixed.includes('| `29-presets.js` | Module in the build order |'), 'the removed row is back with a safe description');
    assert.ok(fixed.indexOf('| `29-presets.js` |') < fixed.indexOf('| `30-profile.js` |'), 'the module order matches the build');
    const after = runJson(dir, ['run', '--dry-run']);
    assert.equal(after.observation.checks.find((item) => item.name === 'module_docs').ok, true);
  });
});

test('cli: workflow_permissions catches a workflow without permissions and fix_workflow_permissions adds it', () => {
  withFixture((dir) => {
    seedMemory(dir);
    const workflowPath = path.join(dir, '.github', 'workflows', 'check.yml');
    const before = fs.readFileSync(workflowPath, 'utf8');
    const stripped = before.replace(/^permissions:\n  contents: read\n\n/m, '');
    assert.notEqual(stripped, before, 'the fixture workflow had a permissions block');
    assert.equal(/^permissions:/m.test(stripped), false);
    fs.writeFileSync(workflowPath, stripped);
    const dry = runJson(dir, ['run', '--dry-run']);
    const check = dry.observation.checks.find((item) => item.name === 'workflow_permissions');
    assert.equal(check.ok, false);
    assert.match(check.detail, /check\.yml has no top-level permissions/);
    assert.equal(dry.chosen.kind, 'fix_workflow_permissions');
    assert.equal(dry.chosen.context, '.github/workflows');
    assert.equal(dry.chosen.base, 0.61);
    const run = runJson(dir, ['run']);
    assert.equal(run.result.ok, true);
    assert.equal(run.result.changed, true);
    assert.match(run.result.detail, /added top-level permissions to check\.yml/);
    const fixed = fs.readFileSync(workflowPath, 'utf8');
    assert.match(fixed, /^permissions:\n  contents: read\n\n/m);
    assert.match(fixed, /^jobs:\n/m);
    const after = runJson(dir, ['run', '--dry-run']);
    assert.equal(after.observation.checks.find((item) => item.name === 'workflow_permissions').ok, true);
  });
});

test('cli: the real repo passes its own checks in a dry run', () => {
  const res = runCli(ROOT, ['run', '--dry-run', '--no-tests', '--offline', '--json']);
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const report = JSON.parse(res.stdout);
  assert.equal(report.dry_run, true);
  assert.equal(report.observation.version, VERSION);
  for (const item of report.observation.checks) {
    if (item.name === 'memory_valid') continue;
    assert.equal(item.ok, true, item.name + ': ' + item.detail);
  }
  assert.equal(report.observation.ci.last, 'unknown', 'offline skips the gh lookup');
  assert.ok(report.observation.ci.workflows.includes('check.yml'));
  assert.ok(report.observation.ci.workflows.includes('release.yml'));
  assert.ok(report.observation.deps.declared >= 4);
  assert.ok(report.observation.timing.total_ms >= 0);
  assert.ok(report.observation.timing.checks_ms >= 0);
  assert.equal(typeof report.observation.timing.english_ms, 'number');
});

/* ---------------- browser adapter tests ---------------- */

function browserAgent(store, options) {
  const opts = options || {};
  const localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => {
      if (opts.blocked) throw new Error('blocked');
      store.set(key, String(value));
    },
    removeItem: (key) => store.delete(key),
  };
  const window = {};
  const document = {
    getElementById: (id) => (opts.panel === false || id !== 'nt-autotyper-panel'
      ? null
      : { shadowRoot: { querySelector: (selector) => (selector === '.panel' ? {} : null) } }),
  };
  loadFragment('agent.js', ['makeNitroWraithAgentAdapter'], {
    window,
    localStorage,
    document,
    VERSION,
    PANEL_ID: 'nt-autotyper-panel',
  });
  return { agent: window.NitroWraithAgent, store, window };
}

test('browser: the adapter runs a cycle, repairs missing memory and then has nothing to do', () => {
  const store = new Map();
  const { agent } = browserAgent(store);
  assert.ok(agent, 'window.NitroWraithAgent is exposed');
  for (const name of ['observe', 'decide', 'act', 'learn', 'run_cycle', 'status', 'hit_rate']) {
    assert.equal(typeof agent[name], 'function', 'agent.' + name + ' exists');
  }
  const first = agent.run_cycle();
  assert.equal(first.chosen.kind, 'repair_memory');
  assert.equal(first.result.ok, true);
  assert.equal(first.result.changed, true);
  assert.equal(first.report_line, 'agent: repair agent memory ' + DOT + ' hit rate 100% (1/1) ' + DOT + ' 0 blocked');
  const mem = JSON.parse(store.get('nw.agent'));
  assert.equal(core.validateMemory(mem).ok, true);
  assert.equal(mem.stats.repair_memory.wins, 1);
  assert.equal(mem.history.length, 1);
  const second = agent.run_cycle();
  assert.equal(second.chosen, null);
  assert.equal(second.report_line, 'agent: nothing to do ' + DOT + ' hit rate 100% (1/1) ' + DOT + ' 0 blocked');
  assert.equal(JSON.parse(store.get('nw.agent')).history.length, 1, 'nothing to do leaves memory alone');
  const obs = agent.observe();
  assert.equal(obs.version, VERSION);
  assert.equal(obs.tests.command, 'not run in the browser');
  assert.equal(obs.checks.map((item) => item.name).join(','), 'storage,memory_valid,panel_mounted');
  assert.ok(obs.checks.every((item) => item.ok));
  assert.equal(obs.ci.last, 'unknown');
  assert.match(obs.timestamp, /^\d{4}-\d{2}-\d{2}T/);
});

test('browser: the adapter archives bad memory and drops an invalid shape', () => {
  const store = new Map([['nw.agent', 'not json']]);
  const { agent } = browserAgent(store);
  const report = agent.run_cycle();
  assert.equal(report.chosen.kind, 'repair_memory');
  assert.equal(report.result.ok, true);
  assert.equal(store.get('nw.agent.archive'), 'not json', 'the bad memory is kept');
  assert.equal(core.validateMemory(JSON.parse(store.get('nw.agent'))).ok, true);
  assert.equal(report.report_line, 'agent: repair agent memory ' + DOT + ' hit rate 100% (1/1) ' + DOT + ' 0 blocked');
});

test('browser: the adapter blocks repair_memory after two failures when storage is blocked', () => {
  const store = new Map();
  const { agent } = browserAgent(store, { blocked: true });
  const first = agent.run_cycle();
  assert.equal(first.chosen.kind, 'repair_memory');
  assert.equal(first.result.ok, false);
  assert.equal(first.result.detail, 'localStorage is blocked');
  assert.equal(first.memory.blocked.length, 0, 'one failure does not block');
  assert.equal(first.memory.tries, 1);
  const second = agent.run_cycle();
  assert.equal(second.chosen.kind, 'repair_memory');
  assert.equal(second.memory.tries, 2);
  assert.equal(second.memory.blocked.length, 1, 'two failures block the action');
  assert.equal(second.memory.blocked[0].kind, 'repair_memory');
  const third = agent.run_cycle();
  assert.equal(third.chosen, null, 'the blocked action is skipped');
  assert.equal(third.report_line, 'agent: nothing to do ' + DOT + ' hit rate 0% (0/2) ' + DOT + ' 1 blocked');
  assert.equal(third.memory.tries, 2, 'nothing to do does not add a try');
});

test('browser: the dry run decides without writing memory and the panel check reports a missing panel', () => {
  const store = new Map();
  const { agent } = browserAgent(store);
  const report = agent.run_cycle({ dryRun: true });
  assert.equal(report.dry_run, true);
  assert.equal(report.chosen.kind, 'repair_memory');
  assert.equal(report.result, null);
  assert.equal(store.has('nw.agent'), false, 'dry run writes no memory');
  assert.equal(report.report_line, 'agent: repair agent memory ' + DOT + ' hit rate 0% (0/0) ' + DOT + ' 0 blocked');
  const missing = browserAgent(new Map(), { panel: false });
  const obs = missing.agent.observe();
  const panelCheck = obs.checks.find((item) => item.name === 'panel_mounted');
  assert.equal(panelCheck.ok, false);
  assert.equal(panelCheck.detail, 'panel is not mounted');
});

/* ---------------- shipped wiring and docs ---------------- */

test('the userscript builds the repo agent core before boot and wires the panel line', () => {
  assert.equal(VERSION, '8.72.0');
  assert.ok(source('src/00-header.js').includes('// @version      8.72.0'));
  assert.ok(source('src/10-config.js').includes("const VERSION = '8.72.0';"));
  assert.ok(source('nitro-wraith.meta.js').includes('// @version      8.72.0'));
  assert.ok(build.MODULES.includes('agent.js'));
  assert.ok(build.MODULES.indexOf('agent.js') > build.MODULES.indexOf('74-panel-dom.js'));
  assert.ok(build.MODULES.indexOf('agent.js') < build.MODULES.indexOf('97-boot.js'));
  const built = source('nitro-wraith.user.js');
  assert.ok(built.includes('const NitroWraithAgentCore = (function () {'));
  assert.ok(built.includes('window.NitroWraithAgent = NitroWraithAgentCore.createAgent(makeNitroWraithAgentAdapter());'));
  assert.ok(built.includes('function runAgentCycle(options) {'));
  assert.ok(built.includes('function paintAgentLine() {'));
  assert.ok(built.includes('window.__ntaDebug.agentRun = runAgentCycle;'));
  assert.ok(source('src/80a1-panel-create.js').includes('runAgentCycle();'));
  assert.ok(source('src/80c3-panel-tail.js').includes('paintAgentLine();'));
  const html = source('src/83-panel-html.js');
  assert.ok(html.includes('class="agent-line"'));
  assert.ok(html.includes('data-field="agentLine"'));
  assert.ok(html.indexOf('class="agent-line"') > html.indexOf('data-field="status"'));
  assert.ok(html.indexOf('class="agent-line"') < html.indexOf('class="foot-bar"'));
  const refs = source('src/80a0-panel-refs.js');
  assert.ok(refs.includes("agentLine: pick('[data-field=\"agentLine\"]')"));
  assert.ok(!refs.includes('agentText'), 'the line is one node');
  const css = source('src/79-panel-css.js');
  assert.ok(css.includes('.agent-line {'));
  assert.ok(css.includes('.agent-line::before {'));
  assert.ok(css.includes('border-left: 2px solid var(--acc)'));
  assert.ok(css.includes('.agent-line[data-blocked]:not([data-blocked="0"])'));
  assert.ok(css.includes('.panel[data-theme="paper"]'));
  assert.ok(css.includes('color-scheme: light;'));
  assert.ok(!/\.agent-line[^}]*gradient\(/.test(css), 'the agent line has no gradient');
  assert.ok(!/\.agent-line[^}]*shadow/.test(css), 'the agent line has no shadow');
  const shortBlock = (css.match(/\/\* ---------- 8\.52\.0: short windows keep the actions on screen[\s\S]*?\n        \}/) || [''])[0];
  assert.ok(shortBlock.includes('.agent-line { display: block;'), 'the short viewport keeps the agent line on one row');
  assert.ok(shortBlock.includes('white-space: nowrap; overflow: hidden; text-overflow: ellipsis'));
  assert.ok(shortBlock.includes('.made { display: none; }'), 'the short viewport hides the brand line');
  assert.ok(shortBlock.includes('.status { -webkit-line-clamp: 1; min-height: 0;'));
});

test('the docs describe the 8.72.0 repo agent and the package registers its test', () => {
  const readme = source('README.md');
  const srcReadme = source('src/README.md');
  const security = source('SECURITY.md');
  const changelog = source('CHANGELOG.md');
  const research = source('docs/research/round-8.72.0.md');
  const index = source('docs/research/INDEX.md');
  assert.ok(readme.includes('## Repo agent'));
  assert.ok(readme.includes('node tools/agent-cli.mjs run'));
  assert.ok(readme.includes('.agent/memory.json'));
  assert.ok(readme.includes('hit rate NN% (wins/tries)'));
  assert.ok(readme.includes('nw.agent'));
  assert.ok(readme.includes('recency-weighted rate'));
  assert.ok(readme.includes('fades by age'));
  assert.ok(readme.includes('7 day'));
  assert.ok(readme.includes('shrunk toward 0.5 by the kind confidence'));
  assert.ok(readme.includes('6 hour cooldown'));
  assert.ok(readme.includes('24 hours'));
  assert.ok(readme.includes('win streak'));
  assert.ok(readme.includes('weighted by the scope confidence'));
  assert.ok(readme.includes('trend, learned'));
  assert.ok(readme.includes('score rate'));
  assert.ok(readme.includes('explore'));
  assert.ok(readme.includes('0.75 * rate + explore'));
  assert.ok(readme.includes('stale kind is explored again'));
  assert.ok(readme.includes('workflow_pins'));
  assert.ok(readme.includes('workflow_permissions'));
  assert.ok(readme.includes('fix_workflow_permissions'));
  assert.ok(readme.includes('scopeWeight'));
  assert.ok(readme.includes('check_report'));
  assert.ok(readme.includes('docs_links'));
  assert.ok(readme.includes('script_paths'));
  assert.ok(readme.includes('package_meta'));
  assert.ok(readme.includes('lock_meta'));
  assert.ok(readme.includes('sync_lock_meta'));
  assert.ok(readme.includes('suites_doc'));
  assert.ok(readme.includes('fix_suites_doc'));
  assert.ok(readme.includes('module_docs'));
  assert.ok(readme.includes('fix_module_docs'));
  assert.ok(readme.includes('fix_package_meta'));
  assert.ok(readme.includes('research_notes'));
  assert.ok(readme.includes('create_research_note'));
  assert.ok(readme.includes('test_manifest'));
  assert.ok(readme.includes('add_test_files'));
  assert.ok(readme.includes('dedupe_scripts'));
  assert.ok(readme.includes('gitignore_guard'));
  assert.ok(readme.includes('fix_gitignore'));
  assert.ok(readme.includes('tool_checks'));
  assert.ok(readme.includes('add_tool_checks'));
  assert.ok(readme.includes('test_checks'));
  assert.ok(readme.includes('add_test_checks'));
  assert.ok(readme.includes('streakAge'));
  assert.ok(readme.includes('streakFactor'));
  assert.ok(readme.includes('winFactor'));
  assert.ok(readme.includes('win streak in the same scope adds 5%'));
  assert.ok(readme.includes('cuts the score by 10%'));
  assert.ok(readme.includes('fade with the age of the last result'));
  assert.ok(readme.includes('stops firing'));
  assert.ok(readme.includes('fix_changelog_heading'));
  assert.ok(readme.includes('sort_changelog'));
  assert.ok(readme.includes('confidence'));
  assert.ok(srcReadme.includes('| `agent.js` |'));
  assert.ok(security.includes('nw.agent'));
  assert.ok(security.includes('tools/agent-cli.mjs'));
  assert.ok(changelog.includes('## 8.72.0'));
  assert.ok(changelog.includes('workflow_permissions'));
  assert.ok(changelog.includes('fix_workflow_permissions'));
  assert.ok(changelog.includes('scopeWeight'));
  assert.ok(changelog.includes('micro break'));
  assert.ok(changelog.includes('module_docs'));
  assert.ok(changelog.includes('fix_module_docs'));
  assert.ok(changelog.includes('## 8.70.0'));
  assert.ok(changelog.includes('theme_tokens'));
  assert.ok(changelog.includes('sync_theme_tokens'));
  assert.ok(changelog.includes('scopeExploreBonus'));
  assert.ok(changelog.includes('Pit Wall'));
  assert.ok(changelog.includes('Preset'));
  assert.ok(changelog.includes('Repo agent'));
  assert.ok(changelog.includes('suites_doc'));
  assert.ok(changelog.includes('fix_suites_doc'));
  assert.ok(changelog.includes('exploreBonus'));
  assert.ok(changelog.includes('lock_meta'));
  assert.ok(changelog.includes('sync_lock_meta'));
  assert.ok(changelog.includes('streakAge'));
  assert.ok(changelog.includes('test_checks'));
  assert.ok(changelog.includes('add_test_checks'));
  assert.ok(changelog.includes('winFactor'));
  assert.ok(research.includes('8.72.0'));
  assert.ok(research.includes('micro break'));
  assert.ok(research.includes('touch-action'));
  assert.ok(research.includes('repo agent'));
  assert.ok(research.includes('Pit Wall'));
  assert.ok(index.includes('| 8.72.0 | [round-8.72.0.md](round-8.72.0.md) |'));
  assert.ok(index.includes('| 8.71.0 | [round-8.71.0.md](round-8.71.0.md) |'));
  assert.ok(index.includes('| 8.70.0 | [round-8.70.0.md](round-8.70.0.md) |'));
  assert.ok(index.includes('| 8.69.0 | [round-8.69.0.md](round-8.69.0.md) |'));
  assert.ok(index.includes('| 8.68.0 | [round-8.68.0.md](round-8.68.0.md) |'));
  assert.ok(pkg.scripts.agent.includes('tools/agent-cli.mjs run'));
  for (const key of ['test', 'test:unit', 'check']) {
    assert.ok(String(pkg.scripts[key]).includes('agent'), key);
  }
  assert.ok(String(pkg.scripts['test:unit']).includes('tests/unit/agent.test.js'));
  assert.ok(String(pkg.scripts.check).includes('node --check tools/agent-cli.mjs'));
  assert.ok(String(pkg.scripts.check).includes('node --check src/agent.js'));
  assert.ok(String(pkg.scripts.check).includes('node --check tests/unit/agent.test.js'));
  const memoryPath = path.join(ROOT, '.agent', 'memory.json');
  assert.equal(fs.existsSync(memoryPath), true, '.agent/memory.json is committed');
  assert.equal(core.validateMemory(JSON.parse(fs.readFileSync(memoryPath, 'utf8'))).ok, true);
});

summary('repo agent');
