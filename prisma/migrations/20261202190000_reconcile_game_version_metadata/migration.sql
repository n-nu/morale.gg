BEGIN;

DO $$
BEGIN
  IF (SELECT count(*) FROM "GameStatDefinition"
      WHERE "id" = 'formation-enemies-routed'
        AND "gameVersionId" = 'formation-scoring-update'
        AND "key" = 'enemies_routed'
        AND "notes" IN ('First previously composite Routs observation.',
                        'First Routs observation; others routed.')) <> 1
     OR (SELECT count(*) FROM "GameStatDefinition"
         WHERE "id" = 'formation-times-routed'
           AND "gameVersionId" = 'formation-scoring-update'
           AND "key" = 'times_routed'
           AND "notes" IN ('Second previously composite Routs observation.',
                           'Second Routs observation; self routed.')) <> 1 THEN
    RAISE EXCEPTION 'Unexpected Routs definitions or notes; inspect before reconciliation';
  END IF;
END;
$$;

UPDATE "GameStatDefinition"
SET "notes" = 'First Routs observation; others routed.'
WHERE "id" = 'formation-enemies-routed'
  AND "gameVersionId" = 'formation-scoring-update'
  AND "key" = 'enemies_routed'
  AND "notes" = 'First previously composite Routs observation.';

UPDATE "GameStatDefinition"
SET "notes" = 'Second Routs observation; self routed.'
WHERE "id" = 'formation-times-routed'
  AND "gameVersionId" = 'formation-scoring-update'
  AND "key" = 'times_routed'
  AND "notes" = 'Second previously composite Routs observation.';

ALTER TABLE "GameVersion" ALTER COLUMN "updatedAt" DROP DEFAULT;

COMMIT;
