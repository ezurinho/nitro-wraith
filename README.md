# NITRO WRAITH

NITRO WRAITH is a Tampermonkey userscript for people who want Nitro Type races opened and typed at a pace taken from the signed-in account.

[![version](https://img.shields.io/badge/version-8.14.278-5CF2A0?style=flat-square)](https://github.com/ezurinho/nitro-wraith/releases/tag/v8.14.278) · [Changelog](CHANGELOG.md)

<!-- release:start -->
## Current release

**[8.14.278](https://github.com/ezurinho/nitro-wraith/releases/tag/v8.14.278)** · 2026-12-14

- Replace the race sentence on Live with three equal cells: today, 7 days and streak.
- Add a flat daily goal bar under the race counts. It shows races/goal, the races left and a reached state. It stays hidden when the goal is off.
- Keep the three counts on tabular figures and the labels short, so the strip fits at 300 px.
- Add the goal percent to the pure goal rule and test it. The live harness checks 7/20 and the reached state.
- Update the docs capture from 8.14.275 to 8.14.278.
- Dock the panel in a 338 px right rail at 900 px and wider. The site content reflows left. The panel no longer covers the race, the race number or Race Now at 1920, 1366 or 360 px.
- Start the race panel folded under 1500 px and the garage panel folded under 600 px. At 360 px the bar is 49 px high and the page keeps 64 px clear at the bottom.
- Keep the race number in the header in every state; it reads `#0` at idle and never hides.
- Add three Chromium captures and `npm run test:fit`, which fails on any overlap at the three widths.

[Full changelog](CHANGELOG.md)
<!-- release:end -->

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/).
2. Open [nitro-wraith.user.js](https://github.com/ezurinho/nitro-wraith/releases/latest/download/nitro-wraith.user.js) and confirm the install.
3. Open Nitro Type and sign in. The panel docks in a right rail. At 1500 px and narrower the race panel starts folded; at 600 px and narrower the garage panel starts folded.

The release carries only `nitro-wraith.user.js`, `nitro-wraith.meta.js` and `SHA256SUMS.txt`. There is no `.exe` to install: Tampermonkey updates the script from the meta file. Verify the files with `SHA256SUMS.txt` before you install them.

## Updates

The panel reads the `@version` line from the published meta file, compares it with the running build and never changes a file by itself.

- A glanceable **update vX.Y.Z** badge appears in the panel and the garage as soon as a newer meta is found. The check runs at mount, every 5 minutes and when you return to the tab; the last result is cached in `localStorage`.
- The badge click opens the release asset. If the release CDN failed, the same click opens the Gist mirror, so the button never points at a dead endpoint.
- With auto-install on, a newer build shows a 12 second countdown that only runs while no race is typing and the tab is visible. **Cancel** stops it; the badge stays clickable. With auto-install off, nothing opens without a click.
- The **Updates** card shows the current version, the latest version, the source (`github` or `gist`) and the last error. A failed check keeps the previous tag, logs once and retries in 5 minutes.
- Tampermonkey's own update check reads `@updateURL`; both paths land on the same install page.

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

The first screen shows five whole numbers: live WPM, the account average, the target, the pace band and accuracy. After a few seconds of typing, the line under them also shows the spread of recent WPM samples (`±N wpm`): a smaller number means the last seconds held one pace. Three cells count measured races: today, the last seven days and the day streak. A disqualification is recorded separately and is not counted. The count is saved per local day, survives a reload and reads the same in every tab; it starts again at local midnight.

When the garage has a daily race goal, Live shows a flat bar under the counts: `7/20 races` and `13 to go today`. The bar fills as the day moves, and it says `goal reached today` at the goal. A goal that is off hides the bar, so the first screen stays quiet.

The default skin is Paper: a warm white card with dark ink, no glow and no gradient. TUNE keeps the other skins. The target is taken from the account average toward the account top, and it never goes below the average, even when the top is close.

The live number sits on a solid card. Its text uses the theme ink and a bold weight, so it stays readable over the race page.

The header carries the race number (`#N`) next to the title. It stays there when the panel is folded, so the number is never behind the fold. The Live view repeats it in the five-fact row. The badge is never hidden: at idle it reads `#0`.

## Site fit

The panel reserves a 338 px rail on the right at 900 px and wider. The site content reflows into the space that is left. Under 1500 px the race panel starts folded; under 600 px the garage panel starts folded, so only a 49 px header sits over the page. The page keeps 64 px clear at the bottom.

| 1920x1080 | 1366x768 | 360x800 |
|---|---|---|
| ![panel at 1920](docs/screenshots/site-1920x1080.png) | ![panel at 1366](docs/screenshots/site-1366x768.png) | ![panel at 360](docs/screenshots/site-360x800.png) |

The fit test loads the real userscript in Chromium at the three widths and fails if the panel overlaps the race card, the race number or Race Now. Run `npm run test:fit`.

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
