ALTER TYPE "CommunityModerationActionType" ADD VALUE 'PLAYER_REGISTRY_ADDED';
ALTER TYPE "CommunityModerationActionType" ADD VALUE 'PLAYER_REGISTRY_ARCHIVED';
ALTER TYPE "CommunityModerationActionType" ADD VALUE 'PLAYER_REGISTRY_RESTORED';

CREATE TABLE "PlayerModerationRegistryEntry" (
  "playerId" TEXT NOT NULL,
  "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "addedByUserId" TEXT,
  "archivedAt" TIMESTAMP(3),
  CONSTRAINT "PlayerModerationRegistryEntry_pkey" PRIMARY KEY ("playerId"),
  CONSTRAINT "PlayerModerationRegistryEntry_playerId_fkey"
    FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PlayerModerationRegistryEntry_addedByUserId_fkey"
    FOREIGN KEY ("addedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "PlayerModerationRegistryEntry_archivedAt_addedAt_playerId_idx"
  ON "PlayerModerationRegistryEntry"("archivedAt", "addedAt", "playerId");

-- Retain historical enrollment even after removal, expiration, restoration, or clearing.
-- Do not invent actions or rewrite the existing moderation history.
INSERT INTO "PlayerModerationRegistryEntry" ("playerId", "addedAt", "addedByUserId")
SELECT DISTINCT ON (history."playerId")
  history."playerId", history."createdAt", actor."id"
FROM (
  SELECT "playerId", "createdAt", "actorUserId", "id" FROM "PlayerBlacklist"
  UNION ALL
  SELECT "playerId", "createdAt", "actorUserId", "id" FROM "PlayerModerationNote"
  UNION ALL
  SELECT "playerId", "createdAt", "actorUserId", "id" FROM "PlayerEventInvalidation"
  UNION ALL
  SELECT "playerId", "createdAt", "actorUserId", "id"
    FROM "CommunityModerationAction" WHERE "playerId" IS NOT NULL
) AS history
LEFT JOIN "User" AS actor ON actor."id" = history."actorUserId"
ORDER BY history."playerId", history."createdAt", history."id";
