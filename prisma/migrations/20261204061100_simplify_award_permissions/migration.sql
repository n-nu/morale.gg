ALTER TYPE "Permission" ADD VALUE 'AWARD_BOARD';

ALTER TYPE "AwardBoardStatus" ADD VALUE 'SUBMITTED';
ALTER TYPE "AwardBoardStatus" ADD VALUE 'ARCHIVED';

ALTER TABLE "AwardBoard"
    ADD COLUMN "submittedByUserId" TEXT,
    ADD COLUMN "submittedAt" TIMESTAMP(3),
    ADD COLUMN "reviewedByUserId" TEXT,
    ADD COLUMN "reviewedAt" TIMESTAMP(3),
    ADD COLUMN "revisionReason" TEXT;

ALTER TABLE "AwardBoard"
    ADD CONSTRAINT "AwardBoard_submittedByUserId_fkey"
        FOREIGN KEY ("submittedByUserId") REFERENCES "User"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "AwardBoard_reviewedByUserId_fkey"
        FOREIGN KEY ("reviewedByUserId") REFERENCES "User"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "AwardBoardEntry"
    ADD COLUMN "recommendationCitation" TEXT;
