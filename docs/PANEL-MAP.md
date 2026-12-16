# Module map

The floating panel used to be one 5,821-line fragment, `src/80-panel.js`. It is
now a set of focused fragments. They share one lexical scope when
`tools/build.js` concatenates them, so behavior and load order stay the same.

| Fragment | Lines | Holds |
| --- | ---: | --- |
| `74-panel-dom.js` | 58 | `panel` state and small DOM helpers |
| `75-panel-config.js` | 382 | settings snapshot, TUNE filters, config paint |
| `76-panel-accuracy.js` | 1,090 | accuracy trend and its debug hooks |
| `77-panel-challenges.js` | 1,002 | challenge reads, log lists, diagnostics |
| `78-panel-afk.js` | 526 | optional keep-alive audio |
| `79-panel-css.js` | 1,535 | panel stylesheet and themes |
| `80-panel.js` | 95 | public `setUseNitro`, `setHumanPauses`, `createPanel`, `updatePanel`, `parseNtUserXp` |
| `80a0-panel-refs.js` | 245 | `buildPanelRefs`, the DOM lookup table |
| `80a0-panel-actions.js` | 387 | panel click, slider and keyboard actions |
| `80a1-panel-create.js` | 294 | `createPanelImpl`, layout and mount |
| `80a2-panel-state.js` | 248 | collapse, foot mode and public wraith state |
| `80b1-panel-season.js` | 574 | season page parser and tracker |
| `80b2-panel-live.js` | 468 | race focus, live numbers, rhythm and clock |
| `80c0-panel-limits.js` | 110 | previous race and limit rows |
| `80c1-panel-update.js` | 327 | `updatePanelImpl` refresh path |
| `80c2-panel-xp.js` | 107 | XP tables, accuracy tiers and history chart |
| `80c3-panel-tail.js` | 316 | race progress and footer paint |
| `80d-panel-history.js` | 164 | `renderHistory` |
| `83-panel-html.js` | 621 | shadow root template |

`npm test` runs `node tools/panel-map.js --check`, which verifies the public
names in `80-panel.js`.

## `80-panel.js`

The file is **95 lines**. It keeps the names that tests read in the fragment
where they look for them. The two large bodies live in the layout and refresh
fragments.

| Line | Kind | Name | Lines to the next declaration |
| --- | --- | --- | --- |
| 3 | fn | `setUseNitro` | 15 |
| 18 | fn | `setNitroStrategy` | 18 |
| 36 | fn | `setHumanPauses` | 19 |
| 55 | fn | `createPanel` | 4 |
| 59 | fn | `updatePanel` | 4 |
| 63 | fn | `parseNtUserXp` | 33 |

## Full map

```bash
node tools/panel-map.js 80-panel.js --md
node tools/panel-map.js 80a1-panel-create.js --md
node tools/panel-map.js 90-queue.js --nested --md
```

The first command prints the public names. The second prints the layout body.
The third prints the functions inside `runQueue`, with the names each one
closes over, to decide what state has to travel with a split.
