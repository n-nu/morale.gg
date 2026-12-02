import "server-only";

import type { EffectiveFinalizedAuditObservation } from "@/modules/audits/server/statistics-source";
import { prisma } from "@/lib/prisma";

export async function getCompetitiveModerationEligibility(
  gamePlayerIds: readonly string[],
): Promise<{ blacklistedGamePlayerIds: Set<string>; invalidatedByGamePlayerId: Map<string, Set<string>> }> {
  const uniqueIds = [...new Set(gamePlayerIds)];
  if (uniqueIds.length === 0) {
    return { blacklistedGamePlayerIds: new Set(), invalidatedByGamePlayerId: new Map() };
  }

  const [players, invalidations] = await Promise.all([
    prisma.player.findMany({
      where: { playerId: { in: uniqueIds } },
      select: {
        playerId: true,
        blacklistRecords: {
          where: {
            removedAt: null,
            OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
          },
          select: { id: true },
          take: 1,
        },
      },
    }),
    prisma.playerEventInvalidation.findMany({
      where: {
        restoredAt: null,
        player: { playerId: { in: uniqueIds } },
      },
      select: { eventId: true, player: { select: { playerId: true } } },
    }),
  ]);

  const blacklistedGamePlayerIds = new Set(
    players
      .filter((player) => Array.isArray(player.blacklistRecords) && player.blacklistRecords.length > 0)
      .map((player) => player.playerId),
  );
  const invalidatedByGamePlayerId = new Map<string, Set<string>>();
  for (const invalidation of invalidations) {
    const gamePlayerId = invalidation.player.playerId;
    const eventIds = invalidatedByGamePlayerId.get(gamePlayerId) ?? new Set<string>();
    eventIds.add(invalidation.eventId);
    invalidatedByGamePlayerId.set(gamePlayerId, eventIds);
  }
  return { blacklistedGamePlayerIds, invalidatedByGamePlayerId };
}

export function filterCompetitiveObservations(
  observations: readonly EffectiveFinalizedAuditObservation[],
  eligibility: Awaited<ReturnType<typeof getCompetitiveModerationEligibility>>,
): EffectiveFinalizedAuditObservation[] {
  return observations.flatMap((observation) => {
    const invalidatedGamePlayerIds = new Set(
      [...eligibility.invalidatedByGamePlayerId.entries()]
        .filter(([, eventIds]) => eventIds.has(observation.eventId))
        .map(([gamePlayerId]) => gamePlayerId),
    );
    const playerResults = observation.playerResults.filter((result) =>
      !eligibility.blacklistedGamePlayerIds.has(result.gamePlayerId)
      && !invalidatedGamePlayerIds.has(result.gamePlayerId),
    );
    return playerResults.length === observation.playerResults.length
      ? [observation]
      : [{
          ...observation,
          playerResults,
        }];
  });
}
