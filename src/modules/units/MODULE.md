---
module_id: units
path: src/modules/units
status: active
version: 0.6
last_reviewed: 2026-11-30
updated_by_ticket: TKT-20261130-221500-001
---

# Units

## Purpose
Own Unit profile and organizational hierarchy, RootUnit-bounded authority and
membership history, Units-owned management workflows, RootUnit organization
catalogs, and public browsing of persisted Units. Unit pages may compose the
Players-owned roster presentation without taking roster ownership.

## Ownership
Unit identity and profile metadata (name, description, image/flag/icon
reference, Discord invite, and external group link), parent/child hierarchy,
RootUnit designation and isolation, required Commander persistence,
authorized-user membership periods, permission grants and delegation lineage,
hierarchy queries/traversal, and public read-side Unit presentation are
Units-owned. Units also owns the approved server-enforced profile,
authorized-user/grant, and operation-specific structural workflows and their
management UI (TKT-20260926-000019-001). RootUnit-scoped Rank and Medal
catalogs and the narrow RootUnit settings capability are Units-owned under
ADR-20260926-005. Under BCR-20261102-010, Units also owns ordered
RootUnit-scoped Player/Unit Award definitions, current Player/Unit Award
grants, derived recipient counts, Award presentation reads, and the scoped
`MANAGE_AWARDS` capability/workflows.

## Non-Ownership
Player identity, Player-to-Unit `UnitMembership`, roster persistence and
mutations, Events, EventParticipation, Audit persistence, statistics, and
generalized site-wide RBAC are outside this module boundary. Units may compose the
Players-owned roster read-side but must not modify or own it.

## Public Interface
Public pages: `/units` displays visual cards for top-level navigable branches,
following single-child wrappers to the first branching level. Cards include
profile imagery, commander identity, direct subunit counts, and hover/focus
details for active roster and total descendant counts. `/units/[unitId]`
displays public profile metadata, clickable ancestor breadcrumbs, the
Players-owned roster, full Statistics sections, and a progressively expanded
tree rooted at the selected Unit. Deeper branches start collapsed, sibling
groups wrap within the page, and the server read is bounded to the selected
subtree and its ancestors. Compact cards and tree nodes omit audit-derived
performance.
`getPublicUnitPresentationBatch` provides only Unit ID, public name, and image
reference for a batch of profile/history links; it does not expose authority,
Commander, or membership data.
Authenticated management lives at `/units/[unitId]/manage`. It provides
Units-owned profile, authorized-user/grant, structural create/move, and
RootUnit Rank/Award catalog and Unit Award grant workflows. The structural delete workflow hard-deletes only
otherwise-unused non-RootUnit leaf Units; its server-side transaction rejects
protected history and removes the sole bootstrap Commander membership only
with the Unit. No archive/tombstone workflow exists.

Server-only capabilities in `server/authorization.ts` include
`canManageUnit`, `canManageRoster`, `canManageAuthorizedUsers`,
`canRequestEventParticipation`, `canCreateEvent`, `canCreateChildUnit`,
`canMoveUnit`, `canDeleteUnit`, `canManageRootSettings`, and `canManageAwards`.
Structural
operations use operation-specific contextual checks; no generic structure
boolean is the sole authorization boundary. `canManageAuthorizedUsers` remains
permission coverage only; mutation workflows also enforce hierarchy, scope,
authority level, delegation, and Commander invariants. RootUnit Rank settings are restricted to the designated RootUnit's current
Commander. Award definitions may also be managed by a full-root
`MANAGE_AWARDS` grant.
Rank definitions retain their name, description, and sort order, with optional
short code (`abbreviation`, up to 20 characters) and image reference. Management
shows Order, Image, Rank (short code), and Rank name; add/edit forms expand below
the list/header rather than inside action cells. Image references use the same
safe site-path/HTTPS validation as other catalog imagery; uploads are not supported.
Existing ranks migrate with null short codes/images, and older internal updates
that omit these fields preserve their values. Rank catalog authorization is
unchanged. Award definitions are categorized as `PLAYER` or `UNIT` with
independent ordering. Each Award/recipient association is unique and current
recipient counts derive from grant rows. RootUnit owners and full-root
`MANAGE_AWARDS` grants manage definitions; assignment requires scoped
`MANAGE_AWARDS`. Player assignment also requires active membership in the
Award's RootUnit. When no active membership remains there, only the RootUnit
owner or full-root Award manager may remove the orphaned grant; this exception
does not permit a new grant.
`canSubmitAudit` authorizes atomic-unit creation, Audit draft creation, and
Audit finalization for a target Unit through the Audits consumer contract; it
does not authorize command-group management.

