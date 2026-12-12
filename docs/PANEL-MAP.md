# Module map

The floating panel used to be one 5,821-line fragment, `src/80-panel.js`. It is
now nine fragments. They share one lexical scope when `tools/build.js`
concatenates them, so behavior and load order stay the same.

| Fragment | Lines | Holds |
| --- | ---: | --- |
| `74-panel-dom.js` | 58 | `panel` state and small DOM helpers |
| `75-panel-config.js` | 382 | settings snapshot, TUNE filters, config paint |
| `76-panel-accuracy.js` | 1,090 | accuracy trend and its debug hooks |
| `77-panel-challenges.js` | 1,002 | challenge reads, log lists, diagnostics |
| `80-panel.js` | 75 | public `setUseNitro`, `createPanel`, `updatePanel`, `parseNtUserXp` |
| `80a-panel-layout.js` | 1,168 | `createPanelImpl` and panel layout |
| `80b-panel-live.js` | 1,042 | season, race focus and live numbers |
| `80c-panel-update.js` | 854 | `updatePanelImpl` refresh path |
| `80d-panel-history.js` | 161 | `renderHistory` |

`npm test` runs `node tools/panel-map.js --check`, which verifies the total line
count and every row below against `src/80-panel.js`.

## `80-panel.js`

The file is **75 lines**. It keeps the names that tests read in the fragment
where they look for them. The two large bodies live in the layout and refresh
fragments.

| Line | Kind | Name | Lines to the next declaration |
| --- | --- | --- | --- |
| 3 | fn | `setUseNitro` | 15 |
| 18 | fn | `setNitroStrategy` | 17 |
| 35 | fn | `createPanel` | 4 |
| 39 | fn | `updatePanel` | 4 |
| 43 | fn | `parseNtUserXp` | 33 |

## Full map

```bash
node tools/panel-map.js 80-panel.js --md
node tools/panel-map.js 80a-panel-layout.js --md
node tools/panel-map.js 90-queue.js --nested --md
```

The first command prints the public names. The second prints the layout body.
The third prints the functions inside `runQueue`, with the names each one
closes over, to decide what state has to travel with a split.
