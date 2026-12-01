import "server-only";

import { prisma } from "@/lib/prisma";
import { getAuthenticatedUserId, isWebsiteAdmin } from "@/lib/website-admin";
import { orderedIntervals, previewVersionImpact } from "./index";

export type PublicGameVersion = {
  id: string;
  name: string;
  shortLabel: string | null;
  effectiveAt: Date;
  endAt: Date | null;
};

export async function listPublicGameVersions(): Promise<PublicGameVersion[]> {
  const versions = await prisma.gameVersion.findMany({
    select: { id: true, name: true, shortLabel: true, effectiveAt: true },
    orderBy: { effectiveAt: "asc" },
  });
  return orderedIntervals(versions).map(({ version, end }) => ({
    id: version.id,
    name: version.name,
    shortLabel: version.shortLabel ?? null,
    effectiveAt: version.effectiveAt,
    endAt: end,
  }));
}

export async function resolvePublicGameVersion(
  gameVersionId?: string | null,
  now: Date = new Date(),
): Promise<PublicGameVersion | null> {
  const versions = await listPublicGameVersions();
  if (gameVersionId) {
    return versions.find(({ id }) => id === gameVersionId) ?? null;
  }
  const current = [...versions]
    .reverse()
    .find(({ effectiveAt }) => effectiveAt.getTime() <= now.getTime());
  return current ?? versions[0] ?? null;
}

export async function listPublicGameStatDefinitions(gameVersionId: string) {
  return prisma.gameStatDefinition.findMany({
    where: { gameVersionId, active: true },
    select: {
      id: true,
      key: true,
      label: true,
      sortOrder: true,
      valueCount: true,
      separator: true,
    },
    orderBy: { sortOrder: "asc" },
  });
}

async function requireWebsiteAdmin() {
  const userId = await getAuthenticatedUserId();
  if (!userId || !isWebsiteAdmin({ id: userId })) throw new Error("Website administrator access required.");
  return userId;
}

export async function listGameVersionsForAdmin() {
  await requireWebsiteAdmin();
  return prisma.gameVersion.findMany({
    include: {
      statDefinitions: { orderBy: { sortOrder: "asc" } },
      _count: { select: { events: true, audits: true } },
    },
    orderBy: { effectiveAt: "desc" },
  });
}

export async function previewGameVersionBoundaryChange(versionId: string, effectiveAt: Date) {
  await requireWebsiteAdmin();
  const versions = await prisma.gameVersion.findMany({
    select: { id: true, name: true, effectiveAt: true },
  });
  const target = versions.find((version) => version.id === versionId);
  if (!target) throw new Error("Game Update not found.");
  if (!Number.isFinite(effectiveAt.getTime())) throw new Error("Effective date is invalid.");

  const after = versions.map((version) =>
    version.id === versionId ? { ...version, effectiveAt } : version,
  );
  orderedIntervals(after);

  const events = await prisma.event.findMany({
    select: {
      id: true,
      scheduledAt: true,
      _count: { select: { resultRecords: true } },
      participations: { select: { atomicUnits: { select: { audit: { select: { id: true } } } } } },
    },
  });
  const impactEvents = events.map((event) => ({
    id: event.id,
    scheduledAt: event.scheduledAt,
    auditCount: event.participations.reduce(
      (total, participation) =>
        total + participation.atomicUnits.reduce(
          (subtotal, atomicUnit) => subtotal + (atomicUnit.audit ? 1 : 0),
          0,
        ),
      0,
    ),
  }));

  return previewVersionImpact(
    versions,
    after,
    impactEvents,
  );
}

