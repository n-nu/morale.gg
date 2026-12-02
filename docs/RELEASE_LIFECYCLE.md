# Automated database migration and deployment lifecycle

## Implemented repository behavior

- Pull requests to `staging` and `main` run migration immutability, clean database
  migration, schema consistency, quality, test, and build checks.
- A push to `staging` runs a single non-cancelling staging release workflow.
- Production is manually dispatched and requires
  `PRODUCTION_RELEASE_ENABLED=true`; its GitHub environment and required
  reviewers are not currently configured, so it remains disabled.
- Hosted workflows verify the release commit, database identity, Prisma
  migration status, migration safety, and post-migration integrity triggers.
- Staging smoke-tests the prebuilt deployment before alias activation.
  Production still needs pre-activation smoke and approval controls before it
  can ever be enabled.
- Production is not automatically promoted from Staging.

This implementation prepares hosted automation but does not activate hosted
migrations. It must not be used as authorization to merge, migrate, or deploy.

## Hardening controls

- Before hosted preflight, `_prisma_migrations.checksum` is compared with
  SHA-256 of the repository migration file, normalized for LF and CRLF
  line endings. The database checksum is never changed.
- Mismatched, missing, or unrecognized applied migration records block the
  release. Exceptions are limited to exact migration names, environments, and
  checksum values in `scripts/migration-checksum-exceptions.json`.
- A superseded Staging commit is rechecked against `origin/staging`
  immediately before activation.
- Production dispatch requires a full SHA, `PRODUCTION_RELEASE_ENABLED=true`,
  and equality with the protected `origin/main` tip.
- Staging and Production workflows use non-cancelling environment concurrency
  groups. Staging currently has no environment secrets or deployment
  restrictions; Production has no environment. Configure these before any
  hosted activation.

## PostgreSQL major-version verification

The hosted Neon project reports PostgreSQL 18. Disposable verification used
PostgreSQL 18.32-class Docker image `postgres:18` with both:

- a clean 32-migration installation, and
- an additive minimal synthetic demo population.

The migration reconciliation tests passed on PostgreSQL 18. The existing local
Compose PostgreSQL 16 database is intentionally unchanged. Aligning future
fresh local verification and local Compose infrastructure to PostgreSQL 18 is
recommended, but existing volumes must not be in-place upgraded as part of
release activation. Introduce the version alignment only with a reviewed,
explicit local migration/backup plan.

## Final hosted setup checklist

GitHub:

1. Create `staging` and `production` environments.
2. Add required reviewers to `production`; do not add reviewers to `staging`
   unless routine release approval is intentionally changed.
3. Set `PRODUCTION_RELEASE_ENABLED=false` as an environment variable and only
   change it to `true` through separately authorized activation.
4. Add the Staging and Production variables/secrets listed above.
5. Keep workflow permissions at `contents: read`.
6. Keep required CI status checks and non-fast-forward/deletion protections.

Vercel:

1. Disable Git-triggered Staging and Production deployments.
2. Keep feature-branch Preview Git deployments enabled.
3. Configure Preview runtime values on the Preview environment only.
4. Never place `STAGING_DATABASE_URL` or `PRODUCTION_DATABASE_URL` in Preview,
   repository variables, or application runtime environment scope.
5. Confirm the Vercel token can build, deploy, and alias the Staging project.

Neon:

1. Use direct (non-`-pooler`) Staging and Production migration URLs.
2. Use separate pooled runtime URLs for Vercel application traffic.
3. Verify project, endpoint, branch, database, and direct host IDs.
4. Protect Staging and Production branches and retain an approved recovery plan.
5. Preserve 6-hour or longer restore-history policy appropriate to incident needs.

## Staging activation status — 2026-12-02

Read-only hosted verification found:

- Staging: project `broad-night-70490516`, branch
  `br-proud-field-bbbpwzzu`, database `neondb`, direct endpoint
  `ep-frosty-hall-bb3bcags.c-15.us-east-1.aws.neon.tech`.
- The live database runs PostgreSQL `18.7`.
- The Staging migration history has 30 applied migrations, zero failed
  migrations, and all four FINAL Audit immutability triggers enabled.
