import "server-only";

import type { AuditUnitType } from "@prisma/client";

import {
  getPublicEventCommandStructure,
  type CommandTreeAtomicUnit,
  type PublicEventCommandGroup,
} from "@/modules/audits/server/command-groups";
import { getEffectiveFinalizedAuditObservations } from "@/modules/audits/server/statistics-source";
import type { EffectiveFinalizedAuditObservation } from "@/modules/audits/server/statistics-source";
import {
  getPlayerIdentityPresentationBatch,
} from "@/modules/players/server/queries";
import { playerIdentityLabel, type PlayerIdentityPresentation } from "@/modules/players/identity";

import { deriveRatio, type RatioMetric } from "./ratios";
import { listPublicGameStatDefinitions } from "@/modules/game-versions/server";
import { getEventById } from "@/modules/events/server/queries";
import {
  getActiveBlacklistStatusByPlayerIds,
  getInvalidatedPlayerIdsForEvent,
} from "@/modules/moderation/server/queries";

export type EventBattleDynamicStat = {
  definitionId: string;
  key: string;
  label: string;
  sortOrder: number;
  displayGroup: string | null;
  value: number;
};

export type EventBattlePlayerResult = {
  position: number;
  playerId: string;
  robloxUsername: string | null;
  robloxAvatarUrl: string | null;
  role: "COMMANDER" | "FLAG_BEARER" | null;
  kills: number;
  deaths: number;
  assists: number;
  kdr: RatioMetric;
  invalidated: boolean;
  blacklisted: boolean;
};

export type EventBattleUnitStatistics = {
  playerCount: number;
  kills: number;
  deaths: number;
  assists: number;
  averagesPerPlayer: {
    kills: number;
    deaths: number;
    assists: number;
  } | null;
  kdr: RatioMetric;
  tickets: number | null;
  flagCaptures: number | null;
  flagLosses: number | null;
  stars: number | null;
  dynamicStats?: EventBattleDynamicStat[];
};

export type EventBattleSideSummary = {
  kdr: RatioMetric;
  tickets: number;
  flagCaptures: number;
};

export type EventBattleSide = "ATTACKER" | "DEFENDER";

export type EventBattleAtomicUnit = CommandTreeAtomicUnit & {
  representedUnitId: string;
  representedUnitName: string;
  auditUnitType: AuditUnitType | null;
  resultState: "FINALIZED" | "PENDING";
  commanderPlayerId: string | null;
  commanderIdentity: PlayerIdentityPresentation | null;
  commander: string | null;
  summary: EventBattleUnitStatistics | null;
  players: EventBattlePlayerResult[];
};

export type EventBattleGroup = Omit<PublicEventCommandGroup, "atomicUnits" | "children"> & {
  commanderIdentity: PlayerIdentityPresentation;
  atomicUnits: EventBattleAtomicUnit[];
  children: EventBattleGroup[];
};

export type EventBattleStatistics = {
  eventId: string;
  gameVersionId: string;
  gameVersionName: string;
  dynamicDefinitions: EventBattleDynamicStat[];
  sideSummaries: Record<EventBattleSide, EventBattleSideSummary | null>;
  groups: EventBattleGroup[];
  ungroupedAtomicUnits: EventBattleAtomicUnit[];
};

function buildAtomicUnit(
  unit: CommandTreeAtomicUnit,
  observation: EffectiveFinalizedAuditObservation | undefined,
  identityFor: (playerId: string) => PlayerIdentityPresentation,
  invalidatedPlayerIds: ReadonlySet<string>,
  blacklistedGamePlayerIds: ReadonlySet<string>,
): EventBattleAtomicUnit {
  if (observation === undefined) {
    return {
      ...unit,
      representedUnitId: unit.persistentUnitId ?? "",
      representedUnitName: unit.persistentUnitName,
      auditUnitType: unit.auditUnitType,
      resultState: "PENDING",
      commanderPlayerId: null,
      commanderIdentity: null,
      commander: null,
      summary: null,
      players: [],
    };
  }

  const roles = new Map(observation.roles.map(({ gamePlayerId, role }) => [gamePlayerId, role]));
  const totals = observation.playerResults.reduce(
    (result, player) => ({
      kills: result.kills + player.kills,
      deaths: result.deaths + player.deaths,
      assists: result.assists + player.assists,
    }),
    { kills: 0, deaths: 0, assists: 0 },
  );
  const playerCount = observation.playerResults.length;
  const dynamicStatsById = new Map<string, EventBattleDynamicStat>();
  for (const stat of observation.statValues) {
    const aggregate = dynamicStatsById.get(stat.statDefinitionId) ?? {
      definitionId: stat.statDefinitionId,
      key: stat.key,
      label: stat.label,
      sortOrder: stat.sortOrder,
      displayGroup: stat.displayGroup,
      value: stat.value,
    };
    dynamicStatsById.set(stat.statDefinitionId, aggregate);
  }
  const dynamicStats = [...dynamicStatsById.values()]
    .sort((left, right) => left.sortOrder - right.sortOrder);

  return {
    ...unit,
    representedUnitId: observation.representedUnitId,
    representedUnitName: observation.representedUnitName,
    auditUnitType: observation.unitType,
    resultState: "FINALIZED",
    commanderPlayerId: observation.commanderGamePlayerId,
    commanderIdentity: observation.commanderGamePlayerId
      ? identityFor(observation.commanderGamePlayerId)
      : null,
    commander: observation.commanderGamePlayerId
      ? playerIdentityLabel(identityFor(observation.commanderGamePlayerId))
      : null,
    summary: {
      ...totals,
      playerCount,
      averagesPerPlayer: playerCount === 0
        ? null
        : {
            kills: totals.kills / playerCount,
            deaths: totals.deaths / playerCount,
            assists: totals.assists / playerCount,
          },
      kdr: deriveRatio(totals.kills, totals.deaths, "K"),
      tickets: observation.unitResults.tickets,
      flagCaptures: observation.unitResults.flagCaptures,
      flagLosses: observation.unitResults.flagLosses,
      stars: observation.unitResults.stars,
      dynamicStats,
    },
    players: observation.playerResults.map((player, index) => {
      const identity = identityFor(player.gamePlayerId);
      return {
        position: index + 1,
        playerId: player.gamePlayerId,
        robloxUsername: identity.robloxUsername,
        robloxAvatarUrl: identity.robloxAvatarUrl,
        role: roles.get(player.gamePlayerId) ?? null,
        kills: player.kills,
        deaths: player.deaths,
        assists: player.assists,
        kdr: deriveRatio(player.kills, player.deaths, "K"),
        invalidated: invalidatedPlayerIds.has(player.gamePlayerId),
        blacklisted: blacklistedGamePlayerIds.has(player.gamePlayerId),
      };
    }),
  };
}

