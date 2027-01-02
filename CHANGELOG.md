# Changelog

## 8.72.0 — 2027-01-02

- Micro breaks: when Breaks is on, the race loop takes two 1 min active breaks at 20 and 41 minutes of the run, from the 2026 IJERPH randomized crossover trial (two 1 min active breaks every 20 min). The context banner names `Micro break` and asks the user to stand up; the log records the start and end, the run stores `microBreaksTaken` so a reload does not repeat a break, and the second break is the last one.
- Touch controls: panel and garage buttons use `touch-action: manipulation` and a transparent tap highlight, so mobile taps do not wait for double-tap zoom while pinch zoom still works (MDN `touch-action`).
- Presets cover more of the real feature list: `mysteryBox`, `achievements` and `stickers` join `PRESET_FEATURES` and the five presets. `Warm-up`, `Daily`, `Ranked` and `Marathon` turn them on; `Low-end` turns all three off to stay light. `tests/unit/presets.test.js` still fails on a missing feature or a value the real control cannot hold.
- Repo agent learning: `scopeWeight(tries, age)` fades the scope rate weight with the age of the last scope row (7 day half-life), so an old scope stops pulling the score away from the kind history while a fresh scope counts as before.
- New check: `workflow_permissions` verifies that every workflow file under `.github/workflows` has a top-level `permissions:` block. New action: `fix_workflow_permissions` inserts `permissions:\n  contents: read` before `jobs:` when the block is missing.
- Sharper rules: a `workflow_permissions` failure routes to `fix_workflow_permissions` (base 0.61); `agent_docs` and `fix_agent_docs` require `workflow_permissions`, `fix_workflow_permissions` and `scopeWeight`; observation now runs 31 checks.
- Research: `docs/research/round-8.72.0.md` records Nitro Type updates (2026-12-16 gray nametag and Liberty Demon XRT, 2026-12-10 Facebook login retired, 2026-12-07 four Mystery Box cars, 2026-12-06 Xmaxx 2026 season, 2026-11-17 Nitro Radio fixes), the Xmaxx 2026 news (season ends 2027-01-10), the Nitro Radio news (2025-12-06), the IJERPH active-break trial (2026-09-24) and MDN `touch-action`.
- Renders and docs: fresh Pit Wall captures in `docs/renders` (page, advanced, log, clock, days, milestone, pace, goal and chart at 1920, 1440, 1366 and 390), refreshed `docs/screenshots`, rebuilt `assets/hero.png`, `assets/panel-preview.png` and `assets/themes.png`, and refreshed `tests/visual/baselines` (30 baselines).
- Real run: the agent refreshed the check report for 8.72.0; all 31 observation checks pass (quick tests skipped) and the line is `agent: refresh the check report · hit rate 100% (53/53) · 0 blocked`.
- Tests: `tests/unit/queue.test.js` adds the 20/41 min micro break schedule (30/30); `tests/unit/pit-wall.test.js` adds touch controls and the micro break state copy (9/9); `tests/unit/presets.test.js` adds the three new real features (7/7); `tests/unit/agent.test.js` adds the stale scope weight and `workflow_permissions` / `fix_workflow_permissions` checks (69/69); all 122 unit test files pass and `tests/live/live.test.js` passes 91/91.

## 8.71.0 — 2027-01-02

- Pit Wall polish: the Live card shows a warm-up ramp line (`warm-up 1/5 · 186 → 196 wpm`) while the session climbs to its target, the race progress bar has five flat sector ticks, mobile heights use `100dvh` with a `100vh` fallback, preset buttons have a visible focus ring, and applying a preset announces it in the polite live region.
- Preset hotkeys: `Alt+Shift+1..5` applies `Warm-up`, `Daily`, `Ranked`, `Marathon` or `Low-end` from the race frame or the page around it, saved like a click; `Alt+Shift+digit` no longer steals an `Alt+digit` skin key, the Info key list and preset button titles name the keys, and preset buttons carry `aria-keyshortcuts`.
- Presets stay synced with the real feature list: `humanPauses` (Natural pauses, `CONFIG.humanize.pauses`) joins `PRESET_FEATURES` and every preset sets it, so changing it shows Custom; `tests/unit/presets.test.js` still fails when a preset names a missing feature or a value the real control cannot hold.
- Repo agent learning: `scopeExploreBonus(kindTries, contextTries, contextAge)` fades the scope novelty bonus back in as the last result in that scope gets old (7 day half-life), so a stale scope gets a new try while a fresh scope try keeps the bonus at zero.
- New check: `module_docs` verifies that `src/README.md` lists every module in `tools/build.js` order. New action: `fix_module_docs` rewrites the module table in build order, keeps existing descriptions and adds missing rows.
- Sharper rules: a `module_docs` failure routes to `fix_module_docs` (base 0.66); `agent_docs` and `fix_agent_docs` require `module_docs` and `fix_module_docs`; observation now runs 30 checks.
- Research: `docs/research/round-8.71.0.md` records Nitro Type updates (Xmaxx 2026 on 2026-12-06, Facebook login retired 2026-12-10, accuracy bug fix 2026-10-22), TypeTest.io warm-up protocol (2026-03-20), MDN ARIA live regions and the Pitwall timing screen.
- Renders and docs: fresh Pit Wall captures in `docs/renders` (page, advanced, log, clock, days, milestone, pace, goal and chart at 1920, 1440, 1366 and 390), refreshed `docs/screenshots`, rebuilt `assets/hero.png`, `assets/panel-preview.png` and `assets/themes.png`, and refreshed `tests/visual/baselines` (30 baselines) with a passing RGB motion proof.
- Real run: the agent refreshed the check report for 8.71.0; all 30 observation checks pass (quick tests skipped) and the line is `agent: refresh the check report · hit rate 100% (51/51) · 0 blocked`.
- Tests: `tests/unit/presets.test.js` (7/7) adds the shortcut map, announcement and `humanPauses` mapping; `tests/unit/pit-wall.test.js` (8/8) pins the warm-up line, sector ticks, focus ring and `100dvh`; `tests/unit/agent.test.js` adds the stale-scope bonus and `module_docs` / `fix_module_docs` checks (67/67); all 122 unit test files pass and `tests/live/live.test.js` passes 91/91.

## 8.70.0 — 2027-01-01

