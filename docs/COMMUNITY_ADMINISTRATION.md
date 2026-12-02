# Community Administration

Community Administrators are authorized by persistent assignments independent of
Unit and Nation authority. Community Administrator rank is recorded for future
rank-dependent capabilities, but all active Community Administrators have equal
Player moderation authority in the current release.

## Player moderation authority

Developers and Community Administrators may equally:

- blacklist or unblacklist Players;
- edit classification and expiration;
- invalidate or restore explicitly selected Player–Event observations;
- edit, replace, or clear persistent private Player notes.

Developer authority remains superior only for website and system administration:
Developer route access, Community Administrator appointment, rank assignment,
rank changes, and revocation.

Protected decision locking is not used for Player moderation. Any authorized
moderator may reverse a prior blacklist or invalidation decision regardless of
which kind of authority created it. The `CommunityModerationAction` history
records actor, authority type, Community Administrator rank at the time, reason,
previous state, resulting state, and affected Event identifiers.

## Invariants

- `PlayerBlacklist` and `PlayerEventInvalidation` are separate from Audits.
- Finalized Audit observations are never rewritten.
- Expiration is evaluated server-side at read time.
- Current active blacklists exclude Players from individual competitive populations.
- Explicit invalidations exclude observations from individual performance aggregates.
- Organizational and historical statistics remain unchanged.
- Private reasons, evidence URLs, notes, and action history are never public DTOs.
