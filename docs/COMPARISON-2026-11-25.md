# Verified comparison · November 25, 2026

This page compares NITRO WRAITH's HEAD at the time (8.14.84) with the Nitro Type
auto-typers and tools that could be verified from primary sources on 2026-11-25.
It is a historical snapshot, not a live ranking: it measures what can be checked
(source, tests, maintenance, interface and execution model), not the author's
intent or a promise of undetectability. The release current when this snapshot
was written was 8.14.89; later releases do not change the measurements below.

## Method and limits

- **Adoption source:** the public GreasyFork listing and the GitHub API, with the
  access date shown. GreasyFork installs are not unique users and do not equal
  active accounts.
- **Behaviour source:** the userscript served by the project's own update
  channel, not a third-party summary. NitroTyper's core is a closed binary; only
  its `race.user.js` could be read.
- **"No public suite"** means no suite was found in the listing, repository or
  published source. It does not prove that a private one does not exist.
- **"Input"** separates synthetic DOM events from system input. A userscript
  dispatches `KeyboardEvent` with `isTrusted=false`; a native app typing into the
  focused window can produce system input, but NitroTyper's exact vector is not
  public.

## Matrix

| Project | Model | Verified traction | Control | Public tests | Last maintenance | Input |
|---|---|---|---|---|---|---|
| **NITRO WRAITH 8.14.84** | userscript, MIT, no runtime deps | 1 star, 0 forks, 0 GitHub issues | panel, garage, TUNE, read-only API | **568 checks** (86 + 418 + 31 + 9 + 24) | HEAD `b201955`, 2026-11-25 | synthetic DOM (`isTrusted=false`) |
| **NitroTyper** | native app + `race.user.js`; Gumroad access | does not publish installs; repo with 1 star and 1 fork | 5 modes, WPM/accuracy, nitro, DQ shield | none for the closed core | repo 2026-05-02; site 2026 | native input into the focused window (inferred) |
| **591238** (PowerScripts) | userscript | 138 installs; 0 ratings | panel, Gaussian pace, breaks | none | v2.9.0, 2026-08-14 | synthetic DOM |
| **536103** (Anon2004) | userscript | **5,143** installs; 9 ratings 3/3/3 | constants edited by hand; no UI | none | v1.0.0, 2025-05-15 | synthetic DOM |
| **552185** (David Bett) | userscript | 1,009 installs; 0 ratings | console: `start()` / `stop()` | none | v1.0, 2025-10-10 | synthetic DOM |
| **571935** (Pot of Greed) | userscript | 636 installs; 0/0/1 ratings | GUI, but overwrites settings with the session | none | v1.0, 2026-03-31 | synthetic DOM |
| **UltraTypeBot** | extension + userscript | 39 stars, 60 forks, 3 issues | overlay and add-on API | none | last push 2023-02-12 | browser events |
| **Mod Menu 570117** | mod suite | 530 installs; 1 rating | `ntcfg` manifest | not reviewed | v4.0.3, 2026-11-16 | not applicable |

## What changed since the previous review

The 8.14.84 review said NitroTyper was "closed". That is false: the site still
publishes an app for Windows, macOS and Linux, a `race.user.js` 5.5.1 and five
race modes. It is the strongest product competitor, not an abandoned project. It
also forces a qualification of the phrase "everyone ties at the physical
boundary": every *userscript* ties, but a native app typing into the focused
window may be at a different boundary. The exact vector could not be verified
because the binary is not public.

## Findings by rival

### NitroTyper — the product competitor

- The site describes native builds, five modes (Test, Single, Multi, Advanced,
  Pick-up), configurable WPM and accuracy, automatic nitro, DQ recovery and long
  sessions. According to that description, `race.user.js` only reads the race
  text; the app does the typing and requires the active window.
- Userscript 5.5.1 loads jQuery 3.5.1 from `code.jquery.com`, boots with
  `eval(atob(...))` and asks for broad Tampermonkey grants. Its `@updateURL`
  points at `master` even though the repository's default branch is `main`; both
  resolve today, but it is a fragile dependency.
- It publishes no test suite and no core source. That is the main difference from
  Wraith: a more mature product in native input, much less auditable in its supply
  chain.

### 536103 — the adoption leader

- 5,143 installs and 9 ratings split 3 good / 3 OK / 3 bad. It is the number
  Wraith does not have; it is not a quality measure.
