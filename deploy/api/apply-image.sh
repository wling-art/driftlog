#!/usr/bin/env bash
set -euo pipefail

authorize() {
  /usr/local/libexec/driftlog-authorize
}

current_image() {
  local container
  container=$(docker compose ps -aq api) || return 1
  [[ $container =~ ^[0-9a-f]+$ ]] || return 1
  docker inspect -f '{{if eq .Config.Image "driftlog-api"}}{{.Image}}{{end}}' "$container"
}

ready() {
  curl -qfsS --noproxy '*' --max-time 5 http://127.0.0.1:3900/health/ready |
    jq -se --arg sha "$1" 'length == 1 and (.[0] | .ok == true and .worker == true and .revision == $sha)'
}

# 接收器持有 /var/lib/driftlog-deploy/lock，直到本脚本退出。
apply_image() {
  local LC_ALL=C
  [[ $# == 2 && $1 =~ ^[0-9a-f]{40}$ && $2 =~ ^sha256:[0-9a-f]{64}$ ]] || return 1
  local sha=$1 ref=ghcr.io/wling-art/driftlog-api@$2 previous target active i
  docker compose config --format json | jq -e '.services.api.image == "driftlog-api"' || return 1
  previous=$(current_image) || return 1
  [[ $previous =~ ^sha256:[0-9a-f]{64}$ ]] || return 1

  docker pull "$ref" || return 1
  target=$(docker image inspect "$ref" | jq -er --arg sha "$sha" '
    select(length == 1) | .[0] |
    select(.Config.Labels["org.opencontainers.image.revision"] == $sha and
      ([.Config.Env[] | select(startswith("DRIFTLOG_REVISION="))] == ["DRIFTLOG_REVISION=" + $sha])) | .Id') || return 1
  [[ $target =~ ^sha256:[0-9a-f]{64}$ ]] || return 1
  authorize || return 1
  if [[ $previous == "$target" ]] && ready "$sha"; then return 0; fi

  docker tag "$ref" driftlog-api || return 1
  docker compose up -d --no-deps --no-build --pull never api || return 1
  active=$(current_image) || return 1
  [[ $active == "$target" ]] || return 1
  for ((i=0; i<45; i++)); do
    if ready "$sha"; then break; fi
    sleep 2
  done
  ((i < 45)) || return 1

  if [[ $previous != "$target" ]] && docker image inspect "$previous" | jq -e '
    .[0] | (.RepoTags | length == 0) and all(.RepoDigests[]?; startswith("ghcr.io/wling-art/driftlog-api@"))'; then
    docker image rm --no-prune "$previous" || true
  fi
} >/dev/null 2>&1

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then
  cd /opt/driftlog || exit 1
  apply_image "$@"
fi
