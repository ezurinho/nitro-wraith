# NITRO WRAITH

NITRO WRAITH is a Tampermonkey userscript for people who want Nitro Type races opened and typed at a pace taken from the signed-in account.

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
3. Open Nitro Type and sign in. The panel is a 356 px card on the right. At 1500 px and narrower the race panel starts folded. On the real site the garage panel also starts folded under 1500 px.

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

The first screen shows two large numbers: the site WPM and accuracy. When the site does not print a live HUD, the WPM cell shows today's average and says `today avg`; it does not claim to be the live reading. Three cells count measured races: today, the last seven days and the day streak. A disqualification is recorded separately and is not counted. The count is saved per local day, survives a reload and reads the same in every tab; it starts again at local midnight. The garage panel is 356 px wide with 13 px labels. Its two-number strip shows the live WPM or today's average and the races counted today; the footer says `made by ezur`.

When the garage has a daily race goal, Live shows a flat bar under the counts: `7/20 races` and `13 to go today`. The bar fills as the day moves, and it says `goal reached today` at the goal. A goal that is off hides the bar, so the first screen stays quiet.

The panel has a flat setup strip under the chips. It shows the setup score and the first failed fact in text. Press it to run Check my setup. The Health center repeats the score and names the first failed fact. The garage has a setup row with the same score. The strip and the row hide when the panel is folded, so the 360 px header stays 93 px.

The default skin is Paper: a warm white card with dark ink, no glow and no gradient. TUNE keeps the other skins. The target is taken from the account average toward the account top, and it never goes below the average, even when the top is close.

The live number sits on a solid card. Its text uses the theme ink and a bold weight, so it stays readable over the race page.

The header carries the race number (`#N`) next to the title. It stays there when the panel is folded, so the number is never behind the fold. The Live view repeats it in the five-fact row. The badge is never hidden: at idle it reads `#0`.

## Site fit

The panel is 356 px wide and sits in the right margin, after the race track. Under 1500 px the race panel starts folded; on the real site the garage panel also starts folded under 1500 px. At 360 px only a 93 px header remains at the bottom. The page has no horizontal scroll.

| 1920x1080 | 1366x768 | 360x800 |
|---|---|---|
| ![panel at 1920](docs/screenshots/site-1920x1080.png) | ![panel at 1366](docs/screenshots/site-1366x768.png) | ![panel at 360](docs/screenshots/site-360x800.png) |

The screenshots above are real Chromium captures of `nitrotype.com/race` at the three widths. The race panel and the race number stay clear of the race area and the page has no horizontal scroll. The automated `npm run test:fit` uses a local fixture because Cloudflare blocks CI; it checks the same geometry. `node tests/live/real-site-capture.js` repeats the real capture and fails on an overlap, a hidden race badge or horizontal scroll. The garage capture is [garage-real-1920x1080.png](docs/screenshots/garage-real-1920x1080.png).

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
