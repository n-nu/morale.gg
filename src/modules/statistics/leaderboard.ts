import "server-only";

import { getPlayerIdentityPresentationBatch } from "@/modules/players/server/queries";

import { getCommanderStatistics } from "./commander";
import { getGeneralStatistics } from "./general";
import {
  LEADERBOARD_UNIT_TYPES,
  type LeaderboardBoard,
  type LeaderboardData,
  type LeaderboardPartition,
  type LeaderboardRow,
  type LeaderboardUnitType,
  filterLeaderboardRowsByEventThreshold,
} from "./leaderboard-model";
import { getRankerStatistics } from "./ranker";
import { getDirectUnitPerformanceForAllUnits } from "./unit";
import {
  DEFAULT_STATISTICS_WINDOW,
  type StatisticsWindow,
} from "./windows";
import { getEffectiveFinalizedAuditObservations } from "@/modules/audits/server/statistics-source";
import { getCanonicalEventTimes } from "@/modules/events/server/statistics-source";
import { getStatisticsWindowRange, isEventTimeInStatisticsWindow } from "./windows";
import { resolvePublicGameVersion, listPublicGameStatDefinitions } from "@/modules/game-versions/server";
import { aggregateCanonicalDynamicStats } from "./canonical-rate";

export type LeaderboardFilters = {
  eventType?: string;
  unitType?: LeaderboardUnitType | "ALL";
  hideLowSamples?: boolean;
};

function playerSubject(gamePlayerId: string): LeaderboardRow["subject"] {
  return {
    kind: "player",
    gamePlayerId,
    robloxUsername: null,
    robloxAvatarUrl: null,
  };
}

function partitionByType(entries: Array<{ unitType: LeaderboardUnitType; row: LeaderboardRow }>): LeaderboardPartition[] {
  return LEADERBOARD_UNIT_TYPES.map((unitType) => ({
    unitType,
    rows: entries.filter((entry) => entry.unitType === unitType).map((entry) => entry.row),
  }));
}

async function getPlayersBoard(window: StatisticsWindow, now: Date, gameVersionId?: string, filters: LeaderboardFilters = {}): Promise<LeaderboardPartition[]> {
  const ranker = await getRankerStatistics(window, now, gameVersionId, filters);
  return partitionByType(
    ranker.players.flatMap((player) =>
      player.unitTypes.map((stats) => ({
        unitType: stats.unitType,
        row: {
          subject: playerSubject(player.gamePlayerId),
          metrics: {
            audits: { kind: "count", value: stats.auditAppearances },
            events: { kind: "count", value: player.distinctEvents },
            kills: { kind: "count", value: stats.totals.kills },
            deaths: { kind: "count", value: stats.totals.deaths },
            assists: { kind: "count", value: stats.totals.assists },
            kd: { kind: "ratio", ratio: stats.killDeathRatio },
            kad: { kind: "ratio", ratio: stats.killAssistDeathRatio },
            killsPerAudit: { kind: "average", value: stats.averagesPerAuditAppearance.kills },
          },
        },
      })),
    ),
  );
}

async function getCommandersBoard(window: StatisticsWindow, now: Date, gameVersionId?: string, filters: LeaderboardFilters = {}): Promise<LeaderboardPartition[]> {
  const commander = await getCommanderStatistics(window, now, gameVersionId, filters);
  return partitionByType(
    commander.players.flatMap((player) =>
      player.unitTypes.map((stats) => ({
        unitType: stats.unitType,
        row: {
          subject: playerSubject(player.gamePlayerId),
          metrics: {
            battles: { kind: "count", value: stats.battlesCommanded },
            events: { kind: "count", value: stats.distinctEvents ?? stats.battlesCommanded },
            kd: { kind: "ratio", ratio: stats.killDeathRatio },
            kills: { kind: "count", value: stats.totals.kills },
            tickets: { kind: "count", value: stats.totals.tickets },
            flagCaptures: { kind: "count", value: stats.totals.flagCaptures },
            flagLosses: { kind: "count", value: stats.totals.flagLosses },
            stars: { kind: "count", value: stats.totals.stars },
            averagePlayers: { kind: "average", value: stats.averagesPerBattle.playerCount },
          },
        },
      })),
    ),
  );
}

