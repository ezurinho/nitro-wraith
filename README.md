# NITRO WRAITH

A Tampermonkey userscript that opens Nitro Type races and types at a pace taken from the signed-in account. It races and claims for you, and leaves passwords and CAPTCHAs to you.

[![version](https://img.shields.io/badge/version-8.14.284-5CF2A0?style=flat-square)](https://github.com/ezurinho/nitro-wraith/releases/tag/v8.14.284) · [Changelog](CHANGELOG.md)

<!-- release:start -->
## Current release

**[8.14.284](https://github.com/ezurinho/nitro-wraith/releases/tag/v8.14.284)** · 2026-12-14

- Refresh the baselines for the dark garage.
- Cut the README to the short form.
- Keep the gallery order and reach paper last.
- Keep the source of an equal notice.
- Record the source of the last read next to the download source.
- Name the gist when the fallback produced the kept version.
- Refresh the Windows visual baselines for the target run.
- Start in the dark theme.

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
