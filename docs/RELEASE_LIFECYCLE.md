# Automated database migration and deployment lifecycle

## Implemented repository behavior

- Pull requests to `staging` and `main` run migration immutability, clean database
  migration, schema consistency, quality, test, and build checks.
- A push to `staging` enters a single non-cancelling release workflow, but
  Staging work is gated by `STAGING_RELEASE_ENABLED`. When unset or `false`,
  the workflow cannot obtain deployment credentials or activate a release.
- Manual `diagnostics` runs do not run migrations or intentionally activate
  Staging. A hosted diagnostic revealed that Vercel automatically assigned the
  Staging domain to a Preview deployment carrying `githubCommitRef=staging`;
  candidate deployments now use a non-Staging ref and must pass live alias
  verification before another release is authorized. Manual `release` runs
  require `STAGING_RELEASE_ENABLED=true`.
- Production is manually dispatched and requires
  `PRODUCTION_RELEASE_ENABLED=true`; its GitHub environment and required
  reviewers are not currently configured, so it remains disabled.
- Hosted workflows verify the release commit, database identity, Prisma
  migration status, migration safety, and post-migration integrity triggers.
- Staging verifies the prebuilt deployment's project, READY state, Preview
  target, explicit Staging release marker, unaliased state, and exact commit
  before OIDC smoke testing. The candidate uses non-Staging branch metadata to
  avoid Vercel's automatic branch-domain aliasing; hosted diagnostics must
  prove the alias remains unchanged before release activation. Post-activation
  failures attempt to restore the previous deployment.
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
- The public health endpoint returns only a status. It verifies database
  connectivity and database identity without returning host, role, database,
  or credential details. Runtime logs record only a non-sensitive failure
  category, never connection values.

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
4. Configure `STAGING_DATABASE_URL`, `VERCEL_TOKEN`, and the documented
   Staging identity variables in the `staging` environment. Configure
   repository variable `STAGING_RELEASE_ENABLED=false` until isolated
   diagnostics pass. Retain the former `VERCEL_ALIAS_TOKEN` until one complete
   Staging release succeeds with the project-scoped token.
5. Keep required CI status checks and non-fast-forward/deletion protections.

Vercel:

1. Disable Git-triggered Staging and Production deployments.
2. Keep feature-branch Preview Git deployments enabled.
3. Configure Preview runtime values on the Preview environment only.
4. Never place `STAGING_DATABASE_URL` or `PRODUCTION_DATABASE_URL` in Preview,
   repository variables, or application runtime environment scope.
5. Use the single project-scoped Vercel token for project/domain
   identification, configuration pull, candidate deployment, alias
   verification, activation, and rollback. Remove the redundant alias token
   only after end-to-end Staging verification succeeds.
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
- The Staging migration history has 32 successful migrations, zero failed
  migrations, and all four FINAL Audit immutability triggers enabled.
- Both owner-approved migrations (`20261202033000_moderation_registry` and
  `20261202190000_reconcile_game_version_metadata`) have been applied
  successfully to Staging and passed post-migration checks. Revalidate their
  schema/data assumptions if a later release preflight identifies them as
  pending again.
- The applied Staging checksums for the documented Roblox identity and Game
  Version foundation exceptions match their narrowly allowed CRLF values.
  The independent dynamic-stats checksum matches its canonical CRLF variant;
  its separate historical checksum exception remains local-only.
- Project history retention is 6 hours on the current Free plan.
- The project currently has three branches (Production, Staging, and Preview)
  and no listed snapshots. A temporary point-in-time branch fits within the
  Free plan's 10-branch limit. The authorized recovery branch has been created
  and verified: `recovery-pr57-pre-migration-20261203`
  (`br-bitter-sun-bbnphzzy`), from Staging branch `br-proud-field-bbbpwzzu` at
  parent LSN `0/2375210`, with no compute endpoints. Reverify its identity and
  readiness immediately before the release; do not create a duplicate.

Configured infrastructure:

- GitHub environment `staging` exists.
- The seven required non-secret values for the `staging` environment are
  configured. The former `VERCEL_ORG_ID` environment variable remains
  unused; the workflow now obtains and verifies the account ID through the
  project API. Repository variable `STAGING_RELEASE_ENABLED` is explicitly
  `false` before merge/diagnostics.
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
  `staging`, `main`, and the reserved `morale-candidate` ref, skipping
  independent Git builds. All other feature branches exit 1 and remain
  eligible for Preview builds. The candidate ref exists only so Vercel can
  scope its Staging runtime Preview variable; releases deploy prebuilt
  candidates from the exact protected `staging` commit.
