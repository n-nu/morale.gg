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
domain module. The Next.js build and proxy conventions were verified through
TypeScript/build checks. Migration and hosted provider configuration remain
subject to normal deployment verification.

## 7. Verification evidence

- Focused unit tests: `npm run test:staging-access` — 5/5 passing.
- Prisma schema validation and client generation passed.
- Disposable PostgreSQL migration validation passed with 26 migrations applied.
- Staging-mode Playwright verification passed for gate, invalid code, valid
  redemption, secure cookie attributes, revocation, and `/dev/sign-in` isolation.
- Full lint passed.
- Focused unit tests passed 5/5.
- Typecheck and build reached the repository's existing `neon.ts` import and
  were blocked because `@neon/config/v1` is undeclared and unavailable after
  `npm ci`; application routes compiled before that build/typecheck boundary.

## 8. Final responsibility statement

AI was used as an implementation and design aid. Repository requirements,
security boundaries, tests, migration, and documentation are reviewed and
accepted only through the repository's normal ticket, verification, and pull
request workflow. Final deployment and provider changes remain under human
repository-owner control.
