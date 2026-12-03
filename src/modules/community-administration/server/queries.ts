import "server-only";

import { prisma } from "@/lib/prisma";

export function listCommunityAdministrators() {
  return prisma.communityAdministratorAssignment.findMany({
    where: { revokedAt: null },
    include: { user: { select: { id: true, name: true, email: true } } },
    orderBy: [{ rank: "asc" }, { userId: "asc" }],
  });
}

export function listCommunityAdministratorHistory() {
  return prisma.communityModerationAction.findMany({
    where: {
      actionType: {
        in: [
          "ADMINISTRATOR_APPOINTED",
          "ADMINISTRATOR_RANK_CHANGED",
          "ADMINISTRATOR_REVOKED",
        ],
      },
    },
    include: { actor: { select: { id: true, name: true, email: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 200,
  });
}
