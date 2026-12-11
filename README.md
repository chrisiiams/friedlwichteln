# Friedlwichteln

Friedlwichteln is a private family Secret Santa project. WIC-001 migrates the existing frontend demo and adds a Fastify API, shared contracts and deployment configuration.

## Start developing

Use Node.js 24 LTS (or Node.js 22.13+ within the 22 line) with npm.

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:5173. The development footer checks `/api/health` through Vite. Verify the same route directly at http://127.0.0.1:5173/api/health. Fastify listens on port 3001. The health endpoint and the migrated frontend demo work without PostgreSQL.

With Docker Engine and Compose, run `docker compose -f compose.dev.yaml up --build` and open the same frontend URL. Run `docker compose -f compose.dev.yaml up -d db` instead to add only PostgreSQL to local Node development. Compose uses a disposable development database password and publishes PostgreSQL on loopback. Rebuild the development containers after source changes. The local npm workflow watches source files.

The frontend demo still includes its synthetic invitations, including `/?token=demo-alex` and `/?token=ungueltig`, and stores mock progress in the browser.

## Root scripts

| Command                | Purpose                                                        |
| ---------------------- | -------------------------------------------------------------- |
| `npm run dev`          | Start Vite and Fastify with shared-package compilation         |
| `npm run build`        | Compile shared contracts and backend, then bundle the frontend |
| `npm run lint`         | Run ESLint                                                     |
| `npm run format:check` | Check Prettier formatting                                      |
| `npm run format`       | Apply Prettier formatting                                      |
| `npm run typecheck`    | Check strict TypeScript in all workspaces                      |
| `npm test`             | Run Vitest and Fastify injection tests                         |
| `npm run test:e2e`     | Run the Playwright browser test                                |
| `npm run db:validate`  | Validate the Prisma schema with a PostgreSQL `DATABASE_URL`    |
| `npm run db:generate`  | Generate Prisma Client when models are added                   |

Run `npx playwright install chromium` before the first browser test. The browser test starts its own local servers, so stop any development processes listening on ports 5173 and 3001 first.

See [architecture](docs/architecture.md), [requirements](docs/requirements.md), [deployment](docs/deployment.md) and [security](docs/security.md).
