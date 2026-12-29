# Deep Research and Audit: NITRO WRAITH 8.14.78

> **Archive status (2026-11-30):** this audit covers 8.14.78. It is kept as a
> historical record, now in English, not as current documentation.
> Current release: 8.14.89.

> Generated: 2026-11-24 · Depth: deep · Sources: 33 · Review: read-only
>
> **Remediation addendum:** R1 was fixed on branch `fix/release-workflow-injection` with semver validation and passing values through the environment; R9 was fixed in the header, README and documentation. R2 and R3 remain open. The grade stays at **6.6/10** until a new audit of those two critical items.
>
> **Second addendum (8.14.80):** the fail-open part of R3 was fixed: Web Locks unavailable and lease storage errors now return `false`, the queue waits and the rescue does not mark a turn without a lease. The non-atomic part of the lease remains open.
>
> **Third addendum (8.14.81):** when an account change is detected, history, session, pace streak, batch, day, box, stops, DQ, login and calibration are erased; theme, pace profile and preferences are kept. Revalidation of async requests in flight remains open.
>
> **Fourth addendum (8.14.82):** calibration checks identity again after every `await` and before persisting/applying; the results listener ignores and detaches if the race user changed. The non-atomic lease remains open.
>
> **Fifth addendum (8.14.83):** all queue actions go through `runTabAction()`, which holds a short Web Lock `nta:tab-action` during revalidation and the start of the click/navigation/request. A real two-tab test shows that only one callback runs. The localStorage lease remains advisory state, not authority.

## TL;DR

NITRO WRAITH 8.14.78 is one of the best documented and tested Nitro Type userscripts in the public ecosystem, but the audit finds three critical risks: the release workflow interprets Gist text as shell, state is not isolated per account, and multi-tab exclusion fails open. Its competitive position is strong in transparency, interface, tests and maintenance, and weak in adoption, update verification and real concurrency guarantees.

The weighted grade is **6.6/10**. It is not an empty functionality score: 411/411 Chrome checks, 18/18 Firefox/WebKit and 24/24 visual captures pass, but those suites do not cover the critical production contracts, account changes or coordination failures.

## Executive Summary

The review was done on `main` at commit `cd05c45` (`release: 8.14.78 [skip ci]`), with a clean tree and synchronized sources. The artifact published on GitHub and the Gist are byte-for-byte identical: 1,117,809 bytes and SHA-256 `2c51c72353ad390ea45b1d4f725664a993d68afbc538489a9434bb41599aff71`. GreasyFork publishes version 8.14.78, although its installable file differs by 42 bytes, which corresponds to the metadata the platform injects [2][3][4].

The main strength is engineering: 22 ordered fragments, a single IIFE, no runtime dependencies, read-only local API, extensive documentation, multi-engine CI, visual regression and a release discipline rare in this niche [25][26][28][29]. Compared with competitors such as 536103, 552185 or 591238, Wraith offers a much more complete feature surface: session limits, breaks, queue, TUNE, garage, challenges, AFK, results and an accessible UI by design. Most of those rivals publish readable code, but no tests or a comparable maintenance cycle [5][6][8].

The main weakness is not in how the panel looks, but in the boundaries between modules. The lease and the Web Lock are not atomic and fail open; history, session, limit and ban state is not separated per account; several recovery paths can rearm the bot after a stop; and result packets can attach to a later race. These are failures with a direct effect: double typing, cross-account data, diverging statistics and DQ risk [30][31][32].

The publishing chain also contains a critical finding: `release.yml` copies the first `@version` line from the Gist to a GitHub Actions output and then interpolates it directly inside a shell script. A compromised Gist can inject command substitution into a runner with `contents:write`. Synchronization also compares version only, not content, and the update fallback accepts a higher version without a hash, signature or pinned revision [27].

The policy context is unambiguous: Nitro Type published an official policy stating that botting leads to an immediate lifetime ban; its terms prohibit bots and automation software, and support describes automatic bans with administrative discretion [16][17][18]. No UI, human pace or concurrency improvement makes automation allowed. Wraith's defensible advantage is transparency and software quality, not a promise of undetectability.

## 1. Current state and direct competitors [Confidence: High]

### 1.1 NITRO WRAITH position

The repository was created on November 13, 2026 and, at the time of this review, had one star, no forks and no watchers. Release 8.14.78 recorded one userscript download and none for the metadata; GreasyFork showed zero installs and zero ratings [1][2][3]. These are launch numbers, not a quality measure. They serve to remember that Wraith does not yet have social validation comparable to its rivals.

Where it does lead is in surface and evidence. The README documents installation, update, canary, rollback, privacy, local API, security and development. `DESIGN.md` turns design rules into a contract: tokens, visible focus, reduced motion, no invented metrics and zero DOM writes at rest. The Chrome suite runs 411 checks; Firefox and WebKit nine per engine; and the visual matrix 24 captures [25][26][29].

### 1.2 Direct competitors

**591238 — Auto Typer 109–131 WPM.** It is the closest rival in intent: draggable panel, configurable WPM and accuracy, "Legit" mode, Gaussian pace, error budget and adjustment based on the rival's progress. Its code speeds up to 145–169 WPM and, with a 15% random chance, pauses for 3.5–5.5 seconds at 85% of the text. That chance does not detect real position; it simply simulates pace variation. It includes 25–50 second breaks every 6–9 races and no public test suite [5].

