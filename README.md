# NITRO WRAITH

A Tampermonkey userscript that opens Nitro Type races and types at a pace taken from the signed-in account. It races and claims for you, and leaves passwords and CAPTCHAs to you.

[![version](https://img.shields.io/badge/version-8.39.0-5CF2A0?style=flat-square)](https://github.com/ezurinho/nitro-wraith/releases/tag/v8.39.0) · [Changelog](CHANGELOG.md)

<!-- release:start -->
## Current release

**[8.39.0](https://github.com/ezurinho/nitro-wraith/releases/tag/v8.39.0)** · 2026-12-22

- Full cycle integration test: `tests/unit/cycle-integration.test.js` loads the real config, history, results, CSV and chart fragments in one scope and runs the whole race cycle. A race is recorded, the server result packet fills its row and the day summary once, a repeated or late packet never lands on another race, the server watcher feeds the same row, and the saved history, day summary, CSV, JSON, report and chart read the same races (5 checks).
- Achievements claim button for link ids: `achievementIdFromNode` in `src/37-achievements.js` is now shared by the page scan and `achievementsScanButton` in `src/90-queue.js`, so a card whose id only lives in its claim link (`/claim/id/123`) is found and clicked like a card with a data attribute. `achWaitForClaim` returns false for an empty id instead of matching an unnamed row. Tests in `tests/unit/ach-full-auto.test.js` (2 new checks).
- Repository size: old visual baseline PNGs and old theme montages were removed from the git history. The current files, every release tag's userscript, meta and checksum list, the release assets and the auto-update URLs are unchanged.

[Full changelog](CHANGELOG.md)
<!-- release:end -->

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/).
2. Open [nitro-wraith.user.js](https://github.com/ezurinho/nitro-wraith/releases/latest/download/nitro-wraith.user.js) and confirm the install.
3. Open Nitro Type and sign in. The panel is a 356 px card on the right.

The release carries `nitro-wraith.user.js`, `nitro-wraith.meta.js` and `SHA256SUMS.txt`. There is no `.exe`. Check the files against `SHA256SUMS.txt` before you install them.

## Auto-update

The script checks the latest GitHub release every 5 minutes, when the tab comes back and when the connection returns. A newer build is downloaded from the release tag, its SHA-256 is checked against the release digest (or `SHA256SUMS.txt`), and only a matching file is handed to the installer. A missing checksum, a mismatch or a wrong version stops the update and keeps the current copy.

The header also has `@updateURL` and `@downloadURL`, so Tampermonkey can update the script by itself. In Tampermonkey settings, set the check interval and turn on simple script updates to keep it silent.

## Use

Press Start and leave the tab open. The panel shows live WPM and accuracy, today and the last seven days. With auto-install on, a newer build shows a 12 second countdown that only runs when no race is typing; the file is checked against its SHA-256 first. The Mystery Box and daily challenges are claimed for you. The footer says `made by ezur`, and the panel fits at 360 px.

## Features

- Verified auto-update: the latest GitHub release is checked every 5 minutes; the tag-pinned userscript must match its SHA-256 and version before the installer opens, and a bad file is refused.
- Pace taken from the account average and top, with a hard cap.
- Human accuracy band, pauses and a typing rhythm with spread; a TUNE switch turns the natural pauses off for a flat cadence at the same target.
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
- Weekly league card in LOG: shows your league, place, promotion or demotion zone, XP gap, races to the next rank and week end, with `refresh` and `open` buttons; a `league` row in the garage panel shows your place and zone at a glance.
- Daily-challenge nitro rest: auto nitro rests while a pending daily challenge needs races or wins without nitro, and a pending `nitros` challenge is done first; the challenges header says `· no nitro`, and TUNE can turn the rest off.
- Desktop alerts cover a session closed by a limit or the daily budget as well as DQ, site blocks and the AFK guard.
- Carbon skin by default: dark, one-pixel rules, no gradient and no shadow. Six more skins live in TUNE, RGB included; Alt+T cycles them and Alt+1..7 picks one directly.
- Panel layout: the header keeps the status mark, the today stats stack label over value, the Live card shows a progress line, a live dot and a state color while racing, TUNE section heads stay on top, LOG groups its cards under short headings, and every copy button says `copied` for a moment. Narrow screens stack the race counts in two columns and keep the big numbers whole.

## Run from source

Node.js 22 or newer is required (`engines` in `package.json`).

```bash
npm ci
npm run build
npm run check
```

`npm run build` writes `nitro-wraith.user.js`, `nitro-wraith.meta.js` and `SHA256SUMS.txt`. `npm run check` runs the English and release checks, the unit suite and the live harness; it needs a local Chrome or Chromium. `npm run test:unit` runs only the unit suite, and `npm run test:coverage` enforces the c8 thresholds in `package.json`.

## What it does not do

- It does not solve passwords, CAPTCHAs or bans.
- It does not add friends, write team data, change settings or hide that the browser is automated.

Automating Nitro Type can break the site's rules. Use an account you are willing to lose.
