import "server-only";

import { notFound } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { getAuthenticatedUserId, isWebsiteAdmin } from "@/lib/website-admin";

export const PRESENCE_WINDOW_MS = 5 * 60 * 1000;
export const PRESENCE_WRITE_INTERVAL_MS = 60 * 1000;

export async function recordSessionActivity(sessionToken: string, now = new Date()): Promise<void> {
  await prisma.session.updateMany({
    where: {
      sessionToken,
      expires: { gt: now },
      OR: [
        { lastSeenAt: null },
        { lastSeenAt: { lt: new Date(now.getTime() - PRESENCE_WRITE_INTERVAL_MS) } },
      ],
    },
    data: { lastSeenAt: now },
  });
}

export async function getOnlineUsers(now = new Date()): Promise<{ id: string; name: string | null; lastSeenAt: Date }[]> {
  const userId = await getAuthenticatedUserId();
  if (!userId || !isWebsiteAdmin({ id: userId })) notFound();

  const sessions = await prisma.session.findMany({
    where: {
      expires: { gt: now },
      lastSeenAt: { gte: new Date(now.getTime() - PRESENCE_WINDOW_MS) },
    },
    select: { lastSeenAt: true, user: { select: { id: true, name: true } } },
    orderBy: { lastSeenAt: "desc" },
  });
  const users = new Map<string, { id: string; name: string | null; lastSeenAt: Date }>();
  for (const session of sessions) {
    if (session.lastSeenAt && !users.has(session.user.id)) {
      users.set(session.user.id, { ...session.user, lastSeenAt: session.lastSeenAt });
    }
  }
  return [...users.values()];
}

export function formatLastActive(lastSeenAt: Date, now = new Date()): string {
  const minutes = Math.floor(Math.max(0, now.getTime() - lastSeenAt.getTime()) / 60_000);
  return minutes === 0 ? "Now" : `${minutes} min ago`;
}