**536103 — Auto Typer NEW 2025.** With 5,141 installs, it is the adoption leader among the auto-typers inspected. Its configuration requires editing constants and clearing `localStorage` from the console. It generates WPM and accuracy sequences, applies deviation correction and reloads the page four seconds after finishing. It has no interface, session limits, breaks or tests [6].

**552185 — Nitro Type auto typer.** It is the smallest, about 7 KB. It sets 40–50 WPM by day and 30–40 by night, 97% accuracy, pauses and synthetic mouse movement. Its public API is limited to `start()` and `stop()` in the console. It includes no session limits, UI or tests [8].

**571935 — Auto Type Hack "UNDETECTABLE".** Its name makes a promise the code does not prove. In addition, when `player_token` exists, it overwrites saved settings with extreme values, which explains why its controls are ineffective for logged-in users. It is an example of why marketing and functionality must be separated [7].

**PrabhakarRai — Nitro Typer 5.5.1.** Its repository is public, but the userscript uses two `eval(atob(...))` loads, remote jQuery and broad GM permissions. The update URL points to `/master`, although the main branch is `main`; currently the remote resource still resolves, but that implicit dependency is fragile. It publishes no tests or releases, and its "Ban Protection" claim is not auditable [9].

**UltraTypeBot.** It has 39 stars and 60 forks, an API for extensions and distribution as a userscript and extension. However, the last commit is from February 1, 2023. The userscript loads `OUT.js` from RawGit and the core includes libraries and a proprietary stats script. It is a historical API reference, not a current example of maintenance or supply chain [10][14].

### 1.3 Comparison matrix

| Criterion | NITRO WRAITH 8.14.78 | 591238 | 536103 | 552185 | PrabhakarRai | UltraTypeBot |
|---|---|---|---|---|---|---|
| Adaptive pace | Account, dynamic ceiling, official WPM | Rival and deviation | Sequences and correction | Day/night | Not verifiable | Configurable random |
| Limits and breaks | Session, XP, hours, DQ, calendar | Simple break | No | No | Not verifiable | No |
| UI | Panel, garage, TUNE, LOG, themes | Simple panel | Console | Console | External/not verifiable | Overlay and extension |
| Public tests | 411 + 18 + 24 | Not found | No | No | No | No |
| Maintenance | Daily release, 8.14.78 | 2026-08-14 | 2025-05-15 | 2025-10-10 | 2026-05-02 | 2023-02-01 |
| Transparency | Full source, MIT, no runtime deps | Readable, MIT | Readable, MIT | Readable, MIT | Obfuscated, remote jQuery | Remote loader, proprietary stats |
| Visible adoption | 0 GreasyFork, 1 star | 138 installs | 5,141 | 1,008 | 1 star | 39 stars/60 forks |

The conclusion is not that Wraith "wins" in the bot category. Its advantage is that it runs the project like maintainable software: documentation, tests, reproducible release and explicit limits. The disadvantage is that this discipline has not yet turned into a user base or enough independent verification.

## 2. Ecosystem, distribution and maintenance [Confidence: High]

### 2.1 Distribution

Wraith is available on GitHub, Gist and GreasyFork. The Gist is a mutable mirror, not a signature. GitHub and Gist match byte for byte; GreasyFork matches in version and functional code, with a metadata difference injected by the platform [2][3][4]. Redundancy is useful for discovery and recovery, but each channel adds an update surface that must be verified by content.

GreasyFork sorts by daily installs and the Nitro Type directory gathers about 220 scripts [13]. Wraith starts at a discovery disadvantage: zero installs against 5,141 for 536103 or 1,008 for 552185. Its README and listing are clear, but they need social proof, current captures and a visible feedback flow.

### 2.2 Mod integration

Mod Menu 570117 is the most useful benchmark in the ecosystem. Its version 4.0.3, updated on November 16, 2026, has 529 installs and a real integration contract: each module publishes a manifest at `ntcfg:manifest:{module-id}`, with sections, typed fields, actions, notes and keymaps. Changes propagate through `ntcfg:change`, reflected storage and optional global restart [11].

Wraith already exposes `window.NitroWraith` with read-only snapshots, but it does not publish an `ntcfg` manifest. The opportunity is to turn that API into a declarative adapter: expose pace profile, custom WPM/accuracy, AFK, keep-alive, stickers, notifications and movement without providing arbitrary setters or remote execution. It would be a differentiation from UltraType, whose API is imperative and documented mainly through examples [14].

### 2.3 Maintenance

The release cycle is automated and fast. The workflow checks synchronization, prepares the bump, updates the Gist and publishes assets. It is a strength, but it also produces a new version for every merge that touches `src/`; several 8.14.x versions were published in a single day [2]. For a project with early adoption, that volume can make support and rollback harder if there is no clear canary and stabilization policy.

The visible debt includes `package-lock.json` at 8.14.74 while `package.json` is at 8.14.78. It does not break the runtime, but it prevents "all versions match" from being a literal statement. It is also worth protecting `main`, pinning actions by commit SHA and the Playwright container by digest, and enabling dependency security updates.

