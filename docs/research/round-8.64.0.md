# Round 8.64.0 - repo agent exploration bonus and unit test manifest checks

## Sources checked (2026-12-30)

- Shared spec: `agent_spec.md`, section "Every round after the first":
  improve the agent learning, add a real new action or check, sharpen the
  rules, make observation more useful, run the agent for real and test it.
- Repo agent code read again for this round: `src/agent.js`,
  `tools/agent-cli.mjs`, `tests/unit/agent.test.js`, `package.json`,
  `tests/unit/`, `tools/build.js`, `.agent/memory.json`,
  `.agent/check-report.md` and `docs/research/round-8.63.0.md`.
- Skills read for this round: `agent-memory`, `agent-regression-evals`,
  `tdd-workflow`, `anti-slop-code`, `clean-code`.

## What changed in the agent

### Learning

- **Exploration bonus**: the score now adds a small optimistic bonus for
  low-confidence kinds (`exploreBonus()`, `EXPLORE_BONUS = 0.1`):
  `score = base * (0.25 + 0.75 * rate + explore)`, where `explore` is
  `0.1 * (1 - kind confidence)`. An untried action gets the full bonus so it
  gets a chance before a long history locks the choice in; the bonus fades as
  tries grow. `rankCandidates()` passes the kind tries to `scoreCandidate()`.

### New check

- `test_manifest`: every `tests/unit/*.test.js` file must be listed in the
  `package.json` scripts `test` and `test:unit`. The first run found 7 unit
  test files missing from the `test` script (`achievements`, `flight-ring`,
  `keepalive-shared`, `live-compare-csv`, `race-eta`, `season-range`,
  `sticker-boost`) and 39 missing from `test:unit`, so CI was not running
  those 7 tests.

### New action

- `add_test_files`: appends the missing unit test files to the `test` and
  `test:unit` scripts in `package.json` and keeps the 2-space JSON format.
  The real run fixed both scripts, so `npm test` in CI now runs all 119 unit
  test files and `npm run test:unit` runs the full unit suite.

### Sharper rules

- A `test_manifest` failure routes to `add_test_files` at base 0.68.
- `agent_docs` now also requires `test_manifest` and `add_test_files` in the
  README Repo agent section, and `fix_agent_docs` adds both tokens.
- `scriptPathProblems()` and the new manifest check share `nodePathOf()` and
  `listedNodePaths()` so script parsing stays in one place.

### Observation

- The observation now runs 23 checks (the check report lists 22 rows and
  leaves its own row out). `test_manifest` reads the 119 file names in
  `tests/unit` and the two `package.json` scripts, so the extra check is
  cheap.

## Verification

- `node tests/unit/agent.test.js`: 54/54 checks passed.
- Static: `node tools/build.js --check`, `node tools/check-english.js`,
  `node tools/readme.js check`, `node tools/release.js check`,
  `node tools/readme-truth.js`, `node tools/panel-map.js --check`,
  `node tools/archive.js check` and eslint on the built userscript pass.
- Real CLI runs (`node tools/agent-cli.mjs run --offline`): the agent added
  the missing unit test files with `add_test_files`, refreshed the research
  index, then refreshed the check report, and reported the agent line in the
  round report.
- `add_test_files` is covered in `tests/unit/agent.test.js`: a fixture with
  missing script entries gets them back and the check passes again.
- GitHub Actions: the `check` and `windows` workflows pass on `main` at
  8.64.0.