async function getGeneralsBoard(window: StatisticsWindow, now: Date, gameVersionId?: string, filters: LeaderboardFilters = {}): Promise<LeaderboardPartition[]> {
  const general = await getGeneralStatistics(window, now, gameVersionId, filters);
  return [{
    unitType: null,
    rows: general.players.map((player) => ({
      subject: playerSubject(player.gamePlayerId),
      metrics: {
        commands: { kind: "count", value: player.qualifyingGroupsCommanded },
        events: { kind: "count", value: player.distinctEventsCommanded },
        atomicUnits: { kind: "count", value: player.totalAtomicUnitsCommanded },
        regular: { kind: "count", value: player.atomicUnitsByType.REGULAR },
        rifles: { kind: "count", value: player.atomicUnitsByType.RIFLES },
        cavalry: { kind: "count", value: player.atomicUnitsByType.CAVALRY },
        artillery: { kind: "count", value: player.atomicUnitsByType.ARTILLERY },
      },
    })),
  }];
}

async function getUnitsBoard(window: StatisticsWindow, now: Date, gameVersionId?: string, filters: LeaderboardFilters = {}): Promise<LeaderboardPartition[]> {
  const performance = await getDirectUnitPerformanceForAllUnits(window, now, gameVersionId, filters);
  return partitionByType(
    performance.units.flatMap((unit) =>
      unit.unitTypes.map((stats) => ({
        unitType: stats.unitType,
        row: {
          subject: { kind: "unit", unitId: unit.unitId, unitName: unit.unitName || "Unnamed Unit" },
          metrics: {
            audits: { kind: "count", value: stats.auditCount },
            events: { kind: "count", value: stats.distinctEvents ?? stats.auditCount },
            kd: { kind: "ratio", ratio: stats.killDeathRatio },
            kills: { kind: "count", value: stats.totals.kills },
            deaths: { kind: "count", value: stats.totals.deaths },
            tickets: { kind: "count", value: stats.totals.tickets },
            flagCaptures: { kind: "count", value: stats.totals.flagCaptures },
            flagLosses: { kind: "count", value: stats.totals.flagLosses },
            stars: { kind: "count", value: stats.totals.stars },
          },
        },
      })),
    ),
  );
}

const BOARD_READERS: Record<LeaderboardBoard, (window: StatisticsWindow, now: Date, gameVersionId?: string, filters?: LeaderboardFilters) => Promise<LeaderboardPartition[]>> = {
  players: getPlayersBoard,
  commanders: getCommandersBoard,
  generals: getGeneralsBoard,
  units: getUnitsBoard,
};

async function getFilteredLeaderboardObservations(
  window: StatisticsWindow,
  now: Date,
  gameVersionId: string | undefined,
  eventType: string | undefined,
) {
  const version = gameVersionId ? await resolvePublicGameVersion(gameVersionId, now) : null;
  if (gameVersionId && !version) {
    return { observations: [], rankerAggregates: [], commandGroupDescendants: [] };
  }
  const range = getStatisticsWindowRange(window, now, version ? {
    start: version.effectiveAt,
    end: version.endAt,
  } : undefined);
  const eventTimes = await getCanonicalEventTimes(undefined, version?.id);
  const eventIds = eventTimes
    .filter(({ occurredAt }) => isEventTimeInStatisticsWindow(occurredAt, range))
    .map(({ eventId }) => eventId);
  const source = await getEffectiveFinalizedAuditObservations(eventIds, version?.id);
  if (!eventType) return source;
  return {
    ...source,
    observations: source.observations.filter((observation) =>
      observation.eventType === eventType,
    ),
  };
}

