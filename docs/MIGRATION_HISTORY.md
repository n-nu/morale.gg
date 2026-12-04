# Migration history and immutability

## Policy and enforcement

Once committed to a release branch, a migration directory is immutable.
Correct schema, seed metadata, and data with a **new forward migration**;
do not modify or delete prior migration SQL or rewrite `_prisma_migrations`.
Do not reset a populated database to silence a checksum warning. Before any
release, compare applied history, pending migrations, schema, constraints, and
trigger state; `prisma migrate deploy` success is not a drift or checksum audit.

The migration check in `CI / Quality` compares the PR against its base and also
checks files present in either release branch. The base comparison prevents deletions;
the additional comparisons protect files shared with the other release branch
without requiring a hotfix to include all of that branch's migrations. Files
may be added only in new migration directories. The checker normally runs from
the protected base (or Staging for an older base), not the PR's version.
Bootstrap of the checker itself necessarily uses the PR's version.

Configure branch protection or rulesets to require `CI / Quality`, require review
for changes to the CI workflow and checker, and prevent direct pushes to both
release branches. Repository code alone cannot enforce those settings or stop
an authorized workflow change from bypassing the check.
As observed on 2026-12-02, the active Main and Staging rulesets require
`CI / Quality`, `CI / Test`, and `CI / Build`, but no approving reviews.
An administrator should require appropriate review for workflow and checker
changes; the repository alone cannot make the check tamper-proof.

The only built-in exception is the exact restoration below, identified by
path and both Git blob IDs. It accepts no other edit and does not permit the
reverse change. It exists solely for this reviewed repair, not as a general
override. Any future exceptional historical restoration requires an explicit
reviewed policy and checker change on the protected base first, with exact
provenance and hashes, before a separate restoration PR.

## Reconciliation: 2026-12-02

Checksums in this section are SHA-256 of SQL bytes. The local and named hosted
branch observations are from the read-only investigation on 2026-12-02; they
are point-in-time evidence, not proof of current deployed application routing
or of later database changes. Normal Git LF/CRLF variants are compared by
Prisma. No migration records or hosted databases were modified by this repair.

### Roblox player identity

`20261103120000_roblox_player_identity` remains unchanged. The local record
is `dbc3e7f7a3a6aa87b8269a44b78c25c166553e9e28441d3f914e76822df86cd8`.
The original local SQL could not be recovered; neither its exact behavior nor
the cause of the mismatch is known. Do not invent a replacement.

The canonical Git/LF hash is
`e657bd0b8050d79d26f727bd6152e0347f3c83890d08c526fde7abde47b341e7`;
its CRLF hash is
`a28e5b5203e485ad5ca032340f7c1e7e90d52ca29e38594d8546949ae38c4b87`,
which matches the recorded Preview, Staging, and Production checksum.
The hosted records share branch ancestry and are not independent applications.

### Game Version foundation

`20261201120000_game_version_foundation` is restored exactly from Git commit
`4b943147a997e8c1a6d361d278eb23f7a4ace467`. Its original Git blob is
`55293a28f45556fc14cee95f99aa01248f255a3f`; the previously edited blob was
`d43f3c64d20b5b30060a11ca9d2ba5f95e49a94f`. The restored LF hash is
`ab54dccc89415834f6e236025fd66e0b6d293e33b800d4aa8554345c85429809`;
its CRLF hash is
`1fa29beee4942e35d7a25fa669ad66d33a81a564a74a6163ca0d6f71410c812f`,
matching the recorded Local, Staging, and Production applied versions. Preview
had not applied it. The restored composite Routs note is superseded when the
independent-statistics migration replaces the composite definition.

### Independent dynamic statistics

`20261201150000_independent_dynamic_stats` remains the Staging-applied
canonical version. Its Git/LF hash is
`076b55376f384ce6fc31c2d4d0c498aced3c17936334ba4590c3d8f26c6139c3`;
the CRLF hash is
`6b702bd6112bb7c705cb38f05283d332262cca4451ecc36ccfc7543428e7ef88`,
matching Staging. Local recorded the earlier version,
`e150b551d7f2ba49724421e566890b3c9eccdf037b183f529304d3ab1153d9ff`
(original Git/LF
`4fdbc0240952a463c884f3259c2c77298c3c0aaf2dd706f41b90c8fa94e86cb5`).
The recovered versions differ only in the two inserted Routs notes, not in
the numeric conversion. Production and Preview had not applied this migration.
Local therefore retains this discrepancy and the unrecovered Roblox
discrepancy; no recorded checksum is changed.

