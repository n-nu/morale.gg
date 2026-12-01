import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { Client } from "pg";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

import { listRootNations, ROOT_NATION_COMMANDER_GRANTS, rootNationWorkflows } from "./root-nations";

test("Root Nation bootstrap enforces website-admin authority and hierarchy invariants", async (t) => {
  const connectionString = process.env.DATABASE_URL;
  assert.ok(connectionString, "DATABASE_URL is required; persistence verification must not silently skip");

  const schema = `root_nations_test_${randomUUID().replaceAll("-", "")}`;
  const client = new Client({ connectionString });
  await client.connect();
  let db: PrismaClient | null = null;
  const previousAdminIds = process.env.WEBSITE_ADMIN_USER_IDS;

  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}"`);
    const migrationsUrl = new URL("../../../../prisma/migrations/", import.meta.url);
    const migrations = (await readdir(migrationsUrl, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    for (const migration of migrations) {
      const sql = await readFile(new URL(`${migration}/migration.sql`, migrationsUrl), "utf8");
      await client.query(sql);
    }
    await client.query(`ALTER FUNCTION "${schema}"."validate_commander_membership_consistency"() SET search_path TO "${schema}", public`);
    await client.query(`ALTER FUNCTION "${schema}"."validate_commander_membership_consistency_for_unit"(TEXT) SET search_path TO "${schema}", public`);
    await client.query(`ALTER FUNCTION "${schema}"."validate_unit_root_consistency"() SET search_path TO "${schema}", public`);

    db = new PrismaClient({ adapter: new PrismaPg({ connectionString }, { schema }) });
    await db.user.createMany({
      data: [
        { id: "site-admin", name: "Site Admin", email: "site-admin@example.test" },
        { id: "nation-owner", name: "Nation Owner", email: "nation-owner@example.test" },
        { id: "bystander", name: "Bystander", email: "bystander@example.test" },
      ],
    });
    await db.player.create({
      data: { id: "player-record", playerId: "nation-owner", name: "Roblox-only identity" },
    });

    process.env.WEBSITE_ADMIN_USER_IDS = "site-admin,ghost-admin";
    let currentUserId: string | null = null;
    const workflow = rootNationWorkflows({ db, getUserId: async () => currentUserId, schema });
    const nationInput = (overrides: Record<string, unknown> = {}) => ({
      name: "First Nation",
      description: "The first bootstrapped Nation.",
      imageRef: "/flags/first-nation.png",
      discordInvite: "",
      groupLink: "",
      commanderEmail: "nation-owner@example.test",
      ...overrides,
    });

    await t.test("anonymous and ordinary authenticated Users are rejected", async () => {
      currentUserId = null;
      await assert.rejects(workflow.createRootNation(nationInput()), /website administrator/);
      currentUserId = "bystander";
      await assert.rejects(workflow.createRootNation(nationInput()), /website administrator/);
      assert.equal(await db!.rootUnit.count(), 0);
    });

    let firstNationId = "";
    await t.test("a website admin bootstraps a valid top-level Nation atomically", async () => {
      currentUserId = "site-admin";
      const nation = await workflow.createRootNation(nationInput());
      firstNationId = nation.id;

      assert.equal(nation.name, "First Nation");
      assert.equal(nation.parentId, null);
      assert.equal(nation.rootUnitId, nation.id);
      assert.equal(nation.commanderUserId, "nation-owner");
      assert.ok(await db!.rootUnit.findUnique({ where: { unitId: nation.id } }));

      const memberships = await db!.authorizedUserMembership.findMany({
        where: { unitId: nation.id },
      });
      assert.equal(memberships.length, 1);
      assert.equal(memberships[0].userId, "nation-owner");
      assert.equal(memberships[0].authorityLevel, 0);
      assert.equal(memberships[0].endedAt, null);
      assert.equal(memberships[0].createdByUserId, "site-admin");

      const grants = await db!.permissionGrant.findMany({
        where: { authorizedUserMembershipId: memberships[0].id },
      });
      assert.deepEqual(
        grants
          .map(({ permission, scope, delegatedFromGrantId, revokedAt, createdByUserId }) => ({
            permission, scope, delegatedFromGrantId, revokedAt, createdByUserId,
          }))
          .sort((a, b) => a.permission.localeCompare(b.permission)),
        [...ROOT_NATION_COMMANDER_GRANTS]
          .sort((a, b) => a.permission.localeCompare(b.permission))
          .map(({ permission, scope }) => ({
            permission, scope, delegatedFromGrantId: null, revokedAt: null, createdByUserId: "site-admin",
          })),
      );
    });

    await t.test("a Nation-level Commander is not a website administrator", async () => {
      currentUserId = "nation-owner";
      await assert.rejects(
        workflow.createRootNation(nationInput({ name: "Owner Overreach" })),
        /website administrator/,
      );
      assert.equal(await db!.rootUnit.count(), 1);
    });

    await t.test("duplicate names and unknown or Player-derived identities are rejected", async () => {
      currentUserId = "site-admin";
      await assert.rejects(
        workflow.createRootNation(nationInput({ name: " first nation " })),
        /already exists/,
      );
      await assert.rejects(
        workflow.createRootNation(nationInput({ name: "Unknowns", commanderEmail: "missing@example.test" })),
        /existing website account/,
      );
      // A Player.playerId is a Roblox identity, never a website account selector.
      await assert.rejects(
        workflow.createRootNation(nationInput({ name: "Roblox Nation", commanderEmail: "nation-owner" })),
        /valid website account email/,
      );
      await assert.rejects(
        workflow.createRootNation(nationInput({ name: "", commanderEmail: "bystander@example.test" })),
        /Unit name/,
      );
      assert.equal(await db!.rootUnit.count(), 1);
      assert.equal(await db!.unit.count(), 1);
    });

    await t.test("a failure after the Nation insert rolls back the whole bootstrap", async () => {
      // ghost-admin passes the configuration check but has no User row, so the
      // membership insert fails after the Unit and RootUnit rows are written.
      currentUserId = "ghost-admin";
      await assert.rejects(
        workflow.createRootNation(nationInput({ name: "Ghost Nation", commanderEmail: "bystander@example.test" })),
        /no longer exists/,
      );
      assert.equal(await db!.unit.count({ where: { name: "Ghost Nation" } }), 0);
      assert.equal(await db!.rootUnit.count(), 1);
      assert.equal(await db!.authorizedUserMembership.count(), 1);
    });

    await t.test("independent Nations coexist and are listed with their Commanders", async () => {
      currentUserId = "site-admin";
      const second = await workflow.createRootNation(
        nationInput({ name: "Second Nation", description: "", imageRef: "", commanderEmail: "bystander@example.test" }),
      );
      assert.notEqual(second.id, firstNationId);

      const nations = await listRootNations(db!);
      assert.deepEqual(
        nations.map(({ id, name, commander, unitCount }) => ({ id, name, commanderId: commander.id, unitCount })),
        [
          { id: firstNationId, name: "First Nation", commanderId: "nation-owner", unitCount: 1 },
          { id: second.id, name: "Second Nation", commanderId: "bystander", unitCount: 1 },
        ],
      );
    });

    await t.test("a Root Nation cannot be placed beneath another Nation", async () => {
      const second = await db!.rootUnit.findFirstOrThrow({
        where: { unitId: { not: firstNationId } },
        select: { unitId: true },
      });
      await assert.rejects(
        db!.unit.update({ where: { id: second.unitId }, data: { parentId: firstNationId } }),
        /(RootUnit|root)/i,
      );
      const stillRoot = await db!.unit.findUniqueOrThrow({
        where: { id: second.unitId },
        select: { parentId: true, rootUnitId: true },
      });
      assert.equal(stillRoot.parentId, null);
      assert.equal(stillRoot.rootUnitId, second.unitId);
    });
  } finally {
    if (previousAdminIds === undefined) {
      delete process.env.WEBSITE_ADMIN_USER_IDS;
    } else {
      process.env.WEBSITE_ADMIN_USER_IDS = previousAdminIds;
    }
    await db?.$disconnect();
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await client.end();
  }
});
