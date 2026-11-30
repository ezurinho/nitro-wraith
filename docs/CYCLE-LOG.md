# Cycle log

Live log for the AFK night cycle described in [`AFK-NIGHT.md`](AFK-NIGHT.md).
Each entry records the time, the backlog item, the verification with real
numbers, the commit hash and the next item.

The 2026-11-24 working log is [`NIGHT-LOG.md`](NIGHT-LOG.md). It is a frozen
record pinned in [`ARCHIVE.md`](ARCHIVE.md) and is never edited by this cycle.

## 2026-11-30 · 15:59

- Item: clear the visual target pin instead of pinning 0 WPM, gate the panel map
  and publish 8.14.98.
- Verification: `npm test` 86/86, `npm run test:live` 422/422, Windows visual
  run `46515870988` green, release 8.14.98 published.
- Commits: `334016d` (fix), `86ea7b8` (release), `708db86` (docs).
- Next: split `createPanel` and `updatePanel` by function, using
  [`PANEL-MAP.md`](PANEL-MAP.md) for the current sizes.