function mergeAllUnitTypePartitions(partitions: LeaderboardPartition[]): LeaderboardRow[] {
  const rowsBySubject = new Map<string, LeaderboardRow>();
  for (const partition of partitions) {
    for (const row of partition.rows) {
      const key = row.subject.kind === "player"
        ? `player:${row.subject.gamePlayerId}`
        : `unit:${row.subject.unitId}`;
      const existing = rowsBySubject.get(key);
      if (!existing) {
        rowsBySubject.set(key, row);
        continue;
      }
      const metrics = { ...existing.metrics };
      for (const [keyName, metric] of Object.entries(row.metrics)) {
        const previous = metrics[keyName];
        if (metric.kind === "count" && previous?.kind === "count") {
          metrics[keyName] = { kind: "count", value: previous.value + metric.value };
        } else if (metric.kind === "average" && previous?.kind === "average") {
          metrics[keyName] = { kind: "average", value: (previous.value + metric.value) / 2 };
        } else if (metric.kind === "canonical" && previous?.kind === "canonical") {
          const rates = [previous.canonicalRate, metric.canonicalRate].filter(
            (rate): rate is number => rate !== null,
          );
          metrics[keyName] = {
            kind: "canonical",
            canonicalRate: rates.length === 0
              ? null
              : rates.reduce((sum, rate) => sum + rate, 0) / rates.length,
            qualifyingEventCount: previous.qualifyingEventCount + metric.qualifyingEventCount,
            validObservationCount: previous.validObservationCount + metric.validObservationCount,
          };
        }
      }
      rowsBySubject.set(key, { ...existing, metrics });
    }
  }
  return [...rowsBySubject.values()];
}

