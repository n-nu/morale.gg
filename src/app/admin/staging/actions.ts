"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";

import {
  createStagingGrant,
  isStagingAccessEnabled,
  logStagingSecurityEvent,
} from "@/lib/staging-access";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUserId, isWebsiteAdmin } from "@/lib/website-admin";

export type CreateStagingGrantResult = {
  error: string | null;
  plaintextCode: string | null;
};

async function requireStagingAdmin(): Promise<string> {
  if (!isStagingAccessEnabled()) notFound();
  const userId = await getAuthenticatedUserId();
  if (!userId || !isWebsiteAdmin({ id: userId })) notFound();
  return userId;
}

export async function createStagingGrantAction(
  _previous: CreateStagingGrantResult,
  formData: FormData,
): Promise<CreateStagingGrantResult> {
  const userId = await requireStagingAdmin();
  const label = typeof formData.get("label") === "string"
    ? String(formData.get("label")).trim()
    : "";
  const expirationDays = Number(formData.get("expirationDays"));
  const maximumText = formData.get("maximumRedemptions");
  const maximumRedemptions = typeof maximumText === "string" && maximumText.trim() !== ""
    ? Number(maximumText)
    : null;

  if (!label || !Number.isInteger(expirationDays) || expirationDays < 1 || expirationDays > 30) {
    return { error: "Enter a label and an expiration from 1 to 30 days.", plaintextCode: null };
  }
  if (
    maximumRedemptions !== null &&
    (!Number.isInteger(maximumRedemptions) || maximumRedemptions < 1)
  ) {
    return { error: "Maximum redemptions must be a positive integer or blank.", plaintextCode: null };
  }

  const expiresAt = new Date(Date.now() + expirationDays * 24 * 60 * 60 * 1000);
  const { plaintextCode } = await createStagingGrant({
    label,
    expiresAt,
    maxRedemptions: maximumRedemptions,
    createdByUserId: userId,
  });
  logStagingSecurityEvent("grant.created", {
    labelLength: label.length,
    expirationDays,
    maxRedemptions: maximumRedemptions ?? -1,
  });
  revalidatePath("/admin/staging");
  return { error: null, plaintextCode };
}

export async function revokeStagingGrantAction(formData: FormData): Promise<void> {
  await requireStagingAdmin();
  const grantId = formData.get("grantId");
  if (typeof grantId !== "string" || grantId.trim() === "") return;
  await prisma.$transaction(async (tx) => {
    await tx.stagingAccessGrant.update({
      where: { id: grantId },
      data: { revokedAt: new Date() },
    });
    await tx.stagingAccessSession.deleteMany({ where: { grantId } });
  });
  logStagingSecurityEvent("grant.revoked", { grantId: grantId.slice(0, 8) });
  revalidatePath("/admin/staging");
}

export async function deleteStagingGrantAction(formData: FormData): Promise<void> {
  const userId = await requireStagingAdmin();
  const grantId = formData.get("grantId");
  if (typeof grantId !== "string" || grantId.trim() === "") {
    throw new Error("A grant ID is required.");
  }
  const result = await prisma.stagingAccessGrant.deleteMany({
    where: { id: grantId, revokedAt: { not: null } },
  });
  if (result.count !== 1) {
    throw new Error("Only an existing revoked grant can be deleted.");
  }
  logStagingSecurityEvent("grant.deleted", { grantId: grantId.slice(0, 8), userId });
  revalidatePath("/admin/staging");
}
