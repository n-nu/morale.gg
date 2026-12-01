# morale.gg

morale.gg is a working information and statistics system for organized multiplayer gaming communities, initially focused on Napoleonic Wars. It brings organization hierarchies, historical rosters, Events, battlefield structure, immutable Audits, and derived statistics into one web application.

## Project Submission

- [Working Application / Run Instructions](#setup)
- [GitHub Repository](https://github.com/n-nu/morale.gg)
- [Requirements](docs/MVP_REQUIREMENTS.md)
- [Design / Architecture](docs/architecture.md)
- [Setup](#setup)
- [Verification](docs/VERIFICATION.md)
- [MVP Demonstration](docs/MVP_DEMO.md)

**Application availability:** Production is not launched. Run the application
locally at `http://localhost:3000`; hosted Preview and Staging readiness must be
verified separately as described below.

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
| `WEBSITE_ADMIN_USER_IDS` | Optional comma-separated Auth.js User IDs for bootstrap website administrators; server-side only. Not needed for the demo. |
| `APP_ENV` | Explicit deployment environment: `local`, `preview`, `staging`, or `production`. |
| `STAGING_ACCESS_ENABLED` | Set to `"true"` only for a staging-mode test deployment; production always takes precedence and disables Staging routes. |
| `STAGING_ACCESS_CODE_SECRET` | Separate server secret for keyed HMAC hashing of temporary access codes. Configure for hosted staging. |
| `STAGING_ACCESS_SESSION_SECRET` | Separate server secret for hashing staging session cookie tokens. Configure for hosted staging. |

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

### Run

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). For the guided 5-10 minute walkthrough, see [MVP Demonstration](docs/MVP_DEMO.md). Setup and verification commands are listed in [docs/VERIFICATION.md](docs/VERIFICATION.md).

## CI and merge protection

Pull requests targeting `main` or `staging` and pushes to either branch run
[`.github/workflows/ci.yml`](.github/workflows/ci.yml).
The workflow provides three stable checks:

- `CI / Quality`: npm install, Prisma validate/generate, lint, and type-check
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
Production launch is deferred, and the staging configuration below must be
verified before pre-production CD can be called complete.

| Environment | Branch / trigger | URL and audience | Database and secrets |
|---|---|---|---|
| Local | Any working branch; start Compose or `npm run dev` | `http://localhost:3000`; developers | Docker PostgreSQL and local `.env` |
| Preview | Feature branch push / PR; Vercel Preview | Vercel-generated URL; developers and reviewers | Neon `preview`; Vercel Preview variables |
| Staging | Merge to `staging`; Vercel Preview branch deployment | `https://staging.morale.gg` when configured; approved private testers | Neon `staging`; Preview variables scoped specifically to Git branch `staging` |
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

### Staging Access Gateway

The canonical Staging deployment requires a temporary server-controlled access
session before application content is served. It is separate from Google login
and application roles. Set `APP_ENV="staging"` and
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

Sign in with Google at `/api/auth/signin`, then open `/staging-admin`.
This exact route does not require a tester code, so administrators can create
the first grant; its page and server actions still require Staging, an
authenticated database User ID, and an exact allowlist match. Other application
pages remain behind the gateway. Enter a purpose, expiration
(1–30 days), and optional redemption limit, then copy the code shown once.
Send the code to the tester. `/staging-access` accepts readable codes, creates
an HttpOnly staging cookie, and then continues to normal application auth.
Revoking or expiring a grant invalidates all sessions derived from it.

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

The application's public pages are not a tester authorization boundary.
Keep Vercel Authentication with Standard Protection enabled for all Preview
deployments, including the staging branch domain and generated URLs; verify
that anonymous requests are denied before sharing. Grant approved external
testers access to the staging branch through Vercel access requests, without
repository write access. Hobby permits one external user; additional testers
may require a plan change. Audit and revoke unneeded shareable links and
automation bypasses. Do not use a shareable bypass link as an approved-user
allowlist. Recheck domain protection and tester access after every settings
change; do not rely on an obscure URL or the app's sign-in page.

If Vercel Deployment Protection on the `staging` environment blocks
`staging.morale.gg` before Next.js can serve `/staging-access`, the repository
owner must use the provider UI to add a domain or deployment exception for
`staging.morale.gg` or otherwise allow application-side gateway traffic.
Preserve Protection for ordinary generated PR Preview URLs. This repository
does not change Vercel or DNS settings automatically.

Create Neon `staging` from the clean `production` baseline, never from Preview
test data. Before a Staging deployment that needs schema changes, verify the
target is the Staging branch and run `npx prisma migrate deploy` with its
**direct**, non-pooled connection as `DATABASE_URL`, then run
`npx prisma migrate status`. The Vercel runtime uses the pooled URL instead.
Never run `prisma migrate dev`, `prisma migrate reset`, or `demo:reset` against
hosted Staging or Production. Neon environment-pull commands can overwrite
local `.env`; keep the Docker URL there.

After configuration, verify the Staging build and database connectivity, then
smoke-test `/`, `/players`, `/units`, and `/events` as an approved tester.
Check Google sign-in and confirm `/dev/sign-in` is unavailable. Also confirm
anonymous users cannot access Staging and Preview does not use Staging data.
CI gates merges into `staging`; Git-triggered Preview deployments may start
before CI finishes and are not themselves a CI gate.

**Pre-production CD: incomplete until the Staging domain, secrets, access,
deployment, and smoke checks are verified. Production CD/public launch:
deferred.** Do not promote `staging` to `main` during this phase. A future
production-release task must configure Production secrets and Google OAuth,
apply and verify Production migrations, configure `morale.gg`, promote via a
protected PR, run production smoke checks, define rollback, and authorize
public launch.
