# Maintenance and Support Plan

**Scope:** current course-scale morale.gg Staging release. Production support is
not yet authorized or operational.

## Routine maintenance

- **Dependencies:** Review dependency updates monthly and security advisories
  promptly. Make lockfile changes in a PR, run `npm ci`, lint, type-check,
  database-backed tests, and build, then review the resulting CI checks.
  Separate production dependency findings from development-tool findings.
- **Security:** Recheck Auth.js/Google OAuth settings, Staging administrator
  IDs, access-grant expiry/revocation, Vercel Deployment Protection, and
  environment-variable scopes before each demo. Never put secrets or access
  codes in Git, issues, screenshots, logs, or this plan.
- **Tests:** Run the full suite and browser checks before a release-candidate
  promotion. CI runs Quality, Test, and Build for PRs and pushes to `main` and
  `staging`; Playwright is a separate manual/QA check, not a required CI gate.
- **Source data:** Revisit source-dated Roblox organization/profile facts at
  least once per course milestone and before presenting them as current.

## Database changes

1. Change `prisma/schema.prisma` and create migrations on a local/disposable
   PostgreSQL database using the project Prisma workflow.
2. Verify the migration chain and application behavior on the isolated QA
   database before opening a PR.
3. Merge only through the protected branch PR workflow. For Staging, use
   `npx prisma migrate deploy` with the Staging branch's **direct, non-pooled**
   connection, then `npx prisma migrate status`. The Vercel runtime uses the
   pooled URL.
4. Do not run `prisma migrate dev`, `prisma migrate reset`, `demo:reset`, or
   destructive fixture cleanup against hosted Preview, Staging, or Production.
5. Before any future Production migration, confirm the target branch/database,
   review data-impacting SQL, capture a baseline, verify Neon backup/restore
   retention, apply the migration with the direct Production URL under an
   approved release ticket, and record the result.

The Staging access migration is
`20261130202234_staging_access_gateway`. It only adds grant/session tables,
indexes, and foreign keys; the read-only Staging check found 26/26 migrations
applied and both tables present. It did not seed demo data.

## Backups, recovery, and monitoring

- Confirm the current Neon plan's restore window and recovery procedure rather
  than assuming a retention period. Before Production, document who can restore,
  the target branch, expected recovery point, and how the restored app is
  validated.
- Review Vercel deployment results and logs after Staging merges; review Neon
  connection/compute health when requests fail. Do not log grant codes, session
  tokens, database URLs, OAuth secrets, or other credentials.
- Keep provider status pages and the local Docker/QA path as outage references.
  An outage fallback must not bypass the access gateway or application auth.
- After a failed deploy, use Vercel's known-good deployment rollback only after
  confirming code/schema compatibility. Prefer a forward migration for schema
  repair; restore a database only after an explicit data-loss review.

## Access and incident handling

- Keep `WEBSITE_ADMIN_USER_IDS` environment-specific and limited to the Staging
  owner. Use separate approved Google identities for the demo owner and any
  limited-role tester.
- Issue a purpose-labeled Staging grant with the shortest useful expiry and a
  redemption limit. Give the plaintext code privately to the named tester, then
  revoke it after the demo. Verify the gateway and normal login separately.
- For suspected credential disclosure, revoke related access grants, rotate the
  affected provider credential, update only the intended environment, redeploy
  if required, and document the response without copying the secret.
- Handle defects in GitHub Issues/tickets. Record expected vs actual behavior,
  reproduction, environment, severity, and a safe redacted log excerpt; do not
  attach cookies, access codes, database URLs, or user PII.

## Promotion and responsibility

Staging is the release candidate. Any future Production promotion requires a
separate human-approved PR from `staging` to `main`, all required checks,
Production database/OAuth/environment setup, migration verification, a rollback
plan, and post-deploy smoke checks. The current task does not promote or launch
Production.

After course completion, the repository owner/maintainer must explicitly accept
ongoing responsibility for security updates, provider billing/availability,
database recovery, access administration, and issue triage. The team should
record a named human maintainer and backup contact before the course team
disbands; Git author metadata alone does not establish an on-call assignment.
