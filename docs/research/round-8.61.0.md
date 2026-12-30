# Round 8.61.0 - repo agent time-aware recency and script path checks

## Sources checked (2026-12-30)

- Shared spec: `agent_spec.md`, section "Every round after the first":
  improve the agent learning, add a real new action or check, sharpen the
  rules, make observation more useful, run the agent for real and test it.
- Repo agent code read again for this round: `src/agent.js`,
  `tools/agent-cli.mjs`, `tests/unit/agent.test.js`, `package.json`,
  `.agent/memory.json`, `.agent/check-report.md`, `tools/build.js`,
  `tools/readme.js` and `docs/research/round-8.60.0.md`.
- Skills read for this round: `anti-slop-code`, `clean-code`,
  `tdd-workflow`, `agent-memory`, `agent-regression-evals`.

## What changed in the agent

### Learning

- **Time-aware recency**: the recency-weighted rates now fade by age with a
  7 day half-life (`RECENCY_HALF_LIFE_MS` and `ageWeight()`). A row from two
  weeks ago weighs a quarter of a row from today, so an action that worked
  long ago drops back toward the 0.5 prior and the agent tries it again.
  `recentRate()`, `recentContextRate()`, `scopedRate()` and `learnedRate()`
  take an optional clock; `decide()`, `status()` and `agent.recent_rate()`
  pass the current time. Without a clock the old row-order weight is used,
  so old callers and tests keep the same numbers.

### New check

- `script_paths`: every `node <file>` path in the `package.json` scripts
  must exist, and no script may repeat the same step. It reads the 27
  scripts, counts the `node` steps (225 after the cleanup, 229 before) and
  reports the first duplicate scripts or missing files. The first run of the
  check found 4 repeated steps in the `test` script; this round removed them
  and the check now passes.

### New action

- `dedupe_scripts`: removes repeated steps from the `package.json` scripts
  and writes the file back with the same 2-space JSON format. It fails
  honestly when missing files remain after the cleanup.

### Sharper rules

- The `script_paths` rule routes duplicate steps to `dedupe_scripts` at base
  0.62 and missing files to `write_check_report` with the `script_paths`
  scope at base 0.4.
- `agent_docs` now also requires the README Repo agent section to mention
  `script_paths` and `dedupe_scripts`, and `fix_agent_docs` adds both tokens
  to its repair line.

### Observation

- The observation now runs 20 checks (the check report lists 19 rows and
  leaves its own row out). `script_paths` reads `package.json` once, so the
  extra check is cheap.

## Verification

- `node tests/unit/agent.test.js`: 46/46 checks passed.
- Static: `node tools/build.js --check`, `node tools/check-english.js`,
  `node tools/readme.js check`, `node tools/release.js check`,
  `node tools/readme-truth.js`, `node tools/panel-map.js --check`,
  `node tools/archive.js check` and eslint on the built userscript pass.
- Real CLI runs (`node tools/agent-cli.mjs run --offline`): the agent
  refreshed the research index, then refreshed the check report. The final
  agent line is in the round report.
- `dedupe_scripts` is covered in `tests/unit/agent.test.js`: a fixture with a
  repeated step loses it, the script keeps its order, and a missing file
  still routes to the check report.
- GitHub Actions: the `check` and `windows` workflows pass on `main` at
  8.61.0.