## 3. Critical evaluation [Confidence: High]

### 3.1 Correctness and concurrency — 5.0/10

**Critical C1 — Shared state between accounts.** History, session, limit, batch, DQ, box and preference keys are not separated per account [31]. `ensureCalibrationAccount()` clears calibration only; the rest of the state survives a user change. In addition, async account reads do not revalidate identity after the `await`, and the results listener captures `userId` only once [31][32].

Effect: changing accounts can inherit races, XP, limits, streaks, bans, boxes and goals from another person. A calibration from A can end up applied to B. In a shared browser, history can also leak previous performance.

**Critical C2 — Non-atomic, fail-open multi-tab exclusion.** `acquireTypingLock()` returns success when Web Locks is unavailable. `claimTabLease()` does separate read, check and write, and returns success if `localStorage` fails. Lease renewal and release do not validate a complete owner token. The lock check happens before waiting, but not immediately before sending each key [30][32].

Effect: two tabs can believe they own the turn, write at the same time, claim boxes or navigate simultaneously. A storage failure silently disables exclusion. A stale sibling can delete a new lease.

**Important I1 — Stop is not durable on every path.** `runAuto()` clears `session.stopped` and boot calls it without checking a persistent stop. Login recovery also rearms the queue, and some "Race Again" retries click before the next stop check [32].

Effect: a full reload or a recovery can resume the bot when the user expected it to stay stopped.

**Important I2 — Result packets are not tied to a race.** `pendingResult` and `pendingServerWpm` attach to the next available row. `clearHistory()` does not clear them. A merge with `Object.assign` can overwrite cash or XP with zero. Official WPM corrects history and batch, but not all daily or closed aggregates [32].

Effect: late results can contaminate another race, erase rewards or produce diverging averages between session, day and batch.

**Important I3 — Some in-race failures release the protection.** Certain CAPTCHA timeouts or stalled races call `panic()`, which releases lock and lease while the race is still alive [32].

Effect: another tab can take control or the account can receive a DQ for inactivity just when the system was trying to protect it.

**Minor M1 — 100% accuracy with a minimum budget of one error.** The error model uses a floor of one. A 100% target can intentionally induce a mistake [32].

**Minor M2 — O(n²) nitro selection.** `nitroTarget()` walks all words before checking whether it is off or exhausted, and is called per key. In long races the accumulated work is unnecessary [32].

### 3.2 Security and supply chain — 4.5/10

**Critical C3 — Shell injection from the Gist in release CI.** `release.yml` reads the first `@version` line from the Gist and stores it without validation. It then inserts `${{ steps.gist.outputs.GIST_VERSION }}` directly inside a shell script [27]. An attacker with control of the Gist can include command substitution in that value and run code in a runner with `contents:write`.

Effect: compromise of the userscript channel escalates to compromise of the repository and releases. Tampermonkey confirmation does not protect the runner.

**Important I4 — Mutable fallback without authenticity.** The updater accepts a higher version from the Gist without a digest, signature, pinned revision or expected hash. Auto-update is on by default and navigates to the file after a countdown [27].

Effect: a compromised Gist account or token can serve arbitrary code with a higher version. Tampermonkey asks for confirmation, but it does not authenticate the content.

**Important I5 — Version-only synchronization.** The workflow considers the Gist synchronized if `@version` matches. It updates the Gist before publishing GitHub and reuses existing tags without checking that they point to the verified HEAD [27].

Effect: malicious or corrupt content with the same version can be accepted as valid; a partial failure leaves channels mixed; a reused tag can falsify provenance.

**Important I6 — Security metadata contradicts the real ceiling.** The header and README say "hard 120 WPM ceiling", but `ceilingFor()` derives a ceiling up to 300 WPM based on the account top [31]. The tests explicitly expect 223 and 300.

Effect: the user gets a limit promise that does not match the behavior. This is material for account risk and trust.

**Minor M3 — Inaccurate update documentation.** `SECURITY.md` says the checks open a new tab and never install automatically; the code uses `location.assign` in the same tab after the countdown, although Tampermonkey still confirms.

**Minor M4 — Incomplete CI hardening.** `main` is not protected; actions use mutable major tags; the container is not pinned by digest; Dependabot security is disabled; and the lockfile keeps an older version.

### 3.3 Tests and CI — 8.5/10

The official suite passes: synchronized build, 2/2 palette, 25/25 queue, 86/86 CLI, 411/411 Chrome, 9/9 Firefox, 9/9 WebKit and 24/24 visual. It is an excellent base and better than every competitor inspected.

The limitation is in the contract, not the quantity. `tests/live/run.js` and `tests/browsers/smoke.js` serve simulated HTML and API. There is no read-only canary against production that verifies real fields, DOM changes, authentication, rate limits or results behavior. Multi-tab tests also do not cover Web Locks failures, blocked storage or account changes during awaits.

### 3.4 UI/UX and accessibility — 7.5/10

The UI is visually consistent, themed, responsive at normal widths and has visible focus. Tokens share a palette between panel and garage, and the design contract requires zero DOM writes at rest. The visual review and multi-engine smoke pass.

