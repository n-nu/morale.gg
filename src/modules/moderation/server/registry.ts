import "server-only";

import { Prisma, type PrismaClient } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import type { CommunityAuthority } from "@/modules/community-administration/server/authorization";

export class ModerationRegistryError extends Error {}

const playerSelection = {
  id: true,
  playerId: true,
  robloxUsername: true,
} satisfies Prisma.PlayerSelect;

function activeBlacklistWhere(now: Date): Prisma.PlayerBlacklistWhereInput {
  return { removedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] };
}

export async function lockModerationPlayer(
  tx: Prisma.TransactionClient,
  playerId: string,
  schema = "public",
) {
  const table = Prisma.raw(`"${schema.replaceAll('"', '""')}"."Player"`);
  // Every moderation writer takes this same lock before touching registry/status.
  const players = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM ${table} WHERE "id" = ${playerId} FOR UPDATE
  `;
  if (players.length === 0) throw new ModerationRegistryError("Player not found.");
}

function actorData(authority: CommunityAuthority) {
  return {
    actorUserId: authority.userId,
    actorAuthority: authority.kind === "developer" ? "DEVELOPER" as const : "COMMUNITY_ADMINISTRATOR" as const,
    actorRank: authority.kind === "community" ? authority.rank : null,
  };
}

export async function enrollModeratedPlayer(
  tx: Prisma.TransactionClient,
  playerId: string,
  authority: CommunityAuthority,
  reactivate = false,
) {
  const existing = await tx.playerModerationRegistryEntry.findUnique({ where: { playerId } });
  if (!existing) {
    await tx.playerModerationRegistryEntry.create({
      data: { playerId, addedByUserId: authority.userId },
    });
    await tx.communityModerationAction.create({
      data: {
        ...actorData(authority), playerId, actionType: "PLAYER_REGISTRY_ADDED",
        reason: "Registered through a Player moderation operation.",
        resultingState: { archived: false },
      },
    });
  } else if (reactivate && existing.archivedAt) {
    await tx.playerModerationRegistryEntry.update({ where: { playerId }, data: { archivedAt: null } });
    await tx.communityModerationAction.create({
      data: {
        ...actorData(authority), playerId, actionType: "PLAYER_REGISTRY_RESTORED",
        reason: "Restored to active management through a blacklist operation.",
        previousState: { archived: true }, resultingState: { archived: false },
      },
    });
  }
}

export function moderationRegistry(dependencies: {
  db?: PrismaClient;
  getAuthority?: () => Promise<CommunityAuthority | null>;
  schema?: string;
} = {}) {
  const db = dependencies.db ?? prisma;
  const getAuthority = dependencies.getAuthority ?? (async () => {
    const { requireCommunityAuthority } = await import("@/modules/community-administration/server/authorization");
    return requireCommunityAuthority();
  });

  async function requireAuthority() {
    const authority = await getAuthority();
    if (!authority) throw new ModerationRegistryError("Community moderation authority is required.");
    return authority;
  }

  async function changeMembership(playerId: string, operation: "add" | "archive" | "restore") {
    const authority = await requireAuthority();
    if (!playerId.trim()) throw new ModerationRegistryError("Player is required.");
    return db.$transaction(async (tx) => {
      if (authority.kind === "community") {
        const assignment = await tx.communityAdministratorAssignment.findFirst({
          where: { userId: authority.userId, revokedAt: null },
          select: { rank: true },
        });
        if (!assignment) throw new ModerationRegistryError("Community moderation authority is required.");
        authority.rank = assignment.rank;
      }
      await lockModerationPlayer(tx, playerId, dependencies.schema);
      const current = await tx.playerModerationRegistryEntry.findUnique({ where: { playerId } });
      if (operation === "add" && current) {
        throw new ModerationRegistryError(current.archivedAt
          ? "This Player is already registered. Restore the archived entry instead."
          : "This Player is already in the moderation registry.");
      }
      if (operation !== "add" && !current) throw new ModerationRegistryError("Registry entry not found.");
      if (operation === "archive" && current?.archivedAt) throw new ModerationRegistryError("Entry is already archived.");
      if (operation === "restore" && !current?.archivedAt) throw new ModerationRegistryError("Entry is not archived.");
      if (operation === "archive") {
        const active = await tx.playerBlacklist.findFirst({ where: { playerId, ...activeBlacklistWhere(new Date()) } });
        if (active) throw new ModerationRegistryError("Currently blacklisted Players cannot be archived.");
      }
      const entry = operation === "add"
        ? await tx.playerModerationRegistryEntry.create({ data: { playerId, addedByUserId: authority.userId } })
        : await tx.playerModerationRegistryEntry.update({
            where: { playerId }, data: { archivedAt: operation === "archive" ? new Date() : null },
          });
      await tx.communityModerationAction.create({
        data: {
          ...actorData(authority), playerId,
          actionType: operation === "add" ? "PLAYER_REGISTRY_ADDED"
            : operation === "archive" ? "PLAYER_REGISTRY_ARCHIVED" : "PLAYER_REGISTRY_RESTORED",
          reason: operation === "add" ? "Added to the moderation registry."
            : operation === "archive" ? "Archived from active registry management." : "Restored to active registry management.",
          previousState: current ? { archived: current.archivedAt !== null } : undefined,
          resultingState: { archived: entry.archivedAt !== null },
        },
      });
      return entry;
    });
  }

  return {
    add: (playerId: string) => changeMembership(playerId, "add"),
    archive: (playerId: string) => changeMembership(playerId, "archive"),
    restore: (playerId: string) => changeMembership(playerId, "restore"),
    async searchPlayers(search: string) {
      await requireAuthority();
      const query = search.trim().slice(0, 128);
      if (!query) return [];
      return db.player.findMany({
        where: { OR: [
          { playerId: { contains: query, mode: "insensitive" } },
          { robloxUsername: { contains: query, mode: "insensitive" } },
        ] },
        select: { ...playerSelection, moderationRegistryEntry: { select: { archivedAt: true } } },
        orderBy: [{ robloxUsername: "asc" }, { playerId: "asc" }],
        take: 30,
      });
    },
    async list(options: { query?: string; status?: string; classification?: string; archived?: boolean; page?: number } = {}) {
      await requireAuthority();
      const query = options.query?.trim().slice(0, 128);
      const active = activeBlacklistWhere(new Date());
      const where: Prisma.PlayerWhereInput = {
        moderationRegistryEntry: { is: { archivedAt: options.archived ? { not: null } : null } },
        ...(query ? { OR: [
          { playerId: { contains: query, mode: "insensitive" } },
          { robloxUsername: { contains: query, mode: "insensitive" } },
        ] } : {}),
        ...(options.status === "active" ? { blacklistRecords: { some: active } } : {}),
        ...(options.status === "inactive" ? { blacklistRecords: { none: active } } : {}),
        ...(options.status === "invalidated" ? { invalidations: { some: { restoredAt: null } } } : {}),
      };
      if (options.classification === "CHEATING" || options.classification === "OTHER") {
        where.AND = { blacklistRecords: { some: { ...active, classification: options.classification } } };
      }
      const total = await db.player.count({ where });
      const pageCount = Math.max(1, Math.ceil(total / 30));
      const page = Math.min(pageCount, Math.max(1, Math.trunc(options.page ?? 1) || 1));
      const players = await db.player.findMany({
        where,
        select: {
          ...playerSelection,
          moderationRegistryEntry: { select: { addedAt: true, archivedAt: true, addedBy: { select: { id: true, name: true } } } },
          blacklistRecords: { where: active, take: 1, select: { id: true, classification: true, expiresAt: true } },
          _count: { select: { invalidations: { where: { restoredAt: null } } } },
        },
        orderBy: [{ robloxUsername: "asc" }, { playerId: "asc" }],
        skip: (page - 1) * 30, take: 30,
      });
      return { players, page, pageCount, total };
    },
  };
}
