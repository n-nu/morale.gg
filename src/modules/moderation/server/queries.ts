import "server-only";

import { prisma } from "@/lib/prisma";

export async function getActiveBlacklistForPlayer(playerId: string) {
  const now = new Date();
  return prisma.playerBlacklist.findFirst({
    where: {
      playerId,
      removedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    orderBy: [{ effectiveAt: "desc" }, { id: "desc" }],
  });
}

export async function getActiveBlacklistStatusByPlayerIds(playerIds: string[]) {
  const uniqueIds = [...new Set(playerIds)];
  if (uniqueIds.length === 0) return new Map<string, "CHEATING" | "OTHER">();
  const records = await prisma.playerBlacklist.findMany({
    where: {
      playerId: { in: uniqueIds },
      removedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
    select: { playerId: true, classification: true },
  });
  return new Map(records.map((record) => [record.playerId, record.classification]));
}

export async function getInvalidatedEventIds(playerId: string) {
  const records = await prisma.playerEventInvalidation.findMany({
    where: { playerId, restoredAt: null },
    select: { eventId: true },
  });
  return new Set(records.map((record) => record.eventId));
}

export async function getInvalidatedPlayerIdsForEvent(eventId: string) {
  const records = await prisma.playerEventInvalidation.findMany({
    where: { eventId, restoredAt: null },
    select: { player: { select: { playerId: true } } },
  });
  return new Set(records.map((record) => record.player.playerId));
}

export async function listPlayersWithModerationState(search = "") {
  const query = search.trim().slice(0, 128);
  const now = new Date();
  return prisma.player.findMany({
    where: query ? {
      OR: [
        { playerId: { contains: query, mode: "insensitive" } },
        { robloxUsername: { contains: query, mode: "insensitive" } },
      ],
    } : undefined,
    select: {
      id: true,
      playerId: true,
      robloxUsername: true,
      robloxAvatarUrl: true,
      blacklistRecords: {
        where: { removedAt: null },
        orderBy: [{ effectiveAt: "desc" }, { id: "desc" }],
        take: 1,
        select: { id: true, classification: true, expiresAt: true, effectiveAt: true, removedAt: true },
      },
      invalidations: {
        where: { restoredAt: null },
        select: { eventId: true },
      },
    },
    orderBy: [{ robloxUsername: "asc" }, { playerId: "asc" }],
    take: 100,
  }).then((players) => players.map((player) => {
    const latest = player.blacklistRecords[0];
    const activeBlacklist = latest && (latest.expiresAt === null || latest.expiresAt > now) ? latest : null;
    return { ...player, activeBlacklist };
  }));
}

export async function getPlayerModerationDetails(playerId: string) {
  const [player, notes, history, invalidations, blacklists] = await Promise.all([
    prisma.player.findUnique({
      where: { id: playerId },
      select: { id: true, playerId: true, robloxUsername: true, robloxAvatarUrl: true },
    }),
    prisma.playerModerationNote.findMany({
      where: { playerId },
      orderBy: [{ revision: "desc" }],
      take: 100,
    }),
    prisma.communityModerationAction.findMany({
      where: { playerId },
      include: { actor: { select: { id: true, name: true, email: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 200,
    }),
    prisma.playerEventInvalidation.findMany({
      where: { playerId },
      include: {
        event: { select: { id: true, name: true, scheduledAt: true, eventType: true, gameVersion: { select: { id: true, name: true } } } },
      },
      orderBy: [{ invalidatedAt: "desc" }],
    }),
    prisma.playerBlacklist.findMany({
      where: { playerId },
      orderBy: [{ effectiveAt: "desc" }, { id: "desc" }],
    }),
  ]);
  return player ? { player, notes, history, invalidations, blacklists } : null;
}

export async function listPlayerModeratedEvents(playerId: string) {
  const results = await prisma.auditPlayerResult.findMany({
    where: {
      playerId,
      audit: { lifecycle: "FINAL" },
    },
    select: {
      audit: {
        select: {
          id: true,
          atomicEventUnit: {
            select: {
              eventParticipation: {
                select: {
                  event: {
                    select: {
                      id: true,
                      name: true,
                      scheduledAt: true,
                      eventType: true,
                      gameVersion: { select: { id: true, name: true } },
                    },
                  },
                },
              },
            },
          },
        },
      },
      kills: true,
      deaths: true,
      assists: true,
    },
  });
  const events = new Map<string, {
    eventId: string;
    name: string;
    scheduledAt: Date;
    eventType: string;
    gameVersionId: string;
    gameVersionName: string;
    auditCount: number;
    kills: number;
    deaths: number;
    assists: number;
  }>();
  for (const result of results) {
    const event = result.audit.atomicEventUnit.eventParticipation.event;
    const current = events.get(event.id) ?? {
      eventId: event.id,
      name: event.name,
      scheduledAt: event.scheduledAt,
      eventType: event.eventType,
      gameVersionId: event.gameVersion.id,
      gameVersionName: event.gameVersion.name,
      auditCount: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
    };
    current.auditCount += 1;
    current.kills += result.kills;
    current.deaths += result.deaths;
    current.assists += result.assists;
    events.set(event.id, current);
  }
  const eventIds = [...events.keys()];
  const invalidations = eventIds.length === 0
    ? []
    : await prisma.playerEventInvalidation.findMany({
        where: { playerId, eventId: { in: eventIds }, restoredAt: null },
        select: { eventId: true },
      });
  const invalidatedEventIds = new Set(invalidations.map((record) => record.eventId));
  return [...events.values()].sort((left, right) =>
    right.scheduledAt.getTime() - left.scheduledAt.getTime()
    || left.eventId.localeCompare(right.eventId),
  ).map((event) => ({
    ...event,
    invalidated: invalidatedEventIds.has(event.eventId),
  }));
}
