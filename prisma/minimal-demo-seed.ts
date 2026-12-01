import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Permission, type PermissionScope } from "@prisma/client";
import assert from "node:assert/strict";
import { isIP } from "node:net";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Minimal additive synthetic demo seed.
 *
 * Unlike `demo:reset`, this command never deletes or overwrites data. It
 * idempotently creates one clearly synthetic demo Nation ("Demo Kingdom")
 * with a small Unit hierarchy, synthetic Players and memberships, one
 * completed Event with a two-sided battle structure, finalized Audits, and
 * an effective Event result, so public pages have useful demonstration data.
 *
 * Every record uses a deterministic `demo-seed-*` identifier; re-runs reuse
 * existing records instead of duplicating them.
 */

export type MinimalSeedEnvironment = {
  NODE_ENV?: string;
  APP_ENV?: string;
  VERCEL_ENV?: string;
  DATABASE_URL?: string;
  ALLOW_STAGING_DEMO_SEED?: string;
  DEMO_SEED_MANAGER_USER_ID?: string;
};

export type MinimalSeedTarget = {
  target: "local" | "staging";
  host: string;
  databaseName: string;
};

export function assertMinimalDemoSeedTarget(environment: MinimalSeedEnvironment): MinimalSeedTarget {
  const lowered = (value: string | undefined): string => value?.trim().toLowerCase() ?? "";
  for (const [name, value] of [
    ["NODE_ENV", environment.NODE_ENV],
    ["APP_ENV", environment.APP_ENV],
    ["VERCEL_ENV", environment.VERCEL_ENV],
  ] as const) {
    if (lowered(value) === "production") {
      throw new Error(`The minimal demo seed refuses to run against Production (${name} is production).`);
    }
  }

  const connectionString = environment.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required; refusing to use an implicit database target.");
  }
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error("DATABASE_URL is not a valid PostgreSQL URL; refusing to seed.");
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("DATABASE_URL must use PostgreSQL; refusing to seed.");
  }
  if (["host", "hostaddr", "port", "dbname", "database"].some((parameter) => url.searchParams.has(parameter))) {
    throw new Error("DATABASE_URL contains connection overrides that make its target ambiguous; refusing to seed.");
  }

  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const ipv4 = isIP(host) === 4 ? host.split(".").map(Number) : [];
  const isLoopback = host === "localhost" || host === "::1" || (ipv4.length === 4 && ipv4[0] === 127);
  const databaseName = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (isLoopback) {
    return { target: "local", host, databaseName };
  }
  if (environment.APP_ENV?.trim() !== "staging" || environment.ALLOW_STAGING_DEMO_SEED?.trim() !== "true") {
    throw new Error(
      `Database host ${host || "(missing)"} is not a local loopback target. ` +
        "Hosted seeding is limited to Staging and requires both APP_ENV=staging and ALLOW_STAGING_DEMO_SEED=true.",
    );
  }
  return { target: "staging", host, databaseName };
}

export const MINIMAL_DEMO_SEED_IDS = {
  commanderUserId: "demo-seed-user-commander",
  nationUnitId: "demo-seed-unit-kingdom",
  regimentUnitId: "demo-seed-unit-regiment",
  alphaUnitId: "demo-seed-unit-alpha",
  bravoUnitId: "demo-seed-unit-bravo",
  eventId: "demo-seed-event-grand-battle",
  alphaParticipationId: "demo-seed-participation-alpha",
  bravoParticipationId: "demo-seed-participation-bravo",
  alphaAtomicId: "demo-seed-atomic-alpha",
  bravoAtomicId: "demo-seed-atomic-bravo",
  attackerGroupId: "demo-seed-group-attackers",
  defenderGroupId: "demo-seed-group-defenders",
  alphaAuditId: "demo-seed-audit-alpha",
  bravoAuditId: "demo-seed-audit-bravo",
  eventResultId: "demo-seed-event-result",
} as const;

export type MinimalDemoPlayerSeed = {
  rowId: string;
  playerId: string;
  company: "alpha" | "bravo";
  kills: number;
  deaths: number;
  assists: number;
};

