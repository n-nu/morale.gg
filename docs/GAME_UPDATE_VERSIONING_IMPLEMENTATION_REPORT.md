# Game Update Versioning Implementation Report

- Date: 2026-12-01
- Branch: `feature/game-update-versioning`
- Commit: `4b94314`
- Pull request: https://github.com/n-nu/morale.gg/pull/52
- Target: `staging`
- Status: Foundation, Audit integration, admin UI, and documentation implemented; complete cross-page Game Update filtering requires follow-up work

## 1. Executive Summary

This implementation introduces the persistence and domain foundation needed to
represent game updates without adding one database column for each future
scoreboard statistic. It also provides the first version-aware Audit entry and
review surface and a website-admin Game Updates dashboard.

The design separates three concerns:

1. **Game Update identity and boundaries** - represented by `GameVersion`.
2. **Version-specific scoreboard layout** - represented by
   `GameStatDefinition`.
3. **Audit observations** - represented by normalized `AuditStatValue` rows.

Existing `Tickets`, legacy flag fields, Player results, roles, and FINAL Audit
immutability remain independent and unchanged. The implementation does not
infer scoring meaning or derive any result from the dynamic values.

## 2. Request Context

The implementation was requested because the current Napoleonic Wars scoreboard
introduced new Unit-level observations while historical data and legacy fields
must remain readable.

The feature requires:

- A Legacy format and a current formation scoring format.
- Ordered effective-date boundaries rather than manually maintained end dates.
- Configurable labels and layout for future scoreboard columns.
- Normalized storage of primitive numeric observations.
- Independent Tickets handling.
- A Game Updates administration surface.
- Version-aware historical filtering.
- Explicit handling of unknown game mechanics.
- Additive migration with populated-database preservation.

The repository-specific boundary and architecture decisions are recorded in:

- [BCR-20261201-015](./bcr/BCR-20261201-015.md)
- [ADR-20261201-012](./decisions/ADR-20261201-012.md)

## 3. Implemented Architecture

### 3.1 GameVersion

`GameVersion` is the persisted identity for a major scoring/statistical period.
It contains:

- `id`
- `name`
- `shortLabel`
- `effectiveAt`
- `description`
- `createdAt`
- `updatedAt`

The ordered effective dates create half-open intervals:

- `[Legacy start, Formation start)`
- `[Formation start, present)`

The earliest seeded version extends to the earliest represented instant.
The newest version is treated as the current version.

Overlapping effective instants and duplicate IDs are rejected by the central
domain logic. The Prisma relation also prevents deleting a referenced version.

### 3.2 GameStatDefinition

`GameStatDefinition` describes how a statistic appears and how many primitive
values it contains:

- `gameVersionId`
- `key`
- `label`
- `sortOrder`
- `valueCount`
- `separator`
- `active`
- `notes`

This model configures presentation and storage shape. It does not contain
formulas, executable code, SQL, JavaScript, or scoring calculations.

The bootstrap includes the following neutral current definitions:

| Key | Label | Values | Separator |
|---|---|---:|---|
| `flags` | Flags | 2 | ` / ` |
| `routs` | Routs | 2 | ` / ` |
| `overrun` | Overrun | 2 | ` / ` |
| `double` | Double | 1 | none |
| `line` | Line | 1 | none |
| `group` | Group | 1 | none |
| `skirmish` | Skirmish | 1 | none |
| `none` | None | 1 | none |

The three legacy definitions are:

- `flagCaptures`
- `flagLosses`
- `stars`

Legacy definitions exist only to describe the old Audit fields. No migration
fabricates dynamic values for existing Audits.

### 3.3 AuditStatValue

`AuditStatValue` stores the individual observations:

- `auditId`
- `gameVersionId`
- `statDefinitionId`
- `position`
- `value`

Every value is a PostgreSQL/Prisma integer. Slash formatting is entirely
presentation configuration. It does not imply a pair, equation, relationship,
or combined statistic.

Composite foreign keys ensure:

- A value belongs to the same game version as its Audit.
- A definition belongs to the same game version as that Audit.
- An Audit cannot accidentally reference a definition from another version.

Position is zero-based. It is validated against the definition's
`valueCount`.

## 4. Bootstrap Versions

The migration seeds:

### Legacy Scoring

