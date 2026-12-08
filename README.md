<div align="center">
  <img src="assets/hero.png" width="100%" alt="NITRO WRAITH">
</div>

<p align="center">
  <img src="assets/logo.svg" width="58" alt="">
</p>

<h1 align="center">NITRO WRAITH</h1>

<p align="center">
  <strong>Nitro Type, at your pace.</strong><br>
  A Tampermonkey userscript that queues races, types at a pace based on your own
  stats, and pauses when something needs a human.
</p>

<p align="center">
  <a href="https://github.com/ezurinho/nitro-wraith/releases/latest/download/nitro-wraith.user.js"><img src="https://img.shields.io/badge/install-userscript-5CF2A0?style=flat-square&labelColor=0B1711" alt="Install NITRO WRAITH"></a>
  <a href="https://greasyfork.org/en/scripts/607114-nitro-wraith"><img src="https://img.shields.io/badge/Greasy%20Fork-install-67B7DC?style=flat-square&labelColor=0B1711" alt="Install NITRO WRAITH from Greasy Fork"></a>
  <a href="https://github.com/ezurinho/nitro-wraith/releases/latest"><img src="https://img.shields.io/github/v/release/ezurinho/nitro-wraith?style=flat-square&label=release&labelColor=0B1711&color=62E2D0" alt="Latest release"></a>
  <a href="https://github.com/ezurinho/nitro-wraith/actions/workflows/check.yml"><img src="https://github.com/ezurinho/nitro-wraith/actions/workflows/check.yml/badge.svg?branch=main" alt="check"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-FFC66D?style=flat-square&labelColor=0B1711" alt="MIT license"></a>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-8.14.181-5CF2A0?style=flat-square&labelColor=0B1711" alt="version"></a>
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#controls">Controls</a> ·
  <a href="#safety">Safety</a> ·
  <a href="#development">Development</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

> One account. No passwords, no CAPTCHAs, no friend or team writes. One chat
> sticker per race, only while stickers are on.

NITRO WRAITH opens the next race, types inside a range built from your account
stats, and shows why it is waiting.

<!-- release:start -->
## Current release