export const MINIMAL_DEMO_PLAYERS: readonly MinimalDemoPlayerSeed[] = [
  { rowId: "demo-seed-player-01", playerId: "DemoFalcon", company: "alpha", kills: 14, deaths: 4, assists: 5 },
  { rowId: "demo-seed-player-02", playerId: "DemoWolf", company: "alpha", kills: 9, deaths: 6, assists: 2 },
  { rowId: "demo-seed-player-03", playerId: "DemoAtlas", company: "alpha", kills: 6, deaths: 8, assists: 4 },
  { rowId: "demo-seed-player-04", playerId: "DemoOrion", company: "alpha", kills: 11, deaths: 5, assists: 0 },
  { rowId: "demo-seed-player-05", playerId: "DemoRaven", company: "alpha", kills: 4, deaths: 9, assists: 6 },
  { rowId: "demo-seed-player-06", playerId: "DemoNova", company: "bravo", kills: 12, deaths: 3, assists: 3 },
  { rowId: "demo-seed-player-07", playerId: "DemoViper", company: "bravo", kills: 7, deaths: 7, assists: 1 },
  { rowId: "demo-seed-player-08", playerId: "DemoEcho", company: "bravo", kills: 5, deaths: 10, assists: 4 },
  { rowId: "demo-seed-player-09", playerId: "DemoComet", company: "bravo", kills: 10, deaths: 2, assists: 2 },
  { rowId: "demo-seed-player-10", playerId: "DemoEmber", company: "bravo", kills: 3, deaths: 6, assists: 6 },
];

const COMMANDER_PERMISSIONS: ReadonlyArray<{ permission: Permission; scope: PermissionScope | null }> = [
  { permission: "MANAGE_UNIT", scope: "SELF_AND_DESCENDANTS" },
  { permission: "MANAGE_AWARDS", scope: "SELF_AND_DESCENDANTS" },
  { permission: "MANAGE_STRUCTURE", scope: null },
  { permission: "MANAGE_ROSTER", scope: "SELF_AND_DESCENDANTS" },
  { permission: "REQUEST_EVENT_PARTICIPATION", scope: "SELF_AND_DESCENDANTS" },
  { permission: "MANAGE_EVENTS", scope: "SELF_AND_DESCENDANTS" },
  { permission: "SUBMIT_AUDITS", scope: "SELF_AND_DESCENDANTS" },
  { permission: "MANAGE_AUTHORIZED_USERS", scope: "SELF_AND_DESCENDANTS" },
];

const SYNTHETIC_NOTE = "SYNTHETIC DEMO DATA — created by the minimal demo seed for demonstrations.";

export type MinimalDemoSeedCounts = Record<string, { created: number; reused: number }>;

export type MinimalDemoSeedSummary = {
  counts: MinimalDemoSeedCounts;
  managerAssigned: boolean;
};

type TxClient = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

class SeedTally {
  readonly counts: MinimalDemoSeedCounts = {};

  record(kind: string, created: boolean): void {
    const entry = (this.counts[kind] ??= { created: 0, reused: 0 });
    if (created) entry.created += 1;
    else entry.reused += 1;
  }
}

function daysFromNow(offset: number): Date {
  return new Date(Date.now() + offset * DAY_MS);
}

async function ensureCommanderUser(tx: TxClient, tally: SeedTally): Promise<void> {
  const existing = await tx.user.findUnique({ where: { id: MINIMAL_DEMO_SEED_IDS.commanderUserId }, select: { id: true } });
  if (existing) {
    tally.record("users", false);
    return;
  }
  await tx.user.create({
    data: {
      id: MINIMAL_DEMO_SEED_IDS.commanderUserId,
      name: "Demo Kingdom Commander",
      email: "demo-kingdom-commander@demo.invalid",
    },
  });
  tally.record("users", true);
}