- Vercel has generic Preview `DATABASE_URL` routing to Neon Preview and an
  existing Staging runtime override for the `staging` branch. The owner has
  approved adding a `morale-candidate` override with the same pooled Staging
  runtime role, separate from the direct migration role; its value must be
  entered through Vercel's secure UI and is not read by diagnostics. Feature
  Preview deployments continue to use the generic Preview database.
- The `morale-candidate` Git ref must exist in the connected repository before
  Vercel accepts that branch scope. Create it from the protected `staging` tip
  after the ignore-build change is merged; its Git-triggered deployment will
  be skipped, while the release workflow's explicit prebuilt deployment stays
  available.
- Vercel project settings identify the `morale-gg` project and its project ID.
  The account switcher shows only the `moralegg` Hobby personal account and no
  team entries, confirming personal-account ownership from dashboard context
  rather   than from the `orgId` prefix. The workflow obtains the canonical account ID
  from the project API and verifies it against the pulled `.vercel/project.json`;
  it never passes an account ID to CLI `--scope`, which selects teams.
- The owner confirmed `STAGING_DATABASE_URL` uses the exact Staging endpoint,
  a direct non-pooled connection, and `morale_staging_migrator`; both Vercel
  tokens are scoped to the Morale.gg project. Run `47008948642` applied the
  two reviewed migrations and passed post-migration checks, then failed at
  candidate deployment. Runs `47019328909` and `47023160057` exposed CLI
  account-context and an incorrect team-owner assumption. Run `47029319304`
  reached the alias preflight: the project-filtered endpoint returned HTTP 200
  but no matching alias. This means the token authenticated to the read
  endpoint; it does not prove the alias is missing from the domain
  configuration or that alias-write permission is available.
- The existing Staging deployment was associated with commit
  `3b9023864518a05dd5e45c32ec3b0e688a948836`. The owner-approved moderation
  and game-version migrations have since been applied and verified in the live
  Staging database.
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
- The two approved migration checksums and reviewed data assumptions were
  revalidated by the successful Staging migration run. Any future pending
  migration is subject to the same fail-closed checks.
- The temporary pre-migration recovery branch exists and must be retained
  through the recovery window; do not create a duplicate.
- Project/domain checks, branch-scoped Vercel runtime metadata, and the
  Staging-configured Vercel build now pass in hosted diagnostics.
- Candidate creation reached READY on Hobby. Vercel CLI returned an HTTPS URL
  while the workflow expected a bare hostname; URL normalization was fixed.
- Isolated run `47037888080` did not enter migration steps and did not modify
  the Staging alias through the workflow API. The deployment was created and
  became READY; the URL format check then failed, so commit/API verification
  and smoke tests were skipped.
- Run `47038813492` passed URL normalization and deployment creation, then
  failed closed because the deployment API response did not satisfy the alias
  metadata check. No explicit alias write ran. A read-only candidate inspection
  now checks both deployment aliases and the live Staging alias before any
  further candidate or release operation.
- Read-only run `47039867608` found candidate
  `morale-hqt929gzt-moralegg.vercel.app` READY and Preview, but its commit did
  not match the newer Staging SHA and it had not passed OIDC smoke testing.
  The live `staging.morale.gg` alias pointed to that candidate although the
  workflow had not called the alias-write API. The candidate carried
  `githubCommitRef=staging`, and Vercel's branch-domain behavior bypassed the
  intended activation gate. A guarded manual recovery operation and
  deployment-history inspection were implemented to restore the last known-good
  Staging deployment before further diagnostics.