/** Public Leaderboard rows for one board and Statistics window. */
export async function getLeaderboard(
  board: LeaderboardBoard,
  window: StatisticsWindow = DEFAULT_STATISTICS_WINDOW,
  now: Date = new Date(),
  gameVersionId?: string,
  filters: LeaderboardFilters = {},
): Promise<LeaderboardData> {
  const partitions = await BOARD_READERS[board](window, now, gameVersionId, filters);
  let dynamicDefinitions: Array<{ id: string; key: string; label: string; sortOrder: number }> = [];
  const source = await getFilteredLeaderboardObservations(window, now, gameVersionId, filters.eventType);
  const observations = source.observations;
  if (gameVersionId) {
    dynamicDefinitions = await listPublicGameStatDefinitions(gameVersionId);
  }

  const filteredByScope = partitions
    .filter((partition) =>
      !filters.unitType
      || filters.unitType === "ALL"
      || partition.unitType === filters.unitType,
    )
    .map((partition) => ({
      ...partition,
      rows: partition.rows.filter((row) => {
        const subject = row.subject;
        if (subject.kind === "unit") {
          return observations.some((observation) =>
            observation.representedUnitId === subject.unitId
            && (!partition.unitType || !filters.unitType || filters.unitType === "ALL" || observation.unitType === filters.unitType),
          );
        }
        if (board === "players") {
          return observations.some((observation) =>
            observation.playerResults.some((player) => player.gamePlayerId === subject.gamePlayerId)
            && (!partition.unitType || !filters.unitType || filters.unitType === "ALL" || observation.unitType === filters.unitType),
          );
        }
        if (board === "commanders") {
          return observations.some((observation) =>
            observation.commanderGamePlayerId === subject.gamePlayerId
            && (!partition.unitType || !filters.unitType || filters.unitType === "ALL" || observation.unitType === filters.unitType),
          );
        }
        if (board === "generals") {
          return source.commandGroupDescendants.some((group) =>
            group.commanderGamePlayerId === subject.gamePlayerId
            && group.descendantAtomicEventUnitIds.some((atomicId) =>
              observations.some((observation) => observation.atomicEventUnitId === atomicId),
            ),
          );
        }
        return true;
      }),
    }));

  const applyDynamicMetrics = (partition: LeaderboardPartition): LeaderboardPartition => ({
    ...partition,
    rows: partition.rows.map((row) => {
      const subject = row.subject;
      let subjectObservations = observations;
      if (partition.unitType && filters.unitType !== "ALL") {
        subjectObservations = subjectObservations.filter((observation) =>
          observation.unitType === partition.unitType,
        );
      }
      if (board === "players" && subject.kind === "player") {
        subjectObservations = subjectObservations.filter((observation) =>
          observation.playerResults.some((player) =>
            player.gamePlayerId === subject.gamePlayerId,
          ),
        );
      }
      if (board === "units" && subject.kind === "unit") {
        subjectObservations = subjectObservations.filter((observation) =>
          observation.representedUnitId === subject.unitId,
        );
      } else if (board === "commanders" && subject.kind === "player") {
        subjectObservations = subjectObservations.filter((observation) =>
          observation.commanderGamePlayerId === subject.gamePlayerId,
        );
      } else if (board === "generals" && subject.kind === "player") {
        const eligibleAtomicIds = new Set(
          source.commandGroupDescendants
            .filter((group) =>
              group.commanderGamePlayerId === subject.gamePlayerId
              && (filters.eventType ? observations.some((observation) =>
                observation.eventId === group.eventId
                && observation.eventType === filters.eventType
              ) : true),
            )
            .flatMap((group) => group.descendantAtomicEventUnitIds),
        );
        subjectObservations = subjectObservations.filter((observation) =>
          eligibleAtomicIds.has(observation.atomicEventUnitId),
        );
        if (filters.unitType && filters.unitType !== "ALL") {
          subjectObservations = subjectObservations.filter((observation) =>
            observation.unitType === filters.unitType,
          );
        }
        // General values use the eligible Company observations under that General.
      }
      const dynamicStats = aggregateCanonicalDynamicStats(
        subjectObservations,
        dynamicDefinitions,
        {
          eventType: filters.eventType,
          unitType: partition.unitType ?? filters.unitType,
        },
      );
      const metrics = { ...row.metrics };
      const qualifyingEvents = new Set(subjectObservations.map((observation) => observation.eventId));
      metrics.events = { kind: "count", value: qualifyingEvents.size };
      for (const stat of dynamicStats) {
        metrics[`dynamic:${stat.definitionId}`] = {
          kind: "canonical",
          canonicalRate: stat.canonicalRate,
          qualifyingEventCount: stat.qualifyingEventCount,
          validObservationCount: stat.validObservationCount,
        };
      }
      return { ...row, metrics };
    }),
  });

  let filteredPartitions = filteredByScope.map(applyDynamicMetrics);

  if (filters.unitType === "ALL") {
    const merged = mergeAllUnitTypePartitions(filteredPartitions);
    filteredPartitions = [{ unitType: null, rows: merged }];
  }

  if (filters.hideLowSamples === true) {
    filteredPartitions = filteredPartitions.map((partition) => ({
      ...partition,
      rows: filterLeaderboardRowsByEventThreshold(partition.rows, true, 15),
    }));
  }

  const playerIds = [...new Set(
    filteredPartitions.flatMap(({ rows }) => rows.flatMap((row) =>
      row.subject.kind === "player" ? [row.subject.gamePlayerId] : [],
    )),
  )];
  const identities = await getPlayerIdentityPresentationBatch(playerIds);
  const identityById = new Map(identities.map((identity) => [identity.playerId, identity]));

  return {
    window,
    board,
    partitions: filteredPartitions.map((partition) => ({
      ...partition,
      rows: partition.rows.map((row) => {
        if (row.subject.kind !== "player") return row;
        const identity = identityById.get(row.subject.gamePlayerId);
        if (!identity) throw new Error(`Missing Player identity presentation for ${row.subject.gamePlayerId}`);
        return {
          ...row,
          subject: {
            ...row.subject,
            robloxUsername: identity.robloxUsername,
            robloxAvatarUrl: identity.robloxAvatarUrl,
          },
        };
      }),
    })),
    dynamicDefinitions,
  };
}
