import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { Client } from "pg";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

import {
  assertMinimalDemoSeedTarget,
  MINIMAL_DEMO_PLAYERS,
  MINIMAL_DEMO_SEED_IDS,
  seedMinimalDemoData,
} from "../../prisma/minimal-demo-seed";

const IDS = MINIMAL_DEMO_SEED_IDS;

test("minimal demo seed refuses Production and requires explicit Staging opt-in", () => {
  const local = "postgresql://morale_gg:secret@localhost:5432/morale_gg?schema=public";
  const hosted = "postgresql://role:secret@ep-demo.neon.example:5432/neondb";

  assert.deepEqual(assertMinimalDemoSeedTarget({ DATABASE_URL: local }), {
    target: "local",
    host: "localhost",
    databaseName: "morale_gg",
  });
  assert.equal(assertMinimalDemoSeedTarget({ DATABASE_URL: "postgresql://127.0.0.1:5432/db" }).target, "local");
  assert.equal(assertMinimalDemoSeedTarget({ DATABASE_URL: "postgresql://[::1]:5432/db" }).target, "local");

  for (const environment of [
    { NODE_ENV: "production", DATABASE_URL: local },
    { APP_ENV: "production", DATABASE_URL: local },
    { VERCEL_ENV: "production", DATABASE_URL: local },
    { NODE_ENV: " Production ", DATABASE_URL: local },
    { APP_ENV: "production", ALLOW_STAGING_DEMO_SEED: "true", DATABASE_URL: hosted },
  ]) {
    assert.throws(() => assertMinimalDemoSeedTarget(environment), /refuses to run against Production/i);
  }

  assert.throws(() => assertMinimalDemoSeedTarget({}), /DATABASE_URL is required/i);
  assert.throws(() => assertMinimalDemoSeedTarget({ DATABASE_URL: "mysql://localhost/db" }), /must use PostgreSQL/i);
  assert.throws(
    () => assertMinimalDemoSeedTarget({ DATABASE_URL: `${local}&host=db.example.com` }),
    /connection overrides/i,
  );

  // A hosted database is never seeded implicitly: both APP_ENV=staging and
  // the explicit opt-in flag are required together.
  assert.throws(() => assertMinimalDemoSeedTarget({ DATABASE_URL: hosted }), /requires both APP_ENV=staging/i);
  assert.throws(
    () => assertMinimalDemoSeedTarget({ DATABASE_URL: hosted, APP_ENV: "staging" }),
    /requires both APP_ENV=staging/i,
  );
  assert.throws(
    () => assertMinimalDemoSeedTarget({ DATABASE_URL: hosted, ALLOW_STAGING_DEMO_SEED: "true" }),
    /requires both APP_ENV=staging/i,
  );
  assert.deepEqual(
    assertMinimalDemoSeedTarget({ DATABASE_URL: hosted, APP_ENV: "staging", ALLOW_STAGING_DEMO_SEED: "true" }),
    { target: "staging", host: "ep-demo.neon.example", databaseName: "neondb" },
  );
});

test("minimal demo seed command is defined", () => {
  const packageJson = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8"));
  assert.match(packageJson.scripts["demo:seed:minimal"], /minimal-demo-seed\.ts/);
  assert.equal(typeof packageJson.scripts["test:demo-seed-minimal"], "string");
});

