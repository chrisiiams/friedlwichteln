# Deployment

For Windows and Linux development, follow [README](../README.md). For a containerized development snapshot, start `db` with `docker compose -f compose.dev.yaml up -d --wait db`, apply migrations with `npm run db:migrate:dev` using the local development database URL, then run `docker compose -f compose.dev.yaml up --build`.

## Ubuntu 24.04 production VPS

Install Docker Engine and the Compose plugin. Point `friedlwichteln.duckdns.org` to the VPS and allow TCP 80 and 443 to reach Caddy. Allow UDP 443 for HTTP/3. Preserve Caddy's data volume for certificate and account state. [Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https)

Install the matching source checkout or Compose configuration. Copy `.env.example` to a private `.env` with mode 0600. Set a unique PostgreSQL password and its matching `DATABASE_URL` using host `db`. Percent-encode reserved characters in the URL password. Changing the environment alone does not rotate a password on an existing volume. Use single quotes around the generated administrator password hash in the env file. Set immutable `BACKEND_IMAGE` and `GATEWAY_IMAGE` references for published releases.

Run `docker compose -f compose.prod.yaml config --quiet`. Start the database and apply pending migrations from an approved maintenance environment with the Prisma CLI and access to the private database network. The serving image contains the generated Prisma Client. Start the services with `docker compose -f compose.prod.yaml up -d --wait`. Confirm `/admin`, `/api/health` and `/api/ready` over HTTPS. Readiness must return 200 before participant traffic. Recreate the backend after an administrator password hash change.

The backend writes private WebP files to the named photo volume as the unprivileged Node user. Keep directory mode 0700 and file mode 0600. For a host-run backend, place the application-owned photo directory outside the web root. Preserve the PostgreSQL, photo and Caddy volumes across updates. Avoid `down -v` on any project with data to retain.

## Backup and recovery

Run the scripts from the checkout matching the deployment on Linux or WSL with Docker Compose, Bash, GNU tar and coreutils. Use a private, absolute backup destination. Stop any direct database or photo writers before starting. The backup stops the running backend for the database and photo snapshot and resumes it on exit. Allow for a brief application outage.

```sh
bash ops/backup.sh friedlwichteln /srv/friedlwichteln/.env /srv/backups/friedlwichteln
```

Use the actual production Compose project name in place of `friedlwichteln`. The timestamped directory contains a custom PostgreSQL dump, photo archive, deployment environment and configuration snapshots, revision and SHA-256 manifest. The environment and dump are sensitive. Keep the directory at mode 0700 and files at 0600, encrypt off-server copies and limit access to operators. Seven daily and four weekly backups are a starting retention policy. Record the active image digests and protect Caddy state separately. The production schedule belongs to WIC-009.

Restore only trusted artifacts. SHA-256 detects corruption. Use a new project with the required prefix and retain the original deployment until the restored system is verified.

```sh
backup=/srv/backups/friedlwichteln/REPLACE_WITH_TIMESTAMPED_DIRECTORY
project=friedlwichteln-restore-rehearsal
bash ops/restore.sh "$project" "$backup"
docker compose --project-directory "$PWD" --env-file "$backup/deployment.env" -p "$project" -f "$backup/compose.prod.yaml" up -d --wait backend
```

The script verifies the archive, refuses existing destination resources, and restores PostgreSQL in one transaction. It extracts photos as the backend user and leaves Caddy stopped. Verify the backend readiness status, an existing invitation, its assignment and first reveal timestamp, and the referenced photo bytes and permissions. If a rehearsal fails, diagnose it and retry with a fresh project name. After verification, shut down the rehearsal using the same Compose arguments. Remove its volumes only after confirming the isolated project name and that the restored data is disposable. Plan live traffic cutover and session revocation with the deployment operator.

A database commit and a filesystem write cannot share a transaction. During a maintenance window, compare stored UUID filenames with database references before removing unreferenced files.

## GHCR deployment preparation

Publish Dockerfile targets `backend` and `gateway` from the same commit, then set the two immutable image references. Authenticate to GHCR if the packages are private, pull both images and start with `docker compose -f compose.prod.yaml up -d --no-build --wait`. [Compose build and image precedence](https://docs.docker.com/reference/compose-file/build/#using-build-and-image)