**Important I7 — "Calm" motion does not cover everything.** RGB hue, border, title and pulses keep animating with `data-motion="calm"` or `"standard"`. The garage does not get the same motion policy. `prefers-reduced-motion` does work at the OS level, but the in-app preference is not equivalent [33].

**Important I8 — Garage broken in a short/narrow viewport.** At 160×450 CSS px, the panel measured about 128×649 px, with the header off screen and the collapse button outside the viewport. `max-height` is `none` and `overflow-y` is hidden [33].

**Important I9 — Incomplete pace semantics.** The segmented control updates `data-active`, but does not expose `aria-pressed` or `radiogroup`. A screen reader cannot determine the selected profile [33].

**Important I10 — Keyboard and focus in the garage.** Dragging is pointer-only; "Next race" is implemented on a non-focusable `<b>`; collapsing calls `blur()` and loses focus. There is no keyboard parity [33].

**Important I11 — 115% scale does not scale typography.** The option promises to widen panel and text, but only changes width. A stalled race also keeps accumulated WPM/accuracy and can still look "LIVE" except for a small label [33].

**Minor M5 — Outdated docs and captures.** README and DESIGN talk about 322 px/bottom-right; the implementation uses 330 px/bottom-left. Public captures show old versions and limits.

### 3.5 Architecture and performance — 8.0/10

The architecture of 22 fragments in one IIFE is simple, deployable and dependency-free. The UI mounts by views, uses Shadow DOM for isolation and compares before writing. The panel and garage have zero-mutation-at-rest tests.

The debt is in repeated work and lifecycle: O(n²) nitro selection, a perpetual Worker heartbeat even without a lease, Worker timers that are not really canceled and preference saves that can overwrite changes from another tab. They are not visible single-use bugs, but they accumulate CPU, wakeups and state risk.

### 3.6 Release and maintenance — 8.5/10

The release is automated, assets exist, the tag points to the right commit and all three channels publish 8.14.78. README, CHANGELOG and badge are updated. GreasyFork is already linked and the public profile uses `ezur`, with no real name or visible email.

Pending improvements are digest publishing, post-release verification, `main` protection, action/container pinning, lockfile synchronization and a version policy that does not confuse frequency with stability. Adoption is still low: zero GreasyFork installs, one GitHub star and no forks.

## 4. Weighted grade

| Category | Weight | Grade | Rationale |
|---|---:|---:|---|
| Correctness and concurrency | 25% | 5.0 | Accounts not isolated, fail-open lease, non-durable stop, results not tied to race |
| Security and supply chain | 20% | 4.5 | Strong runtime privacy, but release CI injection and mutable fallback without integrity |
| Tests and CI | 20% | 8.5 | 411 + 18 + 24 green; missing production canary and multi-tab failure tests |
| UI/UX and accessibility | 15% | 7.5 | Solid UI; motion, narrow garage, ARIA and keyboard pending |
| Architecture and performance | 10% | 8.0 | Modular, no deps, zero idle DOM; timers and O(n²) nitro |
| Release and maintenance | 10% | 8.5 | Releases and channels synchronized; hardening and adoption pending |
| **Total** | **100%** | **6.6/10** | Strong product with three critical blockers |

The grade does not erase previous work: it means that the "production-safe" bar is higher than the "impressive demo" bar. Wraith is already very close to the first group in presentation and tests; the current critical items are concentrated in coordination, accounts and publishing.

## 5. Verifiable action plan

### Quick wins — 1–2 days

- [ ] Validate `GIST_VERSION` with a strict semver version expression and pass remote values through the environment, never through shell interpolation.
- [ ] Fix the 120 WPM metadata or document the dynamic ceiling accurately; regenerate public captures.
- [ ] Make unavailable Web Locks and storage errors fail closed: pause, warn and send no keys.
- [ ] Revalidate lease, standby and lock immediately before each key, navigation and box action.
- [ ] Respect `session.stopped` before boot, login recovery, reload, retries and deferred actions.
- [ ] Add `aria-pressed`/`radiogroup` to the pace selector and turn "Next race" into a real button.
- [ ] Apply `data-motion` to the garage and suppress RGB/pulses in calm/standard.
- [ ] Synchronize `package-lock.json` and protect `main` with required checks.

### Structural work — 3–7 days

- [ ] Separate per account: history, counters, limits, DQ, ban, box, batch and calibration; revalidate identity after every await.
- [ ] Tie results and official WPM to a `raceId` with TTL; ignore zero overwrites; reconcile all aggregates.
- [ ] Rewrite lease/lock as a critical section with owner token, timeout and revalidation after acquisition.
- [ ] Add stress tests with two tabs, blocked Web Locks, blocked `localStorage`, account change and reload.
- [ ] Publish SHA-256 hashes and a release manifest; verify GitHub, Gist and GreasyFork by digest.
- [ ] Add a read-only production canary that validates real DOM/API without automating races.

### Debt that requires characterization

- [ ] Measure the real cost of `nitroTarget()` and cache per race.
- [ ] Inventory and cancel Worker timers when there is no lease or the session is stopped.
- [ ] Unify preference saves with merge/compare under lock to avoid lost updates.
- [ ] Define a motion matrix for six themes, three levels, two panels and `prefers-reduced-motion`.
- [ ] Design a read-only/limited-scope `ntcfg:manifest` adapter for Mod Menu.

