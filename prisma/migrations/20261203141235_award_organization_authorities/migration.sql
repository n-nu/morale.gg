ALTER TYPE "Permission" ADD VALUE 'AWARD_CREATION';
ALTER TYPE "Permission" ADD VALUE 'AWARD_GRANT';
ALTER TYPE "Permission" ADD VALUE 'AWARD_REVOCATION';

CREATE TYPE "AwardGrantPolicy" AS ENUM ('DELEGATED', 'ISSUER_CONTROLLED', 'CUSTOM_AUTHORITIES');
CREATE TYPE "AwardGrantStatus" AS ENUM ('ACTIVE', 'REVOKED', 'SUPERSEDED');

CREATE TABLE "AwardOrganizationCategory" (
    "id" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AwardOrganizationCategory_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AwardOrganizationCategory_unitId_fkey"
        FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AwardOrganizationCategory_unitId_name_key"
    ON "AwardOrganizationCategory"("unitId", "name");
CREATE INDEX "AwardOrganizationCategory_unitId_sortOrder_name_idx"
    ON "AwardOrganizationCategory"("unitId", "sortOrder", "name");

ALTER TABLE "AwardDefinition"
    ADD COLUMN "issuingUnitId" TEXT,
    ADD COLUMN "organizationCategoryId" TEXT,
    ADD COLUMN "grantPolicy" "AwardGrantPolicy" NOT NULL DEFAULT 'DELEGATED',
    ADD COLUMN "archivedAt" TIMESTAMP(3),
    ADD COLUMN "inactiveAt" TIMESTAMP(3);

ALTER TABLE "AwardDefinition"
    ADD CONSTRAINT "AwardDefinition_issuingUnitId_fkey"
        FOREIGN KEY ("issuingUnitId") REFERENCES "Unit"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "AwardDefinition_organizationCategoryId_fkey"
        FOREIGN KEY ("organizationCategoryId") REFERENCES "AwardOrganizationCategory"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "AwardDefinition_issuingUnitId_organizationCategoryId_sortOrder_idx"
    ON "AwardDefinition"("issuingUnitId", "organizationCategoryId", "sortOrder");

UPDATE "AwardDefinition" AS award
SET "issuingUnitId" = root."unitId"
FROM "RootUnit" AS root
WHERE root."unitId" = award."rootUnitId";

CREATE TABLE "AwardVariant" (
    "id" TEXT NOT NULL,
    "awardId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "imageRef" TEXT,
    "description" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AwardVariant_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AwardVariant_awardId_fkey"
        FOREIGN KEY ("awardId") REFERENCES "AwardDefinition"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AwardVariant_awardId_name_key" ON "AwardVariant"("awardId", "name");
CREATE INDEX "AwardVariant_awardId_sortOrder_name_idx" ON "AwardVariant"("awardId", "sortOrder", "name");

INSERT INTO "AwardVariant" ("id", "awardId", "name", "imageRef", "description", "sortOrder", "createdAt", "updatedAt")
SELECT 'variant-' || award."id", award."id", award."name",
       award."imageRef", award."description", 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "AwardDefinition" AS award;

CREATE TABLE "AwardGrantAuthority" (
    "id" TEXT NOT NULL,
    "awardId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AwardGrantAuthority_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AwardGrantAuthority_awardId_fkey"
        FOREIGN KEY ("awardId") REFERENCES "AwardDefinition"("id")
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AwardGrantAuthority_unitId_fkey"
        FOREIGN KEY ("unitId") REFERENCES "Unit"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AwardGrantAuthority_awardId_unitId_key"
    ON "AwardGrantAuthority"("awardId", "unitId");
CREATE INDEX "AwardGrantAuthority_unitId_idx" ON "AwardGrantAuthority"("unitId");

CREATE TABLE "AwardGrantInstance" (
    "id" TEXT NOT NULL,
    "awardId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "playerId" TEXT,
    "unitId" TEXT,
    "issuingUnitId" TEXT NOT NULL,
    "recipientUnitId" TEXT,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "AwardGrantStatus" NOT NULL DEFAULT 'ACTIVE',
    "revokedAt" TIMESTAMP(3),
    "revokedByUserId" TEXT,
    "supersededAt" TIMESTAMP(3),
    "supersededByGrantId" TEXT,
    "citation" TEXT,
    "privateCitation" TEXT,
    CONSTRAINT "AwardGrantInstance_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AwardGrantInstance_awardId_fkey"
        FOREIGN KEY ("awardId") REFERENCES "AwardDefinition"("id")
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AwardGrantInstance_variantId_fkey"
        FOREIGN KEY ("variantId") REFERENCES "AwardVariant"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AwardGrantInstance_playerId_fkey"
        FOREIGN KEY ("playerId") REFERENCES "Player"("playerId")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AwardGrantInstance_unitId_fkey"
        FOREIGN KEY ("unitId") REFERENCES "Unit"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AwardGrantInstance_issuingUnitId_fkey"
        FOREIGN KEY ("issuingUnitId") REFERENCES "Unit"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AwardGrantInstance_recipientUnitId_fkey"
        FOREIGN KEY ("recipientUnitId") REFERENCES "Unit"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "AwardGrantInstance_awardId_status_grantedAt_idx"
    ON "AwardGrantInstance"("awardId", "status", "grantedAt");
CREATE INDEX "AwardGrantInstance_variantId_status_grantedAt_idx"
    ON "AwardGrantInstance"("variantId", "status", "grantedAt");
CREATE INDEX "AwardGrantInstance_playerId_status_grantedAt_idx"
    ON "AwardGrantInstance"("playerId", "status", "grantedAt");
CREATE INDEX "AwardGrantInstance_unitId_status_grantedAt_idx"
    ON "AwardGrantInstance"("unitId", "status", "grantedAt");
CREATE INDEX "AwardGrantInstance_recipientUnitId_grantedAt_idx"
    ON "AwardGrantInstance"("recipientUnitId", "grantedAt");
CREATE INDEX "AwardGrantInstance_issuingUnitId_grantedAt_idx"
    ON "AwardGrantInstance"("issuingUnitId", "grantedAt");

INSERT INTO "AwardGrantInstance"
    ("id", "awardId", "variantId", "playerId", "issuingUnitId", "recipientUnitId", "grantedAt", "status")
SELECT 'grant-' || pg."awardId" || '-' || pg."playerId",
       pg."awardId",
       'variant-' || pg."awardId",
       pg."playerId",
       award."issuingUnitId",
       membership."unitId",
       CURRENT_TIMESTAMP,
       'ACTIVE'
FROM "PlayerAwardGrant" AS pg
JOIN "AwardDefinition" AS award ON award."id" = pg."awardId"
LEFT JOIN LATERAL (
    SELECT membership."unitId"
    FROM "UnitMembership" AS membership
    JOIN "Unit" AS unit ON unit."id" = membership."unitId"
    WHERE membership."playerId" = (
        SELECT "id" FROM "Player" WHERE "playerId" = pg."playerId"
    )
      AND membership."endedAt" IS NULL
      AND unit."rootUnitId" = award."rootUnitId"
    ORDER BY membership."startedAt" DESC
    LIMIT 1
) AS membership ON true
WHERE award."issuingUnitId" IS NOT NULL;

INSERT INTO "AwardGrantInstance"
    ("id", "awardId", "variantId", "unitId", "issuingUnitId", "recipientUnitId", "grantedAt", "status")
SELECT 'grant-' || ug."awardId" || '-' || ug."unitId",
       ug."awardId",
       'variant-' || ug."awardId",
       ug."unitId",
       award."issuingUnitId",
       ug."unitId",
       CURRENT_TIMESTAMP,
       'ACTIVE'
FROM "UnitAwardGrant" AS ug
JOIN "AwardDefinition" AS award ON award."id" = ug."awardId"
WHERE award."issuingUnitId" IS NOT NULL;