- It is configured by editing constants and clearing `localStorage`; there is no
  panel, session limits, breaks or tests. No changes since May 2025.

### 552185 — small and explicit

- 1,009 installs, 7.09 KB, a console API `start()` / `stop()`, day/night schedule,
  pauses and simulated mouse movement.
- No UI, limits or tests; still frozen in October 2025. Its real advantage is the
  mouse, not the engineering.

### 571935 — the promise the code contradicts

- The listing promises "UNDETECTABLE" and speed/accuracy controls. When
  `player_token` exists, the code writes `WPM_VALUE: 100000` and
  `ACCURACY_VALUE: 100` into `typingBotConfig`; that explains the 600+ WPM at
  100 % and why the controls change nothing in a real session.
- 636 installs and a single bad rating. It is not a technical rival; it is an
  example of why the listing cannot replace the code.

### 591238 — the interface rival

- 138 installs, a panel, Gaussian pace, an error budget and breaks every 6–9
  races; 0 ratings. It is the closest competitor in intent, but its adoption is
  37 times smaller than 536103's and it publishes no tests.

### UltraTypeBot — historical reference

- 39 stars, 60 forks, 3 open issues and last push on 2023-02-12. It has no recent
  release. Its add-on API remains a good design reference, not a maintained
  competitor.

### Mod Menu 570117 — the ecosystem, not the bot

- 530 installs, 4.0.3 from 2026-11-16, 388 KB and a personal license. Its
  `ntcfg:manifest:{id}` contract with sections, typed fields and `ntcfg:change`
  is the integration standard Wraith does not publish yet. It does not compete
  in typing; it competes to be the configuration hub.

## Competitive reading

Wraith does not win on adoption: 1 star and 0 forks against 536103's 5,143
installs. It wins on what can be audited and maintained: 568 checks, zero runtime
dependencies, MIT license, automatic releases, documentation and explicit limits.
NitroTyper shows that a paid product with native input has a market; Wraith
should not copy the closed binary, but it can close the integration gap with a
read-only `ntcfg` manifest and keep measuring its own input boundary without
promising what it cannot deliver.

The absolute grade does not change because of this comparison: it remains
**8.5/10 (A−)**. What changes is the claim about the rival and the phrase
"everyone ties": it is now stated with the precision the rest of the review
requires.

## Sources

- [GreasyFork 536103](https://greasyfork.org/en/scripts/536103-auto-typer-for-nitro-type-new-2025) (v1.0.0, updated 2025-05-15; accessed 2026-11-25).
- [GreasyFork 552185](https://greasyfork.org/en/scripts/552185-nitro-type-auto-typer) (v1.0, updated 2025-10-10; accessed 2026-11-25).
- [GreasyFork 571935](https://greasyfork.org/en/scripts/571935-auto-type-hack-undetectable) and its [code](https://update.greasyfork.org/scripts/571935/Nitro%20Type%20-%20Auto%20Type%20Hack%20%28UNDETECTABLE%29.user.js) (v1.0, 2026-03-31; accessed 2026-11-25).
- [GreasyFork 591238](https://greasyfork.org/en/scripts/591238) (v2.9.0, 2026-08-14; accessed 2026-11-25).
- [GreasyFork 570117 Mod Menu](https://greasyfork.org/en/scripts/570117-mod-menu) (v4.0.3, updated 2026-11-16; accessed 2026-11-25).
- [NitroTyper](https://nitrotyper.org/) and its [race.user.js 5.5.1](https://raw.githubusercontent.com/PrabhakarRai/nitro-type-autotyper-bot/main/race.user.js) (accessed 2026-11-25).
- [GitHub API: PrabhakarRai/nitro-type-autotyper-bot](https://api.github.com/repos/PrabhakarRai/nitro-type-autotyper-bot) (last push 2026-05-02; accessed 2026-11-25).
- [GitHub API: wwwg/UltraTypeBot](https://api.github.com/repos/wwwg/UltraTypeBot) (39 stars, 60 forks, last push 2023-02-12; accessed 2026-11-25).
- [GitHub API: ezurinho/nitro-wraith](https://api.github.com/repos/ezurinho/nitro-wraith) (1 star, 0 forks, push 2026-11-25; accessed 2026-11-25).
- [MDN: Event.isTrusted](https://developer.mozilla.org/en-US/docs/Web/API/Event/isTrusted) (consulted 2026-11-25).