### Verifiable criteria for 10/10

1. No open Critical or Important finding.
2. A/B test proves total isolation when changing accounts, even during calibration and async results.
3. Multi-tab stress proves at most one key, navigation, DQ or box at a time, even with lock/storage failures.
4. Stop survives reload, bfcache, login recovery and deferred callbacks.
5. Race-tied results do not contaminate other rows or produce diverging aggregates.
6. Updates verified by digest, with immutable tags and assets and post-verified publishing.
7. Accessibility and viewport matrix 160/200/300/360 px and 300/450 px with no clipping or inaccessible controls.
8. Production canary validates real contracts without running automation.
9. Official suite green and published evidence of performance, memory and zero idle DOM.

## 6. Open questions and caveats

- No official source was found that defines DQ criteria for cheating; the official policy does prohibit bots and announces a lifetime ban, but not guaranteed instant detection [16][17][18].
- Install, star and download figures are point-in-time snapshots; they do not equal active users or satisfaction.
- The cryptomining accusation against UltraType in issues is not verified and must not be treated as fact.
- No exploitation test was run against CI and the Gist was not modified; the shell finding is based on the data flow and harmless local reproduction.
- The UI review used extra probes in Firefox, but not a full screen-reader session.
- The report does not authorize or recommend evading Nitro Type's policy. Its purpose is to evaluate software and risk.

## 7. Methodology

Depth deep. Four retrieval agents ran in parallel for competitors, policy, userscript engineering and ecosystem; a verification agent checked nine high-impact claims; a gap-fill agent recovered the canonical URL of the official botting policy; and a synthesis agent prepared the comparative narrative. Three review agents inspected correctness/concurrency, security/supply chain and UI/accessibility.

The official suite was run locally: `npm run check` finished at 411/411; `npm run visual` at 24/24; `npm run test:browsers` at 9/9 per engine. The GitHub/Gist/GreasyFork review verified version and hashes. No project files were edited during the audit; this report is the only new artifact.

Citation corrections: the official policy uses the canonical URL `/news/read/265/keeping-nitro-safe--fair-for-all`; 536103 had 5,141 installs, not 5,140; the 15% pause of 591238 is random, not position detection; PrabhakarRai's `/master` currently resolves, so it is described as fragility, not as a broken link; GreasyFork is not byte-for-byte identical because of its injected metadata.

## Bibliography

[1] ezurinho — nitro-wraith repository — https://github.com/ezurinho/nitro-wraith — accessed 2026-11-24 — Tier 1.

[2] ezurinho — NITRO WRAITH v8.14.78 release — https://github.com/ezurinho/nitro-wraith/releases/tag/v8.14.78 — accessed 2026-11-24 — Tier 1.

[3] ezur — NITRO WRAITH on Greasy Fork, script 607114 — https://greasyfork.org/en/scripts/607114-nitro-wraith — accessed 2026-11-24 — Tier 1.

[4] ezurinho — NITRO WRAITH Gist mirror — https://gist.github.com/ezurinho/88f8b25546f8bb0ea588291bab8ffa58 — accessed 2026-11-24 — Tier 1.

[5] PowerScripts/Anon2004 — Auto Typer 109–131 WPM + Adaptive Lead/Lag — https://greasyfork.org/en/scripts/591238-auto-typer-for-nitro-type-109-131-wpm-adaptive-lead-lag-control/code — accessed 2026-11-24 — Tier 2.

[6] Anon2004 — Auto Typer for Nitro Type NEW 2025 — https://greasyfork.org/en/scripts/536103-auto-typer-for-nitro-type-new-2025/code — accessed 2026-11-24 — Tier 2.

[7] Pot of Greed — Nitro Type Auto Type Hack UNDETECTABLE — https://greasyfork.org/en/scripts/571935-nitro-type-auto-type-hack-undetectable/code — accessed 2026-11-24 — Tier 2 for code, Tier 3 for safety claims.

[8] King’s group/David Bett — Nitro Type auto typer — https://greasyfork.org/en/scripts/552185-nitro-type-auto-typer/code — accessed 2026-11-24 — Tier 2.

[9] PrabhakarRai — nitro-type-autotyper-bot — https://github.com/PrabhakarRai/nitro-type-autotyper-bot — accessed 2026-11-24 — Tier 1 repository, code opacity noted.

[10] wwwg — UltraTypeBot — https://github.com/wwwg/UltraTypeBot — accessed 2026-11-24 — Tier 1 repository, stale maintenance noted.

[11] Captain.Loveridge — Nitro Type Mod Menu 570117 — https://greasyfork.org/en/scripts/570117-nitro-type-mod-menu — accessed 2026-11-24 — Tier 1.

[12] Greasy Fork — Mod Menu 570117 stats — https://greasyfork.org/en/scripts/570117-nitro-type-mod-menu/stats — accessed 2026-11-24 — Tier 1.

[13] Greasy Fork — scripts for nitrotype.com — https://greasyfork.org/en/scripts/by-site/nitrotype.com — accessed 2026-11-24 — Tier 1.