- Repository migrations `20261202033000_moderation_registry` and
  `20261202190000_reconcile_game_version_metadata` remain pending. Both are
  classified as requiring explicit review before Staging migration execution.
- The moderation-history source tables currently contain zero distinct
  Players for the registry backfill, so the migration is expected to insert
  zero registry rows. The two Routs metadata notes already have their
  reconciled values; the migration would only drop the `GameVersion.updatedAt`
  database default. That DDL takes a table lock.
- The applied Staging checksums for the documented Roblox identity and Game
  Version foundation exceptions match their narrowly allowed CRLF values.
  The independent dynamic-stats checksum matches its canonical CRLF variant;
  its separate historical checksum exception remains local-only.
- Project history retention is 6 hours on the current Free plan.
- The project currently has three branches (Production, Staging, and Preview)
  and no listed snapshots. A temporary point-in-time branch fits within the
  Free plan's 10-branch limit, but has not been created.

Configured infrastructure:

- GitHub environment `staging` exists.
- All eight non-secret Staging variables are configured.
- The Staging environment currently has zero secrets, no required reviewers,
  and no deployment branch restriction. The active Staging ruleset requires
  `CI / Quality`, `CI / Test`, and `CI / Build`, and prevents deletion and
  non-fast-forward updates; it requires zero approving reviews.
- GitHub Actions workflow permissions default to read-only, and the release
  workflow declares `contents: read`.
- No GitHub `production` environment exists, and
  `PRODUCTION_RELEASE_ENABLED` is unset. The Production workflow checks for
  the literal `true`, so the missing value fails closed; do not create or
  enable Production configuration as part of Staging activation.
- Vercel project `morale-gg` has an ignore command that exits 0 for
  `staging` and `main`, skipping independent Git builds. Feature branches exit
  1 and remain eligible for Preview builds.
- Vercel has separate Preview `DATABASE_URL` variables for the `staging`
  branch and for generic Preview deployments. Their secret values were not
  read, so their actual database endpoints and runtime role separation remain
  unverified. Feature Preview checks continue to pass.
- The `staging.morale.gg` alias points to the Vercel deployment associated
  with Staging commit
  `3b9023864518a05dd5e45c32ec3b0e688a948836`. That source includes the
  moderation-registry code while the live database does not yet have the
  registry table; registry-dependent routes are not schema-ready until the
  pending migration runs.
- Neon role `morale_staging_migrator` exists on the Staging branch, but it is
  a member of `neon_superuser` with database/role creation, replication, and
  row-level-security bypass privileges. It is not least-privilege and must
  not be used. Treat its credential as compromised; revoke it and replace it
  only after explicit approval and a reviewed privilege design.
- Neon branch protection could not be enabled because the current plan has
  reached its protected-branch limit. The owner authorized proceeding without
  this control; no paid-plan change is required or planned.

Missing before activation:

- GitHub secret `STAGING_DATABASE_URL` with a direct non-pooled role URL.
- GitHub secret `VERCEL_TOKEN` with project deployment scope.
- Restrict the Staging GitHub environment to protected branches.
- Verify the hidden Vercel Preview database URLs map generic Preview to the
  Preview Neon branch and the `staging` override to the Staging Neon branch,
  using a separate pooled runtime credential. Do not expose either URL.
- Explicit review and approval of both pending migration classes.
- Create a temporary pre-migration recovery branch immediately before the
  approved migration, or approve another tested recovery procedure. No
  recovery branch has been created.
- The current preflight blocks both pending high-risk migrations; explicit
  migration approval alone does not bypass that repository policy. Resolve
  the policy gate in a reviewed PR before merge.
- Verify the Vercel CLI token and explicit workflow deployment/alias path
  against the active project. The token is not configured, so that path has
  not yet been exercised.

## Latest release workflow safeguards

The Staging workflow now requests the `staging`-branch Preview configuration,
deploys a prebuilt candidate without assigning the Staging alias, smoke-tests
that candidate, checks the protected Staging tip immediately before alias
activation, and aliases only after those checks pass. The migration URL stays
in the GitHub Staging environment and is not passed to Vercel.

