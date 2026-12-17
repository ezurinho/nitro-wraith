# Round 76 (8.14.306): achievements rewards

## Gap found

Nitro Type lists earned achievements on `nitrotype.com/achievements`, each with
its own Claim button until the reward is collected. Greasy Fork scripts checked
in December 2026 (Mystery Box Auto Claim, Nitro Type Toolkit, Mod Suite, race
info footers) claim the daily reward, close challenges or display progress; none
claims the achievement rewards for you, and nitro-wraith did not touch that page.

## What shipped

- `src/37-achievements.js`: pure helpers that read the achievement list
  (data-achievement-id / data-achievement / data-id cards and their Claim
  buttons), classify each row as claimed, ready or locked, summarize them and
  build the one-line LOG text (`achievements rewards: 3 claimed · 2 left ·
  ready`). Claim URLs try the v2 path first and the legacy
  `/api/achievements/claim/id/<id>` second, with the session bearer token and
  the `x-uid` header from its `sub` claim.
- `src/90-queue.js`: `handleAchievementsOnce` runs from the queue heartbeat
  only on `/achievements` (or when such cards are on the page). It presses the
  site's Claim button for the first ready row, or calls the claim API when the
  row has an id and no usable button. One claim per look; the next look waits
  a human gap drawn from `CONFIG.achievements.gapMs` (2.5-6.5 s, floor 2 s).
  HTTP 429 backs off 15 minutes, a refused claim retries after 30 minutes, a
  signed-out session or an empty list waits for the next look. CAPTCHA is left
  to the player, as everywhere else in the script.
- Panel LOG card `Achievements rewards`: unclaimed, claimed, last claim time
  and id, an on/off switch (prefs key `achievements`, also carried by config
  export/import) and a `claim now` button that runs one forced look.
- `tests/unit/achievements.test.js` pins the helpers (9 checks); the first
  live harness run on 8.14.306 passed 501/501 checks.

## Limits

- The claim endpoint shape is taken from the public 2018 API notes
  (ifvictr/nitrotype.js) and the current v2 bearer pattern; the live response
  was not probed from this machine because it needs a signed-in account. A
  missing route falls through to the next candidate and a refusal is never
  counted as a claim.
- The DOM selectors match the card attributes used by the unit fixtures; the
  live `/achievements` markup was not fetched signed-in either. Check the card
  on a real account: `docs/VERIFY.md` Round 76.
