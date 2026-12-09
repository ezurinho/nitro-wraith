# NITRO WRAITH

NITRO WRAITH is a Tampermonkey userscript for people who want Nitro Type races opened and typed at a pace taken from the signed-in account.

[![version](https://img.shields.io/badge/version-8.14.211-5CF2A0?style=flat-square)](https://github.com/ezurinho/nitro-wraith/releases/tag/v8.14.211) · [Changelog](CHANGELOG.md)

<!-- release:start -->
## Current release

**[8.14.211](https://github.com/ezurinho/nitro-wraith/releases/tag/v8.14.211)** · 2026-12-09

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

[Full changelog](CHANGELOG.md)
<!-- release:end -->

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/).
2. Open [nitro-wraith.user.js](https://github.com/ezurinho/nitro-wraith/releases/latest/download/nitro-wraith.user.js) and confirm the install.
3. Open Nitro Type and sign in. The race panel appears in the bottom-left; the garage queue appears in the bottom-right.

The optional `NITRO-WRAITH-Launcher.exe` writes the current userscript to `%LOCALAPPDATA%\Nitro Wraith`, opens the install page and then opens Nitro Type. It does not install anything silently. The release also carries `nitro-wraith.meta.js` and `SHA256SUMS.txt`; verify the files before running them. The launcher is unsigned, so SmartScreen may warn.

### Launcher options

The launcher accepts these flags:

- `--no-open` writes the userscript and exits without opening a dialog or browser.
- `--status-file PATH` writes a JSON status report to `PATH`.

```bat
NITRO-WRAITH-Launcher.exe --no-open --status-file %TEMP%\nitro-wraith.json
```

## Run from source

```bash
npm ci
npm run build
npm run check
```

`npm run build` writes `nitro-wraith.user.js`. `npm run check` runs the English and release checks, the unit suite and the live browser harness; it needs a local Chrome or Chromium. `npm run test:unit` runs only the unit suite.

## Remove it

Remove the userscript in Tampermonkey, then delete `%LOCALAPPDATA%\Nitro Wraith` if you used the launcher. Userscript settings stay in the site's local storage; clear site data for the site if you want those gone too.

## Panel

The first screen shows five whole numbers: live WPM, the account average, the target, the pace band and accuracy. Under them, one line counts measured races: today and the last seven days. A disqualification is recorded separately and is not counted. The count is saved per local day, survives a reload and reads the same in every tab; it starts again at local midnight.

The default skin is Paper: a warm white card with dark ink, no glow and no gradient. TUNE keeps the other skins. The target is taken from the account average toward the account top, and it never goes below the average, even when the top is close.

## What it does

- Opens the next race after a short delay and returns to the garage after a disqualification instead of pressing Try Again.
- Types inside a WPM and accuracy range built from the signed-in account. The site's own race numbers are the source; the engine estimate is kept as a comparison and used only when the site read fails.
- Claims the Mystery Box, closes daily challenges, sends one sticker per race while stickers are on, and renews the session when the site asks; passwords and CAPTCHAs stay manual.

## What it does not do

- It does not solve passwords, CAPTCHAs or bans, and it does not promise that an account will avoid them.
- It does not add or remove friends, write team data or change account settings.
- It does not run without Tampermonkey, and it does not hide that the browser is automated.

Automating Nitro Type can break the site's rules. Use an account you are willing to lose.
