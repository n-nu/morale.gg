---
module_id: game-versions
path: src/modules/game-versions
status: foundation
---

# Game versions

This module owns pure version-date lookup, ordered intervals, half-open range
intersection, dynamic integer value validation, and read-only impact previews.
Times are UTC instants; intervals are `[start, end)`. The earliest version
extends to negative infinity for pre-1970 data. Empty version sets have no
match; duplicate IDs/effective instants and invalid dates are rejected.

The migration selects versions by Event scheduled time, and Audits inherit
their Event's version. The database supplies these associations for existing
writers on insert; they are snapshots, not automatically changed when Event
dates or version boundaries are edited. A preview compares date-derived
assignments before and after a proposed boundary change, using caller-provided
Event dates and Audit counts; it does not change saved assignments or query
the database. Consumers must separately handle explicitly overridden or
previously snapshotted assignments before any reclassification.

Existing Tickets and legacy Audit columns remain authoritative and unchanged.
Dynamic values are not backfilled or synchronized with those fields. Tickets
are independent of dynamic definitions. Definitions describe primitive
integer values and layout only; there are no scoring formulas. Only known
Legacy definitions are seeded; Formation Scoring definitions await confirmed
scoreboard semantics. Value positions
are zero-based; callers validate value counts with `validateStatValues`.
Final Audit values are immutable, and composite foreign keys prevent using a
definition from another version. Definitions referenced by observations must
be preserved; this foundation does not implement admin or Audit UI.

Boundary: BCR-20261201-015; decision: ADR-20261201-012.

## Unit types

Unit/Audit types are currently enum/code-defined by `AuditUnitType`
(`REGULAR`, `RIFLES`, `CAVALRY`, `ARTILLERY`) in Prisma and presentation code.
They are not database-configurable and are not part of GameStatDefinition.
A configurable Unit-type redesign is a separate consequential change. It should
not be assumed by this feature or implemented without a separate decision.
