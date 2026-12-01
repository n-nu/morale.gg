# Milestone 3 Metrics

**Measurement date:** 2026-11-30
**Code baseline:** `staging` at `a0767502e2f4b2cb7b440b85343ea877725f2e0b`
**Verification runtime:** Node 24.15.0, npm 11.12.1

## Test and coverage results

The complete serial `npm run test:coverage` suite ran against a fresh,
disposable PostgreSQL 16 database:

| Test group | Passed | Failed | Skipped |
|---|---:|---:|---:|
| Server/domain | 188 | 0 | 0 |
| Presentation | 64 | 0 | 0 |
| **Total** | **252** | **0** | **0** |

| Coverage metric | Result |
|---|---:|
| Statements | 80.48% |
| Lines | 80.48% |
| Branches | 79.88% |
| Functions | 85.56% |

The repository's historical target is at least 70% statements; this run exceeds
it. Statement coverage is 0.60 percentage points below the dated M2 result of
81.08%. The code and coverage denominator changed, including the Staging
gateway; this small difference is a prompt to review uncovered paths, not a
claim that behavior is less reliable. See the [coverage methodology and
historical baselines](COVERAGE.md).

One initial full-suite run reported an opaque child-runner failure for
`event-schedule-migration.test.ts`. That test passed in isolation and the fresh
full rerun passed all 252 tests. No root cause was established; the first-run
failure is recorded rather than treated as a reproducible code failure.

## Focused and build checks

| Check | Result |
|---|---|
| `npm run test:staging-access` | 5/5 passed |
| Staging access Playwright test | 1/1 passed against local Staging-mode production server and isolated QA DB |
| Staging grant lifecycle smoke | Expiration, one-redemption limit, HMAC storage, and revocation passed against disposable DB |
| Prisma validate / generate | Passed |
| Prisma migration deploy on disposable DB | 26/26 migrations applied |
| Lint | Passed |
| TypeScript typecheck | Passed after Next.js generated route types |
| Production Next.js build | Passed |
| Production Docker image build | Passed |

The first typecheck attempt in the clean checkout preceded generated Next.js
route types and reported missing `PageProps`/`LayoutProps`. The production
build generated them; the subsequent typecheck passed. CI's Quality job runs
`npx next typegen` before typecheck. `npm ci` reported 13 advisories in the
installed graph (10 moderate, 3 high); the install summary did not separate
production and development packages. No dependency audit triage or automatic
fix was performed.

The Playwright run used only the local throwaway database. It tested the
application gateway's positive and negative code flow, cookie attributes,
revocation behavior, and Staging-only `/dev/sign-in` denial. It did not redeem a
code against hosted Staging.

## Delivery signals

- PR #42 and PR #43 each passed `CI / Quality`, `CI / Test`, `CI / Build`, and
  the Vercel deployment check. PR #42's Vercel deployment check reported
  completion.
- The `staging` first-parent history contains **8 merge commits** from
  2026-11-01 through 2026-11-30, or about **1.9 merged PRs per week** over the
  30-day window.
- This Git merge count is a delivery-frequency **proxy**, not a Vercel
  deployment count. No deployment event history or production telemetry was
  collected for the metric.
- No request latency, uptime, or error-rate target was measured. Do not infer
  service-level objectives from successful smoke requests.

## Reproduction

Use the isolated PostgreSQL procedure in [VERIFICATION.md](VERIFICATION.md),
then run `npm run test:coverage`. Keep test/demo reset commands on the
disposable local database only.
