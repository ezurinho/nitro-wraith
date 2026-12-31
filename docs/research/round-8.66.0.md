# Round 8.66.0 - repo agent failure-streak score cut and tool syntax checks

## Sources checked (2026-12-30)

- Shared spec: `agent_spec.md`, section "Every round after the first":
  improve the agent learning, add a real new action or check, sharpen the
  rules, make observation more useful, run the agent for real and test it.
- Repo agent code read again for this round: `src/agent.js`,
  `tools/agent-cli.mjs`, `tests/unit/agent.test.js`, `package.json`,
  `tools/`, `.agent/memory.json`, `.agent/check-report.md` and
  `docs/research/round-8.65.0.md`.
- Skills read for this round: `agent-memory`, `agent-regression-evals`,
  `tdd-workflow`, `anti-slop-code`, `clean-code`.

## What changed in the agent

### Learning

- **Failure-streak score cut**: one recent failure in the same scope now cuts
  the action score by 10% (`streakFactor()`, `STREAK_PENALTY = 0.1`, capped at
  two failures) so another action gets a turn before the 2-failure block.
  A win clears the streak and the cut. A blocked action keeps its raw score
  because the block already skips it.

### New check

- `tool_checks`: every `tools/*.js`, `tools/*.mjs` and `tools/*.cjs` file must
  be syntax-checked by `node --check` in the `package.json` `check` script, so
  a broken tool fails `npm run check` before it reaches a release.

### New action

- `add_tool_checks`: appends the missing `node --check tools/<file>` steps to
  the `package.json` `check` script and keeps the 2-space JSON format.

### Sharper rules

- A `tool_checks` failure routes to `add_tool_checks` at base 0.64.
- `agent_docs` now also requires `tool_checks` and `add_tool_checks` in the
  README Repo agent section, and `fix_agent_docs` adds both tokens.

### Observation

- The observation now runs 25 checks (the check report lists 24 rows and
  leaves its own row out). `tool_checks` reads the file names in `tools/` and
  the `package.json` `check` script, so the extra check is cheap.
- The unit test run retries up to 3 times when Windows returns the busy spawn
  error `3221225794` (0xC0000142). The real run hit this error once on
  `check-english.test.js`; the retry keeps the observation honest on a busy PC.

## Verification

- `node tests/unit/agent.test.js`: 58/58 checks passed.
- Static: `node tools/build.js --check`, `node tools/check-english.js`,
  `node tools/readme.js check`, `node tools/release.js check`,
  `node tools/readme-truth.js`, `node tools/panel-map.js --check`,
  `node tools/archive.js check` and eslint on the built userscript pass.
- Real CLI runs (`node tools/agent-cli.mjs run --offline`): the agent
  refreshed the research index (14 notes), added the missing tool syntax
  checks with `add_tool_checks` (5 files), refreshed the check report,
  recovered from one busy Windows spawn error, and ended with no change at
  hit rate 100% (34/34) and 0 blocked.
- `tool_checks` and `add_tool_checks` are covered in `tests/unit/agent.test.js`:
  a fixture with a missing check step gets it back and the check passes again.
- GitHub Actions: the push runs the `check` and `windows` workflows on
  `main` at 8.66.0, so the full suite runs on CI.
