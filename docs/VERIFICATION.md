# Setup and Verification

Use the [README setup](../README.md#setup) for application setup. The canonical
[QA plan](QA_PLAN.md) defines test layers and completion criteria. For Ticket 42
evidence, use the disposable database procedure below rather than resetting a
developer database. Historical submission results below remain dated evidence.

## Database

With PostgreSQL running and `.env` configured:

```bash
npm run db:validate
npm run db:generate
npm run db:migrate:deploy
npm exec -- dotenv -e .env -- prisma migrate status
```

Expected migration status: the database schema is up to date.

## Tests

`npm test` discovers and serializes all existing Node/tsx tests. It requires a
migrated, seeded disposable database. `npm run test:coverage` runs the same suite
with the [documented coverage scope](COVERAGE.md). Focused checks remain available:

```bash
npm run test:website-admin
npm run test:dev-sign-in
npm run test:auth-nav
npm run test:demo-seed
npm run test:staging-access
npm run test:staging-maintenance
```

For Staging gateway browser verification, run the application with
`STAGING_ACCESS_ENABLED=true`, `APP_ENV=staging`, and a migrated disposable
database. Set `QA_STAGING=true` only for the staging-mode Playwright server:

```bash
npm run test:browser -- tests/browser/staging-access.spec.ts
```

The browser check verifies gateway gating, invalid-code feedback, valid redemption,
HttpOnly/SameSite cookie attributes, revocation, and `/dev/sign-in` 404 behavior.
Source inspection verifies the Secure setting for production/Vercel; the browser
test does not assert it. The test
uses only the disposable QA database and removes its temporary grant afterward.

For Staging database-maintenance browser verification (destructive), use only a
disposable local QA database — never live Neon Staging. Start the server with
`APP_ENV=staging` and `WEBSITE_ADMIN_USER_IDS=demo-user-root-commander` on a
`demo:reset`-seeded QA database, then in the test terminal set the same QA
`DATABASE_URL` plus `QA_STAGING_MAINTENANCE=true` and run:

```bash
npm run test:browser -- tests/browser/admin-staging-maintenance.spec.ts
```

The spec wipes all domain data and reseeds only the minimal demo world, so run
it after (or separately from) the rest of the browser suite and re-run
`npm run demo:reset` afterwards if the QA database is reused. Without
`QA_STAGING_MAINTENANCE=true` the spec skips.

For the database-backed MVP integration surfaces, run these one at a time against the configured local database. They mutate isolated fixture rows and should not be run as parallel files against the same database:

```bash
npm exec -- dotenv -e .env -- tsx --conditions react-server --test src/modules/audits/server/battlefield-structure.integration.test.ts
npm exec -- dotenv -e .env -- tsx --conditions react-server --test src/modules/audits/server/command-groups.integration.test.ts
npm exec -- dotenv -e .env -- tsx --conditions react-server --test src/modules/statistics/ranker.integration.test.ts
npm exec -- dotenv -e .env -- tsx --conditions react-server --test src/modules/statistics/event-battle.integration.test.ts
npm exec -- dotenv -e .env -- tsx --conditions react-server --test src/modules/statistics/attendance.integration.test.ts
npm exec -- dotenv -e .env -- tsx --conditions react-server --test src/modules/units/server/workflows.test.ts
npm exec -- dotenv -e .env -- tsx --conditions react-server --test src/modules/units/server/authorization.test.ts
```

MVP presentation tests can be run together:

```bash
npm exec -- tsx --test src/modules/units/components/management.test.tsx src/modules/players/components/roster.test.tsx src/modules/players/components/directory.test.tsx "src/app/events/[eventId]/battle-structure.test.tsx" src/app/events/battle-structure-public.test.tsx src/modules/statistics/player-presentation.test.tsx src/modules/statistics/unit-presentation.test.tsx src/modules/statistics/presentation.test.tsx
```

Leaderboard tests (Milestone 2). The reader test mocks Prisma and needs no database:

```bash
npm exec -- tsx --conditions react-server --test src/modules/statistics/leaderboard-model.test.ts src/modules/statistics/leaderboard.test.ts
npm exec -- tsx --test src/modules/statistics/leaderboard-presentation.test.tsx
```

On Windows PowerShell, replace `npm` with `npm.cmd` if script execution policy blocks `npm.ps1`.

## Static Checks and Build

```bash
npm run lint
npm run type-check
npm run build
git diff --check
```

## Demo Database and Browser Smoke Check

`npm run demo:reset -- --confirm-demo-reset` destructively replaces local application data except for the preserved RootUnit and its Commander identity/session. The explicit confirmation flag is required for every run. Review its safeguards and preservation behavior in the [README](../README.md#reset-and-reseed-demo-data) before running it. Source-based community facts and the synthetic activity boundary are documented in [DEMO_DATA_SOURCES.md](DEMO_DATA_SOURCES.md). Then start `npm run dev`, open `http://localhost:3000/dev/sign-in`, sign in as a demo identity, and follow [MVP_DEMO.md](MVP_DEMO.md). Development sign-in requires `npm run dev` and `DEV_SIGN_IN_ENABLED="true"`; it is unavailable in production builds.

## Submission Verification Results (2026-09-30)

- `npm ci`: passed; installed from the lockfile. npm reported 7 dependency advisories (1 moderate, 5 high, 1 critical); no dependency changes were made.
- `docker compose up -d`: passed; PostgreSQL 16 service remained running.
- `npm run db:validate`: passed.
- `npm run db:generate`: passed with Prisma Client 7.10.0.
- `npm run db:migrate:deploy`: passed; no pending migrations.
- `npm exec -- dotenv -e .env -- prisma migrate status`: passed; schema up to date, 20 migrations.
- `npm run db:seed`: passed using the preserved Commander User ID for the idempotent root upsert.
- `npm run demo:reset`: passed on `localhost/morale_gg`; its reader smoke covered Units, Event detail, public/manager Battle, `/audits`, Ranker 14-day/30-day/all-time, Commander, General, Unit, and attendance. Result: 1 RootUnit, 41 Units, 132 Players, 10 Events, 56 approved participations, 48 Companies, 34 Event Command Groups, 29 FINAL and 7 DRAFT Audits, and 5 effective Event results.
- Focused scripts: website authorization 7/7 passed; authentication navigation 4/4 passed; demo-seed safety 4/4 passed.
- MVP integration files: one combined invocation reported 44 passed and one PostgreSQL `40001 TransactionWriteConflict` while multiple database-mutating files ran together. The failed battlefield-structure file passed when rerun alone (1/1). This is test-fixture contention, not a reproduced behavior failure; run database-backed files one at a time as listed above.
- MVP presentation tests: 29/29 passed.
- `npm run lint`: passed.
- `npm run type-check`: passed (`tsc --noEmit`).
- `npm run build`: passed; Next.js compiled, type-checked, collected page data, and generated the app routes.
- `git diff --check`: passed. Repository-relative Markdown links in the changed submission documents resolve.
- Browser smoke: authenticated local session; `/units`, `/units/demo-unit-french-line-1`, `/units/demo-unit-french-line-1/manage`, `/units/demo-unit-british-line-1`, `/players/demo-player-001`, `/events`, `/events/demo-event-main-review`, `/events/demo-event-main-review/manage`, `/audits`, and `/statistics` returned HTTP 200 with expected page headings. The dev-server log showed no 500 responses or runtime errors.

No hosted deployment was found or claimed. Google OAuth works for the existing local session; seeded manager fixture Users do not have credentials or Google Accounts of their own.

## Grading-Access Verification (2026-09-30, TKT-20260930-000040-001)

- Fresh scratch database (`morale_gg_fresh_check`, dropped afterward): `npm run db:migrate:deploy` then `npm run demo:reset` with no RootUnit, no `ROOT_UNIT_COMMANDER_USER_ID`, and no Google credentials passed; it bootstrapped `root-morale-gg` with `demo-user-root-commander`, reseeded the full demo world, and its reader smoke passed.
- `npm run dev` + `/dev/sign-in`: signing in as Demo Root Commander reached `/units/demo-unit-french-army/manage`, `/events/demo-event-main-review/manage`, `/events/create`, and `/audits`; sign-out cleared the session; the Limited Roster Manager was denied French Unit management.
- `next start` with `DEV_SIGN_IN_ENABLED="true"`: `/dev/sign-in` returned 404, the header showed no demo link, and invoking the server action directly failed with "Development sign-in is disabled." without setting a cookie.
- `npm run test:dev-sign-in` 2/2, `npm run test:auth-nav` 5/5, `npm run test:demo-seed` 4/4, `npm run lint`, `npm run type-check`, and `npm run build` passed.

## Ticket 42 isolated reproduction (PowerShell)

Do not run these suites against an existing developer database. The separate
Compose project below uses PostgreSQL 16, loopback port 5542, and temporary
in-memory storage; stopping/removing that QA container discards only its data.
It does not use the application's named volume or container. Keep the database
up until all tests and screenshots are collected. Environment variables below
are process-local and override `.env`/`.env.local`; no local file is overwritten.

```powershell
npm ci
docker compose -p morale-qa -f tests/compose.qa.yaml up -d --wait
$env:DATABASE_URL='postgresql://morale_gg:qa-local-only@127.0.0.1:5542/morale_gg_qa'
$env:POSTGRES_DB='morale_gg_qa'
$env:POSTGRES_PORT='5542'
$env:DEV_SIGN_IN_ENABLED='true'
$env:UNITS_DEMO_MODE='false'
$env:AUTH_SECRET = node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
npm run db:validate
npm run db:generate
npm run db:migrate:deploy
npx prisma migrate status
npm run demo:reset -- --confirm-demo-reset
npm test
npm run test:coverage
npx next typegen
npm run lint
npm run type-check
git diff --check
npx playwright install chromium
npm run dev -- --webpack --hostname 127.0.0.1 --port 3100
```

In a second terminal set the same QA `DATABASE_URL`, then run
`npm run test:browser`. The server must have `DEV_SIGN_IN_ENABLED=true`, seeded
QA data, and no conflicting `NODE_ENV`. Tests never seed/reset a database.
Wait for all database integration tests to finish before browser mutation tests.
The dev server uses webpack here to permit a comparison if the local Turbopack
worker fails; it is not a change to the application's default bundler.

For the Legacy Leaderboard regression, keep the isolated QA server and database
running, then in a second terminal use the same QA `DATABASE_URL` and run:

```powershell
$env:LEGACY_BROWSER_BASE_URL='http://127.0.0.1:3100'
node --conditions=react-server --import=tsx --test src/modules/statistics/legacy-leaderboard.integration.test.ts
```

This creates and removes synthetic Legacy and Formation fixtures, exercises all
four readers and the browser, and checks duration scaling and the 14/15-Event
boundary. Without `LEGACY_BROWSER_BASE_URL`, the database checks still run but
the embedded browser checks do not. Missing or invalid Event durations cannot
produce canonical rates: recover confirmed durations from authoritative records
through an approved data correction, or retain missing rates; do not infer them.

After stopping the dev server, in the configured terminal:

```powershell
npm run build
# If the local Turbopack worker crashes, record the failure and separately try:
npm run build -- --webpack
npm start -- --hostname 127.0.0.1 --port 3100
```

In the second terminal set `$env:QA_PRODUCTION='true'`, then run
`npm run test:browser`. The production server must still have the explicit demo
enablement flag: the check proves NODE_ENV isolation, not merely a disabled flag.
The development and production tests intentionally skip the opposite environment;
both runs are required. `npm run test:dev-sign-in` separately exercises direct
action rejection in production/test/disabled development and unknown identities.

Raw coverage, browser JSON, screenshots and optional logs belong under ignored
`coverage/`; selected reviewed screenshots and concise durable results belong in
`docs/security-evidence/`. Do not commit traces/cookies/session tokens or `.env`.
After stopping the test servers, remove only the QA container/network with:

```powershell
docker compose -p morale-qa -f tests/compose.qa.yaml down
```

### Milestone 3 finalization audit — 2026-11-30

The clean verification checkout was based on `origin/staging` at
`a0767502e2f4b2cb7b440b85343ea877725f2e0b`. It used Node 24.15.0/npm 11.12.1
and a separate PostgreSQL 16 Compose project on loopback port 5542 with
temporary storage. No hosted database was used by local tests.

- `npm ci`: passed. npm reported 13 advisories (10 moderate, 3 high) in the
  installed dependency graph; this summary did not classify production vs
  development dependencies. No `npm audit` triage or dependency changes were
  made.
- Prisma validate/generate and `prisma migrate deploy`: passed on the disposable
  database; all 26 repository migrations applied. The guarded demo reset was
  explicitly confirmed for that local QA target only.
- `npm run test:coverage`: 188 server/domain and 64 presentation tests passed,
  252/252 total, with no failures or skips. Coverage: statements 80.48%, lines
  80.48%, branches 79.88%, functions 85.56%. The first attempt had one opaque,
  non-reproducing failure for the Event schedule migration test; the isolated
  test and a fresh full rerun both passed.
- `npm run lint`: passed. A typecheck before Next.js route types had been
  generated reported missing `PageProps`/`LayoutProps`; after the production
  build generated those types, `npm run type-check` passed. CI's Quality job
  uses `npx next typegen` before typecheck.
- `npm run test:staging-access`: 5/5 passed.
- `npm run build`: passed. `docker build --file Dockerfile ...` built the
  production target successfully. The temporary image, QA container/network,
  and local `.env` were removed after verification.
- The Staging access Playwright test passed 1/1 against a local
  Staging-mode production server and the isolated QA database. It covered
  anonymous gating, invalid-code denial, valid-code redemption, HttpOnly and
  SameSite cookie attributes, revocation invalidation, and `/dev/sign-in` 404.
  Source inspection confirmed the Secure cookie setting for production/Vercel;
  the browser test did not assert it. A separate disposable-DB lifecycle smoke
  passed for expired-grant denial, one-redemption enforcement, HMAC-only
  code/session storage, and revocation invalidation. Neither check used the
  hosted Staging database or created a live grant.
- Anonymous live HTTP checks on `staging.morale.gg`: `/staging-access` 200;
  `/`, `/staging-admin`, `/players`, `/units`, and `/events` 307 to the gateway;
  `/dev/sign-in` 404. The browser test and live anonymous checks do not prove
  authorized Google sign-in or live admin access.
- Read-only Neon Staging inspection found 26/26 migrations applied, the
  Staging access migration applied, both access tables present, one `User`, and
  zero `Unit`, `Player`, or `Event` rows. No pre-migration counts were recorded,
  so this is not a before/after preservation comparison. No Preview or
  Production database was queried or changed.
- PR #42 and PR #43 each passed `CI / Quality`, `CI / Test`, `CI / Build`, and
  the Vercel deployment check. PR #42 merged to `staging` as
  `98a06c72579aa1a83c89df492b9a222ab513661f`; PR #43 merged as
  `a0767502e2f4b2cb7b440b85343ea877725f2e0b`. The live Vercel configuration
  has a narrow exception for `staging.morale.gg`; generated PR Preview
  deployments retain Standard Protection.

The TypeScript issue caused by `neon.ts` is resolved by verifying the tracked
branch contents in a clean worktree: the helper is untracked and excluded by
`.git/info/exclude`, while `tsconfig.json` includes `**/*.ts`. It is not in the
PR and no `@neon/config/v1` dependency was added.

The hosted Staging variables were reported as configured by the owner; secret
values were not inspected or recorded. No authorized Staging grant, Google
identity, or synthetic app dataset was available, so redemption/admin/role
checks against the hosted deployment remain manual. Production, `main`, and
release tags were not changed.

### Branch/review/release audit — 2026-10-29

- Work branch: `qa/m2-foundation`, tracking `origin/qa/m2-foundation`; starting
  commit `86ac18400c59565a0090d2167ea27974afd888c2`. M1 application baseline and
  fetched `origin/main`: `e67ecb78f7e982172b789d8243de71bc5723ebd6`.
- `git ls-remote --tags origin` confirms two meaningful releases: annotated
  `milestone-0` peels to `89875adba3a8b04e679685adf04a6801a134c0d0`
  (Milestone 0 artifacts); lightweight `milestone-1` points to `e67ecb7`
  (M1 merge PR #26). Local tags agree. No M2 tag was created.
- No project-level CHANGELOG or `.github` workflow/review template was found;
  module changelogs, completed tickets and Git preserve history. Recommend a
  concise M2 release note assembled by Emil from reviewed tickets, rather than
  treating a template as release evidence.
- Follow AGENT_WORKFLOW's ticket scope, ACTIVE → REVIEW → COMPLETED lifecycle,
  validation and explicit authorization for commit/push/merge/tag. Use a focused
  PR referencing Ticket 42, exact checks and limitations; obtain substantive peer
  review before merge. Git history proves prior PR merges, not approval quality
  or enforced branch protection. GitHub branch-protection settings and Ticket 42
  PR/reviewer state were not independently verified. No peer review is claimed.
## Leaderboard Verification (2026-10-31, TKT-20261027-000041-001)

- Database: fresh local schema, `npm run db:migrate:deploy`, then `npm run demo:reset` (29 FINAL Audits, 132 Players, 10 Events); reader smoke passed.
- Leaderboard tests: model 9/9, readers 5/5 (mocked Prisma), presentation 9/9. Existing presentation suite plus Leaderboard presentation: 38/38. Existing Statistics unit tests (Commander, General, Unit, windows, ratios, attendance): 8/8.
- Live reader equivalence against the demo database (14-day, 30-day, all-time): 286 checks passed — every Players, Commanders, and Generals row equals its Ranker, Commander, or General reader entry; `getDirectUnitPerformanceForAllUnits` equals `getDirectUnitPerformance` for every Unit; no internal `Player.id` appears in any board payload.
- Responsive (all four boards, all-time data): 390px, 768px, and 1440px have no page-level horizontal overflow and no sticky-column overlap; tables scroll locally at 390px (and at 768px for the wider boards) and fit at 1440px. Two defects found and fixed during the check: the rank column rendered narrower than the sticky name column's offset (overlapping the first metric), and the added header link compressed the development-only sign-in button at 768px.
- Browser: window switching keeps board and branch; header highlights Leaderboard; `/statistics` links to each board; Player pages show `KDR 2.07` instead of the raw float. No server errors or browser console errors.
- `npm run lint`, `npm run type-check`, `npm run build` (route `/leaderboard` generated), and `git diff --check` passed. Prisma schema unchanged.

### Milestone 2 reconciliation — 2026-11-01

- Ticket 41 PR #27 merged to `main` as `758bb5d3e0392633a14d70e87cc7c103d3c6fbf5`;
  final source branch HEAD was `7fa52a357f89549865e83ff0338fa0a19952b477`.
  GitHub recorded an APPROVED substantive review by Emil (`n-nu`) on
  implementation commit `e1e8973809a68c6084801c71e252d53e95544ac0`; no checks
  were configured on the PR. Its completion record is archived separately.
- Ticket 42 dependency remediation upgraded Next.js / eslint-config-next to
  16.4.3 and Prisma / client / PostgreSQL adapter to 7.10.1. On the remediated
  branch, `npm ci`, lint, type-check, build, Prisma validate/generate, focused
  auth/security tests, and `git diff --check` passed. Production audit is 0;
  full audit retains 19 moderate development-tool findings. Docker was
  unavailable, so database-backed coverage was not rerun; the documented
  164-test / 79.71% M1 baseline remains historical evidence.
- After merging PR #27 into `qa/m2-foundation`, the combined production build
  passed and included `/leaderboard`; Leaderboard reader/model tests passed
  14/14 and presentation tests passed 9/9. Combined lint, type-check, and
  `git diff --check` also passed.
- Ticket 42 PR #28 merged from `qa/m2-foundation` at source HEAD
  `b80b901043ff6b7807d79c481b9b6ac0f06352dd`; merge commit is
  `0a310e88463f8037c418bb1cffbbd3500d166e46`. No CI checks or branch
  protection were configured. GitHub rejected an APPROVE review because Emil
  (`n-nu`) authored the PR; Emil submitted a substantive COMMENT review and,
  at his explicit direction, proceeded with merge without waiting for
  `ChanMan64`. The comment is not represented as an approval.
- Both blockers were complete and merged when Ticket 43 became READY for its
  post-merge integration handoff. Execution began on
  `qa/m2-final-integration` at `1a34fda7357f384cd438bda4149d54ec64241589`;
  current results follow.

## Ticket 43 final review — 2026-11-01

### Refreshed state and implementation review

- The refreshed PR #29 head before final-review evidence corrections was
  `cd8a02b100e86970ef2fc496e6730513bf38a35b`, branch
  `qa/m2-final-integration`, base `main`; PR was OPEN with merge state CLEAN.
  Ticket 43 remained in REVIEW. Ticket 41 and 42 merge commits remain ancestors.
- Source review confirmed `getLeaderboard` composes approved Ranker,
  Commander, General, and all-Units Direct readers. Windows use canonical Event
  times and the Audits-owned effective-finalized source. Player K/D and
  (K+A)/D are pooled from raw totals, per-Audit averages remain arithmetic
  averages of raw counts, and zero-denominator states are preserved. Supported
  boards partition by Regular/Rifles/Cavalry/Artillery; Generals are not
  type-partitioned. Query values are allowlisted, Player links use the stable
  public game ID with safe name fallback, and Unit rows use the existing public
  Unit route. The PR contains no production-code changes, and no material
  Leaderboard implementation defect was substantiated.

### Isolated database and integration results

- `npm ci` succeeded. Docker Desktop 29.8.0 ran project
  `morale-m2-ticket43` from `tests/compose.qa.yaml`: PostgreSQL 16, loopback-only
  `127.0.0.1:5542`, tmpfs-backed disposable storage. The existing `.env`
  database at `localhost:5432/morale_gg` was not used.
- Applied the 20 project migrations and ran Prisma migration status:
  **Database schema is up to date**. `npm run demo:reset` completed with 41
  Units, 132 Players, 10 Events, and 29 FINAL / 7 DRAFT Audits; the seeded
  Statistics reader smoke succeeded.
- The Ticket 43 finalized Audit → Ranker → Leaderboard integration case passed,
  including pooled values, window/type behavior, and stable public Player
  identity. The full `npm run test:coverage` suite passed **187/187 tests**
  (145 server/domain; 42 presentation/calendar), zero failed/skipped. Broader
  database-backed Statistics/Audit integration tests were included in that
  suite and passed.
- Measured combined coverage: statements **81.08%** (5,749/7,090), branches
  **79.18%** (1,430/1,806), functions **84.70%** (576/680), lines **81.08%**
  (5,749/7,090). The 70% statement target is met. Statements are 1.37 points
  above the historical M1 79.71% baseline; see [COVERAGE.md](COVERAGE.md).

### Browser, fresh setup, and security evidence

- The focused Ticket 43 Playwright matrix passed **3/3** viewport tests and the
  complete `npm run test:browser` passed **7**, with **2 production-only tests
  skipped** because the tested server was `next dev`. At 390/768/1440px, the
  required public routes (`/dev/sign-in`, `/statistics`, `/leaderboard`,
  `/events`, and the public Event/Battle Structure) and root-manager routes
  (Unit management, Event management/Battle Structure, `/audits`) returned
  HTTP 200, rendered H1s and had no page-level horizontal overflow or browser
  runtime errors. Leaderboard sort, board, window, and branch interactions
  passed at all three widths; the wide table was locally scrollable at mobile
  and tablet widths. Details and QA42-UI1 assessment are in
  [viewport evidence](security-evidence/viewports.md#ticket-43-combined-m2-viewport-verification--2026-11-01).
- Fresh setup used `npm ci`, the isolated database, Prisma validate/generate,
  migrations/status, and `npm run demo:reset`. Development `/dev/sign-in`,
  session creation/rotation/sign-out, root management routes, and limited-user
  Unit-management denial were exercised in Chromium. Production `next start`
  demo-auth cases were not rerun; the earlier Ticket 42 production-mode
  evidence remains the latest.
- Final `npm run lint`, `npm run type-check`, `npm run build`,
  `npm run db:validate`, `npm run db:generate`, and `git diff --check` all
  passed, run sequentially. The production build includes `/leaderboard`.
- Current dependency audit: production **0** findings; complete dependency
  tree **19 moderate**, **0 high/critical**, all documented development-tool
  advisories. No dependency changes were made during this final review.

### Security, limitations, and release state

- The M2 Leaderboard threat and OWASP reassessments are recorded in
  [THREAT_MODEL.md](THREAT_MODEL.md) and [OWASP_BASELINE.md](OWASP_BASELINE.md).
  They document public-data/query boundaries and all-time/unpaginated load risk;
  no Critical/High production security issue or other new vulnerability was
  substantiated.
- Existing release tags are `milestone-0` at
  `c0420382ba63403983ca4a2d781cfdf9ccb6fbcc` and `milestone-1` at
  `e67ecb78f7e982172b789d8243de71bc5723ebd6`; the two-tag minimum is met.
  There is no `milestone-2` tag.
- PR #29's final head was `ce8403f6266452b524727367f5b564e6ab8511c8`;
  Emil submitted a substantive COMMENT review (not independent peer review,
  because he is the author), and the PR merged as
  `522b8485bf685db67c47ad83ea04bf8809cb51c5`. The completion record and
  [M2_EVIDENCE.md](M2_EVIDENCE.md) record the lifecycle.
- Remaining limitations are the 19 moderate development-tool advisories, no
  fresh production-mode demo-auth browser run, and the rechecked QA42-UI1
  narrow Event-manager layout issue. QA42-UI1 remains a known, non-blocking
  mobile usability limitation; its current evidence is in
  [viewport evidence](security-evidence/viewports.md).

## Source-Based Demo Fixture Verification (2026-11-03)

- On the isolated PostgreSQL QA database, Prisma validation/generation,
  migration deployment/status (24 migrations), and the confirmed demo reset
  passed. The reset needed no Roblox network access and completed in 12.10s.
  Final counts: 1 RootUnit, 43 Units, 142 Players, 7 Users, 136 memberships,
  10 Events, 56 approved / 3 requested / 2 denied participations, 48
  AtomicEventUnits, 34 EventCommandGroups, 29 FINAL / 7 DRAFT Audits, and 5
  effective / 1 superseded / 1 pending Event results. Reader smoke passed for
  Units, Event detail, public/manager Battle, Audits, Ranker (14-day, 30-day,
  all-time), Commander, General, Unit, and attendance.
- `npm test`: **217/217 passed** (167 server/domain, 50 presentation).
  `npm run lint`, `npm run type-check`, `npm run build`, and
  `git diff --check` passed. No schema or migration files changed.
- Focused browser checks passed for the baseline, Manage Unit, Ticket 43, and
  Units directory/detail routes, including 390px, 768px, and 1440px coverage;
  two production-only baseline tests were skipped in development mode.
- Full browser suite: **19 passed, 2 skipped, 2 failed**. The remaining failures
  are Award-catalog column alignment (3.77px at 1440px) and Ticket 45 Event
  battle-structure drag/drop restoration. Their relationship to this fixture
  change is unconfirmed; neither failure concerns a changed demo identity or
  source-based Unit assertion. Do not treat the full browser suite as passing.
- Final QA reset restored the clean seed after browser tests. The temporary
  browser server/app copy and disposable QA Compose project were stopped and
  removed; the pre-existing server on port 3000 was left untouched.

## Expanded Unit fixture follow-up (2026-11-03)

- On the isolated PostgreSQL QA database, Prisma validation/generation,
  deployment of all 24 migrations, migration status, and the confirmed demo
  reset passed. Reader smoke passed. The fixture contains 178 source-based
  Units plus the preserved RootUnit.
- Final counts: 1 RootUnit, 179 Units, 679 Players, 7 Users, and 673
  UnitMemberships. This includes three active synthetic roster-only Players
  for every source Unit and the preserved RootUnit. The reset verifies every
  such roster count; those Players are excluded from Event-specific assignment.
  The ten verified public Roblox profiles remain excluded from fabricated
  membership and gameplay history. Event, Audit, and result counts remain
  unchanged from the prior fixture verification above.
- `npm test`: **218/218 passed** (167 server/domain, 51 presentation).
  `npm run lint`, `npm run type-check`, `npm run build`, focused demo seed tests,
  and `git diff --check` passed. No schema or migration files changed.
- After the user's explicit confirmation, the main local database was refreshed
  with the expanded fixture. It has the same 1 RootUnit, 179 Units, 679 Players,
  7 Users, and 673 UnitMemberships verified on QA.
- Focused browser verification against the refreshed main app passed **3/3**:
  Units directory/detail routes and Unit management, across 390px, 768px,
  1024px, 1440px, and 1920px. A newly added U.S. Cavalry Detachment roster
  displayed three active synthetic Players with synthetic-ID labels; the
  management roster count reflected the added synthetic member. At that point,
  the full browser suite was not rerun; its two failures were resolved in the
  follow-up below.
- The disposable QA Compose project was stopped and removed. The pre-existing
  development server was left untouched.

## Award and demo browser-verification follow-up (2026-11-04)

- Against the isolated PostgreSQL QA database, the full Playwright suite passed
  **22 tests with 2 production-only skips and 0 failures**. Award catalog
  alignment and Ticket 45 drag/drop restoration passed at their required
  viewports.
- Focused baseline and medal checks passed **5 tests with 2 production-only
  skips**. The baseline profile assertion now checks the cached username and
  avatar shown by the current UI. The medal test creates a temporary second
  Player Award grant for adjacent-medal interaction and removes it afterward.
- `npm run lint`, `npm run type-check`, and `git diff --check` passed. The
  existing `npm test` result remains **218/218 passed**; QA migration, reset,
  and seed assertions are recorded above.
- The temporary app copy and isolated `morale-ticket50` QA database were
  removed after verification. The existing development server on port 3000
  remained running and untouched.
