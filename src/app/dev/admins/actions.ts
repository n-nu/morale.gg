"use server";

import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";
import { requireDeveloperAuthority } from "@/modules/community-administration/server/authorization";

function requireReason(formData: FormData): string {
  const reason = String(formData.get("reason") ?? "").trim();
  if (!reason || reason.length > 2000) throw new Error("A private reason is required.");
  return reason;
}

export async function appointCommunityAdministratorAction(formData: FormData) {
  const actor = await requireDeveloperAuthority();
  const userId = String(formData.get("userId") ?? "").trim();
  const rank = Number(formData.get("rank"));
  const reason = requireReason(formData);
  if (!userId || !Number.isInteger(rank) || rank < 0) throw new Error("Valid user and nonnegative rank are required.");

  await prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user) throw new Error("Website user not found.");
    const existing = await tx.communityAdministratorAssignment.findFirst({
      where: { userId, revokedAt: null },
    });
    if (existing) throw new Error("This user is already an active Community Administrator.");
    await tx.communityAdministratorAssignment.create({
      data: { userId, rank, appointedByUserId: actor.userId },
    });
    await tx.communityModerationAction.create({
      data: {
        actorUserId: actor.userId,
        actorAuthority: "DEVELOPER",
        targetUserId: userId,
        actionType: "ADMINISTRATOR_APPOINTED",
        reason,
        resultingState: { rank, active: true },
      },
    });
  });
  revalidatePath("/dev/admins");
}

export async function changeCommunityAdministratorRankAction(formData: FormData) {
  const actor = await requireDeveloperAuthority();
  const userId = String(formData.get("userId") ?? "").trim();
  const rank = Number(formData.get("rank"));
  const reason = requireReason(formData);
  if (!userId || !Number.isInteger(rank) || rank < 0) throw new Error("Valid user and nonnegative rank are required.");

  await prisma.$transaction(async (tx) => {
    const assignment = await tx.communityAdministratorAssignment.findFirst({
      where: { userId, revokedAt: null },
    });
    if (!assignment) throw new Error("Active Community Administrator not found.");
    await tx.communityAdministratorAssignment.update({
      where: { id: assignment.id },
      data: { rank },
    });
    await tx.communityModerationAction.create({
      data: {
        actorUserId: actor.userId,
        actorAuthority: "DEVELOPER",
        targetUserId: userId,
        actionType: "ADMINISTRATOR_RANK_CHANGED",
        reason,
        actorRank: assignment.rank,
        previousState: { rank: assignment.rank, active: true },
        resultingState: { rank, active: true },
      },
    });
  });
  revalidatePath("/dev/admins");
}

export async function revokeCommunityAdministratorAction(formData: FormData) {
  const actor = await requireDeveloperAuthority();
  const userId = String(formData.get("userId") ?? "").trim();
  const reason = requireReason(formData);
  if (!userId) throw new Error("User is required.");

  await prisma.$transaction(async (tx) => {
    const assignment = await tx.communityAdministratorAssignment.findFirst({
      where: { userId, revokedAt: null },
    });
    if (!assignment) throw new Error("Active Community Administrator not found.");
    await tx.communityAdministratorAssignment.update({
      where: { id: assignment.id },
      data: { revokedAt: new Date(), revokedByUserId: actor.userId },
    });
    await tx.communityModerationAction.create({
      data: {
        actorUserId: actor.userId,
        actorAuthority: "DEVELOPER",
        targetUserId: userId,
        actionType: "ADMINISTRATOR_REVOKED",
        reason,
        previousState: { rank: assignment.rank, active: true },
        resultingState: { rank: assignment.rank, active: false },
      },
    });
  });
  revalidatePath("/dev/admins");
}
