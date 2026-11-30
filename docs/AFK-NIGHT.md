# AFK night

One lane only: the repository. One cycle every 10 minutes takes the next item
from the backlog, implements it, verifies it, commits it, pushes it, and records
what happened in `docs/CYCLE-LOG.md`. The older `docs/NIGHT-LOG.md` is a frozen
record pinned in `docs/ARCHIVE.md`; this cycle never edits it.

There is nothing to start by hand and nothing the user has to leave open except
the app. `tools/afk-night.ps1` exists to launch the userscript in a real
browser, but it is not part of this night: here we only work on the code.

## The cycle

1. Read this file and `docs/CYCLE-LOG.md`. State lives on disk, not in chat.
2. Take the next backlog item. If the previous one was left half done, finish it
   before opening another.
3. One bounded fix. If it does not fit in one coherent commit, reduce the scope.
4. Verify: `npm test` always green; `npm run check` if `src/` changed;
   `npm run visual` if the UI changed, but only on Windows, where the committed
   baselines were taken (other platforms are expected to differ). `npm run
   test:live` needs `CHROME_PATH` pointing at a Chromium binary. The bench runs
   `--headless=new` with a temporary profile, so it never opens a window. The
   visual gate itself is the separate `.github/workflows/windows.yml` workflow,
   not part of `npm run check`.
5. Commit (`Conventional Commits`, English, one fix per commit) and push to
   `main`.
6. Add an entry to `docs/CYCLE-LOG.md` with the time, item, verification with
   real numbers, hash, and next item.

Rules the cycle never crosses:

- Never `--force` from this cycle and never touch other remotes. The one-time
  attribution cleanup of 2026-11-30 was a maintainer action outside the cycle;
  it is not a precedent for the nightly work.
- Nothing is committed while `npm test` is red.
- Visual baselines are not accepted just to turn the gate green: first confirm
  the panel is correct, then regenerate with `--only`.
- Never a visible browser, never the userscript in a real browser, never the
  user's Chrome profile.
- Two failures in a row on the same item: mark it `blocked` in `CYCLE-LOG.md`
  and move to the next one. Run `git checkout -- .` before ending the cycle.
- If the tree has uncommitted changes at the start that do not come from a
  `CYCLE-LOG.md` entry (a cycle cut short by an app restart), do not commit them
  blindly: `git stash push -m "cycle cut at HH:MM"`, record it in the log, and
  continue with the next item. A dirty tree at startup is the easiest way for
  the night to derail silently.
- If the remote rejects the `push` (another hand published a release while the
  cycle was working): `git fetch origin`, `git rebase origin/main`, run
  `npm test` and `node tools/build.js --check` again —a remote release rewrites
  the version and the artifact, so what was green can stop being green— and push
  again. Never `--force`.

## Backlog, in order

1. ~~Split the CSS out of `src/80-panel.js`~~ — done: `src/79-panel-css.js`,
   byte-identical CSS.
2. Split `80-panel.js` **by functions, not by headings**: most of it is
   `createPanel` and `updatePanel`. The HTML template and the event wiring live
   inside them, so "views" are not boundaries. The current line numbers and
   sizes are in `docs/PANEL-MAP.md`, and `npm test` fails when that map goes
   stale (`node tools/panel-map.js --check`).
3. Split `src/90-queue.js` (~5k lines).
4. Split `tests/live/run.js` (~7.9k lines).
5. ESLint (`no-undef`, `no-unused-vars`, `eqeqeq`) over `tools/` and `tests/`,
   gated by `npm test`.
6. ~~A CI job for `npm run visual`~~ — done: `.github/workflows/windows.yml`
   runs the visual gate on Windows, where the committed baselines were taken.
7. ~~Drift of ~300 px between runs in the 6 theme captures and `log · idle`~~ —
   done: the notice ring and the displayed target are pinned before capture;
   the normal Windows run compares 24/24 shots with zero changes.

## Morning

1. `git log --oneline --since="yesterday"` — what was committed.
2. `docs/CYCLE-LOG.md` — what was tried and what stayed blocked.
3. `npm test`, `npm run readme:check` and `npm run release:check`, plus the
   latest Windows visual workflow run. The visual gate is not part of
   `npm run check` and only matches on Windows.

## Shutdown

Disable the `Nitro wraith · nightly cycle` task in the app scheduler. There is no
command to delete it from chat.
