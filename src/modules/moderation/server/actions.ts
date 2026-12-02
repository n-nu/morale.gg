"use server";

import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";
import { requireCommunityAuthority } from "@/modules/community-administration/server/authorization";
import { enrollModeratedPlayer, lockModerationPlayer } from "./registry";

function reason(formData: FormData): string {
  const value = String(formData.get("reason") ?? "").trim();
  if (!value || value.length > 2000) throw new Error("A private reason is required.");
  return value;
}

export async function setPlayerBlacklistAction(formData: FormData) {
  const authority = await requireCommunityAuthority();
  const playerId = String(formData.get("playerId") ?? "").trim();
  const classification = String(formData.get("classification")) === "CHEATING" ? "CHEATING" : "OTHER";
  const expiresValue = String(formData.get("expiresAt") ?? "").trim();
  const expiresAt = expiresValue ? new Date(expiresValue) : null;
  const privateReason = reason(formData);
  const evidenceUrl = String(formData.get("evidenceUrl") ?? "").trim() || null;
  if (!playerId) throw new Error("Player is required.");
  if (expiresAt && (!Number.isFinite(expiresAt.getTime()) || expiresAt <= new Date())) {
    throw new Error("Expiration must be a future timestamp.");
  }
  if (evidenceUrl) {
    try {
      const url = new URL(evidenceUrl);
      if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error();
    } catch {
      throw new Error("Evidence must be a valid HTTP(S) URL.");
    }
  }

  await prisma.$transaction(async (tx) => {
    await lockModerationPlayer(tx, playerId);
    await enrollModeratedPlayer(tx, playerId, authority, true);
    const active = await tx.playerBlacklist.findFirst({
      where: {
        playerId,
        removedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      orderBy: [{ effectiveAt: "desc" }, { id: "desc" }],
    });
    if (active) throw new Error("An effective blacklist already exists.");
    await tx.playerBlacklist.updateMany({
      where: {
        playerId,
        removedAt: null,
        expiresAt: { lte: new Date() },
      },
      data: { removedAt: new Date(), updatedAt: new Date() },
    });
    const actorAuthority = authority.kind === "developer" ? "DEVELOPER" : "COMMUNITY_ADMINISTRATOR";
    const blacklist = await tx.playerBlacklist.create({
      data: {
        playerId,
        classification,
        reason: privateReason,
        evidenceUrl,
        expiresAt,
        actorUserId: authority.userId,
      },
    });
    await tx.communityModerationAction.create({
      data: {
        actorUserId: authority.userId,
        actorAuthority,
        actorRank: authority.kind === "community" ? authority.rank : null,
        playerId,
        blacklistId: blacklist.id,
        actionType: "PLAYER_BLACKLISTED",
        reason: privateReason,
        previousState: undefined,
        resultingState: { classification, expiresAt: expiresAt?.toISOString() ?? null, active: true },
      },
    });
  });
  revalidatePath("/admin/blacklist");
  revalidatePath("/players");
  revalidatePath("/leaderboard");
}

export async function editPlayerBlacklistAction(formData: FormData) {
  const authority = await requireCommunityAuthority();
  const blacklistId = String(formData.get("blacklistId") ?? "").trim();
  const classification = String(formData.get("classification")) === "CHEATING" ? "CHEATING" : "OTHER";
  const expiresValue = String(formData.get("expiresAt") ?? "").trim();
  const expiresAt = expiresValue ? new Date(expiresValue) : null;
  const privateReason = reason(formData);
  if (!blacklistId) throw new Error("Blacklist is required.");
  if (expiresAt && (!Number.isFinite(expiresAt.getTime()) || expiresAt <= new Date())) {
    throw new Error("Expiration must be a future timestamp.");
  }

  await prisma.$transaction(async (tx) => {
    const target = await tx.playerBlacklist.findUnique({ where: { id: blacklistId }, select: { playerId: true } });
    if (!target) throw new Error("Active blacklist not found.");
    await lockModerationPlayer(tx, target.playerId);
    const current = await tx.playerBlacklist.findUnique({ where: { id: blacklistId } });
    if (!current || current.removedAt) throw new Error("Active blacklist not found.");
    await enrollModeratedPlayer(tx, current.playerId, authority, true);
    await tx.playerBlacklist.update({
      where: { id: blacklistId },
      data: { classification, expiresAt, reason: privateReason, updatedAt: new Date() },
    });
    await tx.communityModerationAction.create({
      data: {
        actorUserId: authority.userId,
        actorAuthority: authority.kind === "developer" ? "DEVELOPER" : "COMMUNITY_ADMINISTRATOR",
        actorRank: authority.kind === "community" ? authority.rank : null,
        playerId: current.playerId,
        blacklistId,
        actionType: "PLAYER_BLACKLIST_EDITED",
        reason: privateReason,
        previousState: { classification: current.classification, expiresAt: current.expiresAt?.toISOString() ?? null },
        resultingState: { classification, expiresAt: expiresAt?.toISOString() ?? null },
      },
    });
  });
  revalidatePath("/admin/blacklist");
  revalidatePath("/players");
  revalidatePath("/leaderboard");
}

export async function unblacklistPlayerAction(formData: FormData) {
  const authority = await requireCommunityAuthority();
  const blacklistId = String(formData.get("blacklistId") ?? "").trim();
  const privateReason = reason(formData);
  if (!blacklistId) throw new Error("Blacklist is required.");

  await prisma.$transaction(async (tx) => {
    const target = await tx.playerBlacklist.findUnique({ where: { id: blacklistId }, select: { playerId: true } });
    if (!target) throw new Error("Active blacklist not found.");
    await lockModerationPlayer(tx, target.playerId);
    const current = await tx.playerBlacklist.findUnique({ where: { id: blacklistId } });
    if (!current || current.removedAt) throw new Error("Active blacklist not found.");
    await enrollModeratedPlayer(tx, current.playerId, authority);
    await tx.playerBlacklist.update({
      where: { id: blacklistId },
      data: { removedAt: new Date(), updatedAt: new Date() },
    });
    await tx.communityModerationAction.create({
      data: {
        actorUserId: authority.userId,
        actorAuthority: authority.kind === "developer" ? "DEVELOPER" : "COMMUNITY_ADMINISTRATOR",
        actorRank: authority.kind === "community" ? authority.rank : null,
        playerId: current.playerId,
        blacklistId,
        actionType: "PLAYER_UNBLACKLISTED",
        reason: privateReason,
        previousState: { classification: current.classification, active: true },
        resultingState: { active: false },
      },
    });
  });
  revalidatePath("/admin/blacklist");
  revalidatePath("/players");
  revalidatePath("/leaderboard");
}

export async function updatePlayerModerationNotesAction(formData: FormData) {
  const authority = await requireCommunityAuthority();
  const playerId = String(formData.get("playerId") ?? "").trim();
  const content = String(formData.get("content") ?? "");
  const expectedRevision = Number(formData.get("revision"));
  const privateReason = reason(formData);
  if (!playerId) throw new Error("Player is required.");
  if (content.length > 20_000) throw new Error("Notes are too long.");

  await prisma.$transaction(async (tx) => {
    await lockModerationPlayer(tx, playerId);
    await enrollModeratedPlayer(tx, playerId, authority);
    const latest = await tx.playerModerationNote.findFirst({
      where: { playerId },
      orderBy: [{ revision: "desc" }],
    });
    const revision = latest?.revision ?? 0;
    if (Number.isInteger(expectedRevision) && expectedRevision !== revision) {
      throw new Error("Notes changed concurrently. Reload before saving.");
    }
    await tx.playerModerationNote.create({
      data: {
        playerId,
        revision: revision + 1,
        content,
        actorUserId: authority.userId,
      },
    });
    await tx.communityModerationAction.create({
      data: {
        actorUserId: authority.userId,
        actorAuthority: authority.kind === "developer" ? "DEVELOPER" : "COMMUNITY_ADMINISTRATOR",
        actorRank: authority.kind === "community" ? authority.rank : null,
        playerId,
        actionType: content.length === 0 ? "PLAYER_NOTES_CLEARED" : "PLAYER_NOTES_UPDATED",
        reason: privateReason,
        previousState: { revision, content: latest?.content ?? "" },
        resultingState: { revision: revision + 1, content },
      },
    });
  });
  revalidatePath(`/admin/blacklist`);
}

export async function invalidatePlayerEventsAction(formData: FormData) {
  const authority = await requireCommunityAuthority();
  const playerId = String(formData.get("playerId") ?? "").trim();
  const eventIds = [...new Set(String(formData.get("eventIds") ?? "").split(",").map((value) => value.trim()).filter(Boolean))];
  const privateReason = reason(formData);
  if (!playerId || eventIds.length === 0) throw new Error("Player and at least one Event are required.");

  await prisma.$transaction(async (tx) => {
    await lockModerationPlayer(tx, playerId);
    await enrollModeratedPlayer(tx, playerId, authority);
    const eligible = await tx.auditPlayerResult.findMany({
      where: {
        playerId,
        audit: {
          lifecycle: "FINAL",
          atomicEventUnit: { eventParticipation: { eventId: { in: eventIds } } },
        },
      },
      select: { audit: { select: { atomicEventUnit: { select: { eventParticipation: { select: { eventId: true } } } } } } },
    });
    const matchedIds = new Set(eligible.map((row) => row.audit.atomicEventUnit.eventParticipation.eventId));
    if (matchedIds.size !== eventIds.length) throw new Error("One or more selected Events have no matching Player participation.");

    for (const eventId of eventIds) {
      const existing = await tx.playerEventInvalidation.findUnique({
        where: { playerId_eventId: { playerId, eventId } },
      });
      if (existing && existing.restoredAt === null) continue;
      const invalidation = existing
        ? await tx.playerEventInvalidation.update({
            where: { id: existing.id },
            data: {
              reason: privateReason,
              restoredAt: null,
              invalidatedAt: new Date(),
              actorUserId: authority.userId,
              updatedAt: new Date(),
            },
          })
        : await tx.playerEventInvalidation.create({
            data: {
              playerId,
              eventId,
              reason: privateReason,
              actorUserId: authority.userId,
            },
          });
      await tx.communityModerationAction.create({
        data: {
          actorUserId: authority.userId,
          actorAuthority: authority.kind === "developer" ? "DEVELOPER" : "COMMUNITY_ADMINISTRATOR",
          actorRank: authority.kind === "community" ? authority.rank : null,
          playerId,
          invalidationId: invalidation.id,
          actionType: "PLAYER_EVENT_INVALIDATED",
          reason: privateReason,
          eventIds: [eventId],
          previousState: existing ? { invalidated: false } : undefined,
          resultingState: { invalidated: true, eventId },
        },
      });
    }
  });
  revalidatePath("/admin/blacklist");
  revalidatePath("/leaderboard");
  revalidatePath("/players");
}

export async function restorePlayerEventsAction(formData: FormData) {
  const authority = await requireCommunityAuthority();
  const playerId = String(formData.get("playerId") ?? "").trim();
  const eventIds = [...new Set(String(formData.get("eventIds") ?? "").split(",").map((value) => value.trim()).filter(Boolean))];
  const privateReason = reason(formData);
  if (!playerId || eventIds.length === 0) throw new Error("Player and at least one Event are required.");

  await prisma.$transaction(async (tx) => {
    await lockModerationPlayer(tx, playerId);
    await enrollModeratedPlayer(tx, playerId, authority);
    for (const eventId of eventIds) {
      const existing = await tx.playerEventInvalidation.findUnique({
        where: { playerId_eventId: { playerId, eventId } },
      });
      if (!existing || existing.restoredAt !== null) continue;
      const restoredAt = new Date();
      await tx.playerEventInvalidation.update({
        where: { id: existing.id },
        data: { restoredAt, updatedAt: restoredAt },
      });
      await tx.communityModerationAction.create({
        data: {
          actorUserId: authority.userId,
          actorAuthority: authority.kind === "developer" ? "DEVELOPER" : "COMMUNITY_ADMINISTRATOR",
          actorRank: authority.kind === "community" ? authority.rank : null,
          playerId,
          invalidationId: existing.id,
          actionType: "PLAYER_EVENT_RESTORED",
          reason: privateReason,
          eventIds: [eventId],
          previousState: { invalidated: true, eventId },
          resultingState: { invalidated: false, eventId },
        },
      });
    }
  });
  revalidatePath("/admin/blacklist");
  revalidatePath("/leaderboard");
  revalidatePath("/players");
}
