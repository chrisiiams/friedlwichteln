# Architecture

| Path                   | Responsibility                                                                |
| ---------------------- | ----------------------------------------------------------------------------- |
| `apps/frontend`        | Migrated React/Vite/SCSS demo and a development-only API connection indicator |
| `apps/backend`         | Fastify application, environment validation and Prisma schema                 |
| `packages/shared`      | Zod health response schema and inferred TypeScript type                       |
| `infrastructure/caddy` | HTTPS, static frontend files and forwarding of `/api`                         |
| `tests/e2e`            | Mobile Chromium test for the browser-to-API path                              |

The frontend uses relative API URLs. Vite proxies `/api` to Fastify on port 3001 during development. In production Caddy serves the compiled Vite assets and passes the original `/api` path to Fastify. The API has one endpoint, `GET /api/health`, which returns `{"status":"ok"}` as a process liveness check. Compose checks PostgreSQL separately using `pg_isready`.

The shared workspace emits JavaScript and declaration files consumed by the application workspaces. Root scripts compile it before starting or verifying the applications.

Prisma uses the PostgreSQL provider and an environment-supplied connection URL. The schema contains the provider and client generator. The foundation has no database models or migrations. Add the first migration with the first persisted feature.
