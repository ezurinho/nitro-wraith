# Round 8.60.0 - repo agent scope confidence and docs checks

## Sources checked (2026-12-30)

- Shared spec: `agent_spec.md`, section "Every round after the first":
  improve the agent learning, add a real new action or check, sharpen the
  rules, make observation more useful, run the agent for real and test it.
- Repo agent code read again for this round: `src/agent.js`,
  `tools/agent-cli.mjs`, `tests/unit/agent.test.js`, `.agent/memory.json`,
  `.agent/check-report.md`, `tools/build.js`, `tools/readme.js`,
  `tools/check-english.js`, `tools/panel-map.js`, `tools/archive.js` and
  `docs/research/round-8.59.0.md`.

## What changed in the agent

### Learning

- **Confidence-weighted scope blend**: `learnedRate()` no longer splits the
  kind rate and the scope rate 50/50 for every scope. It now weights the
  scope rate by the scope confidence (`tries / (tries + 4)`, the same curve
  `status` shows). One scope row moves the score a little; a long scope
  history moves it a lot. New helpers `contextTries()` and `scopeWeight()`
  expose the count and the weight.
- **Recency-weighted scope rate**: the scope side of the blend is 60%
  all-time scope rate and 40% recency-weighted scope rate (`scopedRate()`).

### New checks

- `docs_links`: every relative Markdown link and image in `README.md`,
  `CHANGELOG.md`, `SECURITY.md`, `DESIGN.md`, `src/README.md`, `docs/*.md`
  and `docs/research/*.md` must point to a file that exists. Links inside
  fenced code blocks are ignored. The check reports the first missing
  targets.
- `agent_docs` is stricter: the README must also mention `workflow_pins`,
  `check_report`, `docs_links`, `fix_changelog_heading` and `sort_changelog`,
  so the agent docs cannot drift behind the agent.

### New action

- `sort_changelog`: sorts the `CHANGELOG.md` entries newest first by version
  when the order check fails. It keeps each entry text whole, fails honestly
  when a heading is not `X.Y.Z — YYYY-MM-DD`, and refuses to sort when a
  version is ahead of the userscript version.

### Sharper rules

- The `changelog_format` rule now routes three ways: a hyphen heading goes to
  `fix_changelog_heading`, an out-of-order entry (`is listed after`) goes to
  `sort_changelog`, and anything else writes the check report for the
  `changelog_format` scope.
- `docs_links` failing emits a `write_check_report` candidate with the
  `docs_links` scope at base 0.4.
- `fix_agent_docs` adds the new README tokens when the section is present but
  missing them.

### Observation

- The observation now runs 19 checks (the check report lists 18 rows and
  leaves its own row out). `docs_links` reads 17 small Markdown files, so the
  extra check is cheap. Skipped test runs still report `tests_ms: 0`.

## Verification

- `node tests/unit/agent.test.js`: 44/44 checks passed.
- Static: `node tools/build.js --check`, `node tools/check-english.js`,
  `node tools/readme.js check`, `node tools/release.js check`,
  `node tools/readme-truth.js`, `node tools/panel-map.js --check`,
  `node tools/archive.js check` and eslint on the built userscript pass.
- Real CLI runs (`node tools/agent-cli.mjs run --offline`): the agent
  refreshed the research index, then the check report, and reported the
  agent line below in the round report.
- GitHub Actions: the `check` and `windows` workflows pass on `main` at
  8.60.0.
