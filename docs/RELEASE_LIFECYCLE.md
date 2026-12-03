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

This implementation prepares hosted automation; repository changes alone do
not authorize a merge, hosted migration, or deployment.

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
  groups. The Staging environment is restricted to the `staging` branch.
  Production has no environment and remains disabled.
- The two specifically approved Staging migrations remain high risk. The
  Staging-only exception accepts only their exact LF/CRLF checksums; it does
  not authorize either migration in Production or any future migration.
- Before applying either approved migration, Staging preflight rechecks the
  reviewed schema and data assumptions. The registry table and enum labels
  must be absent, moderation history sources must remain empty, the two Routs
  definitions and notes must match the reviewed values, and
  `GameVersion.updatedAt` must still have its `CURRENT_TIMESTAMP` default.
  Any query failure or consequential drift blocks migration execution.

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

1. Keep the existing `staging` environment restricted to the `staging` branch.
2. Keep workflow permissions at `contents: read` and require `CI / Quality`,
   `CI / Test`, and `CI / Build` on the protected release branches.
3. `PRODUCTION_RELEASE_ENABLED=false` is explicitly set as a repository
   variable. Do not change it or configure Production as part of Staging
   activation.
4. Configure `STAGING_DATABASE_URL` and `VERCEL_TOKEN` in the Staging
   environment. Retain the former `VERCEL_ALIAS_TOKEN` until one complete
   Staging release succeeds with the project-scoped token.
5. Keep required CI status checks and non-fast-forward/deletion protections.

Vercel:

1. Disable Git-triggered Staging and Production deployments.
2. Keep feature-branch Preview Git deployments enabled.
3. Configure Preview runtime values on the Preview environment only.
4. Never place `STAGING_DATABASE_URL` or `PRODUCTION_DATABASE_URL` in Preview,
   repository variables, or application runtime environment scope.
5. Use the single project-scoped Vercel token for project configuration,
   candidate deployment, project-filtered alias verification, and Staging
   alias activation. Remove the redundant alias token only after end-to-end
   Staging verification succeeds.
6. Keep Deployment Protection enabled. The GitHub Actions Trusted Source is
   configured for account `n-nu`, repository `n-nu/morale.gg`, workflow
   `Staging release`, branch `staging`, audience `https://github.com/n-nu`, and
   Vercel Preview deployments only. The smoke-test job alone receives
   `id-token: write`; no static automation-bypass secret is used.

Neon:

1. Use direct (non-`-pooler`) Staging and Production migration URLs.
2. Use separate pooled runtime URLs for Vercel application traffic.
3. Verify project, endpoint, branch, database, and direct host IDs.
4. Protect Staging and Production branches and retain an approved recovery plan.
5. Preserve 6-hour or longer restore-history policy appropriate to incident needs.

## Staging activation status — 2026-12-03

Read-only hosted verification found:

- Staging: project `broad-night-70490516`, branch
  `br-proud-field-bbbpwzzu`, database `neondb`, direct endpoint
  `ep-frosty-hall-bb3bcags.c-15.us-east-1.aws.neon.tech`.
- The live database runs PostgreSQL `18.7`.
- The Staging migration history has 30 applied migrations, zero failed
  migrations, and all four FINAL Audit immutability triggers enabled.
- Repository migrations `20261202033000_moderation_registry` and
  `20261202190000_reconcile_game_version_metadata` remain pending. Their
  exact reviewed Staging SQL is approved below; live migration assumptions
  must be revalidated immediately before execution.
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
-   The project currently has three branches (Production, Staging, and Preview)
  and no listed snapshots. A temporary point-in-time branch fits within the
  Free plan's 10-branch limit. The authorized recovery branch has been created
  and verified: `recovery-pr57-pre-migration-20261203`
  (`br-bitter-sun-bbnphzzy`), from Staging branch `br-proud-field-bbbpwzzu` at
  parent LSN `0/2375210`, with no compute endpoints. Reverify its identity and
  readiness immediately before the release; do not create a duplicate.

Configured infrastructure:

- GitHub environment `staging` exists.
- All eight non-secret Staging variables are configured.
- The Staging environment has `STAGING_DATABASE_URL`, `VERCEL_TOKEN`, and the
  legacy `VERCEL_ALIAS_TOKEN` configured; values were not read. The owner
  confirmed both Vercel tokens have the same Project scope for Morale.gg. The
  environment has no required reviewers. Its deployment branch policy permits
  only `staging`, and
  administrators cannot bypass it. The active Staging ruleset requires
  `CI / Quality`, `CI / Test`, and `CI / Build`, and prevents deletion and
  non-fast-forward updates; it requires zero approving reviews.
