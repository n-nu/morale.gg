import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  classifyMigration,
  isMigrationApprovedForEnvironment,
  repositoryMigrationChecksums,
  readMigrationNames,
  verifyDatabaseIdentity,
  verifyAppliedMigrationChecksums,
  verifyStagingMigrationPreconditions,
  verifyProtectedReleaseCandidate,
  missingRequiredImmutabilityTriggers,
} from "./release-lifecycle-lib.mjs";

test("identity verification rejects missing and mismatched staging targets", () => {
  const base = {
    RELEASE_DATABASE_PROJECT_ID: "project",
    RELEASE_DATABASE_ENDPOINT_ID: "ep-example",
    RELEASE_DATABASE_BRANCH_ID: "branch",
    RELEASE_DATABASE_NAME: "morale_staging",
    RELEASE_DATABASE_HOST: "ep-example.us-east-2.aws.neon.tech",
  };
  assert.equal(verifyDatabaseIdentity(
    "staging",
    "postgresql://user:pass@ep-example.us-east-2.aws.neon.tech/morale_staging?sslmode=require",
    base,
  ).ok, true);

  assert.equal(verifyDatabaseIdentity("staging", "postgresql://user:pass@ep-example.us-east-2.aws.neon.tech/morale_staging?sslmode=require", {}).ok, false);
  assert.equal(verifyDatabaseIdentity(
    "staging",
    "postgresql://user:pass@ep-example.us-east-2.aws.neon.tech/wrong_database?sslmode=require",
    base,
  ).ok, false);
});

test("local and preview URLs are not accepted as hosted staging targets", () => {
  assert.equal(verifyDatabaseIdentity(
    "staging",
    "postgresql://morale:password@127.0.0.1:5432/morale",
    {
      RELEASE_DATABASE_PROJECT_ID: "project",
      RELEASE_DATABASE_ENDPOINT_ID: "endpoint",
      RELEASE_DATABASE_BRANCH_ID: "branch",
      RELEASE_DATABASE_NAME: "morale",
    },
  ).ok, false);
});

test("hosted migration URLs reject pooled endpoints", () => {
  assert.equal(verifyDatabaseIdentity(
    "staging",
    "postgresql://user:pass@ep-example-pooler.us-east-2.aws.neon.tech/morale_staging?sslmode=require",
    {
      RELEASE_DATABASE_PROJECT_ID: "project",
      RELEASE_DATABASE_ENDPOINT_ID: "endpoint",
      RELEASE_DATABASE_BRANCH_ID: "branch",
      RELEASE_DATABASE_NAME: "morale_staging",
      RELEASE_DATABASE_HOST: "ep-example-pooler.us-east-2.aws.neon.tech",
    },
  ).ok, false);
});

test("hosted migration URLs require the exact configured endpoint host", () => {
  const variables = {
    RELEASE_DATABASE_PROJECT_ID: "project",
    RELEASE_DATABASE_ENDPOINT_ID: "ep-example",
    RELEASE_DATABASE_BRANCH_ID: "branch",
    RELEASE_DATABASE_NAME: "morale_staging",
    RELEASE_DATABASE_HOST: "ep-example.us-east-2.aws.neon.tech",
  };
  const url = "postgresql://user:pass@ep-example.us-east-2.aws.neon.tech/morale_staging?sslmode=require";
  assert.equal(verifyDatabaseIdentity("staging", url, variables).ok, true);
  assert.equal(verifyDatabaseIdentity("staging", url, { ...variables, RELEASE_DATABASE_HOST: "" }).ok, false);
  assert.equal(verifyDatabaseIdentity("staging", `${url}&host=ep-other.us-east-2.aws.neon.tech`, variables).ok, false);
  assert.equal(verifyDatabaseIdentity(
    "staging",
    "postgresql://user:pass@ep-other.us-east-2.aws.neon.tech/morale_staging?sslmode=require",
    variables,
  ).ok, false);
});

