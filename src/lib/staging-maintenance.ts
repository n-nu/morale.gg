import "server-only";

import type { PrismaClient } from "@prisma/client";

import { getDeploymentEnvironment, getRuntimeDeploymentEnvironment } from "@/lib/deployment";

/** The exact phrase an administrator must type before a Staging wipe runs. */
export const WIPE_CONFIRMATION_PHRASE = "WIPE STAGING";

type MaintenanceEnvironment = Record<string, string | undefined>;

/**
 * Destructive Staging database maintenance (wipe/reseed) requires the explicit
 * `APP_ENV=staging` deployment marker. `STAGING_ACCESS_ENABLED=true` alone —
 * which also maps to the "staging" deployment environment for the access
 * gateway — is NOT sufficient to enable destructive operations, and any
 * Production marker (`APP_ENV`/`VERCEL_ENV`) always wins inside
 * `getDeploymentEnvironment`.
 */
export function isStagingMaintenanceEnabled(
  environment: MaintenanceEnvironment = getRuntimeDeploymentEnvironment(),
): boolean {
  return (
    getDeploymentEnvironment(environment) === "staging" &&
    environment.APP_ENV?.trim() === "staging"
  );
}

export type StagingMaintenanceEvent =
  | "maintenance.wipe_requested"
  | "maintenance.wipe_succeeded"
  | "maintenance.wipe_failed"
  | "maintenance.reseed_requested"
  | "maintenance.reseed_succeeded"
  | "maintenance.reseed_failed";

export function logStagingMaintenanceEvent(
  event: StagingMaintenanceEvent,
  details: Record<string, string | number | boolean> = {},
): void {
  const record = { event, environment: getDeploymentEnvironment(), ...details };
  if (event.endsWith("_failed")) {
    console.warn(JSON.stringify(record));
  } else {
    console.info(JSON.stringify(record));
  }
}

export class StagingMaintenanceBusyError extends Error {
  constructor() {
    super("A Staging database maintenance operation is already running.");
    this.name = "StagingMaintenanceBusyError";
  }
}

let maintenanceInFlight = false;

/**
 * Serializes maintenance operations within this server process so duplicate
 * submissions cannot run a second wipe/reseed concurrently. The underlying
 * operations are additionally transactional and idempotent, so a duplicate
 * request that slips past this process-local guard remains safe.
 */
export async function runExclusiveMaintenance<T>(run: () => Promise<T>): Promise<T> {
  if (maintenanceInFlight) {
    throw new StagingMaintenanceBusyError();
  }
  maintenanceInFlight = true;
  try {
    return await run();
  } finally {
    maintenanceInFlight = false;
  }
}

export type StagingWipeSummary = {
  removed: {
    auditPlayerResults: number;
    auditRoleAssignments: number;
    audits: number;
    eventCommandGroupAssignments: number;
    eventCommandGroups: number;
    eventResults: number;
    eventAuthorizedUsers: number;
    atomicEventUnits: number;
    eventParticipations: number;
    events: number;
    unitMemberships: number;
    permissionGrants: number;
    authorizedUserMemberships: number;
    rankDefinitions: number;
    playerAwardGrants: number;
    unitAwardGrants: number;
    awardDefinitions: number;
    players: number;
    units: number;
    rootUnits: number;
  };
  preserved: {
    users: number;
    accounts: number;
    sessions: number;
    verificationTokens: number;
    stagingAccessGrants: number;
    stagingAccessSessions: number;
  };
};

type TxClient = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

async function deleteGrantHistory(tx: TxClient): Promise<number> {
  const remaining = await tx.permissionGrant.findMany({ select: { id: true, delegatedFromGrantId: true } });
  const byId = new Map(remaining.map((grant) => [grant.id, grant]));
  let removed = 0;
  while (byId.size > 0) {
    const parents = new Set([...byId.values()].map((grant) => grant.delegatedFromGrantId).filter((id): id is string => id !== null));
    const leaves = [...byId.keys()].filter((id) => !parents.has(id));
    if (leaves.length === 0) throw new Error("PermissionGrant delegation history contains a cycle; refusing to guess a deletion order.");
    removed += (await tx.permissionGrant.deleteMany({ where: { id: { in: leaves } } })).count;
    for (const id of leaves) byId.delete(id);
  }
  return removed;
}

async function deleteEventResultHistory(tx: TxClient): Promise<number> {
  const remaining = await tx.eventResult.findMany({ select: { id: true, supersedesId: true } });
  const byId = new Map(remaining.map((result) => [result.id, result]));
  let removed = 0;
  while (byId.size > 0) {
    const parents = new Set([...byId.values()].map((result) => result.supersedesId).filter((id): id is string => id !== null));
    const leaves = [...byId.keys()].filter((id) => !parents.has(id));
    if (leaves.length === 0) throw new Error("Event result history contains a cycle; refusing to guess a deletion order.");
    removed += (await tx.eventResult.deleteMany({ where: { id: { in: leaves } } })).count;
    for (const id of leaves) byId.delete(id);
  }
  return removed;
}