[14] UltraType — API README — https://github.com/wwwg/UltraTypeBot/blob/master/api/README.md — accessed 2026-11-24 — Tier 1 repository documentation, stale.

[15] UltraTypeBot — public issues — https://github.com/wwwg/UltraTypeBot/issues — accessed 2026-11-24 — Tier 3 community reports.

[16] Nitro Type — Keeping Nitro Safe & Fair for All — https://www.nitrotype.com/news/read/265/keeping-nitro-safe--fair-for-all — published 2024-05-26 — Tier 1.

[17] Nitro Type — Terms of Service — https://www.nitrotype.com/support/tos — accessed 2026-11-24 — Tier 1.

[18] Nitro Type — Support FAQ — https://www.nitrotype.com/support — accessed 2026-11-24 — Tier 1.

[19] Greasy Fork — Rules for posted scripts — https://greasyfork.org/en/help/code-rules — accessed 2026-11-24 — Tier 1.

[20] Tampermonkey — FAQ Q300, page access and security — https://www.tampermonkey.net/faq.php?q=Q300 — accessed 2026-11-24 — Tier 1.

[21] Tampermonkey — Documentation index — https://www.tampermonkey.net/documentation.php?locale=en — accessed 2026-11-24 — Tier 1 index, detailed bodies not verified.

[22] Chrome for Developers — Improving security in Manifest V3 — https://developer.chrome.com/docs/extensions/develop/migrate/improve-security — accessed 2026-11-24 — Tier 1.

[23] MDN — Using shadow DOM — https://developer.mozilla.org/en-US/docs/Web/API/Web_components/Using_shadow_DOM — accessed 2026-11-24 — Tier 1/2.

[24] MDN — Web Locks API — https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API — accessed 2026-11-24 — Tier 1.

[25] NITRO WRAITH — README.md — local `README.md` — reviewed 2026-11-24 — Tier 1 project documentation.

[26] NITRO WRAITH — DESIGN.md — local `DESIGN.md` — reviewed 2026-11-24 — Tier 1 project contract.

[27] NITRO WRAITH — `.github/workflows/release.yml` — local lines 81–105, 124–181 — reviewed 2026-11-24 — Tier 1 primary code.

[28] NITRO WRAITH — `src/README.md` — local module map — reviewed 2026-11-24 — Tier 1 project documentation.

[29] NITRO WRAITH — `tests/live/run.js`, `tests/browsers/smoke.js`, `tests/visual/` — local test sources — reviewed 2026-11-24 — Tier 1 primary code.

[30] NITRO WRAITH — `src/96-guard.js:96–281` — local lock/lease implementation — reviewed 2026-11-24 — Tier 1 primary code.

[31] NITRO WRAITH — `src/30-profile.js:325–427`, `src/10-config.js:850–886`, `src/50-state.js` — local account/calibration/storage implementation — reviewed 2026-11-24 — Tier 1 primary code.

[32] NITRO WRAITH — `src/72-results.js:63–205,715–750,779–794,905–970`, `src/32-history.js`, `src/70-session.js`, `src/60-pacing.js` — local results/session/pacing implementation — reviewed 2026-11-24 — Tier 1 primary code.

[33] NITRO WRAITH — `src/79-panel-css.js:167–249,348–388,1069–1071`, `src/83-panel-html.js`, `src/90-queue.js:1873–1917,1975–1978,2180–2235,2303–2672` — local UI implementation — reviewed 2026-11-24 — Tier 1 primary code.

## Source Extracts

### [1]–[4] NITRO WRAITH distribution

- **Summary:** New repository, automated Release 8.14.78, Gist identical to the GitHub asset and GreasyFork listing at the same version.
- **Key data:** 1 star, 0 forks, 0 GreasyFork installs; userscript SHA-256 `2c51c72353ad390ea45b1d4f725664a993d68afbc538489a9434bb41599aff71`.
- **Source type:** primary project/platform evidence.
- **Credibility tier:** 1.

### [5] 591238

- **Summary:** Simple panel, Gaussian pacing, budgeted errors and adjustment based on rival progress.
- **Key quotes:** `const surgeWpm = Math.floor(Math.random() * 25) + 145;`; `this.isSecondPlaceRace = Math.random() < 0.15;`.
- **Limit:** The final pause is random; it does not prove real position or "anti-ban".
- **Credibility tier:** 2 for code, 3 for marketing.

### [6] 536103

- **Summary:** Configuration by constants and console, 100–125 WPM sequences and reload after race.
- **Key quotes:** `const MIN_WPM = 100;`; `const MAX_WPM = 125;`; `setTimeout(() => window.location.reload(), 4000);`.
- **Credibility tier:** 2.

### [7] 571935

- **Summary:** Readable but inconsistent code; with `player_token` it overwrites settings with extreme values.
- **Key quote:** `WPM_VALUE: parseInt(100000), ACCURACY_VALUE: parseInt(100)`.
- **Limit:** "Undetectable" is not backed by evidence.
- **Credibility tier:** 2 for code, 3 for claims.

### [8] 552185

- **Summary:** Compact 7 KB implementation, day/night pace and pauses, no UI or caps.
- **Key quotes:** `wpmDayMin: 40, wpmDayMax: 50`; `accuracyPercent: 97`; `pausePerRace: 5 + Math.floor(Math.random()*3)`.
- **Credibility tier:** 2.

