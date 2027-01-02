# Check report

Version: 8.72.0
Date: 2027-01-02

## Checks

| Check | OK | Detail |
| --- | --- | --- |
| `version_sync` | yes | version 8.72.0 everywhere |
| `package_meta` | yes | package name, private flag, license, author and repository match the repo |
| `lock_meta` | yes | lock name, license, engines and devDependencies match package.json |
| `suites_doc` | yes | docs/SUITES.md matches package.json test (122 unit test files) and 93 docs npm commands exist |
| `module_docs` | yes | src/README.md lists 47 modules in build order |
| `build_fresh` | yes | script and meta match src/ |
| `checksums` | yes | SHA256SUMS.txt matches the script and meta |
| `theme_tokens` | yes | panel and garage theme tokens match for 5 themes and the carbon base |
| `readme_release` | yes | README release block matches CHANGELOG and version |
| `readme_truth` | yes | README version and npm commands are current |
| `release_docs` | yes | CHANGELOG and research note are current |
| `changelog_format` | yes | CHANGELOG headings are dated and sorted newest first |
| `agent_docs` | yes | README, src/README and SECURITY cover the repo agent |
| `english` | yes | no Spanish leftovers in the built userscript |
| `memory_valid` | yes | memory is valid |
| `memory_health` | yes | memory is healthy |
| `research_index` | yes | docs/research/INDEX.md lists 20 round notes |
| `research_notes` | yes | 20 research notes match the CHANGELOG and name their version |
| `panel_map` | yes | PANEL-MAP.md is current: 80-panel.js 95 lines, 6 declarations verified. |
| `archive` | yes | archive: 4 frozen records match their hashes. |
| `tests` | yes | skipped |
| `test_manifest` | yes | 122 unit test files are listed in the test and test:unit scripts |
| `ci_workflows` | yes | workflows canary.yml, check.yml, release-verify.yml, release.yml, screenshots.yml, windows.yml |
| `workflow_pins` | yes | 19 action pins across 6 workflows are SHA pinned |
| `workflow_permissions` | yes | 6 workflows set top-level permissions |
| `docs_links` | yes | 43 relative links in 59 markdown files resolve |
| `script_paths` | yes | 277 node paths in 27 scripts exist with no repeats |
| `gitignore_guard` | yes | 7 required ignore patterns are present |
| `tool_checks` | yes | 17 tool files are syntax-checked by the check script |
| `test_checks` | yes | 140 test files are syntax-checked by the check script |

## Tests

- command: skipped
- total: 0, passed: 0, failed: 0, skipped: 0

## Dependencies

- declared: 4, missing: 0, pinned: 0, outdated: 0

## Errors

- none
