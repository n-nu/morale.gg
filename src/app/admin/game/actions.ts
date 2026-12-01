"use server";

import { revalidatePath } from "next/cache";

import {
  createGameVersion,
  previewGameVersionBoundaryChange,
  updateGameVersion,
  upsertGameStatDefinition,
} from "@/modules/game-versions/server";

export type GameVersionActionState = {
  ok: boolean;
  message: string;
  impact?: {
    eventCount: number;
    auditCount: number;
  };
};

function text(data: FormData, name: string): string {
  return String(data.get(name) ?? "").trim();
}

function dateValue(data: FormData, name: string): Date {
  const value = text(data, name);
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!value || !Number.isFinite(date.getTime())) throw new Error("A valid effective date is required.");
  return date;
}

export async function createGameVersionAction(data: FormData) {
  await createGameVersion({
    name: text(data, "name"),
    shortLabel: text(data, "shortLabel"),
    effectiveAt: dateValue(data, "effectiveAt"),
    description: text(data, "description"),
  });
  revalidatePath("/admin/game");
}

export async function updateGameVersionAction(
  _previous: GameVersionActionState,
  data: FormData,
): Promise<GameVersionActionState> {
  try {
    const result = await updateGameVersion(text(data, "versionId"), {
      name: text(data, "name"),
      shortLabel: text(data, "shortLabel"),
      effectiveAt: dateValue(data, "effectiveAt"),
      description: text(data, "description"),
      confirmed: data.get("confirmed") === "true",
    });
    revalidatePath("/admin/game");
    return "requiresConfirmation" in result
      ? { ok: false, message: "Review the impact, then confirm this boundary change.", impact: result.impact }
      : { ok: true, message: "Game Update saved." };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Unable to save Game Update." };
  }
}

export async function previewGameVersionBoundaryAction(
  _previous: GameVersionActionState,
  data: FormData,
): Promise<GameVersionActionState> {
  try {
    const impact = await previewGameVersionBoundaryChange(
      text(data, "versionId"),
      dateValue(data, "effectiveAt"),
    );
    return {
      ok: true,
      message: `Impact: ${impact.eventCount} Events, ${impact.auditCount} Audits would move.`,
      impact: { eventCount: impact.eventCount, auditCount: impact.auditCount },
    };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Unable to calculate impact." };
  }
}

export async function upsertGameStatDefinitionAction(data: FormData) {
  await upsertGameStatDefinition({
    id: text(data, "definitionId") || undefined,
    gameVersionId: text(data, "gameVersionId"),
    key: text(data, "key"),
    label: text(data, "label"),
    displayOrder: Number(text(data, "displayOrder")),
    valueCount: Number(text(data, "valueCount")),
    separator: text(data, "separator"),
    active: data.get("active") !== "false",
    notes: text(data, "notes"),
  });
  revalidatePath("/admin/game");
}