async function ensureNation(tx: TxClient, tally: SeedTally): Promise<void> {
  const { nationUnitId, commanderUserId } = MINIMAL_DEMO_SEED_IDS;
  const unit = await tx.unit.findUnique({ where: { id: nationUnitId }, select: { id: true } });
  const designation = await tx.rootUnit.findUnique({ where: { unitId: nationUnitId }, select: { unitId: true } });
  if (unit && designation) {
    tally.record("nations", false);
    return;
  }
  if (unit || designation) {
    throw new Error(`Unit ${nationUnitId} exists in an inconsistent RootUnit state; refusing to continue.`);
  }
  // Unit.rootUnitId and RootUnit.unitId reference each other with immediate FKs; one statement satisfies both.
  await tx.$executeRaw`
    WITH root_unit AS (
      INSERT INTO "Unit" ("id", "name", "description", "rootUnitId", "commanderUserId", "updatedAt")
      VALUES (${nationUnitId}, ${"Demo Kingdom"}, ${SYNTHETIC_NOTE}, ${nationUnitId}, ${commanderUserId}, CURRENT_TIMESTAMP)
      RETURNING "id"
    )
    INSERT INTO "RootUnit" ("unitId") SELECT "id" FROM root_unit`;
  tally.record("nations", true);
}

async function ensureUnit(
  tx: TxClient,
  tally: SeedTally,
  seed: { id: string; name: string; parentId: string; description: string },
): Promise<void> {
  const existing = await tx.unit.findUnique({ where: { id: seed.id }, select: { id: true } });
  if (existing) {
    tally.record("units", false);
    return;
  }
  await tx.unit.create({
    data: {
      id: seed.id,
      name: seed.name,
      description: seed.description,
      parentId: seed.parentId,
      rootUnitId: MINIMAL_DEMO_SEED_IDS.nationUnitId,
      commanderUserId: MINIMAL_DEMO_SEED_IDS.commanderUserId,
    },
  });
  tally.record("units", true);
}

async function ensureCommanderMembership(tx: TxClient, tally: SeedTally, unitId: string): Promise<string> {
  const existing = await tx.authorizedUserMembership.findFirst({
    where: { unitId, userId: MINIMAL_DEMO_SEED_IDS.commanderUserId, authorityLevel: 0, endedAt: null },
    select: { id: true },
  });
  if (existing) {
    tally.record("authorizedMemberships", false);
    return existing.id;
  }
  const created = await tx.authorizedUserMembership.create({
    data: {
      id: `demo-seed-auth-${unitId}`,
      unitId,
      userId: MINIMAL_DEMO_SEED_IDS.commanderUserId,
      authorityLevel: 0,
      createdByUserId: MINIMAL_DEMO_SEED_IDS.commanderUserId,
    },
    select: { id: true },
  });
  tally.record("authorizedMemberships", true);
  return created.id;
}

async function ensureGrants(
  tx: TxClient,
  tally: SeedTally,
  membershipId: string,
  idPrefix: string,
  createdByUserId: string,
): Promise<void> {
  for (const { permission, scope } of COMMANDER_PERMISSIONS) {
    const id = `${idPrefix}-${permission.toLowerCase()}`;
    const existing = await tx.permissionGrant.findUnique({ where: { id }, select: { id: true } });
    if (existing) {
      tally.record("permissionGrants", false);
      continue;
    }
    await tx.permissionGrant.create({
      data: { id, authorizedUserMembershipId: membershipId, permission, scope, createdByUserId },
    });
    tally.record("permissionGrants", true);
  }
}

async function ensureManager(tx: TxClient, tally: SeedTally, managerUserId: string): Promise<void> {
  const manager = await tx.user.findUnique({ where: { id: managerUserId }, select: { id: true } });
  if (!manager) {
    throw new Error("DEMO_SEED_MANAGER_USER_ID does not match an existing User; refusing to assign demo management.");
  }
  const existing = await tx.authorizedUserMembership.findFirst({
    where: { unitId: MINIMAL_DEMO_SEED_IDS.nationUnitId, userId: managerUserId, endedAt: null },
    select: { id: true },
  });
  let membershipId: string;
  if (existing) {
    tally.record("authorizedMemberships", false);
    membershipId = existing.id;
  } else {
    const created = await tx.authorizedUserMembership.create({
      data: {
        id: `demo-seed-auth-manager-${managerUserId}`,
        unitId: MINIMAL_DEMO_SEED_IDS.nationUnitId,
        userId: managerUserId,
        authorityLevel: 1,
        createdByUserId: MINIMAL_DEMO_SEED_IDS.commanderUserId,
      },
      select: { id: true },
    });
    tally.record("authorizedMemberships", true);
    membershipId = created.id;
  }
  await ensureGrants(tx, tally, membershipId, `demo-seed-grant-manager-${managerUserId}`, MINIMAL_DEMO_SEED_IDS.commanderUserId);
}

