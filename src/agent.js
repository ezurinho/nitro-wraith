  /* ==========================================================================
   * 11.B REPO AGENT
   * ========================================================================== */
  // One small autonomous agent for this repo. It has no LLM and is not a chat
  // bot: it runs OBSERVE -> DECIDE -> ACT -> LEARN on real repo checks and
  // saves every outcome in memory. The same core runs in the userscript
  // (window.NitroWraithAgent) and in the Node CLI (tools/agent-cli.mjs).
  // Learning: Laplace rate per kind shrunk toward 0.5 by the kind confidence,
  // recency-weighted rate from history that also fades by age (7 day
  // half-life), recency-weighted scope rate weighted by the scope confidence,
  // a failure streak that resets on a win, a block after two failures, and a
  // cooldown that doubles after each failed retry (6h -> 12h -> 24h). A block
  // clears on a win or when its rule stops firing, so resolved problems do not
  // stay blocked. Scores blend those rates plus a small exploration bonus for
  // low-confidence kinds so untried actions still get a chance; the bonus
  // comes back as the kind's last result gets old (7 day half-life). A recent
  // failure in the same scope cuts the score by 10% per failure (capped at
  // two) so another action gets a turn before the block; a win streak in the
  // same scope adds 5% per win (capped at three wins) so a proven action wins
  // close calls, and a loss clears the boost. A known kind that has never run
  // in a scope gets a small scope novelty bonus (scopeExploreBonus), so it gets
  // one real try there before the kind history locks the choice. Both streak effects fade with
  // the age of the last result in that scope (7 day half-life, streakAge), so
  // an old failure stops cutting and an old win streak stops lifting. Status
  // adds confidence, failure streak, win streak, the kind score rate and a
  // trend from the recent rate.
  // Memory schema version 1:
  // { version, stats: { kind: { wins, losses, tries, last } }, blocked: [...], history: [...] }
  /* global module */
  const NitroWraithAgentCore = (function () {
    'use strict';

    const MEMORY_VERSION = 1;
    const HISTORY_MAX = 200;
    const BLOCK_AFTER = 2;
    const RECENCY_DECAY = 0.75;
    const RECENCY_HALF_LIFE_MS = 7 * 24 * 60 * 60 * 1000;
    const RETRY_COOLDOWN_MS = 6 * 60 * 60 * 1000;
    const RETRY_COOLDOWN_MAX_MS = 24 * 60 * 60 * 1000;
    const COOLDOWN_GROWTH = 2;
    const CONFIDENCE_PRIOR = 4;
    const TREND_STEP = 0.05;
    const EXPLORE_BONUS = 0.1;
    const CONTEXT_EXPLORE_BONUS = 0.06;
    const STREAK_PENALTY = 0.1;
    const WIN_STREAK_BONUS = 0.05;
    const WIN_STREAK_CAP = 3;

    function nowIso() {
      return new Date().toISOString();
    }

    // Old rows fade toward the 0.5 prior with a 7 day half-life when a clock
    // is given. Without a clock the row order alone sets the weight.
    function ageWeight(ts, nowMs) {
      const at = Number(nowMs);
      const time = Date.parse(ts || '');
      if (!Number.isFinite(at) || !Number.isFinite(time)) return 1;
      const age = Math.max(0, at - time);
      return Math.pow(0.5, age / RECENCY_HALF_LIFE_MS);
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
            cooldown_ms: cooldownFor(item, RETRY_COOLDOWN_MS),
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
        if (item.cooldown_ms !== undefined && (!Number.isFinite(Number(item.cooldown_ms)) || Number(item.cooldown_ms) < 0)) {
          return { ok: false, detail: 'blocked entry ' + i + ' has a bad cooldown' };
        }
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

    // Laplace rate over the history rows for one kind (or one kind and scope).
    // Newer rows weigh more, so the agent reacts faster when an action starts
    // or stops working, and older rows fade by age when a clock is given. With
    // no history for the kind it falls back to rate(). With a scope and no
    // rows for that scope it returns null.
    function recentRate(kind, memory, context, nowMs) {
      const mem = memory || emptyMemory();
      const scope = context == null ? null : String(context);
      const rows = [];
      for (let i = 0; i < mem.history.length; i += 1) {
        const row = mem.history[i];
        if (row.kind !== kind) continue;
        if (scope !== null && row.context !== scope) continue;
        rows.push(row);
      }
      if (!rows.length) return scope === null ? rate(kind, mem) : null;
      let wins = 0;
      let losses = 0;
      let rowWeight = 1;
      for (let i = rows.length - 1; i >= 0; i -= 1) {
        const weight = rowWeight * ageWeight(rows[i].ts, nowMs);
        if (rows[i].ok) wins += weight;
        else losses += weight;
        rowWeight *= RECENCY_DECAY;
      }
      return (wins + 1) / (wins + losses + 2);
    }

    // Laplace rate for one kind and one scope. Null when that scope has no rows.
    function contextRate(kind, context, memory) {
      const mem = memory || emptyMemory();
      const scope = String(context == null ? 'repo' : context);
      let wins = 0;
      let losses = 0;
      for (let i = 0; i < mem.history.length; i += 1) {
        const row = mem.history[i];
        if (row.kind !== kind || row.context !== scope) continue;
        if (row.ok) wins += 1;
        else losses += 1;
      }
      if (!wins && !losses) return null;
      return (wins + 1) / (wins + losses + 2);
    }

    // Recency-weighted Laplace rate for one kind and one scope. Null when that
    // scope has no rows. The newest row weighs 1 and each older row weighs
    // RECENCY_DECAY times the one after it, faded by age when a clock is given.
    function recentContextRate(kind, context, memory, nowMs) {
      const mem = memory || emptyMemory();
      const scope = String(context == null ? 'repo' : context);
      const rows = [];
      for (let i = 0; i < mem.history.length; i += 1) {
        const row = mem.history[i];
        if (row.kind === kind && row.context === scope) rows.push(row);
      }
      if (!rows.length) return null;
      let wins = 0;
      let losses = 0;
      let rowWeight = 1;
      for (let i = rows.length - 1; i >= 0; i -= 1) {
        const weight = rowWeight * ageWeight(rows[i].ts, nowMs);
        if (rows[i].ok) wins += weight;
        else losses += weight;
        rowWeight *= RECENCY_DECAY;
      }
      return (wins + 1) / (wins + losses + 2);
    }

    // Scope rate: 60% all-time scope rate and 40% recent scope rate. Null when
    // the scope has no history, so learnedRate keeps the kind blend.
    function scopedRate(kind, context, memory, nowMs) {
      const mem = memory || emptyMemory();
      const all = contextRate(kind, context, mem);
      if (all == null) return null;
      const recent = recentContextRate(kind, context, mem, nowMs);
      return 0.6 * all + 0.4 * (recent == null ? all : recent);
    }

    function contextTries(kind, context, memory) {
      const mem = memory || emptyMemory();
      const scope = String(context == null ? 'repo' : context);
      let tries = 0;
      for (let i = 0; i < mem.history.length; i += 1) {
        const row = mem.history[i];
        if (row.kind === kind && row.context === scope) tries += 1;
      }
      return tries;
    }

    // How much the scope rate counts in the score blend: the same confidence
    // curve as status (tries / (tries + 4)), so one scope row moves the score
    // a little and a long scope history moves it a lot. The weight fades with
    // the age of the last scope row (0..1, 7 day half-life), so an old scope
    // stops dominating the kind history.
    function scopeWeight(tries, age) {
      const fade = age == null ? 1 : clamp01(age);
      return confidenceFor(tries) * fade;
    }

    function kindTries(kind, memory) {
      const mem = memory || emptyMemory();
      const stat = mem.stats && mem.stats[kind];
      if (!stat) return 0;
      return Math.max(count(stat.tries), count(stat.wins) + count(stat.losses));
    }

    // Small samples shrink toward the 0.5 prior by the kind confidence, so one
    // lucky win moves the rate less than a long history does.
    function shrinkRate(value, tries) {
      const conf = confidenceFor(count(tries));
      return 0.5 + (clamp01(value) - 0.5) * conf;
    }

    // Kind side of the score: 60% all-time kind rate and 40% recent kind rate,
    // each shrunk toward 0.5 by the kind confidence.
    function kindScoreRate(kind, memory, nowMs) {
      const mem = memory || emptyMemory();
      const tries = kindTries(kind, mem);
      return 0.6 * shrinkRate(rate(kind, mem), tries) + 0.4 * shrinkRate(recentRate(kind, mem, null, nowMs), tries);
    }

    // Score rate: the kind side blended with the scope rate by the scope
    // confidence. With no scope rows the kind blend is used alone. A clock
    // lets old rows fade by age: a stale scope weight fades toward zero, so
    // the kind history carries the score again.
    function learnedRate(kind, context, memory, nowMs) {
      const mem = memory || emptyMemory();
      const kindPart = kindScoreRate(kind, mem, nowMs);
      const scoped = scopedRate(kind, context, mem, nowMs);
      if (scoped == null) return kindPart;
      const age = streakAge(mem.history, kind, context, nowMs);
      const weight = scopeWeight(contextTries(kind, context, mem), age);
      return (1 - weight) * kindPart + weight * scoped;
    }

    // Which way the recent rate points against the all-time rate.
    function trendOf(rateValue, recentValue) {
      const diff = clamp01(recentValue) - clamp01(rateValue);
      if (diff > TREND_STEP) return 'up';
      if (diff < -TREND_STEP) return 'down';
      return 'flat';
    }

    function confidenceFor(tries) {
      const n = count(tries);
      return n / (n + CONFIDENCE_PRIOR);
    }

    function confidenceLabel(value) {
      if (value >= 0.75) return 'high';
      if (value >= 0.5) return 'medium';
      return 'low';
    }

    // Low-confidence kinds get an optimistic bonus so the agent tries them
    // before a long history can lock the choice in. It fades as tries grow and
    // comes back as the last result gets old (age 0..1), so a stale kind is
    // explored again.
    function exploreBonus(tries, age) {
      const fade = age == null ? 1 : clamp01(age);
      return EXPLORE_BONUS * (1 - confidenceFor(count(tries)) * fade);
    }

    // A known kind that has never run in this scope gets a small novelty bonus
    // so it gets one real try there before the kind history locks the choice.
    // Untried kinds already get exploreBonus, so they do not get two bonuses.
    // When the scope has rows but its last try is old (age 0..1, 7 day
    // half-life), the novelty fades back in so a stale scope can be tried
    // again; a fresh scope try keeps the bonus at zero.
    function scopeExploreBonus(kindTriesValue, contextTriesValue, contextAge) {
      const kt = count(kindTriesValue);
      const ct = count(contextTriesValue);
      if (!kt) return 0;
      const base = CONTEXT_EXPLORE_BONUS * confidenceFor(kt);
      if (ct === 0) return base;
      const age = contextAge == null ? 1 : clamp01(contextAge);
      return base * (1 - age);
    }

    function scoreCandidate(base, rateValue, tries, age, scopeExplore) {
      const explore = exploreBonus(tries == null ? 0 : tries, age) + Math.max(0, Number(scopeExplore) || 0);
      return clamp01(base) * (0.25 + 0.75 * clamp01(rateValue) + explore);
    }

    // How fresh the last result for one kind is: 1 right now, 0.5 after a
    // week, toward 0 for old rows. With a context it reads that scope only;
    // without one it reads any scope. Without a clock it is 1 so streak and
    // exploration factors do not fade in the old call shape.
    function streakAge(history, kind, context, nowMs) {
      if (!Number.isFinite(Number(nowMs))) return 1;
      const list = Array.isArray(history) ? history : [];
      const scope = context == null ? null : String(context);
      for (let i = list.length - 1; i >= 0; i -= 1) {
        const row = list[i];
        if (row.kind !== kind) continue;
        if (scope !== null && row.context !== scope) continue;
        return ageWeight(row.ts, nowMs);
      }
      return 1;
    }

    // A recent failure in the same scope cuts the score right away so another
    // action gets a turn before the block kicks in. The cut grows with the
    // failure streak up to the block point and fades by age (0..1) so an old
    // failure stops cutting; a blocked action keeps its raw score because the
    // block already skips it.
    function streakFactor(streak, blocked, age) {
      if (blocked) return 1;
      const failures = count(streak);
      if (!failures) return 1;
      const fade = age == null ? 1 : clamp01(age);
      const cut = Math.pow(1 - STREAK_PENALTY, Math.min(failures, BLOCK_AFTER));
      return 1 - (1 - cut) * fade;
    }

    // A win streak in the same scope lifts the score a little so a proven
    // action wins close calls. The boost caps after a few wins, fades by age
    // (0..1) so an old streak stops lifting, and a loss clears it because
    // winStreak drops back to zero.
    function winFactor(streak, age) {
      const wins = count(streak);
      if (!wins) return 1;
      const fade = age == null ? 1 : clamp01(age);
      const boost = WIN_STREAK_BONUS * Math.min(wins, WIN_STREAK_CAP);
      return 1 + boost * fade;
    }

    function blockedEntry(kind, context, memory) {
      const mem = memory || emptyMemory();
      for (let i = 0; i < (mem.blocked || []).length; i += 1) {
        const item = mem.blocked[i];
        if (item.kind === kind && item.context === context) return item;
      }
      return null;
    }

    function cooldownOf(value) {
      const number = Number(value);
      return Number.isFinite(number) && number >= 0 ? number : RETRY_COOLDOWN_MS;
    }

    // A blocked entry carries its own cooldown: the first block waits the base
    // 6 hours, each failed retry doubles it, and the cap is 24 hours.
    function cooldownFor(item, fallbackMs) {
      if (item && Number.isFinite(Number(item.cooldown_ms)) && Number(item.cooldown_ms) >= 0) {
        return Number(item.cooldown_ms);
      }
      return cooldownOf(fallbackMs);
    }

    function nextCooldown(currentMs) {
      const base = cooldownOf(currentMs);
      return Math.min(RETRY_COOLDOWN_MAX_MS, Math.max(RETRY_COOLDOWN_MS, Math.round(base * COOLDOWN_GROWTH)));
    }

    function retryAt(item, cooldownMs) {
      if (!item || !item.since) return '';
      const since = Date.parse(item.since);
      if (!Number.isFinite(since)) return '';
      return new Date(since + cooldownFor(item, cooldownMs)).toISOString();
    }

    // Drop blocked entries whose rule no longer fires: the problem is gone or
    // moved to another action, so the block should not count forever.
    function pruneBlocked(memory, candidates) {
      const mem = sanitizeMemory(memory);
      const ids = new Set((Array.isArray(candidates) ? candidates : []).map(function (item) {
        return String(item && item.id ? item.id : '');
      }));
      const removed = [];
      const keep = [];
      for (let i = 0; i < mem.blocked.length; i += 1) {
        const item = mem.blocked[i];
        const id = item.kind + ':' + item.context;
        if (ids.has(id)) keep.push(item);
        else removed.push(id);
      }
      mem.blocked = keep;
      return { memory: mem, removed: removed };
    }

    // A blocked action waits for the cooldown, then gets one more try. Without
    // a clock it stays blocked, which keeps the old call shape valid.
    function isBlocked(kind, context, memory, now, cooldownMs) {
      const item = blockedEntry(kind, context, memory);
      if (!item) return false;
      if (now == null) return true;
      const since = Date.parse(item.since || '');
      const at = Date.parse(now);
      if (!Number.isFinite(since) || !Number.isFinite(at)) return true;
      return at - since < cooldownFor(item, cooldownMs);
    }

    // Consecutive failures for one kind and scope (or any scope when context is
    // null), read from the history tail. A success breaks the streak.
    function failureStreak(history, kind, context) {
      let total = 0;
      for (let i = history.length - 1; i >= 0; i -= 1) {
        const row = history[i];
        if (row.kind !== kind) continue;
        if (context != null && row.context !== context) continue;
        if (row.ok) break;
        total += 1;
      }
      return total;
    }

    // Consecutive successes for one kind and scope (or any scope when context
    // is null), read from the history tail. A failure breaks the streak.
    function winStreak(history, kind, context) {
      let total = 0;
      for (let i = history.length - 1; i >= 0; i -= 1) {
        const row = history[i];
        if (row.kind !== kind) continue;
        if (context != null && row.context !== context) continue;
        if (!row.ok) break;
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
          const entry = mem.blocked[atIndex];
          entry.failures = Math.max(entry.failures + 1, streak);
          entry.since = at;
          entry.cooldown_ms = nextCooldown(cooldownFor(entry, RETRY_COOLDOWN_MS));
        } else if (streak >= BLOCK_AFTER) {
          mem.blocked.push({ kind: kind, context: context, failures: streak, since: at, cooldown_ms: RETRY_COOLDOWN_MS });
        }
      }
      return mem;
    }

    function contextSummary(kind, memory, now, cooldownMs) {
      const mem = memory || emptyMemory();
      const scopes = {};
      for (let i = 0; i < mem.history.length; i += 1) {
        const row = mem.history[i];
        if (row.kind !== kind) continue;
        if (!scopes[row.context]) scopes[row.context] = { wins: 0, losses: 0 };
        if (row.ok) scopes[row.context].wins += 1;
        else scopes[row.context].losses += 1;
      }
      const out = {};
      Object.keys(scopes).sort().forEach(function (scope) {
        const row = scopes[scope];
        const tries = row.wins + row.losses;
        const conf = confidenceFor(tries);
        const blocked = blockedEntry(kind, scope, mem);
        out[scope] = {
          wins: row.wins,
          losses: row.losses,
          tries: tries,
          rate: (row.wins + 1) / (tries + 2),
          confidence: conf,
          confidence_label: confidenceLabel(conf),
          streak: failureStreak(mem.history, kind, scope),
          win_streak: winStreak(mem.history, kind, scope),
          blocked: !!blocked,
          cooling: blocked ? isBlocked(kind, scope, mem, now, cooldownMs) : false,
          retry_at: blocked ? retryAt(blocked, cooldownMs) : '',
          cooldown_ms: blocked ? cooldownFor(blocked, cooldownMs) : 0,
        };
      });
      return out;
    }

    function summarize(memory, withLast, options) {
      const mem = sanitizeMemory(memory);
      const opts = isObj(options) ? options : {};
      const now = opts.now == null ? null : String(opts.now);
      const nowMs = now == null ? null : Date.parse(now);
      const clockMs = Number.isFinite(nowMs) ? nowMs : null;
      const cooldownMs = cooldownOf(opts.cooldownMs);
      let wins = 0;
      let tries = 0;
      const perKind = {};
      Object.keys(mem.stats).sort().forEach(function (kind) {
        const stat = mem.stats[kind];
        wins += stat.wins;
        tries += stat.tries;
        const conf = confidenceFor(stat.tries);
        const kindRate = rate(kind, mem);
        const recent = recentRate(kind, mem, null, clockMs);
        perKind[kind] = {
          wins: stat.wins,
          losses: stat.losses,
          tries: stat.tries,
          rate: kindRate,
          recent_rate: recent,
          learned_rate: kindScoreRate(kind, mem, clockMs),
          trend: trendOf(kindRate, recent),
          confidence: conf,
          confidence_label: confidenceLabel(conf),
          streak: failureStreak(mem.history, kind, null),
          win_streak: winStreak(mem.history, kind, null),
          last: stat.last || '',
          contexts: contextSummary(kind, mem, now, cooldownMs),
        };
      });
      const blocked = mem.blocked.map(function (item) {
        return Object.assign({}, item, {
          cooldown_ms: cooldownFor(item, cooldownMs),
          retry_at: retryAt(item, cooldownMs),
          cooling: isBlocked(item.kind, item.context, mem, now, cooldownMs),
        });
      });
      const out = {
        hit_rate: tries > 0 ? wins / tries : 0,
        wins: wins,
        tries: tries,
        cooldown_ms: cooldownMs,
        per_kind: perKind,
        blocked: blocked,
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

    function rankCandidates(observation, memory, rules, nowMs) {
      const mem = sanitizeMemory(memory);
      const clockMs = Number.isFinite(Number(nowMs)) ? Number(nowMs) : null;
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
          const streak = failureStreak(mem.history, kind, context);
          const blocked = !!blockedEntry(kind, context, mem);
          const wins = winStreak(mem.history, kind, context);
          const age = streakAge(mem.history, kind, context, clockMs);
          const kindAge = streakAge(mem.history, kind, null, clockMs);
          const kindTryCount = kindTries(kind, mem);
          const scopeExplore = scopeExploreBonus(kindTryCount, contextTries(kind, context, mem), age);
          const score = scoreCandidate(base, learnedRate(kind, context, mem, clockMs), kindTryCount, kindAge, scopeExplore) * streakFactor(streak, blocked, age) * winFactor(wins, age);
          out.push({
            id: kind + ':' + context,
            kind: kind,
            context: context,
            title: String(item.title || kind),
            reason: String(item.reason || ''),
            base: base,
            score: score,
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
      const cooldownMs = cooldownOf(env.cooldownMs);

      function currentMemory() {
        return sanitizeMemory(readMemory());
      }

      function observe(options) {
        return observeFn(options || {});
      }

      function decide(observation, memory) {
        const mem = memory ? sanitizeMemory(memory) : currentMemory();
        const at = Date.parse(now());
        return rankCandidates(observation, mem, rules, Number.isFinite(at) ? at : null);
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
        return summarize(currentMemory(), true, { now: now(), cooldownMs: cooldownMs });
      }

      function hit_rate() {
        return status().hit_rate;
      }

      function run_cycle(options) {
        const opts = options || {};
        const obs = observe(opts);
        let before = currentMemory();
        const at = now();
        const candidates = decide(obs, before);
        const dry = opts.dryRun === true || opts['dry-run'] === true;
        let prunedBlocked = [];
        if (!dry) {
          const pruned = pruneBlocked(before, candidates);
          if (pruned.removed.length) {
            before = pruned.memory;
            writeMemory(before);
            prunedBlocked = pruned.removed;
          }
        }
        const skippedBlocked = [];
        const allowed = [];
        for (let i = 0; i < candidates.length; i += 1) {
          const candidate = candidates[i];
          if (isBlocked(candidate.kind, candidate.context, before, at, cooldownMs)) {
            skippedBlocked.push(candidate.id);
          } else {
            allowed.push(candidate);
          }
        }
        const chosen = allowed.length ? allowed[0] : null;
        const explored = !!(chosen && candidates.length && candidates[0].id !== chosen.id);
        if (dry) {
          return {
            observation: obs,
            candidates: candidates,
            chosen: chosen,
            result: null,
            dry_run: true,
            skipped_blocked: skippedBlocked,
            explored: explored,
            pruned_blocked: [],
            memory: summarize(before, false, { now: at, cooldownMs: cooldownMs }),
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
          skipped_blocked: skippedBlocked,
          explored: explored,
          pruned_blocked: prunedBlocked,
          memory: summarize(after, false, { now: at, cooldownMs: cooldownMs }),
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
        recent_rate: function (kind, context) {
          const at = Date.parse(now());
          return recentRate(kind, currentMemory(), context, Number.isFinite(at) ? at : null);
        },
        context_rate: function (kind, context) { return contextRate(kind, context, currentMemory()); },
      };
    }

    return {
      MEMORY_VERSION: MEMORY_VERSION,
      HISTORY_MAX: HISTORY_MAX,
      BLOCK_AFTER: BLOCK_AFTER,
      RECENCY_DECAY: RECENCY_DECAY,
      RECENCY_HALF_LIFE_MS: RECENCY_HALF_LIFE_MS,
      ageWeight: ageWeight,
      RETRY_COOLDOWN_MS: RETRY_COOLDOWN_MS,
      RETRY_COOLDOWN_MAX_MS: RETRY_COOLDOWN_MAX_MS,
      COOLDOWN_GROWTH: COOLDOWN_GROWTH,
      CONFIDENCE_PRIOR: CONFIDENCE_PRIOR,
      TREND_STEP: TREND_STEP,
      EXPLORE_BONUS: EXPLORE_BONUS,
      CONTEXT_EXPLORE_BONUS: CONTEXT_EXPLORE_BONUS,
      STREAK_PENALTY: STREAK_PENALTY,
      WIN_STREAK_BONUS: WIN_STREAK_BONUS,
      WIN_STREAK_CAP: WIN_STREAK_CAP,
      emptyMemory: emptyMemory,
      sanitizeMemory: sanitizeMemory,
      validateMemory: validateMemory,
      rate: rate,
      recentRate: recentRate,
      contextRate: contextRate,
      recentContextRate: recentContextRate,
      scopedRate: scopedRate,
      contextTries: contextTries,
      scopeWeight: scopeWeight,
      kindTries: kindTries,
      shrinkRate: shrinkRate,
      kindScoreRate: kindScoreRate,
      trendOf: trendOf,
      exploreBonus: exploreBonus,
      scopeExploreBonus: scopeExploreBonus,
      streakAge: streakAge,
      streakFactor: streakFactor,
      winFactor: winFactor,
      learnedRate: learnedRate,
      confidenceFor: confidenceFor,
      confidenceLabel: confidenceLabel,
      score: scoreCandidate,
      blockedEntry: blockedEntry,
      cooldownFor: cooldownFor,
      nextCooldown: nextCooldown,
      pruneBlocked: pruneBlocked,
      retryAt: retryAt,
      isBlocked: isBlocked,
      failureStreak: failureStreak,
      winStreak: winStreak,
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
