# Check report

Version: 8.69.0
Date: 2026-12-31

## Checks

| Check | OK | Detail |
| --- | --- | --- |
| `version_sync` | yes | version 8.69.0 everywhere |
| `package_meta` | yes | package name, private flag, license, author and repository match the repo |
| `lock_meta` | yes | lock name, license, engines and devDependencies match package.json |
| `suites_doc` | yes | docs/SUITES.md matches package.json test (119 unit test files) and 93 docs npm commands exist |
| `build_fresh` | yes | script and meta match src/ |
| `checksums` | yes | SHA256SUMS.txt matches the script and meta |
| `readme_release` | yes | README release block matches CHANGELOG and version |
| `readme_truth` | yes | README version and npm commands are current |
| `release_docs` | yes | CHANGELOG and research note are current |
| `changelog_format` | yes | CHANGELOG headings are dated and sorted newest first |
| `agent_docs` | yes | README, src/README and SECURITY cover the repo agent |
| `english` | yes | no Spanish leftovers in the built userscript |
| `memory_valid` | yes | memory is valid |
| `memory_health` | yes | memory is healthy |
| `research_index` | yes | docs/research/INDEX.md lists 17 round notes |
| `research_notes` | yes | 17 research notes match the CHANGELOG and name their version |
| `panel_map` | yes | PANEL-MAP.md is current: 80-panel.js 95 lines, 6 declarations verified. |
| `archive` | yes | archive: 4 frozen records match their hashes. |
| `tests` | yes | 30/30 checks passed |
| `test_manifest` | yes | 119 unit test files are listed in the test and test:unit scripts |
| `ci_workflows` | yes | workflows canary.yml, check.yml, release-verify.yml, release.yml, screenshots.yml, windows.yml |
| `workflow_pins` | yes | 19 action pins across 6 workflows are SHA pinned |
| `docs_links` | yes | 34 relative links in 56 markdown files resolve |
| `script_paths` | yes | 271 node paths in 27 scripts exist with no repeats |
| `gitignore_guard` | yes | 7 required ignore patterns are present |
| `tool_checks` | yes | 17 tool files are syntax-checked by the check script |
| `test_checks` | yes | 137 test files are syntax-checked by the check script |

## Tests

- command: node tests/unit/*.test.js (quick set) (5 files)
- total: 30, passed: 30, failed: 0, skipped: 0

## Dependencies

- declared: 4, missing: 0, pinned: 0, outdated: 0

## Errors

- none
