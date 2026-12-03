-- CreateTable
CREATE TABLE "StagingAccessSettings" (
    "id" TEXT NOT NULL DEFAULT 'staging',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedByUserId" TEXT,

    CONSTRAINT "StagingAccessSettings_pkey" PRIMARY KEY ("id")
);
