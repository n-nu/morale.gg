# Milestone 3 Final Report

**Audit date:** 2026-11-30
**Environment under review:** morale.gg Staging
**Decision:** Staging is deployed and the outer gateway is reachable. The
application is **not yet ready for an authenticated product demo** because
authorized Staging identities and synthetic app data have not been prepared.
Production launch, promotion to `main`, and release tags remain deferred.

## Requirement and readiness audit

| Area | Status | Evidence and remaining limit |
|---|---|---|
| Local installation and reproducibility | **Verified** | Clean linked checkout; `npm ci`, Prisma validate/generate, all 26 migrations and an explicitly confirmed demo reset on an isolated local PostgreSQL 16 database. Commands are in the [README setup](../README.md#setup) and [verification guide](VERIFICATION.md). |
| Core MVP | **Implemented; tests pass** | The documented Units, Players, Events, Audits, battlefield, and statistics surfaces are present. Full suite passed 252/252; coverage results are in [Milestone 3 metrics](MILESTONE-3-METRICS.md). |
| Staging deployment | **Verified, limited to anonymous smoke** | `staging.morale.gg` serves the gateway. `/staging-access` returned 200; `/`, `/staging-admin`, `/players`, `/units`, and `/events` redirected to it; `/dev/sign-in` returned 404. |
| Access-gateway browser flow | **Verified locally** | Playwright passed 1/1 against a local Staging-mode production server and throwaway DB: invalid code denied, valid code redeemed, HttpOnly/SameSite cookie attributes observed, revocation invalidated the session, and `/dev/sign-in` remained 404. Source inspection verified the Secure setting for production/Vercel. No hosted grant was created or used. |
| Hosted Staging administration and Google auth | **Manual verification needed** | The owner reported Staging variables and administrator IDs configured; their values were not inspected. No authorized Staging grant, Google identity, or live `/staging-admin` session was available for verification. |
| Neon Staging migration | **Verified read-only** | Project `morale.gg`, branch `staging`, database `neondb`: 26/26 migrations applied, including `20261130202234_staging_access_gateway`; both access tables exist. No hosted writes were performed. |
| Hosted demo data | **Not ready** | A read-only count found one `User` and zero `Unit`, `Player`, or `Event` rows. No pre-migration counts exist, so a before/after preservation claim cannot be made. Do not run `demo:reset` on hosted Staging. |
| CI and PR rollout | **Passed for rollout PRs** | PR #42 and PR #43 each passed `CI / Quality`, `CI / Test`, `CI / Build`, and Vercel deployment. #42 merged to `staging` as `98a06c72579aa1a83c89df492b9a222ab513661f`; #43 merged as `a0767502e2f4b2cb7b440b85343ea877725f2e0b`. |
| AI-assisted workflow evidence | **Updated** | [AI workflow evidence](AI-ASSISTED-WORKFLOW-STAGING-ACCESS.md) records accepted, adapted, rejected, and unverified items, including the local-only `neon.ts` typecheck issue. |
| Contribution statement | **Needs human completion** | [Contribution statement](CONTRIBUTION-STATEMENT.md) reports repository authorship evidence and explicitly leaves team roles, aliases, review, and presentation work for teammate confirmation. |
| Production release | **Deferred** | `main` remains `dec835299209acd8406fcd02e3b0bcf04a52ea39`; no `v1.0` or `milestone-3` tag exists. Production database, secrets, and deployment were not touched. |

The course's submission stage remains a human decision: repository evidence
supports a Staging evaluation, but does not establish whether the assignment
requires a Production deployment or merge to `main`. Confirm the rubric before
any promotion or tagging.

## Repository and environment state

- Staging candidate currently deployed: `a0767502e2f4b2cb7b440b85343ea877725f2e0b`.
- PR #42 (`feature/staging-access-gateway`) is merged to `staging`; its merge
  commit is `98a06c72579aa1a83c89df492b9a222ab513661f`.
- PR #43's rollout-evidence correction is merged to `staging` at
  `a0767502e2f4b2cb7b440b85343ea877725f2e0b`.
- `main` remains at `dec835299209acd8406fcd02e3b0bcf04a52ea39`.
- Vercel's Deployment Protection Exception is limited to the canonical
  `staging.morale.gg` domain. Standard Protection remains enabled for generated
  PR Preview deployments. This narrow exception is required for the
  application-side gateway to receive requests.
- The owner reported `APP_ENV=staging`, `STAGING_ACCESS_ENABLED=true`, the two
  gateway secrets, and `WEBSITE_ADMIN_USER_IDS` configured for Staging. Secret
  values were neither inspected nor recorded; runtime route checks do not prove
  the exact deployed values.
- Only the Neon Staging branch was inspected, using read-only queries. Preview
  and Production databases were not queried or changed.

## `neon.ts` verification issue

The earlier `@neon/config/v1` typecheck error came from a machine-local helper,
not PR #42. `git ls-files neon.ts` returns no tracked path, while
`git check-ignore -v neon.ts` identifies the root worktree's
`.git/info/exclude` rule. The broad `**/*.ts` TypeScript include caused the
ignored helper to enter the original local check. The clean linked checkout
verified tracked repository contents without that helper; no dependency was
added. A separate clean-checkout typecheck initially lacked generated
`PageProps`/`LayoutProps`; the production build generated them, then typecheck
passed. CI runs `npx next typegen` before typecheck.

## Verification summary

| Check | Result |
|---|---|
| `npm ci` | Passed; install summary reported 13 advisories (10 moderate, 3 high), not classified by dependency type |
| Prisma validate / generate | Passed |
| Local migration deploy | Passed; all 26 migrations applied to disposable PostgreSQL |
| Full tests | 252/252 passed: 188 server/domain + 64 presentation |
| Coverage | 80.48% statements/lines, 79.88% branches, 85.56% functions |
| Focused Staging access tests | 5/5 passed |
| Staging access Playwright | 1/1 passed against local Staging-mode app and DB |
| Grant lifecycle smoke | Expiration, one-redemption limit, HMAC storage, and revocation passed against disposable DB |
| Lint | Passed |
| Typecheck | Passed after Next route types were generated |
| Production Next.js build | Passed |
| Production Docker build | Passed |
| Live anonymous route smoke | Passed; exact HTTP results below |
| Hosted authenticated gateway flow | Not performed; authorized grant and demo identity unavailable |

One initial full test attempt reported an opaque failure for
`event-schedule-migration.test.ts`; the isolated test and a fresh full rerun
passed. No root cause was established for that non-reproducing first-run
failure. See the detailed [verification record](VERIFICATION.md) and
[metrics](MILESTONE-3-METRICS.md).

### Live route results

| Request | Anonymous result |
|---|---|
| `/staging-access` | 200 |
| `/` | 307 to `/staging-access?next=%2F` |
| `/staging-admin` | 307 to the gateway |
| `/players` | 307 to the gateway |
| `/units` | 307 to the gateway |
| `/events` | 307 to the gateway |
| `/dev/sign-in` | 404 |

Server-rendered app routes validate the Staging session in the root layout in
addition to the middleware redirect. The only application API route is
Auth.js; the Staging access and admin paths use server actions and explicit
environment/administrator checks. The local browser test covered the gateway
session lifecycle. Hosted Google sign-in, `/staging-admin` authorization, and
application-role separation still need an authorized human test.

## Security and operations

- Access codes and bearer session tokens are stored as keyed HMAC digests;
  plaintext code is returned to the grant creator once and is not included in
  security log fields.
- Successful redemption creates a database-backed session; the HttpOnly,
  SameSite=Lax cookie is Secure in production/Vercel. Session expiry is capped
  at 24 hours and at grant expiry.
- Code redemption checks expiry, revocation, and maximum redemption count
  transactionally. A revoked or expired grant invalidates associated access.
- Local QA verified expired-code denial and a one-redemption grant's second
  redemption denial. These lifecycle checks were against disposable PostgreSQL,
  not hosted Staging.
- The redemption limiter is in-process (10 attempts per key per 10-minute
  window), so it is not distributed across instances or retained through a
  restart. Replace or supplement it before scaling or Production.
- Staging access grants only the outer Staging gate. It does not create an
  Auth.js login or confer Owner/Manager/User application permissions.
- Production environment detection takes precedence; Staging-only routes and
  `/dev/sign-in` remain unavailable there.
- `npm ci` reported 13 advisories across the install graph. This was not a
  scoped `npm audit`; triage the affected packages before any Production
  release.

## Required human actions before a live product demo

1. Confirm with the course owner whether Staging is an acceptable submission or
   whether a separate Production/main release is required. Do not promote or
   tag until explicitly approved.
2. Prepare approved Staging Google identities and a small synthetic dataset
   using safe application workflows. Do not use hosted demo reset or enable
   `/dev/sign-in`.
3. Use an authorized Staging website administrator to create a short-lived, purpose-labeled
   grant at `/admin/staging`; privately share the code with the tester and
   revoke it after the demo.
4. Verify the gateway, Google authentication, `/admin/staging` permissions,
   one limited application role, and denial of a protected operation outside
   that role. Treat Staging access and app authentication as separate steps.
5. Complete teammate-confirmed contribution details in
   [CONTRIBUTION-STATEMENT.md](CONTRIBUTION-STATEMENT.md).
6. If a Staging credential needs rotation, update only the corresponding
   Staging-scoped Vercel variable, redeploy, and recheck the application.

## Final manual incognito test

1. Open a fresh private/incognito window at `https://staging.morale.gg`; confirm
   it shows the Staging gateway. Visit `/players`, `/units`, and `/events`
   directly; each should remain gated.
2. Submit an invalid code and confirm the generic denial. Use a valid,
   privately issued temporary code; confirm the gateway continues to Google
   authentication rather than signing in automatically.
3. Sign in with the approved Staging Google account. Verify only the
   permissions assigned to that account, then sign out.
4. Confirm `/dev/sign-in` returns 404. Ask the Staging Owner to revoke the test
   grant and verify that the browser's Staging session no longer opens
   protected pages.

Do not put a valid access code, session token, or provider credential in this
report, screenshots, source control, or issue comments.
