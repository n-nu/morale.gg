BEGIN;

ALTER TABLE "GameStatDefinition" ADD COLUMN "displayGroup" TEXT;
ALTER TABLE "GameStatDefinition" DROP COLUMN "valueCount";
ALTER TABLE "GameStatDefinition" DROP COLUMN "separator";

CREATE TABLE "AuditStatValueIndependent" (
  "auditId" TEXT NOT NULL,
  "gameVersionId" TEXT NOT NULL,
  "statDefinitionId" TEXT NOT NULL,
  "value" INTEGER NOT NULL,
  CONSTRAINT "AuditStatValueIndependent_pkey"
    PRIMARY KEY ("auditId", "statDefinitionId"),
  CONSTRAINT "AuditStatValueIndependent_auditId_gameVersionId_fkey"
    FOREIGN KEY ("auditId", "gameVersionId")
    REFERENCES "Audit"("id", "gameVersionId")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "AuditStatValueIndependent_statDefinitionId_gameVersionId_fkey"
    FOREIGN KEY ("statDefinitionId", "gameVersionId")
    REFERENCES "GameStatDefinition"("id", "gameVersionId")
    ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "AuditStatValueIndependent_statDefinitionId_idx"
  ON "AuditStatValueIndependent"("statDefinitionId");

INSERT INTO "GameStatDefinition"
  ("id", "gameVersionId", "key", "label", "sortOrder", "displayGroup", "active", "notes")
VALUES
  ('formation-flags-captured', 'formation-scoring-update', 'flags_captured', 'Flags Captured', 0, 'Flags', true,
   'First previously composite Flags observation.'),
  ('formation-flags-lost', 'formation-scoring-update', 'flags_lost', 'Flags Lost', 1, 'Flags', true,
   'Second previously composite Flags observation.'),
  ('formation-enemies-routed', 'formation-scoring-update', 'enemies_routed', 'Enemies Routed', 2, 'Routs', true,
   'First previously composite Routs observation.'),
  ('formation-times-routed', 'formation-scoring-update', 'times_routed', 'Times Routed', 3, 'Routs', true,
   'Second previously composite Routs observation.'),
  ('formation-overrun-1', 'formation-scoring-update', 'overrun_1', 'Overrun 1', 4, 'Overrun', true,
   'First Overrun observation; meaning unresolved.'),
  ('formation-overrun-2', 'formation-scoring-update', 'overrun_2', 'Overrun 2', 5, 'Overrun', true,
   'Second Overrun observation; meaning unresolved.')
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "AuditStatValueIndependent"
  ("auditId", "gameVersionId", "statDefinitionId", "value")
SELECT v."auditId", v."gameVersionId",
       CASE
         WHEN d."key" = 'flags' AND v."position" = 0 THEN 'formation-flags-captured'
         WHEN d."key" = 'flags' AND v."position" = 1 THEN 'formation-flags-lost'
         WHEN d."key" = 'routs' AND v."position" = 0 THEN 'formation-enemies-routed'
         WHEN d."key" = 'routs' AND v."position" = 1 THEN 'formation-times-routed'
         WHEN d."key" = 'overrun' AND v."position" = 0 THEN 'formation-overrun-1'
         WHEN d."key" = 'overrun' AND v."position" = 1 THEN 'formation-overrun-2'
       END,
       v."value"
FROM "AuditStatValue" v
JOIN "GameStatDefinition" d
  ON d."id" = v."statDefinitionId" AND d."gameVersionId" = v."gameVersionId"
WHERE d."key" IN ('flags', 'routs', 'overrun');

INSERT INTO "AuditStatValueIndependent"
  ("auditId", "gameVersionId", "statDefinitionId", "value")
SELECT v."auditId", v."gameVersionId", v."statDefinitionId", v."value"
FROM "AuditStatValue" v
JOIN "GameStatDefinition" d
  ON d."id" = v."statDefinitionId" AND d."gameVersionId" = v."gameVersionId"
WHERE d."key" NOT IN ('flags', 'routs', 'overrun');

ALTER TABLE "AuditStatValue" DISABLE TRIGGER audit_stat_value_final_immutability;
DROP TABLE "AuditStatValue";
ALTER TABLE "AuditStatValueIndependent" RENAME TO "AuditStatValue";
ALTER TABLE "AuditStatValue" RENAME CONSTRAINT "AuditStatValueIndependent_pkey" TO "AuditStatValue_pkey";
ALTER TABLE "AuditStatValue" RENAME CONSTRAINT "AuditStatValueIndependent_auditId_gameVersionId_fkey" TO "AuditStatValue_auditId_gameVersionId_fkey";
ALTER TABLE "AuditStatValue" RENAME CONSTRAINT "AuditStatValueIndependent_statDefinitionId_gameVersionId_fkey" TO "AuditStatValue_statDefinitionId_gameVersionId_fkey";
ALTER INDEX "AuditStatValueIndependent_statDefinitionId_idx" RENAME TO "AuditStatValue_statDefinitionId_idx";

DELETE FROM "GameStatDefinition"
WHERE "gameVersionId" = 'formation-scoring-update'
  AND "key" IN ('flags', 'routs', 'overrun');

UPDATE "GameStatDefinition"
SET "label" = CASE "key"
      WHEN 'double' THEN 'Double'
      WHEN 'line' THEN 'Line'
      WHEN 'group' THEN 'Group'
      WHEN 'skirmish' THEN 'Skirmish'
      WHEN 'none' THEN 'None'
      ELSE "label"
    END,
    "displayGroup" = CASE "key"
      WHEN 'double' THEN 'Formation'
      WHEN 'line' THEN 'Formation'
      WHEN 'group' THEN 'Formation'
      WHEN 'skirmish' THEN 'Formation'
      WHEN 'none' THEN 'Formation'
      ELSE "displayGroup"
    END,
    "sortOrder" = CASE "key"
      WHEN 'double' THEN 6
      WHEN 'line' THEN 7
      WHEN 'group' THEN 8
      WHEN 'skirmish' THEN 9
      WHEN 'none' THEN 10
      ELSE "sortOrder"
    END
WHERE "gameVersionId" = 'formation-scoring-update';

CREATE OR REPLACE FUNCTION prevent_final_audit_stat_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' AND EXISTS (SELECT 1 FROM "Audit" WHERE "id" = OLD."auditId" AND "lifecycle" = 'FINAL') THEN
    RAISE EXCEPTION 'Finalized Audit statistics are immutable';
  END IF;
  IF TG_OP <> 'DELETE' AND EXISTS (SELECT 1 FROM "Audit" WHERE "id" = NEW."auditId" AND "lifecycle" = 'FINAL') THEN
    RAISE EXCEPTION 'Finalized Audit statistics are immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER audit_stat_value_final_immutability BEFORE INSERT OR UPDATE OR DELETE ON "AuditStatValue"
FOR EACH ROW EXECUTE FUNCTION prevent_final_audit_stat_mutation();

COMMIT;
