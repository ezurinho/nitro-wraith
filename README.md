# NITRO WRAITH

A Tampermonkey userscript that opens Nitro Type races and types at a pace taken from the signed-in account. It races and claims for you, and leaves passwords and CAPTCHAs to you.

[![version](https://img.shields.io/badge/version-8.14.289-5CF2A0?style=flat-square)](https://github.com/ezurinho/nitro-wraith/releases/tag/v8.14.289) · [Changelog](CHANGELOG.md)

<!-- release:start -->
## Current release

**[8.14.289](https://github.com/ezurinho/nitro-wraith/releases/tag/v8.14.289)** · 2026-12-15

- Alt+1..7 picks a panel skin directly by its TUNE grid place (1 carbon, 2 aurora, 3 sunset, 4 ice, 5 violet, 6 rgb, 7 paper). Alt+T still cycles. The README now says the true default: carbon dark, not paper.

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
