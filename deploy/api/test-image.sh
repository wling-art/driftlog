#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=deploy/api/apply-image.sh
source "$(dirname "$0")/apply-image.sh"

commit=0123456789abcdef0123456789abcdef01234567
digest=sha256:$(printf 'a%.0s' {1..64})
old=sha256:$(printf 'b%.0s' {1..64})
new=sha256:$(printf 'c%.0s' {1..64})
expected=ghcr.io/wling-art/driftlog-api@$digest

# 用 fd 3 记录子进程中的操作，标准输出和错误都不应泄露给调用者。
docker() {
  printf 'private\n' >&2
  case "$*" in
    'compose config --format json') printf '{"services":{"api":{"image":"%s"}}}' "${image:-driftlog-api}" ;;
    'compose ps -aq api') printf '%s' "${existing-abc}" ;;
    'inspect -f {{if eq .Config.Image "driftlog-api"}}{{.Image}}{{end}} abc') printf '%s' "$running" ;;
    "pull $expected") printf 'pull ' >&3; [[ $scenario != pull_failed ]] ;;
    "image inspect $expected")
      printf '[{"Id":"%s","Config":{"Labels":{"org.opencontainers.image.revision":"%s"},"Env":["DRIFTLOG_REVISION=%s"]}}]' \
        "$new" "${label-$commit}" "${revision-$commit}" ;;
    "tag $expected driftlog-api") printf 'tag ' >&3 ;;
    'compose up -d --no-deps --no-build --pull never api')
      printf 'up ' >&3
      [[ $scenario != up_failed ]] || return 1
      if [[ $scenario != unchanged ]]; then running=$new; fi ;;
    "image inspect $old") printf '[{"RepoTags":%s,"RepoDigests":%s}]' "${tags:-[]}" "${digests:-[]}" ;;
    "image rm --no-prune $old") printf 'rm ' >&3 ;;
    *) printf 'unexpected ' >&3; return 1 ;;
  esac
}

authorize() {
  printf 'auth ' >&3
  printf 'private\n'
  [[ $scenario != cancelled ]]
}

curl() {
  [[ ${!#} == http://127.0.0.1:3900/health/ready ]] || return 1
  printf '{"ok":%s,"worker":%s,"revision":"%s"}' "${ok:-true}" "${worker:-true}" "${health-$commit}"
}

sleep() { :; }

check() {
  local scenario=$1 status=$2 actions=$3 running=${current-$old} result code=0
  shift 3
  result=$(apply_image "$@" 3>&1 2>&1) || code=$?
  if [[ $code != "$status" || $result != "$actions" ]]; then
    printf '失败：%s\n' "$scenario" >&2
    exit 1
  fi
}

check missing 1 ''
check extra 1 '' "$commit" "$digest" extra
check bad_sha 1 '' "A${commit:1}" "$digest"
check short 1 '' "$commit" "${digest%?}"
check repository 1 '' "$commit" "$expected"
image=other check compose 1 '' "$commit" "$digest"
existing='' check absent 1 '' "$commit" "$digest"
current='' check foreign 1 '' "$commit" "$digest"
check pull_failed 1 'pull ' "$commit" "$digest"
label=bad check label 1 'pull ' "$commit" "$digest"
revision=bad check env 1 'pull ' "$commit" "$digest"
check cancelled 1 'pull auth ' "$commit" "$digest"
current=$new check ready 0 'pull auth ' "$commit" "$digest"
check replace 0 'pull auth tag up rm ' "$commit" "$digest"
tags='["keep"]' check tagged 0 'pull auth tag up ' "$commit" "$digest"
digests='["other@sha256:abc"]' check shared 0 'pull auth tag up ' "$commit" "$digest"
check up_failed 1 'pull auth tag up ' "$commit" "$digest"
check unchanged 1 'pull auth tag up ' "$commit" "$digest"
ok=false check failed 1 'pull auth tag up ' "$commit" "$digest"
worker=false check worker 1 'pull auth tag up ' "$commit" "$digest"
health=bad check revision 1 'pull auth tag up ' "$commit" "$digest"
