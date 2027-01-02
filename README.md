# NITRO WRAITH

A Tampermonkey userscript that opens Nitro Type races and types at a pace taken from the signed-in account. It races and claims for you, and leaves passwords and CAPTCHAs to you.

[![version](https://img.shields.io/badge/version-8.72.0-5CF2A0?style=flat-square)](https://github.com/ezurinho/nitro-wraith/releases/tag/v8.72.0) · [Changelog](CHANGELOG.md)

<!-- release:start -->
## Current release

**[8.72.0](https://github.com/ezurinho/nitro-wraith/releases/tag/v8.72.0)** · 2027-01-02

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

[Full changelog](CHANGELOG.md)
<!-- release:end -->

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/).
2. Open [nitro-wraith.user.js](https://github.com/ezurinho/nitro-wraith/releases/latest/download/nitro-wraith.user.js) and confirm the install.
3. Open Nitro Type and sign in with your own account. The panel is a 356 px card on the right. It starts in Simple mode; click Simple in the header to open Advanced.
4. Pick a preset in the preset row (`Warm-up`, `Daily`, `Ranked`, `Marathon` or `Low-end`) or leave the safe defaults. Calibration reads your own account average and top speed.

The release carries `nitro-wraith.user.js`, `nitro-wraith.meta.js` and `SHA256SUMS.txt`. There is no `.exe`. Check the files against `SHA256SUMS.txt` before you install them.

## First run

Nothing in this repo is tied to one person or one account. The script starts with neutral defaults and reads your own Nitro Type profile after you sign in.

1. Install the userscript in Tampermonkey and open Nitro Type.
2. Sign in to your account. The first read sets the account average, top speed and target.
3. Pick a preset. One click sets pace, session limits, daily goal, nitro, breaks, alerts and motion, and saves every value.
4. Press Start and leave the tab open. Pause and Stop are always in the footer. Nothing personal is stored in the script: settings live in your browser localStorage only.

## Screenshots

Fresh pictures from the test page (`npm run renders`, 2027-01-02):

![Pit Wall page at 1920x1080](docs/screenshots/site-1920x1080.png)

![Pit Wall panel at 1440x900](docs/screenshots/panel-target-run-1440x900.png)

![Pit Wall narrow page at 360x800](docs/screenshots/site-360x800.png)

![Pit Wall garage at 1920x1080](docs/screenshots/garage-real-1920x1080.png)

![Six Pit Wall themes](assets/themes.png)

More files are in `docs/screenshots/`. `npm run renders` writes the full set (page, advanced, log, clock, days, milestone, pace, goal and chart at 1920, 1440, 1366 and 390) into `docs/renders/`.

## Auto-update

The script checks the latest GitHub release every 5 minutes, when the tab comes back and when the connection returns. A newer build is downloaded from the release tag, its SHA-256 is checked against the release digest (or `SHA256SUMS.txt`), and only a matching file is handed to the installer. A missing checksum, a mismatch or a wrong version stops the update and keeps the current copy.

The header also has `@updateURL` and `@downloadURL`, so Tampermonkey can update the script by itself. In Tampermonkey settings, set the check interval and turn on simple script updates to keep it silent.

## Use

Press Start and leave the tab open. Simple mode shows the context banner, the pace chip, the setup strip only when something needs attention, live WPM and accuracy, today and streak, best race, target, race number, the progress bar and Pause / Stop. Click Simple in the header for Advanced: the horizontal tab bar (`Live`, `Tune`, `Log`, `Info`), every card, the Copy tool and the full settings. With auto-install on, a newer build shows a 12 second countdown that only runs when no race is typing; the file is checked against its SHA-256 first. The Mystery Box and daily challenges are claimed for you. The footer says `NITRO WRAITH · MIT`, and the panel fits at 360 px.

The UI is **Pit Wall**, a race-control board: deep ink navy, warm chalk ink, signal orange, a slanted number plate, uppercase wordmark, a timing-board hero with an accuracy ring and flat chamfered controls. The presets row (`Warm-up`, `Daily`, `Ranked`, `Marathon`, `Low-end`) is one click, `Alt+Shift+1..5` from the keyboard, and saved in `autoTyperPreset`; `Warm-up` keeps a soft pace and calm motion, `Low-end` also turns nitro and breaks off for light CPU use. While the session climbs to its target, the Live card shows a warm-up line (`warm-up 1/5 · 186 → 196 wpm`); the race progress bar is split into five flat sectors.

## Features

- Pit Wall visual identity: deep ink navy and signal orange, slanted number plate, uppercase Bahnschrift wordmark, one family with tabular figures, horizontal tab bar with visible labels, timing-board hero with an SVG accuracy ring, chamfered preset plates and a neutral `NITRO WRAITH · MIT` footer. Flat design only: no gradient, no shadow. See [DESIGN.md](DESIGN.md).
- One-click presets: `Warm-up`, `Daily`, `Ranked`, `Marathon` and `Low-end` are generated from the same feature list as TUNE (`src/29-presets.js`), validated against the real setters and limit steps, and saved in `autoTyperPreset`. Each preset sets pace, session races/time/XP, daily goal, stop at goal, daily races/minutes, auto nitro, nitro strategy, challenges, alerts, breaks, motion, natural pauses, Mystery Box, achievements and stickers in one click; Low-end turns Mystery Box, achievements and stickers off to stay light. The active preset is solid orange; changing any value shows Custom. Presets are in the panel header row, at the top of Tune and in the garage, and cross-window prefs sync keeps both panels in step. `Alt+Shift+1..5` picks a preset from the race frame or the page around it; the Info key list names the keys and preset buttons carry `aria-keyshortcuts`.
- Simple and Advanced modes: Simple shows the context banner with its state pill, the pace chip, the setup strip only when a check fails, WPM, accuracy, today, streak, best, target, race, the progress bar and Pause / Stop. Advanced opens the rail, every card and the Copy tool. The garage panel has the same toggle and shares the saved choice, and the social view stays read-only.
- Verified auto-update: the latest GitHub release is checked every 5 minutes; the tag-pinned userscript must match its SHA-256 and version before the installer opens, and a bad file is refused.
- Pace taken from the account average and top, with a hard cap.
- Human accuracy band, pauses and a typing rhythm with spread; a TUNE switch turns the natural pauses off for a flat cadence at the same target.
- Micro breaks: when Breaks is on, the race loop takes two 1 min active breaks at 20 and 41 minutes of the run (from the 2026 IJERPH crossover trial). The context banner says `Micro break` and asks the user to stand up; the run keeps `microBreaksTaken` so a reload does not repeat a break.
- Touch controls: panel and garage buttons use `touch-action: manipulation` and a transparent tap highlight, so taps do not wait for double-tap zoom and pinch zoom still works.
- Active days beside the active hours window: a seven-day picker limits racing to the chosen weekdays; the hours gate names the next opening.
- Day off in the Active hours card: one click skips today's window without editing the weekly days, saved in `autoTyperDayOff`, cleared by itself at midnight; the hours gate names the next opening.
- Alt+P pauses or resumes from the keyboard, the same as the footer button (inside a race the pause lifts by itself before the inactivity DQ).
- Alt+W cycles the pace profile (soft -> balanced -> fast) and saves it, the same ring as the TUNE chip; the top window forwards it to the race frame.
- Race count per local day, seven-day count, day streak and a flat setup strip with history: the Last 10 races card shows accuracy, WPM, place, XP and gap per row plus a last-race line with duration and misses; up to 50 races stay saved and CSV/JSON export carries every session, day and race. The `last races vs average` block compares the newest 3, 5 or 10 measured races with the earlier baseline (saved window, JSON and CSV export), and a saved `race goal` row tracks hits, best and whether the newest race met a 1-300 WPM target. The table filters (`all races`, `on target`, `below target`, `above target`, `no misses`) and sorts (`newest`, `fastest`, `slowest`, `most misses`) with a match summary line, a consistency score from three measured races, and a `race detail` sheet on row click. The card also derives Nitro Type points from each saved race: a saved `points goal` tracks hits, best and latest, a `points what-if` block compares WPM against accuracy with the `+1 acc` / `+1 wpm` sensitivity and the place-1 XP split, and the detail sheet carries the derived points cell.
- Alt+Shift+T cycles the RGB hue speed (0.5x -> 1x -> 2x) and saves it; the TUNE speed buttons follow.
- Live race strip in the Live card: current word with the typed letters and the next seven words, read from the site typing component without touching it.
- Last session recap after a stop or limit: races, average WPM, accuracy, XP, best race, time and a `copy recap` button.
- TUNE dry run: simulates local sample text with the real pacer and accuracy schedule; it never opens a race or changes the session.
- Today goal note shows the races left and an estimate in minutes from the measured race cycle.
- Stop at daily goal: an opt-in TUNE switch closes the day when today's race goal is reached, shows `Session complete` with the goal reason, and waits for tomorrow; Shift+click on the garage goal row toggles it and marks it `stop`.
- Daily time budget: TUNE Daily budget sets a `min/day` cap of measured race typing (free, 30m, 1h, 1h 30m, 2h); reaching it closes the day like the race and XP caps, and the garage budget row lists the minutes left.
- Config export/import carries the daily caps, the daily goal and stop at goal; the diagnostic report has a `daily` block with the day's budget and goal.
- Daily budget card shows a `goal streak` row: the consecutive days that met the daily race goal, the best run and the days met in the saved year (read from the stored day counts; today in progress never breaks it).
- Weekly league card in LOG: shows your league, place, promotion or demotion zone, XP gap, races to the next rank and week end, with `refresh` and `open` buttons; when you are in a team it also shows the team league place and zone (`[TAG] #12 of 30 · safe`), and a `league` row in the garage panel shows your place and zone at a glance. When the league API fails, the script reads both tables on `/leagues` (Players and Teams) while the page is open, takes the tier from the page header, and hides a team row that belongs to an old team tag. The tier rules come from the live bootstrap (`LEAGUES`), with the built-in table as fallback.
- Season tracker: the Season card reads the live season name, end date, reward count and level thresholds from the page bootstrap (`NTGLOBALS` / `NTBOOTSTRAP`), and the account XP saved after each race fills the tier, XP left, pace projection and race estimate without opening `/season`; the empty card already names the live season.
- Daily Challenges window: the site bootstrap can hold today's three challenges plus tomorrow's three; only the first three active challenges drive the panel and the accuracy, nitro, sticker, win and session assists, so tomorrow's goals never change today's race.
- Race error cards: the live race bundle shows "Connection Lost", "Accuracy Too Low", "Race Is Full", "Invalid Session", "You Are Not Logged In", "Cookies Required", "Unable to Join Race", "Race Host Left" and "Invite-Only Race"; the script takes the game's own exit (garage, login page, or a stop with a notice for cookies) and never presses "Try Again" on a dead race.
- Daily-challenge nitro rest: auto nitro rests while a pending daily challenge needs races or wins without nitro, and a pending `nitros` challenge is done first; the challenges header says `· no nitro`, and `CONFIG.challenges.nitroRest` turns the rest off.
- Daily-challenge accuracy assist: while a pending daily challenge asks for races with 96%+ or 98%+ accuracy, the race accuracy goal is raised to that floor; the challenges header says `· acc 98%+`, the card note names the challenge, and `CONFIG.challenges.accuracyAssist` turns it off.
- Daily-challenge win assist: while a pending daily challenge asks for wins or top-3 finishes, the race target moves to the account ceiling; the challenges header says `· win boost` or `· top 3 boost`, the card note names the challenge and the target, and `CONFIG.challenges.winAssist` turns it off.
- Daily-challenge session assist: while a pending session-races challenge needs more races than the session race limit, the effective limit is raised to the challenge goal; the card note, tooltip and limit row say so, and `CONFIG.challenges.sessionAssist` turns it off.
- Reward popup auto-close: when a race earns a season, event, achievement or perk reward, the script presses the card's primary "Next Reward" button until the "Close" button shows, with a human pause between presses; the "Equip ..." button is never pressed, and `CONFIG.rewards.popup` turns it off.
- Achievements live page: the live `/achievements` cards have no data ids; the script keys them by text, clicks the card's own "Claim Prize Now!" button, counts "Completed" cards as claimed, skips Gold "Upgrade Now To Claim" links and claims a Gold member card with "Nitro Gold Member" like any other. The live card classes (`is-claimable`, `is-complete`, `is-claimable-noGold`) set the state first, so a description with words like "still" never marks a ready reward as locked. After a claim it closes the transparent achievement reward card with Close and never presses Equip or Learn More.
- Mystery Box reward log: the live garage reward card ("You Earned $ 1,500!", "1,500 XP!", "2,500 Nitros!" or a car name) is read for the panel's last-claim line, and the API path formats XP too. A car reward shows the car name from the garage bootstrap (`NTGLOBALS.CARS`), the "problem claiming" and "already checked" cards are not counted as claims, and the box row tooltip names the last claim, when it fell and how many claims are recorded. The script waits for the loading card ("Your reward is being delivered") before closing it, so a slow answer is not counted as a claim or left open.
- Daily Challenge Progress card: the real card's "Claim Bonus XP" or "Continue" button is a `div.btn`, not a `<button>`; the script now presses it so the card closes and the bonus is claimed, and `CONFIG.challenges.enabled` turns it off.
- Event car modal: when an event is on and the account is not driving an event car, "Race Now" opens a card with no close button; the script presses "Race Without Event Car" and never "Go to the Shop".
- Site notice cards auto-close: the league update, season and event announcements, season ending, feature unlocked (season content and Daily Challenges), Nitro Math announcement and sale cards are closed with their own X (or a safe "Close" / "OK" button); a button that goes to the shop, the event, the leagues page or nitromath.com is never pressed, and `CONFIG.sitePopups.close` turns it off.
- Friends Race card: the garage "Friends Race" card is closed with its own X only while the queue is armed; "Start a Friends Race", "Invite & Race" and "Join" are never pressed, and a stopped bot leaves the card open for you.
- Qualifying race: a new account's "Start the Race!" card and the "Keep Racing" summary card are pressed for you, so the first race does not need a manual step.
- Cash gift card: when a friend sends cash, the "You've Got Cash" card is claimed with its own "Claim Your Gift" button, and the Mystery Box reader ignores it; `CONFIG.gifts.claim` turns the claim off.
- Cash gift API fallback: while the bot is racing and no gift card is on screen, it calls the same `POST /api/v2/players/receive-cash` endpoint the site calls on the profile, so a gift from a friend is claimed during a long race session; the panel notice names the amount and sender, and `CONFIG.gifts.apiFallback` turns it off.
- Facebook login retired: the auto re-login list only offers Google, ClassLink and Clever, and a saved `facebook` choice falls back to Google.
- In-game DQ card: the "Disqualified! You are already in a game." card is recognized as a DQ modal and leaves through the garage instead of waiting for the watchdog.
- Daily Challenges card: each row shows the full title, the progress and the XP reward from the site bootstrap; the tooltip names the XP still available, and a session challenge that needs more races than the session limit raises the limit while it is pending.
- Desktop alerts cover a session closed by a limit or the daily budget, a completed daily challenge, DQ, site blocks, the AFK guard, a CAPTCHA, a sign-in that needs you, a banned account, a stalled queue and a stuck page.
- Pit Wall Carbon skin by default: deep ink navy, signal orange, one-pixel rules, no gradient and no shadow. Six more skins live in TUNE, RGB included; Alt+T cycles them and Alt+1..7 picks one directly.
- Pit Wall warm-up and timing polish: the Live card shows the real warm-up ramp step and target while the session climbs; the progress bar has five flat sector ticks; mobile heights use `100dvh` with a `100vh` fallback; preset buttons have a focus ring; applying a preset announces it in the polite live region.
- Panel layout: the header keeps the status mark, the today stats stack label over value, the Live card shows a progress line, a live dot and a state color while racing, TUNE section heads stay on top, LOG groups its cards under short headings, and every copy button says `copied` for a moment. Narrow screens stack the race counts in two columns and keep the big numbers whole.

## Run from source

Node.js 22 or newer is required (`engines` in `package.json`).

```bash
npm ci
npm run build
npm run check
```

`npm run build` writes `nitro-wraith.user.js`, `nitro-wraith.meta.js` and `SHA256SUMS.txt`. `npm run check` runs the English and release checks, the unit suite and the live harness; it needs a local Chrome or Chromium. `npm run test:unit` runs only the unit suite, and `npm run test:coverage` enforces the c8 thresholds in `package.json`.

## Repo agent

This repo has one small autonomous agent. It has no LLM and is not a chat bot.
It runs the same loop as the other repos in this project:

1. **Observe**: read the version lines, the package metadata
   (`package_meta`), the lock metadata (`lock_meta`), the docs suites check (`suites_doc`),
   the source module docs (`module_docs`), the build, `SHA256SUMS.txt`, the README release block,
   the changelog format, the docs links (`docs_links`), the script paths
   (`script_paths`), the gitignore guard (`gitignore_guard`), the tool syntax
   checks (`tool_checks`), the test syntax checks (`test_checks`), the docs
   and the research index, the research notes (`research_notes`), the English
   check, the panel map, the archive, the workflow action pins
   (`workflow_pins`), the workflow permissions (`workflow_permissions`), the
   check report (`check_report`), the memory file, the
   unit tests and the unit test manifest (`test_manifest`). The observation
   also carries the time spent on each step. It also checks the panel and
   garage theme tokens (`theme_tokens`).
2. **Decide**: score the real actions with simple rules. The score is
   `base * (0.25 + 0.75 * rate + explore)`, where `rate` blends the learned
   Laplace rate and a recency-weighted rate that fades by age (7 day
   half-life), both shrunk toward 0.5 by the kind confidence, plus a
   recency-weighted rate for that scope weighted by the scope confidence
   and faded by age (`scopeWeight`, 7 day half-life), so an old scope stops
   pulling the score away from the kind history.
   `explore` is a small bonus (0.1) for low-confidence kinds, so untried
   actions get a chance; the bonus also comes back as the kind's last result
   gets old (7 day half-life), so a stale kind is explored again. A known
   kind that has never run in a scope gets a small novelty bonus
   (`scopeExploreBonus`), so it gets one real try there before the kind
   history locks the choice. The bonus fades back in as the last scope
   result gets old (7 day half-life), so a stale scope gets a new try.
3. **Act**: run the best action that is not blocked. When the top action is
   blocked, the agent picks the next allowed one. Actions only fix repo files
   (sync the version lines, fix the package metadata with `fix_package_meta`,
   sync the lock metadata with `sync_lock_meta`, rebuild the bundle, refresh
   checksums, sync the README release block, sync the docs suites table with `fix_suites_doc`,
   sync the source module docs with `fix_module_docs`, fix
   the README truth, fix the agent docs, restore missing ignore patterns with
   `fix_gitignore`, set top-level workflow permissions with
   `fix_workflow_permissions`, add missing tool syntax checks with `add_tool_checks`,
   add missing test syntax checks with `add_test_checks`,
   remove duplicate script steps with `dedupe_scripts`,
   repair or compact the memory, fix a changelog heading
   with `fix_changelog_heading`, sort the changelog with `sort_changelog`,
   refresh the research index, write a missing research note with
   `create_research_note`, add missing unit test files with
   `add_test_files`, write the check report). Nothing is destructive and
   nothing is published. It also syncs the panel and garage theme tokens with
   `sync_theme_tokens`.
4. **Learn**: save every result in `.agent/memory.json`. A win raises the
   action rate, resets its failure streak and clears its block. One recent
   failure in the same scope cuts the score by 10% (`streakFactor`) so
   another action gets a turn before the block, and a win clears the cut.
   A win streak in the same scope adds 5% per win (`winFactor`, capped at
   three wins) so a proven action wins close calls, and a loss clears the
   boost. Both the cut and the boost fade with the age of the last result in
   that scope (7 day half-life, `streakAge`), so an old streak stops moving
   the score. Two failures in a row for the same action and scope block it for a
   6 hour cooldown; each failed retry doubles the cooldown up to 24 hours, a
   success clears the block, and a block also clears when its rule
   stops firing. The scope weight fades with the age of the last scope row
   (`scopeWeight`), so an old scope stops dominating the kind history.
   `status` shows the rate, recent rate, trend, learned
   score rate, confidence, failure streak and win streak for each action
   kind and per-scope confidence.

The same core (`src/agent.js`) runs inside the userscript and shows one line
in the panel (`agent: <last decision> · hit rate NN% (wins/tries) · N blocked`).
The browser copy keeps its memory in `localStorage["nw.agent"]` with the same
schema; it only repairs its own memory and never sends a request.

```sh
node tools/agent-cli.mjs run               # one cycle: observe, decide, act, learn
node tools/agent-cli.mjs run --dry-run     # observe and decide only, no writes
node tools/agent-cli.mjs run --json        # the full cycle report as JSON
node tools/agent-cli.mjs run --full-tests  # include all unit test files in observe
node tools/agent-cli.mjs status            # hit rate, per-kind stats, confidence, blocked list
node tools/agent-cli.mjs reset-memory      # archive memory and start fresh
```

Memory file: `.agent/memory.json` (schema version 1: `stats`, `blocked`,
`history`). Report line example:
`agent: sync the version lines · hit rate 67% (4/6) · 1 blocked`.

## What it does not do

- It does not solve passwords, CAPTCHAs or bans.
- It does not add friends, write team data, change settings or hide that the browser is automated.

Automating Nitro Type can break the site's rules. Use an account you are willing to lose.