**[8.14.181](https://github.com/ezurinho/nitro-wraith/releases/tag/v8.14.181)** · 2026-12-08

- Catch every Spanish leftover and keep the manual preference intact.
- Finish the English cleanup and honor a manual WPM exactly.

[Full changelog](CHANGELOG.md)
<!-- release:end -->

## What it does

| Area | Behaviour |
| --- | --- |
| **Race loop** | Opens the next race after a short human delay. After a DQ it returns to the garage instead of pressing Try Again. |
| **Typing** | Builds a WPM range from the account that is signed in, under an account-derived ceiling (120 WPM fallback, up to 300). The session target is the higher of 85% of the account top and 65% of the gap from average to top: 130/230 targets 196 and 45/62 targets 57. Each session starts near the average, climbs to that target over its first five races, then holds it with human jitter, short dips and occasional slower races. Accuracy is a band from the account average and its recent races, not a fixed 97, and stays at 96% or above. The panel shows `avg · target · top` together. |
| **Rewards** | Claims the Mystery Box, closes daily challenges and sends one sticker in every race when stickers are on. |
| **Session care** | Renews the session when needed. Passwords and CAPTCHAs stay manual. |
| **Limits** | Session races, time, XP, active hours and daily race/XP budgets. |
| **Social** | Read-only Friends and Team counters. |

## The panel

<p align="center">
  <img src="assets/panel-preview.png" width="460" alt="NITRO WRAITH live panel: WPM and accuracy, the AUTO pace badge with target and top, account stats, season progress, last races and the session controls">
</p>

<p align="center"><sub>A harness capture with demo values. The real panel sits in the bottom-right corner of the game.</sub></p>

- **Live:** WPM, accuracy, a **recent** pace and accuracy for the last six seconds of accepted keys, a **clean** streak (correct keys in a row, reset by a mistake and pulsing every 25), the AUTO pace badge, target range, race count, session average, result and the game HUD. The header carries a dot and a freshness label: the figures are repainted four times per second, and if the race stops accepting keys the label turns amber (`stalled 3s`) and both recent figures blank, instead of pretending the frozen numbers are live. When a race closes and the game publishes its place and prize, the result row flashes once. The **Account** card shows the signed-in account, effective average, target, top, monthly rows/pages, last read and a one-click refresh.
- **Garage queue:** what the bot is waiting for, the next race, Mystery Box timing, the last stop and a seven-day mix of DQ, limit, manual and ban stops. The same panel has the **AFK off/on** control, the keep-alive state and whether the queue is visible, hidden or blocked by another gate.
- **Tune:** pace profile, limits, breaks, stickers, sound, desktop alerts, AFK farming (off by default), the AFK keep-alive it starts with, the **AFK interlock** (on by default), the **AFK safety guard**, a live **AFK health** row, a **Health center** that summarizes account, AFK, update and freeze state, and a **Motion** row with calm, standard and full. The filter at the top narrows the cards by setting name, description or section and clears back to all with one click.
- **Log / Info:** history, season snapshot, diagnostics and the keyboard map.

The update badge only appears when the latest release has a newer version. The
script checks every 5 minutes and again whenever you return to the tab, so a new
release shows up without waiting an hour. When one does, the **Updates** card
chains into the installer by itself: a 12-second countdown, shown on a row you
can click to **install now** (Escape cancels), that only runs while no race is
typing and the tab is visible (otherwise it waits for a pause and retries).
Cancelling keeps the badge for 30 minutes, and the **Auto-update** switch in the
same card turns the countdown off entirely. Tampermonkey still asks before
replacing the script. The **versions** button in TUNE opens the GitHub release
history and **canary** installs the test channel (in a canary build that button
reads **stable** and goes back), so a release that misbehaves can be replaced
without touching the stable one; the diagnostic report includes the recent
flight recorder (sanitized events across reloads).

## Pace

The first load reads your average, top WPM and full monthly history from the
account that is signed in. The stats API refreshes them after every completed race, and a 5-minute clock
covers a session that is not racing, so the target follows the account's real
numbers without waiting. Clicking `auto` or
the **refresh** button on the Live Account card forces a fresh read, and a new
script version triggers one immediately after the update. A transient monthly
page failure is retried once before the last complete snapshot is used.
Calibration is tied to the account ID: if you switch accounts in the same
browser, the old range, race history, session/day totals, box state and stop/DQ
markers are cleared before the new account is read. Theme, pace profile and
personal preferences are preserved. Pending calibration responses are checked
against the current account after every await, and race-result listeners
ignore a server that now belongs to another user. If a read fails, the card
shows the retry and the bot tries again after two minutes, then after fifteen
minutes while the API stays down; coming back online or returning to the tab
also asks again.

Automatic calibration has four rules:

- **It follows the top and the gap.** The account top is the best pace the
  account has demonstrated, so the target is the higher of 85% of that top and
  65% of the gap from the account average to the top: a 230 top with a 130
  average targets 196, and a 62 top with a 45 average targets 57. The average,
  the recent pace and the lifetime average act as floors, so the bot never aims
  below what the account has already typed and a slow streak cannot pull the
  target down. The target is clamped above the average and at least two WPM
  below the top. When those two rules meet (a 228 average with a 230 top, for
  example), the session holds at the lower of the average and that ceiling (221)
  instead of planning through the top margin.
- **It only goes up.** A lower average cannot replace a higher target that is
  already saved, and one read climbs at most 25% above the previous target
  (a 94 target moves to at most 118), so the account reaches its top in a few
  reads. The custom override or a lower account top can bring it down.
- **The top caps the range.** When the account top drops, the saved range is
  trimmed to the new ceiling (`clamp(round(top × 0.97), 120, 300))`) and the account
  target is pulled inside the trimmed band. The target row and the TUNE field
  follow that range, so the goal is a pace the panel can actually type.
- **The average has its own recovery floor.** If your top is at least 80 WPM and
  at least 1.8× your average, the average is read as
  `min(110, round(top × 0.48), round(average × 1.25))` so a collapsed recent
  profile is not taken as a collapse of the account. A 38 WPM average with a 230
  top reads 48; a 50 WPM account reads 63; a beginner with a 50 top stays
  where they are. The target still follows the top.
- **The ramp is physical, not a label.** A session starts at the account's
  current average and climbs on a smoothstep curve for the first five races.
  The racing engine follows that number race by race, so the target is reached
  without a 130-to-196 step in the account history. After the ramp the target is
  held until that session ends.
- **Accuracy comes from the account too.** The 96-99% band is centered on the
  account average and the last ten races this browser recorded for it, with a
  spread taken from how much those races disagree. Each session picks its own
  value inside that band and the error budget moves during the race; the log
  prints the band, never a single constant.

When the API exposes monthly totals, the target follows the higher of the top
share and the lifetime average, so an account with a small top and a big
lifetime average is not calibrated under its own history. The report shows how
many rows and pages were used; if a page fails, the last complete snapshot is
kept. The account row shows the short average, the effective target and the top
together, for example `38.0 avg · 196 target · 230 top`; the target is the
higher of 85% of the top and 65% of the average-to-top gap, never a fixed 110.

`TUNE` has optional **custom WPM** (15 up to the account top safety margin, and
under the hard ceiling) and **custom accuracy** (96–100)
fields. Leave them empty or at 0 for automatic calibration. A custom WPM may go
below the account average, but it is still bounded by the top safety margin.
A custom WPM races exactly at that value. The hourly curve is display-only
for both manual and automatic targets, so the planned WPM is the one typed.
The values are saved with the rest of the configuration and included in exports. **AFK farming** is
off by default: with it off, no new race starts while the tab is hidden, which
removes the hidden-tab freeze DQ risk. It can be switched from `TUNE` or from
the garage's **AFK off/on** button; the change reaches the race frame, the
garage queue and other tabs at once, without a reload. With no other gate
active, the `afk` row reads `off`, `on` or `on · hidden`; a sign-in, stop,
block or active-hours gate still takes priority. Turn it on only if you accept
that risk.

The **AFK keep-alive** starts with AFK farming in the same click: that button
press is the gesture browsers require for audio, and the near-silent constant
signal through a local `AudioContext` gives Chrome a reason to treat the tab as
active instead of freezing it. No file is downloaded and nothing is audible; the
switch shows `on`, `ready`, `blocked`, `waiting` or `n/a` so a suspended
context is not advertised as protection. Muting the tab or the system can still
disable it, so this is best effort, not a guarantee.

**AFK interlock** is on by default: a hidden tab cannot open a race until the
keep-alive reports a running context, so a tab that lost its audio waits instead
of opening a race that a freeze would end in a DQ. A profile saved before
schema 2 reads it off until its first save. It can be turned off in TUNE.
**AFK safety guard** is on by default:
if a disqualification arrives within 15 minutes of a recorded freeze while AFK
is on, AFK is turned off and the reason is kept in the panel and the diagnostic
report. It cannot undo the disqualification. **Desktop alerts** are opt-in and
ask for browser permission on the first click; they are used only for DQ, site
blocks and the AFK guard.

## Themes

<p align="center">
  <img src="assets/themes.png" width="100%" alt="The six NITRO WRAITH themes: Carbon, Aurora, Sunset, Ice, Violet and RGB">
</p>

<p align="center"><sub><strong>Carbon</strong>, <strong>Aurora</strong>, <strong>Sunset</strong>, <strong>Ice</strong>, <strong>Violet</strong> and <strong>RGB</strong>. Press <kbd>Alt</kbd> + <kbd>T</kbd> to switch.</sub></p>

## Windows

The userscript runs inside the browser tab. An optional
`NITRO-WRAITH-Launcher.exe` is a native launcher, not a second bot: it writes
the current userscript to `%LOCALAPPDATA%\Nitro Wraith`, opens the Tampermonkey
install page, then opens Nitro Type. Tampermonkey is still required.
Download it from the [latest release](https://github.com/ezurinho/nitro-wraith/releases/latest/download/NITRO-WRAITH-Launcher.exe)
and verify it against `SHA256SUMS.txt`; it is unsigned, so SmartScreen may warn.

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/).
2. Open the [Greasy Fork listing](https://greasyfork.org/en/scripts/607114-nitro-wraith) or the [GitHub install link](https://github.com/ezurinho/nitro-wraith/releases/latest/download/nitro-wraith.user.js) and confirm, or run `NITRO-WRAITH-Launcher.exe` and confirm the same prompt.
3. Sign in at [nitrotype.com](https://www.nitrotype.com/).
4. Reload the page. The panel appears in the bottom-right corner.

To test the next build before it is stable, install the
[canary userscript](https://github.com/ezurinho/nitro-wraith/releases/download/canary/nitro-wraith.user.js).
It updates itself from the canary pre-release, and the **stable** button in TUNE
returns to the normal channel.

> [!IMPORTANT]
> Use one userscript only. NITRO WRAITH replaces the old "Auto Redirect Script"
> and "Auto Stickers"; another copy will fight over the queue.

Manual install: create a new Tampermonkey script and paste
[`nitro-wraith.user.js`](nitro-wraith.user.js).

## Controls

| Shortcut | Action |
| --- | --- |
| <kbd>Alt</kbd> + <kbd>A</kbd> | Resume, including mid-race |
| <kbd>Alt</kbd> + <kbd>N</kbd> | Stop |
| <kbd>Esc</kbd> / <kbd>Alt</kbd> + <kbd>S</kbd> | Stop after the current race |
| <kbd>Alt</kbd> + <kbd>T</kbd> | Cycle the panel theme |
| <kbd>Alt</kbd> + <kbd>G</kbd> | Fold the garage panel |
| <kbd>Home</kbd> (focus the garage header) | Return the garage panel to its corner |
| <kbd>Alt</kbd> + <kbd>M</kbd> | Mini-HUD: full, compact or hidden |
| <kbd>Alt</kbd> + <kbd>R</kbd> | Clear the panel history |
| <kbd>Alt</kbd> + <kbd>H</kbd> | Print closed sessions to the console |

In the garage, **Resume** does the same as <kbd>Alt</kbd> + <kbd>A</kbd>.

## Local API

Other same-origin userscripts can read NITRO WRAITH without remote code or
credentials. The top-level `window.NitroWraith` facade survives race-frame
reloads and delegates to the newest live instance.

```js
const wraith = window.NitroWraith;
const state = wraith.getState();
const prefs = wraith.getPrefs();
const unsubscribe = wraith.subscribe((next) => {
  console.log(next.session.typing, next.pace.target, next.queue.afk);
});
```

The frozen API exposes only `apiVersion`, `version`, `getState()`, `getPrefs()`
and `subscribe(fn)`. Snapshots contain session flags, pace, live WPM/accuracy,
queue state and non-secret preferences; they never include `player_token`,
passwords or account identifiers. `subscribe()` immediately calls the listener
with the current snapshot, then only when the snapshot changes. It returns an
unsubscribe function. The equivalent DOM event is `nitro-wraith:state` on the
top-level window.

## Safety

> [!WARNING]
> Nitro Type does not allow bots, and its anti-cheat can ban an account. NITRO
> WRAITH tries to keep the stats believable, but it cannot make automation
> invisible. Use your own account, at your own risk.

The script never types credentials and never attempts a CAPTCHA. If the site
reports a permanent ban, it stops and does not try the account again. When the
browser reports no network, the garage stops pressing "Race Now"/"Continue" and
shows `waiting · offline`; the queue resumes by itself on the `online` event. Chrome can
freeze a hidden tab, so keep the race tab visible for long unattended runs; AFK
farming is off by default for the same reason. Its garage button makes the
choice explicit, and the row tells you whether the hidden mode is actually on.
The optional AFK keep-alive can reduce the freeze risk with near-silent local
audio, but it is disabled by default and cannot guarantee that a browser,
Energy Saver or a muted tab will keep running. The race loop also recovers a Web
Lock left by a frozen tab and sends a watchdog key if a live race goes too long
without an accepted character. If Web Locks or the cross-tab lease storage are
unavailable, automation waits instead of typing without coordination. Queue
clicks, navigations and Mystery Box requests also hold a short `nta:tab-action`
Web Lock through revalidation and action initiation; the localStorage lease is
advisory state, not the authority that permits the action.

**Privacy:** there is no telemetry, analytics or third-party logging. The
`player_token` is read only to call Nitro Type's own same-origin API. It is never
printed, exported or sent to another host. The only off-site request is the
public meta asset of the latest GitHub release and, if that is unavailable, the
Gist mirror; a canary build checks the public canary pre-release meta instead. All are made without credentials.

## Releases

Releases are automatic. When `check` passes on `main` and the userscript changed,
the workflow bumps the version, updates the changelog and README, syncs the Gist
mirror, tags the commit and publishes the release. README-only changes do not release.
Each release carries `SHA256SUMS.txt` for the userscript, its meta file and the
optional Windows launcher.

### Upgrade and rollback

A normal install updates itself: the script checks the public meta asset every
five minutes and when the tab returns, and the Updates card runs the installer
only while no race is typing. Tampermonkey still asks before replacing the
script. To roll back a bad stable build, open the **versions** button in TUNE,
install `nitro-wraith.user.js` from the previous release tag, and turn off
Tampermonkey's update check for this script until a fixed release is published;
otherwise the next check offers the bad build again. The canary channel has its
own rollback below. The maintainer does not move a published tag: revert the
change on `main`, let `check` pass, and publish a new patch release.

### Canary channel

`canary` is a separate test channel. A push to the `canary` branch runs the same
checks and publishes a GitHub **pre-release** tagged `canary`, with fixed install
and update URLs:

- [Install the canary userscript](https://github.com/ezurinho/nitro-wraith/releases/download/canary/nitro-wraith.user.js)
- [Canary meta](https://github.com/ezurinho/nitro-wraith/releases/download/canary/nitro-wraith.meta.js)

Canary builds are versioned `<stable>.<build>` (for example `8.14.51.7`), so they
update themselves from the canary alias, while the next stable release is newer
and takes over when it ships. The workflow never edits the Gist, the stable tags
or `releases/latest`; every publish also keeps an immutable `canary-<version>`
tag when its workflows match `main`. A rollback to an old tag skips that tag
instead of failing, because the Actions token cannot create a ref that changes
`.github/workflows`; the release's `build.json` records the exact commit, source
ref and run.

To roll the canary back, run the **canary** workflow (Actions → canary → Run
workflow) with `ref` set to an earlier `canary-<version>` tag. It rebuilds that
commit and republishes the alias with a fresh build number; the stable release is
untouched. The **stable** button in TUNE, or the release install link, returns a
canary copy to the normal channel.

- [Changelog](CHANGELOG.md)
- [All releases](https://github.com/ezurinho/nitro-wraith/releases)
- [Gist mirror](https://gist.github.com/ezurinho/88f8b25546f8bb0ea588291bab8ffa58)

## Development

The userscript has no runtime dependencies. The harness needs Node 22+ and
Chrome; the cross-engine smoke also needs Playwright's Firefox and WebKit
builds (`npx playwright install firefox webkit`). CI runs that job inside the
[matching Playwright image](https://mcr.microsoft.com/en-us/artifact/mar/playwright),
which already ships the browsers and their system libraries.

```bash
npm run build       # concatenate src/ into nitro-wraith.user.js and .meta.js
npm test            # synced build, lint, unit tests + CLI checks, no browser needed
npm run lint        # ESLint 10 no-undef everywhere; no-unused-vars on the bundle
npm run test:unit   # unit tests only (Node, no browser)
npm run test:live   # browser harness (needs Chrome)
npm run test:browsers # Firefox + WebKit smoke: boot, theme, shortcuts, no page errors
npm run live:test   # CLI checks only, without the build sync
npm run check       # synced build, lint, syntax, release/README checks and both suites
npm run visual      # capture Live themes + Tune/Log/garage states and compare
```

### Cross-engine smoke

`npm run test:browsers` loads the built userscript and the same fixtures in
Firefox and WebKit through Playwright and asks the questions Chrome cannot
answer for them: the race and garage panels mount, the skin paints, Alt+T
reaches both panels, Alt+G folds the garage sheet, Alt+M cycles the footer HUD,
and no uncaught exception reaches the page. It answers the update-check request
locally, so the run is offline and deterministic. The `browsers` job in
`check.yml` runs it on every pull request and on `main`, inside the Playwright
image pinned to the same version as the dev dependency.

### Visual regression

`npm run visual` drives the harness through the same seeded state and captures
30 shots: eighteen at 520×1200 (2×) — the six Live themes plus the Live, Tune,
Log and garage views in three states (waiting, racing and stopped) — and twelve
narrow views that shrink the race frame to 300 px so the panel's narrow column
(the `100vw` width clamp and the wrapped cards) is exercised too. Tune and Log are captured
with the whole card stack — the visual run expands the panel's internal 62vh
scroll and lifts the height cap — so a layout change below the fold also
fails. The PNGs are compared
against [`tests/visual/baselines/`](tests/visual/baselines/) pixel by pixel
with the limits in [`tests/visual/config.json`](tests/visual/config.json): a
channel tolerance of 12/255 absorbs antialiasing, and a shot fails when more
than 0.25% of its pixels differ. The matrix is configured by `themes`, `views`
and `states` in that file. Captures freeze the clock and disable animations so
the result is reproducible; a failing run writes `diff-<shot>.png` (for example
`diff-view-tune-idle.png`) with the changed pixels in red next to `report.json`
in `tests/visual/current/`.

Contrast is a check, not a promise: the browser suite probes the computed
colour of every text token in all six themes, composes the real surfaces
(`--bg-lo`/`--bg-hi`/`--card`) and fails below WCAG AA (4.5:1) for both the
race panel and the garage sheet. The RGB theme is pinned to its worst hue
during the audit, because the animated accent must stay legible across the
whole cycle. Parity is a check too: `npm test` compares the panel and garage
palettes token by token, so a theme edited on one sheet cannot drift on the other.

After an intentional UI change, review the new images and save them with
`npm run visual:accept`. Baselines are tied to a browser and platform because
fonts change between operating systems; `report.json` records the fingerprint,
and the compare step warns when it does not match. Regenerate the baselines on
the platform where you run the check.

The source lives in [`src/`](src/README.md): 22 ordered fragments concatenated
inside one IIFE. `nitro-wraith.user.js` is still the only installable file and
**is not edited by hand**; edit `src/`, run `npm run build` and verify with
`npm run check`. `build:check` prevents testing or publishing an artifact that
does not match `src/`.

Visual work follows the locked system in [`DESIGN.md`](DESIGN.md) and the
vendored [Hallmark](.qoder/skills/hallmark/SKILL.md) design skill: its Floor
gates are binding and every waiver is on the record there. Contributors (human
or agent) start from [`AGENTS.md`](AGENTS.md).

The main configuration lives in `CONFIG` (`src/10-config.js`) and daily settings
in `TUNE`, stored in `localStorage`. The **Updates** card checks the latest release
meta (with the Gist as mirror) on
open, every 5 minutes, when the network returns and when the tab becomes active;
it also has **check now**, the auto-install countdown with its on/off switch and
the garage badge for installing the new version. The **Motion** row in TUNE's
Display card picks how alive the panel feels: **calm** (colour changes only),
**standard** (entrances and hover feedback) and **full** (adds the ambient loops
while racing). All three respect `prefers-reduced-motion`. The Live card adds
the clean streak and the one-shot flash when a race result lands; the update
countdown row installs on click and cancels with Escape.

README release notes are generated between the `release:start` and
`release:end` markers. Run `npm run readme:sync` after editing the changelog.

## Docs

- [`docs/SUITES.md`](docs/SUITES.md): which suite runs where, and what `npm test` does not cover.
- [`docs/NITROTYPE.md`](docs/NITROTYPE.md): game notes and design limits.
- [`docs/COMPARISON-2026-11-25.md`](docs/COMPARISON-2026-11-25.md): verified historical comparison with the other Nitro Type bots (8.14.84).
- [`docs/AFK-NIGHT.md`](docs/AFK-NIGHT.md): the AFK operating runbook.
- [`docs/PANEL-MAP.md`](docs/PANEL-MAP.md): generated module map used to split the panel.
- [`docs/ARCHIVE.md`](docs/ARCHIVE.md): frozen Spanish working records (`PLAN`, `RESEARCH`, `NIGHT-LOG` and the deep research), preserved verbatim with SHA-256 hashes; they are not current documentation.
- [`tests/live/`](tests/live/): browser harness, live mode and fixtures.
- [`SECURITY.md`](SECURITY.md): how to report a session-affecting issue privately.
- [`CHANGELOG.md`](CHANGELOG.md): changes by version.

## License

MIT. See [`LICENSE`](LICENSE).

<p align="center"><sub>NITRO WRAITH · one account · your pace</sub></p>
