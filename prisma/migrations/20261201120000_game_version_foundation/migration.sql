BEGIN;

CREATE TABLE "GameVersion" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "shortLabel" TEXT,
  "effectiveAt" TIMESTAMP(3) NOT NULL,
  "description" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GameVersion_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "GameVersion_name_key" ON "GameVersion"("name");
CREATE UNIQUE INDEX "GameVersion_effectiveAt_key" ON "GameVersion"("effectiveAt");

INSERT INTO "GameVersion" ("id", "name", "shortLabel", "effectiveAt", "description") VALUES
  ('legacy', 'Legacy Scoring', 'Legacy', '1970-01-01 00:00:00',
   'Existing historical statistics predating the configurable scoreboard format.'),
  ('formation-scoring-update', 'Formation Scoring Update', 'Current', '2026-12-01 00:00:00',
   'Configurable scoreboard statistics for the Formation Scoring Update.');

CREATE TABLE "GameStatDefinition" (
  "id" TEXT NOT NULL,
  "gameVersionId" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "valueCount" INTEGER NOT NULL DEFAULT 1,
  "separator" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "notes" TEXT,
  CONSTRAINT "GameStatDefinition_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GameStatDefinition_valueCount_check" CHECK ("valueCount" > 0),
  CONSTRAINT "GameStatDefinition_key_check" CHECK (length(trim("key")) > 0),
  CONSTRAINT "GameStatDefinition_label_check" CHECK (length(trim("label")) > 0),
  CONSTRAINT "GameStatDefinition_gameVersionId_fkey" FOREIGN KEY ("gameVersionId")
    REFERENCES "GameVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "GameStatDefinition_gameVersionId_key_key" ON "GameStatDefinition"("gameVersionId", "key");
CREATE UNIQUE INDEX "GameStatDefinition_id_gameVersionId_key" ON "GameStatDefinition"("id", "gameVersionId");
CREATE INDEX "GameStatDefinition_gameVersionId_sortOrder_idx" ON "GameStatDefinition"("gameVersionId", "sortOrder");

-- Only existing, understood fields are defined; no new scoring rules are inferred.
INSERT INTO "GameStatDefinition" ("id", "gameVersionId", "key", "label", "sortOrder")
SELECT v."id" || ':' || s.key, v."id", s.key, s.label, s.position
FROM "GameVersion" v
CROSS JOIN (VALUES
  ('flagCaptures', 'Flag Captures', 0),
  ('flagLosses', 'Flag Losses', 1),
  ('stars', 'Stars', 2)
) AS s(key, label, position)
WHERE v."id" = 'legacy';

INSERT INTO "GameVersion" ("id", "name", "shortLabel", "effectiveAt", "description")
VALUES
  ('legacy', 'Legacy Scoring', 'Legacy', '1970-01-01 00:00:00',
   'Existing historical statistics predating the configurable scoreboard format.')
ON CONFLICT ("id") DO UPDATE SET
  "name" = EXCLUDED."name",
  "shortLabel" = EXCLUDED."shortLabel",
  "description" = EXCLUDED."description";

INSERT INTO "GameStatDefinition" ("id", "gameVersionId", "key", "label", "sortOrder", "valueCount", "separator", "notes")
VALUES
  ('formation-flags', 'formation-scoring-update', 'flags', 'Flags', 0, 2, ' / ',
   'Neutral layout identity: numeric values 1 and 2. Semantics are not confirmed.'),
  ('formation-routs', 'formation-scoring-update', 'routs', 'Routs', 1, 2, ' / ',
   'Neutral layout identity: numeric values 1 and 2. Semantics are not confirmed.'),
  ('formation-overrun', 'formation-scoring-update', 'overrun', 'Overrun', 2, 2, ' / ',
   'Neutral layout identity: numeric values 1 and 2. Semantics are not confirmed.'),
  ('formation-double', 'formation-scoring-update', 'double', 'Double', 3, 1, NULL,
   'Neutral numeric scoreboard observation. Scoring semantics are not confirmed.'),
  ('formation-line', 'formation-scoring-update', 'line', 'Line', 4, 1, NULL,
   'Neutral numeric scoreboard observation. Scoring semantics are not confirmed.'),
  ('formation-group', 'formation-scoring-update', 'group', 'Group', 5, 1, NULL,
   'Neutral numeric scoreboard observation. Scoring semantics are not confirmed.'),
  ('formation-skirmish', 'formation-scoring-update', 'skirmish', 'Skirmish', 6, 1, NULL,
   'Neutral numeric scoreboard observation. Scoring semantics are not confirmed.'),
  ('formation-none', 'formation-scoring-update', 'none', 'None', 7, 1, NULL,
   'Neutral numeric scoreboard observation. Scoring semantics are not confirmed.')
ON CONFLICT ("id") DO NOTHING;

ALTER TABLE "Event" ADD COLUMN "gameVersionId" TEXT;
UPDATE "Event" e SET "gameVersionId" = COALESCE(
  (SELECT v."id" FROM "GameVersion" v WHERE v."effectiveAt" <= e."scheduledAt"
   ORDER BY v."effectiveAt" DESC LIMIT 1),
  'legacy'
);
ALTER TABLE "Event" ALTER COLUMN "gameVersionId" SET NOT NULL;
ALTER TABLE "Event" ADD CONSTRAINT "Event_gameVersionId_fkey"
  FOREIGN KEY ("gameVersionId") REFERENCES "GameVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Event_gameVersionId_scheduledAt_idx" ON "Event"("gameVersionId", "scheduledAt");

ALTER TABLE "Audit" ADD COLUMN "gameVersionId" TEXT;
-- The table lock held by ALTER TABLE keeps the existing immutability guard
-- disabled only for this transactional metadata backfill.
ALTER TABLE "Audit" DISABLE TRIGGER audit_final_immutability;
UPDATE "Audit" a SET "gameVersionId" = e."gameVersionId"
FROM "AtomicEventUnit" u
JOIN "EventParticipation" p ON p."id" = u."eventParticipationId"
JOIN "Event" e ON e."id" = p."eventId"
WHERE a."atomicEventUnitId" = u."id";
ALTER TABLE "Audit" ENABLE TRIGGER audit_final_immutability;
ALTER TABLE "Audit" ALTER COLUMN "gameVersionId" SET NOT NULL;
ALTER TABLE "Audit" ADD CONSTRAINT "Audit_gameVersionId_fkey"
  FOREIGN KEY ("gameVersionId") REFERENCES "GameVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "Audit_id_gameVersionId_key" ON "Audit"("id", "gameVersionId");
CREATE INDEX "Audit_gameVersionId_idx" ON "Audit"("gameVersionId");

CREATE TABLE "AuditStatValue" (
  "auditId" TEXT NOT NULL,
  "gameVersionId" TEXT NOT NULL,
  "statDefinitionId" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "value" INTEGER NOT NULL,
  CONSTRAINT "AuditStatValue_position_check" CHECK ("position" >= 0),
  CONSTRAINT "AuditStatValue_pkey" PRIMARY KEY ("auditId", "statDefinitionId", "position"),
  CONSTRAINT "AuditStatValue_auditId_gameVersionId_fkey"
    FOREIGN KEY ("auditId", "gameVersionId") REFERENCES "Audit"("id", "gameVersionId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "AuditStatValue_statDefinitionId_gameVersionId_fkey"
    FOREIGN KEY ("statDefinitionId", "gameVersionId") REFERENCES "GameStatDefinition"("id", "gameVersionId") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "AuditStatValue_statDefinitionId_position_idx" ON "AuditStatValue"("statDefinitionId", "position");

-- Existing writers omit the new fields; assign a version before NOT NULL checks.
CREATE FUNCTION assign_event_game_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."gameVersionId" IS NULL THEN
    SELECT "id" INTO NEW."gameVersionId" FROM "GameVersion"
    WHERE "effectiveAt" <= NEW."scheduledAt" ORDER BY "effectiveAt" DESC LIMIT 1;
    IF NEW."gameVersionId" IS NULL THEN
      SELECT "id" INTO NEW."gameVersionId" FROM "GameVersion"
      ORDER BY "effectiveAt" LIMIT 1;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER event_assign_game_version BEFORE INSERT ON "Event"
FOR EACH ROW EXECUTE FUNCTION assign_event_game_version();

CREATE FUNCTION assign_audit_game_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."gameVersionId" IS NULL THEN
    SELECT e."gameVersionId" INTO NEW."gameVersionId"
    FROM "AtomicEventUnit" u JOIN "EventParticipation" p ON p."id" = u."eventParticipationId"
    JOIN "Event" e ON e."id" = p."eventId" WHERE u."id" = NEW."atomicEventUnitId";
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER audit_assign_game_version BEFORE INSERT ON "Audit"
FOR EACH ROW EXECUTE FUNCTION assign_audit_game_version();

CREATE FUNCTION prevent_final_audit_stat_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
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

-- FINAL Audits remain immutable except for a Game Update reclassification.
-- Other field changes, lifecycle changes, and deletions remain prohibited.
CREATE OR REPLACE FUNCTION prevent_final_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Finalized Audits are immutable and cannot be edited or deleted';
  END IF;
  IF OLD."lifecycle" = 'FINAL' THEN
    IF (to_jsonb(NEW) - 'gameVersionId') IS DISTINCT FROM (to_jsonb(OLD) - 'gameVersionId') THEN
      RAISE EXCEPTION 'Finalized Audits are immutable and cannot be edited';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

COMMIT;
