# Source modules

`nitro-wraith.user.js` is the only file users install. It is generated from
these ordered fragments by `node tools/build.js`; do not edit the generated
userscript by hand.

The fragments are **not** ES modules and have no imports. They are concatenated
inside the same IIFE, so they share one lexical scope and must stay in the order
listed in `tools/build.js`:

| File | Area |
| --- | --- |
| `00-header.js` | Userscript metadata, quick configuration, IIFE opening |
| `10-config.js` | CONFIG, update constants, storage keys |
| `20-utils.js` | Small pure helpers, logging, timing |
| `24-pace.js` | Pure pace rules: the target from the account top, the recovery floor, the step and the stored range |
| `29-presets.js` | One-click presets: feature manifest, validation, apply/cycle and current id |
| `30-profile.js` | Pace profile, calibration and preferences |
| `32-history.js` | Race history and tanda log |
| `33-history-csv.js` | Pure CSV builder for sessions, days and races |
| `34-history-chart.js` | Pure geometry for the WPM-versus-target chart |
| `35-calendar.js` | Rest days and the day curve (activity realism) |
| `36-queue-policy.js` | Pure queue policy: active hours, daily caps, session limits, garage context |
| `37-achievements.js` | Achievements page: reward collection state and the one-at-a-time auto collect |
| `40-dom.js` | React/game DOM discovery |
| `50-state.js` | Runtime state and session helpers |
| `60-pacing.js` | Typing model, accuracy, nitro and logs |
| `70-session.js` | Session control and the main race loop |
| `72-results.js` | Race results, rewards and optional sounds |
| `78-panel-afk.js` | Audio keep-alive, AFK farming and notification helpers |
| `74-panel-dom.js` | Panel state and small DOM helpers |
| `agent.js` | Repo agent core: observe, decide, act, learn; browser adapter and panel line |
| `75-panel-config.js` | Settings snapshot, TUNE filters, config paint |
| `76-panel-accuracy.js` | Accuracy trend and its debug hooks |
| `77-panel-challenges.js` | Challenge reads, log lists, diagnostics |
| `79-panel-css.js` | Panel stylesheet, built lazily once per page (`panelCss()`) |
| `80-panel.js` | Public panel names; bodies in the 80a-80d fragments |
| `80a0-panel-refs.js` | Panel DOM lookups kept in one helper |
| `80a0-panel-actions.js` | Panel controls and their event wiring |
| `80a1-panel-create.js` | `createPanelImpl`, mount and first paint |
| `80a2-panel-state.js` | Collapse, foot mode and public wraith state |
| `80b1-panel-season.js` | Season page parser and tracker |
| `80b2-panel-live.js` | Race focus, live numbers, rhythm and clock |
| `80b3-panel-league.js` | Weekly league tracker (solo and team), snapshot and page fallback |
| `80c0-panel-limits.js` | Session limits and previous session row |
| `80c1-panel-update.js` | `updatePanelImpl` refresh path |
| `80c2-panel-xp.js` | XP tables, accuracy tiers and history chart |
| `80c3-panel-tail.js` | Footer, history and hero summary paint |
| `80d-panel-history.js` | Race history render |
| `81-panel-theme.js` | Theme paint/set/cycle and the cross-window storage bridges |
| `82-panel-rail.js` | Rail tabs, view mounting and slider fills |
| `83-panel-html.js` | Panel shadow-root markup, built lazily once per page (`panelHtml()`) |
| `85-queue-helpers.js` | Queue helpers that carry no queue state (DOM, labels, routes, formatting, whether an earlier stop still holds) |
| `86-queue-page.js` | Page helpers the queue body uses but does not own: typer state, mystery-box button, social labels, login form |
| `89-queue-garage-html.js` | Garage panel HTML/CSS template; the only interpolation is the saved theme |
| `90-queue.js` | Queue, navigation and recovery |
| `95-stickers.js` | Sticker selection |
| `96-guard.js` | WPM guard and duplicate-instance protection |
| `97-boot.js` | Boot and lifecycle listeners |

## Editing

1. Edit the source fragment.
2. Run `npm run build`.
3. Run `npm run check` (it starts with `build:check`).
4. Commit both `src/` and the generated `nitro-wraith.user.js` +
   `nitro-wraith.meta.js`.

The release workflow bumps the version in `src/00-header.js` and the `VERSION`
constant in `src/10-config.js`, rebuilds, and commits the generated files. The
Gist and release assets remain one `.user.js` and one `.meta.js`.
