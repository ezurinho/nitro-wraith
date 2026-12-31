# Round 8.69.0 - repo agent stale-kind exploration and docs suites check

## Sources checked (2026-12-31)

- Shared spec: `agent_spec.md`, section "Every round after the first":
  improve the agent learning, add a real new action or check, sharpen the
  rules, make observation more useful, run the agent for real and test it.
- Repo agent code read again for this round: `src/agent.js`,
  `tools/agent-cli.mjs`, `tests/unit/agent.test.js`, `package.json`,
  `docs/SUITES.md`, `.agent/memory.json`, `.agent/check-report.md` and
  `docs/research/round-8.68.0.md`.
- Skills read for this round: `agent-memory`, `agent-regression-evals`,
  `tdd-workflow`, `anti-slop-code`, `clean-code`.

## What changed in the agent

### Learning

- **Stale-kind exploration**: the exploration bonus for low-confidence kinds
  (`exploreBonus(tries, age)`) now takes the age of the kind's last result
  and fades with the same 7 day half-life as the rates. A kind that was tried
  many times long ago gets its full bonus again, so old history stops locking
  the agent away from retrying it. `scoreCandidate` and `rankCandidates` pass
  the age of the kind's last result, and `streakAge` with a null context reads
  any scope. Calls without an age keep the old behavior.

### New check

- `suites_doc`: every npm command in `docs/*.md` must exist in `package.json`
  scripts, and the `docs/SUITES.md` `npm test` row must state the real unit
  test count from the `package.json` `test` script and match whether `npm test`
  runs the live test.

### New action

- `fix_suites_doc`: rewrites the `docs/SUITES.md` `npm test` row with the real
  unit test count and keeps the live-test mention only when `npm test` runs it,
  while keeping the other columns.

### Sharper rules

- A `suites_doc` failure for a stale table routes to `fix_suites_doc` at base
  0.62; a doc that names a missing npm script routes to `write_check_report`
  in the `docs_commands` scope.
- `agent_docs` now also requires `suites_doc` and `fix_suites_doc` in the
  README Repo agent section, and `fix_agent_docs` adds both tokens.

### Observation

- The observation now runs 28 checks (the check report lists 27 rows and
  leaves its own row out). `suites_doc` reads `docs/*.md`, `docs/SUITES.md`
  and `package.json`, so the extra check is cheap.

## Verification

- `node tests/unit/agent.test.js`: 64/64 checks passed.
- Static: `node tools/build.js --check`, `node tools/check-english.js`,
  `node tools/readme.js check`, `node tools/release.js check`,
  `node tools/readme-truth.js`, `node tools/panel-map.js --check`,
  `node tools/archive.js check` and eslint on the built userscript pass.
- Real CLI runs (`node tools/agent-cli.mjs run --offline`): the agent
  refreshed the research index (17 notes), fixed the stale `docs/SUITES.md`
  row with `fix_suites_doc` (119 unit test files), and refreshed the check
  report (quick tests 30/30), ending at hit rate 100% (48/48) and 0 blocked.
- `suites_doc` and `fix_suites_doc` are covered in `tests/unit/agent.test.js`:
  a fixture with the stale count and live-test claim gets the row rewritten
  and the check passes again, and a doc with a missing npm script routes to
  the check report.
- GitHub Actions: the push runs the `check` and `windows` workflows on
  `main` at 8.69.0, so the full suite runs on CI.
