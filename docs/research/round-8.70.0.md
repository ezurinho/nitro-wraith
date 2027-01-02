# Round 8.70.0 - Pit Wall redesign, one-click presets, repo for everyone and theme token agent

## Sources checked (2027-01-01)

- Shared spec: `agent_spec.md`, section "Every round after the first":
  improve the agent learning, add a real new check or action, sharpen the
  rules, make observation more useful, run the agent for real and test it.
- NitroTyper project page (https://nitrotyper.org, v5.5.1, checked 2027-01-01):
  modes Test, Single, Multi, Advanced and Pick-up, `ntconfig.json` config,
  WPM and accuracy ranges, nitro random settings and delays. Used to shape
  the presets: soft vs fast pace, daily goal, session and daily limits.
- Mad Coder guide "Details for modes Nitro Type AutoTyper" (https://www.madcaped.com/2024/09/details-for-modes-nitrotype-autotyper.html, 2024-09,
  checked 2027-01-01): Multi and Advanced variables, accuracy 85-100, nitro
  random 60%, delay 4000-30000 ms. Used to keep presets conservative and to
  document that a preset changes pace, limits and switches only.
- Nitro Type official news "Keeping Nitro safe & fair for all" (https://www.nitrotype.com/news/read/265/keeping-nitro-safe--fair-for-all, 2024-05-26, checked 2027-01-01): botting is not allowed and can lead to a lifetime ban; no tool can guarantee safety; start conservative, randomize and avoid 100% accuracy. Used in the README safety note and in the preset defaults.
- GitHub references checked 2027-01-01: `rickstaa/nitro-type-race-info-footer`
  (archived 2026-09-06; daily challenges, racing stats, season progress),
  `PrabhakarRai/nitro-type-autotyper-bot`, and
  `edancodes/nitrotype-race-userscript` (target WPM, accuracy and variation).
  Used to confirm that account-based pace, challenges, season and daily
  budgets are the features players expect in one panel.
- Typing dashboards checked 2027-01-01: klack-typing-trainer, zentype and
  Touch Type Sprint (consistency, weak keys, keyboard heatmap, streak with
  rate, 28-day strip, pace curves). Used to keep consistency, target hits,
  trouble keys and history cards while changing the visual hierarchy.
- Visual research checked 2027-01-01: Draftscreens "Pitwall / telemetry"
  template (https://draftscreens.com/templates/pitwall/screens/telemetry:
  dark-first motorsport telemetry, arc gauges, Geist / Geist Mono, deep
  #080a0b / #101214 with #c41f48 and #6ca9d4 accents), a 2025-10-10 F1
  dashboard concept on Behance and Ondrej Homola's Live Racing case study
  (minimal distraction). Used for the Pit Wall direction: dark ink navy,
  signal orange, arc gauge for accuracy, timing-board numbers, horizontal
  tab bar, chamfered plates. The implementation uses system fonts
  (Bahnschrift, one family) and stays flat because of the repo's
  no-gradient/no-shadow floor.
- Design skills read before the redesign: frontend-design, better-ui,
  better-colors, better-typography, better-layout, impeccable,
  ui-ux-pro-max, better-motion, modern-web-guidance, anti-slop-ui,
  ui-design-principles, animation-forge. Agent skills read:
  agent-memory, agent-regression-evals, tdd-workflow, anti-slop-code,
  clean-code.

## What changed

The repo agent gets a new check, a new action and a learning improvement; the UI gets the Pit Wall redesign and one-click presets.

### Pit Wall UI redesign

- New palette and type in both shadow sheets (`src/79-panel-css.js` and
  `src/89-queue-garage-html.js`): deep ink navy, warm chalk ink, signal
  orange, pool cyan info, warm amber warning, red-pink danger. Bahnschrift display/UI stack; `--font-mono` aliases `--font-ui` so the
  sheet keeps the one-family design floor. Carbon stays the first
  theme and default; the other five skins keep their ids and storage keys so
  no saved choice breaks. Paper becomes a warm sand pit board with burnt
  orange.
- New layout and components: slanted orange number plate, uppercase wordmark,
  horizontal tab bar with visible labels and an orange underline, timing-board
  hero with a 46 px live WPM and an SVG accuracy ring painted from live data,
  chamfered preset plates, square 2 px cards, angular switches and buttons,
  a solid orange primary Pause button, a checkered neutral footer and a
  four-step first-run card. The garage gets the same plate, preset strip,
  timing-board cells and neutral footer.
- All CSS stays flat: no gradient, no shadow, no blur. `tests/unit/flat-panel.test.js`
  still scans every fragment and the built userscript.
- New `tests/unit/pit-wall.test.js` pins the identity, the ring paint, the
  neutral footer and the docs. `panel-contrast.test.js` and `panel-ux.test.js`
  were updated for the new design tokens and swatches (the checks are kept,
  not weakened).

### One-click presets

- `src/29-presets.js` defines `PRESET_FEATURES` (14 real features, each with
  a reader, an applier and allowed values from the real constants) and five
  presets: `Warm-up`, `Daily`, `Ranked`, `Marathon`, `Low-end`.
- `applyPreset` validates the manifest with `presetProblems`, applies every
  value through the real setters, saves prefs and the preset id in
  `autoTyperPreset`, paints both panels and logs one line. `presetCurrentId`
  compares live settings and returns `custom` when a value differs.
- Presets appear in the panel header row, in a Tune card and in the garage
  (preset strip and a preset row). Cross-window storage bridges now sync
  `useNitro`, `nitroStrategy`, `breaks`, `challenges` and `notifications`
  in addition to AFK/pauses, so a preset clicked in one window reaches the
  other. Config export/import carries the preset id.
- `tests/unit/presets.test.js` loads the shipped fragment, applies every
  preset against stub setters, verifies persistence, Custom detection, the
  button markup, the wiring and that an unknown feature or bad value fails
  `presetProblems`. It also maps each manifest key to a real setting in the
  app source.

### Repo for everyone

- Removed the personal footer and startup line (`made by ezur`) from the
  panel, garage and startup log; the footer is now `NITRO WRAITH · MIT`.
- Added a first-run card in Info, waiting-banner setup copy, neutral README
  Install and First run sections, and a README feature list that explains
  presets and setup for any user.
- `tests/unit/repo-for-everyone.test.js` scans the shipped UI and setup docs
  for personal names or handles and checks the first-run copy; public repo
  URLs and package metadata are explicitly kept.

### Repo agent

- **Learning**: `scopeExploreBonus(kindTries, contextTries)` gives a known
  kind that has never run in a scope a small novelty bonus
  (`CONTEXT_EXPLORE_BONUS = 0.06` scaled by kind confidence), so it gets one
  real try there before the kind history locks the choice. Untried kinds keep
  only `exploreBonus`; `scoreCandidate` accepts the scope bonus as a fifth
  argument and existing four-argument calls keep their old score.
- **New check**: `theme_tokens` compares the five themed palettes and the
  Carbon base between the panel sheet and the garage sheet (garage `--dim`
  and panel-only tokens are the documented differences).
- **New action**: `sync_theme_tokens` copies drifted panel token values into
  the garage sheet, including missing theme blocks.
- **Sharper rules**: a `theme_tokens` failure routes to `sync_theme_tokens`
  at base 0.64; `agent_docs` and `fix_agent_docs` require `theme_tokens`,
  `sync_theme_tokens` and `scopeExploreBonus` in the README Repo agent
  section.
- **Observation**: the observation now runs 29 checks (the report lists 28
  rows and leaves its own row out). `theme_tokens` reads two small CSS
  fragments, so the check is cheap.

## Verification

- `node tests/unit/presets.test.js`: 6/6 checks passed.
- `node tests/unit/pit-wall.test.js`: 7/7 checks passed.
- `node tests/unit/repo-for-everyone.test.js`: 4/4 checks passed.
- `node tests/unit/agent.test.js`: 66/66 checks passed.
- Full unit suite: all 122 test files passed, including `flat-panel`,
  `palette`, `panel-contrast`, `panel-ux` and `race-skin`.
- `node tests/live/live.test.js`: 91/91 live checks passed, including the
  one-family design floor, the 9 px type floor and the `src/README.md`
  module order.
- Static: `node tools/build.js --check` (47 modules, 1907605 bytes),
  `node tools/check-english.js`, `npm run lint`, `node tools/readme.js check`,
  `node tools/release.js check`, `node tools/readme-truth.js`,
  `node tools/panel-map.js --check` and `node tools/archive.js check`.
- Real CLI runs (`node tools/agent-cli.mjs run --offline --no-tests --json`):
  all 29 observation checks pass; the final line is
  `agent: refresh the check report · hit rate 100% (50/50) · 0 blocked`.
  `.agent/check-report.md` holds the 8.70.0 report.
- Fresh renders: `npm run renders` wrote the Pit Wall captures at 1920, 1440,
  1366 and 390 into `docs/renders`; the visual harness refreshed the 30
  baselines in `tests/visual/baselines`; `docs/screenshots`, `assets/hero.png`,
  `assets/panel-preview.png` and `assets/themes.png` were rebuilt from the new
  captures; `node tools/rgb-proof.js` refreshed the four RGB proof shots.
