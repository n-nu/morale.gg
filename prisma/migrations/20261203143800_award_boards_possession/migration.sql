CREATE TYPE "AwardPossessionPolicy" AS ENUM ('COLLECTIBLE', 'EXCLUSIVE', 'REPEATABLE');
CREATE TYPE "AwardBoardStatus" AS ENUM ('DRAFT', 'CONFIRMED', 'FINALIZED');

ALTER TABLE "Unit"
    ADD COLUMN "inactiveAt" TIMESTAMP(3),
    ADD COLUMN "dissolvedAt" TIMESTAMP(3);

ALTER TABLE "AwardDefinition"
    ADD COLUMN "possessionPolicy" "AwardPossessionPolicy" NOT NULL DEFAULT 'COLLECTIBLE';

CREATE TABLE "AwardBoard" (
    "id" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" "AwardBoardStatus" NOT NULL DEFAULT 'DRAFT',
    "createdByUserId" TEXT NOT NULL,
    "finalizedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "finalizedAt" TIMESTAMP(3),
    CONSTRAINT "AwardBoard_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AwardBoard_unitId_fkey"
        FOREIGN KEY ("unitId") REFERENCES "Unit"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AwardBoard_createdByUserId_fkey"
        FOREIGN KEY ("createdByUserId") REFERENCES "User"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AwardBoard_finalizedByUserId_fkey"
        FOREIGN KEY ("finalizedByUserId") REFERENCES "User"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "AwardBoard_unitId_status_updatedAt_idx"
    ON "AwardBoard"("unitId", "status", "updatedAt");
CREATE INDEX "AwardBoard_createdByUserId_idx" ON "AwardBoard"("createdByUserId");

CREATE TABLE "AwardBoardEntry" (
    "id" TEXT NOT NULL,
    "boardId" TEXT NOT NULL,
    "playerId" TEXT,
    "unitId" TEXT,
    "awardId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "exclusiveReplacement" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AwardBoardEntry_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AwardBoardEntry_boardId_fkey"
        FOREIGN KEY ("boardId") REFERENCES "AwardBoard"("id")
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AwardBoardEntry_awardId_fkey"
        FOREIGN KEY ("awardId") REFERENCES "AwardDefinition"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AwardBoardEntry_variantId_fkey"
        FOREIGN KEY ("variantId") REFERENCES "AwardVariant"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AwardBoardEntry_playerId_fkey"
        FOREIGN KEY ("playerId") REFERENCES "Player"("playerId")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AwardBoardEntry_unitId_fkey"
        FOREIGN KEY ("unitId") REFERENCES "Unit"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "AwardBoardEntry_boardId_awardId_idx"
    ON "AwardBoardEntry"("boardId", "awardId");
CREATE INDEX "AwardBoardEntry_playerId_idx" ON "AwardBoardEntry"("playerId");
CREATE INDEX "AwardBoardEntry_unitId_idx" ON "AwardBoardEntry"("unitId");

ALTER TABLE "AwardBoardEntry"
    ADD CONSTRAINT "AwardBoardEntry_recipient_check"
    CHECK (("playerId" IS NOT NULL AND "unitId" IS NULL)
        OR ("playerId" IS NULL AND "unitId" IS NOT NULL));

-- Preserve existing MANAGE_AWARDS scopes as explicit legacy-equivalent grant
-- capabilities for creation, granting, and revocation. Future grants remain
-- independent: each capability must be separately assigned.
INSERT INTO "PermissionGrant"
    ("id", "authorizedUserMembershipId", "permission", "scope",
     "delegatedFromGrantId", "createdByUserId", "createdAt", "updatedAt")
SELECT
    'legacy-award-create-' || pg."id",
    pg."authorizedUserMembershipId",
    'AWARD_CREATION',
    pg."scope",
    pg."id",
    pg."createdByUserId",
    pg."createdAt",
    pg."updatedAt"
FROM "PermissionGrant" AS pg
WHERE pg."permission" = 'MANAGE_AWARDS'
  AND pg."revokedAt" IS NULL;

INSERT INTO "PermissionGrant"
    ("id", "authorizedUserMembershipId", "permission", "scope",
     "delegatedFromGrantId", "createdByUserId", "createdAt", "updatedAt")
SELECT
    'legacy-award-grant-' || pg."id",
    pg."authorizedUserMembershipId",
    'AWARD_GRANT',
    pg."scope",
    pg."id",
    pg."createdByUserId",
    pg."createdAt",
    pg."updatedAt"
FROM "PermissionGrant" AS pg
WHERE pg."permission" = 'MANAGE_AWARDS'
  AND pg."revokedAt" IS NULL;

INSERT INTO "PermissionGrant"
    ("id", "authorizedUserMembershipId", "permission", "scope",
     "delegatedFromGrantId", "createdByUserId", "createdAt", "updatedAt")
SELECT
    'legacy-award-revoke-' || pg."id",
    pg."authorizedUserMembershipId",
    'AWARD_REVOCATION',
    pg."scope",
    pg."id",
    pg."createdByUserId",
    pg."createdAt",
    pg."updatedAt"
FROM "PermissionGrant" AS pg
WHERE pg."permission" = 'MANAGE_AWARDS'
  AND pg."revokedAt" IS NULL;
