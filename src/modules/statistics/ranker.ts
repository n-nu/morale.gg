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
import { aggregateCanonicalFixedStat } from "./canonical-rate";
import {
  filterCompetitiveObservations,
  getCompetitiveModerationEligibility,
} from "@/modules/moderation/server/eligibility";

export type RankerUnitTypeStatistics = {
  unitType: AuditUnitType;
  totals: { kills: number; deaths: number; assists: number };
  averagesPerAuditAppearance: { kills: number; deaths: number; assists: number };
  killDeathRatio: RatioMetric;
  killAssistDeathRatio: RatioMetric;
  auditAppearances: number;
  canonicalStats?: Record<string, { canonicalRate: number | null; qualifyingEventCount: number; validObservationCount: number }>;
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

export function buildRankerPlayerStatisticsFromObservations(
  observations: readonly import("@/modules/audits/server/statistics-source").EffectiveFinalizedAuditObservation[],
  eventType?: string,
  unitType?: AuditUnitType | "ALL",
): RankerPlayerStatistics[] {
  const players = new Map<string, Map<AuditUnitType, {
    kills: number;
    deaths: number;
    assists: number;
    auditAppearances: number;
    eventIds: Set<string>;
  }>>();
  for (const observation of observations) {
    if (eventType && observation.eventType !== eventType) continue;
    if (unitType && unitType !== "ALL" && observation.unitType !== unitType) continue;
    if (observation.unitType === null) continue;
    for (const playerResult of observation.playerResults) {
      const byType = players.get(playerResult.gamePlayerId) ?? new Map();
      const aggregate = byType.get(observation.unitType) ?? {
        kills: 0,
        deaths: 0,
        assists: 0,
        auditAppearances: 0,
        eventIds: new Set<string>(),
      };
      aggregate.kills += playerResult.kills;
      aggregate.deaths += playerResult.deaths;
      aggregate.assists += playerResult.assists;
      aggregate.auditAppearances += 1;
      aggregate.eventIds.add(observation.eventId);
      byType.set(observation.unitType, aggregate);
      players.set(playerResult.gamePlayerId, byType);
    }
  }
  return [...players.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([gamePlayerId, byType]) => {
    const distinctEvents = new Set<string>();
    for (const aggregate of byType.values()) {
      for (const eventId of aggregate.eventIds) distinctEvents.add(eventId);
    }
    return {
      gamePlayerId,
      distinctEvents: distinctEvents.size,
      unitTypes: [...byType.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([unitTypeValue, aggregate]) => ({
        unitType: unitTypeValue,
        totals: { kills: aggregate.kills, deaths: aggregate.deaths, assists: aggregate.assists },
        averagesPerAuditAppearance: {
          kills: aggregate.kills / aggregate.auditAppearances,
          deaths: aggregate.deaths / aggregate.auditAppearances,
          assists: aggregate.assists / aggregate.auditAppearances,
        },
        killDeathRatio: deriveRatio(aggregate.kills, aggregate.deaths, "K"),
        killAssistDeathRatio: deriveRatio(aggregate.kills + aggregate.assists, aggregate.deaths, "K+A"),
        auditAppearances: aggregate.auditAppearances,
      })),
    };
  });
}

export async function getRankerStatistics(
  window: StatisticsWindow = DEFAULT_STATISTICS_WINDOW,
  now: Date = new Date(),
  gameVersionId?: string,
  filters: { eventType?: string; unitType?: AuditUnitType | "ALL"; hideLowSamples?: boolean } = {},
): Promise<RankerStatistics> {
  const version = gameVersionId ? await resolvePublicGameVersion(gameVersionId, now) : null;
  if (gameVersionId && !version) return { window, players: [] };
  const range = getStatisticsWindowRange(window, now, version ? {
    start: version.startAt,
    end: version.endAt,
  } : undefined);
  const eventTimes = await getCanonicalEventTimes(undefined, version?.id);
  const selectedEventIds = eventTimes
    .filter(({ occurredAt }) => isEventTimeInStatisticsWindow(occurredAt, range))
    .map(({ eventId }) => eventId);
  const source = await getEffectiveFinalizedAuditObservations(selectedEventIds, version?.id);
  const gamePlayerIds = [...new Set(source.observations.flatMap((observation) =>
    observation.playerResults.map((result) => result.gamePlayerId),
  ))];
  const moderation = await getCompetitiveModerationEligibility(gamePlayerIds);
  const competitiveObservations = filterCompetitiveObservations(source.observations, moderation);
  if (filters.eventType || filters.unitType) {
    let players = buildRankerPlayerStatisticsFromObservations(
      competitiveObservations,
      filters.eventType,
      filters.unitType,
    );
    if (filters.hideLowSamples === true) {
      players = players.filter((player) => player.distinctEvents >= 15);
    }
    for (const player of players) {
      for (const stats of player.unitTypes) {
        const observations = source.observations.filter((observation) =>
          observation.unitType === stats.unitType
          && observation.playerResults.some((result) => result.gamePlayerId === player.gamePlayerId),
        );
        stats.canonicalStats = {
          kills: aggregateCanonicalFixedStat(observations, (observation) =>
            (observation.playerResults ?? [])
              .filter((result) => result.gamePlayerId === player.gamePlayerId)
              .map((result) => result.kills)),
          deaths: aggregateCanonicalFixedStat(observations, (observation) =>
            (observation.playerResults ?? [])
              .filter((result) => result.gamePlayerId === player.gamePlayerId)
              .map((result) => result.deaths)),
        };
      }
    }
    return { window, players };
  }

  let players = buildRankerPlayerStatisticsFromObservations(competitiveObservations);
  if (filters.hideLowSamples === true) {
    players = players.filter((player) => player.distinctEvents >= 15);
  }
  for (const player of players) {
    for (const stats of player.unitTypes) {
      const observations = source.observations.filter((observation) =>
        observation.unitType === stats.unitType
        && observation.playerResults.some((result) => result.gamePlayerId === player.gamePlayerId),
      );
      stats.canonicalStats = {
        kills: aggregateCanonicalFixedStat(observations, (observation) =>
          (observation.playerResults ?? [])
            .filter((result) => result.gamePlayerId === player.gamePlayerId)
            .map((result) => result.kills)),
        deaths: aggregateCanonicalFixedStat(observations, (observation) =>
          (observation.playerResults ?? [])
            .filter((result) => result.gamePlayerId === player.gamePlayerId)
            .map((result) => result.deaths)),
      };
    }
  }
  return {
    window,
    players,
  };
}
