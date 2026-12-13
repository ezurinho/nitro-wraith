# Round 53 research

Date: 2026-12-13.

## 1. The race panel must be light in every state

Source: W3C WAI, "Understanding Success Criterion 1.4.11: Non-text Contrast"
https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast

Source: W3C WAI, "Understanding Success Criterion 1.4.3: Contrast (Minimum)"
https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum

What to borrow: text and the marks that carry data need contrast against their
own background. The large panel only exists inside the race frame. Its light
skin used to switch on with `data-state="running"` or `"paused"`, so the panel
was black before the first key and after a stop. The fix ties the light skin to
the frame itself (`data-race="1"`), not to the typing state. A folded panel and
a re-render keep the same attribute.

Why it fits: the panel sits over a moving race page. A black card with dark
text in the waiting state is the bug users reported. One attribute also makes
the check simple: every state uses the same palette.

## 2. Wait for the claim button with an observer, not a poll

Source: MDN, "MutationObserver"
https://developer.mozilla.org/en-US/docs/Web/API/MutationObserver

Source: MDN, "MutationObserver: observe() method"
https://developer.mozilla.org/en-US/docs/Web/API/MutationObserver/observe

What to borrow: watch the smallest stable root for child changes and react when
the node appears. The claim path polled every 200 ms for up to 1.8 s. The site
paints the gold button after the card, so the poll added latency and missed a
late paint. The fix resolves on the first mutation that brings the button, with
the old timeout as a fallback.

Why it fits: the Mystery Box is a one-shot daily reward. A late or missed press
is the "auto-claim is broken" report. An observer is cheap while the garage is
idle and reacts on the same frame as the site.

## 3. A failed claim must not block the page forever

Source: Nitro Wiki, "Mystery box"
https://nitro.fandom.com/wiki/Mystery_box

Source: Stripe, "Idempotent requests"
https://docs.stripe.com/api/idempotent_requests

What to borrow: the box is a garage reward with a long cooldown (about 21 h),
so one bad press must not spend the day. The old guard remembered a failed
attempt on the current page and never tried again until a reload, even after
the site showed `Claim Now!`. The fix keeps the single-flight rule, adds a
press stamp on the button so the same node is not pressed twice, and lets a
new attempt after the retry window. A millisecond epoch from the site is read
as milliseconds, not multiplied into the far future.

Why it fits: retries stay bounded and the side effect stays one per press.

## Three ideas for this repo

1. **Race skin in every state.** One `data-race="1"` attribute on the panel
   root, one CSS selector, and a unit test that fails if waiting or stopped
   loses the light palette.
2. **Claim path with a real wait and a press stamp.** MutationObserver for the
   late button, a `__ntaPressAt` stamp on the node, a retry window after a
   failed attempt, and a millisecond-safe countdown parser.
3. **Last-ten form strip.** A flat inline SVG on Live: one bar per recent race,
   a dashed target line, and a caption with the average and the number of races
   on target. Real saved data, theme colours from CSS, no new storage.