The Production release SHA is passed to shell steps through an environment
variable rather than interpolated into shell source. Production remains
disabled and must not be enabled until its environment approval and
pre-activation smoke/activation controls are separately reviewed.

## Migration policy

Forward migrations are required for released migration changes. Failed or
rolled-back migration records, unexpected migration history entries, and
high-risk migrations block deployment. `scripts/migration-safety.json`
contains narrowly scoped review requirements. The exact historical
immutability exception in `scripts/check-migration-immutability.mjs` is not a
general checksum bypass.

The historical migrations below remain high risk:

- `20261201120000_game_version_foundation`
- `20261201150000_independent_dynamic_stats`

In particular, the no-trigger-disabling policy remains in force. Production
execution remains blocked until the product owner separately reviews and
authorizes the historical trigger-disabling migration transition.

## Required GitHub configuration

Create protected GitHub environments:

- `staging`: no additional approval for routine authorized pushes.
- `production`: required reviewers and protected deployment approval.

Staging environment variables:

| Name | Purpose |
|---|---|
| `STAGING_NEON_PROJECT_ID` | Expected Neon project |
| `STAGING_NEON_ENDPOINT_ID` | Expected Neon endpoint |
| `STAGING_NEON_BRANCH_ID` | Expected Neon branch |
| `STAGING_NEON_DATABASE_NAME` | Expected database name |
| `STAGING_NEON_DATABASE_HOST` | Required exact direct Neon endpoint host |
| `VERCEL_ORG_ID` | Vercel team/user organization |
| `VERCEL_PROJECT_ID` | Vercel project |
| `STAGING_DOMAIN` | Staging domain or alias |

Staging secrets:

- `STAGING_DATABASE_URL`: direct, non-pooled database URL with migration
  permissions.
- `VERCEL_TOKEN`: deployment token limited to the Morale.gg project.

Production environment variables use the `PRODUCTION_*` equivalents plus
`PRODUCTION_DOMAIN`. Production secret `PRODUCTION_DATABASE_URL` is separate
from application runtime credentials.

Migration credentials should not be exposed to pull requests or ordinary
feature branches. Use environment-scoped credentials and least privilege.
Never store database URLs or deployment tokens in files or logs.

## Required Vercel configuration

Disable automatic Git activation for the Staging and Production Git branches
before enabling a workflow. The workflows otherwise would race an independent
Git deployment. Keep Preview Git deployments enabled for feature branches.

Configure the project with `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, and a
deployment token. For Staging, configure `STAGING_DOMAIN` as the alias target.
For Production, configure the current production domain and keep Git promotion
disabled.

The workflow explicitly pulls the branch-scoped Preview configuration and
uses the prebuilt deployment/alias CLI path. The exact token permissions and
alias operation must still be validated against the active Vercel account
before activation. The repository does not contain Vercel credentials and
has not activated this workflow.

## Activation sequence

1. Review and merge the implementation PR.
2. Require `CI / Quality`, `CI / Test`, and `CI / Build` on `staging` and
   `main`; require review for workflow/checker changes.
3. Create and approve the GitHub environments and secrets.
4. Configure Neon direct migration credentials and record the project,
   endpoint, branch, database, and host values.
5. Disable the hosted Git deployments that could activate a release before
   migration success.
6. Create a Vercel deployment token and validate one Preview/Staging build.
7. Separately authorize and test the Staging workflow after review.
8. Keep the production workflow manual and environment-protected.

No activation step above is included in repository implementation work.

## Failure and recovery

- Preflight failure: no migration or application activation occurs.
- Migration failure: migration records and recovery state remain available;
  do not reset or restore automatically.
- Verification failure: do not activate the application.
- Deployment failure: do not reverse migrations.
- Smoke failure: report unhealthy and require compatibility review before any
  application rollback or database recovery.

Use Neon point-in-time recovery or a pre-migration branch for a reviewed
incident. Temporary recovery resources require bounded retention and cleanup.
Do not delete recovery points required for an investigation.
