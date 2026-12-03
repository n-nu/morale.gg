import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import pg from "pg";

const connectionString = process.env.MIGRATION_TEST_DATABASE_URL;
if (!connectionString) throw new Error("MIGRATION_TEST_DATABASE_URL is required");
const target = new URL(connectionString);
if (target.hostname !== "127.0.0.1" || !["/morale_gg_ci", "/morale_gg_ci18"].includes(target.pathname)) {
  throw new Error("Migration tests require a disposable loopback morale_gg_ci or morale_gg_ci18 database");
}

const migration = readFileSync(new URL("../prisma/migrations/20261202190000_reconcile_game_version_metadata/migration.sql", import.meta.url), "utf8");
assert.match(migration, /^BEGIN;\s/);
assert.match(migration, /COMMIT;\s*$/);
const body = migration.replace(/^BEGIN;\s*/, "").replace(/\s*COMMIT;\s*$/, "");

async function transaction(run) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query("BEGIN");
    await run(client);
  } finally {
    await client.query("ROLLBACK");
    await client.end();
  }
}

test("reconciles known old notes without changing timestamp values", async () => {
  await transaction(async (client) => {
    await client.query(`UPDATE "GameStatDefinition" SET "notes" = CASE "id"
      WHEN 'formation-enemies-routed' THEN 'First previously composite Routs observation.'
      WHEN 'formation-times-routed' THEN 'Second previously composite Routs observation.'
      END WHERE "id" IN ('formation-enemies-routed', 'formation-times-routed')`);
    await client.query(`ALTER TABLE "GameVersion" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP`);
    const before = await client.query(`SELECT "id", "updatedAt" FROM "GameVersion" ORDER BY "id"`);
    await client.query(body);
    const after = await client.query(`SELECT "id", "updatedAt" FROM "GameVersion" ORDER BY "id"`);
    assert.deepEqual(after.rows, before.rows);
    const notes = await client.query(`SELECT "notes" FROM "GameStatDefinition"
      WHERE "id" IN ('formation-enemies-routed', 'formation-times-routed') ORDER BY "id"`);
    assert.deepEqual(notes.rows.map((row) => row.notes), [
      "First Routs observation; others routed.",
      "Second Routs observation; self routed.",
    ]);
    const column = await client.query(`SELECT column_default FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'GameVersion' AND column_name = 'updatedAt'`);
    assert.equal(column.rows[0].column_default, null);
  });
});

test("rejects unexpected custom notes", async () => {
  await transaction(async (client) => {
    await client.query(`UPDATE "GameStatDefinition" SET "notes" = 'custom'
      WHERE "id" = 'formation-enemies-routed'`);
    await assert.rejects(client.query(body), /Unexpected Routs definitions or notes/);
  });
});
