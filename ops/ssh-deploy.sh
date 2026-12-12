#!/bin/bash
set -euo pipefail
[[ $# == 0 ]]
exec /usr/bin/env -i PATH=/usr/sbin:/usr/bin:/sbin:/bin HOME=/root \
  DOCKER_CONFIG=/opt/apps/friedlwichteln/docker-auth \
  /bin/bash /opt/apps/friedlwichteln/ops/deploy.sh deploy
