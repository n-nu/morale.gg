-- CreateTable
CREATE TABLE "StagingAccessGrant" (
    "id" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "maxRedemptions" INTEGER,
    "redemptionCount" INTEGER NOT NULL DEFAULT 0,
    "createdByUserId" TEXT NOT NULL,

    CONSTRAINT "StagingAccessGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StagingAccessSession" (
    "id" TEXT NOT NULL,
    "sessionTokenHash" TEXT NOT NULL,
    "grantId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StagingAccessSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StagingAccessGrant_codeHash_key" ON "StagingAccessGrant"("codeHash");

-- CreateIndex
CREATE INDEX "StagingAccessGrant_expiresAt_idx" ON "StagingAccessGrant"("expiresAt");

-- CreateIndex
CREATE INDEX "StagingAccessGrant_createdByUserId_idx" ON "StagingAccessGrant"("createdByUserId");

-- CreateIndex
CREATE INDEX "StagingAccessGrant_revokedAt_idx" ON "StagingAccessGrant"("revokedAt");

-- CreateIndex
CREATE UNIQUE INDEX "StagingAccessSession_sessionTokenHash_key" ON "StagingAccessSession"("sessionTokenHash");

-- CreateIndex
CREATE INDEX "StagingAccessSession_grantId_idx" ON "StagingAccessSession"("grantId");

-- CreateIndex
CREATE INDEX "StagingAccessSession_expiresAt_idx" ON "StagingAccessSession"("expiresAt");

-- AddForeignKey
ALTER TABLE "StagingAccessGrant" ADD CONSTRAINT "StagingAccessGrant_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StagingAccessSession" ADD CONSTRAINT "StagingAccessSession_grantId_fkey" FOREIGN KEY ("grantId") REFERENCES "StagingAccessGrant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
