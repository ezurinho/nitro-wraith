# Round 8.57.0 - repo agent

## Sources checked (2026-12-29)

- Shared spec: `agent_spec.md` (the contract used by every ezurinho repo):
  OBSERVE, DECIDE, ACT, LEARN; memory schema version 1; Laplace rate
  `(wins + 1) / (wins + losses + 2)`; block after two failures of the same
  action and scope; `run_cycle` report line; CLI commands `run`, `status` and
  `reset-memory`.
- Repo checks read again for this round: `tools/build.js`,
  `tools/check-english.js`, `tools/readme.js`, `tools/readme-truth.js`,
  `tools/release.js`, `tools/panel-map.js`, `tools/archive.js`,
  `tools/verify-release.js`, `src/79-panel-css.js` (Paper light skin),
  `src/83-panel-html.js` (footer), `src/80c1-panel-update.js` and
  `tests/unit/harness.js`.
- Sibling JS userscript pattern: `slither-wraith/src/agent.js` and
  `slither-wraith/tools/agent-cli.mjs` (same core names, same memory schema).

## What the repo agent is

- Pure core: `src/agent.js`, built into `nitro-wraith.user.js` after
  `74-panel-dom.js` and before boot. It exposes `NitroWraithAgentCore` with
  `observe`, `decide`, `act`, `learn`, `run_cycle`, `status`, `hit_rate` and
  `rate`, and attaches `window.NitroWraithAgent` with the browser adapter.
- Node CLI: `tools/agent-cli.mjs` imports the same core and adds the real repo
  checks and actions. Commands: `run [--dry-run] [--json] [--full-tests]
  [--no-tests] [--offline]`, `status [--json]`, `reset-memory [--json]`.
- Memory: `.agent/memory.json` (committed, schema version 1: `stats`,
  `blocked`, `history`), written atomically with a temp file and rename.
  History is capped at 200 newest entries. The browser copy uses
  `localStorage["nw.agent"]` with the same schema.
- Learning: a new action kind starts at rate 0.5. Each outcome updates
  `stats[kind]` (`tries`, `wins` or `losses`, `last`) and moves the rate with
  the Laplace prior. Two failures in a row for the same kind and context add a
  `blocked` entry; a later success clears it. Scores are
  `base * (0.25 + 0.75 * rate)`; blocked candidates are skipped in `run_cycle`.

## Checks in the Node CLI (all grounded in the repo's own tools)

| Check | What it reads |
| --- | --- |
| `version_sync` | `src/00-header.js`, `src/10-config.js`, `package.json`, `package-lock.json` (root and `packages[""]`) |
| `build_fresh` | `build.bundle()` / `build.metaHeader()` against `nitro-wraith.user.js` and `nitro-wraith.meta.js` |
| `checksums` | `build.sumsFor()` against `SHA256SUMS.txt` and the built files |
| `readme_release` | `tools/readme.js` `latestEntry` + `render` against the README release block, badge and link |
| `readme_truth` | README badge, release heading, package version and every `npm run` command named in README |
| `release_docs` | `CHANGELOG.md` top entry and `docs/research/round-<version>.md` |
| `agent_docs` | README Repo agent section, `src/README.md` `agent.js` row, `SECURITY.md` `nw.agent` note |
| `english` | `tools/check-english.js` `findingsFor` on the built userscript |
| `memory_valid` | `.agent/memory.json` with the strict memory schema |
| `panel_map` | `node tools/panel-map.js --check` |
| `archive` | `node tools/archive.js check` |
| `tests` | quick set of five fast repo unit test files by default; all files in `test:unit` with `--full-tests`; skipped with `--no-tests` |
| `ci_workflows` | `.github/workflows` has `check.yml`, `release.yml` and `release-verify.yml` (plus the other repo workflows) |

The observation also carries `ci` (workflow files and the last `gh run list`
status when `gh` is available, else `unknown`), `deps` (declared, missing,
pinned, outdated), `errors` (failing checks, test failures and failed memory
history, max 10) and `timestamp`.

## Actions in the Node CLI