### [9] PrabhakarRai

- **Summary:** Public userscript with double `eval(atob(...))`, remote jQuery and broad GM permissions.
- **Key quotes:** `@require https://code.jquery.com/jquery-3.5.1.min.js`; `eval(atob(`.
- **Limit:** The `/master` URL currently responds, but the main branch is `main`.
- **Credibility tier:** 1 repository, opacity limits audit.

### [10] UltraTypeBot

- **Summary:** API and extension with historical traction, but last commit in 2023 and remote loader.
- **Key quote:** `var OUT = "https://rawgit.com/ultratype/UltraTypeBot/master/OUT/OUT.js";`.
- **Credibility tier:** 1 repository, stale and remote-code caveats.

### [11]–[13] Mod Menu and directory

- **Summary:** Mod Menu provides a real `ntcfg:manifest` contract, 529 installs and recent updates.
- **Key quotes:** “The mod menu discovers modules via manifests stored under `ntcfg:manifest:{your-module-id}`”; “Register its manifest on load”; “Listen for `ntcfg:change` events”.
- **Credibility tier:** 1.

### [16]–[18] Official policy

- **Summary:** Nitro Type prohibits bots and announces an immediate lifetime ban; ToS and support allow discretionary sanctions.
- **Key quotes:** “botting is not allowed and will result in an immediate lifetime ban”; “use of cheats, bots, automation software, hacks, or any third-party software designed to interfere with the Services”; “a ban removal is at the discretion of the admins in all cases”.
- **Credibility tier:** 1.

### [19]–[24] Rules and security primitives

- **Summary:** GreasyFork requires primary code on the platform, no obfuscation and updates at most daily. Tampermonkey warns of risk. Chrome discourages remote code. Shadow DOM is not security. Web Locks offers exclusivity, automatic release and `AbortSignal`.
- **Key quotes:** “The primary functionality of a script must be within the code on Greasy Fork”; “Code posted to Greasy Fork must not be obfuscated or minified”; “The default mode is ‘exclusive’”; “you should not consider this a strong security mechanism”.
- **Credibility tier:** 1/2.

### [27] Release workflow

- **Summary:** Gist version is copied without validation and interpolated into shell; synchronization compares version, not bytes.
- **Key lines:** `release.yml:81–84`, `release.yml:97–105`, `release.yml:124–181`.
- **Effect:** Gist compromise can escalate to execution in CI with contents write.
- **Credibility tier:** 1 primary code.

### [30]–[33] Critical runtime

- **Summary:** Fail-open lock/lease, non-isolated account state, results not tied to race and UI gaps in motion, keyboard and narrow viewport.
- **Key lines:** `src/96-guard.js:96–104,187–210,219–248`; `src/30-profile.js:339–381,421–427`; `src/72-results.js:63–110,715–750,905–970`; `src/79-panel-css.js:348–388`; `src/90-queue.js:1975–1978,2303–2672`.
- **Credibility tier:** 1 primary code.

## Appendix A — Prioritized risk register

| ID | Severity | Finding | Evidence | Effect | Fix cost |
|---|---|---|---|---|---|
| R1 | Critical | Gist version interpolated into release shell | `release.yml:81–105` [27] | Command execution in runner with `contents:write` | Low |
| R2 | Critical | State not isolated per account | `10-config.js:850–886`, `30-profile.js:339–381`, `50-state.js` [31] | History, limits, bans and calibration cross over | High |
| R3 | Critical | Fail-open, non-atomic lock/lease | `96-guard.js:96–104,187–248`, `72-results.js:715–750` [30][32] | Double typing, simultaneous navigation or box | High |
| R4 | Important | Non-durable stop | `72-results.js:511–530,951–970`, `90-queue.js:4510–4551`, `97-boot.js:261` [32] | Unexpected resume | Medium |
| R5 | Important | Results not tied to race | `32-history.js:27–105`, `72-results.js:63–205` [32] | Wrong statistics and rewards | Medium |
| R6 | Important | In-race failure releases lock/lease | `72-results.js:779–794`, `70-session.js:555–592` [32] | DQ or takeover by another tab | Medium |
| R7 | Important | Mutable Gist without integrity | `10-config.js:385–388,558–786` [27] | Download of unauthenticated code | Medium |
| R8 | Important | Version-only synchronization | `release.yml:97–181` [27] | Corrupt channels or false provenance | Medium |
| R9 | Important | 120 WPM promise contradicts dynamic ceiling | `30-profile.js:421–427`, header and README [31] | Miscommunicated risk | Low |
| R10 | Important | Incomplete calm/standard motion | `79-panel-css.js:348–388`, `90-queue.js:2180–2235` [33] | Distraction and unnecessary GPU/paint | Low |
| R11 | Important | Garage broken at 160×450 | `90-queue.js:1975–1978`, test coverage [33] | Inaccessible controls | Medium |
| R12 | Important | Pace without ARIA state and incomplete keyboard | `83-panel-html.js:215–220`, `90-queue.js:2303–2672` [33] | Unusable with reader/keyboard | Low |
| R13 | Important | No production contract canary | `tests/live/run.js:98–154`, `tests/browsers/smoke.js:45–77` [29] | Real Nitro Type changes go unnoticed | Medium |
| R14 | Minor | 100% accuracy with minimum error | `60-pacing.js:260–281` [32] | Target not met | Low |
| R15 | Minor | O(n²) nitro | `60-pacing.js:351–400`, `72-results.js:826` [32] | Accumulated CPU | Low |
| R16 | Minor | Perpetual heartbeat and timers | `20-utils.js:108–136`, `96-guard.js:273–281` [30] | Wakeups and memory | Low |
| R17 | Minor | Outdated lockfile | `package-lock.json:3,9` | Version drift | Low |
| R18 | Minor | Outdated captures and docs | README/DESIGN/previews [25][26][33] | Trust and support | Low |

