"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { isStagingAccessEnabled, logStagingSecurityEvent } from "@/lib/staging-access";
import { getAuthenticatedUserId, isWebsiteAdmin } from "@/lib/website-admin";

export async function setStagingAccessEnabledAction(formData: FormData): Promise<void> {
  if (!isStagingAccessEnabled()) notFound();
  const userId = await getAuthenticatedUserId();
  if (!userId || !isWebsiteAdmin({ id: userId })) notFound();

  const value = formData.get("enabled");
  if (value !== "true" && value !== "false") {
    throw new Error("Choose whether the Staging access-code requirement is enabled.");
  }
  const enabled = value === "true";
  await prisma.stagingAccessSettings.upsert({
    where: { id: "staging" },
    create: { id: "staging", enabled, updatedByUserId: userId },
    update: { enabled, updatedByUserId: userId },
  });
  logStagingSecurityEvent(enabled ? "gateway.enabled" : "gateway.disabled", { userId });
  revalidatePath("/", "layout");
}