async function ensurePlayers(tx: TxClient, tally: SeedTally): Promise<Map<string, string>> {
  const rowIdByPlayerId = new Map<string, string>();
  for (const player of MINIMAL_DEMO_PLAYERS) {
    const existing = await tx.player.findUnique({ where: { playerId: player.playerId }, select: { id: true } });
    if (existing) {
      tally.record("players", false);
      rowIdByPlayerId.set(player.playerId, existing.id);
      continue;
    }
    const created = await tx.player.create({
      data: { id: player.rowId, playerId: player.playerId, name: null },
      select: { id: true },
    });
    tally.record("players", true);
    rowIdByPlayerId.set(player.playerId, created.id);
  }
  return rowIdByPlayerId;
}

async function ensureMembership(
  tx: TxClient,
  tally: SeedTally,
  seed: { id: string; playerRowId: string; unitId: string; startedAt: Date; endedAt: Date | null },
): Promise<void> {
  const existing = await tx.unitMembership.findUnique({ where: { id: seed.id }, select: { id: true } });
  if (existing) {
    tally.record("unitMemberships", false);
    return;
  }
  if (seed.endedAt === null) {
    const activePair = await tx.unitMembership.findFirst({
      where: { playerId: seed.playerRowId, unitId: seed.unitId, endedAt: null },
      select: { id: true },
    });
    if (activePair) {
      tally.record("unitMemberships", false);
      return;
    }
  }
  await tx.unitMembership.create({
    data: {
      id: seed.id,
      playerId: seed.playerRowId,
      unitId: seed.unitId,
      startedAt: seed.startedAt,
      endedAt: seed.endedAt,
    },
  });
  tally.record("unitMemberships", true);
}

async function ensureEvent(tx: TxClient, tally: SeedTally): Promise<Date> {
  const { eventId, commanderUserId } = MINIMAL_DEMO_SEED_IDS;
  const existing = await tx.event.findUnique({ where: { id: eventId }, select: { scheduledAt: true } });
  if (existing) {
    tally.record("events", false);
    return existing.scheduledAt;
  }
  const scheduledAt = daysFromNow(-7);
  await tx.event.create({
    data: {
      id: eventId,
      name: "Demo Grand Battle",
      scheduledAt,
      rallyMinutesBeforeStart: 30,
      durationMinutes: 60,
      eventType: "Grand Battle",
      description: `${SYNTHETIC_NOTE}\n\nAlpha Company assaults the Bravo Company line in the Demo Kingdom's showcase engagement.`,
      opponent: null,
      attackerName: "Alpha Company",
      defenderName: "Bravo Company",
      invitePolicy: "OPEN",
      map: "Demo Valley",
      defenderFlagRef: null,
      attackerFlagRef: null,
      ownerUserId: commanderUserId,
    },
  });
  tally.record("events", true);
  return scheduledAt;
}

async function ensureParticipation(tx: TxClient, tally: SeedTally, id: string, unitId: string): Promise<string> {
  const existing = await tx.eventParticipation.findUnique({
    where: { eventId_unitId: { eventId: MINIMAL_DEMO_SEED_IDS.eventId, unitId } },
    select: { id: true },
  });
  if (existing) {
    tally.record("eventParticipations", false);
    return existing.id;
  }
  const created = await tx.eventParticipation.create({
    data: { id, eventId: MINIMAL_DEMO_SEED_IDS.eventId, unitId, status: "APPROVED" },
    select: { id: true },
  });
  tally.record("eventParticipations", true);
  return created.id;
}

async function ensureAtomicUnit(
  tx: TxClient,
  tally: SeedTally,
  seed: { id: string; eventParticipationId: string; name: string; side: "ATTACKER" | "DEFENDER" },
): Promise<void> {
  const existing = await tx.atomicEventUnit.findUnique({ where: { id: seed.id }, select: { id: true } });
  if (existing) {
    tally.record("atomicEventUnits", false);
    return;
  }
  await tx.atomicEventUnit.create({
    data: {
      id: seed.id,
      eventParticipationId: seed.eventParticipationId,
      name: seed.name,
      side: seed.side,
      auditUnitType: "REGULAR",
      isMandatory: true,
    },
  });
  tally.record("atomicEventUnits", true);
}

