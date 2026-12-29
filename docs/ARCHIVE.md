# Frozen working records

These files are archived working records, not current documentation. They are
kept as the audit trail for the decisions and commit hashes they cite, now in
English to follow the repo language rule. Each hash below pins the exact bytes
of the archived file; changing the file invalidates the record.

| File | SHA-256 | Why it is frozen |
| --- | --- | --- |
| [`docs/PLAN.md`](PLAN.md) | `5654ff816a8b29592a1335afffe469d23da15973c4f7bbdba3fcebdf9addb8f2` | Night plan with per-phase commits and measured evidence. |
| [`docs/RESEARCH.md`](RESEARCH.md) | `73e1183c4159f124b308808cce20812df3a089aa520e579b5911fbdbd392b1bc` | Source-backed realism research used by the plan. |
| [`docs/NIGHT-LOG.md`](NIGHT-LOG.md) | `562e3f92cbf098ef3cf43c385729b8905287e4b6594aac1675ba380828be6fed` | Chronological working log with commit hashes and verification runs. |
| [`DEEP_RESEARCH_NITRO_WRAITH_2026-11-24.md`](../DEEP_RESEARCH_NITRO_WRAITH_2026-11-24.md) | `2a47fa50a8acb8ef099a0fb6dd3855cf70f0431e36a20e8cfd1f82ceca67ef81` | Historical deep-research report; its own header already marks it as an archive. |

Commit identifiers cited inside these records are pre-rewrite identifiers. They
may not resolve on the rewritten default branch; the same file trees are kept in
the new history. The pre-rewrite commit objects are not part of the published
history.

New nightly cycles write to [`CYCLE-LOG.md`](CYCLE-LOG.md), not to the frozen
`NIGHT-LOG.md`. `node tools/archive.js check` runs from `npm test` and fails if
any hash above stops matching.

The live documentation is in English: [`README.md`](../README.md),
[`docs/AFK-NIGHT.md`](AFK-NIGHT.md), [`docs/CYCLE-LOG.md`](CYCLE-LOG.md),
[`docs/PANEL-MAP.md`](PANEL-MAP.md), [`docs/NITROTYPE.md`](NITROTYPE.md) and
[`docs/COMPARISON-2026-11-25.md`](COMPARISON-2026-11-25.md).
