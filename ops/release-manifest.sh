#!/usr/bin/env bash
# Sourced by the deployment tools. Never evaluate manifest content as shell code.
release_images() {
  local manifest=$1 prefix=$2
  jq -er --arg prefix "$prefix" '
    def image($role):
      startswith($prefix + "-" + $role + "@sha256:") and
      (split("@sha256:") | length == 2 and (.[1] | test("^[a-f0-9]{64}$")));
    if (keys == ["commit", "images", "version"]) and .version == 1 and
      (.commit | test("^[a-f0-9]{40}$")) and
      (.images | keys == ["backend", "gateway", "migration"]) and
      (.images.backend | image("backend")) and (.images.gateway | image("gateway")) and
      (.images.migration | image("migration"))
    then "BACKEND_IMAGE=\(.images.backend)\nGATEWAY_IMAGE=\(.images.gateway)\nMIGRATION_IMAGE=\(.images.migration)"
    else error("Invalid release manifest") end
  ' "$manifest" | awk 'NR > 3 { exit 1 } { print } END { if (NR != 3) exit 1 }'
}

load_release_images() {
  local images
  images=$(release_images "$1" "$2") || return
  export BACKEND_IMAGE GATEWAY_IMAGE MIGRATION_IMAGE
  {
    read -r BACKEND_IMAGE
    read -r GATEWAY_IMAGE
    read -r MIGRATION_IMAGE
  } <<< "$images"
  BACKEND_IMAGE=${BACKEND_IMAGE#*=}
  GATEWAY_IMAGE=${GATEWAY_IMAGE#*=}
  MIGRATION_IMAGE=${MIGRATION_IMAGE#*=}
}
