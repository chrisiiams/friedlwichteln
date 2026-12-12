#!/usr/bin/env bash
set -euo pipefail
umask 077
cd -- "$(dirname -- "$0")/.."

if [[ $# -lt 4 || $# -gt 5 || ! $1 =~ ^[a-z0-9][a-z0-9_-]*$ || ! -f $2 || ! -f $4 || ( -n ${5:-} && $5 != --leave-stopped ) ]]; then
  echo 'Usage: bash ops/backup.sh PROJECT DEPLOYMENT_ENV BACKUP_DIRECTORY RELEASE_JSON [--leave-stopped]' >&2
  exit 2
fi
project=$1
env_file=$2
dest=$3
unset DATABASE_URL POSTGRES_PASSWORD ADMIN_PASSWORD_HASH
source ops/release-manifest.sh
load_release_images "$4" "${RELEASE_IMAGE_PREFIX:-ghcr.io/chrisiiams/friedlwichteln}"
compose=(docker compose --env-file "$env_file" -p "$project" -f compose.prod.yaml)
if [[ -n ${BACKUP_COMPOSE_OVERRIDE:-} ]]; then compose+=(-f "$BACKUP_COMPOSE_OVERRIDE"); fi
mkdir -p -- "$dest"
work=$(mktemp -d "$dest/.pending-XXXXXXXX")
paused=0
leave_stopped=${5:-}
cleanup() {
  result=$?
  if [[ $paused == 1 && ( $result != 0 || $leave_stopped != --leave-stopped ) ]]; then
    "${compose[@]}" start backend >/dev/null || {
      echo 'Backend restart failed. Start it manually before ending maintenance.' >&2
      result=1
    }
  fi
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
if [[ -z $("${compose[@]}" ps --status running -q db) ]]; then
  echo 'The selected database is not running.' >&2
  exit 1
fi

if [[ -n $("${compose[@]}" ps --status running -q backend) ]]; then
  paused=1
  "${compose[@]}" stop backend >/dev/null
fi
"${compose[@]}" exec -T db sh -ec 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc --no-owner --no-acl' > "$work/database.dump"
"${compose[@]}" run --rm --no-deps -T --entrypoint tar backend -C /app/participant-photos -czf - . > "$work/photos.tar.gz"
cp -- "$env_file" "$work/deployment.env"
cp -- compose.prod.yaml "$work/"
cp -- "$4" "$work/release.json"
chmod 600 "$work"/*
(
  cd -- "$work"
  sha256sum database.dump photos.tar.gz deployment.env compose.prod.yaml release.json > SHA256SUMS
  sha256sum --quiet -c SHA256SUMS
  tar -tzf photos.tar.gz >/dev/null
)
# Preserve partial backups in their private staging directory if a step fails.
stamp=$(date -u +%Y%m%dT%H%M%SZ)
final="$dest/$project-$stamp-${work##*-}"
mv -T -- "$work" "$final"
echo "Verified backup written to $final"
