# Round 52 research

Date: 2026-12-13. Short pass: the Round 51 sources still hold, and this round
adds one source for the header change.

## 1. Keep the race number visible when the panel folds

Source: W3C WAI, "Understanding Success Criterion 2.4.11: Focus Not Obscured"
https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum

Source: W3C WAI, "Understanding Success Criterion 4.1.3: Status Messages"
https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html

What to borrow: content the user needs must not be hidden by other content that
the author placed on top. A race overlay is read in one look, and folding the
panel used to remove the race number with the rest of the Live view. The fix
puts the same number in the header, outside the folding body. It is plain text,
not a live region, so it does not interrupt a screen reader on every race.

Why it fits: the number says which race the panel describes. It must survive
the fold, a view change and the narrow layout.

## 2. One version value, checked by the release tool

Source: Semantic Versioning 2.0.0
https://semver.org/

What to borrow: one public version string, and one check that every marker
agrees. The constant in `src/10-config.js` was one patch behind the userscript
header (`8.14.273` against `8.14.274`), so the panel printed the old number.
`tools/release.js check` already compares the header, the constant, the package
and the lock file. The fix makes that check pass instead of hiding the drift.

Why it fits: the update check and the panel read the same constant. Two values
make a release look newer than the code that runs.

## 3. One claim, still

Source: Stripe, "Idempotent requests"
https://docs.stripe.com/api/idempotent_requests

Source: MDN, "Web Locks API"
https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API

What to borrow: a repeated request must not repeat the side effect. The queue
keeps one owner flag around the claim and records a skip when a second tick
arrives. Round 52 re-runs the browser test with `nta:claimTrace=1`; it counts
one scheduled click and one press for two simultaneous calls.

Why it fits: the box is a one-shot daily reward. A second press can spend the
attempt and hide the real answer from the site.
