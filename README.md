# NITRO WRAITH

NITRO WRAITH is a Tampermonkey userscript for people who want Nitro Type races opened and typed at a pace taken from the signed-in account.

[![version](https://img.shields.io/badge/version-8.14.194-5CF2A0?style=flat-square)](https://github.com/ezurinho/nitro-wraith/releases/tag/v8.14.194) · [Changelog](CHANGELOG.md)

<!-- release:start -->
## Current release

**[8.14.194](https://github.com/ezurinho/nitro-wraith/releases/tag/v8.14.194)** · 2026-12-08

- Show a rejected read before the first good account read.
- Keep the panel map in step with the panel.
- Reject a collapsed account read and a top under the average.

[Full changelog](CHANGELOG.md)
<!-- release:end -->

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/).
2. Open [nitro-wraith.user.js](https://github.com/ezurinho/nitro-wraith/releases/latest/download/nitro-wraith.user.js) and confirm the install.
3. Open Nitro Type and sign in. The race panel appears in the bottom-left; the garage queue appears in the bottom-right.

The optional `NITRO-WRAITH-Launcher.exe` writes the current userscript to `%LOCALAPPDATA%\Nitro Wraith`, opens the install page and then opens Nitro Type. It does not install anything silently. The release also carries `nitro-wraith.meta.js` and `SHA256SUMS.txt`; verify the files before running them. The launcher is unsigned, so SmartScreen may warn.

## Run from source

```bash
npm ci
npm run build
npm run check
```

`npm run build` writes `nitro-wraith.user.js`. `npm run check` runs the English and release checks, the unit suite and the live browser harness; it needs a local Chrome or Chromium. `npm run test:unit` runs only the unit suite.

## Remove it

Remove the userscript in Tampermonkey, then delete `%LOCALAPPDATA%\Nitro Wraith` if you used the launcher. Userscript settings stay in the site's local storage; clear site data for the site if you want those gone too.

## What it does

- Opens the next race after a short delay and returns to the garage after a disqualification instead of pressing Try Again.
- Types inside a WPM and accuracy range built from the signed-in account. The site's own race numbers are the source; the engine estimate is kept as a comparison and used only when the site read fails.
- Claims the Mystery Box, closes daily challenges, sends one sticker per race while stickers are on, and renews the session when the site asks; passwords and CAPTCHAs stay manual.

## What it does not do

- It does not solve passwords, CAPTCHAs or bans, and it does not promise that an account will avoid them.
- It does not add or remove friends, write team data or change account settings.
- It does not run without Tampermonkey, and it does not hide that the browser is automated.

Automating Nitro Type can break the site's rules. Use an account you are willing to lose.
