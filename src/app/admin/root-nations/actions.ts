"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";

import {
  getAuthenticatedUserId,
  isWebsiteAdmin,
  logWebsiteAdminSecurityEvent,
} from "@/lib/website-admin";
import { rootNationWorkflows } from "@/modules/units/server/root-nations";
import { UnitManagementError } from "@/modules/units/validation";

export type CreateRootNationResult = {
  error: string | null;
  created: { id: string; name: string } | null;
};

async function requireWebsiteAdmin(): Promise<string> {
  const userId = await getAuthenticatedUserId();
  if (!userId || !isWebsiteAdmin({ id: userId })) notFound();
  return userId;
}

export async function createRootNationAction(
  _previous: CreateRootNationResult,
  formData: FormData,
): Promise<CreateRootNationResult> {
  const actingUserId = await requireWebsiteAdmin();

  try {
    const nation = await rootNationWorkflows().createRootNation({
      name: formData.get("name"),
      description: formData.get("description"),
      imageRef: formData.get("imageRef"),
      discordInvite: formData.get("discordInvite"),
      groupLink: formData.get("groupLink"),
      commanderEmail: formData.get("commanderEmail"),
    });
    logWebsiteAdminSecurityEvent("root_nation.created", {
      actingUserId,
      rootUnitId: nation.id,
      commanderUserId: nation.commanderUserId,
    });
    revalidatePath("/admin");
    revalidatePath("/admin/root-nations");
    revalidatePath("/units");
    return { error: null, created: { id: nation.id, name: nation.name } };
  } catch (error) {
    const message = error instanceof UnitManagementError
      ? error.message
      : "Unable to create the Root Nation. Please try again.";
    if (!(error instanceof UnitManagementError)) {
      console.error("Root Nation creation failed", error);
    }
    logWebsiteAdminSecurityEvent("root_nation.create_failed", { actingUserId });
    return { error: message, created: null };
  }
}
