import "server-only";

import { randomUUID } from "node:crypto";

import { Prisma, type Permission, type PermissionScope, type PrismaClient } from "@prisma/client";

import { getAuthenticatedUserId, isWebsiteAdmin } from "@/lib/website-admin";
import { prisma } from "@/lib/prisma";

import { UnitManagementError, validateUnitProfile, validateWebsiteAccountEmail } from "../validation";

/**
 * The canonical full-root authority of a Nation Commander, matching the
 * demo-world root Commander grants. These are origin grants: every later
 * grant in the Nation is delegated from them.
 */
export const ROOT_NATION_COMMANDER_GRANTS: ReadonlyArray<{
  permission: Permission;
  scope: PermissionScope | null;
}> = [
  { permission: "MANAGE_UNIT", scope: "SELF_AND_DESCENDANTS" },
  { permission: "MANAGE_AWARDS", scope: "SELF_AND_DESCENDANTS" },
  { permission: "MANAGE_STRUCTURE", scope: null },
  { permission: "MANAGE_ROSTER", scope: "SELF_AND_DESCENDANTS" },
  { permission: "REQUEST_EVENT_PARTICIPATION", scope: "SELF_AND_DESCENDANTS" },
  { permission: "MANAGE_EVENTS", scope: "SELF_AND_DESCENDANTS" },
  { permission: "SUBMIT_AUDITS", scope: "SELF_AND_DESCENDANTS" },
  { permission: "MANAGE_AUTHORIZED_USERS", scope: "SELF_AND_DESCENDANTS" },
];

export type RootNationSummary = {
  id: string;
  name: string;
  imageRef: string | null;
  createdAt: Date;
  commander: { id: string; name: string | null; email: string | null };
  unitCount: number;
};

export async function listRootNations(
  db: PrismaClient | Prisma.TransactionClient = prisma,
): Promise<RootNationSummary[]> {
  const roots = await db.rootUnit.findMany({
    select: {
      unitId: true,
      designatedUnit: {
        select: {
          name: true,
          imageRef: true,
          createdAt: true,
          commander: { select: { id: true, name: true, email: true } },
        },
      },
      _count: { select: { units: true } },
    },
  });

  return roots
    .map(({ unitId, designatedUnit, _count }) => ({
      id: unitId,
      name: designatedUnit.name,
      imageRef: designatedUnit.imageRef,
      createdAt: designatedUnit.createdAt,
      commander: designatedUnit.commander,
      unitCount: _count.units,
    }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

export function rootNationWorkflows(dependencies: {
  db?: PrismaClient;
  getUserId?: () => Promise<string | null>;
  /** Test support: schema qualifier for the raw bootstrap statement. ORM queries follow the adapter's schema; raw SQL does not. */
  schema?: string;
} = {}) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const schema = dependencies.schema;
  if (schema !== undefined && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(schema)) {
    throw new Error("Invalid schema qualifier.");
  }
  const table = (name: string) => Prisma.raw(schema ? `"${schema}"."${name}"` : `"${name}"`);

  return {
    /**
     * Bootstrap a new Root Nation: a top-level Unit that is its own RootUnit
     * designation, with an existing Auth.js User as its initial Commander
     * (the one active level-0 AuthorizedUserMembership). The Unit insert, the
     * RootUnit designation, and the Commander membership are one transaction;
     * the deferred database consistency triggers validate the result at commit.
     */
    async createRootNation(input: {
      name: unknown;
      description?: unknown;
      imageRef?: unknown;
      discordInvite?: unknown;
      groupLink?: unknown;
      commanderEmail: unknown;
    }) {
      const actingUserId = await getUserId();
      if (!actingUserId?.trim() || !isWebsiteAdmin({ id: actingUserId })) {
        throw new UnitManagementError("Only a website administrator can create a Root Nation.");
      }

      const profile = validateUnitProfile({
        name: input.name,
        description: input.description,
        imageRef: input.imageRef,
        discordInvite: input.discordInvite,
        groupLink: input.groupLink,
      });
      const email = validateWebsiteAccountEmail(input.commanderEmail);

      try {
        return await db.$transaction(async (tx) => {
          const commander = await tx.user.findUnique({
            where: { email },
            select: { id: true },
          });
          if (!commander) {
            throw new UnitManagementError(
              "The initial administrator must have an existing website account.",
            );
          }

          const duplicate = await tx.rootUnit.findFirst({
            where: { designatedUnit: { name: { equals: profile.name, mode: "insensitive" } } },
            select: { unitId: true },
          });
          if (duplicate) {
            throw new UnitManagementError("A Root Nation with this name already exists.");
          }

          const unitId = `root-${randomUUID()}`;
          // Unit.rootUnitId and RootUnit.unitId reference each other with
          // immediate foreign keys, and the deferred consistency trigger
          // snapshots each row event; one statement satisfies both.
          await tx.$executeRaw`
            WITH root_unit AS (
              INSERT INTO ${table("Unit")}
                ("id", "name", "description", "imageRef", "discordInvite", "groupLink",
                 "rootUnitId", "commanderUserId", "updatedAt")
              VALUES
                (${unitId}, ${profile.name}, ${profile.description}::text, ${profile.imageRef}::text,
                 ${profile.discordInvite}::text, ${profile.groupLink}::text,
                 ${unitId}, ${commander.id}, CURRENT_TIMESTAMP)
              RETURNING "id"
            )
            INSERT INTO ${table("RootUnit")} ("unitId") SELECT "id" FROM root_unit`;
          const membership = await tx.authorizedUserMembership.create({
            data: {
              userId: commander.id,
              unitId,
              authorityLevel: 0,
              createdByUserId: actingUserId,
            },
          });
          // Without origin grants nobody could delegate authority inside the
          // new Nation; the Commander receives the canonical full-root set.
          await tx.permissionGrant.createMany({
            data: ROOT_NATION_COMMANDER_GRANTS.map((grant) => ({
              authorizedUserMembershipId: membership.id,
              permission: grant.permission,
              scope: grant.scope,
              createdByUserId: actingUserId,
            })),
          });

          return tx.unit.findUniqueOrThrow({
            where: { id: unitId },
            select: {
              id: true,
              name: true,
              parentId: true,
              rootUnitId: true,
              commanderUserId: true,
            },
          });
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2003"
        ) {
          throw new UnitManagementError(
            "The acting administrator or initial administrator account no longer exists.",
          );
        }
        throw error;
      }
    },
  };
}
