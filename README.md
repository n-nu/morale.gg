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

**Application availability:** No hosted deployment is configured or confirmed. Run the application locally at `http://localhost:3000`; the demonstration uses the repository's seeded local database.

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

Pull requests targeting `main` and pushes to `main` run [`.github/workflows/ci.yml`](.github/workflows/ci.yml).
The workflow provides three stable checks:

- `CI / Quality`: npm install, Prisma validate/generate, lint, and type-check
- `CI / Test`: npm install, Prisma validate/generate, migration deploy/status,
  an isolated PostgreSQL 16 database, demo fixture setup, and the automated suite
- `CI / Build`: npm install, Prisma Client generation, and the Next.js production build

The test database is ephemeral and is never the local, staging, or production
database. CI uses a disposable service container and cancels superseded runs for
the same pull request or ref.

Repository owner configuration is still required:

1. Open **Settings > Rules > Rulesets** and add a ruleset for `main`.
2. Require a pull request before merging.
3. Require status checks `CI / Quality`, `CI / Test`, and `CI / Build`.
4. Enable **Require branches to be up to date**.
5. Block force pushes and branch deletion. Conversation resolution is optional
   for this small team.

This repository cannot verify or claim that live GitHub branch protection is
enabled. The exact required status names are above.

Browser/E2E tests are currently not blocking pull-request CI. The Playwright
configuration remains available for dedicated manual/QA runs; it becomes a
required check only after browser setup is demonstrated to be deterministic.

## Deployment

No hosted deployment provider or live deployment credentials are configured in
this repository. The architecture documents do not establish Vercel, Render, or
another production provider. Therefore this repository does not add a pretend
deployment command or commit provider secrets.

A production deployment, once chosen, must:

- deploy only a commit that passed `CI / Quality`, `CI / Test`, and `CI / Build`;
- run `prisma migrate deploy` before the application rollout;
- never run `prisma migrate dev`, `prisma migrate reset`, or `demo:reset`;
- configure `DATABASE_URL`, `AUTH_SECRET`, Google OAuth credentials, and any
  provider deployment token in provider/GitHub secrets;
- perform a lightweight production smoke check.

If the project adopts provider-native Git deployment, provider settings must
require the CI checks above before or as part of production deployment. Until
that provider and its settings exist, CD is a documented manual owner action,
not an active repository workflow.
