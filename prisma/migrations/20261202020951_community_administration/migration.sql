CREATE TYPE "BlacklistClassification" AS ENUM ('CHEATING', 'OTHER');
CREATE TYPE "CommunityModerationActionType" AS ENUM (
  'ADMINISTRATOR_APPOINTED',
  'ADMINISTRATOR_RANK_CHANGED',
  'ADMINISTRATOR_REVOKED',
  'PLAYER_BLACKLISTED',
  'PLAYER_UNBLACKLISTED',
  'PLAYER_BLACKLIST_EDITED',
  'PLAYER_NOTES_UPDATED',
  'PLAYER_NOTES_CLEARED',
  'PLAYER_EVENT_INVALIDATED',
  'PLAYER_EVENT_RESTORED'
);
CREATE TYPE "CommunityActionAuthority" AS ENUM ('DEVELOPER', 'COMMUNITY_ADMINISTRATOR');

CREATE TABLE "CommunityAdministratorAssignment" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "rank" INTEGER NOT NULL,
  "appointedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revokedAt" TIMESTAMP(3),
  "appointedByUserId" TEXT NOT NULL,
  "revokedByUserId" TEXT,
  CONSTRAINT "CommunityAdministratorAssignment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CommunityAdministratorAssignment_rank_check" CHECK ("rank" >= 0)
);
CREATE UNIQUE INDEX "CommunityAdministratorAssignment_one_active_idx"
  ON "CommunityAdministratorAssignment"("userId") WHERE "revokedAt" IS NULL;
CREATE INDEX "CommunityAdministratorAssignment_revokedAt_rank_userId_idx"
  ON "CommunityAdministratorAssignment"("revokedAt", "rank", "userId");
CREATE INDEX "CommunityAdministratorAssignment_rank_idx"
  ON "CommunityAdministratorAssignment"("rank");

ALTER TABLE "CommunityAdministratorAssignment"
  ADD CONSTRAINT "CommunityAdministratorAssignment_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "PlayerBlacklist" (
  "id" TEXT NOT NULL,
  "playerId" TEXT NOT NULL,
  "classification" "BlacklistClassification" NOT NULL,
  "reason" TEXT NOT NULL,
  "evidenceUrl" TEXT,
  "effectiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3),
  "removedAt" TIMESTAMP(3),
  "actorUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PlayerBlacklist_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "PlayerBlacklist"
  ADD CONSTRAINT "PlayerBlacklist_playerId_fkey"
  FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "PlayerBlacklist_playerId_effectiveAt_idx" ON "PlayerBlacklist"("playerId", "effectiveAt");
CREATE INDEX "PlayerBlacklist_playerId_removedAt_expiresAt_idx" ON "PlayerBlacklist"("playerId", "removedAt", "expiresAt");
CREATE INDEX "PlayerBlacklist_classification_effectiveAt_idx" ON "PlayerBlacklist"("classification", "effectiveAt");
CREATE INDEX "PlayerBlacklist_actorUserId_idx" ON "PlayerBlacklist"("actorUserId");
CREATE UNIQUE INDEX "PlayerBlacklist_one_unremoved_record_idx"
  ON "PlayerBlacklist"("playerId") WHERE "removedAt" IS NULL;

CREATE TABLE "PlayerModerationNote" (
  "id" TEXT NOT NULL,
  "playerId" TEXT NOT NULL,
  "revision" INTEGER NOT NULL,
  "content" TEXT NOT NULL,
  "actorUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PlayerModerationNote_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PlayerModerationNote_playerId_revision_key" UNIQUE ("playerId", "revision")
);
ALTER TABLE "PlayerModerationNote"
  ADD CONSTRAINT "PlayerModerationNote_playerId_fkey"
  FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "PlayerModerationNote_playerId_createdAt_idx" ON "PlayerModerationNote"("playerId", "createdAt");
CREATE INDEX "PlayerModerationNote_actorUserId_idx" ON "PlayerModerationNote"("actorUserId");

CREATE TABLE "PlayerEventInvalidation" (
  "id" TEXT NOT NULL,
  "playerId" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "invalidatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "restoredAt" TIMESTAMP(3),
  "actorUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PlayerEventInvalidation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PlayerEventInvalidation_playerId_eventId_key" UNIQUE ("playerId", "eventId")
);

ALTER TABLE "PlayerEventInvalidation"
  ADD CONSTRAINT "PlayerEventInvalidation_playerId_fkey"
  FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "PlayerEventInvalidation_eventId_fkey"
  FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "PlayerEventInvalidation_playerId_restoredAt_idx"
  ON "PlayerEventInvalidation"("playerId", "restoredAt");
CREATE INDEX "PlayerEventInvalidation_eventId_idx" ON "PlayerEventInvalidation"("eventId");
CREATE INDEX "PlayerEventInvalidation_actorUserId_idx" ON "PlayerEventInvalidation"("actorUserId");

CREATE TABLE "CommunityModerationAction" (
  "id" TEXT NOT NULL,
  "actorUserId" TEXT NOT NULL,
  "actorAuthority" "CommunityActionAuthority" NOT NULL,
  "actorRank" INTEGER,
  "playerId" TEXT,
  "targetUserId" TEXT,
  "blacklistId" TEXT,
  "invalidationId" TEXT,
  "actionType" "CommunityModerationActionType" NOT NULL,
  "reason" TEXT NOT NULL,
  "previousState" JSONB,
  "resultingState" JSONB,
  "eventIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CommunityModerationAction_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "CommunityModerationAction"
  ADD CONSTRAINT "CommunityModerationAction_actorUserId_fkey"
  FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "CommunityModerationAction_playerId_fkey"
  FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "CommunityModerationAction_blacklistId_fkey"
  FOREIGN KEY ("blacklistId") REFERENCES "PlayerBlacklist"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "CommunityModerationAction_invalidationId_fkey"
  FOREIGN KEY ("invalidationId") REFERENCES "PlayerEventInvalidation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "CommunityModerationAction_actorUserId_createdAt_idx"
  ON "CommunityModerationAction"("actorUserId", "createdAt");
CREATE INDEX "CommunityModerationAction_playerId_createdAt_idx"
  ON "CommunityModerationAction"("playerId", "createdAt");
CREATE INDEX "CommunityModerationAction_targetUserId_createdAt_idx"
  ON "CommunityModerationAction"("targetUserId", "createdAt");
CREATE INDEX "CommunityModerationAction_actionType_createdAt_idx"
  ON "CommunityModerationAction"("actionType", "createdAt");
CREATE INDEX "CommunityModerationAction_blacklistId_idx" ON "CommunityModerationAction"("blacklistId");
CREATE INDEX "CommunityModerationAction_invalidationId_idx" ON "CommunityModerationAction"("invalidationId");