test("documented trigger-disabling migrations are high risk", () => {
  const foundation = classifyMigration("20261201120000_game_version_foundation");
  assert.equal(foundation.risk, "high");
  assert.equal(foundation.reviewRequired, true);

  const stats = classifyMigration("20261201150000_independent_dynamic_stats");
  assert.equal(stats.risk, "high");
  assert.equal(stats.reviewRequired, true);
});

test("exact migration approvals apply only to the reviewed Staging SQL checksums", () => {
  for (const name of [
    "20261202033000_moderation_registry",
    "20261202190000_reconcile_game_version_metadata",
  ]) {
    const migration = classifyMigration(name);
    assert.equal(isMigrationApprovedForEnvironment(migration, "staging"), true);
    assert.equal(isMigrationApprovedForEnvironment(migration, "production"), false);
    assert.equal(isMigrationApprovedForEnvironment(migration, "local"), false);
  }

  assert.equal(isMigrationApprovedForEnvironment(
    classifyMigration("20261201120000_game_version_foundation"),
    "staging",
  ), false);
});

test("migration approvals fail closed when SQL changes or approvals are not exact", (t) => {
  const root = mkdtempSync(join(tmpdir(), "release-approval-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const migrations = join(root, "prisma", "migrations");
  const migration = join(migrations, "20260101000000_approved");
  mkdirSync(migration, { recursive: true });
  writeFileSync(join(migration, "migration.sql"), "ALTER TABLE sample ADD COLUMN value TEXT;\n");
  const checksums = repositoryMigrationChecksums("20260101000000_approved", migrations);
  const policy = {
    "20260101000000_approved": {
      risk: "high",
      reviewRequired: true,
      reasons: ["requires explicit review"],
      stagingApproval: {
        environment: "staging",
        checksums: [checksums.lf, checksums.crlf],
      },
    },
  };
  mkdirSync(join(root, "scripts"));
  writeFileSync(join(root, "scripts", "migration-safety.json"), JSON.stringify(policy));
  const approved = classifyMigration("20260101000000_approved", migrations);
  assert.equal(isMigrationApprovedForEnvironment(approved, "staging", migrations), true);

  writeFileSync(join(migration, "migration.sql"), "ALTER TABLE sample ADD COLUMN changed TEXT;\n");
  const changed = classifyMigration("20260101000000_approved", migrations);
  assert.equal(isMigrationApprovedForEnvironment(changed, "staging", migrations), false);

  policy["20260101000000_approved"].stagingApproval.checksums = ["*"];
  writeFileSync(join(root, "scripts", "migration-safety.json"), JSON.stringify(policy));
  assert.equal(isMigrationApprovedForEnvironment(changed, "staging", migrations), false);
});

test("high-risk SQL without a narrow approval remains blocked", (t) => {
  const root = mkdtempSync(join(tmpdir(), "release-risk-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const migrations = join(root, "prisma", "migrations");
  const migration = join(migrations, "20260101000000_unapproved");
  mkdirSync(migration, { recursive: true });
  mkdirSync(join(root, "scripts"));
  writeFileSync(join(migration, "migration.sql"), "DROP TABLE sample;\n");
  writeFileSync(join(root, "scripts", "migration-safety.json"), "{}");

  const classification = classifyMigration("20260101000000_unapproved", migrations);
  assert.equal(classification.risk, "high");
  assert.equal(isMigrationApprovedForEnvironment(classification, "staging", migrations), false);
});

test("migration discovery is deterministic", () => {
  const names = readMigrationNames();
  assert.equal(names.length > 0, true);
  assert.deepEqual(names, [...names].sort());
});

test("applied checksum verification accepts LF and CRLF and rejects mismatch or missing history", (t) => {
  const root = mkdtempSync(join(tmpdir(), "release-checksums-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const migrations = join(root, "prisma", "migrations");
  const migration = join(migrations, "20260101000000_test");
  mkdirSync(migration, { recursive: true });
  writeFileSync(join(migration, "migration.sql"), "SELECT 1;\n");
  const checksums = repositoryMigrationChecksums("20260101000000_test", migrations);

  assert.equal(verifyAppliedMigrationChecksums([{
    migration_name: "20260101000000_test",
    checksum: checksums.lf,
    finished_at: "2026-01-01",
    rolled_back_at: null,
  }], "staging", migrations).ok, true);

  assert.equal(verifyAppliedMigrationChecksums([{
    migration_name: "20260101000000_test",
    checksum: checksums.crlf,
    finished_at: "2026-01-01",
    rolled_back_at: null,
  }], "staging", migrations).ok, true);

  const mismatched = verifyAppliedMigrationChecksums([{
    migration_name: "20260101000000_test",
    checksum: "0".repeat(64),
    finished_at: "2026-01-01",
    rolled_back_at: null,
  }], "staging", migrations);
  assert.equal(mismatched.ok, false);
  assert.equal(mismatched.discrepancies[0].reason, "mismatch");

  const missing = verifyAppliedMigrationChecksums([{
    migration_name: "20260101000001_missing",
    checksum: "1".repeat(64),
    finished_at: "2026-01-01",
    rolled_back_at: null,
  }], "staging", migrations);
  assert.equal(missing.ok, false);
  assert.equal(missing.discrepancies[0].reason, "missing");
});

test("documented exceptional migration histories remain narrowly scoped", () => {
  const game = verifyAppliedMigrationChecksums([{
    migration_name: "20261201120000_game_version_foundation",
    checksum: "1fa29beee4942e35d7a25fa669ad66d33a81a564a74a6163ca0d6f71410c812f",
    finished_at: "2026-12-01",
    rolled_back_at: null,
  }], "staging");
  assert.equal(game.ok, true);

  const localEarlier = verifyAppliedMigrationChecksums([{
    migration_name: "20261201150000_independent_dynamic_stats",
    checksum: "e150b551d7f2ba49724421e566890b3c9eccdf037b183f529304d3ab1153d9ff",
    finished_at: "2026-12-01",
    rolled_back_at: null,
  }], "local");
  assert.equal(localEarlier.ok, true);

  const sameChecksumUnexpectedEnvironment = verifyAppliedMigrationChecksums([{
    migration_name: "20261201150000_independent_dynamic_stats",
    checksum: "e150b551d7f2ba49724421e566890b3c9eccdf037b183f529304d3ab1153d9ff",
    finished_at: "2026-12-01",
    rolled_back_at: null,
  }], "staging");
  assert.equal(sameChecksumUnexpectedEnvironment.ok, false);
});

test("Staging migration preflight verifies the exact reviewed data and schema state", async () => {
  const responses = [
    {
      registry_table: null,
      existing_enum_labels: [],
      source_history_rows: "0",
      null_player_ids: "0",
      distinct_history_players: "0",
    },
    {
      updated_at_default: "CURRENT_TIMESTAMP",
      routs_definitions: [
        {
          id: "formation-enemies-routed",
          gameVersionId: "formation-scoring-update",
          key: "enemies_routed",
          notes: "First Routs observation; others routed.",
        },
        {
          id: "formation-times-routed",
          gameVersionId: "formation-scoring-update",
          key: "times_routed",
          notes: "Second Routs observation; self routed.",
        },
      ],
    },
  ];
  const queries = [];
  const client = {
    query: async (sql, parameters) => {
      queries.push({ sql, parameters });
      return { rows: [responses.shift()] };
    },
  };

  assert.deepEqual(await verifyStagingMigrationPreconditions(client, [
    "20261202033000_moderation_registry",
    "20261202190000_reconcile_game_version_metadata",
  ]), ["moderation_registry", "reconcile_game_version_metadata"]);
  assert.match(queries[0].sql, /PlayerBlacklist/);
  assert.match(queries[1].sql, /information_schema\.columns/);
  assert.doesNotMatch(queries.map((query) => query.sql).join("\n"), /\b(?:INSERT|UPDATE|DELETE|ALTER|DROP)\b/i);
});

test("Staging migration preflight blocks moderation registry drift", async () => {
  const base = {
    registry_table: null,
    existing_enum_labels: [],
    source_history_rows: "0",
    null_player_ids: "0",
    distinct_history_players: "0",
  };
  const check = (state) => verifyStagingMigrationPreconditions({
    query: async () => ({ rows: [state] }),
  }, ["20261202033000_moderation_registry"]);

  await assert.rejects(check({ ...base, registry_table: "PlayerModerationRegistryEntry" }), /registry table already exists/);
  await assert.rejects(check({ ...base, existing_enum_labels: ["PLAYER_REGISTRY_ADDED"] }), /enum labels already exist/);
  await assert.rejects(check({ ...base, source_history_rows: "1", distinct_history_players: "1" }), /zero-row backfill state/);
  await assert.rejects(check({ ...base, null_player_ids: "1" }), /zero-row backfill state/);
});

test("Staging migration preflight blocks GameVersion metadata drift", async () => {
  const base = {
    updated_at_default: "CURRENT_TIMESTAMP",
    routs_definitions: [
      {
        id: "formation-enemies-routed",
        gameVersionId: "formation-scoring-update",
        key: "enemies_routed",
        notes: "First Routs observation; others routed.",
      },
      {
        id: "formation-times-routed",
        gameVersionId: "formation-scoring-update",
        key: "times_routed",
        notes: "Second Routs observation; self routed.",
      },
    ],
  };
  const check = (state) => verifyStagingMigrationPreconditions({
    query: async () => ({ rows: [state] }),
  }, ["20261202190000_reconcile_game_version_metadata"]);

  await assert.rejects(check({ ...base, updated_at_default: null }), /Routs definitions or updatedAt default changed/);
  await assert.rejects(check({
    ...base,
    routs_definitions: base.routs_definitions.map((definition) => ({
      ...definition,
      notes: "Unexpected notes",
    })),
  }), /Routs definitions or updatedAt default changed/);
  await assert.rejects(check({ ...base, routs_definitions: [] }), /Routs definitions or updatedAt default changed/);
});

test("production authorization fails closed and stale commits are rejected", () => {
  const sha = "a".repeat(40);
  assert.equal(verifyProtectedReleaseCandidate("production", sha, sha, "false").ok, false);
  assert.equal(verifyProtectedReleaseCandidate("production", "b".repeat(40), sha, "true").ok, false);
  assert.equal(verifyProtectedReleaseCandidate("production", sha, sha, "true").ok, true);
  assert.equal(verifyProtectedReleaseCandidate("staging", "b".repeat(40), sha, "false").ok, false);
});

test("preview workflows cannot declare hosted migration credentials", async () => {
  const { readFileSync } = await import("node:fs");
  const ci = readFileSync(".github/workflows/ci.yml", "utf8");
  assert.doesNotMatch(ci, /STAGING_DATABASE_URL|PRODUCTION_DATABASE_URL|VERCEL_TOKEN|VERCEL_AUTOMATION_BYPASS_SECRET|id-token:\s*write/);
  assert.match(ci, /127\.0\.0\.1:5432\/morale_gg_ci/);
});

test("Vercel ignored-build logic reserves release branches without disabling feature previews", async () => {
  const { spawnSync } = await import("node:child_process");
  const check = (ref) => spawnSync(process.execPath, ["scripts/vercel-ignore-build-step.mjs"], {
    env: { ...process.env, VERCEL_GIT_COMMIT_REF: ref },
  });
  assert.equal(check("staging").status, 0);
  assert.equal(check("main").status, 0);
  assert.equal(check("morale-candidate").status, 0);
  assert.equal(check("feature/test").status, 1);
});

test("Staging diagnostics and release verify Vercel before migration and activate only a smoked candidate", async () => {
  const { readFileSync } = await import("node:fs");
  const workflow = readFileSync(".github/workflows/staging-release.yml", "utf8");
  const vercelChecks = readFileSync("scripts/vercel-release-checks.mjs", "utf8");
  const projectJobStart = workflow.indexOf("  verify-project-domain:");
  const migrationJobStart = workflow.indexOf("  migrate-and-deploy:");
  const inspectJobStart = workflow.indexOf("  inspect-candidate:");
  const runtimeLogsJobStart = workflow.indexOf("  inspect-runtime-logs:");
  const restoreJobStart = workflow.indexOf("  restore-alias:");
  const smokeJobStart = workflow.indexOf("  smoke-candidate:");
  const activateJobStart = workflow.indexOf("  activate:");
  const activeSmokeStart = workflow.indexOf("  smoke-active:");
  const rollbackStart = workflow.indexOf("  rollback-alias:");
  const projectJob = workflow.slice(projectJobStart, migrationJobStart);
  const migrationJob = workflow.slice(migrationJobStart, inspectJobStart);
  const inspectJob = workflow.slice(inspectJobStart, runtimeLogsJobStart);
  const runtimeLogsJob = workflow.slice(runtimeLogsJobStart, restoreJobStart);
  const restoreJob = workflow.slice(restoreJobStart, smokeJobStart);
  const smokeJob = workflow.slice(smokeJobStart, activateJobStart);
  const activateJob = workflow.slice(activateJobStart, activeSmokeStart);
  const activeSmokeJob = workflow.slice(activeSmokeStart, rollbackStart);
  const rollbackJob = workflow.slice(rollbackStart);
  const smoke = workflow.indexOf("Smoke-test the unaliased Staging deployment using OIDC");
  const migrationPreflight = workflow.indexOf("name: Preflight migration target and pending history");
  const migrationDeploy = workflow.indexOf("name: Deploy pending migrations");
  const migrationStatus = workflow.indexOf("name: Verify migration status and checksums");
  const vercelPull = workflow.indexOf("name: Pull Staging candidate Preview configuration");
  const projectLink = workflow.indexOf("name: Verify pulled project owner and project ID");
  const runtimeCheck = workflow.indexOf("name: Verify runtime target and migration credential separation");
  const vercelBuild = workflow.indexOf("name: Build exact release commit");
  const vercelDeploy = workflow.indexOf("name: Deploy exact commit as an unaliased Preview candidate");
  const deploymentCheck = workflow.indexOf("name: Verify candidate deployment readiness and exact commit");
  const commitCheck = activateJob.indexOf('node scripts/verify-release-commit.mjs staging "$GITHUB_SHA"');
  const activation = activateJob.indexOf("node scripts/vercel-release-checks.mjs activate-alias");

  assert.ok(projectJobStart >= 0 && projectJobStart < migrationJobStart);
  assert.ok(inspectJobStart < runtimeLogsJobStart && runtimeLogsJobStart < restoreJobStart);
  assert.match(migrationJob, /needs: verify-project-domain/);
  assert.match(projectJob, /verify-project-domain/);
  assert.match(projectJob, /node scripts\/verify-release-commit\.mjs staging "\$GITHUB_SHA"/);
  assert.match(projectJob, /node scripts\/vercel-release-checks\.mjs verify-project-domain/);
  assert.match(projectJob, /VERCEL_TOKEN: \$\{\{ secrets\.VERCEL_TOKEN \}\}/);
  assert.doesNotMatch(projectJob, /STAGING_DATABASE_URL|VERCEL_ALIAS_TOKEN|--scope/);
  assert.doesNotMatch(migrationJob, /VERCEL_ALIAS_TOKEN/);
  assert.ok(migrationPreflight >= 0 && migrationPreflight < migrationDeploy);
  assert.ok(migrationDeploy < migrationStatus);
  assert.ok(workflow.includes("--git-branch=morale-candidate"));
  const vercelCliInvocations = workflow.match(/npx vercel[^\s]*/g) || [];
  assert.ok(vercelCliInvocations.length > 0);
  assert.ok(vercelCliInvocations.every((command) => command === "npx vercel@68.2.0"));
  assert.doesNotMatch(workflow, /npx vercel@latest/);
  assert.equal((workflow.match(/--scope\b/g) || []).length, 0);
  assert.match(workflow, /pull --yes --environment=preview --git-branch=morale-candidate/);
  assert.match(workflow.slice(vercelPull, projectLink), /VERCEL_ORG_ID: \$\{\{ needs\.verify-project-domain\.outputs\.account_id \}\}/);
  assert.match(migrationJob, /node scripts\/vercel-release-checks\.mjs verify-project-link/);
  assert.match(
    migrationJob,
    /PREVIOUS_DEPLOYMENT_ID: \$\{\{ needs\.verify-project-domain\.outputs\.previous_deployment_id \}\}/,
  );
  assert.match(migrationJob, /node scripts\/verify-vercel-runtime-env\.mjs \.vercel\/\.env\.preview\.local/);
  assert.match(migrationJob, /name: Verify runtime target and migration credential separation[\s\S]*VERCEL_TOKEN: \$\{\{ secrets\.VERCEL_TOKEN \}\}/);
  assert.ok(vercelPull >= 0 && vercelPull < projectLink && projectLink < runtimeCheck && runtimeCheck < vercelBuild);
  const buildStep = workflow.slice(vercelBuild, vercelDeploy);
  assert.match(buildStep, /APP_ENV: staging/);
  assert.match(buildStep, /STAGING_RUNTIME_EXPECTED_DATABASE_HOST: \$\{\{ vars\.STAGING_NEON_DATABASE_HOST \}\}/);
  assert.match(buildStep, /STAGING_RUNTIME_EXPECTED_DATABASE_NAME: \$\{\{ vars\.STAGING_NEON_DATABASE_NAME \}\}/);
  assert.doesNotMatch(buildStep, /STAGING_DATABASE_URL|PRODUCTION_DATABASE_URL/);
  assert.ok(migrationStatus < vercelBuild && deploymentCheck > vercelBuild);
  assert.match(workflow, /STAGING_RELEASE_ENABLED/);
  assert.match(workflow, /operation:[\s\S]*- diagnostics/);
  assert.match(workflow, /operation:[\s\S]*- inspect-candidate/);
  assert.match(workflow, /operation:[\s\S]*- inspect-runtime-logs/);
  assert.match(workflow, /operation:[\s\S]*- restore-alias/);
  assert.match(workflow, /operation:[\s\S]*- verify-active/);
  assert.match(workflow, /operation:[\s\S]*- release/);
  assert.match(inspectJob, /name: Inspect existing Vercel candidate \(read-only\)/);
  assert.match(inspectJob, /node scripts\/vercel-release-checks\.mjs inspect-candidate/);
  assert.match(inspectJob, /VERCEL_ACCOUNT_ID: \$\{\{ needs\.verify-project-domain\.outputs\.account_id \}\}/);
  assert.doesNotMatch(inspectJob, /STAGING_DATABASE_URL|prisma migrate|activate-alias|deploy --prebuilt|id-token:\s*write/);
  assert.match(runtimeLogsJob, /node scripts\/vercel-release-checks\.mjs inspect-candidate/);
  assert.match(runtimeLogsJob, /npx vercel@68\.2\.0 logs runtime/);
  assert.match(runtimeLogsJob, /--deployment "\$CANDIDATE_URL"/);
  assert.match(runtimeLogsJob, /node scripts\/summarize-vercel-runtime-logs\.mjs/);
  assert.doesNotMatch(runtimeLogsJob, /STAGING_DATABASE_URL|PRODUCTION_DATABASE_URL|prisma migrate|deploy --prebuilt|id-token:\s*write/);
  assert.match(restoreJob, /node scripts\/vercel-release-checks\.mjs restore-alias/);
  assert.match(restoreJob, /needs\.verify-project-domain\.outputs\.account_id/);
  assert.doesNotMatch(restoreJob, /STAGING_DATABASE_URL|prisma migrate|deploy --prebuilt|id-token:\s*write/);
  assert.match(migrationJob, /inputs\.operation == 'release'/);
  assert.match(activateJob, /node scripts\/vercel-release-checks\.mjs verify-deployment/);
  assert.match(activateJob, /node scripts\/vercel-release-checks\.mjs activate-alias/);
  assert.match(activateJob, /id: activate-alias[\s\S]*VERCEL_TOKEN: \$\{\{ secrets\.VERCEL_TOKEN \}\}/);
  assert.doesNotMatch(workflow, /secrets\.VERCEL_ALIAS_TOKEN/);
  assert.doesNotMatch(smokeJob, /VERCEL_ALIAS_TOKEN/);
  assert.match(workflow, /--project "\$VERCEL_PROJECT_ID"/);
  assert.match(workflow, /--meta githubDeployment=1/);
  assert.match(workflow, /--meta githubCommitRef=morale-candidate/);
  assert.match(workflow, /--meta moraleReleaseEnvironment=staging/);
  assert.doesNotMatch(workflow, /--meta githubCommitRef=staging/);
  assert.match(vercelChecks, /currentAlias\?\.deploymentId !== deployment\.id/);
  assert.match(vercelChecks, /await restoreAlias\(previousDeploymentId, domain\)/);
  assert.match(workflow, /--meta githubCommitSha="\$GITHUB_SHA"/);
  assert.match(migrationJob, /node scripts\/vercel-release-checks\.mjs normalize-deployment-url "\$DEPLOYMENT_URL"/);
  assert.match(smokeJob, /id-token:\s*write/);
  assert.doesNotMatch(workflow.slice(0, smokeJobStart), /id-token:\s*write/);
  assert.doesNotMatch(activateJob, /id-token:\s*write/);
  assert.doesNotMatch(smokeJob, /STAGING_DATABASE_URL|VERCEL_TOKEN:/);
  assert.doesNotMatch(smokeJob + activateJob + activeSmokeJob, /STAGING_DATABASE_URL/);
  assert.match(activateJob, /node scripts\/verify-release-commit\.mjs staging "\$GITHUB_SHA"/);
  assert.match(activateJob, /PREVIOUS_DEPLOYMENT_ID/);
  assert.match(rollbackJob, /restore-alias/);
  assert.match(rollbackJob, /needs\.activate\.result == 'failure' \|\| needs\.smoke-active\.result == 'failure'/);
  assert.ok(smoke >= 0 && smoke < activateJobStart);
  assert.ok(commitCheck >= 0 && commitCheck < activation);
  assert.doesNotMatch(workflow, /--token=/);
  assert.doesNotMatch(workflow, /VERCEL_AUTOMATION_BYPASS_SECRET|x-vercel-protection-bypass/);
});

test("production release SHA is passed to shell steps through the environment", async () => {
  const { readFileSync } = await import("node:fs");
  const workflow = readFileSync(".github/workflows/production-release.yml", "utf8");

  assert.match(workflow, /RELEASE_SHA:\s*\$\{\{\s*inputs\.release_sha\s*\}\}/);
  assert.doesNotMatch(workflow, /"\$\{\{\s*inputs\.release_sha\s*\}\}"/);
  assert.match(workflow, /production "\$RELEASE_SHA"/);
});

test("post-migration integrity rejects disabled or misassociated triggers", () => {
  const expected = [
    { name: "audit_final_immutability", tableName: "Audit", functionName: "prevent_final_audit_mutation" },
    { name: "audit_stat_value_final_immutability", tableName: "AuditStatValue", functionName: "prevent_final_audit_stat_mutation" },
  ];
  assert.deepEqual(missingRequiredImmutabilityTriggers([
    { tgname: expected[0].name, table_name: "Audit", function_name: "prevent_final_audit_mutation", tgenabled: "O" },
    { tgname: expected[1].name, table_name: "AuditStatValue", function_name: "prevent_final_audit_stat_mutation", tgenabled: "A" },
  ], expected), []);
  assert.deepEqual(missingRequiredImmutabilityTriggers([
    { tgname: expected[0].name, table_name: "Audit", function_name: "prevent_final_audit_mutation", tgenabled: "O" },
    { tgname: expected[0].name, table_name: "Other", function_name: "prevent_final_audit_mutation", tgenabled: "O" },
    { tgname: expected[1].name, table_name: "AuditStatValue", function_name: "prevent_final_audit_stat_mutation", tgenabled: "R" },
  ], expected), expected.map((trigger) => trigger.name));
});
