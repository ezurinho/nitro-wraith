# Round 8.59.0 - repo agent learning and checks

## Sources checked (2026-12-30)

- Shared spec: `agent_spec.md`, section "Every round after the first":
  improve the agent learning, add a real new action or check, sharpen the
  rules, make observation more useful, run the agent for real and test it.
- Repo agent code read again for this round: `src/agent.js`,
  `tools/agent-cli.mjs`, `tests/unit/agent.test.js`, `.agent/memory.json`,
  `.agent/check-report.md`, `tools/build.js`, `tools/readme.js`,
  `tools/check-english.js`, `tools/panel-map.js`, `tools/archive.js` and
  `docs/research/round-8.58.0.md`.
- CI logs from 8.58.0: the live Chrome check "the race panel stays inside a
  short viewport with its actions visible" and the Windows visual baselines
  for the Tune and Log views.

## What changed in the agent

### Learning

- **Recency-weighted scope rate**: new `recentContextRate()` reads the
  history rows for one kind and one scope with the same 0.75 decay as
  `recentRate()`. New `scopedRate()` is 60% all-time scope rate plus 40%
  recent scope rate. `learnedRate()` splits the kind blend in half with that
  scope rate when the scope has history, so a scope that starts or stops
  working moves the score faster.
- **Cooldown backoff**: a blocked entry now stores its own `cooldown_ms`.
  The first block waits 6 hours; each failed retry doubles the wait
  (6h -> 12h -> 24h) and the cap is 24 hours. A success clears the block and
  the backoff, so a later block starts again at 6 hours. `retryAt()` and
  `isBlocked()` read the entry cooldown, and `memory_health` flags a bad one;
  `compact_memory` clamps it.
- **Win streak and per-scope confidence**: new `winStreak()` counts
  consecutive wins for a kind and scope, and a failure resets it. `status()`
  now shows `win_streak` for every kind and scope, plus `confidence`,
  `confidence_label`, `streak` and `cooldown_ms` for each scope.

### New checks

- `workflow_pins`: every `uses:` line in `.github/workflows/*.yml` must pin
  a 40-character lowercase hex SHA and carry a `# v...` version label. This
  is the same policy as the repo's action pin guard, checked from the agent
  without a Python run.
- `check_report`: `.agent/check-report.md` must exist, name the current
  version and list every current check with the same yes/no row. The check
  ignores the date, the test counts and the detail text, so a dry run without
  tests or a new day does not make a current report stale.

### New action

- `fix_changelog_heading`: rewrites `## X.Y.Z - YYYY-MM-DD` headings to the
  em dash form `## X.Y.Z — YYYY-MM-DD`. It is idempotent and fails honestly
  when there is no simple heading to fix. The `changelog_format` rule picks
  it only for that fixable pattern; other format problems and version order
  still go to `write_check_report` with the `changelog_format` scope.

### Sharper rules

- `check_report` failing raises the `write_check_report` (`repo`) rule to
  base 0.35; when the report is current the fallback stays at 0.3.
- `workflow_pins` failing emits a `write_check_report` candidate with the
  `workflow_pins` scope at base 0.4.
- `write_check_report` now builds the report with `checkReportText()`, the
  same text the check compares, and leaves the `check_report` row out so the
  check never depends on itself.

## Short viewport and visual baselines

- `@media (max-height: 420px)` now keeps the agent line on one row with an
  ellipsis, clamps the status line to one row and hides the brand line, so
  the actions stay inside the panel at 320 x 300.
- The Windows visual baselines are regenerated on the Windows runner for
  the footer agent line and the 8.59.0 version.

## Verification

- `node tests/unit/agent.test.js`: 40/40 checks passed.
- `node tools/build.js --check`, `node tools/check-english.js`,
  `node tools/readme.js check`, `node tools/release.js check`,
  `node tools/panel-map.js --check`, `node tools/archive.js check` and
  `node tools/readme-truth.js`: all pass.
- Real CLI runs (`node tools/agent-cli.mjs run --offline`):
  first run `agent: refresh the research index · hit rate 100% (7/7) · 0
  blocked` (index refreshed with 7 round notes), then `agent: refresh the
  check report · hit rate 100% (8/8) · 0 blocked`, then `agent: refresh the
  check report · hit rate 100% (9/9) · 0 blocked` (report already current).
- GitHub Actions: the `check` live Chrome harness and the `windows` visual
  suite pass on `main` at 8.59.0.
