#!/usr/bin/env bash
set -euo pipefail
umask 077
cd -- "$(dirname -- "$0")/.."
source ops/release-manifest.sh

project=${DEPLOY_PROJECT:-friedlwichteln}
prefix=${DEPLOY_IMAGE_PREFIX:-ghcr.io/chrisiiams/friedlwichteln}
smoke_url=${DEPLOY_SMOKE_URL:-https://friedlwichteln.duckdns.org}
env_file=$PWD/.env
state=$PWD/state
backups=$PWD/backups
manifest=$state/pending.json
compose=(docker compose --env-file "$env_file" -p "$project" -f compose.prod.yaml)
if [[ -n ${DEPLOY_COMPOSE_OVERRIDE:-} ]]; then
  compose+=(-f "$DEPLOY_COMPOSE_OVERRIDE")
  export BACKUP_COMPOSE_OVERRIDE=$DEPLOY_COMPOSE_OVERRIDE
fi
smoke=(curl --fail --silent --show-error --max-time 8)
if [[ $smoke_url == https://friedlwichteln.duckdns.org ]]; then
  smoke+=(--resolve friedlwichteln.duckdns.org:443:127.0.0.1)
fi

fail() { echo "$*" >&2; exit 1; }
[[ $# == 1 && $1 =~ ^(deploy|rollback|resume|backup)$ ]] || fail 'Usage: deploy.sh deploy|rollback|resume|backup'
operation=$1
[[ -f $env_file && ! -L $env_file && $(stat -c '%a:%u' "$env_file") == "600:$EUID" ]] ||
  fail 'The deployment .env must be a regular file owned by the operator with mode 0600.'
unset DATABASE_URL POSTGRES_PASSWORD ADMIN_PASSWORD_HASH BACKEND_IMAGE GATEWAY_IMAGE MIGRATION_IMAGE
mkdir -p "$state" "$backups"
exec 9>"$state/lock"
flock -n 9 || fail 'Another deployment or backup is in progress.'
log=$(mktemp "$state/$operation-XXXXXXXX.log")
echo "Operation log: $log"
if [[ $operation == backup ]]; then
  [[ -f $state/current.json && ! -e $manifest ]] || fail 'A successful release with no pending deployment is required.'
  export RELEASE_IMAGE_PREFIX=$prefix
  bash ops/backup.sh "$project" "$env_file" "$backups" "$state/current.json" >>"$log" 2>&1 ||
    fail 'Scheduled backup failed. Review the restricted operation log.'
  echo 'Verified backup completed.'
  exit 0
fi

docker_root=${DEPLOY_DOCKER_DISK_PATH:-$(docker info --format '{{.DockerRootDir}}' 2>>"$log")}
for directory in "$PWD" "$docker_root"; do
  available=$(df -k --output=avail "$directory" | tail -1)
  [[ $available =~ ^[[:space:]]*[0-9]+$ && $available -ge 5242880 ]] ||
    fail 'At least 5 GiB is required on the deployment and Docker filesystems. Also allow space for a full backup.'
done

candidate=$(mktemp "$state/.candidate-XXXXXXXX")
disrupted=0
cleanup() {
  local result=$?
  if (( result != 0 && disrupted )); then
    "${compose[@]}" stop gateway backend >>"$log" 2>&1 || true
    echo 'Serving was stopped. PostgreSQL and persistent volumes were retained. Operator recovery is required.' >&2
  fi
  rm -f -- "$candidate"
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
case $operation in
  deploy)
    [[ ! -e $manifest ]] || fail 'A deployment is pending. An operator must resume it or roll back.'
    timeout 15 head -c 8193 > "$candidate" || fail 'Could not receive the release manifest.'
    [[ $(wc -c < "$candidate") -le 8192 ]] || fail 'Release manifest is too large.'
    if [[ ! -f $state/current.json ]] && docker volume inspect "${project}_db-data" >/dev/null 2>>"$log"; then
      fail 'Existing database volume has no release record. An operator must identify and adopt the installation.'
    fi
    ;;
  resume)
    [[ -f $manifest && ! -f $state/pending-rollback ]] || fail 'No resumable deployment. Resolve a failed rollback with the rollback command.'
    cp -- "$manifest" "$candidate"
    ;;
  rollback)
    target=$state/previous.json
    if [[ -f $manifest ]]; then
      target=$state/current.json
      if [[ -f $state/pending-rollback ]]; then target=$manifest; fi
    fi
    [[ -f $target ]] || fail 'No recorded release is available for rollback.'
    cp -- "$target" "$candidate"
    ;;
esac
load_release_images "$candidate" "$prefix" 2>>"$log" || fail 'Release manifest is invalid.'
sha=$(jq -er '.commit' "$candidate")
"${compose[@]}" --profile maintenance config --format json 2>>"$log" |
  jq -e --arg b "$BACKEND_IMAGE" --arg g "$GATEWAY_IMAGE" --arg m "$MIGRATION_IMAGE" '
    .services as $s |
    ([$s[].build] | all(. == null)) and
    $s.backend.image == $b and $s.gateway.image == $g and $s.migration.image == $m and
    ($s.db.environment.POSTGRES_PASSWORD | length > 0) and
    ($s.backend.environment.DATABASE_URL | test("^postgres(ql)?://friedlwichteln:[^@]+@db:5432/friedlwichteln([?].*)?$")) and
    ($s.backend.environment.ADMIN_PASSWORD_HASH | test("^$|^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{64}$"))
  ' >>"$log" 2>&1 || fail 'Invalid production Compose or database/administrator configuration. Check the restricted operation log.'
"${compose[@]}" --profile maintenance pull db backend gateway migration >>"$log" 2>&1 ||
  fail 'Image pull failed. The running release was left in place.'
for image in "$BACKEND_IMAGE" "$GATEWAY_IMAGE" "$MIGRATION_IMAGE"; do
  [[ $(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image" 2>>"$log") == "$sha" &&
     $(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.source"}}' "$image" 2>>"$log") == https://github.com/chrisiiams/friedlwichteln ]] ||
    fail 'Pulled image metadata does not match the release.'
done

# Persist the intent before maintenance starts. Retain the last successful release.
if [[ ! -f $manifest ]]; then rm -f -- "$state/backup-ready" "$state/pending-rollback"; fi
if [[ $operation == rollback ]]; then touch "$state/pending-rollback"; fi
cp -- "$candidate" "$state/.pending-next"
mv -T -- "$state/.pending-next" "$manifest"
if [[ -f $state/current.json ]] && [[ ! -f $state/backup-ready ]]; then
  RELEASE_IMAGE_PREFIX=$prefix bash ops/backup.sh "$project" "$env_file" "$backups" \
    "$state/current.json" --leave-stopped >>"$log" 2>&1 ||
    fail 'Pre-deployment backup failed. Migration was not attempted. Verify service state before resuming.'
  touch "$state/backup-ready"
fi
disrupted=1
"${compose[@]}" stop gateway backend >>"$log" 2>&1 || fail 'Could not stop the serving services.'
"${compose[@]}" up -d --no-build --pull never --wait --wait-timeout 120 db >>"$log" 2>&1 ||
  fail 'PostgreSQL did not become ready.'
if [[ $operation != rollback ]]; then
  "${compose[@]}" run --rm --no-deps -T --pull never migration >>"$log" 2>&1 ||
    fail 'Database migration failed. Review the restricted operation log and Prisma migration status before proceeding.'
fi
"${compose[@]}" up -d --no-build --pull never --wait --wait-timeout 120 backend gateway >>"$log" 2>&1 ||
  fail 'Serving containers did not become healthy.'
for attempt in {1..15}; do
  if "${smoke[@]}" "$smoke_url/api/health" 2>>"$log" | jq -e '.status == "ok"' >>"$log" &&
     "${smoke[@]}" "$smoke_url/api/ready" 2>>"$log" | jq -e '.status == "ok"' >>"$log" &&
     "${smoke[@]}" "$smoke_url/admin" 2>>"$log" | grep -F '<title>Friedlwichteln' >>"$log"; then
    if [[ -f $state/current.json ]] && ! cmp -s "$state/current.json" "$manifest"; then
      cp -- "$state/current.json" "$state/.previous-next"
      mv -T -- "$state/.previous-next" "$state/previous.json"
    fi
    mv -T -- "$manifest" "$state/current.json"
    rm -f -- "$state/pending-rollback" "$state/backup-ready"
    disrupted=0
    echo "Successful $operation: $sha"
    exit 0
  fi
  sleep 4
done
fail 'Ingress smoke tests failed. Check Caddy, DNS and HTTPS in the restricted operation log.'