async function ensureCommandGroup(
  tx: TxClient,
  tally: SeedTally,
  seed: {
    id: string;
    name: string;
    side: "ATTACKER" | "DEFENDER";
    eventParticipationId: string;
    commanderPlayerRowId: string;
    atomicEventUnitId: string;
  },
): Promise<void> {
  const existingGroup = await tx.eventCommandGroup.findUnique({ where: { id: seed.id }, select: { id: true } });
  if (existingGroup) {
    tally.record("commandGroups", false);
  } else {
    await tx.eventCommandGroup.create({
      data: {
        id: seed.id,
        eventId: MINIMAL_DEMO_SEED_IDS.eventId,
        eventParticipationId: seed.eventParticipationId,
        name: seed.name,
        side: seed.side,
        commanderPlayerId: seed.commanderPlayerRowId,
        parentGroupId: null,
      },
    });
    tally.record("commandGroups", true);
  }
  const existingLink = await tx.eventCommandGroupAtomicUnit.findUnique({
    where: { atomicEventUnitId: seed.atomicEventUnitId },
    select: { groupId: true },
  });
  if (existingLink) {
    tally.record("commandGroupAssignments", false);
    return;
  }
  await tx.eventCommandGroupAtomicUnit.create({
    data: { groupId: seed.id, atomicEventUnitId: seed.atomicEventUnitId },
  });
  tally.record("commandGroupAssignments", true);
}

async function ensureFinalizedAudit(
  tx: TxClient,
  tally: SeedTally,
  seed: {
    id: string;
    atomicEventUnitId: string;
    tickets: number;
    flagCaptures: number;
    flagLosses: number;
    stars: number;
    submittedAt: Date;
    results: Array<{ playerRowId: string; kills: number; deaths: number; assists: number }>;
  },
): Promise<void> {
  const existing = await tx.audit.findUnique({
    where: { atomicEventUnitId: seed.atomicEventUnitId },
    select: { id: true, lifecycle: true },
  });
  if (existing) {
    // Finalized Audits are immutable by trigger; an existing Audit for this
    // company is reused as-is whatever its lifecycle.
    tally.record("audits", false);
    return;
  }
  await tx.audit.create({
    data: {
      id: seed.id,
      atomicEventUnitId: seed.atomicEventUnitId,
      createdByUserId: MINIMAL_DEMO_SEED_IDS.commanderUserId,
      lifecycle: "DRAFT",
      unitType: "REGULAR",
      tickets: seed.tickets,
      flagCaptures: seed.flagCaptures,
      flagLosses: seed.flagLosses,
      stars: seed.stars,
      submittedAt: null,
    },
  });
  await tx.auditPlayerResult.createMany({
    data: seed.results.map((result, index) => ({
      id: `${seed.id}-player-${String(index + 1).padStart(2, "0")}`,
      auditId: seed.id,
      playerId: result.playerRowId,
      kills: result.kills,
      deaths: result.deaths,
      assists: result.assists,
    })),
  });
  await tx.auditRoleAssignment.createMany({
    data: [
      { id: `${seed.id}-commander`, auditId: seed.id, playerId: seed.results[0].playerRowId, role: "COMMANDER" as const },
      { id: `${seed.id}-flag-bearer`, auditId: seed.id, playerId: seed.results[1].playerRowId, role: "FLAG_BEARER" as const },
    ],
  });
  await tx.audit.update({
    where: { id: seed.id },
    data: { lifecycle: "FINAL", submittedAt: seed.submittedAt },
  });
  tally.record("audits", true);
}

async function ensureEventResult(tx: TxClient, tally: SeedTally): Promise<void> {
  const existing = await tx.eventResult.findUnique({ where: { id: MINIMAL_DEMO_SEED_IDS.eventResultId }, select: { id: true } });
  if (existing) {
    tally.record("eventResults", false);
    return;
  }
  await tx.eventResult.create({
    data: {
      id: MINIMAL_DEMO_SEED_IDS.eventResultId,
      eventId: MINIMAL_DEMO_SEED_IDS.eventId,
      value: "ATTACKER_WIN",
      status: "EFFECTIVE",
      proposedByUserId: MINIMAL_DEMO_SEED_IDS.commanderUserId,
    },
  });
  tally.record("eventResults", true);
}

