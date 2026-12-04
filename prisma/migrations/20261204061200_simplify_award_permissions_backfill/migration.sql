-- CONFIRMED boards created before submission/review separation are submitted recommendations.
UPDATE "AwardBoard"
SET "status" = 'SUBMITTED'
WHERE "status" = 'CONFIRMED';

-- Consolidate only complete, same-scope legacy capability sets.
INSERT INTO "PermissionGrant"
    ("id", "authorizedUserMembershipId", "permission", "scope",
     "delegatedFromGrantId", "createdByUserId", "createdAt", "updatedAt")
SELECT
    'migrate-award-manage-' || membership_id,
    membership_id,
    'MANAGE_AWARDS',
    scope,
    NULL,
    creator_user_id,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM (
    SELECT DISTINCT c."authorizedUserMembershipId" AS membership_id,
                    c."scope",
                    c."createdByUserId" AS creator_user_id
    FROM "PermissionGrant" c
    WHERE c."permission" = 'AWARD_CREATION'
      AND c."revokedAt" IS NULL
      AND EXISTS (
          SELECT 1 FROM "PermissionGrant" g
          WHERE g."authorizedUserMembershipId" = c."authorizedUserMembershipId"
            AND g."permission" = 'AWARD_GRANT'
            AND g."scope" = c."scope"
            AND g."revokedAt" IS NULL
      )
      AND EXISTS (
          SELECT 1 FROM "PermissionGrant" r
          WHERE r."authorizedUserMembershipId" = c."authorizedUserMembershipId"
            AND r."permission" = 'AWARD_REVOCATION'
            AND r."scope" = c."scope"
            AND r."revokedAt" IS NULL
      )
) complete_grants
WHERE NOT EXISTS (
    SELECT 1 FROM "PermissionGrant" m
    WHERE m."authorizedUserMembershipId" = membership_id
      AND m."permission" = 'MANAGE_AWARDS'
      AND m."scope" = scope
      AND m."revokedAt" IS NULL
);

-- Preserve recommendation access for partial legacy capability assignments.
-- Partial assignments receive AWARD_BOARD only, never comprehensive authority.
INSERT INTO "PermissionGrant"
    ("id", "authorizedUserMembershipId", "permission", "scope",
     "delegatedFromGrantId", "createdByUserId", "createdAt", "updatedAt")
SELECT DISTINCT
    'migrate-award-board-' || pg."authorizedUserMembershipId" || '-' || pg."scope",
    pg."authorizedUserMembershipId",
    'AWARD_BOARD',
    pg."scope",
    NULL,
    pg."createdByUserId",
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM "PermissionGrant" pg
WHERE pg."permission" IN ('AWARD_CREATION', 'AWARD_GRANT', 'AWARD_REVOCATION')
  AND pg."revokedAt" IS NULL
  AND NOT EXISTS (
      SELECT 1 FROM "PermissionGrant" b
      WHERE b."authorizedUserMembershipId" = pg."authorizedUserMembershipId"
        AND b."permission" = 'AWARD_BOARD'
        AND b."scope" = pg."scope"
        AND b."revokedAt" IS NULL
  )
  AND NOT (
      EXISTS (
          SELECT 1 FROM "PermissionGrant" c
          WHERE c."authorizedUserMembershipId" = pg."authorizedUserMembershipId"
            AND c."permission" = 'AWARD_CREATION'
            AND c."scope" = pg."scope"
            AND c."revokedAt" IS NULL
      )
      AND
      EXISTS (
          SELECT 1 FROM "PermissionGrant" g
          WHERE g."authorizedUserMembershipId" = pg."authorizedUserMembershipId"
            AND g."permission" = 'AWARD_GRANT'
            AND g."scope" = pg."scope"
            AND g."revokedAt" IS NULL
      )
      AND EXISTS (
          SELECT 1 FROM "PermissionGrant" r
          WHERE r."authorizedUserMembershipId" = pg."authorizedUserMembershipId"
            AND r."permission" = 'AWARD_REVOCATION'
            AND r."scope" = pg."scope"
            AND r."revokedAt" IS NULL
      )
  );
