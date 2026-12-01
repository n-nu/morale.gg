# Live Demonstration Plan

**Target duration:** 5-10 minutes.
**Current submission environment:** `https://staging.morale.gg`, protected by
the application-side Staging access gateway. Production is not released.

## Readiness checklist

The live gateway and anonymous route behavior were verified on 2026-11-30.
The Staging database migration is applied (26/26 migrations; both gateway
tables exist). The current database has one `User` row and zero `Unit`,
`Player`, or `Event` rows, so the application demonstration data and role
accounts still need to be prepared. No plaintext access code or app credential
is in this repository.

Before demo day, the Staging owner must:

1. Create a purpose-labeled temporary grant at `/staging-admin` with a
   short expiry and a suitable redemption limit. Copy the code once and send it
   privately to the TA. Do not commit or screenshot the code.
2. Confirm one Google-authenticated Staging owner/admin and, if demonstrating
   role differences, a second Google-authenticated limited Manager identity.
   The test accounts and user permissions must be explicitly provisioned on
   Staging; local `/dev/sign-in` fixtures are not usable there.
3. Populate a small synthetic demonstration dataset using approved application
   workflows. Do not run `demo:reset` or any destructive seed against hosted
   Staging. Confirm the sample contains no real personal data.
4. Run the exact route, OAuth, and role checks below; verify Vercel reports a
   successful deployment and Neon is healthy.
5. Prepare a local Docker demo database as a fallback, keeping the Staging
   access control intact.

## Run of show

1. **(30 seconds) Identify the release stage.** Open
   `https://staging.morale.gg`; state that this is Staging, not Production, and
   identify the current candidate commit from the final report.
2. **(45 seconds) Show the outer gate.** In an incognito browser, show the
   Staging access screen. Mention that ordinary PR Preview URLs remain under
   Vercel Standard Protection.
3. **(45 seconds) Show denial.** Submit an invalid code and show the generic
   denial. Do not repeatedly probe the rate limiter or disclose a valid code.
4. **(30 seconds) Redeem authorized access.** Enter the TA's privately issued
   temporary code. Confirm the gateway proceeds to normal application
   authentication; the code itself does not sign in or grant a role.
5. **(60 seconds) Authenticate.** Sign in with the prepared Staging Google
   account. Show public Leaderboard, Players, Units, Events, and Statistics
   navigation using the synthetic data.
6. **(90 seconds) Demonstrate a workflow.** For example, open a prepared Event,
   show participation and its ATTACKER/DEFENDER battlefield structure, then
   show an existing finalized Audit and query-derived statistics. Avoid
   changing or finalizing records during the live presentation.
7. **(60 seconds, if prepared) Compare roles.** Sign out and use the separately
   provisioned limited Manager Google identity. Show a permitted operation and
   a denied out-of-scope management operation. Do not use another person's
   account or pretend that local demo fixtures exist on Staging.
8. **(45 seconds) Show delivery evidence.** Briefly show the PR's CI Quality,
   Test, and Build checks and Vercel Preview/branch-deployment result. Explain
   that the browser suite is a manual QA check, not a required PR status.
9. **(45 seconds) Explain local reproducibility.** Point to the README Docker
   quick start, Prisma migrations, demo reset safeguards, test commands, and
   fallback `http://localhost:3000`.

## Fallbacks

- **Google OAuth fails:** stop authenticated steps; do not enable
  `/dev/sign-in`, disable the gateway, or share a bypass. Continue with public
  Staging behavior if safe, show the recorded CI evidence, and use the isolated
  local Docker demo only for application-role workflows.
- **Staging is unavailable:** show the provider deployment/check status and
  switch to the local Compose demo. Do not make a Production change.
- **Network is unavailable:** use a previously captured, secret-free recording
  or screenshots if the course permits; otherwise present the local demo and
  clearly label it local. Do not claim a live Staging check that could not be
  performed.
- **No safe Staging demo dataset/accounts are prepared:** demonstrate the gate
  and CI, then use local seeded identities for product roles. State the
  environment difference plainly.

## Exact source version

At audit time, Staging points to candidate commit `a0767502e2f4b2cb7b440b85343ea877725f2e0b`.
This is not a `v1.0` release and no `milestone-3` tag exists. Reconfirm the
commit after final review and do not call it the submitted release version
until the course/repository owner resolves the release-stage ambiguity.
