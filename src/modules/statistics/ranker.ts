import "server-only";

import type { AuditUnitType } from "@prisma/client";

import {
  getEffectiveFinalizedAuditObservations,
  type EffectiveFinalizedAuditRankerAggregate,
} from "@/modules/audits/server/statistics-source";
import { getCanonicalEventTimes } from "@/modules/events/server/statistics-source";

import { deriveRatio, type RatioMetric } from "./ratios";
import { resolvePublicGameVersion } from "@/modules/game-versions/server";
import {
  DEFAULT_STATISTICS_WINDOW,
  getStatisticsWindowRange,
  isEventTimeInStatisticsWindow,
  type StatisticsWindow,
} from "./windows";

export type RankerUnitTypeStatistics = {
  unitType: AuditUnitType;
  totals: { kills: number; deaths: number; assists: number };
  averagesPerAuditAppearance: { kills: number; deaths: number; assists: number };
  killDeathRatio: RatioMetric;
  killAssistDeathRatio: RatioMetric;
  auditAppearances: number;
};

export type RankerPlayerStatistics = {
  gamePlayerId: string;
  distinctEvents: number;
  unitTypes: RankerUnitTypeStatistics[];
};

export type RankerStatistics = {
  window: StatisticsWindow;
  players: RankerPlayerStatistics[];
};

export function buildRankerPlayerStatistics(
  aggregates: readonly EffectiveFinalizedAuditRankerAggregate[],
): RankerPlayerStatistics[] {
  const players = new Map<string, { distinctEvents: number; unitTypes: RankerUnitTypeStatistics[] }>();
  for (const aggregate of aggregates) {
    const appearances = aggregate.auditAppearances;
    const unitStatistics: RankerUnitTypeStatistics = {
      unitType: aggregate.unitType,
      totals: {
        kills: aggregate.kills,
        deaths: aggregate.deaths,
        assists: aggregate.assists,
      },
      averagesPerAuditAppearance: {
        kills: aggregate.kills / appearances,
        deaths: aggregate.deaths / appearances,
        assists: aggregate.assists / appearances,
      },
      killDeathRatio: deriveRatio(aggregate.kills, aggregate.deaths, "K"),
      killAssistDeathRatio: deriveRatio(aggregate.kills + aggregate.assists, aggregate.deaths, "K+A"),
      auditAppearances: appearances,
    };
    const playerStatistics = players.get(aggregate.gamePlayerId) ?? {
      distinctEvents: aggregate.distinctEvents,
      unitTypes: [],
    };
    playerStatistics.unitTypes.push(unitStatistics);
    players.set(aggregate.gamePlayerId, playerStatistics);
  }

  return [...players.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([gamePlayerId, playerStatistics]) => ({
      gamePlayerId,
      distinctEvents: playerStatistics.distinctEvents,
      unitTypes: playerStatistics.unitTypes.sort((left, right) => left.unitType.localeCompare(right.unitType)),
    }));
}

export async function getRankerStatistics(
  window: StatisticsWindow = DEFAULT_STATISTICS_WINDOW,
  now: Date = new Date(),
  gameVersionId?: string,
): Promise<RankerStatistics> {
  const version = gameVersionId ? await resolvePublicGameVersion(gameVersionId, now) : null;
  if (gameVersionId && !version) return { window, players: [] };
  const range = getStatisticsWindowRange(window, now, version ? {
    start: version.effectiveAt,
    end: version.endAt,
  } : undefined);
  const eventTimes = await getCanonicalEventTimes(undefined, version?.id);
  const selectedEventIds = eventTimes
    .filter(({ occurredAt }) => isEventTimeInStatisticsWindow(occurredAt, range))
    .map(({ eventId }) => eventId);
  const source = await getEffectiveFinalizedAuditObservations(selectedEventIds, version?.id);

  return {
    window,
    players: buildRankerPlayerStatistics(source.rankerAggregates),
  };
}
