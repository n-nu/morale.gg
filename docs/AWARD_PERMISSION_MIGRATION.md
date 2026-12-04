# Award Permission Migration Impact

## Scope

The forward migrations in:

- `20261204061100_simplify_award_permissions`
- `20261204061200_simplify_award_permissions_backfill`

introduce `AWARD_BOARD` and add the submitted-board accountability fields.

## Existing Assignments

- Existing `MANAGE_AWARDS` assignments are preserved unchanged.
- Existing `AWARD_CREATION`, `AWARD_GRANT`, and `AWARD_REVOCATION` assignments
  remain as deprecated database records for audit purposes.
- The active authorization code no longer treats those deprecated values as
  independent permissions.
- The permission assignment interface no longer exposes deprecated values.

## Safe Consolidation

When one membership has active `AWARD_CREATION`, `AWARD_GRANT`, and
`AWARD_REVOCATION` grants with the same scope, the migration creates one
`MANAGE_AWARDS` grant with that scope. This does not expand authority because
the three grants collectively represented the same comprehensive scope.

## Partial and Differently Scoped Assignments

A partial or differently scoped explicit capability assignment is not converted
into `MANAGE_AWARDS`. This prevents privilege escalation.

Partial assignments receive `AWARD_BOARD` access at the same organizational
scope where appropriate, preserving access to recommendation preparation
without granting catalog, distribution, or revocation authority.

## Historical Boards

Existing `CONFIRMED` boards are converted to `SUBMITTED`, representing a
recommendation awaiting administrative review rather than an automatically
authorized distribution.

## Verification Queries

Use these read-only queries after migration:

```sql
SELECT permission, scope, count(*)
FROM "PermissionGrant"
WHERE "revokedAt" IS NULL
GROUP BY permission, scope
ORDER BY permission, scope;

SELECT pg."authorizedUserMembershipId", pg."permission", pg."scope"
FROM "PermissionGrant" pg
WHERE pg."permission" IN (
  'AWARD_CREATION',
  'AWARD_GRANT',
  'AWARD_REVOCATION'
)
AND pg."revokedAt" IS NULL;

SELECT status, count(*)
FROM "AwardBoard"
GROUP BY status
ORDER BY status;
```
