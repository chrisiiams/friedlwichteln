# Deployment

## Development

Use the npm development workflow for live editing on Windows and Linux. For a containerized development snapshot, run `docker compose -f compose.dev.yaml up --build`. Use `docker compose -f compose.dev.yaml down` to stop it. The named database volume persists across normal shutdowns.

For local Prisma validation, set `DATABASE_URL` to a PostgreSQL URL. With the development database, use `postgresql://friedlwichteln:local-development-only@127.0.0.1:5432/friedlwichteln`. Prisma reads `.env` from the workspace root, or use `$env:DATABASE_URL = '...'` in PowerShell and `export DATABASE_URL='...'` in a POSIX shell. Schema validation does not require a live database.

Run `npm run db:migrate` against the intended development database to apply migrations, including the participant photo key. The health endpoint does not rely on the database. Prisma migrations are an explicit operation and do not run during service startup.

Run `npm run --silent admin:hash-password` in a local terminal and enter a password at the hidden prompt. Set `ADMIN_PASSWORD_HASH` to the resulting line. Keep the hash in a private environment file or inject it into the process environment. For host development, export `DATABASE_URL` and `ADMIN_PASSWORD_HASH` before `npm run dev`. For Compose development, set the hash in the root `.env`. The expected browser origin is `http://127.0.0.1:5173`. Set `APP_ORIGIN` for direct backend process launches using a different browser origin.

## Ubuntu 24.04 production VPS

Install Docker Engine and the Docker Compose plugin. Point `friedlwichteln.duckdns.org` to the VPS. Allow TCP ports 80 and 443 to reach Caddy. Allow UDP 443 if using HTTP/3. Caddy uses public DNS and the published ports for HTTPS and stores certificates and account information in its named data volume. See [Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https).

Copy `.env.example` to `.env` on the VPS and restrict access to that file. Set a unique `POSTGRES_PASSWORD` and a matching `DATABASE_URL` in the form `postgresql://friedlwichteln:<encoded-password>@db:5432/friedlwichteln`. Percent-encode reserved characters in the URL password. PostgreSQL uses `POSTGRES_PASSWORD` when initializing a new data volume. Changing the environment alone does not rotate a password on an existing volume.

Set `ADMIN_PASSWORD_HASH` to enable administrator login. Production Compose sets `APP_ORIGIN` to `https://friedlwichteln.duckdns.org`. Apply pending migrations using a database connection reachable by the migration process before serving domain traffic. A password hash change takes effect after recreating the backend with the new environment.

```sh
docker compose -f compose.prod.yaml config --quiet
docker compose -f compose.prod.yaml up -d --build --wait
docker compose -f compose.prod.yaml ps
curl --fail https://friedlwichteln.duckdns.org/api/health
```

Back up PostgreSQL before updates that add migrations. Preserve the PostgreSQL and Caddy named volumes across updates. Avoid `down -v` unless deliberately removing stored data.

Compose mounts the private `participant-photos` volume at `/app/participant-photos`. For a host-run backend, set `PHOTO_STORAGE_DIR` to an application-owned directory outside the web root. The default `participant-photos` directory is relative to the backend working directory. Keep write access limited to the backend user.

The image prepares the photo directory for the non-root Node user with mode 0700. After restoring a volume, verify the mount is writable by that user and retains private directory and file permissions. Run Prisma migrations from a maintenance environment with the CLI installed. The serving image contains the generated Prisma Client.

Back up PostgreSQL and the photo directory as a matched pair, with photo writes paused during the snapshot. Restore both before starting the backend. Uncertain database commits and failed file cleanup can leave an unreferenced file. During a maintenance window, compare stored UUID filenames with the database references before removing such files. Do not remove files while uploads are active.

For browser verification against real PostgreSQL, apply migrations to an isolated `friedlwichteln_test` database, set `TEST_DATABASE_URL`, then run `npm run test:e2e`. The real workflow creates disposable fixtures and captures six browser screenshots in `test-results/wic-005-006`. Modern browsers are required for native dialogs and AbortSignal helpers. If browser audio is unavailable or playback is blocked, the participant flow continues silently.

## Future GHCR workflow

Build and publish Dockerfile targets `backend` and `gateway` from the same commit. The gateway image contains the compiled frontend. Supply `BACKEND_IMAGE` and `GATEWAY_IMAGE` with immutable tags or digests. Authenticate the deployment host if the packages are private, then run `docker compose -f compose.prod.yaml pull backend gateway` and `docker compose -f compose.prod.yaml up -d --no-build --wait`. Docker Compose supports image references with a local build definition. See [Compose build and image precedence](https://docs.docker.com/reference/compose-file/build/#using-build-and-image).
