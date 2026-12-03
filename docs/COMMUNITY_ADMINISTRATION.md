# Community Administration

Community Administrators are authorized by persistent assignments independent of
Unit and Nation authority. Community Administrator rank is recorded for future
rank-dependent capabilities, but all active Community Administrators have equal
Player moderation authority in the current release.

## Player moderation authority

Developers and Community Administrators may equally:

- blacklist or unblacklist Players;
- edit classification and expiration;
- invalidate or restore explicitly selected Player–Event observations;
- edit, replace, or clear persistent private Player notes.

Developer authority remains superior only for website and system administration:
Developer route access, Community Administrator appointment, rank assignment,
rank changes, and revocation.

Protected decision locking is not used for Player moderation. Any authorized
moderator may reverse a prior blacklist or invalidation decision regardless of
which kind of authority created it. The `CommunityModerationAction` history
records actor, authority type, Community Administrator rank at the time, reason,
previous state, resulting state, and affected Event identifiers.

## Invariants

- `PlayerBlacklist` and `PlayerEventInvalidation` are separate from Audits.
- Finalized Audit observations are never rewritten.
- Expiration is evaluated server-side at read time.
- Current active blacklists exclude Players from individual competitive populations.
- Explicit invalidations exclude observations from individual performance aggregates.
- Organizational and historical statistics remain unchanged.
- Private reasons, evidence URLs, notes, and action history are never public DTOs.

## Moderation registry

`/admin/blacklist` is a private registry, not a global Player directory.
`PlayerModerationRegistryEntry` has one entry per internal `Player.id`; its
membership does not depend on username, blacklist status, invalidations, or notes.
Active entries are shown by default, with a separate archived view. Search,
blacklist classification/status, and invalidation predicates run in the database
before 30-entry pagination.

Use **Add Player** to search existing Players by Roblox username or ID and
confirm registration. Blank addition searches do not list Players. Adding only
records membership, actor, timestamp, and an administrative action: it never
blacklists, invalidates, or changes public presentation or competitive eligibility.
Duplicate additions are rejected; an archived entry must be restored instead.

Archive/restore only changes registry visibility and appends action history.
Archiving a currently blacklisted Player is rejected server-side. Expired
blacklists do not prevent archiving. Notes, blacklist records, invalidations,
and prior history are retained. The same per-Player transaction lock is used
by registry changes and existing moderation writers. A blacklist operation on
an archived entry restores active registry visibility and records that transition;
other moderation operations do not change archive state.

The additive `20261202033000_moderation_registry` migration enrolls Players with
any surviving blacklist, note revision (including cleared notes), invalidation
(including restored observations), or Player-targeted administrative action.
Enrollment uses the earliest surviving timestamp and actor. If a legacy actor
no longer has a User row, the actor reference is null and displayed as unavailable.
Backfill does not fabricate historical actions or rewrite source records.

Before rollout, compare local migration-file SHA256 hashes with applied
`_prisma_migrations.checksum` values. Investigate discrepancies explicitly;
never silently replace applied checksums or reset a populated database.
Test both a clean chain and a populated historical backfill on isolated data.

### Registry regression checks

- Run the existing automated suite with its documented demo fixtures.
  `registry.test.ts` additionally applies clean and populated migration chains
  inside uniquely named local PostgreSQL schemas and cleans them up afterward.
- The dedicated browser spec is `tests/browser/moderation-registry.spec.ts`.
  It requires the disposable database from `tests/compose.qa.yaml` on loopback
  port 5542, a locally running app configured for that database, and
  `WEBSITE_ADMIN_USER_IDS=registry-qa-developer` on that app.
- Run that spec with `QA_REGISTRY_FIXTURE=true`, `QA_PRODUCTION=true`, and
  `DATABASE_URL` pointing to the disposable database. It creates temporary
  database sessions instead of enabling a production sign-in bypass, and
  removes its own fixture identities and moderation rows.
- Verify empty/default and registry-only search, confirmed addition, duplicates,
  unchanged public Player presentation, notes and unblacklisting persistence,
  blocked active-blacklist archiving, cross-rank archive/restore, and denied
  anonymous/ordinary User and Developer-only route access.
