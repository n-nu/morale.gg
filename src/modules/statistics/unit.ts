import "server-only";

import type { AuditUnitType } from "@prisma/client";

import {
  getEffectiveFinalizedAuditObservations,
  type EffectiveFinalizedAuditObservation,
} from "@/modules/audits/server/statistics-source";
import { getCanonicalEventTimes } from "@/modules/events/server/statistics-source";
import { prisma } from "@/lib/prisma";
import { getSubtreeUnitIds } from "@/modules/units/server/statistics-source";
import { resolvePublicGameVersion, listPublicGameStatDefinitions } from "@/modules/game-versions/server";

import { deriveRatio, type RatioMetric } from "./ratios";
import {
  DEFAULT_STATISTICS_WINDOW,
  getStatisticsWindowRange,
  isEventTimeInStatisticsWindow,
  type StatisticsWindow,
} from "./windows";
import { aggregateCanonicalFixedStat } from "./canonical-rate";
import { aggregateCanonicalDynamicStats } from "./canonical-rate";

export type UnitPerformanceTotals = {
  kills: number;
  deaths: number;
  assists: number;
  tickets: number;
  flagCaptures: number;
  flagLosses: number;
  stars: number;
  playerCount: number;
};

export type UnitPerformanceByType = {
  unitType: AuditUnitType;
  auditCount: number;
  distinctEvents?: number;
  totals: Omit<UnitPerformanceTotals, "playerCount">;
  averagePerAudit: Omit<UnitPerformanceTotals, "playerCount">;
  killDeathRatio: RatioMetric;
  canonicalStats?: Record<string, { canonicalRate: number | null; qualifyingEventCount: number; validObservationCount: number }>;
};

export type DirectUnitPerformance = {
  window: StatisticsWindow;
  unitId: string;
  unitTypes: UnitPerformanceByType[];
};

export type OrganizationalUnitPerformance = {
  window: StatisticsWindow;
  unitId: string;
  unitTypes: UnitPerformanceByType[];
};

export type DirectUnitPerformanceForUnit = {
  unitId: string;
  unitName: string;
  unitTypes: UnitPerformanceByType[];
};

export type DirectUnitPerformanceByUnit = {
  window: StatisticsWindow;
  units: DirectUnitPerformanceForUnit[];
};

export type AverageUnitPerformance = {
  window: StatisticsWindow;
  unitId: string;
  qualifyingUnitCount: number;
  unitTypes: Array<{
    unitType: AuditUnitType;
    qualifyingUnits: number;
    averagePerQualifyingUnit: Omit<UnitPerformanceTotals, "playerCount">;
    canonicalStats?: Record<string, { canonicalRate: number | null; qualifyingEventCount: number; validObservationCount: number }>;
  }>;
};

type RawObservation = {
  eventId: string;
  representedUnitId: string;
  unitType: AuditUnitType | null;
  playerResults: Array<{ kills: number; deaths: number; assists: number }>;
  unitResults: { tickets: number | null; flagCaptures: number | null; flagLosses: number | null; stars: number | null };
};

function attachUnitCanonicalStats(
  unitTypes: UnitPerformanceByType[],
  observations: readonly EffectiveFinalizedAuditObservation[],
  definitions: readonly { id: string; key: string; label: string; sortOrder: number }[] = [],
): UnitPerformanceByType[] {
  return unitTypes.map((entry) => {
    const eligible = observations.filter((observation) => observation.unitType === entry.unitType);
    const canonicalStats: Record<string, { canonicalRate: number | null; qualifyingEventCount: number; validObservationCount: number }> = {
      kills: aggregateCanonicalFixedStat(eligible, (observation) =>
        (observation.playerResults ?? []).map((result) => result.kills)),
      deaths: aggregateCanonicalFixedStat(eligible, (observation) =>
        (observation.playerResults ?? []).map((result) => result.deaths)),
      tickets: aggregateCanonicalFixedStat(eligible, (observation) =>
        observation.unitResults?.tickets == null ? [] : [observation.unitResults.tickets]),
      flagCaptures: aggregateCanonicalFixedStat(eligible, (observation) =>
        observation.unitResults?.flagCaptures == null ? [] : [observation.unitResults.flagCaptures]),
      flagLosses: aggregateCanonicalFixedStat(eligible, (observation) =>
        observation.unitResults?.flagLosses == null ? [] : [observation.unitResults.flagLosses]),
      stars: aggregateCanonicalFixedStat(eligible, (observation) =>
        observation.unitResults?.stars == null ? [] : [observation.unitResults.stars]),
    };
    for (const stat of aggregateCanonicalDynamicStats(eligible, definitions)) {
      canonicalStats[`dynamic:${stat.definitionId}`] = stat;
    }
    return {
      ...entry,
      canonicalStats,
    };
  });
}

