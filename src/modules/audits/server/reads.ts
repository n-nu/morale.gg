import "server-only";

import { prisma } from "@/lib/prisma";

export type AuditRead = {
  id: string;
  atomicEventUnitId: string;
  lifecycle: "DRAFT" | "FINAL";
  unitType: string | null;
  tickets: number | null;
  flagCaptures: number | null;
  flagLosses: number | null;
  stars: number | null;
  statValues: Array<{ statDefinitionId: string; key: string; label: string; separator: string | null; position: number; value: number }>;
  results: Array<{
    playerId: string;
    gamePlayerId: string;
    kills: number;
    deaths: number;
    assists: number;
  }>;
  roles: Array<{ gamePlayerId: string; role: "COMMANDER" | "FLAG_BEARER" }>;
};

export async function getAuditForAtomicUnit(
  atomicEventUnitId: string,
  viewerUserId: string | null,
): Promise<AuditRead | null> {
  if (atomicEventUnitId.trim() === "") return null;

  const audit = await prisma.audit.findUnique({
    where: { atomicEventUnitId },
    include: {
      playerResults: { include: { player: { select: { playerId: true } } }, orderBy: { kills: "desc" } },
      roles: { include: { player: { select: { playerId: true } } }, orderBy: { role: "asc" } },
      statValues: { include: { statDefinition: true }, orderBy: [{ statDefinitionId: "asc" }, { position: "asc" }] },
    },
  });

  if (audit === null) return null;
  if (audit.lifecycle === "DRAFT" && audit.createdByUserId !== viewerUserId) return null;

  return {
    id: audit.id,
    atomicEventUnitId: audit.atomicEventUnitId,
    lifecycle: audit.lifecycle,
    unitType: audit.unitType,
    tickets: audit.tickets,
    flagCaptures: audit.flagCaptures,
    flagLosses: audit.flagLosses,
    stars: audit.stars,
    statValues: audit.statValues.map((entry) => ({
      statDefinitionId: entry.statDefinitionId,
      key: entry.statDefinition.key,
      label: entry.statDefinition.label,
      separator: entry.statDefinition.separator,
      position: entry.position,
      value: entry.value,
    })),
    results: audit.lifecycle === "FINAL"
      ? audit.playerResults.map((result) => ({
          playerId: result.playerId,
          gamePlayerId: result.player.playerId,
          kills: result.kills,
          deaths: result.deaths,
          assists: result.assists,
        }))
      : [],
    roles: audit.lifecycle === "FINAL"
      ? audit.roles.map((role) => ({ gamePlayerId: role.player.playerId, role: role.role }))
      : [],
  };
}

export type AuditStatDefinitionRead = {
  id: string;
  key: string;
  label: string;
  sortOrder: number;
  valueCount: number;
  separator: string | null;
  notes: string | null;
};

export async function getAuditStatDefinitionsForAtomicUnit(
  atomicEventUnitId: string,
): Promise<AuditStatDefinitionRead[]> {
  if (atomicEventUnitId.trim() === "") return [];
  const atomicUnit = await prisma.atomicEventUnit.findUnique({
    where: { id: atomicEventUnitId },
    select: {
      eventParticipation: {
        select: { event: { select: { gameVersionId: true } } },
      },
    },
  });
  if (!atomicUnit) return [];
  const gameVersionId = atomicUnit.eventParticipation.event.gameVersionId;
  return prisma.gameStatDefinition.findMany({
    where: { gameVersionId, active: true },
    select: { id: true, key: true, label: true, sortOrder: true, valueCount: true, separator: true, notes: true },
    orderBy: { sortOrder: "asc" },
  });
}