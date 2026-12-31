# Round 8.67.0 - repo agent win-streak boost and test syntax checks

## Sources checked (2026-12-30)

- Shared spec: `agent_spec.md`, section "Every round after the first":
  improve the agent learning, add a real new action or check, sharpen the
  rules, make observation more useful, run the agent for real and test it.
- Repo agent code read again for this round: `src/agent.js`,
  `tools/agent-cli.mjs`, `tests/unit/agent.test.js`, `package.json`,
  `tests/`, `.agent/memory.json`, `.agent/check-report.md` and
  `docs/research/round-8.66.0.md`.
- Skills read for this round: `agent-memory`, `agent-regression-evals`,
  `tdd-workflow`, `anti-slop-code`, `clean-code`.

## What changed in the agent

### Learning

- **Win-streak boost**: a win streak in the same scope now adds 5% per win to
  the action score (`winFactor()`, `WIN_STREAK_BONUS = 0.05`, capped at
  `WIN_STREAK_CAP = 3` wins), so a proven action wins close calls against a
  fresh one. A loss clears the streak and the boost, and the failure-streak
  cut still applies. The exploration bonus for untried kinds is unchanged.

### New check

- `test_checks`: every JS file under `tests/unit`, `tests/live` and
  `tests/browsers` must be syntax-checked by `node --check` in the
  `package.json` `check` script, so a broken test fails `npm run check`
  before it reaches CI.

### New action

- `add_test_checks`: appends the missing `node --check <file>` steps to the
  `package.json` `check` script and keeps the 2-space JSON format.

### Sharper rules

- A `test_checks` failure routes to `add_test_checks` at base 0.63.
- `agent_docs` now also requires `test_checks` and `add_test_checks` in the
  README Repo agent section, and `fix_agent_docs` adds both tokens.

### Observation

- The observation now runs 26 checks (the check report lists 25 rows and
  leaves its own row out). `test_checks` reads the file names under `tests/`
  and the `package.json` `check` script, so the extra check is cheap.

## Verification

- `node tests/unit/agent.test.js`: 60/60 checks passed.
- Static: `node tools/build.js --check`, `node tools/check-english.js`,
  `node tools/readme.js check`, `node tools/release.js check`,
  `node tools/readme-truth.js`, `node tools/panel-map.js --check`,
  `node tools/archive.js check` and eslint on the built userscript pass.
- Real CLI runs (`node tools/agent-cli.mjs run --offline`): the agent
  refreshed the research index (15 notes), added the missing test syntax
  checks with `add_test_checks` (59 files), refreshed the check report, and
  ended with no change at hit rate 100% (38/38) and 0 blocked.
- `test_checks` and `add_test_checks` are covered in `tests/unit/agent.test.js`:
  a fixture with a missing check step gets it back and the check passes again.
- GitHub Actions: the push runs the `check` and `windows` workflows on
  `main` at 8.67.0, so the full suite runs on CI.
