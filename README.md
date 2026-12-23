# NITRO WRAITH

A Tampermonkey userscript that opens Nitro Type races and types at a pace taken from the signed-in account. It races and claims for you, and leaves passwords and CAPTCHAs to you.

[![version](https://img.shields.io/badge/version-8.44.0-5CF2A0?style=flat-square)](https://github.com/ezurinho/nitro-wraith/releases/tag/v8.44.0) · [Changelog](CHANGELOG.md)

<!-- release:start -->
## Current release

**[8.44.0](https://github.com/ezurinho/nitro-wraith/releases/tag/v8.44.0)** · 2026-12-23

- Site notice cards auto-close: the site shows notice cards that cover the garage: the weekly league update ("OK" / "Go to Leagues"), the season announcement ("Let's Go!"), the event announcement ("Join the ... Event!"), the season ending card ("Upgrade to Keep ... Items!" link to the store), the "Feature Unlocked: Season Content" card ("View Season Content" / "Close"), the holiday gold sale ("Unlock Nitro Gold"), the limited-time sale ("Upgrade to Gold!"), bundle offers and gift subscription cards. Some of those buttons go to `/store/gold`, `/event`, `/leagues` or `/season`, so pressing them would pull the queue off the garage. New pure helpers `siteNoticeKind`, `siteNoticeCloseButton` and `siteNoticePick` in `src/36-queue-policy.js` name the card from the live classes or its text and choose the site's own `.modal-close` X first, then a safe dismiss label ("Close", "OK", "Let's Go!", "Start Enjoying Nitro Gold!"); a link to another page, a purchase button or a navigation button is never used. `closeSiteNotice` in `src/30-profile.js` presses that control with a human pause, runs in the queue tick after the Mystery Box and in the race frame heartbeat, and has a debug hook `window.__ntaDebug.siteNotice`; `CONFIG.sitePopups.close` turns it off.
- Tests: `tests/unit/site-notice.test.js` (8 checks: league update with X and without X, season and event announcements, season ending store link, sale cards, feature unlocked season card, handled cards and junk, shipped wiring and version markers); the live harness checks that the league update card closes with its own X (never "Go to Leagues") and that the gold sale card closes with its own X (never "Unlock Nitro Gold").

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
- Daily-challenge nitro rest: auto nitro rests while a pending daily challenge needs races or wins without nitro, and a pending `nitros` challenge is done first; the challenges header says `· no nitro`, and `CONFIG.challenges.nitroRest` turns the rest off.
- Daily-challenge accuracy assist: while a pending daily challenge asks for races with 96%+ or 98%+ accuracy, the race accuracy goal is raised to that floor; the challenges header says `· acc 98%+`, the card note names the challenge, and `CONFIG.challenges.accuracyAssist` turns it off.
- Daily-challenge win assist: while a pending daily challenge asks for wins or top-3 finishes, the race target moves to the account ceiling; the challenges header says `· win boost` or `· top 3 boost`, the card note names the challenge and the target, and `CONFIG.challenges.winAssist` turns it off.
- Daily-challenge session assist: while a pending session-races challenge needs more races than the session race limit, the effective limit is raised to the challenge goal; the card note, tooltip and limit row say so, and `CONFIG.challenges.sessionAssist` turns it off.
- Reward popup auto-close: when a race earns a season, event, achievement or perk reward, the script presses the card's primary "Next Reward" button until the "Close" button shows, with a human pause between presses; the "Equip ..." button is never pressed, and `CONFIG.rewards.popup` turns it off.
- Daily Challenge Progress card: the real card's "Claim Bonus XP" or "Continue" button is a `div.btn`, not a `<button>`; the script now presses it so the card closes and the bonus is claimed, and `CONFIG.challenges.enabled` turns it off.
- Event car modal: when an event is on and the account is not driving an event car, "Race Now" opens a card with no close button; the script presses "Race Without Event Car" and never "Go to the Shop".
- Site notice cards auto-close: the league update, season and event announcements, season ending, feature unlocked and sale cards are closed with their own X (or a safe "Close" / "OK" button); a button that goes to the shop, the event or the leagues page is never pressed, and `CONFIG.sitePopups.close` turns it off.
- Facebook login retired: the auto re-login list only offers Google, ClassLink and Clever, and a saved `facebook` choice falls back to Google.
- In-game DQ card: the "Disqualified! You are already in a game." card is recognized as a DQ modal and leaves through the garage instead of waiting for the watchdog.
- Daily Challenges card: each row shows the full title, the progress and the XP reward from the site bootstrap; the tooltip names the XP still available, and a session challenge that needs more races than the session limit raises the limit while it is pending.
- Desktop alerts cover a session closed by a limit or the daily budget, a completed daily challenge, DQ, site blocks and the AFK guard.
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
