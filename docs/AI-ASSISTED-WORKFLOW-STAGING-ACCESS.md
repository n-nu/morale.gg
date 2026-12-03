# AI-Assisted Workflow Evidence: Staging Access Gateway

## 1. Original AI request

The AI was asked to design and implement temporary staging access codes with
expiration, revocation, hashed code storage, secure sessions, Owner-controlled
grant administration, environment isolation, middleware/request protection,
rate limiting, tests, documentation, and a focused pull request. The request
was implemented under the repository's ticket-driven workflow.

## 2. AI-proposed approach

The proposed approach separated tester authorization from application
authentication, used keyed HMACs for code and session lookup, created
server-controlled sessions tied to persistent grants, rejected or invalidated
expired/revoked grants, reused the existing website-administrator list for
grant management, and preserved local and Preview behavior through explicit
deployment environment detection.

## 3. Accepted

- **Separate Staging authorization from application RBAC.** It prevents a
  temporary code from granting or changing application roles.
- **Keyed HMAC lookup for codes and session tokens.** Plaintext secrets are not
  persisted and equivalent normalized codes resolve to the same stored digest.
- **Persistent grant and server-side session records.** Both revocation and
  expiration can invalidate access without a permanent `stagingAccess=true`
  browser flag.
- **Owner website-administrator management.** The existing
  `WEBSITE_ADMIN_USER_IDS` mechanism supplies the repository's privileged
  administrator boundary.
- **Server-side request protection.** Next.js proxy enforcement plus server
  session validation prevent protected content from being served solely through
  client redirects.

## 4. Edited / adapted

- The initial generic session concept was adapted to two persisted HMAC digests:
  one for the grant code and one for the bearer session token.
- The proposal for separate admin infrastructure was adapted to a
  Staging-only `/admin/staging` route using existing Auth.js and
  `WEBSITE_ADMIN_USER_IDS` authorization.
- Environment behavior was adapted to explicit `APP_ENV` and
  `STAGING_ACCESS_ENABLED` values with production precedence. Hostname-only
  checks were avoided.
- Session handling reused Next.js cookies and server actions, rather than
  inventing a client-side authorization mechanism.
- Request protection used the repository's Next.js 16 proxy convention, with
  route allowlists and database-backed session validation.

## 5. Rejected

- **Gating every PR Preview.** Ordinary Preview deployments continue to use
  Vercel's existing protection and application auth, while staging-mode tests
  opt in explicitly.
- **Storing plaintext access codes.** Rejected because database disclosure
  would expose all active human-readable codes.
- **A permanent browser boolean.** Rejected because it would remain valid after
  grant expiration or revocation and would not satisfy grant/session invalidation.
- **A separate admin framework or parallel rate-limiter infrastructure.** The
  repository had no established product admin framework or Redis/rate-limit
  service, so a small scoped form and bounded in-process limiter were used.
  Hosted deployments should replace or supplement the in-process limiter if
  multiple instances require distributed enforcement.

## 6. Human review / corrections and final rollout

Repository inspection confirmed that there was no pre-existing middleware or
dedicated staging module, but there was an existing `WEBSITE_ADMIN_USER_IDS`
admin boundary and local-only development sign-in behavior. The implementation
was kept repository-owned and cross-cutting rather than adding a speculative
domain module.

The initial checkout's `neon.ts` helper is not tracked by Git; it is excluded by
the machine-local `.git/info/exclude` rule. The root `tsconfig.json` includes
`**/*.ts`, so that unrelated local helper was picked up by typecheck and its
missing `@neon/config/v1` import caused the earlier local-only failure. The
feature branch does not contain that file. A clean linked worktree omitted it,
and no application dependency was added. Running the same `npx next typegen`
step used by CI before `npm run type-check` generates the expected Next.js
framework types. In this final clean-checkout run, an initial typecheck before
route types existed reported missing `PageProps`/`LayoutProps`; the production
build generated them and the subsequent typecheck passed. This is separate
from the ignored `neon.ts` issue, and no application dependency was added.

