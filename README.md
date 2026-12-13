# NITRO WRAITH

NITRO WRAITH is a Tampermonkey userscript for people who want Nitro Type races opened and typed at a pace taken from the signed-in account.

[![version](https://img.shields.io/badge/version-8.14.276-5CF2A0?style=flat-square)](https://github.com/ezurinho/nitro-wraith/releases/tag/v8.14.276) · [Changelog](CHANGELOG.md)

<!-- release:start -->
## Current release

**[8.14.276](https://github.com/ezurinho/nitro-wraith/releases/tag/v8.14.276)** · 2026-12-13

- Keep the race panel light in every race state: waiting, paused, stopped and folded. One `data-race` marker replaces the typing-state selectors, so the card cannot turn black before the first key or after a stop.
- Keep the garage paper skin light: header, controls, rows and grip no longer use dark fills. A light theme now reads as a light card on every page.
- Add a last-ten form strip to Live: one flat bar per saved race, a dashed target line and a count of races on target. A race without a saved WPM stays a gap.
- Wait for the claim button with a MutationObserver. Press one button node once, retry after the retry window, and read millisecond cooldowns as milliseconds.
- Add panel and claim rows to Check my setup. The target stays 196 on a 230 WPM account and the ceiling stays 199.92.
- Test the race skin in every state, the garage paper skin, the form strip geometry and the new setup rows.

[Full changelog](CHANGELOG.md)
<!-- release:end -->

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/).
2. Open [nitro-wraith.user.js](https://github.com/ezurinho/nitro-wraith/releases/latest/download/nitro-wraith.user.js) and confirm the install.
3. Open Nitro Type and sign in. The race panel appears in the bottom-left; the garage queue appears in the bottom-right.

The release carries only `nitro-wraith.user.js`, `nitro-wraith.meta.js` and `SHA256SUMS.txt`. There is no `.exe` to install: Tampermonkey updates the script from the meta file. Verify the files with `SHA256SUMS.txt` before you install them.

To check the light race panel, the Mystery Box claim and the pace trace, read [docs/VERIFY.md](docs/VERIFY.md).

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

The first screen shows five whole numbers: live WPM, the account average, the target, the pace band and accuracy. After a few seconds of typing, the line under them also shows the spread of recent WPM samples (`±N wpm`): a smaller number means the last seconds held one pace. Further down, one line counts measured races: today and the last seven days. A disqualification is recorded separately and is not counted. The count is saved per local day, survives a reload and reads the same in every tab; it starts again at local midnight.

The default skin is Paper: a warm white card with dark ink, no glow and no gradient. TUNE keeps the other skins. The target is taken from the account average toward the account top, and it never goes below the average, even when the top is close.

The live number sits on a solid card. Its text uses the theme ink and a bold weight, so it stays readable over the race page.

The header carries the race number (`#N`) next to the title. It stays there when the panel is folded, so the number is never behind the fold. The Live view repeats it in the five-fact row.

TUNE has an Auto sticker switch and a key from 1 to 8. When both are on, one sticker key is pressed during the countdown. It goes before GO and only once per race. If no sticker is equipped, it does nothing.

## What it does

- Opens the next race after a short delay and returns to the garage after a disqualification instead of pressing Try Again.
- Types inside a WPM and accuracy range built from the signed-in account. The site's own race numbers are the source; the engine estimate is kept as a comparison and used only when the site read fails.
- Claims the Mystery Box, closes daily challenges and renews the session when the site asks. Passwords and CAPTCHAs stay manual.
- Sends one sticker per race. With Auto sticker on, the chosen key goes during the countdown, before GO.

## What it does not do

- It does not solve passwords, CAPTCHAs or bans, and it does not promise that an account will avoid them.
- It does not add or remove friends, write team data or change account settings.
- It does not run without Tampermonkey, and it does not hide that the browser is automated.

Automating Nitro Type can break the site's rules. Use an account you are willing to lose.

Releases before round 47 were published by GitHub Actions. From round 47, ezurinho publishes each release.
