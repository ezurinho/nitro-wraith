# RGB proof — before and after a panel restart

Command: `npm run rgb:proof` (2026-12-16, v8.14.295). The harness opens the panel on the
rgb skin, removes the visual freeze, captures `t0` and `t1` 3.2 s apart, then
reloads the page and captures `t2` and `t3` 3.2 s apart with no theme click in
between. The saved skin must come back as rgb and keep animating.

## Captures

| moment | file | title colour | hue |
| --- | --- | --- | --- |
| before restart, first | `rgb-proof-t0.png` | `rgb(249, 132, 118)` | 6.37 |
| before restart, 3.2 s later | `rgb-proof-t1.png` | `rgb(205, 249, 118)` | 80.25 |
| after restart, first | `rgb-proof-t2-after-restart.png` | `rgb(249, 143, 118)` | 11.25 |
| after restart, 3.2 s later | `rgb-proof-t3-after-restart.png` | `rgb(194, 249, 118)` | 85.12 |

All four PNGs are in `docs/renders/`. `tools/rgb-proof.js` decodes the PNGs in
Node, requires four different sha256 digests, and requires real changed pixels
in both pairs:

- before restart: 470778 of 868672 pixels changed, peak channel delta 231
- after restart: 34586 of 887488 pixels changed, peak channel delta 665

The live check in `tests/live/run.js` also reloads on rgb and asserts the
stored theme, the running `nt-rgb-hue` animation and a moving title colour.
`tools/rgb-proof.js` compares the two pairs again after the harness exits; any
transparent title, frozen hue or lost skin fails the command. The proof uses a
headless browser harness; no visible window is opened.

SHA-256 prefixes of the four captures: `b4f4c60cc8a6` (t0), `bca486321cad` (t1), `87e835c8119a` (t2 after restart), `eda696c16343` (t3 after restart).
