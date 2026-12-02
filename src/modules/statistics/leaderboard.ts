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
import {
  getEffectiveFinalizedAuditObservations,
  type EffectiveFinalizedAuditObservation,
} from "@/modules/audits/server/statistics-source";
import { getCanonicalEventTimes } from "@/modules/events/server/statistics-source";
import { getStatisticsWindowRange, isEventTimeInStatisticsWindow } from "./windows";
import { resolvePublicGameVersion, listPublicGameStatDefinitions } from "@/modules/game-versions/server";
import { aggregateCanonicalDynamicStats } from "./canonical-rate";
import { aggregateCanonicalFixedStat } from "./canonical-rate";
import { deriveRatio } from "./ratios";

export type LeaderboardFilters = {
  eventType?: string;
  unitType?: LeaderboardUnitType | "ALL";
  hideLowSamples?: boolean;
};

function canonicalMetric(
  result: ReturnType<typeof aggregateCanonicalFixedStat>,
): import("./leaderboard-model").LeaderboardMetric {
  return {
    kind: "canonical",
    canonicalRate: result.canonicalRate,
    qualifyingEventCount: result.qualifyingEventCount,
    validObservationCount: result.validObservationCount,
  };
}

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
    start: version.startAt,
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

function mergeAllUnitTypePartitions(
  partitions: LeaderboardPartition[],
  board: LeaderboardBoard,
  source: Awaited<ReturnType<typeof getFilteredLeaderboardObservations>>,
  filters: LeaderboardFilters,
  dynamicDefinitions: Array<{ id: string; key: string; label: string; sortOrder: number }>,
): LeaderboardRow[] {
  const rowsBySubject = new Map<string, LeaderboardRow>();
  for (const partition of partitions) {
    for (const row of partition.rows) {
      const key = row.subject.kind === "player"
        ? `player:${row.subject.gamePlayerId}`
        : `unit:${row.subject.unitId}`;
      if (!rowsBySubject.has(key)) rowsBySubject.set(key, row);
    }
  }
  return [...rowsBySubject.entries()].map(([, row]) => {
    const subject = row.subject;
    let subjectObservations = source.observations;
    const metrics = { ...row.metrics };

    if (board === "players" && subject.kind === "player") {
      subjectObservations = subjectObservations.filter((observation) =>
        observation.playerResults.some((player) => player.gamePlayerId === subject.gamePlayerId),
      );
      const getValues = (key: "kills" | "deaths" | "assists") => (observation: EffectiveFinalizedAuditObservation) =>
        observation.playerResults
          .filter((player) => player.gamePlayerId === subject.gamePlayerId)
          .map((player) => player[key]);
      metrics.kills = canonicalMetric(aggregateCanonicalFixedStat(subjectObservations, getValues("kills")));
      metrics.deaths = canonicalMetric(aggregateCanonicalFixedStat(subjectObservations, getValues("deaths")));
      metrics.assists = canonicalMetric(aggregateCanonicalFixedStat(subjectObservations, getValues("assists")));
      const eventIds = new Set(subjectObservations.map((observation) => observation.eventId));
      const playerResults = subjectObservations.flatMap((observation) =>
        observation.playerResults.filter((player) => player.gamePlayerId === subject.gamePlayerId),
      );
      const kills = playerResults.reduce((sum, result) => sum + result.kills, 0);
      const deaths = playerResults.reduce((sum, result) => sum + result.deaths, 0);
      const assists = playerResults.reduce((sum, result) => sum + result.assists, 0);
      metrics.audits = { kind: "count", value: subjectObservations.length };
      metrics.events = { kind: "count", value: eventIds.size };
      metrics.kd = { kind: "ratio", ratio: deriveRatio(kills, deaths, "K") };
      metrics.kad = { kind: "ratio", ratio: deriveRatio(kills + assists, deaths, "K+A") };
      metrics.killsPerAudit = { kind: "average", value: subjectObservations.length === 0 ? 0 : kills / subjectObservations.length };
    } else if (board === "commanders" && subject.kind === "player") {
      subjectObservations = subjectObservations.filter((observation) =>
        observation.commanderGamePlayerId === subject.gamePlayerId,
      );
      const eventIds = new Set(subjectObservations.map((observation) => observation.eventId));
      const kills = subjectObservations.reduce((sum, observation) =>
        sum + observation.playerResults.reduce((subtotal, player) => subtotal + player.kills, 0), 0);
      const deaths = subjectObservations.reduce((sum, observation) =>
        sum + observation.playerResults.reduce((subtotal, player) => subtotal + player.deaths, 0), 0);
      metrics.battles = { kind: "count", value: subjectObservations.length };
      metrics.events = { kind: "count", value: eventIds.size };
      metrics.kd = { kind: "ratio", ratio: deriveRatio(kills, deaths, "K") };
      metrics.kills = canonicalMetric(aggregateCanonicalFixedStat(subjectObservations, (observation) =>
        observation.playerResults.map((player) => player.kills),
      ));
      for (const [metricName, getter] of [
        ["tickets", (observation: EffectiveFinalizedAuditObservation) => observation.unitResults.tickets],
        ["flagCaptures", (observation: EffectiveFinalizedAuditObservation) => observation.unitResults.flagCaptures],
        ["flagLosses", (observation: EffectiveFinalizedAuditObservation) => observation.unitResults.flagLosses],
        ["stars", (observation: EffectiveFinalizedAuditObservation) => observation.unitResults.stars],
      ] as const) {
        metrics[metricName] = canonicalMetric(aggregateCanonicalFixedStat(subjectObservations, (observation) => {
          const value = getter(observation);
          return value === null ? [] : [value];
        }));
      }
    } else if (board === "units" && subject.kind === "unit") {
      subjectObservations = subjectObservations.filter((observation) =>
        observation.representedUnitId === subject.unitId,
      );
      const eventIds = new Set(subjectObservations.map((observation) => observation.eventId));
      const kills = subjectObservations.reduce((sum, observation) =>
        sum + observation.playerResults.reduce((subtotal, player) => subtotal + player.kills, 0), 0);
      const deaths = subjectObservations.reduce((sum, observation) =>
        sum + observation.playerResults.reduce((subtotal, player) => subtotal + player.deaths, 0), 0);
      metrics.audits = { kind: "count", value: subjectObservations.length };
      metrics.events = { kind: "count", value: eventIds.size };
      metrics.kd = { kind: "ratio", ratio: deriveRatio(kills, deaths, "K") };
      metrics.kills = canonicalMetric(aggregateCanonicalFixedStat(subjectObservations, (observation) =>
        observation.playerResults.map((player) => player.kills),
      ));
      metrics.deaths = canonicalMetric(aggregateCanonicalFixedStat(subjectObservations, (observation) =>
        observation.playerResults.map((player) => player.deaths),
      ));
      for (const [metricName, getter] of [
        ["tickets", (observation: EffectiveFinalizedAuditObservation) => observation.unitResults.tickets],
        ["flagCaptures", (observation: EffectiveFinalizedAuditObservation) => observation.unitResults.flagCaptures],
        ["flagLosses", (observation: EffectiveFinalizedAuditObservation) => observation.unitResults.flagLosses],
        ["stars", (observation: EffectiveFinalizedAuditObservation) => observation.unitResults.stars],
      ] as const) {
        metrics[metricName] = canonicalMetric(aggregateCanonicalFixedStat(subjectObservations, (observation) => {
          const value = getter(observation);
          return value === null ? [] : [value];
        }));
      }
    } else if (board === "generals" && subject.kind === "player") {
      const eligibleAtomicIds = new Set(
        source.commandGroupDescendants
          .filter((group) => group.commanderGamePlayerId === subject.gamePlayerId)
          .flatMap((group) => group.descendantAtomicEventUnitIds),
      );
      subjectObservations = subjectObservations.filter((observation) =>
        eligibleAtomicIds.has(observation.atomicEventUnitId),
      );
    }

    for (const stat of aggregateCanonicalDynamicStats(subjectObservations, dynamicDefinitions, {
      eventType: filters.eventType,
    })) {
      metrics[`dynamic:${stat.definitionId}`] = {
        kind: "canonical",
        canonicalRate: stat.canonicalRate,
        qualifyingEventCount: stat.qualifyingEventCount,
        validObservationCount: stat.validObservationCount,
      };
    }
    return { ...row, metrics };
  });
}

