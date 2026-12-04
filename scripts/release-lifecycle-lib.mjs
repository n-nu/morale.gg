import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";

export function readMigrationNames(migrationsDirectory = "prisma/migrations") {
  return readdirSync(migrationsDirectory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

export function repositoryMigrationChecksums(migrationName, migrationsDirectory = "prisma/migrations") {
  const path = join(migrationsDirectory, migrationName, "migration.sql");
  let sql;
  try {
    sql = readFileSync(path, "utf8");
  } catch {
    return { found: false, lf: null, crlf: null };
  }
  const lf = sql.replace(/\r\n?/g, "\n");
  const crlf = lf.replace(/\n/g, "\r\n");
  return {
    found: true,
    lf: createHash("sha256").update(lf, "utf8").digest("hex"),
    crlf: createHash("sha256").update(crlf, "utf8").digest("hex"),
  };
}

export function verifyAppliedMigrationChecksums(appliedRows, environment, migrationsDirectory = "prisma/migrations") {
  let exceptions = {};
  try {
    exceptions = JSON.parse(readFileSync(join(migrationsDirectory, "..", "..", "scripts", "migration-checksum-exceptions.json"), "utf8"));
  } catch {}

  const discrepancies = [];
  const exceptionsUsed = [];
  for (const row of appliedRows) {
    if (!row.finished_at || row.rolled_back_at) continue;
    const repository = repositoryMigrationChecksums(row.migration_name, migrationsDirectory);
    if (!repository.found) {
      discrepancies.push({
        migrationName: row.migration_name,
        reason: "missing",
      });
      continue;
    }

    const applied = String(row.checksum ?? "").toLowerCase();
    const matches = applied && [repository.lf, repository.crlf].includes(applied);
    if (matches) continue;

    const exception = exceptions[row.migration_name];
    const environmentAllowed = exception?.allowedEnvironments?.includes(environment);
    const checksumAllowed = exception?.allowedChecksums?.includes(applied);
    if (environmentAllowed && checksumAllowed) {
      exceptionsUsed.push(row.migration_name);
      continue;
    }

    discrepancies.push({
      migrationName: row.migration_name,
      reason: applied ? "mismatch" : "missing",
      appliedChecksum: applied || null,
    });
  }
  return { ok: discrepancies.length === 0, discrepancies, exceptionsUsed };
}

export async function verifyStagingMigrationPreconditions(client, pendingMigrations) {
  const verified = [];

  if (pendingMigrations.includes("20261202033000_moderation_registry")) {
    const result = await client.query(`
      WITH history AS (
        SELECT "playerId" FROM public."PlayerBlacklist"
        UNION ALL
        SELECT "playerId" FROM public."PlayerModerationNote"
        UNION ALL
        SELECT "playerId" FROM public."PlayerEventInvalidation"
        UNION ALL
        SELECT "playerId" FROM public."CommunityModerationAction"
        WHERE "playerId" IS NOT NULL
      )
      SELECT
        to_regclass('public."PlayerModerationRegistryEntry"')::text AS registry_table,
        COALESCE((
          SELECT array_agg(e.enumlabel::text ORDER BY e.enumlabel)
          FROM pg_enum e
          JOIN pg_type t ON t.oid = e.enumtypid
          JOIN pg_namespace n ON n.oid = t.typnamespace
          WHERE n.nspname = 'public'
            AND t.typname = 'CommunityModerationActionType'
            AND e.enumlabel = ANY($1::text[])
        ), ARRAY[]::text[]) AS existing_enum_labels,
        (SELECT count(*)::text FROM history) AS source_history_rows,
        (SELECT count(*)::text FROM history WHERE "playerId" IS NULL) AS null_player_ids,
        (SELECT count(DISTINCT "playerId")::text FROM history) AS distinct_history_players
    `, [[
      "PLAYER_REGISTRY_ADDED",
      "PLAYER_REGISTRY_ARCHIVED",
      "PLAYER_REGISTRY_RESTORED",
    ]]);
    const state = result.rows[0];
    if (!state || !Object.hasOwn(state, "registry_table") || state.registry_table) {
      throw new Error("Moderation registry preflight blocked: registry table already exists or could not be inspected");
    }
    if (!Array.isArray(state.existing_enum_labels)) {
      throw new Error("Moderation registry preflight blocked: enum labels could not be inspected");
    }
    if (state.existing_enum_labels.length) {
      throw new Error("Moderation registry preflight blocked: reviewed enum labels already exist");
    }
    const rowCounts = [
      state.source_history_rows,
      state.null_player_ids,
      state.distinct_history_players,
    ];
    if (
      rowCounts.some((count) => count === null || count === undefined || !Number.isFinite(Number(count)))
      || rowCounts.some((count) => Number(count) !== 0)
    ) {
      throw new Error("Moderation registry preflight blocked: historical moderation data differs from the reviewed zero-row backfill state");
    }
    verified.push("moderation_registry");
  }

  if (pendingMigrations.includes("20261202190000_reconcile_game_version_metadata")) {
    const result = await client.query(`
      SELECT
        (SELECT column_default
         FROM information_schema.columns
         WHERE table_schema = 'public'
           AND table_name = 'GameVersion'
           AND column_name = 'updatedAt') AS updated_at_default,
        (SELECT json_agg(json_build_object(
          'id', "id",
          'gameVersionId', "gameVersionId",
          'key', "key",
          'notes', "notes"
        ) ORDER BY "id")
         FROM public."GameStatDefinition"
         WHERE "id" = ANY($1::text[])) AS routs_definitions
    `, [["formation-enemies-routed", "formation-times-routed"]]);
    const state = result.rows[0];
    const definitions = state?.routs_definitions;
    const expectedDefinitions = [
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
    ];
    if (
      state?.updated_at_default?.trim().toUpperCase() !== "CURRENT_TIMESTAMP"
      || !Array.isArray(definitions)
      || definitions.length !== expectedDefinitions.length
      || expectedDefinitions.some((expected) => !definitions.some((actual) =>
        actual.id === expected.id
        && actual.gameVersionId === expected.gameVersionId
        && actual.key === expected.key
        && actual.notes === expected.notes
      ))
    ) {
      throw new Error("Game version metadata preflight blocked: reviewed Routs definitions or updatedAt default changed");
    }
    verified.push("reconcile_game_version_metadata");
  }

  return verified;
}

export function verifyProtectedReleaseCandidate(environment, branchTip, requestedSha, enabled = "false") {
  if (!/^[0-9a-f]{40}$/i.test(requestedSha)) {
    return { ok: false, reason: "Release SHA must be a full 40-character hexadecimal commit" };
  }
  if (environment === "production" && enabled !== "true") {
    return { ok: false, reason: "Production release execution is disabled" };
  }
  if (!branchTip) {
    return { ok: false, reason: "Protected branch tip could not be verified" };
  }
  if (branchTip.toLowerCase() !== requestedSha.toLowerCase()) {
    return { ok: false, reason: "Requested SHA is superseded or not the protected branch tip" };
  }
  return { ok: true };
}

export function classifyMigration(migrationName, migrationsDirectory = "prisma/migrations") {
  const migrationPath = join(migrationsDirectory, migrationName, "migration.sql");
  const sql = readFileSync(migrationPath, "utf8");

  const reasons = [];
  const lower = sql.toLowerCase();
  if (/alter\s+table[^\n]*disable\s+trigger|disable\s+trigger/.test(lower)) reasons.push("temporarily disables a trigger");
  if (/drop\s+(table|column)|\bdrop\s+table\b/.test(lower)) reasons.push("drops schema objects");
  if (/truncate\s+table|delete\s+from/.test(lower)) reasons.push("deletes or truncates existing data");
  if (/alter\s+column[^\n]*type|set\s+not\s+null|drop\s+not\s+null/.test(lower)) reasons.push("changes existing column requirements or types");
  if (/alter\s+table[^\n]*add\s+constraint/.test(lower)) reasons.push("adds a constraint to an existing table");
  if (/create\s+index\s+on/.test(lower) && !/concurrently/.test(lower)) reasons.push("creates a potentially locking index");

  let policy = { risk: "routine", reviewRequired: false, reasons: [] };
  const policyPath = join(migrationsDirectory, "..", "..", "scripts", "migration-safety.json");
  const policies = JSON.parse(readFileSync(policyPath, "utf8"));
  policy = policies[migrationName] ?? policy;

  const uniqueReasons = [...new Set([...reasons, ...(policy.reasons ?? [])])];
  return {
    name: migrationName,
    risk: policy.risk === "high" || policy.reviewRequired || uniqueReasons.length > 0 ? "high" : "routine",
    reviewRequired: Boolean(policy.reviewRequired),
    reasons: uniqueReasons,
    stagingApproval: policy.stagingApproval ?? null,
  };
}

export function isMigrationApprovedForEnvironment(migration, environment, migrationsDirectory = "prisma/migrations") {
  if (environment !== "staging" || !migration.reviewRequired) return false;
  const approval = migration.stagingApproval;
  if (approval?.environment !== "staging" || !Array.isArray(approval.checksums)) return false;

  const repository = repositoryMigrationChecksums(migration.name, migrationsDirectory);
  if (!repository.found) return false;
  const expectedChecksums = [...new Set([repository.lf, repository.crlf])].sort();
  const approvedChecksums = [...approval.checksums].sort();
  return approvedChecksums.length === expectedChecksums.length
    && approvedChecksums.every((checksum, index) => checksum === expectedChecksums[index]);
}

export function verifyDatabaseIdentity(environment, databaseUrl, variables = process.env) {
  if (!databaseUrl) return { ok: false, reason: "DATABASE_URL is missing" };

  let parsed;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    return { ok: false, reason: "DATABASE_URL is not a valid URL" };
  }
  if (parsed.searchParams.has("host")) {
    return { ok: false, reason: "DATABASE_URL must not override its hostname" };
  }

  const databaseName = parsed.pathname.replace(/^\/+/, "").split(/[/?]/, 1)[0];
  if (!databaseName) return { ok: false, reason: "DATABASE_URL has no database name" };

  if (environment === "preview") {
    return {
      ok: true,
      databaseName,
      host: parsed.hostname,
    };
  }

  const prefix = environment === "staging" ? "STAGING" : "PRODUCTION";
  const required = [
    "RELEASE_DATABASE_PROJECT_ID",
    "RELEASE_DATABASE_ENDPOINT_ID",
    "RELEASE_DATABASE_BRANCH_ID",
    "RELEASE_DATABASE_NAME",
    "RELEASE_DATABASE_HOST",
  ];
  const missing = required.filter((name) => !variables[name]);
  if (missing.length) {
    return { ok: false, reason: `${prefix} database identity variables are missing: ${missing.join(", ")}` };
  }
  if (variables.RELEASE_DATABASE_NAME !== databaseName) {
    return { ok: false, reason: `${prefix} database name does not match the migration target` };
  }
  if (variables.RELEASE_DATABASE_HOST && variables.RELEASE_DATABASE_HOST !== parsed.hostname) {
    return { ok: false, reason: `${prefix} database host does not match the migration target` };
  }

  const host = parsed.hostname.toLowerCase();
  if (!host.includes(".") || !host.includes("neon")) {
    return { ok: false, reason: `${prefix} migration target is not a Neon host` };
  }
  if (host.includes("-pooler")) {
    return { ok: false, reason: `${prefix} migration target must use a direct non-pooled Neon endpoint` };
  }
  const expectedHost = variables.RELEASE_DATABASE_HOST.toLowerCase();
  const endpointId = variables.RELEASE_DATABASE_ENDPOINT_ID.toLowerCase();
  if (host !== expectedHost || !host.startsWith(`${endpointId}.`)) {
    return { ok: false, reason: `${prefix} database host does not match the configured endpoint` };
  }

  return { ok: true, databaseName, host: parsed.hostname };
}

export function missingRequiredImmutabilityTriggers(rows, requiredTriggers) {
  return requiredTriggers.filter((expected) => {
    const matches = rows.filter((row) => row.tgname === expected.name);
    return matches.length !== 1
      || !["O", "A"].includes(matches[0].tgenabled)
      || matches[0].table_name !== expected.tableName
      || matches[0].function_name !== expected.functionName;
  }).map((trigger) => trigger.name);
}
