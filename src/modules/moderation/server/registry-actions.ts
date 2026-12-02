"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { moderationRegistry, ModerationRegistryError } from "./registry";

export type RegistryActionState = { error: string | null };

export async function changeRegistryMembershipAction(
  _previous: RegistryActionState,
  formData: FormData,
): Promise<RegistryActionState> {
  const playerId = String(formData.get("playerId") ?? "");
  const operation = formData.get("operation");
  if (operation !== "add" && operation !== "archive" && operation !== "restore") {
    return { error: "Unknown registry operation." };
  }
  if (formData.get("confirmed") !== "yes") return { error: "Confirm the registry change before continuing." };
  try {
    await moderationRegistry()[operation](playerId);
  } catch (error) {
    if (error instanceof ModerationRegistryError) return { error: error.message };
    throw error;
  }
  revalidatePath("/admin/blacklist");
  revalidatePath("/admin/blacklist/add");
  redirect(operation === "archive" ? "/admin/blacklist"
    : `/admin/blacklist?player=${encodeURIComponent(playerId)}`);
}
