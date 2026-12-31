# Round 8.65.0 - repo agent stale block pruning and gitignore guard

## Sources checked (2026-12-30)

- Shared spec: `agent_spec.md`, section "Every round after the first":
  improve the agent learning, add a real new action or check, sharpen the
  rules, make observation more useful, run the agent for real and test it.
- Repo agent code read again for this round: `src/agent.js`,
  `tools/agent-cli.mjs`, `tests/unit/agent.test.js`, `.gitignore`,
  `tools/build.js`, `.agent/memory.json`, `.agent/check-report.md` and
  `docs/research/round-8.64.0.md`.
- Skills read for this round: `agent-memory`, `agent-regression-evals`,
  `tdd-workflow`, `anti-slop-code`, `clean-code`.

## What changed in the agent

### Learning

- **Stale block pruning**: a blocked action now clears its block when its
  rule stops firing (`pruneBlocked()` in `src/agent.js`, run at the start of
  every real cycle and reported as `pruned_blocked`). A problem fixed another
  way no longer counts as blocked in the report line and status; a rule that
  still fires keeps its block and its cooldown. Dry runs do not write memory.

### New check

- `gitignore_guard`: `.gitignore` must keep the 7 required ignore patterns
  (`node_modules/`, `.release-notes.md`, `.agent/*.tmp`, `coverage/`,
  `*.log`, `tests/visual/current/`, `tests/visual/diff/`), so build output,
  logs, temp files and generated release notes are never committed.

### New action

- `fix_gitignore`: appends the missing ignore patterns under a
  `# Repo agent guard` comment and creates `.gitignore` when it is missing.

### Sharper rules

- A `gitignore_guard` failure routes to `fix_gitignore` at base 0.7.
- `agent_docs` now also requires `gitignore_guard` and `fix_gitignore` in the
  README Repo agent section, and `fix_agent_docs` adds both tokens.

### Observation

- The observation now runs 24 checks (the check report lists 23 rows and
  leaves its own row out). `gitignore_guard` reads `.gitignore`, a small
  file already in the repo, so the extra check is cheap.

## Verification

- `node tests/unit/agent.test.js`: 56/56 checks passed.
- Static: `node tools/build.js --check`, `node tools/check-english.js`,
  `node tools/readme.js check`, `node tools/release.js check`,
  `node tools/readme-truth.js`, `node tools/panel-map.js --check`,
  `node tools/archive.js check` and eslint on the built userscript pass.
- Real CLI runs (`node tools/agent-cli.mjs run --offline`): the agent
  refreshed the research index, then refreshed the check report, and
  reported the agent line in the round report.
- `gitignore_guard` and `fix_gitignore` are covered in
  `tests/unit/agent.test.js`: a fixture with a missing pattern gets it back
  and the check passes again.
- GitHub Actions: the push runs the `check` and `windows` workflows on
  `main` at 8.65.0, so the full suite runs on CI.