Website administration consumes the Units-owned Root Nation bootstrap:
`server/root-nations.ts` provides `listRootNations` and
`rootNationWorkflows().createRootNation`, both bounded by the ADR-20260915-003
website-administrator capability. The `/admin` overview and
`/admin/root-nations` route adapters (under `src/app/admin/`) render the
website-admin dashboard: Root Nation listing and the bootstrap form that
creates a top-level Unit, its RootUnit designation, the initial Commander
(level-0) membership, and the canonical full-root origin permission grants for
an existing Auth.js User selected by website-account email, in one
Serializable transaction. Unauthorized visitors receive 404.

## Inputs
Public reads accept a persisted Unit ID. Management actions resolve the
authenticated website User server-side; client-provided identity is never
authoritative. Forms submit only operation data and target IDs.
For a sample-data preview, explicitly set `UNITS_DEMO_MODE=true` in local `.env.local` and restart the development server if needed. Remove the flag or set it to `false` to restore database reads. The flag defaults to off.

## Outputs
Public outputs include Unit identity, profile metadata, hierarchy links, and
empty/not-found/error states. Management reads include authorized-user periods,
authority levels, grant/scope/revocation history, RootUnit catalogs, and valid
move destinations. The Unit detail route composes the Players-owned roster
view; public Award reads provide current Player Awards by stable Player ID.
Player Awards appear as compact, square, transparent image-only medals at rest,
slightly overlapped to keep the gallery tight. Hover, focus, or activation
smoothly enlarges and spaces the active medal while revealing the Award title
and description; the transitions last 500ms and reduced-motion preferences are
respected. Fine-pointer hover and keyboard focus progressively reveal a shallow
alpha-preserving image extrusion, restrained perspective, and subtle shadow;
image-backed medals slowly angle side to side only while hovered. Mouse clicks
do not pin the disclosure open, and mouse focus does not count as hover.
Keyboard focus and touch activation still expose details without ambient motion.
Pointer movement does
not steer the medal unless the primary mouse or pen is held down: dragging
tilts it up to 15 degrees horizontally and 12 degrees vertically, then release
or cancellation eases it to center before idle motion resumes. Dragging does not
toggle details or start the click animation; touch keeps normal scrolling and
tap behavior. Activation while hovered plays a brief tilt that
returns to center, then ambient motion resumes. Away from the
pointer the medal is still and centered, except during an active held drag.
The animation stops while the
control is pressed and is disabled for reduced-motion preferences. The front
artwork remains an unfiltered, full-opacity layer; four darkened silhouette
layers provide shallow depth behind it. Missing images use a bordered
placeholder.
Medal slots keep a fixed size; enlargement and details overlay the page while
neighbors move horizontally, avoiding vertical layout shifts. Player Awards
have no divider above the gallery.
When the viewer has available or removable scoped Player Awards, a Manage Awards
button opens a separate grant/removal panel. Only authorized Awards appear in
its controls; public medals remain read-only. Every submission still revalidates
the current session and Award scope on the server.
Roster Player rows present the stable Roblox ID with cached Roblox username
and validated headshot metadata from Players; Units does not query Roblox.
Demo fixtures remain read-only and have no management workflows.