/** Public Leaderboard rows for one board and Statistics window. */
export async function getLeaderboard(
  board: LeaderboardBoard,
  window: StatisticsWindow = DEFAULT_STATISTICS_WINDOW,
  now: Date = new Date(),
  gameVersionId?: string,
  filters: LeaderboardFilters = {},
): Promise<LeaderboardData> {
  const partitions = await BOARD_READERS[board](window, now, gameVersionId, {
    ...filters,
    hideLowSamples: false,
  });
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

      if (board === "players" && subject.kind === "player") {
        const playerObservations = subjectObservations.filter((observation) =>
          observation.playerResults.some((player) => player.gamePlayerId === subject.gamePlayerId),
        );
        const getPlayerValues = (key: "kills" | "deaths" | "assists") =>
          (observation: EffectiveFinalizedAuditObservation) =>
            observation.playerResults
              .filter((player) => player.gamePlayerId === subject.gamePlayerId)
              .map((player) => player[key]);
        metrics.kills = canonicalMetric(aggregateCanonicalFixedStat(playerObservations, getPlayerValues("kills"), {
          eventType: filters.eventType,
          unitType: filters.unitType,
        }));
        metrics.deaths = canonicalMetric(aggregateCanonicalFixedStat(playerObservations, getPlayerValues("deaths"), {
          eventType: filters.eventType,
          unitType: filters.unitType,
        }));
        metrics.assists = canonicalMetric(aggregateCanonicalFixedStat(playerObservations, getPlayerValues("assists"), {
          eventType: filters.eventType,
          unitType: filters.unitType,
        }));
      } else if (board === "commanders" && subject.kind === "player") {
        const companyObservations = subjectObservations.filter((observation) =>
          observation.commanderGamePlayerId === subject.gamePlayerId,
        );
        metrics.kills = canonicalMetric(aggregateCanonicalFixedStat(companyObservations, (observation) =>
          observation.playerResults.map((player) => player.kills),
        ));
        metrics.tickets = canonicalMetric(aggregateCanonicalFixedStat(companyObservations, (observation) =>
          observation.unitResults.tickets === null ? [] : [observation.unitResults.tickets],
        ));
        metrics.flagCaptures = canonicalMetric(aggregateCanonicalFixedStat(companyObservations, (observation) =>
          observation.unitResults.flagCaptures === null ? [] : [observation.unitResults.flagCaptures],
        ));
        metrics.flagLosses = canonicalMetric(aggregateCanonicalFixedStat(companyObservations, (observation) =>
          observation.unitResults.flagLosses === null ? [] : [observation.unitResults.flagLosses],
        ));
        metrics.stars = canonicalMetric(aggregateCanonicalFixedStat(companyObservations, (observation) =>
          observation.unitResults.stars === null ? [] : [observation.unitResults.stars],
        ));
      } else if (board === "units" && subject.kind === "unit") {
        const unitObservations = subjectObservations.filter((observation) =>
          observation.representedUnitId === subject.unitId,
        );
        metrics.kills = canonicalMetric(aggregateCanonicalFixedStat(unitObservations, (observation) =>
          observation.playerResults.map((player) => player.kills),
        ));
        metrics.deaths = canonicalMetric(aggregateCanonicalFixedStat(unitObservations, (observation) =>
          observation.playerResults.map((player) => player.deaths),
        ));
        metrics.tickets = canonicalMetric(aggregateCanonicalFixedStat(unitObservations, (observation) =>
          observation.unitResults.tickets === null ? [] : [observation.unitResults.tickets],
        ));
        metrics.flagCaptures = canonicalMetric(aggregateCanonicalFixedStat(unitObservations, (observation) =>
          observation.unitResults.flagCaptures === null ? [] : [observation.unitResults.flagCaptures],
        ));
        metrics.flagLosses = canonicalMetric(aggregateCanonicalFixedStat(unitObservations, (observation) =>
          observation.unitResults.flagLosses === null ? [] : [observation.unitResults.flagLosses],
        ));
        metrics.stars = canonicalMetric(aggregateCanonicalFixedStat(unitObservations, (observation) =>
          observation.unitResults.stars === null ? [] : [observation.unitResults.stars],
        ));
      }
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
    const merged = mergeAllUnitTypePartitions(
      filteredPartitions,
      board,
      source,
      filters,
      dynamicDefinitions,
    );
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