function emptyTotals(): UnitPerformanceTotals {
  return {
    kills: 0,
    deaths: 0,
    assists: 0,
    tickets: 0,
    flagCaptures: 0,
    flagLosses: 0,
    stars: 0,
    playerCount: 0,
  };
}

function addObservationToTotals(totals: UnitPerformanceTotals, observation: RawObservation): void {
  totals.kills += observation.playerResults.reduce((sum, result) => sum + result.kills, 0);
  totals.deaths += observation.playerResults.reduce((sum, result) => sum + result.deaths, 0);
  totals.assists += observation.playerResults.reduce((sum, result) => sum + result.assists, 0);
  totals.tickets += observation.unitResults.tickets ?? 0;
  totals.flagCaptures += observation.unitResults.flagCaptures ?? 0;
  totals.flagLosses += observation.unitResults.flagLosses ?? 0;
  totals.stars += observation.unitResults.stars ?? 0;
  totals.playerCount += observation.playerResults.length;
}

function summarizeByType(observations: RawObservation[]): Map<AuditUnitType, { auditCount: number; eventIds: Set<string>; totals: UnitPerformanceTotals }> {
  const results = new Map<AuditUnitType, { auditCount: number; eventIds: Set<string>; totals: UnitPerformanceTotals }>();
  for (const observation of observations) {
    if (observation.unitType === null) continue;
    const aggregate = results.get(observation.unitType) ?? { auditCount: 0, eventIds: new Set<string>(), totals: emptyTotals() };
    aggregate.auditCount += 1;
    aggregate.eventIds.add(observation.eventId);
    addObservationToTotals(aggregate.totals, observation);
    results.set(observation.unitType, aggregate);
  }
  return results;
}

function toPerformanceByType(typeMap: Map<AuditUnitType, { auditCount: number; eventIds: Set<string>; totals: UnitPerformanceTotals }>): UnitPerformanceByType[] {
  return [...typeMap.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([unitType, aggregate]) => {
    const totals = {
      kills: aggregate.totals.kills,
      deaths: aggregate.totals.deaths,
      assists: aggregate.totals.assists,
      tickets: aggregate.totals.tickets,
      flagCaptures: aggregate.totals.flagCaptures,
      flagLosses: aggregate.totals.flagLosses,
      stars: aggregate.totals.stars,
    };
    return {
      unitType,
      auditCount: aggregate.auditCount,
      distinctEvents: aggregate.eventIds.size,
      totals,
      averagePerAudit: Object.fromEntries(
        Object.entries(totals).map(([key, value]) => [key, value / aggregate.auditCount]),
      ) as Omit<UnitPerformanceTotals, "playerCount">,
      killDeathRatio: deriveRatio(totals.kills, totals.deaths, "K"),
    };
  });
}

export async function getDirectUnitPerformance(
  unitId: string,
  window: StatisticsWindow = DEFAULT_STATISTICS_WINDOW,
  now: Date = new Date(),
  gameVersionId?: string,
  filters: { eventType?: string; unitType?: AuditUnitType | "ALL"; hideLowSamples?: boolean } = {},
): Promise<DirectUnitPerformance> {
  const version = gameVersionId ? await resolvePublicGameVersion(gameVersionId, now) : null;
  if (gameVersionId && !version) return { window, unitId, unitTypes: [] };
  const range = getStatisticsWindowRange(window, now, version ? { start: version.effectiveAt, end: version.endAt } : undefined);
  const eventTimeRows = await getCanonicalEventTimes(undefined, version?.id);
  const selectedEventIds = new Set(
    eventTimeRows.filter(({ occurredAt }) => isEventTimeInStatisticsWindow(occurredAt, range)).map(({ eventId }) => eventId),
  );
  if (selectedEventIds.size === 0) {
    return { window, unitId, unitTypes: [] };
  }

  const source = await getEffectiveFinalizedAuditObservations([...selectedEventIds], version?.id);
  const directObservations = source.observations.filter((observation) =>
    observation.representedUnitId === unitId
    && (!filters.eventType || observation.eventType === filters.eventType)
    && (!filters.unitType || filters.unitType === "ALL" || observation.unitType === filters.unitType),
  );
  let performance = toPerformanceByType(summarizeByType(directObservations));
  const definitions = version ? await listPublicGameStatDefinitions(version.id) : [];
  performance = attachUnitCanonicalStats(performance, directObservations, definitions);
  if (filters.hideLowSamples === true) {
    performance = performance.filter((entry) => (entry.distinctEvents ?? 0) >= 15);
  }
  return {
    window,
    unitId,
    unitTypes: performance,
  };
}

