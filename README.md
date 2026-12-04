# morale.gg

morale.gg is a working information and statistics system for organized multiplayer gaming communities, initially focused on Napoleonic Wars. It brings organization hierarchies, historical rosters, Events, battlefield structure, immutable Audits, and derived statistics into one web application.

## Project Submission

- [Staging application](https://staging.morale.gg) — custom access code, then
  normal Google authentication (server-verified Developers are code-exempt);
  no shared code is published here
- [Working Application / Run Instructions](#setup)
- [GitHub Repository](https://github.com/n-nu/morale.gg)
- [Requirements](docs/MVP_REQUIREMENTS.md)
- [Design / Architecture](docs/architecture.md)
- [Setup](#setup)
- [Verification](docs/VERIFICATION.md)
- [MVP Demonstration](docs/MVP_DEMO.md)
- [Milestone 3 final report](docs/MILESTONE-3-FINAL-REPORT.md)
- [Milestone 3 metrics](docs/MILESTONE-3-METRICS.md)
- [AI-assisted workflow evidence](docs/AI-ASSISTED-WORKFLOW-STAGING-ACCESS.md)
- [Risk register](docs/RISK-REGISTER.md)
- [Maintenance and support](docs/MAINTENANCE-SUPPORT-PLAN.md)
- [Semester retrospective](docs/SEMESTER-RETROSPECTIVE.md)
- [Contribution statement](docs/CONTRIBUTION-STATEMENT.md)
- [Live demo plan](docs/LIVE-DEMO-PLAN.md)

**Release status:** The live Staging application is at
`https://staging.morale.gg` and is protected by the application-side temporary
access gateway. An authorized access code is followed by ordinary Google
authentication, or Developers may sign in directly at the gateway without a
code. Production is intentionally not launched; the current
Staging commit is not a tagged `v1.0` release.

**Repository status:** This is a private educational project (`package.json`
marks it private). No root license file is present; ask the project owner
before redistributing or reusing the source.

## MVP

The MVP supports Google authentication, public Unit and Player records, hierarchical organization and roster management, Event creation and participation decisions, two-sided battlefield organization, Companies and Event Command Groups, Audit drafting/finalization, Event Battle results, and Player/Unit/Ranker/Commander/General/attendance statistics. Public statistics are derived at query time from effective finalized Audits.

The canonical [MVP requirements](docs/MVP_REQUIREMENTS.md) distinguish implemented behavior from deferred work. The design decisions and domain flow are in [docs/architecture.md](docs/architecture.md).

## Setup

### Quick start for grading (no Google credentials needed)

Requires Node.js `>=20.9.0`, npm, and Docker (Desktop or Compose).

```bash
git clone https://github.com/n-nu/morale.gg.git
cd morale.gg
cp .env.example .env        # PowerShell: Copy-Item .env.example .env
docker compose up
```

The Compose app container waits for PostgreSQL, generates Prisma Client, applies
the migration chain, and starts the Next.js development server. PostgreSQL 16
uses a persistent `morale_gg_postgres_data` volume. Demo data is not loaded
automatically.

Useful commands:

| Purpose | Command |
|---|---|
| Start | `npm run docker:up:detached` |
| Stop | `npm run docker:down` |
| Restart | `npm run docker:restart` |
| Logs | `npm run docker:logs` |
| Apply migrations | `npm run db:migrate:deploy` |
| Reset demo data | `npm run demo:reset -- --confirm-demo-reset` |
| Lint | `npm run lint` |
| Type-check | `npm run type-check` |
| Tests | `npm test` |
| Coverage | `npm run test:coverage` |
| Production build | `npm run build` |

The production build generates Prisma Client automatically. Prisma requires
`DATABASE_URL` to be set for generation, but does not connect to the database.

Open [http://localhost:3000/dev/sign-in](http://localhost:3000/dev/sign-in) (or click **Demo sign-in** in the header) and choose an identity:

| Identity | Seeded authority |
|---|---|
| Demo Root Commander (`demo-user-root-commander`) | Commander of the root Unit: full Unit, roster, Event, and Audit authority; owns every demo Event. Start here. |
| Prussian / British Army Manager | Commander of one source-based Unit subtree only. |
| Prussian / British Army Audit Submitter | `SUBMIT_AUDITS` for that branch only. |
| Limited Aragón Roster Manager | `MANAGE_ROSTER` on one formation only. |
| Event-only Manager | Manager of one Event; no Unit authority. |

Use **Sign out** and pick another identity to compare permission scopes. On an empty database, the confirmed reset creates the root Unit and its Commander automatically; no User ID lookup, `db:seed`, or `WEBSITE_ADMIN_USER_IDS` configuration is required. Public organization and selected Roblox profile facts are source-dated; all seeded game memberships, Events, Audits, results, and statistics are synthetic. See [Demo data sources](docs/DEMO_DATA_SOURCES.md).

**Development sign-in is local-only.** It works only when the server runs under `npm run dev` (`NODE_ENV=development`) **and** `.env` sets `DEV_SIGN_IN_ENABLED="true"` (the `.env.example` default). Under `npm run build` / `npm start` the page returns 404 and its server action refuses to create sessions. It accepts only the fixed seeded demo identities and grants no permissions beyond their seeded authority; Google OAuth remains the only production sign-in. See [ADR-20260930-009](docs/decisions/ADR-20260930-009.md).

### Prerequisites

- Node.js `>=20.9.0` (Next.js requirement; verified here with `24.15.0`)
- npm (not pinned separately in the manifest; lockfile v3, verified here with `11.12.1`)
- Docker Desktop or Docker Compose, running the repository's PostgreSQL `16` service
- Optional: a Google OAuth client, only to sign in with a real Google account

On Windows PowerShell, use `npm.cmd` if the execution policy blocks `npm.ps1`.

### Install and configure

```bash
git clone https://github.com/n-nu/morale.gg.git
cd morale.gg
npm ci
```

Copy `.env.example` to `.env` (`Copy-Item .env.example .env` in PowerShell). The defaults work for local development with demo sign-in. To use Google sign-in, also set the values below. Generate a local Auth.js secret with:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Set the Google OAuth redirect URI to `http://localhost:3000/api/auth/callback/google`.

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Prisma and application PostgreSQL connection string; defaults to the local Compose database. |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_PORT` | Local Compose database name, user, disposable password, and host port. Keep these values local. |
| `AUTH_SECRET` | Random Auth.js session/signing secret. The example placeholder is acceptable only for local development. |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Optional Google OAuth client credentials; not needed for demo sign-in. |
| `DEV_SIGN_IN_ENABLED` | `"true"` enables `/dev/sign-in` under `npm run dev` only; ignored by production builds. |
| `ROOT_UNIT_COMMANDER_USER_ID` | Required only for `db:seed` (Google-account root setup below). |
| `ROOT_UNIT_NAME` | Optional display name for the initial root Unit. |
| `WEBSITE_ADMIN_USER_IDS` | Optional comma-separated Auth.js User IDs for bootstrap website administrators; server-side only and required for `/admin`. Not needed for the demo. |
| `APP_ENV` | Explicit deployment environment: `local`, `preview`, `staging`, or `production`. |
| `STAGING_ACCESS_ENABLED` | Set to `"true"` only for a staging-mode test deployment; production always takes precedence and disables Staging routes. |
| `STAGING_ACCESS_CODE_SECRET` | Separate server secret for keyed HMAC hashing of temporary access codes. Configure for hosted staging. |
| `STAGING_ACCESS_SESSION_SECRET` | Separate server secret for hashing staging session cookie tokens. Configure for hosted staging. |

`VERCEL_ENV` and `VERCEL` are provider-supplied deployment identifiers; do not
set them manually in hosted deployments. `NODE_ENV` is managed by Next.js.
`QA_STAGING`, `QA_PRODUCTION`, `QA_BASE_URL`, and `UNITS_DEMO_MODE` are
test-only controls, not hosted Staging or Production configuration.

### Create the database and root Unit

Start PostgreSQL and prepare its schema:

```bash
docker compose up -d
npm run db:validate
npm run db:generate
npm run db:migrate:deploy
```

For the demo, run the explicitly confirmed reset command below; it bootstraps the root Unit on an empty database.

Optional, to make your own Google account the root Commander instead: start the app with `npm run dev`, sign in once with Google to create an Auth.js User, and stop the dev server. Run `npm exec -- dotenv -e .env -- prisma studio`, copy that User row's `id` into `ROOT_UNIT_COMMANDER_USER_ID` in `.env`, then initialize the root Unit:

```bash
npm run db:seed
```

The seed requires an existing User and creates or updates the stable root Unit `root-morale-gg`. It does not create Player records.

### Reset and reseed demo data

```bash
npm run demo:reset -- --confirm-demo-reset
```

**Destructive to development data:** the `--confirm-demo-reset` flag is required for every run. The reset removes application data other than the canonical RootUnit and designated Unit identity, its Commander User and linked Auth.js Accounts, the active Commander membership, and that User's existing login sessions. Other Users (and their accounts/sessions) are deleted. It recreates source-based Roblox organization/profile records plus synthetic roster history, Events, participation, battlefield structure, Audits, and results; it leaves Prisma migration history unchanged. The command refuses production, unsupported `NODE_ENV` values, unconfirmed, hosted, non-loopback/non-Compose targets, or a database with more than one RootUnit. On a database with no RootUnit it first creates `root-morale-gg` commanded by the fixture User `demo-user-root-commander`.

Seeded manager identities have no passwords or Google Accounts. Locally they are reachable only through the development sign-in described above; there is no password login, and production has no impersonation flow.

### Minimal additive demo seed (local or Staging)

```bash
npm run demo:seed:minimal
```

Unlike `demo:reset`, this command is **additive and idempotent**: it never
deletes or overwrites existing records, and running it repeatedly leaves one
copy of the same dataset (re-runs report records as reused). It creates one
clearly synthetic demo Nation — `Demo Kingdom` with the `1st Demo Regiment`,
`Alpha Company`, and `Bravo Company` — ten synthetic Players
(`DemoFalcon`, `DemoWolf`, …), active memberships plus one historical period,
one completed `Demo Grand Battle` Event with a two-sided battle structure,
two finalized Audits, and an effective Event result, so the public Units,
Players, Events, Statistics, and Leaderboard pages have useful demonstration
data. All records carry deterministic `demo-seed-*`/`Demo*` identifiers and a
`SYNTHETIC DEMO DATA` description.

Safety rules, enforced by the command:

- **Production is refused.** Execution fails closed when `NODE_ENV`,
  `APP_ENV`, or `VERCEL_ENV` is `production`.
- **Hosted Staging requires explicit opt-in.** A non-loopback database host is
  seeded only when both `APP_ENV=staging` and `ALLOW_STAGING_DEMO_SEED=true`
  are set. Loopback (localhost) targets run without extra flags.
- The command prints only a record summary — never the database URL,
  credentials, or session material.

To let an existing signed-in account manage the demo Nation, set
`DEMO_SEED_MANAGER_USER_ID` to that account's Auth.js `User.id` before
running the seed. The User must already exist; the seed grants normal
Unit-scoped permissions over the demo Nation only and never website-admin
authority. The synthetic `Demo Kingdom Commander` User has no Auth.js Account
and cannot sign in anywhere.

To seed hosted Staging from a local checkout (PowerShell example; the
variables override `.env` values for this session only):

```powershell
$env:DATABASE_URL = "<staging-postgresql-url>"   # from the secret store; never commit it
$env:APP_ENV = "staging"
$env:ALLOW_STAGING_DEMO_SEED = "true"
$env:DEMO_SEED_MANAGER_USER_ID = "<existing staging User.id>"  # optional
npm run demo:seed:minimal
```

Warnings and limitations:

- Staging seeding is additive; never run `demo:reset`, `prisma migrate reset`,
  or `prisma migrate dev` against hosted Staging.
- The data is entirely synthetic and intended for demonstration/testing only.
- Finalized Audits are immutable by design, so no automated cleanup command is
  provided; removing the demo Nation afterwards requires manual database
  administration.
- The seed adds a second RootUnit on a database that already has one. Local
  `demo:reset` refuses databases with more than one RootUnit, so on a local
  development database prefer `demo:reset` for the full demo world and use
  the minimal seed on an empty local database or on Staging.


### Run

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). For the guided 5-10 minute walkthrough, see [MVP Demonstration](docs/MVP_DEMO.md). Setup and verification commands are listed in [docs/VERIFICATION.md](docs/VERIFICATION.md).

## CI and merge protection

Pull requests targeting `main` or `staging` and pushes to either branch run
[`.github/workflows/ci.yml`](.github/workflows/ci.yml).
The workflow provides three stable checks:

- `CI / Quality`: migration immutability checks for PRs, npm install, Prisma
  validate/generate, lint, and type-check; see [migration policy](docs/MIGRATION_HISTORY.md)
- `CI / Test`: npm install, Prisma validate/generate, migration deploy/status,
  an isolated PostgreSQL 16 database, demo fixture setup, and the automated suite
- `CI / Build`: npm install, Prisma Client generation, and the Next.js production build

The test database is ephemeral and is never the local, staging, or production
database. CI uses a disposable service container and cancels superseded runs for
the same pull request or ref.

The `Protect Main` and `Protect Staging` GitHub rulesets require a pull request,
the three checks above, an up-to-date branch, and block force pushes and branch
deletion. Check **Settings > Rules > Rulesets** if repository settings change.

Browser/E2E tests are currently not blocking pull-request CI. The Playwright
configuration remains available for dedicated manual/QA runs; it becomes a
required check only after browser setup is demonstrated to be deterministic.

## Deployment

The intended path is feature branch -> PR Preview and CI -> merge to `staging`
-> private tester verification -> eventual `staging` to `main` PR. `staging`
is a release candidate; `main` is production-approved code, not staging.
Production launch is deferred. As of 2026-11-30, the canonical Staging domain
reaches the app-side gateway, the Staging migration is applied, and anonymous
route checks pass. See the [Milestone 3 report](docs/MILESTONE-3-FINAL-REPORT.md)
for precise evidence and remaining demo/release actions.

| Environment | Branch / trigger | URL and audience | Database and secrets |
|---|---|---|---|
| Local | Any working branch; start Compose or `npm run dev` | `http://localhost:3000`; developers | Docker PostgreSQL and local `.env` |
| Preview | Feature branch push / PR; Vercel Preview | Vercel-generated URL; developers and reviewers | Neon `preview`; Vercel Preview variables |
| Staging | Merge to `staging`; Vercel branch deployment | `https://staging.morale.gg`; temporary gateway code, then approved Google users | Neon `staging`; branch-specific Staging variables |
| Production | `main`; future production deployment only | `https://morale.gg`, not released; future public audience | Neon `production`; future Production-scoped secrets, not configured in this phase |

Vercel Preview's `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, and
`AUTH_GOOGLE_SECRET` must use the Preview database, a Preview-only secret, and
the development/Preview Google OAuth client. For `staging`, add branch-specific
Preview overrides for all four names, using the pooled Staging database URL, a
unique Staging secret, and preferably a separate Staging Google OAuth client.
Branch overrides take precedence over general Preview values. Without all
overrides, a Staging deployment may inherit Preview data or credentials: do not
invite testers until isolation has been verified. Never put secrets in source
control, and do not set `DEV_SIGN_IN_ENABLED` or `UNITS_DEMO_MODE` for hosted
deployments. An optional `WEBSITE_ADMIN_USER_IDS` must be environment-specific.

In Vercel **Settings > Domains**, assign `staging.morale.gg` to Git branch
`staging`, configure the DNS records Vercel requests, and verify the resulting
branch domain. Do not attach the apex `morale.gg` during this phase. Register
`https://staging.morale.gg/api/auth/callback/google` on the Staging Google
client. Preview deployment URLs change, so their Google callback origins need
an explicit strategy. Environment changes require a new deployment.

### Website administration (`/admin`)

`/admin` is the platform administration dashboard for website administrators.
It is ordinary application functionality (valid in Staging and future
Production) and requires an authenticated Auth.js User whose `User.id` is in
`WEBSITE_ADMIN_USER_IDS`; everyone else receives 404. Unit-scoped roles such
as Commander or Manager never grant access. On Staging, authenticated Developers
are exempt from the Staging access-code gateway, including on `/dev`; other
accounts still require valid Staging access. Developer authorization itself is
not gated by `STAGING_ACCESS_ENABLED`.

`/admin/root-nations` lists existing Root Nations and bootstraps new ones: the
administrator enters the Nation profile and the website-account email of an
existing Auth.js User, and one transaction creates the top-level Unit, its
RootUnit designation, that User's Commander (level-0) membership, and the
canonical full-root permission grants (the same set the demo root Commander
holds). The assigned User can then manage the Nation through normal Unit
management; they do not become a website administrator. The dashboard also
lists authenticated users with an unexpired session observed in the last five
minutes, deduplicated by user. Authenticated browsers send a lightweight
one-minute heartbeat; signing out removes that session from the list. The
additive session-presence migration must be deployed before this version.
In Staging, `/admin` links to `/admin/staging` for access-code management.

### Staging Database Maintenance (`/admin`, Staging only)

On the canonical Staging deployment (`APP_ENV="staging"`), `/admin` shows a
**Database Maintenance** section with two website-administrator actions:

- **Wipe Staging Data** removes application/domain data (Audits and their
  children, Event battle structure and results, participation, Events,
  memberships, authority and delegation records, Rank/Award catalogs and
  grants, Players, Units, and Root Nations) in one transaction. It always
  preserves Auth.js identity records (`User`, `Account`, `Session`,
  `VerificationToken`), Staging access grants/sessions, the schema, and
  `_prisma_migrations`, so administrators can still sign in, reopen `/admin`,
  and reseed afterwards, and TA access codes keep working. The wipe requires
  typing `WIPE STAGING` in a confirmation modal; the server re-validates the
  phrase independently.
- **Reseed Demo Data** runs the same service as `npm run demo:seed:minimal`
  (deterministic and idempotent; see
  [Minimal additive demo seed](#minimal-additive-demo-seed-local-or-staging)).

Both actions require an authenticated website administrator
(`WEBSITE_ADMIN_USER_IDS`) and the explicit `APP_ENV="staging"` marker;
`STAGING_ACCESS_ENABLED="true"` alone never enables them, Unit-scoped roles and
Staging access codes never qualify, and in Production the section is absent and
direct requests receive 404. `npm run test:staging-maintenance` covers the
authorization matrix and the wipe/reseed behavior against a disposable schema.

### Staging Access Gateway

The canonical Staging deployment requires either a valid temporary
server-controlled access session or a server-verified authenticated Developer
before application content is served while the access-code gateway is enabled.
Ordinary authenticated users and Community
Administrators, regardless of rank, still require valid Staging access. An access
code grants no application authority. Set `APP_ENV="staging"` and
`STAGING_ACCESS_ENABLED="true"` on the Staging deployment, plus separate
`STAGING_ACCESS_CODE_SECRET` and `STAGING_ACCESS_SESSION_SECRET` values. Do not
enable the gateway in ordinary Preview or Production environments. Production
always wins if `APP_ENV` or `VERCEL_ENV` identifies it, and Staging-only pages
and APIs return 404 there.

Configure `WEBSITE_ADMIN_USER_IDS` with the Auth.js User ID of the Staging
administrator (the Staging database `User.id`, not an email, Google provider ID,
or `Player.id`). Use bare comma-separated IDs such as `user-1,user-2` in Vercel's
value field, without literal quotes or JSON brackets. Surrounding whitespace on
each entry is trimmed; empty entries (including trailing commas) deny access.
No additional Owner or application role is required.

On `/dev`, Developers can use **Staging access-code gateway** to enable or
disable the access-code requirement for everyone on Staging. It defaults to
**Enabled**. When disabled, visitors can browse without a code and
`/staging-access` redirects to the home page. Google authentication and all
application permissions, including Developer-only `/dev` access, remain
unchanged. The control is unavailable outside Staging and cannot be used by
Community Administrators.

The setting is stored in the environment's database, not in a browser cookie or
process variable, and is read on each protected server request. Changes apply
on the next server request without a redeploy. Re-enabling the gateway restores
normal grant/session validation and the Developer exemption; existing grants
and sessions are not deleted or extended. Staging data wipes preserve the
setting. Apply the additive `20261203160500_staging_access_settings` migration
through the normal migration process before deploying this version. Missing
settings default to enabled; storage errors do not silently disable the gate.
The deployment environment markers are not changed by this control:
Staging-only tools remain available, `/dev/sign-in` remains unavailable on
Staging, and Production authentication is unaffected.

Use **Sign in with Google** directly on `/staging-access`. The server action
uses the existing Google OAuth provider and returns to the gateway. Only an
unexpired Auth.js database session whose User ID matches the server-side
`WEBSITE_ADMIN_USER_IDS` allowlist exempts its holder, across all application
pages including `/dev`. A verified Developer is redirected from the gateway to
the application; signing in as any other account leaves code redemption
available. Client-provided identity/role claims and request headers cannot grant
the exemption.

Staging middleware runs in Node.js to reuse the existing database-backed
Auth.js verifier and validate Staging grants before protected requests,
including server actions, execute. It overwrites the public-route marker rather
than trusting a client-supplied header. The root layout retains an independent
server-side access check. Non-Staging requests do not invoke this middleware
authorization flow; Production authentication and environment precedence are
unchanged. No separate auth service, new credentials, or deployment/provider
configuration is required.

Developers can open `/dev/staging` without a tester code to create the first
grant; its page and server actions still require Staging, an authenticated
database User ID, and an exact allowlist match. The old `/staging-admin` URL
redirects to the new route and does not provide a separate implementation.
Enter a purpose, expiration
(1–30 days), and optional redemption limit, then copy the code shown once.
Send the code to the tester. `/staging-access` accepts readable codes, creates
an HttpOnly staging cookie, and then continues to normal application auth.
Revoking or expiring a grant invalidates all sessions derived from it. A
revoked grant may be permanently deleted after confirmation; any remaining
associated Staging sessions are removed by the database's cascading foreign
key, while independent security logs are retained. Active grants cannot be
deleted.

The allowlist is read server-side at request time, but Vercel environment
changes apply only to new deployments. After updating the Preview variable
scoped to branch `staging`, create a successful **Preview** deployment of that
branch. Do not select a Production rebuild. The browser `/api/auth/session`
response omits the ID by default; Auth.js v5 server-side `auth()` preserves the
Prisma adapter's database User, including its ID.

The session lifetime is 24 hours and is always capped by the grant expiration.
Codes and session tokens are stored only as keyed HMAC hashes; plaintext codes
appear once in the creation response and are never written to browser storage
or application logs. The redemption endpoint is rate limited and enforces
maximum redemptions transactionally. `/dev/sign-in` remains local-only and is
404 on Staging and Production.

For local or isolated browser testing, set `STAGING_ACCESS_ENABLED="true"` and
explicitly run the disposable database/migration procedure in
[docs/VERIFICATION.md](docs/VERIFICATION.md). Do not enable this flag merely to
make ordinary local demo sign-in or PR Previews private.

Keep Vercel Standard Protection enabled for generated PR Preview deployments.
The `staging.morale.gg` domain has a narrow exception under Vercel **Settings >
Deployment Protection > Deployment Protection Exceptions**, so requests reach
the application-side gateway. Do not exempt generated Preview URLs or use a
shareable bypass link as an allowlist. Recheck the exception and Preview
protection after provider-setting changes; this repository does not change
Vercel or DNS settings automatically.

Create Neon `staging` from the clean `production` baseline, never from Preview
test data. Before a Staging deployment that needs schema changes, verify the
target is the Staging branch and run `npx prisma migrate deploy` with its
**direct**, non-pooled connection as `DATABASE_URL`, then run
`npx prisma migrate status`. The Vercel runtime uses the pooled URL instead.
Never run `prisma migrate dev`, `prisma migrate reset`, or `demo:reset` against
hosted Staging or Production. Neon environment-pull commands can overwrite
local `.env`; keep the Docker URL there.

The 2026-11-30 anonymous smoke check observed `/staging-access` returning 200,
`/`, `/staging-admin`, `/players`, `/units`, and `/events` redirecting to the
gateway, and `/dev/sign-in` returning 404. The Neon Staging branch reports all
26 migrations applied and both access tables present. A valid-code flow and
authenticated role checks still require a privately issued grant and prepared
Staging demo identities/data; see the [live demo plan](docs/LIVE-DEMO-PLAN.md).
The configured secret values are intentionally not recorded here.

CI gates merges into `staging`; Git-triggered Vercel deployments may start
before CI finishes and are not themselves a CI gate.

**Staging deployment and migration are verified; authenticated demo access,
role checks, and deployed secret-value verification remain before the Staging
demo is fully ready. Production CD/public launch is deferred.** Do not promote
`staging` to `main` during this phase. A future production-release task must
configure Production secrets and Google OAuth, apply and verify Production
migrations, configure `morale.gg`, promote via a protected PR, run production
smoke checks, define rollback, and authorize public launch.
