# Award Management

## Scope

The Units module owns Award Families, variants, categories, precedence,
distribution policies, grant history, Award Boards, statistics, and the
recipient registry. Public Player and Unit profiles compose Units-owned Award
presentation without exposing private grant metadata.

## Permissions

- `MANAGE_AWARDS` is comprehensive: it manages Award definitions and
  distribution, finalizes boards, revokes instances, and includes board preparation.
- `AWARD_BOARD` allows draft and submitted-board preparation only. It does not
  grant, finalize, revoke, edit definitions, or permanently delete.
- `AWARD_CREATION`, `AWARD_GRANT`, and `AWARD_REVOCATION` are deprecated
  legacy values. They remain in the enum for migration compatibility but provide
  no independent active authorization and are not assignable.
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
