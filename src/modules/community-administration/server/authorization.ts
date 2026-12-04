import "server-only";

import { notFound } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { getAuthenticatedUserId, isWebsiteAdmin } from "@/lib/website-admin";

export type CommunityAuthority =
  | { kind: "developer"; userId: string }
  | { kind: "community"; userId: string; rank: number };

export async function getCommunityAuthority(): Promise<CommunityAuthority | null> {
  const userId = await getAuthenticatedUserId();
  if (!userId) return null;
  if (isWebsiteAdmin({ id: userId })) return { kind: "developer", userId };
  const assignment = await prisma.communityAdministratorAssignment.findFirst({
    where: { userId, revokedAt: null },
    select: { rank: true },
  });
  return assignment ? { kind: "community", userId, rank: assignment.rank } : null;
}

export async function requireCommunityAuthority(): Promise<CommunityAuthority> {
  const authority = await getCommunityAuthority();
  if (!authority) notFound();
  return authority;
}

export async function requireDeveloperAuthority(): Promise<{ kind: "developer"; userId: string }> {
  const authority = await getCommunityAuthority();
  if (!authority || authority.kind !== "developer") notFound();
  return authority;
}
