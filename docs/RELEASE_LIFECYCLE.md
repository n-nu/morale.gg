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
