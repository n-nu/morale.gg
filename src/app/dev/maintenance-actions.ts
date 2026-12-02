"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";

import { prisma } from "@/lib/prisma";
import {
  isStagingMaintenanceEnabled,
  logStagingMaintenanceEvent,
  runExclusiveMaintenance,
  StagingMaintenanceBusyError,
  WIPE_CONFIRMATION_PHRASE,
  wipeStagingDomainData,
  type StagingWipeSummary,
} from "@/lib/staging-maintenance";
import { getAuthenticatedUserId, isWebsiteAdmin } from "@/lib/website-admin";
import { seedMinimalDemoData, type MinimalDemoSeedCounts } from "../../../prisma/minimal-demo-seed";

export type WipeStagingDataResult = {
  error: string | null;
  summary: StagingWipeSummary | null;
};

export type ReseedDemoDataResult = {
  error: string | null;
  counts: MinimalDemoSeedCounts | null;
};

const PAGES_TO_REVALIDATE = [
  "/admin",
  "/dev",
  "/units",
  "/players",
  "/events",
  "/audits",
  "/statistics",
  "/leaderboard",
];

/**
 * Staging database maintenance requires an authenticated website
 * administrator AND the explicit Staging deployment marker. Unit-scoped roles
 * (Owner/Commander/Manager) and Staging access-code possession never qualify.
 * Outside Staging — most importantly in Production — the actions respond with
 * 404, matching the repository's convention for unavailable admin surfaces.
 */
async function requireStagingMaintenanceAdmin(): Promise<string> {
  if (!isStagingMaintenanceEnabled()) notFound();
  const userId = await getAuthenticatedUserId();
  if (!userId || !isWebsiteAdmin({ id: userId })) notFound();
  return userId;
}

function revalidateDomainPages(): void {
  for (const path of PAGES_TO_REVALIDATE) revalidatePath(path);
}

export async function wipeStagingDataAction(
  _previous: WipeStagingDataResult,
  formData: FormData,
): Promise<WipeStagingDataResult> {
  const actingUserId = await requireStagingMaintenanceAdmin();

  // The confirmation phrase is verified server-side; client validation alone
  // never authorizes the wipe.
  const confirmation = formData.get("confirmation");
  if (typeof confirmation !== "string" || confirmation.trim() !== WIPE_CONFIRMATION_PHRASE) {
    return {
      error: `Type exactly "${WIPE_CONFIRMATION_PHRASE}" to confirm the wipe.`,
      summary: null,
    };
  }

  logStagingMaintenanceEvent("maintenance.wipe_requested", { actingUserId });
  try {
    const summary = await runExclusiveMaintenance(() => wipeStagingDomainData(prisma));
    logStagingMaintenanceEvent("maintenance.wipe_succeeded", {
      actingUserId,
      removedPlayers: summary.removed.players,
      removedUnits: summary.removed.units,
      removedRootUnits: summary.removed.rootUnits,
      removedEvents: summary.removed.events,
      removedAudits: summary.removed.audits,
      preservedUsers: summary.preserved.users,
      preservedStagingAccessGrants: summary.preserved.stagingAccessGrants,
    });
    revalidateDomainPages();
    return { error: null, summary };
  } catch (error) {
    if (error instanceof StagingMaintenanceBusyError) {
      return { error: error.message, summary: null };
    }
    console.error("Staging wipe failed", error);
    logStagingMaintenanceEvent("maintenance.wipe_failed", { actingUserId });
    return { error: "The Staging wipe failed; no data was removed. Please try again.", summary: null };
  }
}

export async function reseedDemoDataAction(): Promise<ReseedDemoDataResult> {
  const actingUserId = await requireStagingMaintenanceAdmin();

  logStagingMaintenanceEvent("maintenance.reseed_requested", { actingUserId });
  try {
    // Reuses the exact service behind `npm run demo:seed:minimal`, including
    // its optional demo-Nation manager assignment.
    const summary = await runExclusiveMaintenance(() =>
      seedMinimalDemoData(prisma, { managerUserId: process.env.DEMO_SEED_MANAGER_USER_ID }),
    );
    const totals = Object.fromEntries(
      Object.entries(summary.counts).map(([kind, entry]) => [kind, entry.created + entry.reused]),
    );
    logStagingMaintenanceEvent("maintenance.reseed_succeeded", {
      actingUserId,
      players: totals.players ?? 0,
      units: totals.units ?? 0,
      events: totals.events ?? 0,
      audits: totals.audits ?? 0,
    });
    revalidateDomainPages();
    return { error: null, counts: summary.counts };
  } catch (error) {
    if (error instanceof StagingMaintenanceBusyError) {
      return { error: error.message, counts: null };
    }
    console.error("Staging demo reseed failed", error);
    logStagingMaintenanceEvent("maintenance.reseed_failed", { actingUserId });
    return { error: "The demo reseed failed. Please try again.", counts: null };
  }
}
