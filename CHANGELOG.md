# Changelog: morale.gg

## 2026-12-01 (game update versioning)

- Change: Fixed Legacy Leaderboard low-sample toggling and cross-branch
  eligibility, honored the first Game Update's unbounded historical interval,
  and corrected the duration slider's displayed value.
- Invariants: Missing or invalid battle durations remain unavailable for
  canonical rates; no historical observations or durations are synthesized.

- Change: Completed fixed and dynamic canonical reader integration, corrected
  All Unit Types to reconstruct underlying observations, and added canonical
  percentile infrastructure and 15-Event eligibility consistency.
- Reason: Resolve remaining PR #53 statistical inconsistencies and ensure fixed
  cumulative values no longer compete using raw pooled totals.
- Invariants: Equal-weight Event rates, average Company output within Events,
  raw Audits remain unchanged, and the standardized slider is presentation-only.
- Records: BCR-20261201-015 and ADR-20261201-012.

- Change: Completed canonical statistical integration, dynamic Leaderboard
  aggregation, Event/Unit filtering, 15-Event eligibility, and client-side
  standardized-duration presentation. Routs meanings are now documented:
  Enemies Routed represents others routed and Times Routed represents self
  routed.
- Reason: Finish end-to-end version-aware performance aggregation without
  changing raw Audits or introducing combined command output.
- Invariants: Equal-weight Event rates, average Company output per Event,
  missing observations remain missing, and the slider does not alter rankings.
- Records: BCR-20261201-015 and ADR-20261201-012.

- Change: Refined dynamic scoreboard statistics into independent numeric
  observations, added canonical equal-weight per-Event per-minute rate helpers,
  enforced all active Audit observations at finalization, and added
  standardized-duration and low-sample controls to the Leaderboard.
- Reason: Remove composite value-count/separator storage and establish a shared
  duration-normalized methodology without changing raw observations.
- Invariants: Missing observations remain missing; explicit zero is valid;
  invalid or missing battle durations are excluded; the slider scales display
  equivalents only and never changes ranking populations.
- Records: BCR-20261201-015 and ADR-20261201-012.

- Change: Added the Game Update version foundation, normalized version-specific
  scoreboard definitions and Audit values, Legacy/current bootstrap, admin
  `/admin/game` configuration, update-aware Audit entry, and centralized
  historical timeframe semantics.
- Reason: Separate incompatible game-update statistics, preserve historical
  Audit interpretation, and let future scoreboard additions avoid schema
  migration for every stat column.
- Invariants: Tickets remain manually entered and independent; dynamic values
  are primitive numeric observations; slash separators are presentation-only.
  Enemies Routed and Times Routed describe others and self routed respectively;
  Overrun meanings remain unconfirmed. Formation observations are Tickets
  collected from enemies in the respective formations.
- Records: BCR-20261201-015 and ADR-20261201-012.

## 2026-12-01 (admin improvements)

- Change: Moved Staging access management to `/admin/staging` with a legacy redirect, added confirmed deletion of revoked grants, and added recent authenticated-session presence to `/admin`.
- Reason: Organize website administration while preserving the Staging gateway and administrator authorization.
- Affected contracts/modules: Repository gateway and Auth.js database sessions; additive nullable session-activity migration. See BCR-20261201-014 and ADR-20261201-011.

## 2026-11-30 (website administration)

- Date: 2026-11-30
- Ticket ID: TKT-20261130-221500-001
- Change: Added the website-administration dashboard at `/admin` with a Root Nations module: website admins can view existing Root Nations and atomically bootstrap a new top-level Nation with an existing Auth.js User as its initial Commander holding the canonical full-root permission grants. Added structured security events for Root Nation creation, page/workflow/browser tests, and documentation.
- Reason: Allow authorized website administrators to bootstrap Root Nations for communities, implementing the RootUnit operations accepted by ADR-20260915-002 using the ADR-20260915-003 website-admin capability.
- Affected contracts/modules: Units module (new `server/root-nations.ts` workflows and `/admin` route adapters); shared website-admin lib gained structured event logging. No schema, migration, or cross-module contract change. `/staging-admin` and the Staging gateway are unchanged.
- Commit reference: N/A

