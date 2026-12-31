# Round 8.68.0 - repo agent time-aware streaks and lock metadata sync

## Sources checked (2026-12-30)

- Shared spec: `agent_spec.md`, section "Every round after the first":
  improve the agent learning, add a real new action or check, sharpen the
  rules, make observation more useful, run the agent for real and test it.
- Repo agent code read again for this round: `src/agent.js`,
  `tools/agent-cli.mjs`, `tests/unit/agent.test.js`, `package.json`,
  `package-lock.json`, `.agent/memory.json`, `.agent/check-report.md` and
  `docs/research/round-8.67.0.md`.
- Skills read for this round: `agent-memory`, `agent-regression-evals`,
  `tdd-workflow`, `anti-slop-code`, `clean-code`.

## What changed in the agent

### Learning

- **Time-aware streak effects**: the failure-streak score cut
  (`streakFactor`) and the win-streak boost (`winFactor`) now take the age of
  the last result in the same scope (`streakAge`, 7 day half-life) and fade
  toward no effect as that result gets old. Right after a result the cut is
  still 10% per failure (capped at two) and the boost is still 5% per win
  (capped at three wins); a month later both are almost gone, so an old
  failure stops cutting the score and an old win streak stops lifting it.
  Existing calls without an age keep the full effect.

### New check

- `lock_meta`: `package-lock.json` must match `package.json` on the top-level
  name, the root package name, license, engines and devDependencies. This
  catches a lockfile whose root metadata drifted from the package file.

### New action

- `sync_lock_meta`: copies the package name, license, engines and
  devDependencies from `package.json` into the `package-lock.json` root and
  writes the 2-space JSON format with a trailing newline.

### Sharper rules

- A `lock_meta` failure routes to `sync_lock_meta` at base 0.65.
- `agent_docs` now also requires `lock_meta` and `sync_lock_meta` in the
  README Repo agent section, and `fix_agent_docs` adds both tokens.

### Observation

- The observation now runs 27 checks (the check report lists 26 rows and
  leaves its own row out). `lock_meta` reads `package.json` and
  `package-lock.json`, so the extra check is cheap.

## Verification

- `node tests/unit/agent.test.js`: 62/62 checks passed.
- Static: `node tools/build.js --check`, `node tools/check-english.js`,
  `node tools/readme.js check`, `node tools/release.js check`,
  `node tools/readme-truth.js`, `node tools/panel-map.js --check`,
  `node tools/archive.js check` and eslint on the built userscript pass.
- Real CLI runs (`node tools/agent-cli.mjs run --offline`): the agent
  refreshed the research index (16 notes), synced the lock metadata with
  `sync_lock_meta` (added `license`), and refreshed the check report (quick
  tests 30/30), ending at hit rate 100% (44/44) and 0 blocked.
- `lock_meta` and `sync_lock_meta` are covered in `tests/unit/agent.test.js`:
  a fixture with drifted lock metadata gets it restored and the check passes
  again.
- GitHub Actions: the push runs the `check` and `windows` workflows on
  `main` at 8.68.0, so the full suite runs on CI.