async function verifyMinimalDemoData(tx: TxClient): Promise<void> {
  const IDS = MINIMAL_DEMO_SEED_IDS;
  const nation = await tx.rootUnit.findUnique({
    where: { unitId: IDS.nationUnitId },
    include: { designatedUnit: { select: { parentId: true, rootUnitId: true } } },
  });
  assert.ok(nation, "Demo Nation RootUnit is missing after seeding.");
  assert.equal(nation.designatedUnit.parentId, null, "Demo Nation must remain top-level.");
  const childUnits = await tx.unit.findMany({
    where: { id: { in: [IDS.regimentUnitId, IDS.alphaUnitId, IDS.bravoUnitId] } },
    select: { id: true, rootUnitId: true, parentId: true },
  });
  assert.equal(childUnits.length, 3, "Demo Unit hierarchy is incomplete.");
  assert.ok(childUnits.every((unit) => unit.rootUnitId === IDS.nationUnitId), "Demo Units must belong to the demo Nation.");

  const players = await tx.player.findMany({
    where: { playerId: { in: MINIMAL_DEMO_PLAYERS.map(({ playerId }) => playerId) } },
    select: { id: true },
  });
  assert.equal(players.length, MINIMAL_DEMO_PLAYERS.length, "Demo Players are missing after seeding.");
  const activeMemberships = await tx.unitMembership.count({
    where: { playerId: { in: players.map(({ id }) => id) }, unitId: { in: [IDS.alphaUnitId, IDS.bravoUnitId] }, endedAt: null },
  });
  assert.equal(activeMemberships, MINIMAL_DEMO_PLAYERS.length, "Each demo Player needs one active demo membership.");

  const participations = await tx.eventParticipation.count({ where: { eventId: IDS.eventId, status: "APPROVED" } });
  assert.equal(participations, 2, "The demo Event needs two approved participations.");
  const finalAudits = await tx.audit.findMany({
    where: { atomicEventUnitId: { in: [IDS.alphaAtomicId, IDS.bravoAtomicId] } },
    select: { lifecycle: true, playerResults: { select: { id: true } } },
  });
  assert.equal(finalAudits.length, 2, "Both demo companies need an Audit.");
  assert.ok(finalAudits.every((audit) => audit.lifecycle === "FINAL"), "Demo Audits must be finalized.");
  assert.ok(finalAudits.every((audit) => audit.playerResults.length > 0), "Demo Audits must carry Player results.");
  const result = await tx.eventResult.findFirst({ where: { eventId: IDS.eventId, status: "EFFECTIVE" }, select: { id: true } });
  assert.ok(result, "The demo Event needs an effective result.");
}

