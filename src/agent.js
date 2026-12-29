  /* ==========================================================================
   * 11.B REPO AGENT
   * ========================================================================== */
  // One small autonomous agent for this repo. It has no LLM and is not a chat
  // bot: it runs OBSERVE -> DECIDE -> ACT -> LEARN on real repo checks and
  // saves every outcome in memory. The same core runs in the userscript
  // (window.NitroWraithAgent) and in the Node CLI (tools/agent-cli.mjs).
  // Memory schema version 1:
  // { version, stats: { kind: { wins, losses, tries, last } }, blocked: [...], history: [...] }
  /* global module */
  const NitroWraithAgentCore = (function () {
    'use strict';

    const MEMORY_VERSION = 1;
    const HISTORY_MAX = 200;
    const BLOCK_AFTER = 2;

    function nowIso() {
      return new Date().toISOString();
    }

    function isObj(value) {
      return !!value && typeof value === 'object' && !Array.isArray(value);
    }

    function count(value) {
      const number = Math.floor(Number(value));
      return Number.isFinite(number) && number > 0 ? number : 0;
    }

    function clamp01(value) {
      const number = Number(value);
      if (!Number.isFinite(number) || number < 0) return 0;
      if (number > 1) return 1;
      return number;
    }

    function emptyMemory() {
      return { version: MEMORY_VERSION, stats: {}, blocked: [], history: [] };
    }

    // Keep only valid fields so a hand-edited or older file can never crash a cycle.
    function sanitizeMemory(raw) {
      const out = emptyMemory();
      if (!isObj(raw)) return out;
      if (isObj(raw.stats)) {
        Object.keys(raw.stats).forEach(function (kind) {
          const stat = raw.stats[kind];
          if (!kind || !isObj(stat)) return;
          const wins = count(stat.wins);
          const losses = count(stat.losses);
          const tries = Math.max(count(stat.tries), wins + losses);
          if (!wins && !losses && !tries) return;
          out.stats[kind] = {
            wins: wins,
            losses: losses,
            tries: tries,
            last: typeof stat.last === 'string' ? stat.last : '',
          };
        });
      }
      if (Array.isArray(raw.blocked)) {
        const seen = {};
        raw.blocked.forEach(function (item) {
          if (!isObj(item) || !item.kind) return;
          const kind = String(item.kind);
          const context = String(item.context == null ? 'repo' : item.context);
          const key = kind + '\u0000' + context;
          if (seen[key]) return;
          seen[key] = 1;
          out.blocked.push({
            kind: kind,
            context: context,
            failures: Math.max(BLOCK_AFTER, count(item.failures) || BLOCK_AFTER),
            since: typeof item.since === 'string' ? item.since : '',
          });
        });
      }
      if (Array.isArray(raw.history)) {
        const list = [];
        raw.history.forEach(function (row) {
          if (!isObj(row) || !row.kind || typeof row.ok !== 'boolean') return;
          list.push({
            ts: typeof row.ts === 'string' ? row.ts : '',
            kind: String(row.kind),
            context: String(row.context == null ? 'repo' : row.context),
            score: Number.isFinite(Number(row.score)) ? Number(row.score) : 0,
            ok: row.ok === true,
            detail: typeof row.detail === 'string' ? row.detail : '',
          });
        });
        out.history = list.slice(-HISTORY_MAX);
      }
      return out;
    }

    // Strict check used by the memory_valid signal. Returns { ok, detail }.
    function validateMemory(raw) {
      if (!isObj(raw)) return { ok: false, detail: 'memory is not an object' };
      if (raw.version !== MEMORY_VERSION) return { ok: false, detail: 'memory version is not ' + MEMORY_VERSION };
      if (!isObj(raw.stats)) return { ok: false, detail: 'memory stats is not an object' };
      if (!Array.isArray(raw.blocked)) return { ok: false, detail: 'memory blocked is not a list' };
      if (!Array.isArray(raw.history)) return { ok: false, detail: 'memory history is not a list' };
      const kinds = Object.keys(raw.stats);
      for (let i = 0; i < kinds.length; i += 1) {
        const kind = kinds[i];
        const stat = raw.stats[kind];
        if (!isObj(stat)) return { ok: false, detail: 'stat ' + kind + ' is not an object' };
        for (const field of ['wins', 'losses', 'tries']) {
          if (!Number.isFinite(Number(stat[field])) || Number(stat[field]) < 0) {
            return { ok: false, detail: 'stat ' + kind + ' has a bad ' + field };
          }
        }
        if (typeof stat.last !== 'string') return { ok: false, detail: 'stat ' + kind + ' has a bad last time' };
      }
      for (let i = 0; i < raw.blocked.length; i += 1) {
        const item = raw.blocked[i];
        if (!isObj(item) || typeof item.kind !== 'string' || !item.kind) {
          return { ok: false, detail: 'blocked entry ' + i + ' has no kind' };
        }
        if (typeof item.context !== 'string') return { ok: false, detail: 'blocked entry ' + i + ' has no context' };
        if (!Number.isFinite(Number(item.failures)) || Number(item.failures) < BLOCK_AFTER) {
          return { ok: false, detail: 'blocked entry ' + i + ' has fewer than ' + BLOCK_AFTER + ' failures' };
        }
        if (typeof item.since !== 'string') return { ok: false, detail: 'blocked entry ' + i + ' has no since time' };
      }
      for (let i = 0; i < raw.history.length; i += 1) {
        const row = raw.history[i];
        if (!isObj(row) || typeof row.kind !== 'string' || !row.kind) {
          return { ok: false, detail: 'history entry ' + i + ' has no kind' };
        }
        if (typeof row.context !== 'string') return { ok: false, detail: 'history entry ' + i + ' has no context' };
        if (typeof row.ok !== 'boolean') return { ok: false, detail: 'history entry ' + i + ' has no ok flag' };
        if (typeof row.ts !== 'string') return { ok: false, detail: 'history entry ' + i + ' has no time' };
        if (!Number.isFinite(Number(row.score))) return { ok: false, detail: 'history entry ' + i + ' has a bad score' };
        if (typeof row.detail !== 'string') return { ok: false, detail: 'history entry ' + i + ' has a bad detail' };
      }
      return { ok: true, detail: 'memory is valid' };
    }

    // Laplace prior: (wins + 1) / (wins + losses + 2). A new kind starts at 0.5.
    function rate(kind, memory) {
      const mem = memory || emptyMemory();
      const stat = mem.stats && mem.stats[kind];
      const wins = stat ? count(stat.wins) : 0;
      const losses = stat ? count(stat.losses) : 0;
      return (wins + 1) / (wins + losses + 2);
    }

    function scoreCandidate(base, rateValue) {
      return clamp01(base) * (0.25 + 0.75 * clamp01(rateValue));
    }

    function isBlocked(kind, context, memory) {
      const mem = memory || emptyMemory();
      return (mem.blocked || []).some(function (item) {
        return item.kind === kind && item.context === context;
      });
    }

    // Consecutive failures for one kind and context, read from the history tail.
    function failureStreak(history, kind, context) {
      let total = 0;
      for (let i = history.length - 1; i >= 0; i -= 1) {
        const row = history[i];
        if (row.kind !== kind || row.context !== context) continue;
        if (row.ok) break;
        total += 1;
      }
      return total;
    }

    function applyOutcome(memory, candidate, result, ts) {
      const mem = sanitizeMemory(memory);
      const at = ts || nowIso();
      const ok = !!(result && result.ok);
      const kind = String(candidate.kind);
      const context = String(candidate.context == null ? 'repo' : candidate.context);
      const detail = result && result.detail != null ? String(result.detail) : '';
      const score = Number.isFinite(Number(candidate.score)) ? Number(candidate.score) : 0;

      mem.history.push({ ts: at, kind: kind, context: context, score: score, ok: ok, detail: detail });
      if (mem.history.length > HISTORY_MAX) mem.history = mem.history.slice(-HISTORY_MAX);

      const prev = mem.stats[kind] || { wins: 0, losses: 0, tries: 0, last: '' };
      mem.stats[kind] = {
        wins: count(prev.wins) + (ok ? 1 : 0),
        losses: count(prev.losses) + (ok ? 0 : 1),
        tries: count(prev.tries) + 1,
        last: at,
      };

      const atIndex = mem.blocked.findIndex(function (item) {
        return item.kind === kind && item.context === context;
      });
      if (ok) {
        if (atIndex >= 0) mem.blocked.splice(atIndex, 1);
      } else {
        const streak = failureStreak(mem.history, kind, context);
        if (atIndex >= 0) {
          mem.blocked[atIndex].failures = Math.max(mem.blocked[atIndex].failures + 1, streak);
        } else if (streak >= BLOCK_AFTER) {
          mem.blocked.push({ kind: kind, context: context, failures: streak, since: at });
        }
      }
      return mem;
    }

    function summarize(memory, withLast) {
      const mem = sanitizeMemory(memory);
      let wins = 0;
      let tries = 0;
      const perKind = {};
      Object.keys(mem.stats).sort().forEach(function (kind) {
        const stat = mem.stats[kind];
        wins += stat.wins;
        tries += stat.tries;
        perKind[kind] = {
          wins: stat.wins,
          losses: stat.losses,
          tries: stat.tries,
          rate: rate(kind, mem),
          last: stat.last || '',
        };
      });
      const out = {
        hit_rate: tries > 0 ? wins / tries : 0,
        wins: wins,
        tries: tries,
        per_kind: perKind,
        blocked: mem.blocked.slice(),
      };
      if (withLast) out.last = mem.history.length ? mem.history[mem.history.length - 1] : null;
      return out;
    }

    function reportLine(title, memory) {
      const sum = summarize(memory, false);
      const pct = sum.tries > 0 ? Math.round((sum.wins / sum.tries) * 100) : 0;
      const name = title ? String(title) : 'nothing to do';
      return 'agent: ' + name + ' \u00b7 hit rate ' + pct + '% (' + sum.wins + '/' + sum.tries + ') \u00b7 ' + sum.blocked.length + ' blocked';
    }

    function checkOf(observation, name) {
      const list = observation && Array.isArray(observation.checks) ? observation.checks : [];
      for (let i = 0; i < list.length; i += 1) {
        if (list[i] && list[i].name === name) return list[i];
      }
      return null;
    }

    function rankCandidates(observation, memory, rules) {
      const mem = sanitizeMemory(memory);
      const out = [];
      const list = Array.isArray(rules) ? rules : [];
      for (let i = 0; i < list.length; i += 1) {
        let raw = null;
        try {
          raw = list[i](observation || {});
        } catch (_) {
          raw = null;
        }
        if (!raw) continue;
        const items = Array.isArray(raw) ? raw : [raw];
        for (let j = 0; j < items.length; j += 1) {
          const item = items[j];
          if (!item || !item.kind) continue;
          const kind = String(item.kind);
          const context = String(item.context == null ? 'repo' : item.context);
          const base = clamp01(item.base);
          out.push({
            id: kind + ':' + context,
            kind: kind,
            context: context,
            title: String(item.title || kind),
            reason: String(item.reason || ''),
            base: base,
            score: scoreCandidate(base, rate(kind, mem)),
            expected: String(item.expected || ''),
          });
        }
      }
      out.sort(function (a, b) {
        if (b.score !== a.score) return b.score - a.score;
        if (b.base !== a.base) return b.base - a.base;
        if (a.kind !== b.kind) return a.kind < b.kind ? -1 : 1;
        if (a.context !== b.context) return a.context < b.context ? -1 : 1;
        return 0;
      });
      return out;
    }

    function createAgent(adapter) {
      const env = adapter || {};
      const readMemory = typeof env.readMemory === 'function' ? env.readMemory : function () { return null; };
      const writeMemory = typeof env.writeMemory === 'function' ? env.writeMemory : function () {};
      const now = typeof env.now === 'function' ? env.now : nowIso;
      const observeFn = typeof env.observe === 'function' ? env.observe : function () {
        return {
          version: '',
          tests: { total: 0, passed: 0, failed: 0, skipped: 0, command: '' },
          checks: [],
          ci: { workflows: [], last: 'unknown' },
          errors: [],
          deps: { missing: 0, outdated: 0, pinned: 0 },
          timestamp: now(),
        };
      };
      const rules = Array.isArray(env.rules) ? env.rules : [];
      const actions = isObj(env.actions) ? env.actions : {};

      function currentMemory() {
        return sanitizeMemory(readMemory());
      }

      function observe(options) {
        return observeFn(options || {});
      }

      function decide(observation, memory) {
        const mem = memory ? sanitizeMemory(memory) : currentMemory();
        return rankCandidates(observation, mem, rules);
      }

      function act(candidate, options) {
        if (!candidate || !candidate.kind) return { ok: false, changed: false, detail: 'no candidate' };
        const fn = actions[candidate.kind];
        if (typeof fn !== 'function') return { ok: false, changed: false, detail: 'no action for ' + candidate.kind };
        try {
          const res = fn(candidate, options || {});
          if (!res || typeof res !== 'object') return { ok: false, changed: false, detail: 'action returned nothing' };
          return { ok: res.ok === true, changed: res.changed === true, detail: res.detail == null ? '' : String(res.detail) };
        } catch (err) {
          return { ok: false, changed: false, detail: err && err.message ? err.message : String(err) };
        }
      }

      function learn(candidate, result) {
        const mem = applyOutcome(currentMemory(), candidate, result, now());
        writeMemory(mem);
        return summarize(mem, false);
      }

      function status() {
        return summarize(currentMemory(), true);
      }

      function hit_rate() {
        return status().hit_rate;
      }

      function run_cycle(options) {
        const opts = options || {};
        const obs = observe(opts);
        const before = currentMemory();
        const candidates = decide(obs, before);
        const allowed = candidates.filter(function (c) {
          return !isBlocked(c.kind, c.context, before);
        });
        const chosen = allowed.length ? allowed[0] : null;
        const dry = opts.dryRun === true || opts['dry-run'] === true;
        if (dry) {
          return {
            observation: obs,
            candidates: candidates,
            chosen: chosen,
            result: null,
            dry_run: true,
            memory: summarize(before, false),
            report_line: reportLine(chosen ? chosen.title : '', before),
          };
        }
        let result = null;
        if (chosen) {
          result = act(chosen, Object.assign({}, opts, { observation: obs }));
          learn(chosen, result);
        }
        const after = currentMemory();
        return {
          observation: obs,
          candidates: candidates,
          chosen: chosen,
          result: result,
          memory: summarize(after, false),
          report_line: reportLine(chosen ? chosen.title : '', after),
        };
      }

      return {
        observe: observe,
        decide: decide,
        act: act,
        learn: learn,
        run_cycle: run_cycle,
        status: status,
        hit_rate: hit_rate,
        rate: function (kind) { return rate(kind, currentMemory()); },
      };
    }

    return {
      MEMORY_VERSION: MEMORY_VERSION,
      HISTORY_MAX: HISTORY_MAX,
      BLOCK_AFTER: BLOCK_AFTER,
      emptyMemory: emptyMemory,
      sanitizeMemory: sanitizeMemory,
      validateMemory: validateMemory,
      rate: rate,
      score: scoreCandidate,
      isBlocked: isBlocked,
      failureStreak: failureStreak,
      applyOutcome: applyOutcome,
      summarize: summarize,
      reportLine: reportLine,
      checkOf: checkOf,
      rankCandidates: rankCandidates,
      createAgent: createAgent,
    };
  })();

  // Browser adapter for the panel line. It reads and writes only its own
  // localStorage key, checks the panel is mounted and never sends a request.
  function makeNitroWraithAgentAdapter() {
    const KEY = 'nw.agent';
    const ARCHIVE_KEY = 'nw.agent.archive';
    const PROBE_KEY = 'nw.agent.probe';
    let fallback = null;

    function getRaw(key) {
      try { return localStorage.getItem(key); } catch (_) { return null; }
    }

    function setRaw(key, value) {
      try { localStorage.setItem(key, value); return true; } catch (_) { return false; }
    }

    function readRawMemory() {
      const raw = getRaw(KEY);
      if (raw == null || raw === '') return null;
      try { return JSON.parse(raw); } catch (_) { return '__bad__'; }
    }

    return {
      now: function () { return new Date().toISOString(); },
      readMemory: function () {
        const raw = readRawMemory();
        if (raw === '__bad__' || raw == null) return fallback;
        return raw;
      },
      writeMemory: function (mem) {
        fallback = mem;
        return setRaw(KEY, JSON.stringify(mem));
      },
      observe: function () {
        const raw = readRawMemory();
        const valid = raw !== null && raw !== '__bad__' && NitroWraithAgentCore.validateMemory(raw).ok;
        let storageOk = false;
        try {
          localStorage.setItem(PROBE_KEY, '1');
          localStorage.removeItem(PROBE_KEY);
          storageOk = true;
        } catch (_) {
          storageOk = false;
        }
        let panelOk = false;
        try {
          const host = document.getElementById(PANEL_ID);
          panelOk = Boolean(host && host.shadowRoot && host.shadowRoot.querySelector('.panel'));
        } catch (_) {
          panelOk = false;
        }
        const errors = [];
        try {
          if (typeof noticeRing !== 'undefined' && Array.isArray(noticeRing)) {
            for (let i = noticeRing.length - 1; i >= 0 && errors.length < 10; i -= 1) {
              const text = String((noticeRing[i] && noticeRing[i].text) || '');
              if (/error|failed|blocked|refused/i.test(text)) errors.push(text.slice(0, 200));
            }
          }
        } catch (_) { /* no notice ring */ }
        const memoryDetail = valid
          ? 'memory is valid'
          : raw === null
            ? 'no memory yet'
            : raw === '__bad__'
              ? 'memory is not valid JSON'
              : NitroWraithAgentCore.validateMemory(raw).detail;
        const checks = [
          { name: 'storage', ok: storageOk, detail: storageOk ? 'localStorage works' : 'localStorage is blocked' },
          { name: 'memory_valid', ok: valid, detail: memoryDetail },
          { name: 'panel_mounted', ok: panelOk, detail: panelOk ? 'panel is mounted' : 'panel is not mounted' },
        ];
        return {
          version: VERSION,
          tests: { total: 0, passed: 0, failed: 0, skipped: 0, command: 'not run in the browser' },
          checks: checks,
          ci: { workflows: [], last: 'unknown' },
          errors: errors.slice(0, 10),
          deps: { missing: 0, outdated: 0, pinned: 0 },
          timestamp: new Date().toISOString(),
        };
      },
      rules: [
        function (obs) {
          const item = NitroWraithAgentCore.checkOf(obs, 'memory_valid');
          if (!item || item.ok) return null;
          return {
            kind: 'repair_memory',
            context: 'memory',
            title: 'repair agent memory',
            reason: 'agent memory is missing or invalid',
            base: 0.85,
            expected: 'fresh memory saved in nw.agent',
          };
        },
      ],
      actions: {
        repair_memory: function () {
          const raw = readRawMemory();
          let archived = false;
          if (raw === '__bad__') {
            if (setRaw(ARCHIVE_KEY, getRaw(KEY) || '')) archived = true;
          } else if (raw !== null && !NitroWraithAgentCore.validateMemory(raw).ok) {
            if (setRaw(ARCHIVE_KEY, JSON.stringify({ at: new Date().toISOString(), memory: raw }))) archived = true;
          }
          const fresh = NitroWraithAgentCore.emptyMemory();
          if (!setRaw(KEY, JSON.stringify(fresh))) {
            return { ok: false, changed: false, detail: 'localStorage is blocked' };
          }
          fallback = fresh;
          return { ok: true, changed: true, detail: archived ? 'memory archived and reset' : 'memory started' };
        },
      },
    };
  }

  let agentLineText = 'agent: waiting';
  let agentSummary = null;
  let agentReport = null;

  function paintAgentLine() {
    if (!panel.refs || !panel.refs.agentLine) return;
    const text = agentLineText || 'agent: waiting';
    setText(panel.refs.agentLine, text);
    const sum = agentSummary || {};
    const tries = Number(sum.tries) || 0;
    const wins = Number(sum.wins) || 0;
    const pct = tries > 0 ? Math.round((wins / tries) * 100) : 0;
    const blocked = Array.isArray(sum.blocked) ? sum.blocked.length : 0;
    const line = panel.refs.agentLine;
    setData(line, 'agent', agentReport && agentReport.chosen ? agentReport.chosen.kind : 'idle');
    setData(line, 'blocked', String(blocked));
    setData(line, 'hit', String(pct));
    setTitle(line, 'Repo agent: last decision, hit rate and blocked actions');
  }

  function runAgentCycle(options) {
    try {
      const agent = window.NitroWraithAgent;
      if (!agent || typeof agent.run_cycle !== 'function') return null;
      const report = agent.run_cycle(options || {});
      agentLineText = report.report_line || '';
      agentSummary = report.memory || null;
      agentReport = report;
      paintAgentLine();
      return report;
    } catch (err) {
      try { log('Repo agent cycle failed:', err && err.message ? err.message : err); } catch (_) {}
      return null;
    }
  }

  try {
    window.NitroWraithAgent = NitroWraithAgentCore.createAgent(makeNitroWraithAgentAdapter());
    window.__ntaDebug = window.__ntaDebug || {};
    window.__ntaDebug.agentRun = runAgentCycle;
    window.__ntaDebug.agent = window.NitroWraithAgent;
    window.__ntaDebug.paintAgent = paintAgentLine;
  } catch (_) { /* no window */ }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NitroWraithAgentCore;
    module.exports.makeBrowserAdapter = makeNitroWraithAgentAdapter;
  }