## 2026-11-30

- Ticket ID: TKT-20261130-231500-001
- Change: Added `npm run demo:seed:minimal`, an additive, idempotent synthetic demo seed (Demo Kingdom Nation, three Units, ten Players, memberships, one finalized Event battle with Audits and an effective result) for local and opt-in Staging demonstrations, with focused tests and documentation.
- Reason: Let the deployed Staging site support a short video/live demonstration without destructive resets or manual data entry.
- Affected contracts/modules: Repository seed tooling only; no module, contract, or schema change. Existing `demo:reset` behavior is unchanged.
- Verification: Focused seed tests (guards, idempotency, invariants, manager assignment), full suite, lint, type-check, build, Docker build, and a twice-run disposable PostgreSQL seed with browser page checks; see the ticket.

## 2026-11-30

- Ticket ID: TKT-20261130-214500-001
- Change: Let the exact Staging administration route reach its existing Google-session and website-admin allowlist checks without a tester code.
- Reason: Resolve the first-code bootstrap deadlock without opening application content, changing roles, or enabling Staging routes in Production.
- Verification: Middleware admission/isolation and page authorization regressions; see the ticket.

## 2026-11-30

- Date: 2026-11-30
- Ticket ID: TKT-20261130-200234-001
- Change: Added a persistent, Staging-only temporary access gateway with keyed-hash code/grant storage, secure server sessions, Owner-admin grant creation/revocation, rate limiting, environment isolation, proxy protection, unit coverage, and browser verification.
- Reason: Close the canonical Staging deployment to unauthorized visitors without changing application authentication or RBAC.
- Affected contracts/modules: Repository cross-cutting deployment/authentication infrastructure and Prisma schema. No existing Player, Unit, Event, Audit, or Statistics contract changed.
- Commit reference: N/A

## 2026-11-03

- Date: 2026-11-03
- Ticket ID: TKT-20261103-000054-001
- Change: Reorganized public Player profiles around selectable Ranker, Commander, and General tabs with per-view filters. Moved Player Awards beneath identity, reduced prominence of secondary identity metadata, removed Current Unit and Attendance by Unit, and retained membership history.
- Reason: Let visitors focus on one performance role at a time and prioritize the Player's awards and identity.
- Affected contracts/modules: Statistics profile presentation, Players stacked identity presentation, and public Player route. No contract or schema change.
- Commit reference: N/A

## 2026-11-03

- Date: 2026-11-03
- Ticket ID: TKT-20261103-000053-001
- Change: Reworked public Player profiles into statistical records anchored by cached Roblox identity. Added Statistics-owned timeframe/type-filtered Player, Commander, and General summaries with paginated newest-first Event histories, plus batched public Event and Unit presentation reads.
- Reason: Make the Player record easier to scan while preserving canonical Statistics ownership, identity boundaries, and source semantics.
- Affected contracts/modules: Statistics Player profile, Events/Units batch presentation, Players profile presentation. No schema or migration change.
- Commit reference: N/A

## 2026-11-03

- Date: 2026-11-03
- Ticket ID: TKT-20261103-000052-001
- Change: Replaced the demo's placeholder organization with 42 source-dated Roblox Units and 10 verified public Roblox profiles. Kept all memberships, Events, participation, Audits, results, and statistics synthetic and labeled Event activity accordingly. Added a per-run `--confirm-demo-reset` requirement while retaining the local database and RootUnit safeguards; updated the demo guides and source ledger.
- Follow-up: Expanded the source fixture to 178 distinct Units after reviewing affiliate and subgroup descriptions, and added three synthetic roster-only Players to every source Unit and the preserved RootUnit. Roster-only Players are excluded from Event-specific assignments; verified public profiles remain excluded from fabricated activity.
- Reason: Provide a realistic, reproducible Napoleonic community fixture without implying real players took part in fictional gameplay, and make destructive resets explicit.
- Affected contracts/modules: Demo reset, Players/Units seed data, demo documentation. No schema, migration, contract, or ownership change.
- Commit reference: N/A

