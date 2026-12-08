# Module map

Generated from the current source with `node tools/panel-map.js 80-panel.js --md`.
The tool prints one row per top-level declaration and the lines it occupies up
to the next declaration. It exists to choose a split by name, because section
headings are not reliable boundaries: the "Panel theme" section dragged in TUNE,
health and configuration filters, and "Season tracker" dragged in the panel
refresh loop and the live pace.

`npm test` runs `node tools/panel-map.js --check`, which fails when the total
line count or any row below stops matching `src/80-panel.js`.

## `80-panel.js`

The file is **5536 lines**. The largest declarations are not "views": they are
two functions plus a few report and render helpers.

| Line | Kind | Name | Lines to the next declaration |
| --- | --- | --- | --- |
| 2466 | fn | `createPanel` | 890 |
| 4624 | fn | `updatePanel` | 741 |
| 2005 | fn | `siteAcceptanceSnapshot` | 23 |
| 2028 | fn | `diagnosticReport` | 238 |
| 1656 | fn | `paintLogLists` | 134 |
| 1872 | fn | `importConfig` | 133 |
| 5420 | fn | `renderHistory` | 120 |

`createPanel` holds the HTML template and the event wiring, and `updatePanel`
holds the refresh path; splitting "by view" (garage, TUNE, LOG) forces a change
inside both. A split by headings would move unrelated code, which is what
happened on the first attempt.

## Full map

```bash
node tools/panel-map.js 80-panel.js --md
node tools/panel-map.js 90-queue.js --nested --md
```

The first command prints the full declaration table for the panel. The second
prints the functions inside `runQueue`, with the names each one closes over, to
decide what state has to travel with a split.