- GitHub Actions workflow permissions default to read-only. The release
  workflow declares `contents: read`; only its protected-candidate smoke job
  adds `id-token: write`.
- No GitHub `production` environment exists. The repository variable
  `PRODUCTION_RELEASE_ENABLED` is explicitly `false`; do not create a
  Production environment or change Production infrastructure as part of
  Staging activation.
- Vercel project `morale-gg` has an ignore command that exits 0 for
  `staging` and `main`, skipping independent Git builds. Feature branches exit
  1 and remain eligible for Preview builds.
- Vercel has separate Preview `DATABASE_URL` variables for the `staging`
  branch and for generic Preview deployments. The owner confirmed that the
  generic Preview target is Neon Preview, the branch override targets Neon
  Staging, and runtime roles are separate from the migration role. Values were
  not read; feature Preview checks continue to pass.
- Vercel project settings identify the `morale-gg` project and its project ID.
  The account switcher shows only the `moralegg` Hobby personal account and no
  team entries, confirming personal-account ownership from dashboard context
  rather than from the `orgId` prefix. The existing Staging `VERCEL_ORG_ID`
  value is the `moralegg` slug; the Staging workflow must not pass it as CLI
  scope because Vercel's `--scope` option selects teams.
- The owner confirmed `STAGING_DATABASE_URL` uses the exact Staging endpoint,
  a direct non-pooled connection, and `morale_staging_migrator`; both Vercel
  tokens are scoped to the Morale.gg project. Run `47026940251` stopped at the
  pre-migration alias check with `User not found`; migration, deployment, smoke
  test, and activation jobs were skipped. That check used `vercel alias list`,
  which queries user/team aliases, so this response does not establish that a
  project-scoped token is invalid. The revised check queries the Staging
  alias by project ID; keep both credentials until the full release is verified.
- The `staging.morale.gg` alias points to the Vercel deployment associated
  with Staging commit
  `3b9023864518a05dd5e45c32ec3b0e688a948836`. That source includes the
  moderation-registry code while the live database does not yet have the
  registry table; registry-dependent routes are not schema-ready until the
  pending migration runs.
- The excessive Staging role `morale_staging_migrator` was revoked. Its
  replacement now has LOGIN and a password is set; neither its password nor
  connection URL was read. It is not a member of
  `neon_superuser`, has no role/database creation, replication, or RLS-bypass
  attributes, and has no default table grants. Its permissions are limited to
  migration history reads/inserts/updates; reads of the moderation backfill
  source tables and `User`; references to `Player` and `User`;
  reads/updates on `GameStatDefinition`; and schema `USAGE`/`CREATE`.
  `GameVersion` and `CommunityModerationActionType` are owned by this
  migration role because Prisma must alter them. This ownership necessarily
  gives the role full owner authority over that one table/type and the table's
  indexes; no other existing table is owned by it. The owner confirmed
  Vercel's runtime roles are separate from the migration role.
- The role was revoked before the dependency inspection completed. The owner
  subsequently confirmed no Preview/Staging runtime uses the migration role;
  this sequencing deviation is recorded for audit.
- Neon branch protection could not be enabled because the current plan has
  reached its protected-branch limit. The owner authorized proceeding without
  this control; no paid-plan change is required or planned.

Vercel access and outstanding checks:

- The owner selected OIDC Trusted Sources. The rule is configured for account
  `n-nu`, repository `n-nu/morale.gg`, workflow `Staging release`, branch
  `staging`, audience `https://github.com/n-nu`, and Preview only. Vercel's
  saved Trusted Sources list displayed `n-nu/morale.gg@staging` with the
  `Staging release` workflow and Preview access after adding the rule. The
  workflow requests a
  GitHub Actions token with audience `https://github.com/n-nu` and sends it
  only in Vercel's `x-vercel-trusted-oidc-idp-token` header during smoke tests.
  The token permission is confined to that job; migration and activation jobs
  do not receive it. No static automation-bypass secret is used.
- Trusted Sources are available on all Vercel plans; no plan upgrade is
  required. A live workflow run is still needed to verify end-to-end token
  issuance and protected-candidate access.
- Vercel currently lists `staging.morale.gg` as a Deployment Protection
  Exception, which makes that existing domain publicly accessible. This task
  does not add or remove that exception. Candidate smoke tests use the
  protected, unaliased Vercel deployment URL instead.
- The two approved migration checksums and data assumptions must still match
  at release time.