## 2026-10-31

- Date: 2026-10-31
- Ticket ID: TKT-20261027-000041-001
- Change: Added the public Leaderboard (`/leaderboard`) with Players, Commanders, Generals, and Units boards; per-branch rankings; 14-day, 30-day, and all-time windows; sortable columns with competition ranks; and a ranking guide. Added the Statistics-owned `getDirectUnitPerformanceForAllUnits` reader. Linked the Leaderboard from the header and `/statistics`. Finite ratios across Statistics presentation now display rounded to two decimals with raw totals on hover.
- Reason: Milestone 2 Leaderboard feature; the existing per-Unit reader would re-read the full Audit source once per Unit for a Unit ranking.
- Affected contracts/modules: statistics (read-only consumption of existing contracts; no contract, schema, or ownership change).
- Commit reference: N/A

## 2026-11-01

- Date: 2026-11-01
- Ticket ID: TKT-20261027-000043-001
- Change: Added a database-backed integration assertion for finalized Audit to Ranker to Leaderboard values and stable public Player identity. Consolidated post-merge M2 verification, coverage limitations, viewport status, Leaderboard threat/OWASP reassessment, dependency audit, peer-review history, and release-tag state in the evidence index.
- Reason: Provide a truthful combined Milestone 2 evidence handoff after Tickets 41 and 42 merged.
- Affected contracts/modules: Statistics integration tests; repository QA/security documentation. No production behavior, schema, contract, or ownership change.
- Commit reference: `7bb7a5c`

- Date: 2026-11-01
- Ticket ID: TKT-20261101-000045-001
- Change: Redesigned the Event manager Battle Structure organizer with distinct side markers, explicit Command Group and Company labels, compact commander/type metadata, responsive hierarchy rails, clearer drag handles and drop targets, and accessible node-action disclosures. Added 390/768/1440 browser checks and refreshed the MVP demo walkthrough.
- Reason: Improve battlefield hierarchy scanning and narrow-screen usability without changing Event or battlefield behavior.
- Affected contracts/modules: Events presentation and shared Event-route drag/drop UI. No schema, domain semantics, authorization, persistence, or contract change.
- Commit reference: N/A

## 2026-11-02

- Date: 2026-11-02
- Ticket ID: TKT-20261102-000047-001
- Change: Redesigned the public Event Battle Structure as a responsive Attacker/Defender comparison with contained, collapsible Command Groups, distinct Company cards, Company-scoped statistics, and side jump links. Linked represented Units and public Player/Commander pages; reused already-public Unit image references with a consistent fallback icon.
- Reason: Make public Event hierarchy, finalized results, and available statistics easier to scan and navigate without changing their canonical readers or domain meaning.
- Affected contracts/modules: Events presentation and approved-Unit read-side. No Statistics DTO, Audit calculation, schema, permission, persistence, route, or contract change.
- Commit reference: N/A

- Date: 2026-11-02
- Ticket ID: TKT-20261102-000046-001
- Change: Replaced Battle Structure tree rails and dedicated drag grips with nested rounded node surfaces that drag by their bodies. Group shells now accept drops across the full container, while interactive controls and nested nodes are excluded from parent drag starts. Added responsive browser coverage for node containment, Move actions, validation feedback, and real Company/group moves with restoration.
- Reason: Make hierarchy containment clearer and node movement easier without changing battlefield behavior.
- Affected contracts/modules: Events presentation and shared Event-route drag/drop UI. No schema, domain semantics, authorization, persistence, or contract change.
- Commit reference: N/A