The first post-merge check found `staging.morale.gg/staging-access` redirecting
to Vercel SSO (HTTP 302). The owner then added a Vercel Deployment Protection
Exception for only `staging.morale.gg`; the dashboard shows Standard Protection
for ordinary Preview deployments and the exception for that canonical Staging
domain. No generated Preview URL was exempted.

The live anonymous route check on 2026-11-30 found `/staging-access` returning
HTTP 200; `/`, `/staging-admin`, `/players`, `/units`, and `/events` redirecting
to `/staging-access`; and `/dev/sign-in` returning HTTP 404. This verifies the
outer route gate, not a valid redemption or authenticated application role.
No plaintext access code was supplied or used during this finalization audit.

The Neon Console was explicitly on project `morale.gg`, branch `staging`,
database `neondb`. Read-only SQL found 26 migration records, all 26 applied
with none incomplete; migration `20261130202234_staging_access_gateway` is
applied, and `StagingAccessGrant` and `StagingAccessSession` both exist. The
migration SQL only creates those tables, indexes, and foreign keys. A separate
read-only count found one existing `User` and zero `Unit`, `Player`, or `Event`
rows. There was no pre-migration row-count snapshot, so this is not a
before/after data-preservation comparison. No SQL writes or Production/Preview
database actions were performed.

The owner reported that Staging variables had been configured; their values
were not inspected or recorded. The current gateway page is live, but a valid
code, `/staging-admin` privileges, normal Google sign-in, application-role
separation, redemption limit, expiry, and revocation were not re-tested against
the hosted application because no authorized grant or demo identity was
provided. The original workspace `.env` was not read or changed. A temporary
`.env` copied from `.env.example` in the isolated verification worktree was
removed during cleanup.

## 7. Verification evidence

- A clean linked checkout ran `npm ci`; Prisma validate/generate; 26 migrations
  and the explicitly confirmed demo reset on disposable PostgreSQL; then the
  full test suite.
- `npm run test:coverage` (the same serialized suite as `npm test`) passed
  252/252 tests: 188 server/domain and 64 presentation. Coverage was 80.48%
  statements/lines, 79.88% branches, and 85.56% functions. One earlier run
  reported an opaque failure for `event-schedule-migration.test.ts`; the
  isolated test and a fresh full rerun passed. No cause was established for the
  non-reproducing first-run failure.
- `npm run test:staging-access` passed 5/5. The local Staging-mode Playwright
  flow passed 1/1 against an isolated QA database, covering the gateway,
  invalid/valid codes, HttpOnly/SameSite attributes, revocation, and
  `/dev/sign-in` isolation. The browser test did not assert `Secure`; source
  inspection confirmed the production/Vercel setting.
- A separate disposable-database lifecycle smoke passed for expired-grant
  denial, one-redemption enforcement, HMAC-only code/session storage, and
  session invalidation after revocation. No hosted code was redeemed.
- Lint and the production Next.js build passed. A typecheck before Next route
  types existed reported missing `PageProps`/`LayoutProps`; typecheck passed
  after the build generated them. CI's Quality job runs `npx next typegen`
  before typecheck. The production Docker target build passed.
- `npm ci` reported 13 advisories across the installed graph (10 moderate, 3
  high); this install summary did not distinguish production from development
  dependencies, and no `npm audit` triage was run.
- PR #42 CI / Quality, CI / Test, CI / Build, and Vercel Preview all passed.
- PR #42 merged into `staging` as `98a06c72579aa1a83c89df492b9a222ab513661f`.
- PR #43 merged the rollout-evidence correction into `staging` as
  `a0767502e2f4b2cb7b440b85343ea877725f2e0b`; post-merge CI Quality, Test, and
  Build passed.
- Hosted Staging migration and anonymous gateway-route checks passed as
  described above. Authenticated happy-path and grant lifecycle checks remain
  a human/demo action. Production and `main` were not changed.

## 8. Final responsibility statement

AI was used as an implementation and design aid. Repository requirements,
security boundaries, tests, migration, and documentation are reviewed and
accepted only through the repository's normal ticket, verification, and pull
request workflow. Final Staging grants, Google identities, demo records,
Production promotion, and release tags remain under human repository-owner
control.
