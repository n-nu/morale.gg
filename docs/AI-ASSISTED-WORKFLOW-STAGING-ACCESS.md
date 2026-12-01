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
  Staging-only `/staging-admin` route using existing Auth.js and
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

## 6. Human review / corrections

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
step used by CI before `npm run type-check` generated the expected Next.js
framework types; typecheck then passed.

The final deployment check found that `staging.morale.gg/staging-access`
redirects to Vercel SSO (HTTP 302), so Vercel Deployment Protection still blocks
the custom gateway before the app. No Deployment Protection setting was
changed. The local `.env` database URL targets localhost, not Neon Staging, and
the Neon CLI is unavailable; therefore the hosted migration was intentionally
not attempted. The live Staging application and its environment variables
cannot be confirmed until the owner adds the scoped Vercel exception and runs
the migration with the direct Staging URL.

## 7. Verification evidence

- Focused unit tests: `npm run test:staging-access` — 5/5 passing.
- Prisma schema validation and client generation passed.
- Disposable PostgreSQL migration validation passed with 26 migrations applied.
- Staging-mode Playwright verification passed for gate, invalid code, valid
  redemption, secure cookie attributes, revocation, and `/dev/sign-in` isolation.
- From a clean worktree after `npm ci`: lint passed; Prisma validate/generate
  passed; `npx next typegen` and typecheck passed.
- Full `npm test` passed: 188 server/domain tests and 64 presentation tests
  (252 total).
- Focused Staging access tests passed 5/5. Playwright Staging access flow passed
  1/1 against the isolated QA database.
- Production Next.js build and production Docker target build passed.
- PR #42 CI / Quality, CI / Test, CI / Build, and Vercel Preview all passed.
- PR #42 merged into `staging` as `98a06c72579aa1a83c89df492b9a222ab513661f`.
- Hosted Staging migration/deployment verification remains pending: direct Neon
  URL was not locally configured, and the canonical domain still reaches Vercel
  SSO instead of the app. Production was not touched.

## 8. Final responsibility statement

AI was used as an implementation and design aid. Repository requirements,
security boundaries, tests, migration, and documentation are reviewed and
accepted only through the repository's normal ticket, verification, and pull
request workflow. Final deployment and provider changes remain under human
repository-owner control.