### Forward correction and timestamp contract

`20261202190000_reconcile_game_version_metadata` updates only the two known
old independent Routs notes to the Staging descriptions and drops the
database default on `GameVersion.updatedAt`. It does not update observations,
Audits, or existing timestamps. It requires the two expected definitions and
either their known old or current notes; a missing, renamed, null, or
customized note aborts the transaction instead of being overwritten. Inspect
and explicitly resolve unexpected metadata before deployment.

The existing Prisma `DateTime @updatedAt` model remains authoritative:
Prisma writes the timestamp on create and update. The database column remains
non-null but has no default, matching the model and other ORM-managed
timestamps. Raw SQL or external writers that insert a GameVersion without
`updatedAt` will fail after this change and must supply it explicitly; external
writers were not exhaustively inventoried. The DDL takes a table lock even
though it does not rewrite existing timestamp values.

## Verification evidence

PostgreSQL 16 isolated tests used the current Staging Git baseline, including
the moderation-registry migration. Historical scripts were run with the
requester's **isolated-test-only** exception for their temporary trigger
disabling. The new correction does not disable triggers.

| Test state | Before correction/upgrade | Result |
|---|---|---|
| Clean installation | Empty database | Full 32-migration chain passed. |
| Local history | Isolated snapshot: 31 recorded migrations, 38 Audits, 11 scalar observations, including both unresolved checksums | Correction applied; original migration-record hashes, all application-table hashes except the intentionally updated definitions, timestamps and all 11 values remained unchanged. |
| Staging history | Synthetic 30-migration history; one FINAL Audit and seven scalar values | Registry and correction applied; historical rows and all seven values remained unchanged. |
| Production history | Synthetic 28-migration history; one FINAL Audit and seven positional values | Pending chain applied; all seven values matched their intended independent IDs; original migration records and other existing application rows remained unchanged. |

The Staging and Production tests reproduce the observed migration stages and
SQL variants, not hosted data, concurrent writes, exact hosted checksums or a
fresh hosted inspection. The local snapshot was copied read-only; the source
database was not migrated. The already-dropped local pre-conversion table
cannot prove historical conversion values retrospectively.

All four resulting schemas had an empty Prisma datasource-to-model diff.
Relevant Event, Audit, definition and stat foreign-key/check constraints were
validated; all four FINAL Audit and child/stat immutability triggers were
enabled. Mutations of synthetic FINAL Audits and values were rejected.
Prisma GameVersion create/update supplied `updatedAt`, custom Routs notes
caused the correction to fail without being overwritten, and a subsequent
synthetic Prisma migration applied to all four databases. The CI checker tests
new migration directories, modification, deletion, directory additions and
the exact restoration exception.

## Proposed hosted sequence — not authorized or executed

1. Review and merge this PR separately, confirm backups/recovery and the
   target direct connection, then repeat read-only history, pending migration,
   metadata, constraint, trigger, and positional-value preflights. Check
   whether the moderation-registry migration is already applied; the Staging
   observation above predates any subsequent deployment. Verify Routs metadata
   exactly matches the correction's accepted old or current values. Investigate
   unexpected results; do not override the migration guard.
2. With separate deployment authorization, Staging can apply its actual
   pending forward migrations in order, then verify descriptions, timestamps,
   row counts, validated constraints, and enabled FINAL triggers. Preserve
   any existing history discrepancies and use the direct, non-pooled URL.
3. **Production is blocked under the current no-trigger-disabling rule.**
   Its pending `20261201150000_independent_dynamic_stats` temporarily disables
   the old FINAL-stat trigger while replacing the table. The exception granted
   for disposable testing does not authorize this on a hosted database.
   Preview's pending foundation also temporarily disables the Audit trigger.
   Obtain a separate explicit decision on those historical steps or an
   independently reviewed compatible strategy before any hosted execution.
   Before conversion, check for composite positions other than 0/1, unexpected
   extra scalar positions, duplicate scalar mappings, and version mismatches.
4. After authorization and successful preflight, apply only the approved
   pending chain, then repeat schema, metadata, numerical, trigger and
   constraint checks. Do not infer checksum equality from migration status.

This sequence is a proposal, not authorization to merge, deploy, reset,
modify hosted databases, or rewrite migration records.