export async function seedMinimalDemoData(
  db: PrismaClient,
  options: { managerUserId?: string | null } = {},
): Promise<MinimalDemoSeedSummary> {
  const managerUserId = options.managerUserId?.trim() || null;
  const tally = new SeedTally();
  const IDS = MINIMAL_DEMO_SEED_IDS;

  await db.$transaction(async (tx) => {
    await ensureCommanderUser(tx, tally);
    await ensureNation(tx, tally);
    await ensureUnit(tx, tally, {
      id: IDS.regimentUnitId,
      name: "1st Demo Regiment",
      parentId: IDS.nationUnitId,
      description: SYNTHETIC_NOTE,
    });
    await ensureUnit(tx, tally, {
      id: IDS.alphaUnitId,
      name: "Alpha Company",
      parentId: IDS.regimentUnitId,
      description: SYNTHETIC_NOTE,
    });
    await ensureUnit(tx, tally, {
      id: IDS.bravoUnitId,
      name: "Bravo Company",
      parentId: IDS.regimentUnitId,
      description: SYNTHETIC_NOTE,
    });
    const nationMembershipId = await ensureCommanderMembership(tx, tally, IDS.nationUnitId);
    await ensureCommanderMembership(tx, tally, IDS.regimentUnitId);
    await ensureCommanderMembership(tx, tally, IDS.alphaUnitId);
    await ensureCommanderMembership(tx, tally, IDS.bravoUnitId);
    await ensureGrants(tx, tally, nationMembershipId, "demo-seed-grant-root", IDS.commanderUserId);
    if (managerUserId) {
      await ensureManager(tx, tally, managerUserId);
    }

    const rowIdByPlayerId = await ensurePlayers(tx, tally);
    for (const player of MINIMAL_DEMO_PLAYERS) {
      const playerRowId = rowIdByPlayerId.get(player.playerId)!;
      const suffix = player.rowId.slice("demo-seed-player-".length);
      await ensureMembership(tx, tally, {
        id: `demo-seed-membership-${suffix}`,
        playerRowId,
        unitId: player.company === "alpha" ? IDS.alphaUnitId : IDS.bravoUnitId,
        startedAt: daysFromNow(-90),
        endedAt: null,
      });
    }
    // One Player keeps a visible membership history: an earlier, ended period
    // in the opposite company.
    await ensureMembership(tx, tally, {
      id: "demo-seed-membership-01-prior",
      playerRowId: rowIdByPlayerId.get("DemoFalcon")!,
      unitId: IDS.bravoUnitId,
      startedAt: daysFromNow(-220),
      endedAt: daysFromNow(-120),
    });

    const scheduledAt = await ensureEvent(tx, tally);
    const alphaParticipationId = await ensureParticipation(tx, tally, IDS.alphaParticipationId, IDS.alphaUnitId);
    const bravoParticipationId = await ensureParticipation(tx, tally, IDS.bravoParticipationId, IDS.bravoUnitId);
    await ensureAtomicUnit(tx, tally, {
      id: IDS.alphaAtomicId,
      eventParticipationId: alphaParticipationId,
      name: "Alpha Company",
      side: "ATTACKER",
    });
    await ensureAtomicUnit(tx, tally, {
      id: IDS.bravoAtomicId,
      eventParticipationId: bravoParticipationId,
      name: "Bravo Company",
      side: "DEFENDER",
    });

    const alphaPlayers = MINIMAL_DEMO_PLAYERS.filter(({ company }) => company === "alpha");
    const bravoPlayers = MINIMAL_DEMO_PLAYERS.filter(({ company }) => company === "bravo");
    await ensureCommandGroup(tx, tally, {
      id: IDS.attackerGroupId,
      name: "Attacker Command",
      side: "ATTACKER",
      eventParticipationId: alphaParticipationId,
      commanderPlayerRowId: rowIdByPlayerId.get(alphaPlayers[0].playerId)!,
      atomicEventUnitId: IDS.alphaAtomicId,
    });
    await ensureCommandGroup(tx, tally, {
      id: IDS.defenderGroupId,
      name: "Defender Command",
      side: "DEFENDER",
      eventParticipationId: bravoParticipationId,
      commanderPlayerRowId: rowIdByPlayerId.get(bravoPlayers[0].playerId)!,
      atomicEventUnitId: IDS.bravoAtomicId,
    });

    const submittedAt = new Date(scheduledAt.getTime() + 90 * 60 * 1000);
    await ensureFinalizedAudit(tx, tally, {
      id: IDS.alphaAuditId,
      atomicEventUnitId: IDS.alphaAtomicId,
      tickets: 320,
      flagCaptures: 2,
      flagLosses: 1,
      stars: 3,
      submittedAt,
      results: alphaPlayers.map((player) => ({
        playerRowId: rowIdByPlayerId.get(player.playerId)!,
        kills: player.kills,
        deaths: player.deaths,
        assists: player.assists,
      })),
    });
    await ensureFinalizedAudit(tx, tally, {
      id: IDS.bravoAuditId,
      atomicEventUnitId: IDS.bravoAtomicId,
      tickets: 280,
      flagCaptures: 1,
      flagLosses: 2,
      stars: 2,
      submittedAt,
      results: bravoPlayers.map((player) => ({
        playerRowId: rowIdByPlayerId.get(player.playerId)!,
        kills: player.kills,
        deaths: player.deaths,
        assists: player.assists,
      })),
    });
    await ensureEventResult(tx, tally);
    await verifyMinimalDemoData(tx);
  }, { maxWait: 15_000, timeout: 120_000 });

  return { counts: tally.counts, managerAssigned: managerUserId !== null };
}