| Action | Fixes | Notes |
| --- | --- | --- |
| `sync_version` | `version_sync` | Writes `src/00-header.js` version to config, package and lock; idempotent |
| `build_bundle` | `build_fresh`, `checksums` | Calls `build.write({ root, quiet: true })` |
| `refresh_checksums` | `checksums` | Rewrites `SHA256SUMS.txt` for the current built files |
| `sync_readme_release` | `readme_release` | Uses the repo's `latestEntry` and `render`; fails honestly when CHANGELOG is not at the version |
| `fix_readme_truth` | `readme_truth` | Fixes badge, link and heading; fails honestly when README names a missing npm script |
| `fix_agent_docs` | `agent_docs` | Adds the README section, `src/README.md` row and `SECURITY.md` note |
| `repair_memory` | `memory_valid` | Archives bad memory to `.agent/memory.archive-<ts>.json` and starts fresh |
| `write_check_report` | failing checks without a fix, or a clean refresh | Writes `.agent/check-report.md` from the observation |

Rules also emit `write_check_report` with base 0.3 for context `repo` so the
agent is never idle: when every check passes it refreshes the report and
records the cycle. A failing check without a fix action emits a report
candidate with base 0.4; if the action fails twice for that context it is
blocked and the next candidate runs.

## Browser adapter and panel line

- `src/agent.js` browser adapter checks `storage`, `memory_valid` and
  `panel_mounted`; its only action is `repair_memory`. It sends no request and
  touches no game value.
- `src/83-panel-html.js` adds `.agent-line` in the footer, between the status
  line and the foot bar, so it stays visible in Simple and Advanced modes and
  on every tab. `src/80a0-panel-refs.js` adds `agentLine` and `agentText`;
  `src/80c3-panel-tail.js` paints it on every panel update;
  `src/80a1-panel-create.js` runs one agent cycle when the panel mounts.
- `src/79-panel-css.js` styles it with theme variables only: a flat rule, a
  left accent bar, a status mark and monospace tabular numbers. It has no
  gradients or shadows, and follows the Paper light skin and the other six
  skins through `--card`, `--line`, `--acc`, `--dim` and `--warn`.
- `src/80a1-panel-create.js` runs `runAgentCycle()` after the panel is mounted;
  `window.__ntaDebug.agentRun` exposes the cycle for the test bench.

## What changed

- New `src/agent.js` (core + browser adapter + panel paint helpers).
- New `tools/agent-cli.mjs` (Node CLI with the real checks and actions).
- New `tests/unit/agent.test.js` (learning contract, CLI actions on a temp copy
  of the repo, browser adapter with a stub DOM, shipped wiring and docs).
- `tools/build.js`: added `agent.js` to `MODULES`, exported its helpers and
  made `bundle`, `write` and `check` accept a root directory so the CLI can run
  on a test fixture; the command line behavior is unchanged.
- Panel: `.agent-line` markup, CSS, refs, paint call and boot cycle.
- Docs: README Repo agent section, `src/README.md` row, `SECURITY.md` note,
  CHANGELOG 8.57.0 entry and this note.
- Version markers at 8.57.0 in `src/00-header.js`, `src/10-config.js`,
  `package.json`, `package-lock.json`, rebuilt `nitro-wraith.user.js`,
  `nitro-wraith.meta.js`, `SHA256SUMS.txt` and the README release block.
- `package.json`: `agent` script and `tests/unit/agent.test.js` in `test`,
  `test:unit` and `check` (plus `node --check` for the CLI, the core and the
  new test).

## Verification

- `node tests/unit/agent.test.js`: 26/26 checks passed.
- `npm run test:unit`: 77 files, 1112/1112 checks passed after the last build.
- `node tests/live/live.test.js`: 91/91 checks passed.
- Live Chrome harness (`node tests/live/run.js`, headless Chrome): 529/529
  checks passed, including the new panel line and the short viewport layout.
- Static checks: `node tools/build.js --check`, `node tools/check-english.js`,
  `npm run lint`, `node tools/panel-map.js --check`, `node tools/archive.js
  check`, `node tools/readme.js check`, `node tools/release.js check`,
  `node tools/readme-truth.js`, `node tools/verify-release.js v8.57.0` and
  `sha256sum -c SHA256SUMS.txt` all pass.
- Real CLI run (`node tools/agent-cli.mjs run --offline`):
  `agent: refresh the check report · hit rate 100% (4/4) · 0 blocked`.
  `.agent/check-report.md` lists all 13 checks as ok, and
  `.agent/memory.json` keeps the cycle history.
