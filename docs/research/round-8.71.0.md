# Round 8.71.0 - Pit Wall polish, preset shortcuts, warm-up line and module docs agent

## Sources checked (2027-01-02)

- Shared spec: `agent_spec.md`, section "Every round after the first":
  improve the agent learning, add a real new check or action, sharpen the
  rules, make observation more useful, run the agent for real and test it.
- Nitro Type updates page (https://www.nitrotype.com/updates, checked
  2027-01-02): 2026-12-16 default gray nametag for Nitro Gold and Liberty
  Demon XRT in the Daily Mystery Box; 2026-12-10 Facebook login retired;
  2026-12-07 four more Mystery Box cars; 2026-12-06 Xmaxx 2026 begins;
  2026-11-29 Forever Nitro tribute season; 2026-10-22 race accuracy
  calculation fix, Casual Mode progress/position fix and duplicate ad fix;
  2026-09-29 drag-and-drop equipped sticker order. Used to keep the script
  event-agnostic (no hardcoded cars, seasons or shop items), keep Facebook
  out of login choices and keep reward/box readers generic.
- Nitro Type news "Xmaxx 2026 Is Here!" (https://www.nitrotype.com/news/read/286/xmaxx-2026-is-here,
  published 12/06/26, checked 2027-01-02): season runs through January 10,
  nine rides, tiers 3-36, free IceBlock at tier 35, reindeer tiers and a
  $3,000,000 cash payout at tier 36. Used to keep the Season card driven by
  the live bootstrap, not by event names.
- Nitro Type news "The Shop Is Getting a Major Restock!"
  (https://www.nitrotype.com/news/read/284/the-shop-is-getting-a-major-restock,
  published 09/22/26, checked 2027-01-02): from September 26, 900+ items,
  each item appears once a year, up to four daily/featured items on holiday
  windows, 25+ new Gold cars. Used to keep presets and docs focused on
  typing, queue and limits instead of shop claims.
- TypeTest.io "Keyboard Typing Test Warmup Protocol" (Martijn Smit,
  2026-03-20, https://typetest.io/blog/posts/2026-03-20-keyboard-typing-test-warmup-protocol.html,
  checked 2027-01-02): the first minutes are misleading, cold starts lower
  WPM and accuracy, and a short warm-up prepares finger timing and rhythm.
  TypingTestWPM.org "How to Break Through a WPM Plateau" (checked 2027-01-02)
  adds cadence consistency and accuracy-first pacing. Used to surface the
  existing session ramp as a visible warm-up line and to keep the Warm-up
  preset soft, calm and pause-friendly.
- MDN "ARIA live regions" (https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Guides/Live_regions,
  checked 2027-01-02): use `aria-live="polite"` or `role="status"` for
  non-interactive updates, keep announcements short and reserve assertive
  for urgent changes. Used for the preset announcement in the existing
  polite live region, `aria-keyshortcuts` on preset buttons and the preset
  focus ring.
- Draftscreens "Pitwall Timing list screen" (https://draftscreens.com/templates/pitwall/screens/timing,
  checked 2027-01-02): aligned columns, sector comparison and an accent
  row. Combined with the 8.70.0 Pitwall telemetry source, it shapes the
  five flat sector ticks on the race progress bar and the label/value
  warm-up line.
- Design skills read before the polish: frontend-design, better-ui,
  better-colors, better-typography, better-layout, impeccable,
  ui-ux-pro-max, better-motion, modern-web-guidance, anti-slop-ui,
  ui-design-principles, animation-forge. Agent skills read:
  agent-memory, agent-regression-evals, tdd-workflow, anti-slop-code,
  clean-code.

## What changed

The repo agent gets a new check, a new action and a learning improvement; the Pit Wall gets polish and preset shortcuts.

### Pit Wall polish

- The Live card now shows a flat warm-up ramp line while the session climbs
  to its target: `warm-up 1/5 · 186 → 196 wpm`. It uses the real
  `sessionRampWpm()` value and hides after the ramp races or when the ramp is
  disabled; the short-viewport rule hides it so the actions stay visible.
- The race progress bar has four 1 px sector ticks that split it into five
  flat sectors, matching the timing-board language without gradients.
- Mobile heights use `100dvh` with the existing `100vh` rule as fallback.
- Preset buttons have a visible focus ring; applying a preset announces the
  name in the existing polite `focusAnnounce` live region; Info lists the
  new preset shortcut keys.

### Preset shortcuts and sync

- `Alt+Shift+1..5` applies `Warm-up`, `Daily`, `Ranked`, `Marathon` or
  `Low-end` in the race frame and in the page around it. `Alt+Shift+digit`
  no longer falls through to the `Alt+digit` theme picker, and forwarded
  hotkeys now carry `shiftKey`.
- `humanPauses` (Natural pauses, `CONFIG.humanize.pauses`) is in
  `PRESET_FEATURES` and every preset sets it, so a user who turns natural
  pauses off sees Custom. `presetProblems()` still rejects a missing
  feature or a value the real control cannot hold.
- `presetForShortcut()` maps `Digit1..Digit5` to the five preset ids; preset
  buttons carry `aria-keyshortcuts` and name the shortcut in the title.

### Repo agent

- **Learning**: `scopeExploreBonus(kindTries, contextTries, contextAge)`
  fades the scope novelty bonus back in as the last result in that scope
  gets old (7 day half-life). A fresh scope try keeps the bonus at zero; an
  old scope try gives the known kind a new chance. `rankCandidates` passes
  the same scope age used by the streak factors.
- **New check**: `module_docs` verifies that `src/README.md` lists every
  module in `tools/build.js` order. This catches the CI failure where
  `29-presets.js` was added to the build but not to `src/README.md`.
- **New action**: `fix_module_docs` rewrites the `src/README.md` module
  table in build order, keeps existing descriptions and adds missing rows
  with a safe default description.
- **Sharper rules**: a `module_docs` failure routes to `fix_module_docs`
  (base 0.63); `agent_docs` and `fix_agent_docs` require `module_docs` and
  `fix_module_docs`; observation now runs 30 checks.
- **Observation**: `module_docs` reads two small files (`tools/build.js`
  and `src/README.md`), so the check is cheap.

## Verification

- `node tests/unit/presets.test.js`: 7/7 checks passed.
- `node tests/unit/pit-wall.test.js`: 8/8 checks passed.
- `node tests/unit/repo-for-everyone.test.js`: 4/4 checks passed.
- `node tests/unit/agent.test.js`: 67/67 checks passed.
- Static: `node tools/build.js --check`, `node tools/check-english.js`,
  `npm run lint`, `node tools/readme.js check`, `node tools/release.js check`,
  `node tools/readme-truth.js`, `node tools/panel-map.js --check` and
  `node tools/archive.js check`.
- Real CLI runs (`node tools/agent-cli.mjs run --offline --no-tests --json`):
  the agent refreshed the check report for 8.71.0. All 30 checks pass, and
  the line is `agent: refresh the check report · hit rate 100% (51/51) · 0 blocked`.
- Fresh renders: `npm run renders`, the visual harness and
  `tests/visual/baselines` are refreshed for the polish.
