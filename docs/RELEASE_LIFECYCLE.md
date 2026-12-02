# Automated database migration and deployment lifecycle

## Implemented repository behavior

- Pull requests to `staging` and `main` run migration immutability, clean database
  migration, schema consistency, quality, test, and build checks.
- A push to `staging` runs a single non-cancelling staging release workflow.
- Production uses a manually dispatched workflow and GitHub `production`
  environment approval.
- Both hosted workflows verify an exact release commit, database identity,
  Prisma migration status, migration safety, post-migration integrity triggers,
  and application smoke routes.
- Vercel activation occurs after migration verification. It uses a prebuilt
  deployment from the exact checked-out commit.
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
  groups. They also require explicit GitHub environment approval/secrets.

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
- The Staging migration history has 30 applied migrations, zero failed
  migrations, and all four FINAL Audit immutability triggers enabled.
- Repository migrations `20261202033000_moderation_registry` and
  `20261202190000_reconcile_game_version_metadata` remain pending. Both are
  classified as requiring explicit review before Staging migration execution.
- Project history retention is 6 hours on the current Free plan.

Configured infrastructure:

- GitHub environment `staging` exists.
- All eight non-secret Staging variables are configured.
- Vercel project `morale-gg` has an ignore command that exits 0 for
  `staging` and `main`, skipping independent Git builds. Feature branches exit
  1 and remain eligible for Preview builds.
- Neon role `morale_staging_migrator` exists on the Staging branch.
- Neon branch protection could not be enabled because the current plan has
  reached its protected-branch limit. This is a remaining owner decision.

Missing before activation:

- GitHub secret `STAGING_DATABASE_URL` with a direct non-pooled role URL.
- GitHub secret `VERCEL_TOKEN` with project deployment scope.
- Explicit review and approval of both pending migration classes.
- A pre-migration recovery branch or separately authorized recovery procedure
  compatible with the 6-hour history window.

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
| `STAGING_NEON_DATABASE_HOST` | Optional exact Neon host check |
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

The exact Vercel CLI behavior and alias permissions must be validated against
the active Vercel account before activation. The repository does not contain
Vercel credentials and has not activated this workflow.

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
