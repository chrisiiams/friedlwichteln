#!/usr/bin/env bash
set -euo pipefail
umask 077
cd -- "$(dirname -- "$0")/.."

if [[ $# != 2 || ! $1 =~ ^friedlwichteln-restore-[a-z0-9]+$ || ! -d $2 ]]; then
  echo 'Usage: bash ops/restore.sh friedlwichteln-restore-SUFFIX BACKUP_DIRECTORY' >&2
  exit 2
fi
project=$1
backup=$2
unset DATABASE_URL POSTGRES_PASSWORD ADMIN_PASSWORD_HASH
source ops/release-manifest.sh
# Integrity, not authenticity. Use only a trusted backup.
(
  cd -- "$backup"
  sha256sum --quiet -c SHA256SUMS
  tar -tzf photos.tar.gz | while IFS= read -r entry; do
    [[ $entry == './' || $entry =~ ^\./[a-f0-9-]{36}\.webp$ ]] || exit 1
  done
  tar -tvzf photos.tar.gz | awk 'substr($0,1,1) != "-" && !(substr($0,1,1) == "d" && $NF == "./") { exit 1 }'
)
for kind in container volume network; do
  case $kind in
    container) resources=$(docker ps -aq --filter "label=com.docker.compose.project=$project") ;;
    volume) resources=$(docker volume ls -q --filter "label=com.docker.compose.project=$project") ;;
    network) resources=$(docker network ls -q --filter "label=com.docker.compose.project=$project") ;;
  esac
  if [[ -n $resources ]]; then
    echo 'Restore requires a new project with no existing containers, volumes or networks.' >&2
    exit 1
  fi
done
for volume in db-data participant-photos caddy-data caddy-config; do
  if docker volume inspect "${project}_$volume" >/dev/null 2>&1; then
    echo 'Restore refused because a destination volume already exists.' >&2
    exit 1
  fi
done
# Start only services without published ports from the archived Compose definition.
load_release_images "$backup/release.json" "${RELEASE_IMAGE_PREFIX:-ghcr.io/chrisiiams/friedlwichteln}"
compose=(docker compose --project-directory "$PWD" --env-file "$backup/deployment.env" -p "$project" -f "$backup/compose.prod.yaml")
"${compose[@]}" up -d --no-build --wait db
"${compose[@]}" exec -T db sh -ec 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-acl --exit-on-error --single-transaction' < "$backup/database.dump"
"${compose[@]}" run --rm --no-deps -T --entrypoint tar backend -C /app/participant-photos -xzf - --no-same-owner < "$backup/photos.tar.gz"
echo "Restore completed in $project. Start its backend for verification. The gateway is stopped."
