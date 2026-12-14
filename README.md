# NITRO WRAITH

A Tampermonkey userscript that opens Nitro Type races and types at a pace taken from the signed-in account. It races and claims for you, and leaves passwords and CAPTCHAs to you.

[![version](https://img.shields.io/badge/version-8.14.283-5CF2A0?style=flat-square)](https://github.com/ezurinho/nitro-wraith/releases/tag/v8.14.283) · [Changelog](CHANGELOG.md)

<!-- release:start -->
## Current release

**[8.14.283](https://github.com/ezurinho/nitro-wraith/releases/tag/v8.14.283)** · 2026-12-14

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
- Human accuracy band, pauses and a typing rhythm with spread.
- Race count per local day, seven-day count, day streak and a flat setup strip with history and CSV export.
- Paper skin by default: warm white, one-pixel rules, no gradient and no shadow.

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
