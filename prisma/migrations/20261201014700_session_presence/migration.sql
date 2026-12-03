-- Existing sessions have no known activity until they are observed.
ALTER TABLE "Session" ADD COLUMN "lastSeenAt" TIMESTAMP(3);

CREATE INDEX "Session_lastSeenAt_idx" ON "Session"("lastSeenAt");
