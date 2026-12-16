# NITRO WRAITH

A Tampermonkey userscript that opens Nitro Type races and types at a pace taken from the signed-in account. It races and claims for you, and leaves passwords and CAPTCHAs to you.

[![version](https://img.shields.io/badge/version-8.14.302-5CF2A0?style=flat-square)](https://github.com/ezurinho/nitro-wraith/releases/tag/v8.14.302) · [Changelog](CHANGELOG.md)

<!-- release:start -->
## Current release

**[8.14.302](https://github.com/ezurinho/nitro-wraith/releases/tag/v8.14.302)** · 2026-12-16

- LOG Last 10 races card adds a compare window selector (`3`, `5`, `10`) beside the `last races vs average` header. The choice is saved in `autoTyperCompareWindow` and restored on reload; the default stays 5 and the comparison still never lets the recent window outnumber the earlier baseline.
- The comparison block now has two export buttons: `json` keeps `nitrotype-compare-YYYYMMDD.json` and `csv` downloads `nitrotype-compare-YYYYMMDD.csv` with a 21-column header and one row per recent race carrying the baseline, recent and delta aggregates plus that race's WPM, accuracy, misses and deltas. Both exports follow the saved compare window.
- LOG adds a saved `race goal` row: enter a WPM target from 1 to 300 (`autoTyperRaceGoal`), empty clears it. The line reads `goal 100 wpm · 3/4 hit · best 110 · last met` (or `last 95` when the newest race missed); hits count every measured race at or above the goal and rows without a real WPM stay out. It stays available before there are two races to compare.
- Add `tests/unit/history-goals.test.js` (7 checks: window validation, goal math and tones, invalid/empty goals, CSV header/rows/quoting, shipped wiring) and live harness checks for the window buttons, CSV download and goal input; research notes in `docs/ROUND67.md` and manual steps in `docs/VERIFY.md` Round 72.

[Full changelog](CHANGELOG.md)
<!-- release:end -->

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/).
2. Open [nitro-wraith.user.js](https://github.com/ezurinho/nitro-wraith/releases/latest/download/nitro-wraith.user.js) and confirm the install.
3. Open Nitro Type and sign in. The panel is a 356 px card on the right.

The release carries `nitro-wraith.user.js`, `nitro-wraith.meta.js` and `SHA256SUMS.txt`. There is no `.exe`. Check the files against `SHA256SUMS.txt` before you install them.

## Use

Press Start and leave the tab open. The panel shows live WPM and accuracy, today and the last seven days. With auto-install on, a newer build shows a 12 second countdown that only runs when no race is typing. The Mystery Box and daily challenges are claimed for you. The footer says `made by ezur`, and the panel fits at 360 px.

## Features

- Pace taken from the account average and top, with a hard cap.
- Human accuracy band, pauses and a typing rhythm with spread; a TUNE switch turns the natural pauses off for a flat cadence at the same target.
- Active days beside the active hours window: a seven-day picker limits racing to the chosen weekdays; the hours gate names the next opening.
- Day off in the Active hours card: one click skips today's window without editing the weekly days, saved in `autoTyperDayOff`, cleared by itself at midnight; the hours gate names the next opening.
- Alt+P pauses or resumes from the keyboard, the same as the footer button (inside a race the pause lifts by itself before the inactivity DQ).
- Alt+W cycles the pace profile (soft -> balanced -> fast) and saves it, the same ring as the TUNE chip; the top window forwards it to the race frame.
- Race count per local day, seven-day count, day streak and a flat setup strip with history: the Last 10 races card shows accuracy, WPM, place, XP and gap per row plus a last-race line with duration and misses; up to 50 races stay saved and CSV/JSON export carries every session, day and race. The `last races vs average` block compares the newest 3, 5 or 10 measured races with the earlier baseline (saved window, JSON and CSV export), and a saved `race goal` row tracks hits, best and whether the newest race met a 1-300 WPM target.
- Alt+Shift+T cycles the RGB hue speed (0.5x -> 1x -> 2x) and saves it; the TUNE speed buttons follow.
- Live race strip in the Live card: current word with the typed letters and the next seven words, read from the site typing component without touching it.
- Last session recap after a stop or limit: races, average WPM, accuracy, XP, best race, time and a `copy recap` button.
- TUNE dry run: simulates local sample text with the real pacer and accuracy schedule; it never opens a race or changes the session.
- Today goal note shows the races left and an estimate in minutes from the measured race cycle.
- Stop at daily goal: an opt-in TUNE switch closes the day when today's race goal is reached, shows `Session complete` with the goal reason, and waits for tomorrow; Shift+click on the garage goal row toggles it and marks it `stop`.
- Daily time budget: TUNE Daily budget sets a `min/day` cap of measured race typing (free, 30m, 1h, 1h 30m, 2h); reaching it closes the day like the race and XP caps, and the garage budget row lists the minutes left.
- Config export/import carries the daily caps, the daily goal and stop at goal; the diagnostic report has a `daily` block with the day's budget and goal.
- Daily budget card shows a `goal streak` row: the consecutive days that met the daily race goal, the best run and the days met in the saved year (read from the stored day counts; today in progress never breaks it).
- Desktop alerts cover a session closed by a limit or the daily budget as well as DQ, site blocks and the AFK guard.
- Carbon skin by default: dark, one-pixel rules, no gradient and no shadow. Six more skins live in TUNE, RGB included; Alt+T cycles them and Alt+1..7 picks one directly.

## Run from source

```bash
npm ci
npm run build
npm run check
```

`npm run build` writes `nitro-wraith.user.js`. `npm run check` runs the English and release checks, the unit suite and the live harness; it needs a local Chrome or Chromium. `npm run test:unit` runs only the unit suite.

## What it does not do

- It does not solve passwords, CAPTCHAs or bans.
- It does not add friends, write team data, change settings or hide that the browser is automated.

Automating Nitro Type can break the site's rules. Use an account you are willing to lose.
