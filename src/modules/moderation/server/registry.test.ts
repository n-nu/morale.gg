import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Client } from "pg";

import type { CommunityAuthority } from "@/modules/community-administration/server/authorization";
import { enrollModeratedPlayer, lockModerationPlayer, moderationRegistry } from "./registry";

test("moderation registry migration and persistent lifecycle", async (t) => {
  const connectionString = process.env.DATABASE_URL;
  assert.ok(connectionString, "DATABASE_URL is required.");
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(new URL(connectionString).hostname),
    "Registry persistence tests must use local PostgreSQL.");
  const schema = `moderation_registry_${randomUUID().replaceAll("-", "")}`;
  const client = new Client({ connectionString });
  await client.connect();
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }, { schema }) });
  const migrationsUrl = new URL("../../../../prisma/migrations/", import.meta.url);
  const migrations = (await readdir(migrationsUrl, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  const registryMigration = "20261202033000_moderation_registry";
  const registrySql = await readFile(new URL(`${registryMigration}/migration.sql`, migrationsUrl), "utf8");
  let authority: CommunityAuthority | null = { kind: "developer", userId: "developer" };
  const registry = moderationRegistry({ db, schema, getAuthority: async () => authority });
  const historicalAt = new Date("2026-10-01T00:00:00Z");
  const past = new Date("2026-10-02T00:00:00Z");
  const fixtureIds = ["ordinary", "removed", "expired", "notes", "restored", "history"];

  async function snapshot() {
    const tables = ["Player", "Event", "PlayerBlacklist", "PlayerModerationNote", "PlayerEventInvalidation", "CommunityModerationAction"];
    const result: Record<string, unknown> = {};
    for (const table of tables) {
      result[table] = (await client.query(`SELECT * FROM "${table}" ORDER BY "id"`)).rows;
    }
    return result;
  }

  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}"`);
    for (const migration of migrations.filter((name) => name < registryMigration)) {
      await client.query(await readFile(new URL(`${migration}/migration.sql`, migrationsUrl), "utf8"));
    }
    await db.user.createMany({ data: [
      { id: "developer" }, { id: "community-0" }, { id: "community-7" }, { id: "ordinary-user" },
    ] });
    await db.communityAdministratorAssignment.createMany({ data: [
      { userId: "community-0", rank: 0, appointedByUserId: "developer" },
      { userId: "community-7", rank: 7, appointedByUserId: "developer" },
    ] });
    await db.player.createMany({ data: fixtureIds.map((id) => ({
      id, playerId: `roblox-${id}`, robloxUsername: `Player_${id}`,
    })) });
    await db.event.create({ data: {
      id: "event", name: "Historical Event", eventType: "Battle",
      scheduledAt: new Date("2026-10-01T12:00:00Z"), ownerUserId: "developer",
    } });
    await db.playerBlacklist.createMany({ data: [
      { playerId: "removed", classification: "CHEATING", reason: "Private", actorUserId: "developer",
        createdAt: historicalAt, effectiveAt: historicalAt, removedAt: past },
      { playerId: "expired", classification: "OTHER", reason: "Private", actorUserId: "developer",
        createdAt: historicalAt, effectiveAt: historicalAt, expiresAt: past },
    ] });
    await db.playerModerationNote.create({ data: {
      playerId: "notes", revision: 1, content: "", actorUserId: "community-7", createdAt: historicalAt,
    } });
    await db.playerEventInvalidation.create({ data: {
      playerId: "restored", eventId: "event", reason: "Private", actorUserId: "developer",
      createdAt: historicalAt, invalidatedAt: historicalAt, restoredAt: past,
    } });
    await db.communityModerationAction.create({ data: {
      playerId: "history", actorUserId: "community-0", actorAuthority: "COMMUNITY_ADMINISTRATOR",
      actorRank: 0, actionType: "PLAYER_NOTES_CLEARED", reason: "Private", createdAt: historicalAt,
    } });
    const beforeMigration = await snapshot();
    await t.test("populated migration includes all prior moderation without rewriting source or history", async () => {
      await client.query(registrySql);
      assert.deepEqual(await snapshot(), beforeMigration);
      const entries = await db.playerModerationRegistryEntry.findMany({ orderBy: { playerId: "asc" } });
      assert.deepEqual(entries.map((entry) => entry.playerId), ["expired", "history", "notes", "removed", "restored"]);
      assert.ok(entries.every((entry) => entry.addedAt.getTime() === historicalAt.getTime() && !entry.archivedAt));
      assert.equal(entries.find((entry) => entry.playerId === "notes")?.addedByUserId, "community-7");
    });

    await t.test("clean migration chain yields an empty registry", async () => {
      const cleanSchema = `${schema}_clean`;
      await client.query(`CREATE SCHEMA "${cleanSchema}"`);
      try {
        await client.query(`SET search_path TO "${cleanSchema}"`);
        for (const migration of migrations) {
          await client.query(await readFile(new URL(`${migration}/migration.sql`, migrationsUrl), "utf8"));
        }
        assert.equal((await client.query('SELECT count(*)::int AS count FROM "PlayerModerationRegistryEntry"')).rows[0].count, 0);
      } finally {
        await client.query(`SET search_path TO "${schema}"`);
        await client.query(`DROP SCHEMA "${cleanSchema}" CASCADE`);
      }
    });

    await t.test("unregistered Players are excluded from default list and search", async () => {
      assert.equal((await registry.list({ query: "ordinary" })).total, 0);
      assert.equal((await registry.searchPlayers("ordinary"))[0]?.id, "ordinary");
      assert.deepEqual(await registry.searchPlayers("  "), []);
      assert.equal((await registry.list()).total, 5);
    });
    await t.test("add records stable identity and actor without affecting moderation or public Player data", async () => {
      const before = await snapshot();
      const entry = await registry.add("ordinary");
      const after = await snapshot();
      for (const table of ["Player", "Event", "PlayerBlacklist", "PlayerModerationNote", "PlayerEventInvalidation"]) {
        assert.deepEqual(after[table], before[table]);
      }
      assert.equal(entry.playerId, "ordinary");
      assert.equal(entry.addedByUserId, "developer");
      assert.equal(entry.archivedAt, null);
      const action = await db.communityModerationAction.findFirstOrThrow({ where: { playerId: "ordinary" } });
      assert.equal(action.actionType, "PLAYER_REGISTRY_ADDED");
      assert.equal(action.actorAuthority, "DEVELOPER");
      await assert.rejects(registry.add("ordinary"), /already in/);
      assert.equal(await db.communityModerationAction.count({ where: { playerId: "ordinary" } }), 1);
    });
    await t.test("registry search uses current usernames and supports Roblox IDs", async () => {
      await db.player.update({ where: { id: "ordinary" }, data: { robloxUsername: "RenamedPlayer" } });
      assert.equal((await registry.list({ query: "RenamedPlayer" })).players[0]?.id, "ordinary");
      assert.equal((await registry.list({ query: "roblox-ordinary" })).total, 1);
    });
    await t.test("all Community ranks can archive and reverse each other's registry decisions", async () => {
      const before = await snapshot();
      authority = { kind: "community", userId: "community-7", rank: 7 };
      await registry.archive("notes");
      assert.equal((await registry.list({ query: "notes" })).total, 0);
      assert.equal((await registry.list({ query: "notes", archived: true })).total, 1);
      await assert.rejects(registry.add("notes"), /archived/);
      authority = { kind: "community", userId: "community-0", rank: 0 };
      await registry.restore("notes");
      authority = { kind: "developer", userId: "developer" };
      await registry.archive("notes");
      authority = { kind: "community", userId: "community-7", rank: 7 };
      await registry.restore("notes");
      const after = await snapshot();
      for (const table of ["Player", "Event", "PlayerBlacklist", "PlayerModerationNote", "PlayerEventInvalidation"]) {
        assert.deepEqual(after[table], before[table]);
      }
      const actions = await db.communityModerationAction.findMany({ where: { playerId: "notes" }, orderBy: { createdAt: "asc" } });
      assert.deepEqual(actions.map((action) => [action.actorAuthority, action.actorRank]),
        [["COMMUNITY_ADMINISTRATOR", 7], ["COMMUNITY_ADMINISTRATOR", 0], ["DEVELOPER", null], ["COMMUNITY_ADMINISTRATOR", 7]]);
      assert.deepEqual((await client.query('SELECT * FROM "CommunityModerationAction" WHERE "playerId" = $1', ["history"])).rows,
        beforeMigration.CommunityModerationAction);
    });
    await t.test("blacklist and invalidation filters run before pagination; active blacklist blocks archiving", async () => {
      await db.playerBlacklist.create({ data: {
        playerId: "ordinary", classification: "CHEATING", actorUserId: "developer", reason: "Private",
      } });
      await db.playerEventInvalidation.update({
        where: { playerId_eventId: { playerId: "restored", eventId: "event" } }, data: { restoredAt: null },
      });
      assert.deepEqual((await registry.list({ status: "active" })).players.map((player) => player.id), ["ordinary"]);
      assert.equal((await registry.list({ status: "inactive" })).total, 5);
      assert.equal((await registry.list({ classification: "OTHER" })).total, 0);
      assert.deepEqual((await registry.list({ status: "invalidated" })).players.map((player) => player.id), ["restored"]);
      const invalidation = await db.playerEventInvalidation.findUniqueOrThrow({
        where: { playerId_eventId: { playerId: "restored", eventId: "event" } },
      });
      await registry.archive("restored");
      assert.equal((await registry.list({ archived: true, status: "invalidated" })).players[0]?.id, "restored");
      assert.deepEqual(await db.playerEventInvalidation.findUniqueOrThrow({
        where: { playerId_eventId: { playerId: "restored", eventId: "event" } },
      }), invalidation);
      await registry.restore("restored");
      await assert.rejects(registry.archive("ordinary"), /blacklisted Players cannot/);
      assert.equal((await db.playerModerationRegistryEntry.findUniqueOrThrow({ where: { playerId: "ordinary" } })).archivedAt, null);
    });
    await t.test("expiration and restoration leave registry membership intact and permit non-destructive archive", async () => {
      await db.playerBlacklist.updateMany({ where: { playerId: "ordinary" }, data: { expiresAt: past } });
      await db.playerEventInvalidation.updateMany({ where: { playerId: "restored" }, data: { restoredAt: new Date() } });
      await registry.archive("ordinary");
      assert.equal((await registry.list({ archived: true, query: "RenamedPlayer" })).total, 1);
      assert.equal(await db.playerBlacklist.count({ where: { playerId: "ordinary" } }), 1);
      assert.equal(await db.playerModerationRegistryEntry.count(), 6);
      await registry.restore("ordinary");
    });
    await t.test("simultaneous duplicate additions produce exactly one entry and action", async () => {
      await db.player.create({ data: { id: "concurrent", playerId: "roblox-concurrent" } });
      const results = await Promise.allSettled([registry.add("concurrent"), registry.add("concurrent")]);
      assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
      assert.equal(await db.communityModerationAction.count({ where: { playerId: "concurrent" } }), 1);
    });
    await t.test("a concurrent blacklist writer holds the archive lock until eligibility is committed", async () => {
      let release!: () => void;
      let locked!: () => void;
      const lockReady = new Promise<void>((resolve) => { locked = resolve; });
      const releaseLock = new Promise<void>((resolve) => { release = resolve; });
      const writer = db.$transaction(async (tx) => {
        await lockModerationPlayer(tx, "concurrent", schema);
        locked();
        await releaseLock;
        await enrollModeratedPlayer(tx, "concurrent", { kind: "developer", userId: "developer" }, true);
        await tx.playerBlacklist.create({ data: {
          playerId: "concurrent", classification: "OTHER", actorUserId: "developer", reason: "Concurrent",
        } });
      });
      await lockReady;
      const archive = registry.archive("concurrent");
      release();
      await writer;
      await assert.rejects(archive, /blacklisted Players cannot/);
    });
    await t.test("moderation blacklisting reactivates an archived entry without losing enrollment provenance", async () => {
      const before = await db.playerModerationRegistryEntry.findUniqueOrThrow({ where: { playerId: "notes" } });
      await registry.archive("notes");
      await db.$transaction(async (tx) => {
        await lockModerationPlayer(tx, "notes", schema);
        await enrollModeratedPlayer(tx, "notes", { kind: "developer", userId: "developer" }, true);
      });
      const after = await db.playerModerationRegistryEntry.findUniqueOrThrow({ where: { playerId: "notes" } });
      assert.equal(after.archivedAt, null);
      assert.equal(after.addedAt.getTime(), before.addedAt.getTime());
      assert.equal(after.addedByUserId, before.addedByUserId);
    });
    await t.test("membership and status predicates are applied before bounded registry pagination", async () => {
      await db.player.createMany({ data: Array.from({ length: 35 }, (_, index) => ({
        id: `page-${index}`, playerId: `page-roblox-${index}`, robloxUsername: `A_Page_${index}`,
      })) });
      await db.playerModerationRegistryEntry.createMany({ data: Array.from({ length: 35 }, (_, index) => ({
        playerId: `page-${index}`, addedByUserId: "developer",
      })) });
      assert.equal((await registry.list()).players.length, 30);
      assert.equal((await registry.list({ page: 2 })).players.length, 12);
      const active = await registry.list({ status: "active" });
      assert.equal(active.total, 1);
      assert.equal(active.players[0]?.id, "concurrent");
      assert.equal((await registry.list({ query: "roblox-restored" })).players[0]?.id, "restored");
    });
    await t.test("anonymous, ordinary/manager identities and revoked administrators cannot manage membership", async () => {
      authority = null;
      await assert.rejects(registry.list(), /authority is required/);
      await assert.rejects(registry.searchPlayers("ordinary"), /authority is required/);
      for (const operation of [registry.add, registry.archive, registry.restore]) {
        await assert.rejects(operation("ordinary"), /authority is required/);
      }
      authority = { kind: "community", userId: "ordinary-user", rank: 0 };
      await assert.rejects(registry.archive("ordinary"), /authority is required/);
      await db.communityAdministratorAssignment.updateMany({ where: { userId: "community-7" }, data: { revokedAt: new Date() } });
      authority = { kind: "community", userId: "community-7", rank: 7 };
      await assert.rejects(registry.archive("ordinary"), /authority is required/);
    });
  } finally {
    await db.$disconnect();
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await client.end();
  }
});
