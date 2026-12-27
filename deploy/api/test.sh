#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=deploy/api/pull.sh
source "$(dirname "$0")/pull.sh"

state=$(mktemp -d)
trap 'rm -rf "$state"' EXIT
commit=0123456789abcdef0123456789abcdef01234567
github() {
  case "$1" in
    workflows/*)
      jq -n --arg repo "$repo" --arg event "$event" --arg sha "$commit" '
        {workflow_runs:[{id:17,run_attempt:2,head_sha:$sha,head_repository:{full_name:$repo},
        path:".github/workflows/ci.yml",event:$event,head_branch:"main",status:"in_progress"}]}' ;;
    runs/*)
      jq -n --arg sha "$commit" --arg result "$result" --arg status "$status" '
        {jobs:[{name:"check",head_sha:$sha,conclusion:$result},
        {name:"deploy-api",head_sha:$sha,status:$status,run_attempt:2}]}' ;;
    *) exit 1 ;;
  esac
}

event=pull_request
[[ -z $(candidate) ]]
event=push
[[ $(candidate) == "$(printf '17\t2\t%s' "$commit")" ]]
result=failure
status=in_progress
if authorized 17 2 "$commit"; then exit 1; fi
result=success
status=completed
if authorized 17 2 "$commit"; then exit 1; fi
status=in_progress
if authorized 17 1 "$commit" || authorized 17 2 bad; then exit 1; fi
authorized 17 2 "$commit"

# 已经就绪的重跑不应构建或重启。
docker() { exit 1; }
ready() { [[ "$1" == "$commit" ]]; }
deploy 17 2 "$commit"
[[ $(<"$state/complete") == 17-2 ]]
github() { exit 1; }
deploy 17 2 "$commit"
