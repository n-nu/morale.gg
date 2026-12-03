import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { Client } from "pg";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

import {
  isStagingMaintenanceEnabled,
  runExclusiveMaintenance,
  StagingMaintenanceBusyError,
  WIPE_CONFIRMATION_PHRASE,
  wipeStagingDomainData,
} from "@/lib/staging-maintenance";
import {
  MINIMAL_DEMO_PLAYERS,
  MINIMAL_DEMO_SEED_IDS,
  seedMinimalDemoData,
} from "../../prisma/minimal-demo-seed";

const IDS = MINIMAL_DEMO_SEED_IDS;

test("staging maintenance requires the explicit APP_ENV=staging marker", () => {
  // Enabled only with the authoritative Staging marker.
  assert.equal(isStagingMaintenanceEnabled({ APP_ENV: "staging" }), true);
  assert.equal(isStagingMaintenanceEnabled({ APP_ENV: " staging ", STAGING_ACCESS_ENABLED: "true" }), true);

  // Production markers always win, even with Staging markers present.
  assert.equal(isStagingMaintenanceEnabled({ APP_ENV: "production" }), false);
  assert.equal(isStagingMaintenanceEnabled({ APP_ENV: "staging", VERCEL_ENV: "production" }), false);
  assert.equal(isStagingMaintenanceEnabled({ VERCEL_ENV: "production", STAGING_ACCESS_ENABLED: "true" }), false);

  // The gateway flag alone must never authorize destructive maintenance.
  assert.equal(isStagingMaintenanceEnabled({ STAGING_ACCESS_ENABLED: "true" }), false);

  // Local, preview, and unset environments stay disabled.
  assert.equal(isStagingMaintenanceEnabled({}), false);
  assert.equal(isStagingMaintenanceEnabled({ VERCEL_ENV: "preview" }), false);
  assert.equal(isStagingMaintenanceEnabled({ APP_ENV: "development" }), false);

  assert.equal(WIPE_CONFIRMATION_PHRASE, "WIPE STAGING");
});

test("concurrent maintenance operations are rejected while one is running", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const first = runExclusiveMaintenance(async () => { await gate; return "first"; });
  await assert.rejects(
    runExclusiveMaintenance(async () => "second"),
    StagingMaintenanceBusyError,
  );
  release();
  assert.equal(await first, "first");
  // The lock is released after completion.
  assert.equal(await runExclusiveMaintenance(async () => "third"), "third");
});