## Dependencies
Shared server-only `src/lib/prisma.ts` and Prisma persistence; Next.js route
rendering. Players and Events consume only their approved Units capabilities
without transferring Unit identity, roster, Event, or authority ownership.
Units consumes `players-units-roster-read` for active roster rows and
`players-player-identity-presentation` for other Player presentation reads, and
Players consumes `units-players-awards` for public Player Award presentation.

## Invariants
Persistence access stays server-only. Protected mutations resolve the session
server-side and re-evaluate operation authority in the write transaction.
Active authorized-user periods have `endedAt = NULL`; ended periods remain
persisted and are never reused. A partial unique index permits at most one
active `(userId, unitId)` period. Membership end transactionally revokes active
grants while retaining all membership, grant, and delegation history; grants
on ended memberships are ineffective and source revocation invalidates their
delegated descendants. Ordinary removal cannot end the current
Commander/level-0 membership. Hard deletion is atomic and allowed only for a
non-RootUnit leaf with no Player membership, EventParticipation, other
protected references, additional or historical authorized-user memberships,
or PermissionGrant/delegation history. Exactly one active level-0 membership
for the current Commander is bootstrap state and may be removed only in that
Unit deletion transaction. Root settings do not confer operational permissions. Each Rank definition
belongs to exactly one RootUnit. Each Award definition belongs to one RootUnit
and one category; Player/Unit grants are current, unique associations and
recipient counts are derived. No depth limit is imposed by navigation.

## Permissions / Authority
Hierarchy browsing is public and requires no session. ADR-20260915-002 assigns
RootUnit-bounded authority persistence and server-side authority resolution to
this module. Ordinary Unit operations require their applicable existing
operational permission; Commander/Unit-owner status grants none. Structural
create, move, and delete use operation-specific Units workflows enforcing the
approved `MANAGE_STRUCTURE` territory and contextual invariants. Deletion
rejects RootUnits, non-leaves, and any protected history; the narrowly approved
bootstrap Commander teardown applies only when the Unit itself is deleted.
The RootUnit settings capability authorizes Rank catalog operations for the
current RootUnit owner. Award catalog access is available to that owner or a
full-root `MANAGE_AWARDS` grant; Award grants require `MANAGE_AWARDS` at an
in-scope Unit. Player assignment additionally requires current membership in
the Award's RootUnit. Orphaned Player Award removal is restricted to the
RootUnit owner or full-root Award manager. Players owns and enforces roster
mutations through `canManageRoster`; Units consumes its stable-ID active-Unit
read for Award scope validation. The server-only Commander bootstrap and the
Root Nation creation/bootstrap workflows use the bounded website-administrator
capability from ADR-20260915-003 (implementing the RootUnit operations accepted
by ADR-20260915-002); they do not create generalized RBAC, and website-admin
status grants no ordinary Unit-scoped permission.

## Internal Structure
`src/app/units/units.css` scopes the dark visual directory, profile header,
and organizational-tree presentation to the Units shell, using existing
surface/accent tokens and a visible sample-data label. The directory uses
expandable Unit cards; the detail family tree centers its root, distributes
sibling subtrees without overlap, and uses local horizontal scrolling for
large hierarchies.
`server/demo.ts` contains sample country roots and nested units reaching four levels, plus opt-in mode selection. Country names are ordinary Unit fixtures, not a persisted country classification. Demo pages show a sample-data label. Queries select fixtures before loading Prisma; database errors never switch to fixtures automatically. Sample IDs do not represent persisted Units.
`server/queries.ts` selects public Unit identity, profile, and commander,
ordering lists by name then ID. Total descendant counts are derived from the
loaded hierarchy, and current member counts use
the Players-owned `getCurrentRosterCounts` operation; Unit performance uses the
Statistics-owned all-Units Direct reader. Neither presentation path reads or
mutates membership or statistics persistence directly.
`server/public-presentation.ts` provides the small batched public Unit identity
and image read used by Player history rows.
`server/authorization.ts` resolves current Unit ancestry, RootUnit consistency,
memberships, grants, revocation, delegation lineage, and scope at decision time;
Commander status does not bypass operational grants. `components/unit-links.tsx`
renders reusable hierarchy links. Route adapters and route-specific states live
in `src/app/units/`.
The Awards dashboard is `/units/[unitId]/awards`. It integrates Award Library,
Award Boards, Award Statistics, and Award Registry views. Direct profile/Unit
handout controls are no longer the distribution interface.