/**
 * Direct Unit Performance for every represented Unit in one source read.
 * Each entry equals what `getDirectUnitPerformance` returns for that Unit.
 */
export async function getDirectUnitPerformanceForAllUnits(
  window: StatisticsWindow = DEFAULT_STATISTICS_WINDOW,
  now: Date = new Date(),
  gameVersionId?: string,
  filters: { eventType?: string; unitType?: AuditUnitType | "ALL"; hideLowSamples?: boolean } = {},
): Promise<DirectUnitPerformanceByUnit> {
  const version = gameVersionId ? await resolvePublicGameVersion(gameVersionId, now) : null;
  if (gameVersionId && !version) return { window, units: [] };
  const range = getStatisticsWindowRange(window, now, version ? { start: version.effectiveAt, end: version.endAt } : undefined);
  const eventTimeRows = await getCanonicalEventTimes(undefined, version?.id);
  const selectedEventIds = new Set(
    eventTimeRows.filter(({ occurredAt }) => isEventTimeInStatisticsWindow(occurredAt, range)).map(({ eventId }) => eventId),
  );
  if (selectedEventIds.size === 0) {
    return { window, units: [] };
  }

  const source = await getEffectiveFinalizedAuditObservations([...selectedEventIds], version?.id);
  const definitions = version ? await listPublicGameStatDefinitions(version.id) : [];
  const byUnit = new Map<string, { unitName: string; observations: RawObservation[] }>();
  for (const observation of source.observations) {
    const entry = byUnit.get(observation.representedUnitId) ?? { unitName: "", observations: [] };
    if (entry.unitName === "" && observation.representedUnitName.trim() !== "") {
      entry.unitName = observation.representedUnitName.trim();
    }
    if (
      (!filters.eventType || observation.eventType === filters.eventType)
      && (!filters.unitType || filters.unitType === "ALL" || observation.unitType === filters.unitType)
    ) {
      entry.observations.push(observation);
    }
    byUnit.set(observation.representedUnitId, entry);
  }

  return {
    window,
    units: [...byUnit.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([unitId, entry]) => {
        let unitTypes = toPerformanceByType(summarizeByType(entry.observations));
        const effectiveObservations = source.observations.filter((observation) =>
          observation.representedUnitId === unitId,
        );
        unitTypes = attachUnitCanonicalStats(unitTypes, effectiveObservations, definitions);
        if (filters.hideLowSamples === true) {
          unitTypes = unitTypes.filter((entry) => (entry.distinctEvents ?? 0) >= 15);
        }
        return { unitId, unitName: entry.unitName, unitTypes };
      })
      .filter((entry) => entry.unitTypes.length > 0),
  };
}

export async function getOrganizationalUnitPerformance(
  unitId: string,
  window: StatisticsWindow = DEFAULT_STATISTICS_WINDOW,
  now: Date = new Date(),
  db = prisma,
  gameVersionId?: string,
  filters: { eventType?: string; unitType?: AuditUnitType | "ALL"; hideLowSamples?: boolean } = {},
): Promise<OrganizationalUnitPerformance> {
  const version = gameVersionId ? await resolvePublicGameVersion(gameVersionId, now) : null;
  if (gameVersionId && !version) return { window, unitId, unitTypes: [] };
  const range = getStatisticsWindowRange(window, now, version ? { start: version.effectiveAt, end: version.endAt } : undefined);
  const eventTimeRows = await getCanonicalEventTimes(undefined, version?.id);
  const selectedEventIds = new Set(
    eventTimeRows.filter(({ occurredAt }) => isEventTimeInStatisticsWindow(occurredAt, range)).map(({ eventId }) => eventId),
  );
  if (selectedEventIds.size === 0) {
    return { window, unitId, unitTypes: [] };
  }

  const subtree = new Set(await getSubtreeUnitIds(unitId, db));
  const source = await getEffectiveFinalizedAuditObservations([...selectedEventIds], version?.id);
  const definitions = version ? await listPublicGameStatDefinitions(version.id) : [];
  const organizationalObservations = source.observations.filter((observation) =>
    subtree.has(observation.representedUnitId)
    && (!filters.eventType || observation.eventType === filters.eventType)
    && (!filters.unitType || filters.unitType === "ALL" || observation.unitType === filters.unitType),
  );
  let organizationalTypes = toPerformanceByType(summarizeByType(organizationalObservations));
  organizationalTypes = attachUnitCanonicalStats(organizationalTypes, organizationalObservations, definitions);
  if (filters.hideLowSamples === true) {
    organizationalTypes = organizationalTypes.filter((entry) => (entry.distinctEvents ?? 0) >= 15);
  }
  return {
    window,
    unitId,
    unitTypes: organizationalTypes,
  };
}