export async function updateGameVersion(versionId: string, input: {
  name: string;
  shortLabel: string;
  effectiveAt: Date;
  description: string;
  confirmed?: boolean;
}) {
  await requireWebsiteAdmin();
  const existing = await prisma.gameVersion.findUnique({ where: { id: versionId } });
  if (!existing) throw new Error("Game Update not found.");

  if (existing.effectiveAt.getTime() !== input.effectiveAt.getTime()) {
    const impact = await previewGameVersionBoundaryChange(versionId, input.effectiveAt);
    if (!input.confirmed) {
      return { requiresConfirmation: true as const, impact };
    }
  }

  const updatedVersions = await prisma.gameVersion.findMany({
    select: { id: true, name: true, effectiveAt: true },
  });
  const reassignmentIntervals = orderedIntervals(updatedVersions.map((version) =>
    version.id === versionId ? { ...version, effectiveAt: input.effectiveAt } : version,
  ));

  return prisma.$transaction(async (tx) => {
    const updated = await tx.gameVersion.update({
      where: { id: versionId },
      data: {
        name: input.name.trim(),
        shortLabel: input.shortLabel.trim() || null,
        effectiveAt: input.effectiveAt,
        description: input.description.trim() || null,
      },
    });

    const events = await tx.event.findMany({
      select: {
        id: true,
        scheduledAt: true,
        participations: {
          select: {
            atomicUnits: {
              select: {
                audit: {
                  select: {
                    id: true,
                    lifecycle: true,
                    statValues: { select: { auditId: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    for (const event of events) {
      const target = reassignmentIntervals.find(({ start, end }) =>
        (start === null || start.getTime() <= event.scheduledAt.getTime()) &&
        (end === null || event.scheduledAt.getTime() < end.getTime()),
      );
      if (!target) continue;
      await tx.event.update({
        where: { id: event.id },
        data: { gameVersionId: target.version.id },
      });
      for (const participation of event.participations) {
        for (const atomicUnit of participation.atomicUnits) {
          const audit = atomicUnit.audit;
          if (!audit) continue;
          if (audit.statValues.length > 0) continue;
          await tx.audit.update({
            where: { id: audit.id },
            data: { gameVersionId: target.version.id },
          });
        }
      }
    }
    return updated;
  });
}

export async function createGameVersion(input: {
  name: string;
  shortLabel: string;
  effectiveAt: Date;
  description: string;
}) {
  await requireWebsiteAdmin();
  const name = input.name.trim();
  if (!name) throw new Error("Game Update name is required.");
  if (!Number.isFinite(input.effectiveAt.getTime())) throw new Error("Effective date is invalid.");
  const versions = await prisma.gameVersion.findMany({
    select: { id: true, name: true, effectiveAt: true },
  });
  orderedIntervals([...versions, { id: "__new__", name, effectiveAt: input.effectiveAt }]);

  return prisma.gameVersion.create({
    data: {
      name,
      shortLabel: input.shortLabel.trim() || null,
      effectiveAt: input.effectiveAt,
      description: input.description.trim() || null,
    },
  });
}

export async function upsertGameStatDefinition(input: {
  id?: string;
  gameVersionId: string;
  key: string;
  label: string;
  displayOrder: number;
  valueCount: number;
  separator: string;
  active: boolean;
  notes: string;
}) {
  await requireWebsiteAdmin();
  const key = input.key.trim();
  const label = input.label.trim();
  if (!/^[a-z][a-z0-9_]*$/u.test(key)) throw new Error("Stat key must contain only lowercase letters, numbers, and underscores.");
  if (!label) throw new Error("Stat label is required.");
  if (!Number.isInteger(input.valueCount) || input.valueCount < 1 || input.valueCount > 8) {
    throw new Error("Value count must be between 1 and 8.");
  }
  if (!Number.isInteger(input.displayOrder) || input.displayOrder < 0) {
    throw new Error("Display order must be a non-negative integer.");
  }

  const data = {
    gameVersionId: input.gameVersionId,
    key,
    label,
    sortOrder: input.displayOrder,
    valueCount: input.valueCount,
    separator: input.separator.trim() || null,
    active: input.active,
    notes: input.notes.trim() || null,
  };
  if (input.id) {
    return prisma.gameStatDefinition.update({ where: { id: input.id }, data });
  }
  return prisma.gameStatDefinition.create({ data });
}
