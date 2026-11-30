# Frozen working records

These files are archived working records, not current documentation. They are
kept verbatim in their original language because they are the audit trail for
the decisions and commit hashes they cite. Each hash below pins the exact bytes
of the archived file; changing the file invalidates the record.

| File | SHA-256 | Why it is frozen |
| --- | --- | --- |
| [`docs/PLAN.md`](PLAN.md) | `a83af40c65f05bf95b44f54f1a458426b9d8150efcbed36348c15181bc9f31ae` | Night plan with per-phase commits and measured evidence. |
| [`docs/RESEARCH.md`](RESEARCH.md) | `5c54f874f651b12bf06c5d5e72db59ad16b977925e6c955ae8640298941bdcbd` | Source-backed realism research used by the plan. |
| [`docs/NIGHT-LOG.md`](NIGHT-LOG.md) | `a1cad9b7bcd3a25f2fe8e8bd3e423e0160733de23e739727009fa868aa75fcf6` | Chronological working log with commit hashes and verification runs. |
| [`DEEP_RESEARCH_NITRO_WRAITH_2026-11-24.md`](../DEEP_RESEARCH_NITRO_WRAITH_2026-11-24.md) | `7b82868525397521497bb0eedd175007a88985df3c3249a5137bda4721aada15` | Historical deep-research report; its own header already marks it as an archive. |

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
