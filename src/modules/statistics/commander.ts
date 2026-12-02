import "server-only";

import type { AuditUnitType } from "@prisma/client";

import {
  getEffectiveFinalizedAuditObservations,
  type EffectiveFinalizedAuditObservation,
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

type RawTotals = {
  kills: number;
  deaths: number;
  assists: number;
  tickets: number;
  flagCaptures: number;
  flagLosses: number;
  stars: number;
  playerCount: number;
};

export type CommanderUnitStatistics = {
  unitType: AuditUnitType;
  battlesCommanded: number;
  distinctEvents?: number;
  totals: Omit<RawTotals, "playerCount">;
  killDeathRatio: RatioMetric;
  averagesPerBattle: RawTotals;
  averageKillDeathRatio: RatioMetric;
  canonicalStats?: Record<string, { canonicalRate: number | null; qualifyingEventCount: number; validObservationCount: number }>;
};

export type CommanderPlayerStatistics = {
  gamePlayerId: string;
  unitTypes: CommanderUnitStatistics[];
};

export type CommanderStatistics = {
  window: StatisticsWindow;
  players: CommanderPlayerStatistics[];
};

function emptyTotals(): RawTotals {
  return { kills: 0, deaths: 0, assists: 0, tickets: 0, flagCaptures: 0, flagLosses: 0, stars: 0, playerCount: 0 };
}

function addObservationTotals(totals: RawTotals, observation: {
  unitResults: { tickets: number | null; flagCaptures: number | null; flagLosses: number | null; stars: number | null };
  playerResults: Array<{ kills: number; deaths: number; assists: number }>;
}): void {
  totals.kills += observation.playerResults.reduce((sum, result) => sum + result.kills, 0);
  totals.deaths += observation.playerResults.reduce((sum, result) => sum + result.deaths, 0);
  totals.assists += observation.playerResults.reduce((sum, result) => sum + result.assists, 0);
  totals.tickets += observation.unitResults.tickets ?? 0;
  totals.flagCaptures += observation.unitResults.flagCaptures ?? 0;
  totals.flagLosses += observation.unitResults.flagLosses ?? 0;
  totals.stars += observation.unitResults.stars ?? 0;
  totals.playerCount += observation.playerResults.length;
}

export function buildCommanderPlayerStatistics(
  observations: readonly EffectiveFinalizedAuditObservation[],
): CommanderPlayerStatistics[] {
  const aggregates = new Map<string, Map<AuditUnitType, { battles: number; eventIds: Set<string>; totals: RawTotals }>>();

  for (const observation of observations) {
    if (observation.commanderGamePlayerId === null || observation.unitType === null) continue;
    const byType = aggregates.get(observation.commanderGamePlayerId) ?? new Map();
    const aggregate = byType.get(observation.unitType) ?? { battles: 0, eventIds: new Set<string>(), totals: emptyTotals() };
    aggregate.battles += 1;
    aggregate.eventIds.add(observation.eventId);
    addObservationTotals(aggregate.totals, observation);
    byType.set(observation.unitType, aggregate);
    aggregates.set(observation.commanderGamePlayerId, byType);
  }

  return [...aggregates.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([gamePlayerId, byType]) => ({
    gamePlayerId,
    unitTypes: [...byType.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([unitType, aggregate]) => {
      const totals = {
        kills: aggregate.totals.kills,
        deaths: aggregate.totals.deaths,
        assists: aggregate.totals.assists,
        tickets: aggregate.totals.tickets,
        flagCaptures: aggregate.totals.flagCaptures,
        flagLosses: aggregate.totals.flagLosses,
        stars: aggregate.totals.stars,
      };
      const averagesPerBattle = Object.fromEntries(
        Object.entries(aggregate.totals).map(([key, value]) => [key, value / aggregate.battles]),
      ) as RawTotals;
      return {
        unitType,
        battlesCommanded: aggregate.battles,
        distinctEvents: aggregate.eventIds.size,
        totals,
        killDeathRatio: deriveRatio(totals.kills, totals.deaths, "K"),
        averagesPerBattle,
        averageKillDeathRatio: deriveRatio(totals.kills, totals.deaths, "K"),
      };
    }),
  }));
}

export async function getCommanderStatistics(
  window: StatisticsWindow = DEFAULT_STATISTICS_WINDOW,
  now: Date = new Date(),
  gameVersionId?: string,
  filters: { eventType?: string; unitType?: AuditUnitType | "ALL"; hideLowSamples?: boolean } = {},
): Promise<CommanderStatistics> {
  const version = gameVersionId ? await resolvePublicGameVersion(gameVersionId, now) : null;
  if (gameVersionId && !version) return { window, players: [] };
  const range = getStatisticsWindowRange(window, now, version ? {
    start: version.effectiveAt,
    end: version.endAt,
  } : undefined);
  const eventTimes = await getCanonicalEventTimes(undefined, version?.id);
  const eventIds = eventTimes.filter(({ occurredAt }) => isEventTimeInStatisticsWindow(occurredAt, range)).map(({ eventId }) => eventId);
  const source = await getEffectiveFinalizedAuditObservations(eventIds, version?.id);
  const observations = source.observations.filter((observation) => {
    if (filters.eventType && observation.eventType !== filters.eventType) return false;
    if (filters.unitType && filters.unitType !== "ALL" && observation.unitType !== filters.unitType) return false;
    return true;
  });
  let players = buildCommanderPlayerStatistics(observations);
  for (const player of players) {
    for (const stats of player.unitTypes) {
      const companyObservations = observations.filter((observation) =>
        observation.commanderGamePlayerId === player.gamePlayerId
        && observation.unitType === stats.unitType,
      );
      stats.canonicalStats = {
        kills: aggregateCanonicalFixedStat(companyObservations, (observation) =>
          (observation.playerResults ?? []).map((result) => result.kills)),
        tickets: aggregateCanonicalFixedStat(companyObservations, (observation) =>
          observation.unitResults?.tickets == null ? [] : [observation.unitResults.tickets]),
        flagCaptures: aggregateCanonicalFixedStat(companyObservations, (observation) =>
          observation.unitResults?.flagCaptures == null ? [] : [observation.unitResults.flagCaptures]),
        flagLosses: aggregateCanonicalFixedStat(companyObservations, (observation) =>
          observation.unitResults?.flagLosses == null ? [] : [observation.unitResults.flagLosses]),
        stars: aggregateCanonicalFixedStat(companyObservations, (observation) =>
          observation.unitResults?.stars == null ? [] : [observation.unitResults.stars]),
      };
    }
  }
  if (filters.hideLowSamples === true) {
    players = players.map((player) => ({
      ...player,
      unitTypes: player.unitTypes.filter((stats) =>
        stats.distinctEvents !== undefined && stats.distinctEvents >= 15,
      ),
    })).filter((player) => player.unitTypes.length > 0);
  }
  return {
    window,
    players,
  };
}