async function deleteCommandGroups(tx: TxClient): Promise<number> {
  const remaining = await tx.eventCommandGroup.findMany({ select: { id: true, parentGroupId: true } });
  const byId = new Map(remaining.map((group) => [group.id, group]));
  let removed = 0;
  while (byId.size > 0) {
    const parents = new Set([...byId.values()].map((group) => group.parentGroupId).filter((id): id is string => id !== null));
    const leaves = [...byId.keys()].filter((id) => !parents.has(id));
    if (leaves.length === 0) throw new Error("Event command hierarchy contains a cycle; refusing to guess a deletion order.");
    removed += (await tx.eventCommandGroup.deleteMany({ where: { id: { in: leaves } } })).count;
    for (const id of leaves) byId.delete(id);
  }
  return removed;
}

/**
 * Removes Staging application/domain data in one transaction while preserving
 * database infrastructure and access:
 *
 * - Preserved: every Auth.js identity record (`User`, `Account`, `Session`,
 *   `VerificationToken`), the Staging access gateway (`StagingAccessGrant`,
 *   `StagingAccessSession`, `StagingAccessSettings`), the schema itself, and
 *   `_prisma_migrations`.
 * - Removed: Audits and their children, Event battle structure and results,
 *   Event participation and Events, Player/Unit memberships and authority
 *   records, Rank/Award catalogs and grants, Players, Units, and Root Nations.
 *
 * The deletion order follows the schema's RESTRICT foreign keys leaf-first,
 * mirroring `demo:reset`. The function performs no environment checks itself;
 * callers must authorize via `isStagingMaintenanceEnabled` first.
 */
export async function wipeStagingDomainData(db: PrismaClient): Promise<StagingWipeSummary> {
  return db.$transaction(async (tx) => {
    // Finalized Audits are protected by immutability triggers; disable them
    // only around the Audit deletions, exactly as demo:reset does.
    await tx.$executeRaw`ALTER TABLE "Audit" DISABLE TRIGGER "audit_final_immutability"`;
    await tx.$executeRaw`ALTER TABLE "AuditPlayerResult" DISABLE TRIGGER "audit_player_result_final_immutability"`;
    await tx.$executeRaw`ALTER TABLE "AuditRoleAssignment" DISABLE TRIGGER "audit_role_assignment_final_immutability"`;
    let auditPlayerResults = 0;
    let auditRoleAssignments = 0;
    let audits = 0;
    try {
      auditPlayerResults = (await tx.auditPlayerResult.deleteMany()).count;
      auditRoleAssignments = (await tx.auditRoleAssignment.deleteMany()).count;
      audits = (await tx.audit.deleteMany()).count;
    } finally {
      await tx.$executeRaw`ALTER TABLE "AuditRoleAssignment" ENABLE TRIGGER "audit_role_assignment_final_immutability"`;
      await tx.$executeRaw`ALTER TABLE "AuditPlayerResult" ENABLE TRIGGER "audit_player_result_final_immutability"`;
      await tx.$executeRaw`ALTER TABLE "Audit" ENABLE TRIGGER "audit_final_immutability"`;
    }

    const eventCommandGroupAssignments = (await tx.eventCommandGroupAtomicUnit.deleteMany()).count;
    const eventCommandGroups = await deleteCommandGroups(tx);
    const eventResults = await deleteEventResultHistory(tx);
    const eventAuthorizedUsers = (await tx.eventAuthorizedUser.deleteMany()).count;
    const atomicEventUnits = (await tx.atomicEventUnit.deleteMany()).count;
    const eventParticipations = (await tx.eventParticipation.deleteMany()).count;
    const events = (await tx.event.deleteMany()).count;
    const unitMemberships = (await tx.unitMembership.deleteMany()).count;
    const permissionGrants = await deleteGrantHistory(tx);
    const authorizedUserMemberships = (await tx.authorizedUserMembership.deleteMany()).count;
    const rankDefinitions = (await tx.rankDefinition.deleteMany()).count;
    const playerAwardGrants = (await tx.playerAwardGrant.deleteMany()).count;
    const unitAwardGrants = (await tx.unitAwardGrant.deleteMany()).count;
    const awardDefinitions = (await tx.awardDefinition.deleteMany()).count;
    const players = (await tx.player.deleteMany()).count;

    // Unit.rootUnitId and RootUnit.unitId reference each other with RESTRICT
    // foreign keys; deleting both tables in a single statement satisfies the
    // end-of-statement checks (the same pattern as RootUnit creation).
    const units = await tx.unit.count();
    const rootUnits = await tx.rootUnit.count();
    await tx.$executeRaw`
      WITH removed_units AS (DELETE FROM "Unit" RETURNING "id")
      DELETE FROM "RootUnit" WHERE "unitId" IN (SELECT "id" FROM removed_units)`;

    const preserved = {
      users: await tx.user.count(),
      accounts: await tx.account.count(),
      sessions: await tx.session.count(),
      verificationTokens: await tx.verificationToken.count(),
      stagingAccessGrants: await tx.stagingAccessGrant.count(),
      stagingAccessSessions: await tx.stagingAccessSession.count(),
    };

    return {
      removed: {
        auditPlayerResults,
        auditRoleAssignments,
        audits,
        eventCommandGroupAssignments,
        eventCommandGroups,
        eventResults,
        eventAuthorizedUsers,
        atomicEventUnits,
        eventParticipations,
        events,
        unitMemberships,
        permissionGrants,
        authorizedUserMemberships,
        rankDefinitions,
        playerAwardGrants,
        unitAwardGrants,
        awardDefinitions,
        players,
        units,
        rootUnits,
      },
      preserved,
    };
  }, { maxWait: 15_000, timeout: 120_000 });
}