- Reverify the existing temporary pre-migration recovery branch immediately
  before migration; do not create a duplicate.
- Verify the explicit workflow deployment/alias path against the active
  project. No local Vercel CLI authentication is available, so the configured
  token and deployment path have not yet been exercised.

## Latest release workflow safeguards

The Staging workflow uses separate migration/deployment, smoke, and activation
jobs. It requests the `staging`-branch Preview configuration, deploys a
prebuilt candidate without assigning the Staging alias, and passes the
validated deployment hostname between jobs. Only the smoke job receives
`id-token: write`; it sends the short-lived GitHub OIDC token to the protected
candidate. Activation waits for that job, checks the protected Staging tip
immediately before aliasing, and cannot access the migration URL. The migration
URL is available only to migration/preflight steps and is not passed to Vercel.
The custom release preflight determines pending migrations and verifies their
checksums and live Staging assumptions before `prisma migrate deploy`. Prisma
CLI migration status is checked after deployment, because its pre-deployment
status command exits nonzero when approved migrations are still pending.
Every Vercel CLI operation is pinned to version `68.2.0`. After `pull`, the
workflow verifies the `.vercel/project.json` project ID and that owner metadata
is present and well formed; it does not require a team-prefixed owner ID. The
dashboard confirms this project belongs to the `moralegg` personal account.
The configuration pull uses the existing `moralegg` account slug, which has
already succeeded. Build and candidate deployment use the linked project
context with the verified owner ID from `.vercel/project.json`; the workflow
does not pass an owner ID as CLI `--scope`. Alias activation likewise omits
`--scope`, because that option selects teams. Candidate deployment metadata
identifies it as a GitHub deployment from branch `staging` at the exact
release SHA.

The Production release SHA is passed to shell steps through an environment
variable rather than interpolated into shell source. Production remains
disabled and must not be enabled until its environment approval and
pre-activation smoke/activation controls are separately reviewed.

## Migration policy

Forward migrations are required for released migration changes. Failed or
rolled-back migration records, unexpected migration history entries, and
unapproved high-risk migrations block deployment. The exact Staging approval
is restricted to the two owner-approved migration names, Staging only, and the
following checksum pairs:

| Migration | LF checksum | CRLF checksum |
|---|---|---|
| `20261202033000_moderation_registry` | `9bf30a96f24a8028d20be761d6e9a367f3c93fced929307740d2cc51725c1d0b` | `281f648823cfdee5b25979186561d73c00a94c90534869d5574c989497918941` |
| `20261202190000_reconcile_game_version_metadata` | `4917092107c16fa03de017f87bcfca32006e8497b6fa61415c452ebcba1403bd` | `be76839e8ed22568e181483ae5046a427d256ade76d229f25cad4f3e2d8b2750` |

Any SQL edit, unrecognized line-ending form, Production run, or future
high-risk migration remains blocked. The general high-risk gate is intact.
The exact historical immutability exception in
`scripts/check-migration-immutability.mjs` is not a general checksum bypass.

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
| `VERCEL_ORG_ID` | Account/owner identifier used to pull the project configuration |
| `VERCEL_PROJECT_ID` | Vercel project ID; verified against the project link |
| `STAGING_DOMAIN` | Staging domain or alias |

Staging secrets:

- `STAGING_DATABASE_URL`: direct, non-pooled database URL with migration
  permissions.
- `VERCEL_TOKEN`: Project-scoped personal access token for the Morale.gg
  project. It is used for project configuration, build, deployment, and alias
  operations. Vercel's token scopes are resource scopes, not separate
  deployment-versus-alias permission sets.
- `VERCEL_ALIAS_TOKEN`: legacy duplicate Project-scoped token. Keep it
  configured and do not revoke it until a complete Staging release succeeds
  using only `VERCEL_TOKEN`; then remove the GitHub secret and revoke the
  duplicate token from Vercel.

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

