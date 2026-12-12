# Friedlwichteln '95

Friedlwichteln '95 is a private family Secret Santa application. Open a personal invitation at `/#token=INVITATION_TOKEN`, activate the DOS startup, and launch `Wichteln.exe` from the desktop after authentication. Open the present to see the assigned name and an optional private photograph. The taskbar controls sound and the application window.

## Start developing

Use Node.js 24 LTS (or Node.js 22.13+ within the 22 line) with npm.

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:5173. The development indicator checks `/api/health` through Vite. Fastify listens on port 3001. A working invitation requires PostgreSQL, applied migrations and a token issued by the [administrator API](docs/api.md).

With Docker Engine and Compose, run `docker compose -f compose.dev.yaml up --build` and open the same frontend URL. Run `docker compose -f compose.dev.yaml up -d db` instead to add only PostgreSQL to local Node development. Compose uses a disposable development database password and publishes PostgreSQL on loopback. Rebuild the development containers after source changes. The local npm workflow watches source files.

## Seed a local demo on Windows

From the repository root in PowerShell, start just PostgreSQL with Docker Desktop running in Linux-container mode. Create the dedicated database once.

```powershell
docker compose -f compose.dev.yaml up -d --wait db
docker compose -f compose.dev.yaml exec db psql -U friedlwichteln -d postgres -c "CREATE DATABASE friedlwichteln_demo;"
$env:DATABASE_URL = 'postgresql://friedlwichteln:local-development-only@127.0.0.1:5432/friedlwichteln_demo'
$env:NODE_ENV = 'development'
npm.cmd run db:migrate
npm.cmd run db:generate
npm.cmd run db:seed:demo
npm.cmd run dev
```

With native PostgreSQL instead, start its Windows service, then use `psql -h 127.0.0.1 -U postgres -d postgres -c "CREATE DATABASE friedlwichteln_demo;"` or run that SQL in pgAdmin. If `psql` is missing from PATH, run it from your PostgreSQL installation’s `bin` directory. Set `DATABASE_URL` using the local role, password and port before running migration, seed and development commands. Use the same PowerShell environment for those commands. If you set `PHOTO_STORAGE_DIR`, use the same absolute directory for both the seed and backend.

Open the printed Chris link in the browser, start the BIOS sequence, launch `Wichteln.exe`, and open the gift. Each run creates a separate drawn event named **Friedlwichteln 1995 – Demo** with eight fictional participants and synthetic portraits. Existing events and invitations are preserved. The seed accepts only a loopback connection to `friedlwichteln_demo` in development. Keep the printed links local and out of Git.

## Open Wichtelverwaltung.exe

Apply the database migrations, generate an administrator password hash locally with `npm run --silent admin:hash-password`, and set the hash as `ADMIN_PASSWORD_HASH` in the same terminal that starts the backend. Open [the administration interface](http://127.0.0.1:5173/admin) on the configured `APP_ORIGIN`. The app uses the server session cookie to restore an active session after a reload.

Create and select an event, add participants and optionally upload photos, then share the invitations as they appear. Link rotation invalidates the previous link. Start the draw after at least two people have been added. The administration view shows progress and first-reveal times. Closing an event disables participant access.

Use process-scoped `TEST_FRONTEND_PORT` and `TEST_BACKEND_PORT` with `npm run test:e2e` to avoid existing development servers. The normal backend port remains 3001. A separate `TEST_DATABASE_URL` is required for the real administrator and participant browser workflows. For a local proxy that still points to an old port, inspect `apps/frontend/.env.development.local` and the shell’s `API_PROXY_TARGET` before restarting Vite.

## Root scripts

| Command                    | Purpose                                                        |
| -------------------------- | -------------------------------------------------------------- |
| `npm run dev`              | Start Vite and Fastify with shared-package compilation         |
| `npm run build`            | Compile shared contracts and backend, then bundle the frontend |
| `npm run lint`             | Run ESLint                                                     |
| `npm run format:check`     | Check Prettier formatting                                      |
| `npm run format`           | Apply Prettier formatting                                      |
| `npm run typecheck`        | Check strict TypeScript in all workspaces                      |
| `npm test`                 | Run Vitest and Fastify injection tests                         |
| `npm run test:e2e`         | Run the Playwright browser test                                |
| `npm run db:validate`      | Validate the Prisma schema with a PostgreSQL `DATABASE_URL`    |
| `npm run db:generate`      | Generate Prisma Client                                         |
| `npm run db:migrate`       | Apply committed migrations to `DATABASE_URL`                   |
| `npm run test:integration` | Run the domain suite against a dedicated PostgreSQL database   |

Run `npx playwright install chromium` before the first browser test. The browser test starts its own local servers, so stop any development processes listening on ports 5173 and 3001 first.

For database integration tests, create a disposable PostgreSQL database named `friedlwichteln_test`. Set both `DATABASE_URL` and `TEST_DATABASE_URL` to that database, then run `npm run db:migrate` followed by `npm run test:integration`. The suite writes synthetic fixtures and temporarily adds a constraint to verify transaction rollback. Use a dedicated test database for each concurrent run.

See [architecture](docs/architecture.md), [requirements](docs/requirements.md), [deployment](docs/deployment.md) and [security](docs/security.md).
