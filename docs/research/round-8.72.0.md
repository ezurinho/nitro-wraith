# Round 8.72.0 - Micro breaks, touch controls, fuller presets and workflow permissions agent

## Sources checked (2027-01-02)

- Shared spec: `agent_spec.md`, section "Every round after the first":
  improve the agent learning, add a real new check or action, sharpen the
  rules, make observation more useful, run the agent for real and test it.
- Nitro Type updates page (https://www.nitrotype.com/updates, checked
  2027-01-02):
  - 2026-12-16: Nitro Gold members can equip the default gray nametag; the
    Liberty Demon XRT joins the Daily Mystery Box.
  - 2026-12-10: Facebook login is retired.
  - 2026-12-07: four more cars join the Daily Mystery Box (Liberty Tigris '24,
    Liberty MudRunner H&T, Liberty Terraforce and Winson Lecoursa).
  - 2026-12-06: the Xmaxx 2026 season begins.
  - 2026-11-17: improved Nitro Radio playback and sign-in reliability.
  - 2025-12-06: Nitro Radio launches with more than 6 stations.
- Nitro Type news, "Xmaxx 2026 Is Here!" (2026-12-06,
  https://www.nitrotype.com/news/read/286/xmaxx-2026-is-here): the season runs
  through 2027-01-10 with nine cars, Reindeer tiers, seven stickers, five
  titles, the Cookie Crumbs trail, Peppermint Pulse nitro, Midnight Gift
  nametag and a $3,000,000 payout at Tier 36.
- Nitro Type news, "Tune In and Turn It Up: Introducing Nitro Radio!"
  (2025-12-06,
  https://www.nitrotype.com/news/read/275/tune-in-and-turn-it-up-introducing-nitro-radio):
  music now plays continuously across race, podium and queue with station IDs.
- Areeudomwong et al., "Integrated Active Breaks Improve Discomfort,
  Cervicoscapular Electromyographic Responses, and Typing Performance in
  Computer Users at Risk of Neck Pain: A Randomized Crossover Trial",
  International Journal of Environmental Research and Public Health 23(10),
  1254, published 2026-09-24 (https://doi.org/10.3390/ijerph23101254): 36
  adults did three 62 min typing sessions; two 1 min active breaks at 20 and
  41 min were linked to lower neck-shoulder discomfort and higher correctly
  typed words per minute at selected time points versus uninterrupted work.
  The authors say longer real-world studies are needed.
- MDN, `touch-action` (https://developer.mozilla.org/en-US/docs/Web/CSS/touch-action,
  checked 2027-01-02): `manipulation` keeps panning and pinch zoom, turns off
  double-tap zoom and removes the click delay that browsers add for it. The
  accessibility note warns that `touch-action: none` blocks zoom, so the
  panel uses `manipulation`, not `none`.

## What shipped

### Micro breaks in the race loop

- When Breaks is on, the race loop takes two 1 min active micro breaks at
  20 and 41 minutes of the run (`CONFIG.breaks.microAtMin`, `microMs`).
  `microBreakIndex` in `src/36-queue-policy.js` is the pure schedule check.
- The run stores `microBreaksTaken` so a reload does not repeat a break and
  stops after the second one. The context banner names `Micro break` and asks
  the user to stand up for 1 min; the log records both the start and the end.
- This is a small, bounded version of the 2026 trial schedule: a 1 min pause
  at 20 and 41 min while the human steps away, not a new typing mode.

### Touch controls

- Panel and garage buttons use `touch-action: manipulation` and a transparent
  tap highlight, so taps do not wait for double-tap zoom and the page keeps
  pinch zoom. This follows the MDN guidance and the Pit Wall flat style.

### Presets cover more of the real feature list

- `mysteryBox`, `achievements` and `stickers` join `PRESET_FEATURES` and the
  five presets. `Warm-up`, `Daily`, `Ranked` and `Marathon` turn them on;
  `Low-end` turns all three off to stay light. `tests/unit/presets.test.js`
  still fails when a preset names a missing feature or a value the real
  control cannot hold, and now maps the three new keys to the real config.
- Presets read and write `CONFIG.mysteryBox.enabled`,
  `CONFIG.achievements.enabled` and `CONFIG.stickers.enabled`, the same
  switches TUNE edits.

### Repo agent

The repo agent gets a smaller, sharper round here: one learning rule, one
workflow check and one fix action.

- **Learning**: `scopeWeight(tries, age)` fades the scope rate weight with
  the age of the last scope row (7 day half-life). A fresh scope still counts
  as before; an old scope stops pulling the score away from the kind history.
  `learnedRate` reads the same scope age used by streaks and exploration.
- **New check**: `workflow_permissions` checks that every workflow file under
  `.github/workflows` has a top-level `permissions:` block, so a new workflow
  cannot silently inherit broad default permissions.
- **New action**: `fix_workflow_permissions` inserts
  `permissions:\n  contents: read` before `jobs:` in a workflow that lacks
  one. Workflows that already set their own permissions are left alone.
- **Sharper rules**: a `workflow_permissions` failure routes to
  `fix_workflow_permissions` (base 0.61); `agent_docs` and `fix_agent_docs`
  require `workflow_permissions`, `fix_workflow_permissions` and
  `scopeWeight`; observation now runs 31 checks.
- **Observation**: the check reads only the workflow YAML files, so it stays
  cheap in the light round.

## Verification

- `node tests/unit/presets.test.js`: 7/7 checks passed.
- `node tests/unit/queue.test.js`: 30/30 checks passed (micro break schedule).
- `node tests/unit/pit-wall.test.js`: 9/9 checks passed (touch controls and
  micro break state).
- `node tests/unit/repo-for-everyone.test.js`: 4/4 checks passed.
- `node tests/unit/agent.test.js`: 69/69 checks passed.
- Static: `node tools/build.js --check`, `node tools/check-english.js`,
  `npm run lint`, `node tools/readme.js check`, `node tools/release.js check`,
  `node tools/readme-truth.js`, `node tools/panel-map.js --check` and
  `node tools/archive.js check`.
- Real CLI runs (`node tools/agent-cli.mjs run --offline --no-tests --json`):
  the agent refreshed the check report for 8.72.0. All 31 checks pass, and
  the line is `agent: refresh the check report · hit rate 100% (53/53) · 0 blocked`.
- Renders: one fresh render pass (`npm run renders`), 30 visual baselines
  saved, and `docs/screenshots`, `assets/hero.png`, `assets/panel-preview.png`
  and `assets/themes.png` refreshed. The 1440 page and 390 advanced renders
  were checked; the header, sector ticks and footer actions still fit.