test("minimal demo seed is additive, idempotent, and respects domain invariants", async (t) => {
  const connectionString = process.env.DATABASE_URL;
  assert.ok(connectionString, "DATABASE_URL is required; persistence verification must not silently skip");

  const schema = `minimal_demo_seed_test_${randomUUID().replaceAll("-", "")}`;
  const client = new Client({ connectionString });
  await client.connect();
  let db: PrismaClient | null = null;

  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}"`);
    const migrationsUrl = new URL("../../prisma/migrations/", import.meta.url);
    const migrations = (await readdir(migrationsUrl, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    for (const migration of migrations) {
      await client.query(await readFile(new URL(`${migration}/migration.sql`, migrationsUrl), "utf8"));
    }
    for (const fn of [
      '"validate_commander_membership_consistency"()',
      '"validate_commander_membership_consistency_for_unit"(TEXT)',
      '"validate_unit_root_consistency"()',
      "prevent_final_audit_mutation()",
      "prevent_final_audit_child_mutation()",
    ]) {
      await client.query(`ALTER FUNCTION "${schema}".${fn} SET search_path TO "${schema}", public`);
    }

    // Scope generated queries, raw SQL, and trigger execution to the schema.
    db = new PrismaClient({
      adapter: new PrismaPg({ connectionString, options: `-c search_path=${schema}` }, { schema }),
    });

    const unrelatedUser = await db.user.create({
      data: { id: `unrelated-user-${schema}`, name: "Unrelated User", email: `unrelated-${schema}@example.test` },
    });
    const unrelatedPlayer = await db.player.create({
      data: { playerId: `unrelated-player-${schema}` },
      select: { id: true, playerId: true },
    });

    await t.test("first run creates the expected minimum dataset", async () => {
      const summary = await seedMinimalDemoData(db!);
      assert.deepEqual(summary.counts.nations, { created: 1, reused: 0 });
      assert.deepEqual(summary.counts.units, { created: 3, reused: 0 });
      assert.deepEqual(summary.counts.players, { created: 10, reused: 0 });
      assert.deepEqual(summary.counts.unitMemberships, { created: 11, reused: 0 });
      assert.deepEqual(summary.counts.events, { created: 1, reused: 0 });
      assert.deepEqual(summary.counts.eventParticipations, { created: 2, reused: 0 });
      assert.deepEqual(summary.counts.atomicEventUnits, { created: 2, reused: 0 });
      assert.deepEqual(summary.counts.commandGroups, { created: 2, reused: 0 });
      assert.deepEqual(summary.counts.audits, { created: 2, reused: 0 });
      assert.deepEqual(summary.counts.eventResults, { created: 1, reused: 0 });
      assert.equal(summary.managerAssigned, false);
    });

    const countEverything = async () => ({
      users: await db!.user.count(),
      rootUnits: await db!.rootUnit.count(),
      units: await db!.unit.count(),
      players: await db!.player.count(),
      memberships: await db!.unitMembership.count(),
      authorized: await db!.authorizedUserMembership.count(),
      grants: await db!.permissionGrant.count(),
      events: await db!.event.count(),
      participations: await db!.eventParticipation.count(),
      atomics: await db!.atomicEventUnit.count(),
      groups: await db!.eventCommandGroup.count(),
      groupLinks: await db!.eventCommandGroupAtomicUnit.count(),
      audits: await db!.audit.count(),
      auditResults: await db!.auditPlayerResult.count(),
      auditRoles: await db!.auditRoleAssignment.count(),
      results: await db!.eventResult.count(),
      accounts: await db!.account.count(),
      sessions: await db!.session.count(),
    });

    const afterFirstRun = await countEverything();

    await t.test("second run reuses every record without duplication", async () => {
      const summary = await seedMinimalDemoData(db!);
      for (const [kind, entry] of Object.entries(summary.counts)) {
        assert.equal(entry.created, 0, `second run must not create ${kind}`);
        assert.ok(entry.reused > 0, `second run must report reused ${kind}`);
      }
      assert.deepEqual(await countEverything(), afterFirstRun);
    });

    await t.test("unrelated records are preserved untouched", async () => {
      const user = await db!.user.findUnique({ where: { id: unrelatedUser.id } });
      assert.deepEqual(user, unrelatedUser);
      const player = await db!.player.findUnique({ where: { playerId: unrelatedPlayer.playerId }, select: { id: true, playerId: true } });
      assert.deepEqual(player, unrelatedPlayer);
    });

    await t.test("the demo Nation hierarchy is valid", async () => {
      const designation = await db!.rootUnit.findUnique({ where: { unitId: IDS.nationUnitId } });
      assert.ok(designation, "the demo Nation must be a designated RootUnit");
      const units = await db!.unit.findMany({
        where: { rootUnitId: IDS.nationUnitId },
        select: { id: true, parentId: true, commanderUserId: true },
        orderBy: { id: "asc" },
      });
      assert.deepEqual(
        units.map(({ id, parentId }) => ({ id, parentId })),
        [
          { id: IDS.alphaUnitId, parentId: IDS.regimentUnitId },
          { id: IDS.bravoUnitId, parentId: IDS.regimentUnitId },
          { id: IDS.nationUnitId, parentId: null },
          { id: IDS.regimentUnitId, parentId: IDS.nationUnitId },
        ],
      );
      assert.ok(units.every(({ commanderUserId }) => commanderUserId === IDS.commanderUserId));
    });

    await t.test("memberships and history are valid", async () => {
      const active = await db!.unitMembership.findMany({
        where: { unitId: { in: [IDS.alphaUnitId, IDS.bravoUnitId] }, endedAt: null },
        select: { playerId: true, unitId: true },
      });
      assert.equal(active.length, MINIMAL_DEMO_PLAYERS.length);
      const falcon = await db!.player.findUniqueOrThrow({ where: { playerId: "DemoFalcon" }, select: { id: true } });
      const history = await db!.unitMembership.findMany({
        where: { playerId: falcon.id },
        orderBy: { startedAt: "asc" },
        select: { unitId: true, endedAt: true },
      });
      assert.equal(history.length, 2);
      assert.equal(history[0].unitId, IDS.bravoUnitId);
      assert.notEqual(history[0].endedAt, null);
      assert.equal(history[1].unitId, IDS.alphaUnitId);
      assert.equal(history[1].endedAt, null);
    });

    await t.test("Event participation and battle structure are valid", async () => {
      const participations = await db!.eventParticipation.findMany({
        where: { eventId: IDS.eventId },
        select: { unitId: true, status: true, atomicUnits: { select: { id: true, side: true, isMandatory: true } } },
        orderBy: { unitId: "asc" },
      });
      assert.deepEqual(
        participations.map(({ unitId, status, atomicUnits }) => ({
          unitId,
          status,
          atomics: atomicUnits.map(({ id, side, isMandatory }) => ({ id, side, isMandatory })),
        })),
        [
          { unitId: IDS.alphaUnitId, status: "APPROVED", atomics: [{ id: IDS.alphaAtomicId, side: "ATTACKER", isMandatory: true }] },
          { unitId: IDS.bravoUnitId, status: "APPROVED", atomics: [{ id: IDS.bravoAtomicId, side: "DEFENDER", isMandatory: true }] },
        ],
      );
      const groups = await db!.eventCommandGroup.findMany({
        where: { eventId: IDS.eventId },
        select: { id: true, side: true, atomicUnitMemberships: { select: { atomicEventUnitId: true } } },
        orderBy: { id: "asc" },
      });
      assert.deepEqual(
        groups.map(({ id, side, atomicUnitMemberships }) => ({
          id,
          side,
          atomics: atomicUnitMemberships.map(({ atomicEventUnitId }) => atomicEventUnitId),
        })),
        [
          { id: IDS.attackerGroupId, side: "ATTACKER", atomics: [IDS.alphaAtomicId] },
          { id: IDS.defenderGroupId, side: "DEFENDER", atomics: [IDS.bravoAtomicId] },
        ],
      );
    });

    await t.test("Audits are finalized, immutable, and feed statistics", async () => {
      const audits = await db!.audit.findMany({
        where: { atomicEventUnitId: { in: [IDS.alphaAtomicId, IDS.bravoAtomicId] } },
        select: {
          id: true,
          lifecycle: true,
          submittedAt: true,
          tickets: true,
          playerResults: { select: { kills: true, deaths: true, assists: true } },
          roles: { select: { role: true } },
        },
        orderBy: { id: "asc" },
      });
      assert.equal(audits.length, 2);
      for (const audit of audits) {
        assert.equal(audit.lifecycle, "FINAL");
        assert.notEqual(audit.submittedAt, null);
        assert.ok((audit.tickets ?? 0) > 0);
        assert.equal(audit.playerResults.length, 5);
        assert.ok(audit.playerResults.every(({ kills, deaths, assists }) =>
          kills >= 3 && kills <= 14 && deaths >= 2 && deaths <= 10 && assists >= 0 && assists <= 6));
        assert.deepEqual(audit.roles.map(({ role }) => role).sort(), ["COMMANDER", "FLAG_BEARER"]);
      }
      await assert.rejects(
        db!.audit.update({ where: { id: IDS.alphaAuditId }, data: { tickets: 1 } }),
        /immutable/i,
      );

      // The query-derived statistics source: finalized Audit observations for
      // an Event inside the recent statistics windows.
      const event = await db!.event.findUniqueOrThrow({ where: { id: IDS.eventId }, select: { scheduledAt: true } });
      assert.ok(event.scheduledAt.getTime() > Date.now() - 14 * 24 * 60 * 60 * 1000);
      const observations = await db!.auditPlayerResult.findMany({
        where: { audit: { lifecycle: "FINAL", atomicEventUnit: { eventParticipation: { eventId: IDS.eventId } } } },
        select: { kills: true, player: { select: { playerId: true } } },
      });
      assert.equal(observations.length, MINIMAL_DEMO_PLAYERS.length);
      const observedIds = new Set(observations.map(({ player }) => player.playerId));
      assert.ok(MINIMAL_DEMO_PLAYERS.every(({ playerId }) => observedIds.has(playerId)));
      const effective = await db!.eventResult.findFirst({ where: { eventId: IDS.eventId, status: "EFFECTIVE" }, select: { value: true } });
      assert.equal(effective?.value, "ATTACKER_WIN");
    });

    await t.test("manager assignment requires a real User and stays scoped to the demo Nation", async () => {
      await assert.rejects(
        seedMinimalDemoData(db!, { managerUserId: "missing-user" }),
        /does not match an existing User/i,
      );

      const summary = await seedMinimalDemoData(db!, { managerUserId: unrelatedUser.id });
      assert.equal(summary.managerAssigned, true);
      const membership = await db!.authorizedUserMembership.findFirstOrThrow({
        where: { userId: unrelatedUser.id, unitId: IDS.nationUnitId, endedAt: null },
        select: { id: true, authorityLevel: true, grants: { select: { permission: true } } },
      });
      assert.equal(membership.authorityLevel, 1);
      assert.equal(membership.grants.length, 8);

      // Re-running with the same manager must not duplicate authority.
      await seedMinimalDemoData(db!, { managerUserId: unrelatedUser.id });
      assert.equal(
        await db!.authorizedUserMembership.count({ where: { userId: unrelatedUser.id, unitId: IDS.nationUnitId, endedAt: null } }),
        1,
      );
      assert.equal(await db!.permissionGrant.count({ where: { membership: { userId: unrelatedUser.id } } }), 8);

      // All seeded authority stays inside the demo Nation; no Auth.js
      // artifacts or website-admin style records are created.
      const demoUnits = [IDS.nationUnitId, IDS.regimentUnitId, IDS.alphaUnitId, IDS.bravoUnitId];
      const outside = await db!.authorizedUserMembership.count({ where: { unitId: { notIn: demoUnits } } });
      assert.equal(outside, 0);
      assert.equal(await db!.account.count(), 0);
      assert.equal(await db!.session.count(), 0);
    });
  } finally {
    await db?.$disconnect();
    await client.query(`DROP SCHEMA "${schema}" CASCADE`);
    await client.end();
  }
});