- Run `47041988885` successfully restored the alias to READY Staging deployment
  `dpl_7BGN2BFmC9VKUeFchSMN7vuAKcUv` (commit
  `7e5bc30bdabe2c90798951ea0ea271dae65bf6e5`), and the Vercel alias API
  confirmed assignment. Follow-up active smoke run `47042089583` failed before
  requesting an OIDC token or contacting the application: the GitHub runner's
  OIDC request URL did not pass the script's hard-coded origin check. Safe
  diagnostics in run `47043920874` identified only the hostname
  `run-actions-2-azure-eastus.actions.githubusercontent.com`; no URL path,
  query, or token was logged. GitHub's [GitHub-hosted runner communication
  requirements](https://docs.github.com/en/actions/reference/runners/github-hosted-runners#communication-requirements-for-github-hosted-runners)
  explicitly allow `*.actions.githubusercontent.com` for OIDC token retrieval.
  The smoke failure did not change the restored alias. The origin check was
  aligned with that documented domain while retaining HTTPS, port, and user-info
  restrictions; run `47044729033` then verified token issuance and reached the
  application.
- Run `47044729033` verified that the regional endpoint accepted GitHub OIDC
  issuance, then reached the active app and received HTTP 503 from
  `/api/health`. Code inspection found the restored deployment's health route
  requires `STAGING_RUNTIME_EXPECTED_DATABASE_HOST` and
  `STAGING_RUNTIME_EXPECTED_DATABASE_NAME`, but its controlled Vercel build
  step did not receive these values. The workflow build now supplies those
  non-secret identity markers from the GitHub Staging environment.
- Isolated diagnostics run `47045620060` built and deployed a READY candidate
  with the exact current commit and confirmed it remained unaliased, but its
  OIDC-authenticated `/api/health` request also returned HTTP 503. The release
  and activation jobs were skipped. A read-only `inspect-runtime-logs`
  operation now queries Vercel runtime error logs for a supplied candidate and
  emits only counts for the known safe health-check error categories; raw log
  contents and CLI errors are withheld. Its first hosted use will identify
  whether the remaining failure is missing runtime identity, a database
  identity mismatch, or a connection/other runtime error.

## Latest release workflow safeguards

The workflow has a fail-closed repository variable gate. `diagnostics` runs
without the migration credential or alias write; it still uses the protected
Staging GitHub environment to read the Vercel project token. It verifies
project/domain ownership, pulls the `morale-candidate` Preview configuration,
checks the candidate branch-specific runtime URL metadata and rejects migration
credentials, builds the exact commit with the Staging marker and expected
database identity, deploys a Preview candidate using non-Staging branch
metadata, verifies deployment identity/status/commit and rejects any Staging
branch association or Staging-domain alias, and smoke-tests it with OIDC.
If candidate validation detects that Vercel has already moved the live alias,
the verifier restores the captured, validated previous Staging deployment and
then fails the diagnostic/release. The Staging marker is
embedded only when both expected database identity values are supplied to the
controlled release build; ordinary feature-branch Preview builds remain
unchanged.

Release mode repeats the Vercel preflight before running the migration
preflight and `prisma migrate deploy`. The migration URL is scoped only to
database steps and is not passed to Vercel or the smoke job. Prisma migration
status and repository checksums are verified after migration; the workflow
then builds and deploys a candidate, checks the Vercel API response, and
smoke-tests the candidate before activation. Only after a second candidate
status check and an immediate `origin/staging` tip check does the workflow
explicitly assign the alias through the deployment API. Because Vercel can
auto-assign a branch domain during deployment creation, release activation
remains disabled until hosted diagnostics prove the non-Staging candidate ref
keeps the alias unchanged. If candidate validation finds an automatic alias
change, it restores the captured prior deployment before failing. A
subsequent alias read and active-domain smoke test verify activation. If
activation or active smoke fails after the API reports an old deployment, a
separate job attempts to restore that deployment and verifies the alias
target.

Every Vercel CLI operation is pinned to `68.2.0`. The workflow takes the
canonical owner ID from the Vercel project API and verifies it against the
pulled `.vercel/project.json`; it does not rely on personal/team ID prefixes
and does not use `--scope`. The workflow concurrency group remains
non-cancelling. Feature-branch Preview deployments continue through Vercel's
existing Git integration because its ignore-build command excludes only
`staging` and `main`.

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
| `VERCEL_PROJECT_ID` | Vercel project ID; verified against the project link |
| `STAGING_DOMAIN` | Staging domain or alias |

Repository variable:

- `STAGING_RELEASE_ENABLED`: set to `false` until isolated diagnostics pass;
  set to `true` only when Staging releases are authorized. This flag is not a
  credential. `PRODUCTION_RELEASE_ENABLED` remains explicitly `false`.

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

## Vercel Hobby capability and compatibility matrix

Disable automatic Git activation for the Staging and Production Git branches
before enabling a workflow. The workflows otherwise would race an independent
Git deployment. Keep Preview Git deployments enabled for feature branches.

Vercel's supported token scopes include Full Account, Team, and Project; the
existing personal-account token is project-scoped. No separate alias-only
scope is available. The project is on the `moralegg` Hobby personal account.
No Hobby-plan limitation has been verified for the required operations; the
historical failures were caused by account/CLI context assumptions. Do not
interpret mocked tests or successful builds as proof of the remaining live
API operations.

| Operation | Supported operation and expected result | Auth/plan compatibility | Observed status |
|---|---|---|---|
| Project identification | `GET /v9/projects/{projectId}`; response must contain the exact `id` and `accountId`. | Project-scoped `VERCEL_TOKEN`; project belongs to the personal Hobby account. | Exact project and account ownership verified live in run `47037888080`. |
| Domain ownership | `GET /v9/projects/{projectId}/domains/{domain}`; require exact `name`, matching `projectId`, `verified: true`. | Same project-scoped token; no documented Hobby restriction. | Exact Staging domain ownership and verification passed live in run `47037888080`. |
| Configuration retrieval | `vercel pull --environment=preview --git-branch=morale-candidate --yes` verifies the project link and retrieves the configuration selected for the exact candidate ref. Vercel writes `[SENSITIVE]` placeholders for Secret values. The workflow calls `GET /v10/projects/{projectId}/env?gitBranch=morale-candidate&decrypt=false&teamId={accountId}` and validates only variable keys, Preview target, candidate branch, and Secret classification; it never fetches or logs database secret values. | Existing project-scoped token; no `--scope` (that selects teams). The API request is limited to the candidate's Preview branch and is metadata-only. The controlled candidate build embeds the non-secret Staging marker and expected database host/name; runtime smoke validates the actual database before activation. | Prior runs verified Staging branch metadata only. Candidate-specific routing now has an isolated regression assertion and still requires live verification after the branch override is configured. |
| Application build | `vercel build --yes` using pulled Preview config; the Staging host/database identity and `APP_ENV=staging` are provided as non-secret build metadata. | Same token; build is an ordinary Preview build on Hobby. Sensitive runtime values are not copied into GitHub logs or repository artifacts. | The exact Staging build succeeded in run `47037888080`; ordinary Git Preview build also passed PR #68. |
| Candidate deployment | `vercel deploy --prebuilt --yes --project ...` with exact commit SHA, `githubCommitRef=morale-candidate`, and a separate Staging release marker; do not use `--prod` or assign the custom alias. | Same token and project context. | Earlier candidates created READY on Hobby, but a deployment marked `githubCommitRef=staging` was automatically assigned the Staging domain without an API alias write. The corrected non-Staging ref has not yet been live-tested. |
| Deployment status and commit | `GET /v13/deployments/{idOrUrl}?withGitRepoInfo=true&teamId={accountId}`; poll to `readyState: READY`, then require exact project, Preview target, explicit Staging marker, exact SHA, no Staging branch association, and no Staging-domain alias. | Same token; documented Vercel API, explicitly scoped to the verified account for owner-level metadata. | Run `47039867608` confirmed READY/Preview and showed that the live Staging alias pointed to a candidate with a commit mismatch. Run `47041988885` restored the known-good deployment. The corrected candidate metadata still needs a new isolated hosted verification. |
| OIDC candidate access | GitHub Actions OIDC token with audience `https://github.com/n-nu`, sent as `x-vercel-trusted-oidc-idp-token`. | Trusted Sources are available on all plans; smoke job alone receives `id-token: write`. | Trusted Source rule is configured for this repo/workflow/branch and Preview. Run `47044729033` completed the OIDC token request against the regional GitHub runner endpoint and reached the active app. |
| Candidate smoke/runtime identity | OIDC smoke invokes `/api/health`; the endpoint verifies DB connectivity, the exact pooled Staging host and database, and a non-migrator runtime role, returning only `{status:"ok"}`. | Candidate URL only; no migration secret or Vercel token is exposed to the smoke job. | Run `47045620060` created a READY, exact-commit, unaliased candidate, but OIDC health returned 503 even after the build added the expected-host/database markers. The new read-only runtime-log summary is required to identify the remaining failure before activation. |
| Staging alias activation | `POST /v2/deployments/{deploymentId}/aliases` with `{ "alias": "staging.morale.gg" }`; then `GET /v4/aliases/{idOrAlias}?projectId=...`, requiring the alias to point to the exact candidate. | Project-scoped token, project ownership of deployment; no separate alias token permission. Hobby support has not been disproven. | The API successfully restored the alias to the previous verified Staging deployment in run `47041988885`. Activation of a newly verified release candidate remains untested. |
| Post-activation verification | Re-read alias identity and run the same OIDC smoke test against `https://staging.morale.gg`. | Same project token for API verification; OIDC only for smoke. | The active-domain smoke in run `47042089583` stopped before token issuance or app access because its OIDC request URL failed the origin check. |
| Application rollback | Verify the target is READY, belongs to the project, and is a Staging-branch Preview; assign it through the deployment-alias API and verify the alias target. | Same project-scoped token; no database reversal. | The guarded restore operation succeeded in run `47041988885` and verified the alias target. This confirms deployment rollback mechanics only; it does not reverse database changes. |

The earlier `vercel alias list` command queried user/team aliases and returned
`User not found`; this did not prove the project-scoped token invalid. The
project-filtered alias endpoint later returned HTTP 200 with no matching alias,
which proves read authentication but neither domain ownership nor alias-write
permission. The workflow now preflights the project domain itself and treats
the current alias as optional, preserving its deployment ID when present for
rollback.

The diagnostics mode is separate from release mode and has no
`STAGING_DATABASE_URL`; it cannot explicitly activate the live domain.
However, the previous Vercel CLI deployment was automatically assigned the
Staging branch domain because it carried `githubCommitRef=staging`. The new
candidate metadata uses a non-Staging ref; the corrected behavior must be
proven in a hosted diagnostic before enabling release. A push to `staging`
with the release flag false cannot access the Staging environment;
feature-branch Preview deployments remain enabled. Production remains
disabled.

## Recovery procedure

The temporary recovery branch is already prepared for the approved Staging
release. Immediately before execution:

1. Record the current Staging branch ID, endpoint, and UTC time. Verify
   `recovery-pr57-pre-migration-20261203` still has Staging branch
   `br-proud-field-bbbpwzzu` as its parent at LSN `0/2375210`. Its branch is
   currently ready and has no compute endpoint; the branch metadata is
   verified, but a database connection test is not. Do not create a compute
   or incur additional cost without owner approval. Do not use Production or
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

1. **Assistant:** Finish regression tests, CI, and workflow/YAML validation.
   Open the implementation PR; do not enable Staging release execution yet.
2. **Assistant:** After required CI checks pass, merge the PR as authorized.
   Because `STAGING_RELEASE_ENABLED=false`, the push-triggered workflow must
   not access Staging secrets or deploy.
3. **Assistant:** Dispatch read-only `inspect-candidate` for the diagnostic
   candidate and identify the READY previous Staging deployment by project,
   Staging branch, commit SHA, and creation time. Do not select a Production
   deployment. Restore the verified prior Staging deployment with
   `restore-alias`, then dispatch `verify-active` and confirm the alias and
   OIDC smoke against the restored app.
4. **Assistant:** Dispatch `diagnostics` from the protected `staging` branch.
   Require project/domain verification, pulled runtime database identity,
   build, READY candidate status, exact commit, no Staging branch association,
   no Staging-domain alias, and protected OIDC smoke to succeed. Confirm the
   live alias still points to the restored deployment afterward. This run
   does not access `STAGING_DATABASE_URL`. If Vercel moves the alias again,
   stop and restore it before proceeding.
5. **Assistant:** Reverify Staging database identity, migration checksums,
   migration history, four Audit immutability triggers, and recovery-branch
   identity. The two approved migrations have already succeeded; the expected
   controlled release is therefore a no-pending-migrations verification.
6. **Assistant:** If diagnostics and live preflight pass, set repository
   variable `STAGING_RELEASE_ENABLED=true` and dispatch `release` from the
   same protected `staging` tip. The workflow revalidates the database,
   deploys and verifies the exact candidate, OIDC-smokes it, checks branch
   tip immediately before alias activation, and verifies alias plus active
   domain.
7. **Assistant:** If any phase fails, leave the domain unchanged where
   possible. If alias activation occurred and the subsequent verification
   fails, allow the workflow to restore its captured prior deployment; stop
   for human intervention if rollback cannot be verified or no previous
   deployment is available.
8. **Owner:** Keep `PRODUCTION_RELEASE_ENABLED=false`. No Production database,
   deployment, environment, or credential is changed by this sequence.

## Failure and recovery

- Preflight failure: no migration or application activation occurs.
- Migration failure: migration records and recovery state remain available;
  do not reset or restore automatically.
- Verification failure: do not activate the application.
- Deployment failure: do not reverse migrations.
- Candidate smoke failure: alias activation is skipped.
- Active-domain smoke failure: the workflow attempts alias rollback to the
  prior deployment captured by the alias API; verify rollback and involve the
  owner if the old deployment is unknown or incompatible.

Use Neon point-in-time recovery or a pre-migration branch for a reviewed
incident. Temporary recovery resources require bounded retention and cleanup.
Do not delete recovery points required for an investigation.
