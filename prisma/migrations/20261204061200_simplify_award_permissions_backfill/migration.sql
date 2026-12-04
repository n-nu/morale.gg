-- CONFIRMED boards created before submission/review separation are submitted recommendations.
UPDATE "AwardBoard"
SET "status" = 'SUBMITTED'::"AwardBoardStatus"
WHERE "status" = 'CONFIRMED'::"AwardBoardStatus";

-- Consolidate only complete, same-scope legacy capability sets.
INSERT INTO "PermissionGrant"
    ("id", "authorizedUserMembershipId", "permission", "scope",
     "delegatedFromGrantId", "createdByUserId", "createdAt", "updatedAt")
SELECT
    'migrate-award-manage-' || membership_id,
    membership_id,
    'MANAGE_AWARDS'::"Permission",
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
      AND c."delegatedFromGrantId" IS NOT NULL
      AND EXISTS (
          SELECT 1
          FROM "PermissionGrant" source
          JOIN "AuthorizedUserMembership" source_membership
            ON source_membership."id" = source."authorizedUserMembershipId"
          WHERE source."id" = c."delegatedFromGrantId"
            AND source."permission" = 'MANAGE_AWARDS'
            AND source."scope" = c."scope"
            AND source."revokedAt" IS NULL
            AND source_membership."endedAt" IS NULL
      )
      AND EXISTS (
          SELECT 1 FROM "PermissionGrant" g
          WHERE g."authorizedUserMembershipId" = c."authorizedUserMembershipId"
            AND g."permission" = 'AWARD_GRANT'
            AND g."scope" = c."scope"
            AND g."revokedAt" IS NULL
            AND g."delegatedFromGrantId" IS NOT NULL
            AND EXISTS (
                SELECT 1
                FROM "PermissionGrant" grant_source
                WHERE grant_source."id" = g."delegatedFromGrantId"
                  AND grant_source."permission" = 'MANAGE_AWARDS'
                  AND grant_source."scope" = g."scope"
                  AND grant_source."revokedAt" IS NULL
            )
      )
      AND EXISTS (
          SELECT 1 FROM "PermissionGrant" r
          WHERE r."authorizedUserMembershipId" = c."authorizedUserMembershipId"
            AND r."permission" = 'AWARD_REVOCATION'
            AND r."scope" = c."scope"
            AND r."revokedAt" IS NULL
            AND r."delegatedFromGrantId" IS NOT NULL
            AND EXISTS (
                SELECT 1
                FROM "PermissionGrant" revoke_source
                WHERE revoke_source."id" = r."delegatedFromGrantId"
                  AND revoke_source."permission" = 'MANAGE_AWARDS'
                  AND revoke_source."scope" = r."scope"
                  AND revoke_source."revokedAt" IS NULL
            )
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
    'AWARD_BOARD'::"Permission",
    pg."scope",
    NULL,
    pg."createdByUserId",
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM "PermissionGrant" pg
WHERE pg."permission" IN ('AWARD_CREATION', 'AWARD_GRANT', 'AWARD_REVOCATION')
  AND pg."revokedAt" IS NULL
  AND pg."delegatedFromGrantId" IS NOT NULL
  AND EXISTS (
      SELECT 1
      FROM "PermissionGrant" source
      JOIN "AuthorizedUserMembership" source_membership
        ON source_membership."id" = source."authorizedUserMembershipId"
      WHERE source."id" = pg."delegatedFromGrantId"
        AND source."permission" = 'MANAGE_AWARDS'
        AND source."scope" = pg."scope"
        AND source."revokedAt" IS NULL
        AND source_membership."endedAt" IS NULL
  )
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