Configure `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `STAGING_DOMAIN`, and the
Staging-only GitHub environment secrets. Vercel's supported scopes are Full
Account, Team, and Project; the owner confirmed both existing tokens are
Project-scoped to Morale.gg. There is no separate alias-only token scope.
`VERCEL_TOKEN` is used for the entire project-scoped release. Keep the
`VERCEL_ALIAS_TOKEN` duplicate until a complete release succeeds, then remove
the GitHub secret and revoke that duplicate in Vercel. Neither token is an
application runtime variable. Keep Production Git promotion disabled.

Before database preflight, the workflow queries
`GET /v4/aliases?projectId=...&domain=...` with `VERCEL_TOKEN` and confirms the
Staging alias is attached to the configured project. This is read-only and
uses the token's project scope. The previous `vercel alias list` check queried
user/team aliases and returned `User not found`; this did not prove the
project-scoped token invalid. The Vercel API's alias-assignment endpoint is
deployment-scoped and requires that the authenticated owner own the
deployment; the final `alias set` operation verifies write access after the
protected-candidate smoke test and branch-tip check.

The workflow pulls the branch-scoped Preview configuration using the
configured project, verifies the linked project ID and owner metadata, then
uses the project-scoped token and the linked project context for the
exact-commit build and prebuilt candidate deployment. It derives the owner ID
for subsequent CLI operations from the verified project link. The same
project-scoped token performs the preflight and final alias operation. The
legacy duplicate remains configured until end-to-end verification succeeds.

The candidate smoke test requires public routes to return HTTP 200 and
rejects unexpected responses on protected paths. It requests a short-lived
GitHub Actions OIDC token using the audience `https://github.com/n-nu` and
sends it in Vercel's `x-vercel-trusted-oidc-idp-token` header. Missing OIDC
credentials, token issuance errors, and invalid responses fail closed. No
project-wide bypass secret is used. Live candidate smoke and alias operations
remain unverified until the workflow runs.

## Recovery procedure

The temporary recovery branch is already prepared for the approved Staging
release. Immediately before execution:

1. Record the current Staging branch ID, endpoint, and UTC time. Verify
   `recovery-pr57-pre-migration-20261203` still has Staging branch
   `br-proud-field-bbbpwzzu` as its parent at LSN `0/2375210`, and verify its
   database identity and successful connection. Do not use Production or
   Preview as its parent.
2. Keep recovery-branch credentials out of application and CI runtime config.
3. Retain the branch until the release is verified and the six-hour history
   window has passed; then obtain owner confirmation before cleanup. Do not
   delete it while investigating an incident.
4. For an application-only failure, leave the migrated database in place and
   repoint the Staging alias to the last known-good deployment after
   confirming that version is compatible with the expanded schema.
5. Do not automatically reverse migrations. For a database-corruption or
   incompatible-schema incident, stop writes where practical, preserve the
   recovery branch, and have the owner decide between point-in-time recovery
   and a deliberate data reconciliation.
6. If writes occurred after migration, restoring the pre-migration state loses
   those writes. Pause application writes, export/reconcile them where
   feasible, and obtain explicit owner approval before any restore or branch
   promotion. Human intervention is required for data loss, conflicting
   writes, uncertain point-in-time selection, or any Production impact.

## Activation sequence

1. **Partially complete:** `STAGING_DATABASE_URL`, project-scoped
   `VERCEL_TOKEN`, and the legacy `VERCEL_ALIAS_TOKEN` are present in the
   GitHub `staging` environment. Secret names were verified; values remain
   unread and undisclosed. The first release run failed in the account-level
   alias-list preflight before migrations. The revised workflow checks the
   existing alias through the project-filtered API using `VERCEL_TOKEN`.
   Preserve both tokens until a complete release succeeds with one token.
2. **Completed:** Owner confirmed Preview uses Neon Preview, the Staging
   runtime override uses Neon Staging, and both use roles separate from the
   migration role.
3. **Completed in repository and Vercel:** OIDC smoke support is implemented
   with `id-token: write` on the smoke job only. The saved External Service
   rule was verified for the exact repository, workflow, branch, audience,
   and Preview target. A live workflow run is still required to validate the
   complete protected-candidate path.
4. **Assistant:** Revalidate the exact live migration assumptions and
   recovery-branch identity immediately before execution. The release
   preflight now blocks if the reviewed schema/data state differs.
5. **Completed:** PRs #57 through #60 are merged. Production remains disabled.
6. **Owner + assistant:** Immediately before the first Staging release,
   reverify the prepared recovery branch; recheck identity, applied checksums,
   migration history, live migration assumptions, and trigger state. Stop for
   any consequential drift.
7. **Owner:** Authorize the first controlled Staging release. The workflow
   migrates, verifies integrity, builds the exact commit, smoke-tests the
   unaliased candidate, rechecks branch tip, and only then assigns the alias.
8. **Owner + assistant:** Review the no-pending-migrations outcome first.
   Then separately review and authorize the approved additive-migration
   release; retain the recovery branch until verified and follow the recovery
   procedure if any gate fails.
9. **Owner:** Keep `PRODUCTION_RELEASE_ENABLED=false`. No Production database,
   deployment, environment, or credential is changed by this sequence.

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
