#!/usr/bin/env bash
set -euo pipefail

github() {
  curl -qfsS --connect-timeout 6 --max-time 15 --retry 1 -H 'Cache-Control: no-cache' \
    "https://api.github.com/repos/wling-art/driftlog/$1"
}

authorize() {
  local run=$DRIFTLOG_RUN attempt=$DRIFTLOG_ATTEMPT sha=$DRIFTLOG_SHA digest=$DRIFTLOG_DIGEST
  [[ $run =~ ^[1-9][0-9]{0,18}$ && $attempt =~ ^[1-9][0-9]{0,8}$ &&
     $sha =~ ^[0-9a-f]{40}$ && $digest =~ ^sha256:[0-9a-f]{64}$ ]] || return 1

  github "actions/runs/$run" | jq -se --arg sha "$sha" --argjson attempt "$attempt" '
    length == 1 and (.[0] | .head_repository.id == 1432691070 and .head_branch == "main"
      and (.event == "push" or .event == "workflow_dispatch") and .path == ".github/workflows/ci.yml"
      and .status == "in_progress" and .run_attempt == $attempt and .head_sha == $sha)' >/dev/null || return 1

  # 动态任务名来自 publish-api 的输出，避免把客户端传来的摘要当成发布凭据。
  github "actions/runs/$run/attempts/$attempt/jobs?per_page=100" |
    jq -se --arg sha "$sha" --arg digest "$digest" --argjson attempt "$attempt" '
      length == 1 and ([.[0].jobs[] | select(.head_sha == $sha and .run_attempt == $attempt)] |
        any(.[]; .name == "check" and .conclusion == "success") and
        any(.[]; .name == "publish-api" and .conclusion == "success") and
        any(.[]; .name == ("deploy-api-wif " + $digest) and .status == "in_progress"))' >/dev/null || return 1

  github 'git/ref/heads/main' | jq -se --arg sha "$sha" 'length == 1 and .[0].object.sha == $sha' >/dev/null
}

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then authorize; fi