- Pit Wall UI redesign: new visual identity for the race panel and the garage — deep ink navy (`#07121b`), warm chalk ink (`#f4efe2`), signal orange (`#ff6b35`), slanted orange number plate, uppercase Bahnschrift wordmark, one family with tabular figures, horizontal tab bar with visible labels, timing-board hero with an SVG accuracy ring, chamfered one-click presets, flat 2 px cards and a neutral `NITRO WRAITH · MIT` footer. Paper becomes a warm sand pit board with burnt orange. `DESIGN.md` and `README.md` describe the new system; `tests/unit/pit-wall.test.js` pins it.
- One-click presets: `src/29-presets.js` builds `Warm-up`, `Daily`, `Ranked`, `Marathon` and `Low-end` from a feature manifest that maps to the real setters, limit steps and switches. The active preset is saved in `autoTyperPreset`, exported in the config snapshot, shown in the header row, at the top of Tune and in the garage, and changing any value shows Custom. `tests/unit/presets.test.js` fails when a preset names a missing feature or a value the real control cannot hold.
- Repo for everyone: removed the personal footer and startup line, added a four-step first-run card, waiting-banner setup copy, neutral README setup steps and `tests/unit/repo-for-everyone.test.js` so no personal name, handle or account value can return to the shipped UI or setup docs. Public repository URLs and package metadata stay as distribution identity.
- Repo agent learning: a known action kind that has never run in a scope gets a small scope novelty bonus (`scopeExploreBonus`, `CONTEXT_EXPLORE_BONUS = 0.06`), so it gets one real try in a new scope before the kind history locks the choice; untried kinds keep the single `exploreBonus`.
- New check: `theme_tokens` compares the race panel and garage theme token blocks (five themed palettes and the Carbon base, allowing the garage's lifted `--dim` and panel-only tokens). New action: `sync_theme_tokens` copies drifted panel tokens into the garage sheet.
- Sharper rules: a `theme_tokens` failure routes to `sync_theme_tokens` (base 0.64); `agent_docs` and `fix_agent_docs` now also require `theme_tokens`, `sync_theme_tokens` and `scopeExploreBonus` in the README Repo agent section.
- Renders and docs: fresh Pit Wall captures in `docs/renders` (page, advanced, log, clock, days, milestone, pace, goal and chart at 1920, 1440, 1366 and 390), refreshed `docs/screenshots`, rebuilt `assets/hero.png`, `assets/panel-preview.png` and `assets/themes.png`, a README Screenshots section and refreshed `tests/visual/baselines`.
- Real run: the agent refreshed the check report for 8.70.0; all 29 observation checks pass (quick tests skipped), `theme_tokens` reports panel and garage tokens match for 5 themes and the carbon base, and the line ends at hit rate 100% (50/50) with 0 blocked.
- Tests: new `tests/unit/presets.test.js` (6/6), `tests/unit/pit-wall.test.js` (7/7) and `tests/unit/repo-for-everyone.test.js` (4/4); `tests/unit/agent.test.js` adds checks for the scope novelty bonus, `theme_tokens`, `sync_theme_tokens` and the new rule routing (66/66); all 122 unit test files pass and `tests/live/live.test.js` passes 91/91, including the one-family design floor and the 9 px type floor.

## 8.69.0 — 2026-12-31

- Repo agent learning: the exploration bonus for low-confidence kinds now comes back as the kind's last result gets old (`exploreBonus(tries, age)`, 7 day half-life). A kind that was tried many times long ago gets its full exploration bonus again, so old history no longer locks the agent away from retrying it; `scoreCandidate` and `rankCandidates` pass the age of the kind's last result, and `streakAge` with a null context reads any scope.
- New check: `suites_doc` checks that every npm command in `docs/*.md` exists in `package.json` scripts and that the `docs/SUITES.md` `npm test` row matches the current unit test count and live-test mention. New action: `fix_suites_doc` rewrites the `docs/SUITES.md` `npm test` row with the real unit test count and keeps the live-test mention only when `npm test` runs it.
- Real run: `docs/SUITES.md` said `npm test` ran 17 unit test files, while `package.json` runs 119; the agent fixed the count with `fix_suites_doc` (119 unit test files, live test mention kept), refreshed the research index to 17 notes and refreshed the check report (quick tests 30/30), ending at hit rate 100% (48/48) with 0 blocked.
- Sharper rules: a `suites_doc` failure for a stale table routes to `fix_suites_doc` (base 0.62); a doc that names a missing npm script routes to `write_check_report` in the `docs_commands` scope; `agent_docs` now also requires `suites_doc` and `fix_suites_doc` in the README Repo agent section.
- Tests: `tests/unit/agent.test.js` adds checks for the age-aware exploration bonus, `suites_doc`, `fix_suites_doc` and the new rule routing.

## 8.68.0 — 2026-12-30

- Repo agent learning: streak effects now fade with the age of the last result in the same scope (`streakAge`, 7 day half-life). The failure-streak score cut (`streakFactor`) and the win-streak boost (`winFactor`) keep their full strength right after a result and fade toward no effect as the streak gets old, so a stale failure stops cutting the score and a stale win streak stops lifting it.
- New check: `lock_meta` checks that `package-lock.json` top-level name, root name, license, engines and devDependencies match `package.json`. New action: `sync_lock_meta` copies those fields from `package.json` into the lock root and keeps the 2-space JSON format.
- Real run: the check found the lock root missing `license` (`MIT`) from `package.json`; the agent added it with `sync_lock_meta`, refreshed the research index to 16 notes and refreshed the check report (quick tests 30/30), ending at hit rate 100% (44/44) with 0 blocked.
- Sharper rules: a `lock_meta` failure routes to `sync_lock_meta` (base 0.65); `agent_docs` now also requires `lock_meta` and `sync_lock_meta` in the README Repo agent section.
- Tests: `tests/unit/agent.test.js` adds checks for the time-aware streak fade, `lock_meta`, `sync_lock_meta` and the new rule routing.

## 8.67.0 — 2026-12-30

- Repo agent learning: a win streak in the same scope now adds 5% per win to the action score (`winFactor`, `WIN_STREAK_BONUS = 0.05`, capped at 3 wins), so a proven action wins close calls; a loss clears the boost and the failure-streak cut still applies.
- New check: `test_checks` checks that every JS file under `tests/unit`, `tests/live` and `tests/browsers` is syntax-checked by `node --check` in the `package.json` `check` script. New action: `add_test_checks` appends the missing `node --check <file>` steps to the `check` script.
- Real run: the check found 59 test files missing from the `check` script; the agent added them with `add_test_checks`, so `npm run check` now syntax-checks every test file (137 files).
- Sharper rules: a `test_checks` failure routes to `add_test_checks` (base 0.63); `agent_docs` now also requires `test_checks` and `add_test_checks` in the README Repo agent section.
- Tests: `tests/unit/agent.test.js` adds checks for the win-streak boost, `test_checks`, `add_test_checks` and the new rule routing.

## 8.66.0 — 2026-12-30

- Repo agent learning: one recent failure in the same scope now cuts the action score by 10% (`streakFactor`, `STREAK_PENALTY = 0.1`, capped at 2 failures), so another action gets a turn before the 2-failure block; a win clears the streak and the cut, and a blocked action keeps its raw score because the block already skips it.
- New check: `tool_checks` checks that every `tools/*.js`, `tools/*.mjs` and `tools/*.cjs` file is syntax-checked by `node --check` in the `package.json` `check` script. New action: `add_tool_checks` appends the missing `node --check tools/<file>` steps to the `check` script.
- Real run: the check found 5 tool files missing from the `check` script (`panel-shot.js`, `readme-truth.js`, `renders.js`, `rgb-proof.js`, `verify-release.js`); the agent added them with `add_tool_checks`, so `npm run check` now syntax-checks every tool file.
- Sharper rules: a `tool_checks` failure routes to `add_tool_checks` (base 0.64); `agent_docs` now also requires `tool_checks` and `add_tool_checks` in the README Repo agent section.
- Observation fix: the unit test run retries up to 3 times when Windows returns the busy spawn error `3221225794` (0xC0000142), so a busy PC does not look like a failing test. The real run hit this error once on `check-english.test.js`; the retry keeps the observation honest.
- Tests: `tests/unit/agent.test.js` adds checks for the failure-streak score cut, `tool_checks`, `add_tool_checks` and the new rule routing.

## 8.65.0 — 2026-12-30

- Repo agent learning: a blocked action now clears its block when its rule stops firing (`pruneBlocked` in `run_cycle`, reported as `pruned_blocked`). A problem fixed another way no longer counts as blocked in the report line and status; a rule that still fires keeps its block.
- New check: `gitignore_guard` checks that `.gitignore` keeps the 7 required ignore patterns (`node_modules/`, `.release-notes.md`, `.agent/*.tmp`, `coverage/`, `*.log`, `tests/visual/current/`, `tests/visual/diff/`), so build output, logs, temp files and release notes are never committed. New action: `fix_gitignore` appends the missing patterns under a Repo agent guard comment.
- Sharper rules: a `gitignore_guard` failure routes to `fix_gitignore` (base 0.7); `agent_docs` now also requires `gitignore_guard` and `fix_gitignore` in the README Repo agent section.
- Tests: `tests/unit/agent.test.js` adds checks for the stale block pruning, `gitignore_guard`, `fix_gitignore` and the new rule routing.

## 8.64.0 — 2026-12-30

- Repo agent learning: the score now adds an exploration bonus for low-confidence kinds (`exploreBonus`, `EXPLORE_BONUS = 0.1`): `score = base * (0.25 + 0.75 * rate + explore)`, where `explore` is `0.1 * (1 - kind confidence)`. An untried action gets the full bonus so it gets a chance; the bonus fades as tries grow.
- New check: `test_manifest` checks that every `tests/unit/*.test.js` file is listed in the `package.json` scripts `test` and `test:unit`. New action: `add_test_files` appends missing unit test files to both scripts in `package.json` and keeps the 2-space JSON format.
- Real run: the check found 7 unit test files missing from the `test` script (`achievements`, `flight-ring`, `keepalive-shared`, `live-compare-csv`, `race-eta`, `season-range`, `sticker-boost`) and 39 missing from `test:unit`; the agent added them with `add_test_files`, so CI now runs those 7 tests.
- Sharper rules: a `test_manifest` failure routes to `add_test_files` (base 0.68); `agent_docs` now also requires `test_manifest` and `add_test_files` in the README Repo agent section.
- Tests: `tests/unit/agent.test.js` adds checks for the exploration bonus, `test_manifest`, `add_test_files` and the new rule routing.

## 8.63.0 — 2026-12-30

- Repo agent status: `status` now shows a trend per kind (`trendOf`: up, down or flat when the recent rate moves more than 0.05 from the all-time rate) and the kind score rate (`kindScoreRate`, `learned_rate`) that feeds the score. The status text lists both, so the agent shows where a kind is going and what the score really uses.
- New check: `package_meta` checks `package.json` name `nitro-wraith`, `private: true`, license `MIT` matching `LICENSE`, author `ezurinho` and repository `github.com/ezurinho/nitro-wraith`. New action: `fix_package_meta` restores those fields in `package.json` and fails honestly when `LICENSE` is missing or not MIT.
- Sharper rules: `package_meta` routes fixable fields to `fix_package_meta` and a missing or non-MIT `LICENSE` to the check report with the `package_meta` scope. `agent_docs` now also requires `package_meta` and `fix_package_meta` in the README Repo agent section.
- Tests: `tests/unit/agent.test.js` adds checks for the status trend and learned rate, `package_meta`, `fix_package_meta` and the new rule routing.

## 8.62.0 — 2026-12-30

- Repo agent learning: the kind rate is now shrunk toward the 0.5 prior by the kind confidence (`kindTries`, `shrinkRate`), so one lucky win moves the score less than a long history. Both the all-time kind rate and the recent kind rate shrink before the scope blend, and `learnedRate` keeps its optional clock.
- New check: `research_notes` checks every `docs/research/round-*.md` note: the name must be `round-X.Y.Z.md`, the note text must name its version, and CHANGELOG must have a dated `## X.Y.Z` heading for it. New action: `create_research_note` writes the missing round note for the current version from the top CHANGELOG entry and fails honestly when the CHANGELOG and userscript versions differ.
- Sharper rules: `release_docs` routes a missing research note to `create_research_note` and other problems to the check report; `research_notes` failures route to the check report with the `research_notes` scope. `agent_docs` now also requires `research_notes` and `create_research_note` in the README Repo agent section.
- Tests: `tests/unit/agent.test.js` adds checks for the kind confidence shrink, `research_notes`, `create_research_note` and the new rule routing.

## 8.61.0 — 2026-12-30

- Repo agent learning: the recency-weighted rates now fade by age with a 7 day half-life (`ageWeight`), so an outcome from weeks ago counts less than one from today and a stale action goes back toward the 0.5 prior. `recentRate`, `recentContextRate`, `scopedRate` and `learnedRate` take an optional clock; `decide`, `status` and the agent `recent_rate` pass the current time.
- New check: `script_paths` checks that every `node <file>` path in `package.json` scripts exists and that no script repeats the same step. New action: `dedupe_scripts` removes repeated steps from `package.json` scripts. The rule picks `dedupe_scripts` for duplicate steps and the check report for missing files.
- Repo cleanup: removed 4 duplicate steps from the `test` script (`history-error`, `history-wpm-chart`, `consistency` and `rewards-log` ran twice), so `npm test` runs each test once. The new `script_paths` check keeps scripts free of repeats.
- Tests: `tests/unit/agent.test.js` adds checks for the time-aware recency fade, `script_paths`, `dedupe_scripts` and the new rule routing.

## 8.60.0 — 2026-12-30

- Repo agent learning: the score now weights the scope rate by the scope confidence (tries / (tries + 4)), so one scope row moves the score a little and a long scope history moves it a lot. The scope rate itself blends the all-time scope rate with a recency-weighted scope rate.
- New checks: `docs_links` checks that every relative Markdown link in the README, docs and research notes points to a real file; `agent_docs` now also requires the README to mention `workflow_pins`, `check_report`, `docs_links`, `fix_changelog_heading` and `sort_changelog`, and `fix_agent_docs` adds those tokens when they are missing.
- New action: `sort_changelog` sorts the CHANGELOG entries newest first when the order check fails; it fails honestly when a heading is not `X.Y.Z — YYYY-MM-DD` or a version is ahead of the userscript. The changelog rule now picks `fix_changelog_heading` for a hyphen heading, `sort_changelog` for out-of-order entries and the check report for other problems.
- Tests: `tests/unit/agent.test.js` adds checks for the confidence-weighted scope blend, `docs_links`, `sort_changelog`, the stricter `agent_docs` check and the new rule routing.

## 8.59.0 — 2026-12-30

- Repo agent learning: the scope rate now blends the all-time scope rate with a recency-weighted scope rate, so a scope that starts or stops working moves the score faster. A blocked action doubles its cooldown after each failed retry (6h -> 12h -> 24h cap) and a success clears the block and the backoff. `status` also shows a win streak per kind and per scope, plus per-scope confidence and the blocked cooldown.
- New checks and actions: `workflow_pins` checks that every `uses:` line in `.github/workflows/*.yml` is pinned to a 40-char SHA with a version label; `check_report` checks that `.agent/check-report.md` matches the current version and the yes/no row of every check; new action `fix_changelog_heading` turns a `## X.Y.Z - YYYY-MM-DD` heading into the em dash form. The changelog rule picks `fix_changelog_heading` only for that fixable pattern and keeps the report rule for other format problems.
- Short viewport: the panel keeps its actions inside a 300 px tall window. The agent line stays on one row with an ellipsis, the status line clamps to one row and the brand line hides while the window is short.
- Visual baselines: the Windows visual baselines are refreshed for the footer agent line and the 8.59.0 version.
- Tests: `tests/unit/agent.test.js` adds checks for the recency-weighted scope rate, the cooldown backoff and cap, the win streak and per-scope confidence, `workflow_pins`, `check_report`, `fix_changelog_heading` and the short viewport CSS.

## 8.58.0 — 2026-12-29

- Repo agent learning: the score now blends the all-time Laplace rate, a recency-weighted rate from the history and a scope-aware rate for the same action and context, so the agent reacts faster when an action starts or stops working. The failure streak resets on a win, and a blocked action waits for a 6 hour cooldown before it gets one more try; a failed retry restarts the cooldown and a success clears the block.
- Agent decisions: when the top action is blocked, the cycle skips it and explores the next allowed action (`skipped_blocked` and `explored` in the report). The checksums rule no longer fires while the build is stale, and the README truth rule stays quiet when the release block sync fixes it.
- New checks and actions: `changelog_format` checks every CHANGELOG heading and its newest-first order, `memory_health` checks the stats counts and blocked list, and `research_index` checks the generated `docs/research/INDEX.md` (new action `refresh_research_index`). New action `compact_memory` fixes tries counts and drops empty stats. Observation now records `timing` (total, build, English and test time).
- Agent status: `node tools/agent-cli.mjs status` shows the rate, recent rate, confidence and failure streak for each kind, the per-context rows and the retry time for blocked actions.
- Tests: `tests/unit/agent.test.js` adds checks for the recency-weighted rate, context-aware rates, the cooldown and retry, per-kind confidence, the exploration report, the new checks and actions, and the timing field.

## 8.57.0 — 2026-12-29

- Repo agent: new `src/agent.js` runs one small autonomous agent with no LLM and no chat: OBSERVE, DECIDE, ACT, LEARN. The core is built into the userscript and runs the panel line; the Node CLI `tools/agent-cli.mjs` runs the same core on the repo checks and actions. Every result goes to `.agent/memory.json` with the shared schema (`stats`, `blocked`, `history`), a Laplace success rate per action kind, and a block after two failures in a row for the same action and scope.
- Agent checks and actions: version lines (`sync_version`), build freshness (`build_bundle`), checksums (`refresh_checksums`), README release block (`sync_readme_release`), README truth (`fix_readme_truth`), agent docs (`fix_agent_docs`), memory (`repair_memory`), check report (`write_check_report`), plus read-only checks for release docs, English, panel map, archive, unit tests and CI workflows. Dry-run, status and reset-memory commands included; `--full-tests` runs the full unit suite in observe.
- Panel line: a flat `agent-line` in the footer shows the last decision, hit rate and blocked count, follows every skin including Paper light, and keeps its memory in `localStorage["nw.agent"]`. The browser agent only checks storage, memory and the mounted panel.
- Tests: `tests/unit/agent.test.js` covers the learning contract (prior 0.5, wins raise the rate and change the choice, two failures block, success clears, memory persists, dry-run writes nothing), the CLI checks and actions on a temp copy of the repo, and the browser adapter with a stub DOM.
## 8.56.0 — 2026-12-29

- Live bootstrap shape fix: on the live site `NTBOOTSTRAP()` returns a list of `[key, value]` pairs and the inline script on every page folds that list into `NTGLOBALS`. New `bootstrapObject` and `bootstrapValue` in `src/20-utils.js` read the pair list and the folded object. `seasonBoot` and `leagueTierList` now use them, so the Season card gets the live season name, end date, reward count and level thresholds without opening `/season`, and the league rules come from the live `LEAGUES` table with the built-in table as fallback.
- Season card: the empty state names the live season ("Xmaxx 2026") before the account XP arrives, and `leagueRules` now defaults to the live tier list. The Mystery Box car name reads the same helper (`bootstrapValue('CARS')`).
- Tests: `tests/unit/bootstrap-shape.test.js` (7 checks: pair-list fold, `NTGLOBALS` and pair-list reads, season bootstrap, league tier list, shipped wiring); the live harness now mocks `NTBOOTSTRAP` with the live pair-list shape and checks the live season name on the empty card plus the live reward count and levels on the page parser.

## 8.55.0 — 2026-12-29

- League page fallback: the live `/leagues` page draws a Personal table and a Team table with the same row markup. `leagueParsePage` now reads team rows (`.leagues--standings--team` with `[TAG]` and the team name, plus members, races and XP) and returns a team activity; `leagueTierFromLabel` and `leagueTierFromPage` take the tier from the page header, including the tournament round. New `leagueApplyPageActivity` sends team rows to `autoTyperLeagueTeam` and player rows to `autoTyperLeague`, so a page read never replaces the other snapshot.
- League page watcher: `leagueCapturePage` now watches the table while `/leagues` stays open and reads again when the Personal / Team switch swaps the table; it stops after leaving the route. New `leagueOnRoute` runs from `leagueBoot` and from the queue `onNavigate` hook.
- Team tag match: new `leagueTeamMatches` hides a saved team snapshot that belongs to another team tag, `leagueMaybeRefresh` fetches a team read right after a team change, and the League card and garage tooltip only show the team row for the current tag. The team row now says `unranked` and the tooltip says "your team is not on the board yet this week" when the team has no place yet.
- Achievement card state: the live card classes now decide first (`is-claimable` ready, `is-complete` claimed, `is-claimable-noGold` Gold locked), and `achievementStateFromText` no longer reads bare `still` or `progress` as locked. The Gold seasonal card with "Checked twice and still on top." is now claimed when its Claim button shows.
- Tests: `tests/unit/league-page.test.js` (9 checks: team table parse, team cell text, player table, header tier, tag match, page routing, route watcher, card tag match, shipped wiring); `tests/unit/league-team.test.js` updates the team wording and garage tag match; `tests/unit/achievements-live.test.js` adds the description and class state checks.

## 8.54.0 — 2026-12-29

- Team league tracker: the Leagues page also ranks teams by team XP, and the site calls `/api/v2/leagues/team/activity` for that table. The Weekly league card now shows a `team` row (`[TAG] #12 of 30 · safe`) when the account is in a team, with the team name, member count, zone and XP gap in its tooltip. `leagueSnapshotFromActivity` reads team rows (`tag`, `name`, `members`) and finds your team by tag; `leagueApplyTeamActivity` saves the team snapshot in its own `autoTyperLeagueTeam` key; `leagueRefresh` reads both tables in one pass; the garage `league` row tooltip names the team place too.
- Friends race error cards: the live bundle also paints "Race Host Left" and "Invite-Only Race". `raceErrorKind` now names both as `join`, so the race frame and the queue leave through "Go To Your Garage" instead of waiting for the watchdog.
- Tests: `tests/unit/league-team.test.js` (5 checks: team snapshot and text, tag match and ties, missing and junk reads, own storage key and end time, shipped wiring and version); `tests/unit/live-edge.test.js` adds the two friends race error cards.

## 8.53.0 — 2026-12-28

- Account read fix for the live site: `/api/v2/stats/summary` returns `racingStats` rows (`board`, `played`, `typed`, `errs`, `secs`) and `lessonStats` rows (`avgScore`, `avgAcc`, `highestScore`), not the guessed `wpm` and `highestSpeed` keys. New `summaryAccountStats` in `src/24-pace.js` reads the all-time board with the site's own WPM and accuracy formulas and takes the top from the best lesson score; `fetchAccountStats` in `src/30-profile.js` uses it when the old picker finds nothing.
- Monthly history fix: `/api/v2/stats/data/bymonth` answers `{ logs: [...] }`, so `accountRows` now also looks at `logs` and the lifetime average is read again.
- Live page read: the profile sidebar (`.pane-userStat`) and the speedometer (`.speedometer-text`) print the number before its label ("135 WPM Avg Speed"). `readPageStats` reads those containers by class, and `statsFromText` reads a number that sits before the label on the same line.
- Garage account read: the top window now reads the account at boot, so the garage panel and the Health center show the account without waiting for the tab to come back.
- No race without an account read: the garage queue waits for the read instead of pressing "Race Now", and the race frame goes back to the garage instead of entering a race it cannot type. Before, a failed read opened a race with no keys and ended in a disqualification loop.
- Tests: `tests/unit/calibration-pace.test.js` adds the live summary rows and the value-before-label page text; `tests/unit/live-edge.test.js` adds the shipped wiring checks.

## 8.52.0 — 2026-12-24

- Simple mode is now truly simple: the race panel shows the context banner with its state pill, the pace chip, the setup strip only when something needs attention, the big WPM and accuracy numbers, today and streak, best race, target and race facts, the progress bar and the Pause / Stop buttons. Target lines, the 7-day and best cells, the state fact, the copy button and the advanced cards wait in Advanced.
- Advanced mode reads better: one step up in type size and spacing across the header, cards, rows, settings, logs, buttons and rail. The rail buttons and glide are 34 px and the panel keeps its flat design and its 356 px width.
- Garage Simple / Advanced: the garage panel has the same mode toggle as the race panel, and the choice is shared through `autoTyperUiMode`. Simple shows the context banner, today's WPM and races, season warnings and the main buttons; Advanced adds every row, the reason line, the mode chip and the Copy tool. The social view stays read-only and keeps its rows.
- Race panel context pill: the context banner now shows the state pill (`AUTO`, `LIVE`, `PAUSED`, `STOPPED`, `OFFLINE`, and so on) next to the title and detail. The setup strip hides itself in Simple mode when every check passes (`data-setup="ok"`).
- Cash gift API schedule fix: if localStorage is blocked, the saved deadline always read 0 and the queue could ask the cash gift endpoint again on every tick. New `giftApiNext` in `src/85-queue-helpers.js` keeps the later of the saved and in-memory deadlines, and `giftApiSchedule` writes both.
- Tests: `tests/unit/live-edge.test.js` adds the `giftApiNext` helper and the in-memory schedule wiring; `tests/unit/panel-mode.test.js` adds the Simple mode layout, context pill, setup strip and garage mode wiring; the visual baselines are regenerated for the new layout.

## 8.51.0 — 2026-12-23

- Cash gift card title: the live card can paint "You've Got Cash" before the amount and the "Claim Your Gift" button are there. `cashGiftModal` in `src/20-utils.js` now names the card from the title alone, and `boxRewardFromText` in `src/85-queue-helpers.js` ignores the title text so it is never read as a Mystery Box reward.
- Cash gift API fallback: the site only asks for pending gifts when the profile mounts, so a long race session can leave a gift waiting. While a race is live and no gift card is on screen, the queue calls the same `POST /api/v2/players/receive-cash` endpoint the site calls on the profile, at most once per `CONFIG.gifts.apiCheckMs` (5 min). New `cashGiftSummary` names the amount and sender in the panel notice; `CONFIG.gifts.apiFallback` turns it off, and `window.__ntaDebug.cashGiftApi` is the test hook.
- Tests: `tests/unit/live-edge.test.js` adds the title-only card, the summary helper and the shipped wiring checks; `tests/unit/box-reward.test.js` checks the title text is not a box reward; the live harness checks the title-only card and the API fallback.

## 8.50.0 — 2026-12-23

- Cash gift card: when a friend sends cash, the garage or profile shows a "You've Got Cash" card with a "Claim Your Gift" button. New pure `cashGiftModal` in `src/20-utils.js` names the card; `handleModal` in `src/90-queue.js` presses "Claim Your Gift" with the queue cooldown, and `CONFIG.gifts.claim` turns it off. The Mystery Box reader (`boxModal`) and `boxRewardFromText` now ignore the gift card, so a gift is never counted as a box claim or read as a box reward.
- Tests: `tests/unit/live-edge.test.js` adds the cash gift helper and shipped wiring checks; `tests/unit/box-reward.test.js` checks the gift text is not a box reward; the live harness checks the gift card is claimed and is not picked as a Mystery Box.

## 8.49.0 — 2026-12-23

- Friends Race card: the garage "Friends Race" button opens a card with host and join tabs. It covers the garage and its buttons start or join a friends race. `siteNoticeKind` in `src/36-queue-policy.js` now names it `friends-race`; `closeSiteNotice` in `src/30-profile.js` closes it with its own X only while the queue is armed (`queueArmedNow` reads `ntQueue:armedAt`) and never presses "Start a Friends Race", "Invite & Race" or "Join". A stopped bot leaves the card open for the user.
- Daily Challenges feature unlocked card: the live card carries `modal--ftue-daily-challenges`; `siteNoticeKind` now names it `daily-ftue` from the class, so it closes with its own X or Close button even if the text changes.
- Qualifying race support: a new account first sees "Let's get a feel for your typing speed" with a "Start the Race!" button, and after the race a summary card with "Keep Racing". New `qualifyingScreenKind` in `src/20-utils.js` names both cards; `handleBlockingModal` in `src/70-session.js` presses "Start the Race!" and `clickNextRace` presses "Keep Racing". New `window.__ntaDebug.qualifyingScreen` hook.
- Tests: `tests/unit/site-notice.test.js` adds the Friends Race and Daily Challenges FTUE checks; `tests/unit/live-edge.test.js` adds the qualifying card helper and shipped wiring checks; the live harness checks the Friends Race card (closed only when armed), the Daily Challenges card and the qualifying start button.

## 8.48.0 — 2026-12-23

- Daily Challenges window fix: the live bootstrap can carry today's three challenges plus tomorrow's three, and the site paints only the first three active ones (`expiration >= now`). The old read used every active definition, so tomorrow's accuracy, nitro, sticker, win and session goals could change today's assists. New `dailyChallengeActive` in `src/36-queue-policy.js` filters and slices the same window; `readChallengeProgress` in `src/77-panel-challenges.js` uses it for the panel and the assists.
- Race error cards: the live race bundle shows "Connection Lost", "Accuracy Too Low", "Race Is Full", "Invalid Session", "You Are Not Logged In", "Cookies Required" and "Unable to Join Race". New `raceErrorKind` in `src/20-utils.js` names them; `handleBlockingModal` in `src/70-session.js` and `handleModal` in `src/90-queue.js` take the game's own exit: the garage for accuracy, full and join errors, the login page for a dead session, and a stop with a notice when cookies are blocked. `looksLikeConnectionError` also reads "Connection Lost".
- Mystery Box car name and error cards: the API returns a car id for a car reward; `boxCarName` in `src/85-queue-helpers.js` reads the garage bootstrap (`NTGLOBALS.CARS`) and `boxRewardText` shows the car name instead of `car #123`. `boxRewardFromText` returns an empty string for the "problem claiming" and "already checked" cards, so they are not counted as claims. The garage box row tooltip names the last claim, when it fell and how many claims are recorded.
- Tests: `tests/unit/live-edge.test.js` (4 checks: active challenge window, tomorrow goals do not drive assists, race error kinds, shipped wiring and version 8.48.0); `tests/unit/box-reward.test.js` adds the car name and error card checks; the live harness checks the three-challenge window, the race error cards, the car name and the box row tooltip.

## 8.47.0 — 2026-12-23

- Mystery Box reward log fix: the live garage reward card says "You Earned $ 1,500!" (with a space after the dollar sign), "You Earned 1,500 XP!", "You Earned 2,500 Nitros!" or "You Earned <car name>". The old click parser missed the space and the XP and car forms, so the panel's last-claim line said "claimed" instead of the reward; the API path printed "experience" for XP. New `boxRewardFromText` in `src/85-queue-helpers.js` reads all four live forms, `boxRewardText` now formats `experience` as `1,500 XP`, and `boxRewardFromModal` uses the new parser.
- Mystery Box modal detection and loading wait: `boxModal` now prefers the live `modal--mysterybox` theme class over a text match on another open card, and the click flow waits for the loading card ("Your reward is being delivered") to paint the reward before closing it, so a slow answer is not counted as a claim or left open. New `boxModalLoading` helper and `window.__ntaDebug.boxRewardFromText` hook.
- Tests: `tests/unit/box-reward.test.js` (7 checks: live money, XP, nitros and car text, ad and loading text ignored, `boxRewardText` XP, loading text helper, shipped wiring and version 8.47.0, click flow wait); the live harness checks the live reward text and the loading modal class.

## 8.46.0 — 2026-12-23

- Achievements live page fix: the live `/achievements` cards have no data ids and draw the claim control as a `button.btn` "Claim Prize Now!", a "Completed ..." note on a claimed card, a progress line on a card still in progress and an "Upgrade Now To Claim" link on a Gold card. The old scan keyed those cards by an empty id, so the queue never clicked the button and ready rewards stayed unclaimed. `achievementsFromDocument` now gives every row a `key` (the real id or a text key), counts `is-complete` and "Completed" as claimed, reads `is-claimable-noGold` as Gold locked, and `achievementsGoldLocked` no longer marks a Gold member card ("Nitro Gold Member") as locked. `achievementsScanButtonByKey` and `achWaitForClaimKey` in `src/90-queue.js` find the live card by the same key and click its own button; the claim API still only uses real ids.
- Achievement reward modal: after a claim the site opens a transparent modal (`modal--achmoney` / `modal--achloot` / `modal--achcar`, `.modal-achInterior`, `.modal-achBG`) with a Close button, an Equip button or link and no X. New helpers `achievementRewardKind`, `achievementRewardCloseButton` and `achievementRewardPick` in `src/37-achievements.js` and `closeAchievementReward` in `src/30-profile.js` press Close with a human pause and never Equip or Learn More. The closer runs in the queue tick after the reward popup, in the frame heartbeat and through `window.__ntaDebug.achievementReward`; `CONFIG.achievements.enabled = false` turns it off.
- Tests: `tests/unit/achievements-live.test.js` (9 checks: live card scan and keys, claimed and Gold states, Gold member claim, button lookup by key, reward modal pick for cash, car, title, sticker and trail, other modals ignored, shipped wiring and version markers); the live harness checks the live achievement card markup and the reward modal.

## 8.45.0 — 2026-12-23

- Nitro Math announcement notice: the live bundle still renders the "Nitro Math Beta is Here!" card (`.modal--nitro-math-announcement`; its "Play Now!" button goes to nitromath.com). It was the last notice card the script did not know. `siteNoticeKind` in `src/36-queue-policy.js` now names it `'nitro-math'` from the class or the text, so `closeSiteNotice` closes it with its own X and never presses "Play Now!".
- Desktop alerts when the bot needs you: with the TUNE Desktop alerts switch on and browser permission granted, `notifyUser` now also fires for a CAPTCHA (race frame and `/race`), a sign-in that needs you (signed out, password form, reloads spent, SSO gave up), a permanently banned account, a queue stopped by Race Now bounces or a DQ streak, a stuck page that spent its reloads and a site block. The same 20 s per-tag limit applies, so a notice seen from the frame and the top window sends one alert. The TUNE tooltip and the header docs name the new alerts.
- Tests: `tests/unit/site-notice.test.js` (9 checks) and `tests/unit/human-alerts.test.js` (5 checks); the live harness checks that the Nitro Math card closes with its own X and never Play Now!.

## 8.44.0 — 2026-12-23

- Site notice cards auto-close: the site shows notice cards that cover the garage: the weekly league update ("OK" / "Go to Leagues"), the season announcement ("Let's Go!"), the event announcement ("Join the ... Event!"), the season ending card ("Upgrade to Keep ... Items!" link to the store), the "Feature Unlocked: Season Content" card ("View Season Content" / "Close"), the holiday gold sale ("Unlock Nitro Gold"), the limited-time sale ("Upgrade to Gold!"), bundle offers and gift subscription cards. Some of those buttons go to `/store/gold`, `/event`, `/leagues` or `/season`, so pressing them would pull the queue off the garage. New pure helpers `siteNoticeKind`, `siteNoticeCloseButton` and `siteNoticePick` in `src/36-queue-policy.js` name the card from the live classes or its text and choose the site's own `.modal-close` X first, then a safe dismiss label ("Close", "OK", "Let's Go!", "Start Enjoying Nitro Gold!"); a link to another page, a purchase button or a navigation button is never used. `closeSiteNotice` in `src/30-profile.js` presses that control with a human pause, runs in the queue tick after the Mystery Box and in the race frame heartbeat, and has a debug hook `window.__ntaDebug.siteNotice`; `CONFIG.sitePopups.close` turns it off.
- Tests: `tests/unit/site-notice.test.js` (8 checks: league update with X and without X, season and event announcements, season ending store link, sale cards, feature unlocked season card, handled cards and junk, shipped wiring and version markers); the live harness checks that the league update card closes with its own X (never "Go to Leagues") and that the gold sale card closes with its own X (never "Unlock Nitro Gold").

## 8.43.0 — 2026-12-23

- Daily Challenge Progress card fix: the real site card draws its action as a `div.btn` (`.daily-challenge-completed-notification--cta`) with "Claim Bonus XP" or "Continue", not a `<button>`. The old scan only looked at buttons, so the card stayed open and blocked the next race. The new `challengePopupButton` helper in `src/36-queue-policy.js` also scans `.btn` and the CTA class, prefers a claim button over a close button, and skips disabled or tiny nodes; `closeChallengePopup` in `src/30-profile.js` uses it and now also matches the card's "finished" text.
- Event car modal: while an event is on and the account is not driving an event car, "Race Now" opens a card that asks you to buy the event car. It has no close button, so the queue bounced and stopped. `isEventCarModal` in `src/36-queue-policy.js` recognizes the card and `handleModal` in `src/90-queue.js` presses "Race Without Event Car"; "Go to the Shop" is never pressed.
- Tests: `tests/unit/challenge-popup.test.js` (5 checks) and `tests/unit/event-car-modal.test.js` (3 checks); the live harness checks the real Daily Challenge Progress card markup and the event car modal.

## 8.42.0 — 2026-12-23

- Reward popup auto-close: when a race earns a season, event, achievement or perk reward, the site opens a fullscreen card with a "Next Reward" button for each reward and a "Close" button on the last one. The script presses that primary button with a human pause until the card closes, so the popup does not block the next race; the "Equip ..." button is never pressed. A legacy takeover card is closed with its own close control (`rewardPopupButton` and `takeoverCloseButton` in `src/36-queue-policy.js`, `closeRewardPopup` in `src/30-profile.js`, wired in the queue tick and the frame heartbeat; `CONFIG.rewards.popup` turns it off).
- Facebook login retired: Nitro Type retired Facebook sign-in on December 10, 2026. The auto re-login list now only offers Google, ClassLink and Clever, and a saved `facebook` choice falls back to Google (`LOGIN_PROVIDERS` and `SSO_LABEL` in `src/90-queue.js`).
- In-game DQ card: the site's "Disqualified! You are already in a game." card (the account is in a race somewhere else) is now recognized as a DQ modal, so the bot leaves through the garage instead of waiting for the watchdog (`looksDisqualified` in `src/20-utils.js`).
- Tests: `tests/unit/reward-popup.test.js` (5 checks), `tests/unit/sso-retired.test.js` (6 checks), `tests/unit/dq-in-game.test.js` (4 checks); the live login test now uses a current provider and checks the retired Facebook fallback, and the live harness checks the reward popup and the in-game DQ card.

## 8.41.0 — 2026-12-23

- Daily-challenge win assist: while a pending daily challenge asks for wins (`wins`) or top-3 finishes (`placedRaces`), the race target moves to the account ceiling (hard cap minus two) so the race can place higher. The normal plan stays the floor, a no-nitro win challenge does not turn the boost on, and a tab without an account read stays at 0. The challenges header adds `· win boost` or `· top 3 boost`, the card note and tooltip name the challenge and the target, and `CONFIG.challenges.winAssist` turns it off (`winChallengeBoost` and `winBoostWpm` in `src/36-queue-policy.js`; `winChallengeBoostNow`, `winBoostTargetNow` and `racePlanBase` in `src/30-profile.js`; `paceCap` and the trim floor follow the boosted target).
- Daily-challenge session assist: while a pending `sessionRaces` challenge needs more races than the session race limit, the effective race limit is raised to the challenge goal so the session does not close before the challenge completes. The saved limit stays the same, a free limit stays free, and the limit returns to the saved value when the challenge completes. The card note, tooltip, limit row and garage row say so, and `CONFIG.challenges.sessionAssist` turns it off (`sessionChallengeFloor` and `sessionLimitWithFloor` in `src/36-queue-policy.js`, `sessionChallengeFloorNow` in `src/30-profile.js`, `effectiveRaceLimit` in `src/50-state.js`).
- Tests: `tests/unit/challenge-boost.test.js` (8 checks: win and top-3 detection, no-nitro and junk input, boost target, session floor, effective limit, header chips, shipped wiring and version markers).

## 8.40.0 — 2026-12-22

- Daily-challenge accuracy assist: while a pending daily challenge asks for races with 96%+ or 98%+ accuracy, the race accuracy goal is raised to that floor (`accuracyChallengeFloor` and `accuracyGoalWithFloor` in `src/36-queue-policy.js`, `accuracyChallengeFloorNow` in `src/30-profile.js`). The long-race accuracy point never drops the goal below the floor, and the normal band still caps a goal that is already higher. The challenges header adds `· acc 98%+`, the card note and tooltip name the challenge, and `CONFIG.challenges.accuracyAssist` turns it off.
- Daily Challenges card fix and rewards: the challenge rows now use a two-column grid (`.log-item.ch-item`), so the full title shows instead of being cut to 46 px, and each row shows its XP reward from the site bootstrap (`3,200 XP`). The tooltip names the XP still available from pending challenges (`challengeRewardLeft`).
- Session-challenge warning: when a pending `sessionRaces` challenge needs more races than the session race limit, the card note and tooltip say so (`sessionChallengeGap`), so the challenge does not sit at zero while the session closes early.
- Desktop alert on a completed daily challenge: when desktop alerts are on, a completed challenge sends one notification with its title (`notifyUser` in `src/77-panel-challenges.js`).
- Docs: the 8.38.0 note about the nitro rest setting now names `CONFIG.challenges.nitroRest` instead of a TUNE switch that did not exist.
- Tests: `tests/unit/challenge-assist.test.js` (8 checks: accuracy floor, goal clamp, session gap, reward sum, header chips, shipped wiring and version markers).

## 8.39.0 — 2026-12-22

- Full cycle integration test: `tests/unit/cycle-integration.test.js` loads the real config, history, results, CSV and chart fragments in one scope and runs the whole race cycle. A race is recorded, the server result packet fills its row and the day summary once, a repeated or late packet never lands on another race, the server watcher feeds the same row, and the saved history, day summary, CSV, JSON, report and chart read the same races (5 checks).
- Achievements claim button for link ids: `achievementIdFromNode` in `src/37-achievements.js` is now shared by the page scan and `achievementsScanButton` in `src/90-queue.js`, so a card whose id only lives in its claim link (`/claim/id/123`) is found and clicked like a card with a data attribute. `achWaitForClaim` returns false for an empty id instead of matching an unnamed row. Tests in `tests/unit/ach-full-auto.test.js` (2 new checks).
- Repository size: old visual baseline PNGs and old theme montages were removed from the git history. The current files, every release tag's userscript, meta and checksum list, the release assets and the auto-update URLs are unchanged.

## 8.38.0 — 2026-12-22

- Weekly league tracker: the LOG view has a new League card that shows your league name and tier, your place, the promotion or demotion zone, the XP gap to the next rank, your XP per race, a race estimate and when the week ends. It reads the Nitro Type league activity feed when the tab is on nitrotype.com, keeps the last snapshot in `autoTyperLeague`, and falls back to the `/leagues` page rows when the feed is not ready. A `refresh` button reads it again, an `open` button goes to the league page, and the garage panel adds a `league` row with your place and zone (`src/80b3-panel-league.js`). The card stays hidden until there is a snapshot, so a fresh panel looks the same.
- Daily-challenge nitro rest: auto nitro now rests while a pending daily challenge needs races or wins without nitro, and it turns back on when that challenge is done. A pending `nitros` challenge is served first, so the two goals do not fight. The challenges card header adds `· no nitro` and the tooltip names the challenge that holds nitro back (`nitroChallengeRest` in `src/36-queue-policy.js`, `nitroRestNow` in `src/60-pacing.js`). The `CONFIG.challenges.nitroRest` setting turns this off.
- Tests: `tests/unit/league.test.js` (8 checks: tier rules, gap and race math, zones, ties and self match, empty and junk input, end and alert text, `/leagues` parser, shipped wiring and version markers) and `tests/unit/nitro-rest.test.js` (5 checks: pending no-nitro challenge, finished and disabled states, `nitros` first, header text, shipped wiring and version markers).

## 8.37.3 — 2026-12-22

- Verify update SHA-256 and fix release assets and test version pins.

## 8.37.2 — 2026-12-22

- Nitro-wraith: panel layout polish, clearer states and copy feedback (#39).

## 8.37.1 — 2026-12-22

- Nitro-wraith: key result packets to their race, detach handler from its own server, wait on finished race screen (#38).
- Nitro-wraith: session-age test expects the 8.37.0 header version.
- Nitro-wraith: unit tests for latestEntry errors and render EOL handling.

## 8.37.0 — 2026-12-22

- Achievements full auto now respects the pauses the claim loop stores. The return step used to write its own 10 minute timer over a saved HTTP 429 pause (15 min) or refused-claim pause (30 min), so full auto went back to `/achievements` too early and the full-auto row named the wrong next check; the category sweep also cleared the timer and the retry time when a claim was rate-limited, which let the next category tab send another claim during the pause. New `achAutoNextLook` in `src/37-achievements.js` keeps a saved backoff that is later than the routine look (`now + return delay + autoEveryMs`) and ignores stale or absurd values; the return branch in `src/90-queue.js` passes `max(ACH_NEXT, retryAt)` to it, and the sweep keeps the saved pause and the `limited`/`error` status in those two states while it reads the remaining category tabs. An ordinary empty page still clears the timer.
- Research note `docs/research/round-8.37.0.md` compares NitroTyper, AutoTyper, NitroType Hacker, Nitro Type Toolkit, Race Options and Mod Suite; none of them claims achievement rewards automatically.
- Tests: `tests/unit/ach-backoff.test.js` (5 checks: routine look, saved backoff kept, stale/absurd ignored, sweep keeps limited/error, shipped wiring); suite pins move to 8.37.0.

## 8.36.0 — 2026-12-21

- The Live card header now names the age of the run that is open: a small chip next to the live tag reads `45s`, `12m` or `2h 05m` (`sessionAgeText` in `src/20-utils.js`, painted in `src/80b2-panel-live.js` from `session.tandaStartedAt`). It stays hidden until a run has started, so a fresh panel looks the same. Racer-stat userscripts in the niche show the current session time; this brings that to the Nitro Wraith panel without a new view.
- Tests: `tests/unit/session-age.test.js` (3 checks: formatting, junk and missing start, shipped wiring and version markers).

## 8.35.0 — 2026-12-21

- The Live card header has a new `copy stats` button. It puts the session that is open right now on the clipboard as one plain line: `nitro-wraith 8.35.0 session | 12 races | avg 101 wpm | acc 98% | pk 128 | target 100 | 4,560 XP | $450`. Races is the only required value; average, accuracy, peak (only above the average), target, XP and cash are added only when they are real, so an empty session logs `No measured races in this session yet.` and copies nothing (`sessionStatsLine` in `src/20-utils.js`, `sessionStatsInfo`/`copySessionStats` in `src/80b2-panel-live.js`, wired to the Live header in `src/83-panel-html.js` and `src/80a0-panel-actions.js`). The values come from the same totals the Live card paints: `tandaAverages()` and `todayRead()`.
- Tests: `tests/unit/session-stats.test.js` (4 checks: full line, optional parts and junk, empty session, shipped wiring and version markers).

## 8.34.0 — 2026-12-21

- The "Yes, I'm here!" session notice is now found and pressed through `sessionWarningHit` (`src/20-utils.js`, wired in `src/40-dom.js`): the raw label and the container text are cleaned of zero-width characters, non-breaking spaces and typographic apostrophes before matching, so a re-rendered button or a copied label with hidden characters no longer slips past the watcher.
- The press retries once: if the notice is still on screen 700 ms after the first click (the bundle re-rendered the button or its handler threw), it logs `Session warning still on screen after the first press; pressing again.` and presses again. A failed click is caught and logged instead of stopping the watcher.
- Tests: `tests/unit/session-warning.test.js` (4 checks: label variants, context fallback, junk, shipped wiring and version markers).

## 8.33.0 — 2026-12-21

- The Live card `session` row now names the peak WPM the game printed on its HUD this session: `101 · 98% · pk 128` (`sessionPeakText` in `src/20-utils.js`, wired in `src/80c1-panel-update.js` from `session.peakSiteWpm`, which starts at 0 with every session and is fed by the Nitro Type HUD reading). The suffix appears only when the rounded peak is above the rounded session average, so a flat session reads exactly as before, and junk never invents a number. The row tooltip names `pk N`.
- Tests: `tests/unit/session-peak.test.js` (3 checks: suffix rule, junk clamping, shipped wiring and version markers).

## 8.32.0 — 2026-12-21

- The Live card `today` row now shows the cash earned today next to the XP the game paid: `777 XP`, `777 XP · $450` or `$450`; with neither it stays an em dash, and the tooltip names each part. Both numbers come from `todayRead()`, the same daily summary the 7-day card reads, so nothing is invented (`dayTodayText` in `src/20-utils.js`, wired in `src/80c1-panel-update.js`). A day with no cash reads exactly as before (`777 XP`).
- Tests: `tests/unit/day-cash.test.js` (3 checks: formatting of XP, cash and both, junk clamping, shipped wiring and version markers).

## 8.31.0 — 2026-12-21

- Sweep summary on the full auto row: after a category sweep ends, the Achievements card names what it did while the bot waits for the next check: `full auto · next check in 10m · swept 5 categories · 2 claimed` (`achSweepSummary` in `src/37-achievements.js`, saved as `ntQueue:achSweepLast` by `achAutoTick` in `src/90-queue.js`). The return line also carries it once: `full auto · back to racing (nothing left to claim) · swept 5 categories`. A new visit resets the summary, and a sweep with no pages adds nothing to the line.
- The `SHA256SUMS.txt` kept in the repository is refreshed to the built 8.31.0 files (it still held the 8.29.0 hashes); the release workflow regenerates it from the real uploaded assets.
- Tests: `tests/unit/ach-sweep.test.js` gains 3 checks for the summary, the line wording and the queue wiring.

## 8.30.0 — 2026-12-21

- Achievements category sweep: the rewards list is split across tabs (/achievements/winning, /achievements/king-of-the-race, /achievements/savings-earnings and so on). Full auto now walks every category tab on the page instead of stopping after the first one: when a category has nothing left to claim (or reached the visit claim cap) it opens the next unvisited tab, claims what is ready there, and only goes back to racing when every tab was seen or the page cap is reached (`achievementsCategoryLinks`, `achSweepNext`, `achSweepLine` in `src/37-achievements.js`; `achSweep` in `src/90-queue.js`). The sweep is bounded (`autoSweep`, `autoSweepMax` in `CONFIG.achievements`, default 12 pages), opens the next category with the same safe delay as the return, and the full auto row reads `full auto · checking category 2/7`.
- The sweep clears the pending retry of the previous category so the next tab is scanned at once, keeps the human pause between two claims, and keeps the saved return path, so the bot always lands back where it left racing.
- Tests: `tests/unit/ach-sweep.test.js` (7 checks: category link parsing, current tab excluded, cap, sweep order, bounded finish, sweep line, return plan).

## 8.29.0 — 2026-12-20

- Achievements full auto: start, play, collect, repeat. With the queue armed and a look due, the bot opens /achievements by itself from the results screen on /race (fresh typer state, not typing, characters already typed; never during a race, a break, the garage or without typer proof), claims one reward per human pause through the site's own Claim button or the claim API, and goes back to where it came from (`achAutoPlan`, `achAutoReturnPath`, `achAutoLine` in `src/37-achievements.js`; `achAutoTick` in `src/90-queue.js`). A live race is never abandoned: with the typer typing, the visit waits. After a visit the next look is 10 minutes later (`autoVisit`, `autoEveryMs`, `autoReturnDelayMs` in `CONFIG.achievements`), and the next-look time survives a reload.
- Gold rows are locked: a row that says "Requires Nitro Gold Membership To Claim!" or shows an "Upgrade Now To Claim" link is never treated as ready and its Upgrade link is never clicked (`achievementsGoldLocked`, `achievementsClaimButton`). Rows with an unfinished counter (`3 / 20 Total Races`) and no claim control stay locked too.
- Achievements card: new `full auto` row (`[data-field="achAuto"]`) reading `full auto · ready (bot not armed)`, `going to collect now`, `claiming rewards`, `back to racing (...)` or `next check in 4m`, and a `Full auto collect` switch (`data-toggle="achAuto"`, saved in prefs as `achAuto`).
- Tests: `tests/unit/ach-full-auto.test.js` (8 checks: Gold rows, fake-DOM scan, planner, return path, wording, version markers).

## 8.28.0 — 2026-12-20

- Session warning watcher checked against the live site bundle (2026-12-20): the "Logout Warning" modal is `.modal-overlay > .modal-container > .modal-body` with a `button.btn.btn--light.btn--thin` reading "Yes, I'm here!". The context fallback now looks inside `.modal-container`, `.modal-body`, `.modal-overlay` and `[role="dialog"]`, so the button is still found if its wording changes.
- Auto-update notice unchanged and re-verified: automatic check on boot, every 5 minutes, on focus and visibility; badge with the short changelog only when the latest tag is newer; API first, then raw main, release asset and Gist; SHA-256 checked before install.
- Tests: `tests/unit/session-markup.test.js` (real markup selectors, version markers).

## 8.27.0 — 2026-12-19

- Achievements auto-collect v2: claim order picks the biggest ready reward first (achievementsClaimOrder, reward amounts read from card text by achievementRewardValue), maxPerRun is enforced per visit with a pause (maxPerRunPauseMs) and the post-click wait grows to 8 s.
- New ready value row in the Achievements rewards card ([data-field="achReward"], stored as rewardLine): 2 rewards ready · 750 tokens.
- Tests: reward value, claim order and ready-reward text in tests/unit/achievements.test.js.

## 8.26.0 — 2026-12-19

- Trouble keys line in the Last 7 days card (`troubleKeys` and `keyHeatName` in `34-history-chart.js`, `[data-field="troubleLine"]`, CSS `.week-recap.trouble-line`): every race now records how many times each expected key was pressed and how many of those presses were deliberate misses (`session.keyCounts` / `session.missKeys`, max 48 keys, saved on the history row). The line sums the last 20 races with key data, sorts by misses and shows per-key accuracy: `trouble keys · e 5 misses (97%) · space 4 misses (97%)`. Keys never missed stay out, old rows without key data are skipped, and the line stays hidden until a miss is recorded. Tooltip explains misses ÷ presses.
- Tests: `tests/unit/trouble-keys.test.js` (6 checks), registered in the test and unit suites; chart renders seeded with key heat so the line shows at 1920/1440/390.

## 8.25.1 — 2026-12-19

- Windows visual baselines refreshed on windows-latest for the 8.24.0/8.25.0 log panel (the seven-day summary and consistency line make the log shots 8-140 px taller); no runtime change beyond the version stamp.

## 8.25.0 — 2026-12-19

- Consistency line under the seven-day summary (`wpmConsistency`, `[data-field="consistency"]`, CSS `.week-recap.consistency-line`): population standard deviation of the last ten measured races gives `consistency · ±1.6 wpm · steady (last 3 races)`, labelled steady (up to 3), uneven (up to 7) or erratic. Fewer than three measured races hide the line; unmeasured rows stay out.
- Update check unchanged and re-verified: automatic on boot, every 5 minutes, on window focus and on visibility change; the badge with the short changelog shows only when the latest tag is newer; API first, then raw main, release asset and Gist; the download verifies the release SHA-256 before installing.
- Tests: `tests/unit/consistency.test.js` (5 checks), registered in the test and unit suites.

## 8.24.0 — 2026-12-19

- Seven-day summary line under the WPM-per-day chart (`dailyWpmSummary`, `[data-field="dailySummary"]`, CSS `.week-recap.day-summary`): counts measured races of the last seven days, the mean WPM, the best day with its mean and the change against the previous seven days when that week has at least two races (`7 days · 12 races · avg 82 wpm · best day 12-17 (95) · +7 vs prior week`). Rows without a measured WPM or outside the fourteen-day window stay out; an empty week hides the line instead of showing zeros.
- Tests: `tests/unit/daily-wpm-chart.test.js` (4 checks: version markers, summary numbers and text, no prior week, filtered rows), registered in the unit suite.

## 8.23.1 — 2026-12-18

- Windows visual baselines refreshed from the `windows` workflow on windows-latest (`accept=true`): the 8.23.0 panel made every theme shot, stats card and log shot differ in size or pixels from the 8.14.306 baselines, so the release job blocked. 25 baseline PNGs plus `manifest.json` now match the current panel; no runtime code changed.

## 8.23.0 — 2026-12-18

- Update check fixed for the browser: the primary source is now the GitHub release API (`https://api.github.com/repos/ezurinho/nitro-wraith/releases/latest`, which sends `Access-Control-Allow-Origin: *`), with raw `main` (`raw.githubusercontent.com`, also CORS-safe), the release meta asset and the Gist mirror as fallbacks in that order. The old primary (the release asset URL) sends no CORS header, so the page fetch failed and the stale Gist hid every newer release. The short changelog is taken from the API body without a second call; each source downloads from its own mirror (`updateDownloadFor`).
- WPM per day chart in the Last 7 days card (`dailyWpmSeries`, `[data-field="dailyChart"]`): mean WPM of each local day over the last seven days as an inline SVG polyline; days without a measured race stay gaps, never zeros; 180 ms fade, off under reduced motion.
- Rewards log (`achievementsLogAppend`/`achievementsLogRead`, key `ntQueue:achLog`, cap 60; `rewardsLogLine`, `[data-field="rewardLog"]`): one entry per claimed achievement reward; the card reads `rewards · 2 today · 4 this week · last 14:05`.
- Tests: `tests/unit/history-wpm-chart.test.js` (5 checks) and `tests/unit/rewards-log.test.js` (6 checks), both registered in the unit suite; `tests/live/run.js` asserts the API-first order.

## 8.22.0 — 2026-12-18

- Daily goal progress in the Last 7 days card (`historyDailyProgress`, `[data-field="dailyGoal"]`, bar `[data-field="dailyGoalBar"]` with fill `[data-field="dailyGoalFill"]`): counts today’s measured races against `CONFIG.historyDayGoal` (default 20, whole number 1–200) and reads `today 4/20 races · 20%`, or `· goal met` at the goal. The bar scales with transform on 180 ms; off under reduced motion. Rows without a real WPM or a local timestamp on today stay out, and an empty history prints nothing.
- `tests/unit/history-goal.test.js` adds 5 checks; the unit suite registers it; `tools/renders.js` and the visual harness prove the line and bar at 1920, 1440 and 390 (`docs/renders/goal-*.png`).

## 8.21.0 — 2026-12-18

- Pace line in the Last 7 days card (`historyPaceLine`, `[data-field="paceLine"]`): from the last ten saved races with a real WPM it names the mean WPM, the mean accuracy and the best WPM (`pace · avg 65 wpm · 97% acc · best 78 wpm`). Rows without a WPM stay out, accuracy outside 0–100 stays out, and a history with no measured race prints nothing.
- `tests/unit/history-pace.test.js` adds 6 checks; the unit suite registers it.

## 8.20.0 — 2026-12-18

- Errors line in the Last 7 days card (`historyErrorLine`, `[data-field="errorLine"]`): from the last ten saved races that carry an error count it names the average errors per race, the share of races with zero errors and the worst race (`errors · 1.8/race · 40% clean · worst 6`). Rows without a real count stay out and a history with no count prints nothing.
- `tests/unit/history-error.test.js` adds 5 checks; the unit suite registers it.

## 8.19.0 — 2026-12-18

- Simple / Advanced view mode: a visible `simple`/`advanced` chip in the header (`data-field="uiMode"`, `applyUiMode`, `cycleUiMode`). Simple is the default: the Live view with the essentials (on/off, target, today's races, status), the rail, the gear and the other views hidden. Advanced opens every tab and card. The choice is saved in `autoTyperUiMode` and restored on load; the swap rises in 180 ms (opacity and translateY, off under reduced motion).
- Achievements rewards card: a `today` row (`[data-field="achToday"]`, `achievementsToday`) counts the rewards claimed today (local date); the claim paths keep the date and the count in the saved state.
- `tests/unit/panel-mode.test.js` adds 3 checks; the live harness proves the simple default, the toggle and the saved choice at boot.
- Renders: `advanced-{1920x1080,1440x900,1366x768,390x844}-carbon.png` show the Advanced view; the `page-*` renders show the Simple default.

## 8.18.0 — 2026-12-17

- Next milestone line in the Last 7 days card (`historyMilestone`, `[data-field="milestoneLine"]`): from the saved races it names the measured races left to the next round count (`7 races to 10`) and the WPM left to the next ten-WPM band of the all-time average (`6 wpm to 90 avg`); rows without a real WPM stay out and an empty history prints nothing.
- Typing cadence: letter repetition (`ll`, `ee`) now has its own factor (`repetitionFactor` 0.89, from Dhakal et al. 2018: 176 ms mean IKI against 198 ms for hand alternation) instead of the same-hand factor; the lesson mean is normalized, so the target WPM does not move.
- `tests/unit/history-milestone.test.js` adds 5 checks and `tests/unit/typing-human.test.js` adds 5 checks; the unit suite registers both. `tools/renders.js` / the visual harness also prove the milestone line at 1920, 1440 and 390 (docs/renders/milestone-*.png).

## 8.17.0 — 2026-12-17

- Active-days line in the Last 7 days card (`historyDays`, `[data-field="daysLine"]`): from the dated saved races it counts how many of the last seven local days had a measured race (`5/7 days`), the longest run of active days in a row (`best streak 3`) and the most recent active day (`last Thu 17 Dec`). Rows without a real timestamp or a measured WPM stay out; a week with no dated race prints nothing. The line rises in 180 ms with opacity and translateY only, off under prefers-reduced-motion.
- `tests/unit/history-consistency.test.js` adds 5 checks; the unit suite registers it. `tools/renders.js` / the visual harness also prove the days line at 1920, 1440 and 390 (docs/renders/days-*.png).

## 8.16.0 — 2026-12-17

- Clock line in the Last 7 days card (`historyClock`, `[data-field="clockLine"]`): from the saved races with a real timestamp it names the busiest local hour (`busiest 20:00-21:00 (3)`), the weekday with the most races and the weekday with the highest average WPM. An hour or weekday needs at least two races before it is named, rows without a measured WPM or without a usable timestamp stay out, and an empty history prints no line. The line rises in 180 ms with opacity and transform only and stops under `prefers-reduced-motion`.
- `tests/unit/history-clock.test.js` adds 5 checks; the unit suite registers it.

## 8.15.0 — 2026-12-17

- Personal records line in the Last 7 days card (`personalRecords`, `[data-field="recordsLine"]`): best WPM, cleanest accuracy, fastest measured race and the current streak of local days with a race, built from the saved races and day counters. A live streak survives a day with no race yet; an empty history prints nothing and a 0% accuracy or a 10 ms row is never a record. Fades in at 160 ms and stays still under reduced motion.
- `tests/unit/personal-records.test.js` adds 4 checks; the panel map and the unit suite register the new line.

## 8.14.308 — 2026-12-17

- Release assets are now published on GitHub for 8.14.307 and 8.14.308 (userscript, meta, SHA256SUMS).
- Windows visual baselines refreshed for the achievements rewards card.

## 8.14.307 — 2026-12-17

- List 37-achievements.js in src/README.md module order.

## 8.14.306 — 2026-12-17

- Achievements rewards: on `nitrotype.com/achievements` the script reads the list of achievements, counts what is claimed, unclaimed and still locked, and claims earned rewards one at a time (`src/37-achievements.js`, queue worker `handleAchievementsOnce`). A human pause of 2.5-6.5 s separates two claims; the site's own Claim button is pressed first, and when a row has an id but no usable button the claim goes through the claim API (`/api/v2/achievements/claim/...` first, the legacy `/api/achievements/claim/id/<id>` second, with the session bearer token).
- The worker backs off 15 minutes on HTTP 429, stops for a 30-minute retry on a refused claim and waits for the next look on an empty list, a signed-out session or no network; it never solves a CAPTCHA.
- LOG gets an `Achievements rewards` card: unclaimed, claimed, last claim time and id, a `Claim earned rewards` switch (saved in the prefs as `achievements`) and a `claim now` button; the one-line status reads `achievements rewards: 3 claimed · 2 left · ready`.
- Add `tests/unit/achievements.test.js` (9 checks); research notes in `docs/ROUND76.md` and manual steps in `docs/VERIFY.md` Round 76.

## 8.14.305 — 2026-12-16

- LOG adds a `points goal` row: enter a per-race points target from 1 to 500 (`autoTyperScoreGoal`), and the line reads `points goal 150 · 1/3 hit · best 153 · last 147` using Nitro Type's `(100 + WPM / 2) × accuracy / 100` formula truncated to whole points. Hits count saved races with both WPM and accuracy; rows missing either stay out, and the goal clears with an empty field.
- LOG adds a `points what-if` block. It projects the current race plan (`sessionTargetWpm` and `raceAccuracyGoal`) or a saved custom WPM/accuracy pair (`autoTyperScoreWpm`, `autoTyperScoreAcc`) into points, `+1 acc` and `+1 wpm` sensitivity, an accuracy-in-WPM equivalence, and the place-1 XP split (`480 base + 2 × WPM + accuracy tier`, without session bonuses). Empty or invalid inputs fall back to the plan.
- The `race detail` sheet now includes the derived `points` cell when the row has both WPM and accuracy.
- Add `tests/unit/score-whatif.test.js` (7 checks) and live harness checks for the points goal, what-if plan/custom inputs, XP line and detail points cell; research notes in `docs/ROUND70.md` and manual steps in `docs/VERIFY.md` Round 75.

## 8.14.304 — 2026-12-16

- LOG Last 10 races card adds an `accuracy trend` sparkline: the last ten measured races that carry a real accuracy (1-100), a flat line with a dashed average line, the range and `accuracy avg 96% · last 99% · +3.3 vs avg · 6 races`. Three measured races minimum; rows without WPM or accuracy stay out, and the line hides instead of printing 0%.
- LOG adds a best-time line from local race timestamps: `best hour 10:00 · 107 wpm · 3 races · best day Mon · 107 wpm · 3 races`. An hour or weekday needs at least three measured races; ties prefer the bigger sample, then the earlier hour or weekday, and a short history hides the line.
- The history table rows respond to ArrowDown and ArrowUp: focus moves to the next or previous row and opens its `race detail` sheet. The first and last row stop at the edge.
- Add `tests/unit/history-trend.test.js` (6 checks) and live harness checks for the sparkline, average line, best hour/day, minimum sample and arrow keys; research notes in `docs/ROUND69.md` and manual steps in `docs/VERIFY.md` Round 74.

## 8.14.303 — 2026-12-16

- LOG Last 10 races card adds a filter (`all races`, `on target`, `below target`, `above target`, `no misses`) and a sort (`newest`, `fastest`, `slowest`, `most misses`) above the table, saved in `autoTyperHistoryFilter` and `autoTyperHistorySort`. The line under the controls counts matches out of the saved races and shows average WPM, best WPM, accuracy and total misses across every matched row; up to ten rows are painted and an empty match reads `no races match this filter`.
- LOG adds a consistency line from three measured races: `consistency 94% · steady · 6 races · avg 100 wpm · ±6.5`, computed as 100 × (1 − standard deviation ÷ mean) over the latest 20 measured races (the coefficient-of-variation reading Monkeytype explains for consistency); rows without a real WPM stay out.
- Clicking a race row (or pressing Enter/Space on it) opens a flat `race detail` sheet under the table with only the fields the saved row carries: time, result, wpm, target and delta %, accuracy, misses, duration, place, xp, cash, typed characters, nitro words/chars and model/server wpm. `close` or Escape hides it and clears the row highlight.
- Add `tests/unit/history-filter.test.js` (7 checks) and live harness checks for the filter, sort, empty state, consistency line and detail sheet; research notes in `docs/ROUND68.md` and manual steps in `docs/VERIFY.md` Round 73.

## 8.14.302 — 2026-12-16

- LOG Last 10 races card adds a compare window selector (`3`, `5`, `10`) beside the `last races vs average` header. The choice is saved in `autoTyperCompareWindow` and restored on reload; the default stays 5 and the comparison still never lets the recent window outnumber the earlier baseline.
- The comparison block now has two export buttons: `json` keeps `nitrotype-compare-YYYYMMDD.json` and `csv` downloads `nitrotype-compare-YYYYMMDD.csv` with a 21-column header and one row per recent race carrying the baseline, recent and delta aggregates plus that race's WPM, accuracy, misses and deltas. Both exports follow the saved compare window.
- LOG adds a saved `race goal` row: enter a WPM target from 1 to 300 (`autoTyperRaceGoal`), empty clears it. The line reads `goal 100 wpm · 3/4 hit · best 110 · last met` (or `last 95` when the newest race missed); hits count every measured race at or above the goal and rows without a real WPM stay out. It stays available before there are two races to compare.
- Add `tests/unit/history-goals.test.js` (7 checks: window validation, goal math and tones, invalid/empty goals, CSV header/rows/quoting, shipped wiring) and live harness checks for the window buttons, CSV download and goal input; research notes in `docs/ROUND67.md` and manual steps in `docs/VERIFY.md` Round 72.

## 8.14.301 — 2026-12-16

- TUNE Daily budget adds a `goal streak` row: consecutive days that met the daily race goal, the best run and the days met in the saved year, read from the stored races-per-day counts (`goalStreakFor`). Today counts once it meets the goal; a day still in progress never breaks the streak; a goal that is off shows `—`.
- Desktop alerts now also fire when a session closes on a cap (session limit, daily races, XP or time budget, stop at goal). Manual stops and the other failure paths stay quiet; the alert uses the same permission and dedupe as the DQ, site-block and AFK alerts.
- `release.yml` declares an optional `version` input, so `gh workflow run release.yml -f version=X.Y.Z` picks the release version: `tools/release.js prepare` bumps the version markers to it when it is ahead of the source, refuses a malformed or older value, and the tag, release title and notes use it. The input defaults to the version in the source.
- Add `tests/unit/goal-streak.test.js` and release-workflow checks for the version input and `requestedVersion`; research notes in `docs/ROUND66.md`.

## 8.14.300 — 2026-12-16

- LOG Last 10 races card adds a `last races vs average` block: the newest measured races (up to five, never more than half the saved history) are compared with the average of the earlier races in WPM, accuracy and misses. It shows flat WPM bars with a dashed average line, one row per metric with the signed gap (fewer misses is good), and a summary line such as `vs avg 100 wpm (5 prior) · +10 wpm · +3% acc · -2.6 misses`. Rows without a real WPM stay out; accuracy and misses are averaged only where they exist, and fewer than two measured races hides the block instead of printing zeros.
- The block has an `export` button that downloads `nitrotype-compare-YYYYMMDD.json` (`schema: nitro-wraith-compare`, version 1) with the baseline and recent averages, the deltas and the recent race rows. The export uses saved data only and reports `Exported compare JSON` in the config note.
- Add `tests/unit/history-vs-average.test.js` (10 checks: averages, tones, missing fields, invalid rows, flat history, window split, export payload and shipped wiring) and live harness checks for the painted card, the JSON download and the empty state.

## 8.14.299 — 2026-12-16

- LOG Last 7 days card adds a copyable week recap line: races, active days, average WPM and accuracy, target hits, XP, cash, measured race time, boxes, DQ and the best race with its day, computed from the saved days and race rows of the last seven local days. A `copy week` button copies the same line; the line hides and the button disables when no race falls in the window. The diagnostic report gains a `history` block with the same recap, the kept rows and the history limit.
- TUNE Config adds `import json`: restore saved races, day summaries and closed sessions from a JSON history export. The merge checks the schema and version, drops invalid rows, dedupes by timestamp so importing the same file twice adds nothing, merges days field by field with the higher value and keeps the newest 50 races and 12 sessions; imported day parts replace the parts of their date so the day counters cannot double.
- Add the round 71 unit test `tests/unit/week-recap.test.js` for `weekRecap`, `mergeHistoryImport` and the shipped wiring; research notes in `docs/ROUND64.md`.

## 8.14.298 — 2026-12-16

- Race detail: each saved race now keeps its measured duration (`ms`), mistakes (`errors`) and typed characters (`typedChars`). The Last 10 races table adds a visible accuracy column, and the last-race line under it prints speed, accuracy, misses, seconds and the gap against the race target.
- History keeps 50 races instead of 10 (the chart, target summary and hit rate still read only the last 10). CSV export appends `duration_s`, `misses` and `typed_chars`; a new `json` button in TUNE tools downloads sessions, days and races as JSON (`schema: nitro-wraith-history`, version 1).
- Tests: new `tests/unit/race-stats.test.js` plus updated history CSV expectations; the live harness now checks the accuracy column, the last-race report and both CSV and JSON downloads. Research notes in `docs/ROUND63.md`.

## 8.14.297 — 2026-12-16

- Daily time budget: the TUNE Daily budget card adds a `min/day` row and slider (`autoTyperDailyMinuteLimit`; free, 30m, 1h, 1h 30m, 2h). It counts the measured race typing time of the day, saved as `raceMs` in the day summary, and closes the day like the other daily caps when it is reached: the queue stops with `daily time limit Nm`, Resume/Alt+A waits for tomorrow, the Live card shows the used and remaining minutes and the garage budget row lists them too. Each measured race row keeps its own `raceMs` as well. Off by default.
- Config export/import now carries the whole day budget: daily races, daily XP, daily minutes, the daily goal and stop at goal. Numeric import fields go through `configInt`, so `null`, a blank string, a boolean or junk leaves the current cap alone instead of resetting it to zero.
- The diagnostic report gains a `daily` block (races, XP, time minutes, the three caps, hits, goal and stop-at-goal), so "why did the queue stop today" is answerable from the report alone.
- The Theme card now marks Carbon as the default dark skin and Paper as opt-in, matching the real default.
- Add the round 69 unit test `tests/unit/daily-time.test.js` for the pure time math, the day summary, `configInt`, the limits reader and the shipped wiring; research notes in `docs/ROUND62.md`.
## 8.14.296 — 2026-12-16

- Stop at daily goal: the TUNE Daily budget card adds an opt-in switch (`ntQueue:goalStop`). When it is on, reaching today's measured race goal closes the day exactly like a daily budget hit: the queue stops, the context banner shows `Session complete` with `daily goal N races`, Resume/Alt+A waits for tomorrow and the close log names the reason. The garage goal row shows `stop` while it is on and Shift+click toggles the same flag. Off by default, so the goal stays a target on the wall.
- RGB restart proof: `npm run rgb:proof` now captures two moments before a panel reload and two more after it, decodes the PNGs and requires distinct digests plus changed pixels in both pairs; the live harness also reloads on the rgb skin and asserts the saved theme, the running hue animation and a moving title colour. Four captures live in `docs/renders/rgb-proof-*.png`, with the readings in `docs/RGB-EVIDENCE.md`.
- Add the round 68 unit test for the stop-at-goal helper, saved flag, limit reasons and shipped wiring; research notes in `docs/ROUND61.md`.

## 8.14.295 — 2026-12-16

- Day off: the TUNE Active hours card adds a `day off` row that skips today's window without touching the weekly days. The date is saved in `autoTyperDayOff`, the span belongs to the day it started (a crossing-midnight window keeps its tail), a saved date ages out by itself at midnight, the hours gate reads `day off` and names the next real opening (`Sun 08:00`), and the race panel and the garage sync the key, cleared state included. Config export/import carries it.
- The diagnostic report gains a `schedule` block (window on/off, hours, days, day off, open and next opening), so "why did it not race today" is answerable from the report alone.
- Add the round 67 unit test for the day-off math, the gate text and the shipped wiring.

## 8.14.294 — 2026-12-15

- Active days: the TUNE Active hours card adds a Monday-first seven-day picker, saved in `autoTyperActiveDays`. The queue only opens races on the selected weekdays, a crossing-midnight window still counts the day it started, the hours gate names the next real opening (`Mon 08:00`), the race panel and the garage sync the key, and config export/import carries the schedule.
- Natural pauses switch in TUNE Rhythm: it turns the word-start, comma, sentence and thinking gaps on or off at the same target WPM; the pacer subtracts their average either way. The choice is saved in prefs, synced across windows, carried by config export/import and used by the dry run.
- Add the round 66 unit test for the weekly schedule math, the gate text, the pause model and the shipped wiring.

## 8.14.293 — 2026-12-15

- Live race strip: the current word with the typed part in accent and the next seven words, read from the site typing component without touching it.
- Last session recap card after any stop or limit: races, average WPM, accuracy, XP, best race, time and a copy recap button; the Alt+H table lists best and time too.
- TUNE gains a dry run button: it simulates local sample text with the real pacer and accuracy schedule and restores every session field. It never opens a race.
- Today goal note adds the races left and an estimate in minutes from the measured race cycle (default cycle until the session has its own).
- Removed duplicate test entries from the test scripts and added the round 65 unit test for the new helpers and the dry run.

## 8.14.292 — 2026-12-15

- Alt+Shift+T cycles the RGB hue speed (0.5x -> 1x -> 2x) and saves it, the same ring as the TUNE speed buttons. The INFO key table and the boot log list it.
- The live harness proves RGB survives a restart: after the page reloads the rgb skin comes back with the hue running and the title colour moving, and under reduced motion it holds one colour.

## 8.14.291 — 2026-12-15

- Alt+W cycles the pace profile (soft -> balanced -> fast) from the keyboard and saves it, the same ring as the TUNE chip. The race frame handles it, the top window forwards it, and the three TUNE pace buttons name the key in their title.

## 8.14.290 — 2026-12-15

- Alt+P pauses or resumes the loop from the keyboard, the same as the footer button. The top window forwards it, so focus on the results page does not make it dead; inside a race the pause lifts by itself, and a stopped session ignores the key.
- The INFO key table, the boot log and the README list Alt+P.

## 8.14.289 — 2026-12-15

- Alt+1..7 picks a panel skin directly by its TUNE grid place (1 carbon, 2 aurora, 3 sunset, 4 ice, 5 violet, 6 rgb, 7 paper). Alt+T still cycles. The README now says the true default: carbon dark, not paper.

## 8.14.288 — 2026-12-15

- RGB mode now changes colour for real: the hue animates while the panel is open and during a race, the title is visible again in the hue colour, and the 1 px frame follows it. A stored static race mode moves to full once.

## 8.14.287 — 2026-12-15

- Scroll inside a short window and keep the header in view.

## 8.14.286 — 2026-12-15

- The panel opens dark on carbon by default and keeps the chosen theme during a race; a stored paper profile moves to carbon once.
- Cards sit one lighter layer over the background with 1 px edges, tabular numbers and 160 ms hover and press.
- Full-page renders at 1920x1080 and 1366x768 in docs/renders.

## 8.14.285 — 2026-12-15

- Lift the surfaces without a shadow.
- Keep the token sets equal.
- Move a stored paper profile to carbon once more and lift the cards.
- Refresh the baselines from the runner with the garage open.
- Open the garage before the shot.

## 8.14.284 — 2026-12-14

- Refresh the baselines for the dark garage.
- Cut the README to the short form.
- Keep the gallery order and reach paper last.
- Keep the source of an equal notice.
- Record the source of the last read next to the download source.
- Name the gist when the fallback produced the kept version.
- Refresh the Windows visual baselines for the target run.
- Start in the dark theme.

## 8.14.283 — 2026-12-14

- Add a finish row that estimates the time left at the live pace.
- Show the weekly change and the best saved day next to the race counts.
- Say when the next update check runs and show one short line from the latest release.
- Keep the garage, setup score and daily goal work from main; the panel keeps lowercase labels.
- Refresh the Windows visual baselines at 8.14.281.
- Add a flat **target run** line: the measured races in a row that met their own target, ending at the latest counted race of the last seven local days, with `in a row · best N` in words. A race below its target breaks the run. A race without a target is not counted. A week without an on-target race hides the line.
- Give the third line the full row when the block has an odd number of visible lines, so no empty cell sits beside it at the 356 px panel width.
- Fix the setup **history** row: it used today's best as proof of history, so every morning before the first race it said `no saved races yet` and dropped the score by one with a week of saved races. It now counts the saved rows, says `none today` when the day has no race yet, and adds `run N`.
- Add `targetRun` to the history rule and `historyRowText` for the row. Test the run from the latest race, a miss, an out-of-order list, an old row, a missing target, a week without a target hit and the row words.
- Keep the flat skin: one-pixel rules, no gradient and no shadow.

## 8.14.282 — 2026-12-14

- Add a flat **on target · 7 days** line beside **best today**. It shows the share of saved races that met their own target in the last seven local days as a large percentage and `5 of 8 races` in words. A race without a target is not counted; a week without counted races hides the line.
- Put the best and the target share in one two-column block with one tabular number scale. The doctor **history** row now ends with the same share in words.
- Add `weekTargets` to the history rule and cover the window, a missing target, a missing WPM and an old row. Test the shipped markup, the grid and the doctor text.
- Keep the flat skin: one-pixel rules, no gradient and no shadow.

## 8.14.281 — 2026-12-14

- Add a flat **Best today** line under the daily goal. It shows the best measured WPM of the local day and the gap to that race's own target in words (`+8 vs target`). A day without a race hides the line.
- Add a `history` row to **Check my setup**. It names the saved race count and the best of today; no saved race is a warning, not a pass.
- Keep the line flat: one-pixel rule, tabular number, no gradient and no shadow. The folded 360 px header still hides it.
- Run `npm run test:fit` at 1920, 1366 and 360 and record the result in docs/VERIFY.md.
- Add tests for the best rule, the gap words, the doctor row and the shipped markup.

## 8.14.280 — 2026-12-14

- Add a flat setup score strip to the race panel. It reads the same six facts as Check my setup, shows the score and the first failed fact in text, and runs the doctor when pressed. It hides when the panel is folded.
- Add a large score to the Health center and a setup row to the garage. The garage row uses the same facts and names the first failed fact in its title.
- Keep the flat paper skin: solid fills, one-pixel lines, no gradients or shadows. The strip stays out of the folded 360 px header.
- Add unit checks for the score and the shipped strip/row; document the tested and untested paths in docs/VERIFY.md.

## 8.14.279 — 2026-12-14

- Enlarge the garage panel from 292 to 356 px, with 13 px row labels, more space between rows, a 15 px title and larger buttons. Add `made by ezur`.
- Add a garage hero with a large WPM number and a large races-today number. It uses the live WPM when a race is open and today's average when it is not.
- Enlarge the race panel from 322 to 356 px: 40 px site WPM, 32 px accuracy, 18 px race counts, 13 px labels and a 12 px race badge.
- Fold the garage panel under 1500 px on the real site, so it does not cover the guest card at 1366. The race panel keeps its existing fold under 1500 px.
- Replace the fixture screenshots with real Chromium captures of nitrotype.com/race at 1920, 1366 and 360. The badge stays visible and 360 has no horizontal scroll.

## 8.14.278 — 2026-12-14

- Replace the race sentence on Live with three equal cells: today, 7 days and streak.
- Add a flat daily goal bar under the race counts. It shows races/goal, the races left and a reached state. It stays hidden when the goal is off.
- Keep the three counts on tabular figures and the labels short, so the strip fits at 300 px.
- Add the goal percent to the pure goal rule and test it. The live harness checks 7/20 and the reached state.
- Update the docs capture from 8.14.275 to 8.14.278.
- Dock the panel in a 338 px right rail at 900 px and wider. The site content reflows left. The panel no longer covers the race, the race number or Race Now at 1920, 1366 or 360 px.
- Start the race panel folded under 1500 px and the garage panel folded under 600 px. At 360 px the bar is 49 px high and the page keeps 64 px clear at the bottom.
- Keep the race number in the header in every state; it reads `#0` at idle and never hides.
- Add three Chromium captures and `npm run test:fit`, which fails on any overlap at the three widths.

## 8.14.277 — 2026-12-13

- Keep the 196 target under a 199.92 ceiling.
- Keep the update row still during the visual capture.
- Accept the 8.14.276 Windows visual baselines.

## 8.14.276 — 2026-12-13

- Keep the race panel light in every race state: waiting, paused, stopped and folded. One `data-race` marker replaces the typing-state selectors, so the card cannot turn black before the first key or after a stop.
- Keep the garage paper skin light: header, controls, rows and grip no longer use dark fills. A light theme now reads as a light card on every page.
- Add a last-ten form strip to Live: one flat bar per saved race, a dashed target line and a count of races on target. A race without a saved WPM stays a gap.
- Wait for the claim button with a MutationObserver. Press one button node once, retry after the retry window, and read millisecond cooldowns as milliseconds.
- Add panel and claim rows to Check my setup. The target stays 196 on a 230 WPM account and the ceiling stays 199.92.
- Test the race skin in every state, the garage paper skin, the form strip geometry and the new setup rows.

## 8.14.275 — 2026-12-13

- Keep the race number in the panel header when the panel is folded. It shows the same count as the Live fact.
- Align the script version constant with the userscript header; the panel used to print one patch behind the release.
- Re-run the browser checks for the first screen and the one-claim path.

## 8.14.274 — 2026-12-13

- Make the race panel readable in one look: site WPM, accuracy, target, race number and state stay visible. The panel no longer covers the race number.
- Claim the mystery box once when two ticks arrive together. `ntra:claimTrace=1` records the decisions, and a browser test proves one press.
- Add **Check my setup** with the cause in words, a focused button and a live status note.
- Add the round 51 research notes with sources.

## 8.14.273 — 2026-12-13

- Show the spread of recent WPM samples in the race note and rhythm chart.
- Keep the target and cap formula untouched.

## 8.14.272 — 2026-12-13

- Close Chrome and the fixture server when a live bank throws.
- Fail the coverage step in 8 minutes, not after the job timeout.
- Add a 120 second guard to the asset bank child process.

## 8.14.271 — 2026-12-13

- Keep the light race skin during a pause.
- Restore the 60/57/43 coverage gate.

## 8.14.270 — 2026-12-13

- Keep the 196 target on the flat fast path, without a 652 ms word pause.

## 8.14.269 — 2026-12-13

- Accept the light race panel in the visual baselines.

## 8.14.268 — 2026-12-13

- Keep the race number cards light and readable.

## 8.14.267 — 2026-12-13

- Keep the race panel light when the site or saved theme is dark.
- Wait for the real Mystery Box button and trace it with nta:claimTrace=1.

## 8.14.266 — 2026-12-13

- Accept the Stats card with the daily race line.

## 8.14.265 — 2026-12-13

- Let the daily race line wrap on the narrow panel.

## 8.14.264 — 2026-12-13

- Put the daily race line where the Stats screen can see it.

## 8.14.263 — 2026-12-13

- Show the day streak beside the daily race count.

## 8.14.262 — 2026-12-13

- Show the day streak beside the daily race count.

## 8.14.261 — 2026-12-13

- Sync the release block before the release check.

## 8.14.260 — 2026-12-12

- Show the day streak next to the daily race count.
- The streak breaks at local midnight when today has no race.


## 8.14.259 — 2026-12-12

- Show today's race count beside the live WPM. It starts again at local midnight.
- Keep race navigation on `/race` when a profile link is followed.
- Render-test the target hit rate with saved races.

## 8.14.258 — 2026-12-12

- Show the target hit rate in the history.

## 8.14.257 — 2026-12-12

- Stop the live harness from hanging and keep releases owner-made.

## 8.14.256 — 2026-12-12

- Aim at 85% of the account top.

## 8.14.255 — 2026-12-12

- Move the panel references into their own module.
- Point the panel map at the new fragments.
- Refresh the Windows baselines for 8.14.254.

## 8.14.254 — 2026-12-12

- Refresh the Windows baselines for the streak line.
- Show the win streak above the race history.
- Split the floating panel into focused fragments.

## 8.14.252 — 2026-12-12

- Check that the swing row stays in the live card.
- Refresh the Windows visual baselines.
- Show the pace swing inside the live card.

## 8.14.251 — 2026-12-12

- Show how far the last races sit from the median pace.

## 8.14.250 — 2026-12-12

- Warn when the recent pace drops under the race target.

## 8.14.249 — 2026-12-12

- Fix countdown stickers and show wrong-key runs.
- Keep the countdown sticker inside the equipped stickers and survive a handler that throws.

## 8.14.248 — 2026-12-12

- Test the live number rule that is painted.

## 8.14.247 — 2026-12-12

- Refresh the Windows baselines for the readable live card.
- Keep auto sticker quiet when stickers are off.
- Send one sticker before GO and keep the live number readable.

## 8.14.246 — 2026-12-12

- The Windows visual baselines carry the current health seed and the flat panel.

## 8.14.246 — 2026-12-11

- The LOG view shows a target summary above the race chart: races on target, races below, average gap and worst miss.
- The release gate now has a test that runs the real wait script with a red Windows visual result and requires exit 1.

## 8.14.246 — 2026-12-11

- The panel and garage use solid fills and one-pixel lines. No gradients or shadows.

- The visual job captures only the panel. It no longer runs the 469 live checks first, so it finishes inside the Windows time limit.
- The compare prints its declared pixel and channel tolerance when a shot fails. A local test covers the threshold, one-pixel and size cases.
- The asset bank retries once after a zero-key start. Both attempts keep the same WPM, interval and overlay limits.

## 8.14.246 — 2026-12-11

- The panel and garage use solid fills and one-pixel lines. No gradients or shadows.

- The fast plan caps each key at 66 ms, so press and DOM work stay under the 80 ms interval limit. The clock keeps its 30 ms guard.

## 8.14.233 — 2026-12-11

- The live banks share one server and browser harness. The clock tests name `scheduled`, `due` and `late` with their wait and due time.

## 8.14.232 — 2026-12-11

- The pace trace now names the wait, late flag, reason and due time for every key. A headless bank runs the trace flag against the site fixture.

## 8.14.231 — 2026-12-11

- The clock wakes 30 ms early and holds the last stretch, so a late Windows timer cannot push a typing interval past 80 ms.

## 8.14.230 — 2026-12-11

- A refused nitro attempt is measured as overlay work too. The next typing interval starts clean on every nitro path.

## 8.14.229 — 2026-12-11

- The nitro word jump is measured and capped at 250 ms on its own. The typing interval stays under 80 ms; the bank does not hide the overlay wait.

## 8.14.228 — 2026-12-11

- The pace trace now counts the nitro overlay wait between sent keys. The worst typing interval stays under 80 ms with the full gap measured.

## 8.14.227 — 2026-12-11

- A fast race keeps a flat cadence. Word pauses and long corrections no longer break the 217 WPM plan.
- The key clock starts at the press. The measured mean now matches the plan.
- The asset bank runs three texts inside `npm test`. Each run must stay in 214-220 WPM with every interval under 80 ms.

## 8.14.226 — 2026-12-11

- Add a debug hook to run one race from a test page.
- Add the 1000-race accuracy distribution test.
- Add a live bank that runs the published asset. The 217 target still fails (177-190 WPM).

## 8.14.225 — 2026-12-11

- Follow the 93-100 accuracy band in the live checks.
- Keep the plan within three WPM and the accuracy at 93-100.

## 8.14.224 — 2026-12-11

- Hold the race cap above the target and wait for the key frame.
- Accept the flat panel baselines.

## 8.14.223 — 2026-12-11

- Remove the last panel shadows.

## 8.14.222 — 2026-12-11

- Require two WPM of headroom and pin the visual box state.
- Accept the Windows baselines for the flat panel.

## 8.14.221 — 2026-12-11

- Type on an absolute key clock and drop the stale trim.
- Drag the panel from its corner and keep the size.
- Ship only the userscript and its meta file.

## 8.14.220 — 2026-12-11

- Check the published version and cap on every release.
- Keep the cap on the account top.
- Keep the pacer on target across seeds.
- Keep the pacer on target for every lesson shape.
- Cache copyContainer and React fiber key in 40-dom.
- Check element connection and ownerDocument view in isVisible.
- Apply the cap share and repair an impossible target.
- Keep the saved ceiling on the account top.
- Keep the speed cap above the session target.

## 8.14.219 — 2026-12-10

- Check every fractional read against the account bounds.
- Run a fractional read through the whole planner.

## 8.14.218 — 2026-12-10

- Stop a fractional read from aiming under the average.
- Keep the ceiling above the target.
- Keep the target margin inside the saved max.
- Accept the Windows baselines from the same runner.

## 8.14.217 — 2026-12-10

- Record the top with the ceiling it sets.
- Let a lower account top pull the target down.
- Keep one rule for the pace ceiling.

## 8.14.216 — 2026-12-09

- Raise the pace ceiling to the target the account asks for. A saved cap from
  an older read kept a 145 WPM account at 145 while the panel showed 217.
- Add a 60 second pace check on the real pacer. It fails when the typer emits
  more than 10 WPM under the target.

## 8.14.213 — 2026-12-09

- Lift a stale 120 WPM ceiling to the account top.

## 8.14.212 — 2026-12-09

- Translate the live harness comments and messages to English.
- Update the live checks and the history report for the English text.

## 8.14.211 — 2026-12-09

- Translate the last Spanish harness comments.
- Update the panel map for the empty fallback.
- Wait for the account instead of a fixed pace.
- Refresh the Windows visual baselines for the account target.
- Test the visual target chooser without a browser.
- Keep the release status file beside the download.
- Run the published launcher in an empty folder.
- Take the visual target from the read account.
- Create the folder for the launcher status file.
- Check the README against the shipped launcher.

## 8.14.210 — 2026-12-09

- Match the harness path with its trailing slash.
- Delete the hidden racer frame.

## 8.14.209 — 2026-12-09

- Sandbox the page read and keep the race tab on /race.

## 8.14.208 — 2026-12-09

- Seed the lock in the mid-session fixture.
- Correct the panel map line count.
- Give the live fixtures a fresh pace lock.
- Repair a saved crawl and reject reads once a target is fixed.

## 8.14.207 — 2026-12-09

- Check the fixed target against the read that follows it.
- Point the panel map at the current lines.
- Hold the target through a reload and keep idle paint silent.
- Keep one target per session and one plan per race.

## 8.14.206 — 2026-12-09

- Accept the profile's other label shapes and cache the page pair.

## 8.14.205 — 2026-12-09

- Do not assert cache origin on the low-average fixture.
- Queue a race-close read that arrives during a read.
- Skip the month walk when the summary already failed.
- Report a failed summary before the page frame gives up.
- Render the racer page instead of fetching its shell.

## 8.14.204 — 2026-12-09

- Live checks follow the single-source read.
- Read the average and top where the site prints them.

## 8.14.203 — 2026-12-09

- The account formula owns the target on every path.

## 8.14.202 — 2026-12-09

- Use the saved profile when the summary cannot answer.

## 8.14.201 — 2026-12-09

- Drop an expired token before the account read.

## 8.14.200 — 2026-12-09

- Bound the plan by the live ceiling.
- Follow the formula in the last two live checks.
- Seed a real read in the fixtures that need a target.
- Move the live checks to the top formula.
- Aim 15% of the gap below the account top.
- Keep the pace math internal; block only the start.
- Never paint a target the account was not read for.
- Show the account accuracy on the first screen before a live sample.
- Prove the five big numbers and drop the last gradients on paper.

## 8.14.199 — 2026-12-08

- The average bounds the band centre, not its lower edge.
- Keep the painted band at or above the account average.

## 8.14.198 — 2026-12-08

- Keep the panel motion levels on the paper skin.
- Darken the paper secondary ink for contrast headroom.
- A calm first screen with the account numbers and a daily race count.

## 8.14.197 — 2026-12-08

- Do not show a rejected saved profile as the account average.

## 8.14.196 — 2026-12-08

- Name the band the boot guard keeps and clear a stale rejection.

## 8.14.195 — 2026-12-08

- Guard the saved profile at boot and never lower the reference.

## 8.14.194 — 2026-12-08

- Show a rejected read before the first good account read.
- Keep the panel map in step with the panel.
- Reject a collapsed account read and a top under the average.

## 8.14.193 — 2026-12-08

- Paint no target when the profile has no average or top.

## 8.14.192 — 2026-12-08

- Share one calibration rule between startup and account reads.

## 8.14.191 — 2026-12-08

- Let the account target sit exactly on the average.
- Keep the pace target at or above the account average.
- Say where the launcher and userscript data live.
- Use the latest Windows garage baseline.
- Accept the garage baseline with the 8.14.190 version label.

## 8.14.190 — 2026-12-08

- Stop the 4 Hz live readout once a race has ended; the final values are already painted.

## 8.14.189 — 2026-12-08

- Remove the duplicate AUTO pill and the XP line from the live panel.
- Label a manual stop as manual instead of showing a second state.

## 8.14.188 — 2026-12-08

- Keep sub-unit pass rows readable.

## 8.14.187 — 2026-12-08

- Keep every remaining tooltip and log value whole.

## 8.14.186 — 2026-12-08

- Round the remaining visible decimals to whole units.

## 8.14.185 — 2026-12-08

- Keep every visible pace number whole and refresh Windows baselines.
- Keep visual baselines stable across releases.

## 8.14.184 — 2026-12-08

- Capture the live card with site numbers only.

## 8.14.183 — 2026-12-08

- Read the site result honestly and lower the ceiling it refuses.

## 8.14.182 — 2026-12-08

- Make the race target the planned target.

## 8.14.181 — 2026-12-08

- Catch every Spanish leftover and keep the manual preference intact.
- Finish the English cleanup and honor a manual WPM exactly.

## 8.14.180 — 2026-12-08

- Keep the session target and manual field inside their bounds.
- Make the English gate and manual pace apply for real.
- Close the pace audit and make the release English-only.

## 8.14.179 — 2026-12-08

- State the no-headroom and manual target bounds.
- Hold no-headroom accounts at their average and bound manual pace.

## 8.14.178 — 2026-12-08

- Keep the measured pace honest when the accuracy wave moves.
- Keep the session plan inside the account and calibrate each race against its own target.

## 8.14.177 — 2026-12-07

- Keep the visual target pin on the session snapshot.

## 8.14.176 — 2026-12-07

- Measure the pace the game records and refresh the live harness.
- Describe the account ramp and accuracy band.
- Race each session up to its account target.
- Override vulnerable glob and minimatch releases.
- Ignore local env files, databases and build output.
- Avoid a shellcheck glob warning in the launcher workflow.
- Ship an optional Windows launcher for the userscript.
- Checksum every release and document stable rollback.
- Say why the Windows release is a browser script.

## 8.14.175 — 2026-12-07

- Require an explicit save result before keeping a switch.

## 8.14.174 — 2026-12-07

- Keep AFK switches on when their save wrapper returns nothing.
- Restore visual preferences when their save fails.
- Restore the remaining settings on a failed write.
- Restore a toggle when its preferences write fails.

## 8.14.173 — 2026-12-06

- Warn when settings cannot be saved.
- Name the update buttons and reflow the paragraph.

## 8.14.172 — 2026-12-06

- Assert the new empty-state copy in the live harness.
- Make the empty history state read as a sentence.

## 8.14.171 — 2026-12-06

- Export a boolean sample as empty, not as one.
- Handle dependency updates by hand.

## 8.14.170 — 2026-12-06

- Cap a race reward and stop reading a boolean as XP.
- Make the hygiene check read code, not comments.
- Pin the linter and check the hygiene rules.
- Put the shellcheck directive on the command it covers.
- Put the shellcheck directive first in each script.
- Tell shellcheck the single quotes are on purpose.
- Let actionlint read the workflows too.
- Read each action reference once.
- Bound every job and stop leaving the token in the checkout.

## 8.14.169 — 2026-12-06

- Consume the pending packet in one step.
- Retry a tag lookup once before failing.

## 8.14.168 — 2026-12-06

- Fail the pin gate when a tag cannot be verified.
- Give the pending packet one owner.

## 8.14.167 — 2026-12-06

- Drop the pending reward when the history is cleared.
- Check the label against the commit it names.
- Drop the unused import from the label check.
- Run the label check from the pin job.
- Check that a pinned action carries one release label.
- Take the eslint and globals patch bumps.
- Bump playwright from 1.65.1 to 1.65.2 (#35).
- Bump c8 from 10.1.3 to 12.0.0 (#36).
- Bump the actions group with 3 updates (#37).
- Require the version field before pinning it.
- Refresh the visual baselines with the pinned version.
- Pin the panel version in visual captures.
- Refresh the Windows baselines after the state fixture.

## 8.14.166 — 2026-12-06

- Reset the visual guard counter with the break.

## 8.14.165 — 2026-12-06

- Let the visual fixture clear an inherited break.
- Clear the break before the visual capture.
- Reject missing local actions in the pin gate.
- Validate the pin policy with fixtures.
- Require full-SHA action references.
- Pin every action and check the pins.
- Protect the live Chrome CI gate with a test.
- Keep the live Chrome gate in CI.
- Keep only checks outside the suite in CI.
- Run the suite once in CI.
- Run the coverage floor in CI.
- Scope the coverage gate to the suite.
- Gate the suite on coverage floors.
- Document which suite runs where.
- Cover the Chrome launch retry with a fake spawn.
- Keep the Chrome launch in one module.
- Say why a shot differs and measure it twice.
- Retry the live Chrome launch once.
- Refresh the Windows baselines and route the history check.
- Fetch the default branch before the windows gate.
- Fail loudly when the default branch is missing.
- Resolve the default branch instead of assuming main.
- Keep the guard where it can run, and the predicate pure.
- Keep the new guard tests green on a pull request.
- Allow only a dependency bot to open a pull request.
- Audit the history the page shows, not a proposal branch.
- Prove the backoff stops a race read.

## 8.14.164 — 2026-12-05

- Honour the failure backoff on race reads too.

## 8.14.163 — 2026-12-05

- Keep the per-race refresh quiet.
- Keep the visual capture inside the refresh window.

## 8.14.162 — 2026-12-05

- Read the account after every race.
- Let the pure pace rules live where they can be tested.
- Say how far one calibration read can climb.
- Retry a release the tag push outran.

## 8.14.161 — 2026-12-05

- Let the pace target follow the account top again.
- Refresh the Windows visual baselines for 8.14.160.
- Normalize the attribute files themselves to LF.
- Make the export test read an immutable copy.

## 8.14.160 — 2026-12-05

- Move the limit text into the tested utilities.
- Audit the shipped dependencies in CI.
- Refuse a dirty release tree and test a saved zero.

## 8.14.159 — 2026-12-05

- Give the session limit loader one tested owner: `sessionLimitsFrom` reads,
  clamps and migrates every session limit.

## 8.14.158 — 2026-12-05

- Read the stored session limits through one helper with unit coverage; the
  defaults are 0, so behavior is unchanged.

## 8.14.157 — 2026-12-05

- Suggests a reload when the rebase is blocked.
- Waits for the real garage state when clearing a ban.
- Fixes the 8.14.154 changelog entry.

## 8.14.156 — 2026-12-05

- Lets the manual override win when rebasing.

## 8.14.155 — 2026-12-05

- Reads the reachable target when rebasing the saved range.
- Syncs the README release block in 8.14.154.

## 8.14.154 — 2026-12-05

- Tools: the release preparer tries to sync the README block (active in 8.14.156).
- Tests: check of the saved-range rebase on reload (the code arrives in 8.14.155).

## 8.14.153 — 2026-12-05

- Measures the top target against the average and trims the recovery floor.

## 8.14.152 — 2026-12-04

- Measures the top target against the average the account sustains.
- One slider for both drag checks.
- Tests that the panel size survives a real reload.

## 8.14.151 — 2026-12-04

- One slider for both panels and trimming without moving.

## 8.14.150 — 2026-12-04

- Stretches the panels like a window and fits them to the screen.
- Loads the saved goal after a real reload.

## 8.14.149 — 2026-12-04

- The daily goal is turned on from its own row.

## 8.14.148 — 2026-12-04

- Show a daily race goal in the garage.
- Makes the scope of the authorship guard explicit.

## 8.14.147 — 2026-12-04

- Clears pace when changing accounts and checks committers.

## 8.14.146 — 2026-12-04

- Builds the vendor name in parts in the authorship test.
- Adds the authorship guard and the garage local pace.

## 8.14.145 — 2026-12-03

- Removes the retired watchdog stop from history.

## 8.14.144 — 2026-12-03

- Gives the old stop a single owner and fixes garage Race Now.

## 8.14.143 — 2026-12-03

- Cleans the old watchdog stop and moves the pins.

## 8.14.142 — 2026-12-03

- If it races, it races: remove the crediting stop.

## 8.14.141 — 2026-12-03

- Reuses the guarded reward value in the car branch of boxRewardText.

## 8.14.140 — 2026-12-03

- Keep an unreadable clock and car reward out of the panel text.
- Pin the reloaded TUNE field and the account target.

## 8.14.139 — 2026-12-03

- Trim the goal range at startup without touching the panel.

## 8.14.138 — 2026-12-03

- Keep the goal under the account ceiling.

## 8.14.137 — 2026-12-03

- Stack the model WPM under the official number in the race card.

## 8.14.136 — 2026-12-03

- Keep the model tag out of the narrow race card.

## 8.14.135 — 2026-12-03

- Drop the deviation column from the narrow race card.

## 8.14.134 — 2026-12-03

- Freeze the panel status line while the visual bench seeds it.

## 8.14.133 — 2026-12-03

- Hide the LIVE watermark in the narrow column and size the age reserve from the text.

## 8.14.132 — 2026-12-03

- Reserve the LIVE age column and cover the Live view at 300 px.

## 8.14.131 — 2026-12-02

- Move the LIVE watermark clear of the age and keep the boot gate's read bound.

## 8.14.130 — 2026-12-02

- Give the LIVE card its watermark and count distinct storage keys at startup.

## 8.14.129 — 2026-12-02

- Polish the depth pass: a garage recess that reads, silent ghosts, restored capture profile.

## 8.14.128 — 2026-12-02

- Pin the profile goal in visual captures so the LIVE card always shoots in accent.

## 8.14.127 — 2026-12-02

- Fill the live card's session and watch rows across the grid.

## 8.14.126 — 2026-12-02

- Recess the garage's row list under its header so the interior matches the panel's depth.

## 8.14.125 — 2026-12-02

- Wrap the Config actions in two rows of three at every width and keep the live card's age corner clear.

## 8.14.124 — 2026-12-02

- Add depth to the panel and garage: a top sheen, layered shadows, card header rules, recessed tiles and quiet watermark icons.
- Show the live race in the panel preview and theme montage.

## 8.14.123 — 2026-12-02

- Correct the theme contract comment, ease the card hover, and fail the checks when panel and garage hairlines drift.
- Recapture the Windows baselines after the panel cleanup and the flat garage finish.

## 8.14.122 — 2026-12-02

- Give the panel's flat finish a single owner and drop the garage's scanlines and halo, so both surfaces share one clean chrome.
- Recapture the Windows baselines with the neutral chrome and the live card accent.

## 8.14.121 — 2026-12-02

- Quiet the panel and garage chrome: neutral hairlines, a softer halo, and an accent edge only on the live card, so the sections read without neon borders.
- Regenerate the Windows baselines after wrapping the narrow Config actions.

## 8.14.120 — 2026-12-02

- Wrap the six Config actions into two rows at 300 px so the last button is no longer cut off.
- Regenerate the Windows baselines after the 9 px account labels and the wrapped narrow status line.

## 8.14.119 — 2026-12-02

- Raise the last 7 px account label to 9 px, wrap the status line at 300 px, and fail the checks on any panel font below 9 px.
- Regenerate the Windows baselines with the 9 px labels; all 24 captures render without clipping.

## 8.14.118 — 2026-12-02

- Raises the smallest panel labels to 9 px and trims the title glow: thin text looked blurry at 1x scale.

## 8.14.117 — 2026-12-02

- Moves keep-alive and AFK out of the panel into their own fragment: 523 lines out of the largest file, with no behavior change.
- Describes in the fragment map that 85 also decides whether an earlier stop still holds the queue.

## 8.14.116 — 2026-12-02

- Moves stoppedRecently to the queue helpers, where it fits the policy and not the page helpers.
- Regenerate the Windows baselines after the rest day row was removed.

## 8.14.115 — 2026-12-02

- Moves stoppedRecently to the page helpers fragment, the last one that read nothing from runQueue.

## 8.14.114 — 2026-12-02

- Moves out of runQueue the eleven helpers that read nothing from its scope; the 4,600-line function stops nesting them.

## 8.14.113 — 2026-12-02

- Keeps each comment next to its function: the requestGaragePaint one returns to its place and absentValue keeps its own.

## 8.14.112 — 2026-12-02

- Shares the missing-data rule between panel and CSV, and treats null or an empty string as an unknown wait instead of zero.

## 8.14.111 — 2026-12-02

- Reads amounts and waits with a single readable-data rule, so a missing value does not depend on every branch remembering it.

## 8.14.110 — 2026-12-02

- A car reward without an id no longer reads as «car #undefined», with the same missing-data rule as the rest of the panel.

## 8.14.109 — 2026-12-02

- A missing wait or reward never prints NaN.

## 8.14.108 — 2026-12-02

- Settle queued waits when the worker clock dies.
- Prove the account card has no rest row.
- Ask the calendar for a year instead of for property names.
- Look for a rest gate across a whole year.

## 8.14.107 — 2026-12-01

No more rest days.

- The account no longer takes a deterministic day off every week: the rest-day
  hash, its gate, its panel row and its garage reason are gone. The daytime
  curve (about 5% slower at night) stays, so the pace still follows the clock
  and the queue never stops for the calendar.
- A profile that had rest days scheduled simply keeps racing: there is no stored
  flag to migrate, the gate no longer exists.

## 8.14.106 — 2026-12-01

An AFK profile that never opens TUNE keeps racing.

- A profile upgraded from schema 1 with AFK already on was read with the
  interlock off (its old behavior), but the first save turned the interlock on
  while the keep-alive stayed off: after a reload, hidden races were held and
  the account looked idle. At boot, that state now arms the keep-alive and the
  next click in the page starts the audio, so hidden races resume instead of
  waiting forever.
- The AFK switch now uses the keep-alive and interlock setters, so one owner
  logs, notes and paints each preference, and the live suite covers the
  keep-alive switch click again.

## 8.14.105 — 2026-12-01

AFK races keep their audio in the same click.

- AFK farming needs a near-silent audio context to stop Chrome from freezing
  the hidden tab, but that was a second switch with its own click. Turning AFK
  on now turns the keep-alive and the interlock on in the same gesture, so the
  hidden tab keeps typing instead of losing the race to a freeze.
- The AFK interlock is on in a saved profile: a hidden tab with no confirmed
  running keep-alive is held instead of opening a race that a freeze would end
  in a disqualification. A legacy schema-1 profile keeps its old behavior until
  its first save, and the interlock can be turned off in TUNE.

## 8.14.104 — 2026-12-01

Missing counters no longer pretend to be clean runs.

- A session or day row without `dq` or `boxes` used to export `0` through `| 0`,
  which made "not reported" look like a measured clean result. Both columns now
  use the missing-aware integer helper.

## 8.14.103 — 2026-12-01

Whitespace is missing data.

- A stored `' '` passed through `Number()` as `0`, so a missing race could become
  a real row and a missing WPM with a known target could export a `-100%`
  deviation. Whitespace now stays empty, and a zero place is not a placing.

## 8.14.102 — 2026-12-01

The CSV distinguishes unknown from zero.

- Missing `null`, empty and absent samples stay empty instead of becoming fake
  zeros for accuracy, cash, XP or nitro counts.
- Each race row also carries model, server and game WPM, so the spreadsheet
  keeps the provenance the panel shows.

## 8.14.101 — 2026-12-01

One row per race, not just per session.

- The history CSV now includes every measured race with its own WPM, target,
  deviation, accuracy, place, reward and nitro counters. The race rows use the
  same 18-column schema as sessions and days.
- The session warning test answers the prompt from a real hidden tab, covering
  the browser path the queue actually uses.

## 8.14.100 — 2026-12-01

- fix(session): keep the warning watcher beside the handler it drives

## 8.14.99 — 2026-12-01

- fix(session): answer the logout warning without the queue
- test: restrict the GitHub identity to merge commits
- test: reject external commit identities
- test: fail on external attribution trailers
- test: pin the required archive and panel map rows
- test(visual): keep the seed error when unfreezing fails
- test: pin the frozen archive and scope the panel map gate
- fix(release): bump and check the lockfile version

## 8.14.98 — 2026-11-30

- fix: clear the visual pin without pinning a zero target
- test(visual): accept the 8.14.97 Windows baselines

## 8.14.97 — 2026-11-30

- test(visual): reset the capture pins and name the lock budget
- test(visual): accept the 8.14.96 Windows baselines

## 8.14.96 — 2026-11-30

- fix(panel): repaint the account card when the race target changes
- test(visual): pin the target before the theme gallery
- test(visual): pin the displayed race target
- test(visual): pin the target series for reproducible screenshots
- test(visual): freeze the notice ring during log captures
- fix(guard): wait out the action lock before dropping a queue action
- fix(guard): handle a missing lease during role refresh
- fix(visual): make captures deterministic and keep tab actions
- fix(guard): retry a transient lease claim before dropping a queue action
- fix: sync the lockfile version with the 8.14.89 release
- fix(guard): make the tab lease atomic with a token
- feat(panel): remember the tab, restore focus and split the garage sheet
- feat(garage): move the panel with the keyboard and Home
- fix(stop): keep a manual stop until an explicit resume
- build(lint): gate the built bundle with no-undef
- fix(garage): repaint after freeze and AFK changes
- feat(guard): stop the queue when the site stops crediting races
- fix(queue): serialize tab actions with a short Web Lock (#27)
- fix(profile): reject stale account responses in flight (#26)
- fix(profile): clear race state when the account changes (#25)
- fix(guard): fail closed when coordination is unavailable (#24)
- fix(release): validate Gist metadata outside shell (#23)
- feat(api): expose a read-only integration surface (#22)
- fix(panel): refresh challenges on race results (#21)
- test(ui): guard palette parity between both sheets (#20)
- perf(panel): keep garage heartbeats free of DOM writes (#19)
- perf(panel): keep idle ticks free of DOM writes (#18)
- test(browsers): boot the userscript in Firefox and WebKit (#16)
- feat(panel): clean streak, result flash and install-now (#15)
- feat(panel): motion levels, ambient loops and auto-install countdown (#14)
- feat(a11y): audit WCAG contrast and add narrow visual baselines (#13)
- feat(brand): redraw the wraith mark and refresh the README art (#11)
- fix(panel): give the garage sheet the same design floor as the race panel (#10)
- refactor(design): tokenise state inks and close the Hallmark floor (#8)
- test(live): widen the boot budget for shared CI runners (#7)
- fix(pace): keep the race drift inside the band the panel shows (#6)
- fix(update): serve updates from releases and harden the panel (#4)
- perf(panel): defer panel assets, test the queue policy and bound the repaint (#3)
- feat(panel): RGB Lab, Race Focus and rhythm chart (#2)
- feat(panel): add contextual adaptive UI (#1)

## 8.14.95 — 2026-11-30

- test(visual): pin the displayed race target

## 8.14.94 — 2026-11-30

- test(visual): pin the target series for reproducible screenshots

## 8.14.93 — 2026-11-30

- test(visual): freeze the notice ring during log captures

## 8.14.92 — 2026-11-30

- fix(guard): wait out the action lock before dropping a queue action
- fix(guard): handle a missing lease during role refresh

## 8.14.91 — 2026-11-30

- fix(visual): make captures deterministic and keep tab actions

## 8.14.90 — 2026-11-30

- fix(guard): retry a transient lease claim before dropping a queue action
- fix: sync the lockfile version with the 8.14.89 release

## 8.14.89 — 2026-11-26

- fix(guard): make the tab lease atomic with a token

## 8.14.88 — 2026-11-26

- feat(panel): remember the tab, restore focus and split the garage sheet

## 8.14.87 — 2026-11-26

- feat(garage): move the panel with the keyboard and Home

## 8.14.86 — 2026-11-25

- fix(stop): keep a manual stop until an explicit resume

## 8.14.85 — 2026-11-25

- build(lint): gate the built bundle with no-undef
- fix(garage): repaint after freeze and AFK changes

## 8.14.84 — 2026-11-25

- feat(guard): stop the queue when the site stops crediting races

## 8.14.83 — 2026-11-24

- fix(queue): serialize tab actions with a short Web Lock (#27)

## 8.14.82 — 2026-11-24

- fix(profile): reject stale account responses in flight (#26)

## 8.14.81 — 2026-11-24

- fix(profile): clear race state when the account changes (#25)

## 8.14.80 — 2026-11-24

- fix(guard): fail closed when coordination is unavailable (#24)

## 8.14.79 — 2026-11-24

- fix(release): validate Gist metadata outside shell (#23)

## 8.14.78 — 2026-11-24

- feat(api): expose a read-only integration surface (#22)

## 8.14.77 — 2026-11-24

- fix(panel): refresh challenges on race results (#21)
- test(ui): guard palette parity between both sheets (#20)

## 8.14.76 — 2026-11-24

- perf(panel): keep garage heartbeats free of DOM writes (#19)

## 8.14.75 — 2026-11-24

- perf(panel): keep idle ticks free of DOM writes (#18)
- test(browsers): boot the userscript in Firefox and WebKit (#16)

## 8.14.74 — 2026-11-24

- feat(panel): clean streak, result flash and install-now (#15)

## 8.14.73 — 2026-11-24

- feat(panel): motion levels, ambient loops and auto-install countdown (#14)

## 8.14.72 — 2026-11-24

- feat(a11y): audit WCAG contrast and add narrow visual baselines (#13)

## 8.14.71 — 2026-11-24

- feat(brand): redraw the wraith mark and refresh the README art (#11)

## 8.14.70 — 2026-11-24

- fix(panel): give the garage sheet the same design floor as the race panel (#10)

## 8.14.69 — 2026-11-24

- refactor(design): tokenise state inks and close the Hallmark floor (#8)

## 8.14.68 — 2026-11-24

- test(live): widen the boot budget for shared CI runners (#7)
- fix(pace): keep the race drift inside the band the panel shows (#6)

## 8.14.67 — 2026-11-24

- fix(update): serve updates from releases and harden the panel (#4)

## 8.14.66 — 2026-11-24

- perf(panel): defer panel assets, test the queue policy and bound the repaint (#3)

## 8.14.65 — 2026-11-24

- feat(panel): RGB Lab, Race Focus and rhythm chart (#2)

## 8.14.64 — 2026-11-23

- feat(panel): add contextual adaptive UI (#1)

## 8.14.63 — 2026-11-23

- feat(panel): the account card says when it will race and when it will rest
- feat(calendar): give the account rest days and a night curve
- feat(pace): give every race its own pace and accuracy inside the band

## 8.14.62 — 2026-11-23

- feat(panel): readable labels, reduced motion and a spoken race state

## 8.14.61 — 2026-11-23

- feat(pace): make the top-share rule depend on each account, not on a number

## 8.14.60 — 2026-11-23

- feat(pace): aim at the account's own top speed, not at its average

## 8.14.59 — 2026-11-23

- feat(panel): keep every WPM a whole number

## 8.14.58 — 2026-11-23

- refactor(queue): move the 16 helpers that carry no queue state out of runQueue
- refactor(tests): move the visual capture out of run.js
- feat(visual): record the two values that change by themselves

## 8.14.57 — 2026-11-22

- refactor(panel): move the shadow-root markup out of createPanel
- feat(tools): map a module before splitting it

## 8.14.56 — 2026-11-22

- refactor(panel): move the rail and the slider fills

## 8.14.55 — 2026-11-22

- refactor(panel): move the theme block and the storage bridges
- test(source): gate loose equality, debugger and focused tests
- refactor(panel): move the stylesheet into its own module
- fix(tools): keep the launcher readable in any console
- feat(tools): add the overnight launcher and the night runbook
- fix(visual): seed the day on the frozen page and fail when it does not land
- fix(harness): close the tab instead of leaking it
- feat(visual): let accept and compare target a subset of shots

## 8.14.54 — 2026-11-22

- fix(guard): keep the elected copy when the registry is trimmed
- fix(pace): hold the ceiling from the first keystroke and prove it in the harness
- test: fail when src/ and the build manifest disagree
- fix(test): make npm test the synced offline gate and keep the harness apart
- fix(build): stop rewriting the artifacts on line-ending drift
- test: cover the tune, log and garage views in the visual regression

## 8.14.53 — 2026-11-19

- feat: add a recent accuracy readout
- test: refresh the visual baselines for 8.14.52

## 8.14.52 — 2026-11-18

- feat: add panel visual regression and a live readout
- fix: stamp canary builds with the checked-out commit

## 8.14.51 — 2026-11-18

- feat: add a separate canary release channel

## 8.14.50 — 2026-11-18

- fix: only redact real secrets in the flight recorder

## 8.14.49 — 2026-11-18

- feat: add AFK safety interlock, health center and flight recorder

## 8.14.48 — 2026-11-18

- feat: add a GitHub fallback for update checks

## 8.14.47 — 2026-11-18

- feat: keep AFK health fresh and allow freeze reset
- fix: compare build output without line-ending noise

## 8.14.46 — 2026-11-16

- fix: keep build output out of release metadata
- feat: split userscript into modules and improve AFK, UI and updates

## 8.14.45 — 2026-11-16

- feat: add optional silent AFK keep-alive

## 8.14.44 — 2026-11-16

- feat: hold races while offline and keep the queue tick alive

## 8.14.43 — 2026-11-16

- feat: sync AFK farming between the race panel and garage

## 8.14.42 — 2026-11-16

- feat: refresh account calibration by races and retry monthly pages

## 8.14.41 — 2026-11-16

- feat: add instant settings filter to TUNE

## 8.14.40 — 2026-11-16

- feat: show account health and retry failed stats reads

## 8.14.39 — 2026-11-16

- fix: read the full account before the first race after a switch

## 8.14.38 — 2026-11-16

- feat: calibrate each account and send stickers every race

## 8.14.37 — 2026-11-16

- fix: prevent inactivity DQs and surface updates and real targets

## 8.14.36 — 2026-11-16

- fix: stop automatic pace from lowering the target

## 8.14.35 — 2026-11-15

- feat: keep the garage update reachable when folded

## 8.14.34 — 2026-11-15

- feat: audit lifetime calibration and keep the last complete snapshot
- test: bring the lease owner forward before checking the typing lock

## 8.14.33 — 2026-11-15

- feat: give the garage update button a download icon

## 8.14.32 — 2026-11-15

- feat: show the new version in the garage update button

## 8.14.31 — 2026-11-15

- feat: show the update control in the garage panel

## 8.14.30 — 2026-11-15

- fix: anchor pace calibration to the lifetime average
- test: give the Web Lock handoff more time

## 8.14.29 — 2026-11-15

- fix: identify a tab by document/window.name instead of cloned sessionStorage
- fix: elect the typing tab with the Web Locks API and release the lock on standby
- fix: discard partial races when the app disappears or refuses keys
- fix: keep the pause guard armed during the countdown and on the worker clock
- fix: hold the Web Lock across breaks to opt out of Energy Saver freeze, and release it on freeze/resume
- fix: make liveSituation a pure read so panel paints do not change roles
- feat: disqualification modal always exits through Garage, never Try Again
- test: require the primary tab to hold the Web Lock and follow the lease handoff

## 8.14.28 — 2026-11-15

- feat: live race watchdog with real phase, lease owner and accepted-key age
- fix: standby copies now see the active copy's progress before rescuing the turn
- fix: the watchdog stays out of results and only rescues inside a live race loop

## 8.14.27 — 2026-11-15

- fix: recover a live race when the standby tab stops typing
- fix: expose the tab lease in the diagnostic report

## 8.14.26 — 2026-11-15

- fix: keep a terminal account ban stopped until it is cleared
- fix: keep the queue paused until Resume after a ban is cleared
- fix: keep login recovery from rearming a terminal stop
- fix: keep a live race tab ahead of the garage tab
- fix: stop a live race from abandoning itself after 6 s
- fix: fall back to the timer when the worker clock does not answer
- test: cover a terminal ban after 24 h

## 8.14.25 — 2026-11-14

- test: measure the folded panel by DOM work
- feat: separate permanent bans from manual stops

## 8.14.24 — 2026-11-14

- feat: stop automation on a terminal account ban

## 8.14.23 — 2026-11-14

- feat: summarize recent stops by reason in the garage

## 8.14.22 — 2026-11-14

- fix: carry the stop reason into the race panel

## 8.14.21 — 2026-11-14

- test: allow background storage reads during panel startup
- test: make panel performance checks robust at sub-ms resolution
- fix: show why the garage is stopped and for how long

## 8.14.20 — 2026-11-14

- fix: keep the garage stop available while a race is live

## 8.14.19 — 2026-11-14

- fix: add a real stop control to the garage

## 8.14.18 — 2026-11-14

- fix: keep a single update control in the header

## 8.14.17 — 2026-11-14

- fix: wait out the site block before opening another race

## 8.14.16 — 2026-11-14

- feat: add an always-visible GitHub Update link and a simpler, flatter panel layout

## 8.14.15 — 2026-11-14

- feat: give the panel and garage the Nitro Wraith mark
- privacy: replace the third-party userscript icon and omit the referrer on update checks

## 8.14.14 — 2026-11-14

- perf: lazy-mount panel views and trim startup reads

## 8.14.13 — 2026-11-14

- fix: paint a completed challenge without waiting for idle cadence
- perf: halve panel paints while the bot is waiting

## 8.14.12 — 2026-11-14

- perf: cut redundant panel work and social refreshes

## 8.14.11 — 2026-11-14

- feat: keep pace always synced to account stats

## 8.14.10 — 2026-11-14

- feat: calibrate pace to the account's own WPM
- test: seed today's summary for the panel screenshot
- test: size the screenshot viewport for the full live panel

## 8.14.9 — 2026-11-14

- test: force only the screenshot paint, not every debug patch
- test: force the panel repaint when seeding screenshot state
- test: log the seeded panel state for screenshot debugging

## 8.14.8 — 2026-11-14

- test: stop the boot loop before seeding panel screenshots
- fix: repaint the week card when completed challenges change

## 8.14.7 — 2026-11-14

- test: seed a live panel for the theme captures
- test: capture the panel themes from the browser harness

## 8.14.6 — 2026-11-13

- feat: refresh the project page and trim background scans

## 8.14.5 — 2026-11-13

- perf: paint the idle panel once per second

## 8.14.4 — 2026-11-13

- perf: throttle optional DOM scans while racing
- test: count panel DOM mutations while folded and hidden
- test: compare panel performance while folded and hidden

## 8.14.3 — 2026-11-13

- feat: group the TUNE view into rhythm, limits and automation

## 8.14.2 — 2026-11-13

- Paint the live panel at the game HUD rate (1 Hz) and skip the full DOM paint
  while the panel is folded or the tab is in the background.
- Cache the day summary and 7-day history, invalidate them immediately on
  storage changes, and reuse one modal read per queue tick.
- Remove paint-heavy panel effects (boot blur, sparkline drop shadow, animated
  RGB swatch) and pause RGB while racing or folded.
- Add view headers, rail tooltips, ARIA tabs with keyboard navigation, a global
  race progress line, a stable footer, and guarded DOM writes.
- Fix the season card so it repaints after the panel is rebuilt.

## 8.14.1 — 2026-11-13

- Refresh the read-only Friends/Team panel on focus, visibility, and route changes.
- Add a 12-second timeout to the three social GET requests.
- Show a visible `updated` row with `refreshing…`, age, or `retry`.
- Scope the social cache to the active account and ignore late responses after an account switch.
- Stop background polling while the tab is hidden.
- Only rewrite `aria-live` values when the count changes.
- Accept `totalFriends`, `teamTag`, and `teamRoleName` as profile fallbacks.
- Publish `nitro-wraith.*` in the Gist at revision
  `e3704655653c71fe3ff0427c7f86fc5707168316`; the old
  `nitrotype-autotyper.*` files remain for compatibility.

## 8.14.0 — 2026-11-12

- Add the read-only Friends/Team panel.
- Show friends, online friends, pending requests, and team tag/role.
- Use only three GET requests; never accept, deny, invite, apply, or send.
- Keep the race queue disarmed on `/friends` and `/team`.

## 8.13.0 — 2026-11-12

- Import the userscript, browser harness, documentation, and export tool.
- Exclude browser sessions, local exports, and generated account histories.
