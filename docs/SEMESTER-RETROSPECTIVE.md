# Semester Retrospective

**Evidence window:** repository history through 2026-11-30. This is a
repository-grounded retrospective, not a substitute for individual teammate
reflections.

## Starting point and evolution

The project began with a structured Napoleonic Wars organization/statistics
MVP. The implementation grew into a Next.js/TypeScript server-rendered
application with Auth.js/Google authentication, Prisma/PostgreSQL persistence,
history-preserving Unit and Player membership, Event participation, battlefield
structure, immutable Audits, and query-derived statistics. The current scope
and known deferred product concepts are in
[MVP requirements](MVP_REQUIREMENTS.md).

Milestone 2 added the public Leaderboard and a PostgreSQL-backed verification
baseline. The dated M1/M2 coverage records report statement coverage moving
from 79.71% to 81.08%; that historical comparison is not the current
Milestone 3 baseline. Recent Staging work added branch-protected CI, Vercel
Staging deployment, and the temporary access-code gateway (PR #42), followed
by deployment evidence correction (PR #43).

## What improved

- **Persistence and domain integrity:** migrations formalize schema changes;
  transaction and PostgreSQL integration tests exercise authorization,
  membership history, Audits, and statistics against real database behavior.
- **Testing:** test layers distinguish server/domain, presentation, integration,
  and browser checks. A disposable PostgreSQL Compose service limits the risk of
  test and demo-reset commands affecting developer or hosted data.
- **Security:** server-side permission checks remain authoritative. Local
  development sign-in is disabled in production builds. Staging access grants
  are separate from application roles, store keyed hashes rather than
  plaintext codes, and support expiry/revocation.
- **CI/CD:** PRs and pushes to `main`/`staging` run stable Quality, Test, and
  Build checks. Active GitHub rulesets protect both branches. Vercel deploys
  previews and the Staging branch; the canonical Staging domain has a narrow
  Deployment Protection exception while ordinary Preview protection remains.
- **Local reproducibility:** Docker Compose starts PostgreSQL 16 and the
  development app; README and verification instructions explain migrations,
  demo fixture setup, tests, and builds.

## Lessons learned

- Environment boundaries need executable tests and provider verification.
  A successful build or CI check did not prove that the custom Staging gateway
  could receive traffic; the Vercel exception had to be applied and the live
  routes checked separately.
- A dirty local helper (`neon.ts`) can make local TypeScript results differ
  from the tracked PR. Clean-worktree verification identified the actual
  repository contents without adding an application dependency.
- Historical docs can become stale as rollout state changes. The finalization
  audit compares claims with live HTTP behavior, provider settings, GitHub
  checks, and a read-only Neon query before updating current-truth documents.
- Playwright is useful for end-to-end flows but is not yet a blocking PR check.
  Keep the deterministic local gateway test and decide separately whether
  browser setup is stable enough for CI.

## What remains difficult

- The in-process Staging rate limiter is not shared across application
  instances; it is suitable only for the current constrained staging use.
- The hosted Staging database has no Unit, Player, or Event demo records at the
  time of this audit. There is no hosted demo seed workflow, and the local
  development sign-in must not be enabled to solve that.
- A single successful deployment does not provide a Vercel deployment
  frequency history. Git merge history is only a proxy until deployment events
  are collected over time.
- Contribution author identities and PR metadata do not prove every person's
  design, review, testing, or presentation work; the team must complete the
  [contribution statement](CONTRIBUTION-STATEMENT.md).
- Production remains intentionally deferred. Its environment configuration,
  OAuth, migration, rollback, and launch approval are not covered by a
  Staging deployment.

## Future iteration

Prioritize a human-approved Staging demo-data workflow that cannot target
Production, a prepared pair of Google-authenticated role accounts, a
shared/distributed limiter before scaling, a repeatable deployment metric
collection process, and a recovery drill on a disposable Neon branch. Confirm
course acceptance of a Staging submission vs a Production/main release before
creating release tags or promoting code.