- Effective at `1970-01-01`
- Uses existing legacy Audit fields
- Has no fabricated Flags, Routs, Overrun, or formation values
- Preserves existing Ticket, flag, star, player, role, and result records

### Formation Scoring Update

- Effective at `2026-12-01`
- Contains the eight neutral dynamic definitions
- Uses the version-specific Audit entry columns

The exact effective date is not considered an immutable product constant. It
is editable through `/admin/game` after impact confirmation.

## 5. Event and Audit Association

Events persist `gameVersionId`. The migration selects a version by comparing
the Event's `scheduledAt` with ordered effective dates.

Audits inherit the version through their Atomic Event Unit/Event context.
Both tables receive database insert triggers as a fallback for existing Event
and Audit writers that do not yet provide a version explicitly.

The associations are snapshots. Editing an update boundary does not silently
rewrite historical interpretation. It requires an explicit preview and
confirmed reassignment workflow.

The saved Audit snapshot remains stable until a boundary change is
explicitly confirmed. A safe reclassification operation updates Events and
only Audits that do not contain dynamic observations. This is intentionally
conservative and prevents rewriting interpretation of Audits that already have
version-specific values.

## 6. Migration Safety

The migration is additive and does not delete existing Audit or statistics
data.

Key migration behaviors:

- Creates `GameVersion`.
- Creates `GameStatDefinition`.
- Adds `gameVersionId` to `Event`.
- Backfills Events from `scheduledAt`.
- Adds `gameVersionId` to `Audit`.
- Backfills Audits through the AtomicEventUnit/EventParticipation/Event chain.
- Creates `AuditStatValue`.
- Creates composite unique, foreign-key, and index constraints.
- Seeds Legacy and current versions and definitions.
- Installs deterministic insert triggers.
- Preserves existing Tickets and legacy Audit columns.
- Retains the existing FINAL Audit triggers.

The local PostgreSQL migration was applied successfully.

### Migration constraints

- Referenced versions cannot be deleted with `ON DELETE RESTRICT`.
- Effective dates are unique.
- Version names are unique.
- Stat keys are unique per version.
- Definition value counts must be positive.
- Definition keys and labels must be non-empty.
- Value positions cannot be negative.

## 7. Tickets and Result Semantics

Tickets remain a first-class manual Audit field.

The implementation does not:

- Derive Tickets from dynamic values.
- Require Tickets to equal a sum of formations or other columns.
- Warn about differences between Tickets and dynamic values.
- Infer which current columns affect winner determination.

Existing winner logic remains unchanged.

Neutral notes state that Routs, Overrun, and formation meanings are not
confirmed. The database stores only values and layout metadata. A future
semantic update can revise description text without changing numeric rows.

## 8. Dynamic Audit Entry

The Audit editor now resolves active definitions for the Event's version.

For the current update, the entry surface is organized as a dense scoreboard
table:

- Unit/Company context remains outside the dynamic table.
- `Tickets` remains a separate field.
- Legacy fields remain available for historical layouts.
- Flags, Routs, and Overrun render multiple numeric inputs separated visually.
- Double, Line, Group, Skirmish, and None render single-value inputs.
- The table has horizontal overflow support for narrow screens.

The submission payload includes dynamic values using:

```text
stat:<statDefinitionId>:<position>
```

Server-side validation:

- Requires non-negative integer values.
- Rejects positions outside the definition's value count.
- Rejects definitions from another version.
- Rejects duplicate definition-position pairs.
- Rejects integers outside the database integer range.
- Preserves existing Unit type, role, and raw-data validation.

The compatibility behavior allows API submissions or historical test fixtures
to omit dynamic values. The UI itself is version-aware and presents active
definitions rather than hard-coded scoreboard columns.

Legacy Audit review displays only legacy fields and any normalized dynamic
values that are actually present. It does not fabricate missing observations.

## 9. FINAL Audit Immutability

Existing database triggers prevent changing or deleting FINAL Audits and their
Player/role child records.

The new dynamic value relation also receives immutability protection. Dynamic
values cannot be inserted or changed after Audit finalization through the
existing trigger contract.

The migration does not weaken FINAL Audit immutability for ordinary field
updates or deletion. It retains the existing version-classification mechanism
needed for safe administrative reclassification.

