import pg from "pg";
import {
  classifyMigration,
  isMigrationApprovedForEnvironment,
  readMigrationNames,
  verifyStagingMigrationPreconditions,
  verifyDatabaseIdentity,
  verifyAppliedMigrationChecksums,
  missingRequiredImmutabilityTriggers,
} from "./release-lifecycle-lib.mjs";

const { Client } = pg;
const [command, ...args] = process.argv.slice(2);

function usage() {
  throw new Error("Usage: node scripts/release-lifecycle.mjs <preflight|verify> <environment>");
}

function redactedDatabaseIdentity(databaseUrl) {
  try {
    const parsed = new URL(databaseUrl);
    return `${parsed.hostname}/${parsed.pathname.replace(/^\/+/, "")}`;
  } catch {
    return "invalid";
  }
}

async function preflight(environment) {
  const databaseUrl = process.env.DATABASE_URL;
  const identity = verifyDatabaseIdentity(environment, databaseUrl);
  if (!identity.ok) {
    console.error(`Release blocked: ${identity.reason}`);
    process.exitCode = 1;
    return;
  }

  const migrations = readMigrationNames();
  let client;
  try {
    client = new Client({ connectionString: databaseUrl });
    await client.connect();
    const table = await client.query(
      "SELECT to_regclass('public._prisma_migrations') AS table_name",
    );
    if (!table.rows[0]?.table_name) {
      throw new Error("Prisma migration history table is missing");
    }
    const applied = await client.query(
      'SELECT migration_name, checksum, finished_at, rolled_back_at, logs FROM "_prisma_migrations" ORDER BY started_at',
    );
    const names = new Set(applied.rows.filter((row) => row.finished_at && !row.rolled_back_at).map((row) => row.migration_name));
    const pending = migrations.filter((name) => !names.has(name));
    const migrationSet = new Set(migrations);
    const divergent = [...names].filter((name) => !migrationSet.has(name));
    const failed = applied.rows.filter((row) => row.finished_at === null || row.rolled_back_at !== null);
    const safety = pending.map((name) => {
      const migration = classifyMigration(name);
      const approved = isMigrationApprovedForEnvironment(migration, environment);
      return {
        ...migration,
        approval: approved ? "staging-exact-checksum" : "required",
      };
    });
    const highRisk = safety.filter((item) => item.risk === "high" && item.approval === "required");

    if (failed.length) {
      throw new Error(`Blocked by ${failed.length} failed or rolled-back migration record(s)`);
    }
    if (divergent.length) {
      throw new Error(`Unexpected migration history entries are not present in this release: ${divergent.join(", ")}`);
    }
    const checksumVerification = verifyAppliedMigrationChecksums(applied.rows, environment);
    if (!checksumVerification.ok) {
      const details = checksumVerification.discrepancies
        .map((item) => `${item.migrationName} (${item.reason}${item.appliedChecksum ? `: ${item.appliedChecksum}` : ""})`)
        .join(", ");
      throw new Error(`Unexpected migration checksum discrepancy: ${details}`);
    }
    const verifiedAssumptions = environment === "staging" && !highRisk.length
      ? await verifyStagingMigrationPreconditions(client, pending)
      : [];

    console.log(JSON.stringify({
      environment,
      target: redactedDatabaseIdentity(databaseUrl),
      pendingMigrations: pending,
      migrationSafety: safety,
      verifiedMigrationAssumptions: verifiedAssumptions,
      status: highRisk.length ? "blocked-high-risk" : pending.length ? "ready" : "ready-no-migrations",
    }, null, 2));

    if (highRisk.length) process.exitCode = 2;
  } catch (error) {
    console.error(`Release blocked: ${error instanceof Error ? error.message : "Migration preflight failed"}`);
    process.exitCode = 1;
  } finally {
    await client?.end().catch(() => {});
  }
}

async function verify(environment) {
  const databaseUrl = process.env.DATABASE_URL;
  const identity = verifyDatabaseIdentity(environment, databaseUrl);
  if (!identity.ok) {
    console.error(`Release blocked: ${identity.reason}`);
    process.exitCode = 1;
    return;
  }
  let client;
  try {
    client = new Client({ connectionString: databaseUrl });
    await client.connect();
    const applied = await client.query(
      'SELECT migration_name, checksum, finished_at, rolled_back_at FROM "_prisma_migrations" ORDER BY started_at',
    );
    const checksumVerification = verifyAppliedMigrationChecksums(applied.rows, environment);
    if (!checksumVerification.ok) {
      const details = checksumVerification.discrepancies
        .map((item) => `${item.migrationName} (${item.reason}${item.appliedChecksum ? `: ${item.appliedChecksum}` : ""})`)
        .join(", ");
      throw new Error(`Unexpected migration checksum discrepancy after deployment: ${details}`);
    }
    const failed = await client.query(
      'SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NULL OR rolled_back_at IS NOT NULL',
    );
    if (failed.rowCount) throw new Error("Failed migration records remain after deployment");

    const requiredTriggers = [
      { name: "audit_final_immutability", tableName: "Audit", functionName: "prevent_final_audit_mutation" },
      { name: "audit_player_result_final_immutability", tableName: "AuditPlayerResult", functionName: "prevent_final_audit_child_mutation" },
      { name: "audit_role_assignment_final_immutability", tableName: "AuditRoleAssignment", functionName: "prevent_final_audit_child_mutation" },
      { name: "audit_stat_value_final_immutability", tableName: "AuditStatValue", functionName: "prevent_final_audit_stat_mutation" },
    ];
    const triggerRows = await client.query(
      `SELECT t.tgname, c.relname AS table_name, p.proname AS function_name, t.tgenabled
       FROM pg_trigger AS t
       JOIN pg_class AS c ON c.oid = t.tgrelid
       JOIN pg_proc AS p ON p.oid = t.tgfoid
       JOIN pg_namespace AS n ON n.oid = c.relnamespace
       WHERE t.tgname = ANY($1::text[])
         AND n.nspname = 'public'
         AND NOT t.tgisinternal`,
      [requiredTriggers.map((item) => item.name)],
    );
    const missing = missingRequiredImmutabilityTriggers(triggerRows.rows, requiredTriggers);
    if (missing.length) throw new Error(`Required immutability trigger(s) disabled or missing: ${missing.join(", ")}`);

    console.log(JSON.stringify({
      environment,
      target: redactedDatabaseIdentity(databaseUrl),
      failedMigrations: 0,
      immutabilityTriggersEnabled: true,
      status: "verified",
    }, null, 2));
  } catch (error) {
    console.error(`Release blocked: ${error instanceof Error ? error.message : "Post-migration verification failed"}`);
    process.exitCode = 1;
  } finally {
    await client?.end().catch(() => {});
  }
}

if (!command || !["preflight", "verify"].includes(command) || !args[0]) usage();
else if (command === "preflight") await preflight(args[0]);
else await verify(args[0]);