async function smokeMinimalDemoReaders(): Promise<void> {
  process.env.UNITS_DEMO_MODE = "false";
  const IDS = MINIMAL_DEMO_SEED_IDS;
  const [unitQueries, eventQueries, eventResults, commandGroups, statistics] = await Promise.all([
    import("../src/modules/units/server/queries"),
    import("../src/modules/events/server/queries"),
    import("../src/modules/events/server/results"),
    import("../src/modules/audits/server/command-groups"),
    import("../src/modules/statistics"),
  ]);

  const units = await unitQueries.listUnits();
  assert.ok(units.some((unit) => unit.id === IDS.nationUnitId), "Public Units reader did not return the demo Nation.");
  const regiment = await unitQueries.getUnit(IDS.regimentUnitId);
  assert.equal(regiment?.children.length, 2, "The demo Regiment must present both companies.");

  const event = await eventQueries.getEventById(IDS.eventId);
  assert.ok(event, "Public Event reader could not load the demo Event.");
  assert.equal((await eventQueries.listApprovedEventUnits(IDS.eventId)).length, 2);
  assert.equal((await eventResults.getEventResultState(IDS.eventId)).effective?.value, "ATTACKER_WIN");
  const structure = await commandGroups.getPublicEventCommandStructure(IDS.eventId);
  assert.equal(structure?.groups.length, 2, "Public Battle reader must present both demo command groups.");

  const ranker = await statistics.getRankerStatistics("30d");
  const demoRanked = ranker.players.filter(({ gamePlayerId }) =>
    MINIMAL_DEMO_PLAYERS.some(({ playerId }) => playerId === gamePlayerId));
  assert.equal(demoRanked.length, MINIMAL_DEMO_PLAYERS.length, "Ranker statistics must include every demo Player.");
  const alphaPerformance = await statistics.getDirectUnitPerformance(IDS.alphaUnitId, "30d");
  assert.ok(alphaPerformance.unitTypes.length > 0, "Unit statistics must include Alpha Company's finalized Audit.");

  console.log("Reader smoke: Units, Event detail, result, public Battle, Ranker, and Unit statistics passed.");
}

function formatCounts(counts: MinimalDemoSeedCounts, kind: string): string {
  const entry = counts[kind] ?? { created: 0, reused: 0 };
  return `${entry.created + entry.reused} (${entry.created} created, ${entry.reused} reused)`;
}

export async function runMinimalDemoSeed(): Promise<void> {
  const target = assertMinimalDemoSeedTarget(process.env);
  const managerUserId = process.env.DEMO_SEED_MANAGER_USER_ID?.trim() || null;
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  });
  try {
    console.log(`Minimal demo seed target: ${target.target} (${target.host}/${target.databaseName}).`);
    console.log("This seed is additive and idempotent; it never deletes or overwrites existing records.");
    const summary = await seedMinimalDemoData(prisma, { managerUserId });
    console.log("Minimal demo seed complete.");
    console.log(`Nation: Demo Kingdom ${formatCounts(summary.counts, "nations")}`);
    console.log(`Units: ${formatCounts(summary.counts, "units")}`);
    console.log(`Players: ${formatCounts(summary.counts, "players")}`);
    console.log(`Memberships: ${formatCounts(summary.counts, "unitMemberships")}`);
    console.log(`Events: ${formatCounts(summary.counts, "events")}`);
    console.log(`Finalized Audits: ${formatCounts(summary.counts, "audits")}`);
    console.log(`Event results: ${formatCounts(summary.counts, "eventResults")}`);
    console.log(
      summary.managerAssigned
        ? "Demo Nation management: assigned to the configured DEMO_SEED_MANAGER_USER_ID."
        : "Demo Nation management: no DEMO_SEED_MANAGER_USER_ID configured; only the synthetic demo commander manages the Nation.",
    );
  } finally {
    await prisma.$disconnect();
  }
  await smokeMinimalDemoReaders();
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("/prisma/minimal-demo-seed.ts")) {
  runMinimalDemoSeed().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