Priority does not depend on how visible the failure is. R1 is the first quick win because it can compromise the repository, even if the user never sees the symptom. R2 and R3 are structural because they affect exactly the scenarios where a user trusts that "one copy" and "one account" mean something verifiable. R4–R6 must be closed before growing the user base, because an unexpected resume or a crossed result generates immediate loss of trust.

## Appendix B — Executed verification evidence

The review was not limited to reading the diff. `npm run check` was run, chaining build synchronization, syntax checks, README, release, unit tests, CLI and Chrome. The final result was **411/411 checks passed**. Then `npm run visual` was run: **24/24 shots within the threshold**. Finally, `npm run test:browsers`: **9/9 Firefox**, **9/9 WebKit**, with no uncaught page errors.

Artifact provenance was also verified. Release `v8.14.78` points to `cd05c45`; the `nitro-wraith.user.js` asset weighs 1,117,809 bytes and matches the Gist. The GreasyFork listing declares 8.14.78 and contains the `window.NitroWraith` API. This check proves point-in-time consistency, not future authenticity: the current workflow does not verify hashes or sign the content.

Additional UI tests found that a Firefox session with RGB + calm + running kept `nt-rgb-hue`, `nt-rgb-angle`, `nt-rgb-title` and `nt-pulse`. The garage at 160×450 CSS px left the header above the viewport and the collapse button off screen. The pace selector did not expose `aria-pressed` before or after switching to "fast". Collapsing the garage left `shadowRoot.activeElement` at `null`. These probes are reproducible and do not depend on personal preferences.

No real exploitation was run against GitHub Actions. Reproduction of finding R1 was harmless and local: it showed that an output with command substitution syntax is evaluated when inserted into a `run:` block. The conclusion relies on the workflow data flow and declared permissions, not on a destructive test.

## Appendix C — Why the grade is not 10/10

A high test score does not compensate for an exclusion failure. If two tabs write the same race, the result is not a cosmetic regression: it can produce double entry, doubtful rewards, DQ and account loss. Likewise, an injection in release CI is not compensated by 24 perfect captures. The skill weighting reflects that priority: correctness and security add up to 45% of the grade.

Wraith also does not get 10/10 in UI for being pretty. The accessibility contract requires verifiable behavior in keyboard, screen reader, reduced motion and narrow viewports. The visual base is excellent, but "calm" that does not calm, a garage that goes off screen and a selector without accessible state are functional debt, not taste.

Finally, 10/10 requires public promises to match the code. The header says 120 WPM and the engine can reach 300; the documentation says bottom-right and the panel is bottom-left; captures show old versions. In a userscript that automates an account, disclosure accuracy is part of security.

## Appendix D — How to repeat the comparison

Each quarter it is worth repeating a minimal matrix with date and evidence: version, last update, installs, stars/forks, UI presence, session limits, DQ handling, remote dependencies, code readability, tests/CI, update channel and license. Counters must be recorded as point-in-time snapshots, never as active users.

For Wraith, the review should also check four invariants: (1) GitHub, Gist and GreasyFork have the same digest or a documented metadata difference; (2) the tag points to the source commit; (3) the header and UI describe the real ceiling; (4) no credential or personal name appears in profiles, logs or reports. These invariants are more useful than an isolated subjective grade.

Comparison with UltraType and Mod Menu must separate API from security. A public API can be valuable without being a backdoor: read-only snapshots, versioned events and declarative manifests are preferable to arbitrary setters or remote loading. The `ntcfg` integration is a concrete opportunity, but it must keep the principle that Wraith does not run third-party code or expose tokens.

## Appendix E — Recommended benchmarks

Before claiming Wraith is "faster" or "lighter", publish a reproducible methodology. Measure boot time to interactive panel, DOM writes per minute at rest, allocations during a race, main-thread CPU, latency between keys and memory retained after ten races. Run Chrome, Firefox and WebKit with the same fixture and report median, p95 and deviation.

For concurrency, create a two-tab scenario competing for the lock, a case with blocked `localStorage`, a case without Web Locks and a frozen-tab case. The success criterion is not "the bot continues", but "at most one tab acts and the other waits or stops visibly".

For accounts, seed two users with different history, limits and calibration; switch accounts before, during and after an `await`; verify that no response from A modifies B. For results, delay packets deliberately and prove that an old result does not attach to a new race.

These benchmarks would turn Wraith's advantage — testing discipline — into public evidence. Today the suite proves controlled regression; with these scenarios it would prove real robustness.
