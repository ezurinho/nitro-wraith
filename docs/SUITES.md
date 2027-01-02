# Suites

`npm run check` is what CI runs on every push; the other commands are separate
because they need a browser, a baseline or a real account.

| Command | What it runs | Where |
| --- | --- | --- |
| `npm test` | build check, lint, panel-map and archive checks, 122 unit test files, then `tests/live/live.test.js` | `check.yml`, every push |
| `npm run test:coverage` | the same suite under the 60/57/43 coverage floor | `check.yml`, after the static checks |
| `npm run test:live` | the CDP harness against a real Chrome and the live site | `check.yml`, after the coverage floor |
| `npm run test:browsers` | the same bundle in Firefox and WebKit, in the Playwright image | `check.yml` `browsers` job |
| `npm run visual` | 30 seeded captures compared with the pixel baselines | `windows.yml`, after the suite |
| `npm run test:live` (screenshots) | panel theme captures uploaded as an artifact | `screenshots.yml`, manual |

A change that only edits `src/` still needs `npm test`; a panel change also
needs `npm run visual` and, if the layout moved, `npm run visual:accept` on the
platform whose baselines you are updating.
