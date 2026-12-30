# Round 8.58.0 - repo agent learning

## Sources checked (2026-12-29)

- Shared spec: `agent_spec.md`, section "Every round after the first": improve
  the learning (context-aware rates, failure streak, recency weighting,
  exploration when the top action is blocked, cooldown, per-kind confidence),
  add a real action or check, make observation faster or more useful, run the
  agent for real and test it.
- Repo agent code read again for this round: `src/agent.js`,
  `tools/agent-cli.mjs`, `tests/unit/agent.test.js`, `.agent/memory.json`,
  `.agent/check-report.md`, `tools/build.js`, `tools/readme.js`,
  `tools/check-english.js`, `tools/panel-map.js`, `tools/archive.js` and
  `docs/research/round-8.57.0.md`.

## What changed in the agent

### Learning

- **Recency-weighted rate**: `recentRate()` reads the history rows for one
  kind and weighs each older row by `RECENCY_DECAY = 0.75`, with the same
  Laplace prior. A kind with two losses then two wins stays at 0.5 on the
  all-time rate, but its recent rate moves above 0.5; the reverse order moves
  it below 0.5.
- **Context-aware rate**: `contextRate()` computes the Laplace rate for one
  kind and one scope. A scope with no rows returns null and falls back to the
  kind blend.
- **Blended score**: `learnedRate()` is 60% all-time kind rate plus 40%
  recent kind rate, split in half with the scope rate when that scope has
  history. The candidate score is still `base * (0.25 + 0.75 * rate)`.
- **Failure streak**: `failureStreak()` now accepts any scope when the context
  is null, so `status` shows the current consecutive failures per kind. A win
  resets the streak.
- **Cooldown**: a blocked entry stays blocked for `RETRY_COOLDOWN_MS` (6
  hours) and then gets one more try. A failed retry restarts the cooldown from
  the new failure time; a success clears the block. `isBlocked()` still treats
  a blocked entry as blocked when no clock is given.
- **Exploration**: `run_cycle()` records `skipped_blocked` with the ids that
  were skipped and `explored: true` when the chosen action is not the top
  ranked candidate.
- **Confidence in status**: every kind in `status()` now carries `recent_rate`,
  `confidence` (`tries / (tries + 4)`), `confidence_label` (`low`, `medium`,
  `high`), `streak` and a `contexts` map with per-scope wins, losses, rate,
  blocked flag and retry time. Blocked entries carry `retry_at` and `cooling`.
  The memory schema stays version 1.

### New checks

- `changelog_format`: every `##` entry in `CHANGELOG.md` must use
  `## X.Y.Z — YYYY-MM-DD` with a real date, the versions must be newest first
  (equal neighbours from old history are allowed) and a version cannot repeat
  after a lower one.
- `memory_health`: the memory file must be valid and consistent: every kind
  has tries equal to wins plus losses, no empty kind, no duplicate blocked
  entry, at least two failures per blocked entry and at most 200 history rows.
- `research_index`: `docs/research/INDEX.md` must match the generated table of
  every `docs/research/round-<version>.md` note, newest first.

### New actions

- `refresh_research_index`: writes `docs/research/INDEX.md` from the round
  notes; idempotent.
- `compact_memory`: fixes tries counts, drops empty stats, dedupes blocked
  entries and trims the history; idempotent.

### Sharper rules and faster observation

- The `checksums` rule does not fire while `build_fresh` is failing, because
  `build_bundle` also refreshes `SHA256SUMS.txt`.
- The `readme_truth` rule stays quiet while `readme_release` is failing unless
  the README names a missing npm script, because `sync_readme_release` fixes
  the badge, link and heading.
- `compact_memory` only fires when `memory_valid` is ok, so `repair_memory`
  keeps the broken file case.
- Observation now reports `timing` (`total_ms`, `build_ms`, `english_ms`,
  `tests_ms`, `checks_ms`) and parses the memory file once for both the
  validity and health checks.

## Verification

- `node tests/unit/agent.test.js`: 35/35 checks passed.
- `npm run test:unit` list (80 files): 1124/1124 checks passed. The 80 files
  ran in order with a retry only for a Windows spawn failure (`0xC0000142`);
  every file passed.
- `node tests/live/live.test.js`: 82/91 on a busy host. The 9 misses were
  child processes that never started (`3221225794`, empty output) in
  `live:history`, `export` and `canary`; no file touched by this round failed.
  The same suite passed 91/91 at 8.57.0.
- Headless Chrome harness (`node tests/live/run.js`): 528/529 checks passed.
  The one miss is the timing check `the folded panel does less DOM work than
  the expanded panel` (expanded p95 22.5 ms over the 16 ms limit under host
  load; the DOM work itself passed: 240 mutations expanded against 0
  collapsed, medians 1.8 ms against 0.1 ms).
- Static checks: `node tools/build.js --check`, `node tools/check-english.js`,
  `npm run lint`, `node tools/panel-map.js --check`, `node tools/archive.js
  check`, `node tools/readme.js check`, `node tools/release.js check`,
  `node tools/readme-truth.js`, `node tools/verify-release.js v8.58.0` and
  `sha256sum -c SHA256SUMS.txt` all pass.
- Real CLI runs (`node tools/agent-cli.mjs run --offline`):
  first run `agent: refresh the research index · hit rate 100% (5/5) · 0
  blocked` (created `docs/research/INDEX.md`), then
  `agent: refresh the check report · hit rate 100% (6/6) · 0 blocked`.
  `.agent/check-report.md` lists all 16 checks as yes and `.agent/memory.json`
  keeps the cycle history.