test("the Staging wipe removes domain data, preserves auth and gateway records, and the reseed restores the demo world", async (t) => {
  const connectionString = process.env.DATABASE_URL;
  assert.ok(connectionString, "DATABASE_URL is required; destructive verification must not silently skip");

  const schema = `staging_maintenance_test_${randomUUID().replaceAll("-", "")}`;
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

    // Stand-in for Prisma's migration history: the wipe must never touch it.
    await client.query(
      `CREATE TABLE "${schema}"."_prisma_migrations" ("id" TEXT PRIMARY KEY, "migration_name" TEXT NOT NULL)`,
    );
    await client.query(
      `INSERT INTO "${schema}"."_prisma_migrations" ("id", "migration_name") VALUES ('m1', 'baseline')`,
    );

    // Scope generated queries, raw SQL, and trigger execution to the schema.
    db = new PrismaClient({
      adapter: new PrismaPg({ connectionString, options: `-c search_path=${schema}` }, { schema }),
    });

    // Website-admin Auth.js identity with everything needed to sign in again.
    const admin = await db.user.create({
      data: { id: "qa-website-admin", name: "QA Website Admin", email: "qa-admin@example.test" },
    });
    await db.account.create({
      data: { userId: admin.id, type: "oidc", provider: "google", providerAccountId: "qa-admin-google" },
    });
    await db.session.create({
      data: { sessionToken: "qa-admin-session-token", userId: admin.id, expires: new Date(Date.now() + 86_400_000) },
    });
    await db.verificationToken.create({
      data: { identifier: "qa-admin@example.test", token: "qa-verification", expires: new Date(Date.now() + 86_400_000) },
    });

    // Staging gateway infrastructure: a TA access code and an active session.
    const grant = await db.stagingAccessGrant.create({
      data: {
        codeHash: "qa-grant-code-hash",
        label: "TA access",
        expiresAt: new Date(Date.now() + 7 * 86_400_000),
        maxRedemptions: null,
        createdByUserId: admin.id,
      },
    });
    await db.stagingAccessSession.create({
      data: {
        grantId: grant.id,
        sessionTokenHash: "qa-staging-session-hash",
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    const gatewaySettings = await db.stagingAccessSettings.create({
      data: { enabled: false, updatedByUserId: admin.id },
    });

    // Synthetic domain world: the existing minimal demo seed plus catalog and
    // delegation records the seed does not create, to exercise every wipe path.
    await seedMinimalDemoData(db);
    await db.rankDefinition.create({
      data: { id: "qa-rank", rootUnitId: IDS.nationUnitId, name: "QA Private" },
    });
    const playerAward = await db.awardDefinition.create({
      data: { id: "qa-award-player", rootUnitId: IDS.nationUnitId, category: "PLAYER", name: "QA Valor" },
    });
    const unitAward = await db.awardDefinition.create({
      data: { id: "qa-award-unit", rootUnitId: IDS.nationUnitId, category: "UNIT", name: "QA Banner" },
    });
    await db.playerAwardGrant.create({ data: { awardId: playerAward.id, playerId: "DemoFalcon" } });
    await db.unitAwardGrant.create({ data: { awardId: unitAward.id, unitId: IDS.alphaUnitId } });
    await db.permissionGrant.create({
      data: {
        id: "qa-delegated-grant",
        authorizedUserMembershipId: `demo-seed-auth-${IDS.nationUnitId}`,
        permission: "MANAGE_ROSTER",
        scope: "SELF",
        delegatedFromGrantId: "demo-seed-grant-root-manage_roster",
        createdByUserId: IDS.commanderUserId,
      },
    });
    await db.eventResult.create({
      data: {
        id: "qa-superseding-result",
        eventId: IDS.eventId,
        value: "DRAW",
        status: "PENDING",
        proposedByUserId: IDS.commanderUserId,
        supersedesId: IDS.eventResultId,
      },
    });

    await t.test("the wipe removes all domain data transactionally and reports counts", async () => {
      const summary = await wipeStagingDomainData(db!);
      assert.deepEqual(summary.removed, {
        auditPlayerResults: 10,
        auditRoleAssignments: 4,
        audits: 2,
        eventCommandGroupAssignments: 2,
        eventCommandGroups: 2,
        eventResults: 2,
        eventAuthorizedUsers: 0,
        atomicEventUnits: 2,
        eventParticipations: 2,
        events: 1,
        unitMemberships: 11,
        permissionGrants: 9,
        authorizedUserMemberships: 4,
        rankDefinitions: 1,
        playerAwardGrants: 1,
        unitAwardGrants: 1,
        awardDefinitions: 2,
        players: 10,
        units: 4,
        rootUnits: 1,
      });
      assert.deepEqual(summary.preserved, {
        users: 2,
        accounts: 1,
        sessions: 1,
        verificationTokens: 1,
        stagingAccessGrants: 1,
        stagingAccessSessions: 1,
      });

      for (const [name, count] of Object.entries({
        unit: await db!.unit.count(),
        rootUnit: await db!.rootUnit.count(),
        player: await db!.player.count(),
        event: await db!.event.count(),
        audit: await db!.audit.count(),
        unitMembership: await db!.unitMembership.count(),
        authorizedUserMembership: await db!.authorizedUserMembership.count(),
        permissionGrant: await db!.permissionGrant.count(),
        rankDefinition: await db!.rankDefinition.count(),
        awardDefinition: await db!.awardDefinition.count(),
      })) {
        assert.equal(count, 0, `${name} rows must be removed by the wipe`);
      }
    });

    await t.test("auth, gateway, and migration infrastructure survive the wipe", async () => {
      // The website admin can still sign in: User, Account, and Session rows
      // required by Auth.js all survive.
      assert.deepEqual(await db!.user.findUnique({ where: { id: admin.id } }), admin);
      assert.equal(await db!.account.count({ where: { userId: admin.id } }), 1);
      assert.equal(
        await db!.session.count({ where: { sessionToken: "qa-admin-session-token" } }),
        1,
      );
      assert.equal(await db!.verificationToken.count(), 1);

      // The TA access code does not disappear merely because content was wiped.
      const survivingGrant = await db!.stagingAccessGrant.findUnique({
        where: { id: grant.id },
        include: { sessions: true },
      });
      assert.ok(survivingGrant);
      assert.equal(survivingGrant.revokedAt, null);
      assert.equal(survivingGrant.sessions.length, 1);
      assert.deepEqual(
        await db!.stagingAccessSettings.findUnique({ where: { id: gatewaySettings.id } }),
        gatewaySettings,
      );

      const migrationsRows = await client.query(`SELECT "migration_name" FROM "${schema}"."_prisma_migrations"`);
      assert.deepEqual(migrationsRows.rows, [{ migration_name: "baseline" }]);
    });

    await t.test("a duplicate wipe is safe and removes nothing", async () => {
      const summary = await wipeStagingDomainData(db!);
      assert.ok(Object.values(summary.removed).every((count) => count === 0));
      assert.equal(summary.preserved.users, 2);
      assert.equal(summary.preserved.stagingAccessGrants, 1);
    });

    await t.test("the existing minimal demo seed restores the demo world after a wipe", async () => {
      const summary = await seedMinimalDemoData(db!);
      assert.deepEqual(summary.counts.nations, { created: 1, reused: 0 });
      assert.deepEqual(summary.counts.units, { created: 3, reused: 0 });
      assert.deepEqual(summary.counts.players, { created: 10, reused: 0 });
      assert.deepEqual(summary.counts.unitMemberships, { created: 11, reused: 0 });
      assert.deepEqual(summary.counts.events, { created: 1, reused: 0 });
      assert.deepEqual(summary.counts.audits, { created: 2, reused: 0 });
      assert.deepEqual(summary.counts.eventResults, { created: 1, reused: 0 });

      // Statistics inputs are back: finalized Audit observations for the Event.
      const observations = await db!.auditPlayerResult.count({
        where: { audit: { lifecycle: "FINAL", atomicEventUnit: { eventParticipation: { eventId: IDS.eventId } } } },
      });
      assert.equal(observations, MINIMAL_DEMO_PLAYERS.length);
    });

    await t.test("reseeding again after a reseed does not duplicate records", async () => {
      const summary = await seedMinimalDemoData(db!);
      for (const [kind, entry] of Object.entries(summary.counts)) {
        assert.equal(entry.created, 0, `repeat reseed must not create ${kind}`);
      }
      assert.equal(await db!.player.count(), MINIMAL_DEMO_PLAYERS.length);
      assert.equal(await db!.rootUnit.count(), 1);
      assert.equal(await db!.event.count(), 1);
    });
  } finally {
    await db?.$disconnect();
    await client.query(`DROP SCHEMA "${schema}" CASCADE`);
    await client.end();
  }
});