## 10. Admin Game Updates Page

The protected route is available at:

- [http://localhost:3000/admin/game](/admin/game)

The page is website-admin-only. The server rechecks:

- An authenticated user is present.
- The user's ID is in `WEBSITE_ADMIN_USER_IDS`.

Normal Users receive `404` rather than an admin response.

### Admin capabilities

The page supports:

- Viewing current and historical updates.
- Creating a new update.
- Editing name.
- Editing short label.
- Editing effective date.
- Editing notes.
- Adding stat definitions.
- Editing stat labels.
- Editing value count.
- Editing visual separator.
- Editing display order.
- Activating or deprecating definitions.
- Editing explanatory notes.

### Boundary impact preview

Changing an effective date requires a separate preview and explicit
confirmation.

The preview calculates:

- Events that would move versions.
- The number of Audits associated with affected Events.

The preview is server-side and read-derived. It rejects duplicate or
overlapping effective dates before applying a change.

The UI also exposes a confirmation checkbox for consequential boundary edits.
Metadata-only edits do not require the boundary confirmation.

### Configuration safeguards

The admin interface:

- Limits value count to 1 through 8.
- Requires non-negative display order.
- Requires keys to match a lowercase safe-key pattern.
- Requires non-empty labels.
- Does not accept formulas or executable code.
- Deprecates definitions rather than deleting historical definitions.

## 11. Timeframe and Statistics Foundation

The existing statistics window system now uses:

- `14d`
- `30d`
- `entire-update`

Legacy `all-time` input is accepted as an alias for `entire-update`, but public
labels should use `Entire Update`.

The central range function accepts version bounds:

- `Entire Update` uses the selected version's full interval.
- `14d` and `30d` use the trailing window within the selected version.
- Historical versions end at their next boundary or other persisted end date.
- Current versions end at now.
- Windows shorter than the selected update clamp to the update start.

The pure domain logic verifies:

- Current update 14/30-day ranges.
- Historical update range clamping.
- Entire Update boundaries.
- Half-open interval lookup.
- Touching and overlapping boundaries.
- Invalid effective-date and range inputs.
- Dynamic value validation.
- Boundary impact counts.

### Current statistics limitation

The public statistical readers have not yet been wired to require and pass a
selected `GameVersionId`.

The existing pages still calculate from timeframe windows, and no public
`Game Update` selector has yet been added to:

- Leaderboard
- Player profile
- Unit statistics
- Commander statistics
- General statistics
- Ranker statistics

This remains the main cross-page integration gap. It is preferable to complete
that integration before relying on version-aware ranking. Until it is complete,
normal statistics can continue to use the legacy calendar-only reader behavior,
and the version-aware range helper should not be described as fully deployed
across every aggregate surface.

## 12. Unit Types

Unit types are currently code/enum-defined by `AuditUnitType`:

- `REGULAR`
- `RIFLES`
- `CAVALRY`
- `ARTILLERY`

They are not database-configurable and are not represented through
`GameStatDefinition`.

The implementation does not redesign Unit types. Making them configurable would
be a separate consequential domain and admin change and should require a
separate product decision.

## 13. Unknown and Preserved Mechanics

The implementation explicitly does not establish:

- Routs caused versus suffered.
- Overrun offensive/defensive meaning.
- Formation scoring semantics.
- The relationship between formation values and Tickets.
- The effect of Flag values on Tickets or winner determination.
- Whether future patches alter winner rules.

These unknowns are preserved as neutral labels and notes. They must not be
guessed or encoded as formulas.

## 14. Repository Changes

Primary implementation areas:

- Prisma models and migration:
  [prisma/schema.prisma](../prisma/schema.prisma)
- Additive migration:
  [20261201120000_game_version_foundation](../prisma/migrations/20261201120000_game_version_foundation/migration.sql)
- Pure domain module:
  [src/modules/game-versions/index.ts](../src/modules/game-versions/index.ts)
- Persistence/admin server workflows:
  [src/modules/game-versions/server.ts](../src/modules/game-versions/server.ts)
- Admin page:
  [src/app/admin/game/page.tsx](../src/app/admin/game/page.tsx)
- Admin actions:
  [src/app/admin/game/actions.ts](../src/app/admin/game/actions.ts)
- Audit editor:
  [src/app/audits/audit-editor.tsx](../src/app/audits/audit-editor.tsx)
- Audit server reads and writes:
  [src/modules/audits/server](../src/modules/audits/server/)
- Statistics range centralization:
  [src/modules/statistics/windows.ts](../src/modules/statistics/windows.ts)

Supporting records:

- [CHANGELOG.md](../CHANGELOG.md)
- [Game versions module documentation](../src/modules/game-versions/MODULE.md)

## 15. Verification

Verification completed:

| Check | Result |
|---|---|
| Prisma schema validation | Passed |
| Prisma client generation | Passed |
| Lint | Passed |
| Next route type generation | Passed |
| TypeScript typecheck | Passed |
| Production build | Passed |
| Full server/domain suite | 233 passed, 0 failed |
| Presentation suite | 64 passed, 0 failed |
| Local PostgreSQL migration | Applied successfully |
| `git diff --check` | Passed |

The local build route list includes `/admin/game`.

### Dependency repair

The repository references `@neon/config/v1` in `neon.ts`. The package was
missing from the dependency manifest during verification, so
`@neon/config@1.14.13` was added. This unblocked Prisma/build/typecheck.

## 16. Local Review

The local app was started on port 3000 and the protected route was reviewed
after signing in with a development website-admin identity.

Observed in the browser:

- Game Updates page loaded successfully.
- Formation Scoring Update appeared as Current.
- Legacy Scoring appeared as Historical.
- The current update displayed the eight neutral definitions.
- The legacy update displayed the existing Flag Captures, Flag Losses, and
  Stars definitions.
- The page exposes update metadata editing and stat-definition editors.
- The effective-date field includes a confirmation checkbox.

The route remains protected outside an authorized website-admin session.

## 17. Git and Pull Request Status

- Feature branch: `feature/game-update-versioning`
- Commit: `4b94314`
- Pull request: https://github.com/n-nu/morale.gg/pull/52
- PR target: `staging`
- Production branch was not modified.
- Automatic merge was not performed.

## 18. Remaining Follow-Up Work

The next implementation should add Game Update as an explicit, independent
filter across relevant public statistical surfaces.

Required follow-up:

1. Add a server/API option for selected `gameVersionId`.
2. Add a public `Game Update` selector to the existing timeframe controls.
3. Default public views to the latest/current version.
4. Apply update plus timeframe as an intersection in every statistic reader.
5. Prevent All Versions from becoming a normal ranking option.
6. Ensure Last 14/30 are clamped inside historical selected updates.
7. Rename all public `All Time` copy to `Entire Update`.
8. Add Browser/E2E coverage for authorized and unauthorized admin access.
9. Add browser coverage for dynamic Audit entry and final review.
10. Add version-filter integration tests for Leaderboard, Player, Unit,
    Commander, General, and Ranker reads.

Other deferred work:

- Final confirmation of Routs semantics.
- Final confirmation of Overrun semantics.
- Final confirmation of formation scoring semantics.
- Product decision on configurable Unit types.
- Definition cloning workflow for substantial future layouts.
- Archive/deletion lifecycle for versions that are no longer current.

## 19. Risk Assessment

The highest remaining risk is cross-update ranking contamination if statistics
are not explicitly filtered by version. The new data model prevents stored
values from crossing version definitions, but public query plumbing must still
enforce the selected version consistently.

The highest migration risk is destructive or speculative reclassification.
The implemented workflow avoids that by preserving snapshots and requiring
impact preview plus confirmation. It also avoids fabricating historical
dynamic observations.

The highest domain risk is inventing semantics for uncertain values. The
implementation avoids this by using neutral labels and explanatory notes.

## 20. Conclusion

The repository now has the structural foundation for durable game-update
versioning:

- Additive relational schema.
- Safe populated-database migration.
- Legacy and current bootstrap versions.
- Dynamic stat definitions.
- Normalized Audit values.
- Independent Tickets semantics.
- Version-aware Audit entry.
- Admin update and definition management.
- Boundary impact preview.
- Centralized timeframe primitives.
- Architecture and domain records.

The implementation is ready for staged review of the persistence and UI
foundation. Cross-page selected-version filtering remains follow-up work and
should be completed before presenting versioned rankings as fully integrated
public functionality.