export async function getAverageUnitPerformance(
  unitId: string,
  window: StatisticsWindow = DEFAULT_STATISTICS_WINDOW,
  now: Date = new Date(),
  db = prisma,
  gameVersionId?: string,
  filters: { eventType?: string; unitType?: AuditUnitType | "ALL"; hideLowSamples?: boolean } = {},
): Promise<AverageUnitPerformance> {
  const version = gameVersionId ? await resolvePublicGameVersion(gameVersionId, now) : null;
  if (gameVersionId && !version) return { window, unitId, qualifyingUnitCount: 0, unitTypes: [] };
  const range = getStatisticsWindowRange(window, now, version ? { start: version.effectiveAt, end: version.endAt } : undefined);
  const eventTimeRows = await getCanonicalEventTimes(undefined, version?.id);
  const selectedEventIds = new Set(
    eventTimeRows.filter(({ occurredAt }) => isEventTimeInStatisticsWindow(occurredAt, range)).map(({ eventId }) => eventId),
  );
  if (selectedEventIds.size === 0) {
    return { window, unitId, qualifyingUnitCount: 0, unitTypes: [] };
  }

  const subtree = new Set(await getSubtreeUnitIds(unitId, db));
  const source = await getEffectiveFinalizedAuditObservations([...selectedEventIds], version?.id);
  const definitions = version ? await listPublicGameStatDefinitions(version.id) : [];
  const qualifyingByType = new Map<AuditUnitType, Map<string, UnitPerformanceTotals>>();

  for (const observation of source.observations) {
    if (
      !subtree.has(observation.representedUnitId)
      || observation.unitType === null
      || (filters.eventType && observation.eventType !== filters.eventType)
      || (filters.unitType && filters.unitType !== "ALL" && observation.unitType !== filters.unitType)
    ) continue;
    const perUnit = qualifyingByType.get(observation.unitType) ?? new Map<string, UnitPerformanceTotals>();
    const aggregate = perUnit.get(observation.representedUnitId) ?? emptyTotals();
    addObservationToTotals(aggregate, observation);
    perUnit.set(observation.representedUnitId, aggregate);
    qualifyingByType.set(observation.unitType, perUnit);
  }

  const unitTypes = [...qualifyingByType.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([unitType, perUnit]) => {
    const qualifyingUnits = perUnit.size;
    const totals = Array.from(perUnit.values()).reduce((sum, item) => {
      sum.kills += item.kills;
      sum.deaths += item.deaths;
      sum.assists += item.assists;
      sum.tickets += item.tickets;
      sum.flagCaptures += item.flagCaptures;
      sum.flagLosses += item.flagLosses;
      sum.stars += item.stars;
      return sum;
    }, emptyTotals());

    const eligibleObservations = source.observations.filter((observation) =>
      subtree.has(observation.representedUnitId)
      && observation.unitType === unitType
      && (!filters.eventType || observation.eventType === filters.eventType),
    );
    const canonicalStats: Record<string, { canonicalRate: number | null; qualifyingEventCount: number; validObservationCount: number }> = {
      kills: aggregateCanonicalFixedStat(eligibleObservations, (observation) =>
        (observation.playerResults ?? []).map((player) => player.kills)),
      tickets: aggregateCanonicalFixedStat(eligibleObservations, (observation) =>
        observation.unitResults?.tickets == null ? [] : [observation.unitResults.tickets]),
    };
    for (const stat of aggregateCanonicalDynamicStats(eligibleObservations, definitions)) {
      canonicalStats[`dynamic:${stat.definitionId}`] = stat;
    }
    return {
      unitType,
      qualifyingUnits,
      averagePerQualifyingUnit: {
        kills: totals.kills / qualifyingUnits,
        deaths: totals.deaths / qualifyingUnits,
        assists: totals.assists / qualifyingUnits,
        tickets: totals.tickets / qualifyingUnits,
        flagCaptures: totals.flagCaptures / qualifyingUnits,
        flagLosses: totals.flagLosses / qualifyingUnits,
        stars: totals.stars / qualifyingUnits,
      },
      canonicalStats,
    };
  });

  const qualifyingUnitCount = unitTypes.reduce((sum, entry) => sum + entry.qualifyingUnits, 0);
  return {
    window,
    unitId,
    qualifyingUnitCount,
    unitTypes: unitTypes.filter((entry) => entry.qualifyingUnits > 0),
  };
}
