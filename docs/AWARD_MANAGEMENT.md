# Award Management

## Scope

The Units module owns Award Families, variants, categories, precedence,
distribution policies, grant history, Award Boards, statistics, and the
recipient registry. Public Player and Unit profiles compose Units-owned Award
presentation without exposing private grant metadata.

## Permissions

- `AWARD_CREATION` manages Award definitions, categories, variants, precedence,
  and archive/reactivation.
- `AWARD_GRANT` authorizes distribution through direct grant paths and
  persistent Award Boards.
- `AWARD_REVOCATION` authorizes issuance-controlled instance revocation.
- Existing `MANAGE_AWARDS` scopes are backfilled into explicit creation, grant,
  and revocation grants during migration. Future assignments remain separate.
- A RootUnit Commander retains existing owner-level catalog and deletion
  authority; owner status does not bypass award policy or cross-Nation isolation.

## Possession Policies

- `COLLECTIBLE`: one active family possession per recipient.
- `EXCLUSIVE`: each grant supersedes the recipient's existing family instances
  and variant replacement is recorded as supersession.
- `REPEATABLE`: quantity may create multiple active instances.

Every policy is revalidated transactionally when an Award Board is finalized.
Concurrent writes use serializable transactions and persisted source records.

## Grant Authorities

`DELEGATED`, `ISSUER_CONTROLLED`, and `CUSTOM_AUTHORITIES` are persisted on each
Award Family. Custom authority Units must be the issuing Unit or valid
descendants in the same Nation. The finalization transaction rechecks recipient
eligibility, hierarchy, custom authority assignments, archive state, and Unit
activity.

## Persistence

The implementation preserves historical grant instances separately from current
Player/Unit Award associations. Active, revoked, superseded, and permanently
deleted records are distinguished. Private citations and revocation reasons are
administrative-only fields.

## Public Presentation

Public profiles show active Awards only. Award and variant precedence follows
the issuing Nation, issuing hierarchy, category, Award, and variant ordering.
Unrelated Nations are not compared or intermixed.