`server/awards.ts` owns Award definitions, category-specific ordering, current
Player/Unit grant reads and writes, derived recipient counts, and the
Players-to-Units scope check. `components/player-award-medal.tsx` provides the
interactive Player medal presentation; Unit Award display and management stay
unchanged. Player membership Unit IDs are read through the Players contract
rather than by querying Players persistence directly.
`server/statistics-source.ts` provides read-only direct Unit identity and
deduplicated descendant subtree resolution for Statistics perspectives.
`server/root-nations.ts` owns the website-admin Root Nation list and the atomic
Root Nation bootstrap. The circular Unit/RootUnit foreign keys are satisfied by
one SQL statement, and the deferred database triggers validate root and
Commander consistency at commit. Its route adapters live in `src/app/admin/`.

## Extension Points
Local read presentation and query improvements may preserve this boundary. Future cross-module consumers require an approved documented contract before integration.

The approved `events-units-event-creation-authorization` contract is limited
to Event creation eligibility. Existing Event ownership, manager authority,
and manager administration remain Events responsibilities and must not be
implemented in Units.
Units also produces `units-audits-submission-authorization`; Audits consumes
only its semantic boolean and never receives authority persistence details.

## Limitations
Lists are unpaginated. The directory and detail tree assemble loaded hierarchy
data and guard traversal against repeated IDs; they do not validate or repair
stored hierarchy cycles. The complete descendant tree remains visible and may
use a locally scrollable region on narrow screens. Historically used Units
cannot be deleted in MVP; no archive/tombstone state or history cascade is
provided. Player roster persistence and mutations are owned by Players; demo
Units have no persistent rosters or assigned commander. Commander bootstrap for
existing Units remains server-only; Root Nation creation has the website-admin
`/admin/root-nations` UI. Root Nation deletion or ownership transfer has no UI
or workflow yet.

## Related Contracts
- `docs/contracts/players-units-roster-read.md` (stable).
- `docs/contracts/players-player-identity-presentation.md` (stable).
- `docs/contracts/units-players-awards.md` (stable).
- `docs/contracts/units-statistics-hierarchy-read.md` (stable).
- `docs/contracts/units-public-presentation-batch.md` (stable).
- `events-units-event-creation-authorization` (stable).
- `units-audits-submission-authorization` (stable).

## Related ADRs
- ADR-20260914-001.
- ADR-20260915-002.
- ADR-20260915-003.
- ADR-20260921-004 (accepted; amends only Event-specific `MANAGE_EVENTS`
	semantics).
- ADR-20260926-005 (accepted; RootUnit catalogs, management authority, Unit
	profile metadata, and authorized-user membership lifecycle).
- ADR-20260927-006 (accepted; Audit submission authority boundary).

## Related BCRs
- BCR-20261102-010 (approved; RootUnit Awards, grants, scoped management, and
  cross-module reads).
- BCR-20261103-011 (approved; cached Roblox identity presentation).

## AI Working Rules
GREEN local changes and logged YELLOW internal changes may proceed within an
active ticket. Authority persistence, schema, ownership, permission, and
contract semantics require the applicable approved RED authority; Ticket 19
and ADR-20260926-005 authorize only their recorded scope. Never import
persistence into client components or route pages directly.