function atomicUnitsInGroups(groups: EventBattleGroup[]): EventBattleAtomicUnit[] {
  return groups.flatMap((group) => [
    ...group.atomicUnits,
    ...atomicUnitsInGroups(group.children),
  ]);
}

function sideSummary(
  units: EventBattleAtomicUnit[],
  side: EventBattleSide,
): EventBattleSideSummary | null {
  const finalized = units.filter(
    (unit) => unit.side === side && unit.resultState === "FINALIZED" && unit.summary !== null,
  );
  if (finalized.length === 0) return null;

  const totals = finalized.reduce(
    (result, unit) => {
      const summary = unit.summary;
      if (summary === null) return result;
      return {
        kills: result.kills + summary.kills,
        deaths: result.deaths + summary.deaths,
        tickets: result.tickets + (summary.tickets ?? 0),
        flagCaptures: result.flagCaptures + (summary.flagCaptures ?? 0),
      };
    },
    { kills: 0, deaths: 0, tickets: 0, flagCaptures: 0 },
  );

  return {
    kdr: deriveRatio(totals.kills, totals.deaths, "K"),
    tickets: totals.tickets,
    flagCaptures: totals.flagCaptures,
  };
}

export async function getEventBattleStatistics(eventId: string): Promise<EventBattleStatistics | null> {
  const normalizedEventId = eventId.trim();
  if (normalizedEventId === "") return null;

  const event = await getEventById(normalizedEventId);
  if (!event) return null;
  const [structure, source, dynamicDefinitions] = await Promise.all([
    getPublicEventCommandStructure(normalizedEventId),
    getEffectiveFinalizedAuditObservations([normalizedEventId], event.gameVersionId),
    listPublicGameStatDefinitions(event.gameVersionId),
  ]);
  if (structure === null) return null;

  const observations = new Map(source.observations.map((observation) => [observation.atomicEventUnitId, observation]));
  const commandGroupPlayerIds = (groups: PublicEventCommandGroup[]): string[] =>
    groups.flatMap((group) => [
      group.commanderPlayerId,
      ...commandGroupPlayerIds(group.children),
    ]);
  const playerIds = [
    ...source.observations.flatMap((observation) => [
      ...observation.playerResults.map(({ gamePlayerId }) => gamePlayerId),
      ...(observation.commanderGamePlayerId ? [observation.commanderGamePlayerId] : []),
    ]),
    ...commandGroupPlayerIds(structure.groups),
  ];
  const identities = await getPlayerIdentityPresentationBatch(playerIds);
  const invalidatedPlayerIds = await getInvalidatedPlayerIdsForEvent(normalizedEventId);
  const blacklistedStatus = await getActiveBlacklistStatusByPlayerIds([...new Set(playerIds)]);
  const blacklistedGamePlayerIds = new Set(blacklistedStatus.keys());
  const identityById = new Map(identities.map((identity) => [identity.playerId, identity]));
  const identityFor = (playerId: string): PlayerIdentityPresentation => {
    const identity = identityById.get(playerId);
    if (!identity) throw new Error(`Missing Player identity presentation for ${playerId}`);
    return identity;
  };
  const mapGroup = (group: PublicEventCommandGroup): EventBattleGroup => ({
    ...group,
    commanderIdentity: identityFor(group.commanderPlayerId),
    atomicUnits: group.atomicUnits.map((unit) =>
      buildAtomicUnit(
        unit,
        observations.get(unit.id),
        identityFor,
        invalidatedPlayerIds,
        blacklistedGamePlayerIds,
      ),
    ),
    children: group.children.map(mapGroup),
  });

  const groups = structure.groups.map(mapGroup);
  const ungroupedAtomicUnits = structure.ungroupedAtomicUnits.map((unit) =>
    buildAtomicUnit(
      unit,
      observations.get(unit.id),
      identityFor,
      invalidatedPlayerIds,
      blacklistedGamePlayerIds,
    ),
  );
  const allUnits = [...ungroupedAtomicUnits, ...atomicUnitsInGroups(groups)];

  return {
    eventId: normalizedEventId,
    gameVersionId: event.gameVersionId,
    gameVersionName: event.gameVersion.name,
    dynamicDefinitions: dynamicDefinitions.map((definition) => ({
      definitionId: definition.id,
      key: definition.key,
      label: definition.label,
      sortOrder: definition.sortOrder,
      displayGroup: definition.displayGroup,
      value: 0,
    })),
    sideSummaries: {
      ATTACKER: sideSummary(allUnits, "ATTACKER"),
      DEFENDER: sideSummary(allUnits, "DEFENDER"),
    },
    groups,
    ungroupedAtomicUnits,
  };
}