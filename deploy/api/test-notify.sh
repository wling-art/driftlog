#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=deploy/api/notify.sh
source "$(dirname "$0")/notify.sh"
# shellcheck source=deploy/api/authorize.sh
source "$(dirname "$0")/authorize.sh"

REMOTE_ADDR=100.64.0.10
timeout() { jq -n --arg tag "$peer" '{Node:{Tags:[$tag]}}'; }
peer=tag:other
if trusted_peer; then exit 1; fi
peer=tag:driftlog-ci
trusted_peer

commit=0123456789abcdef0123456789abcdef01234567
manifest=sha256:$(printf 'a%.0s' {1..64})
payload="42 1 $commit $manifest"
if parse_request <<< "$payload extra"; then exit 1; fi
if parse_request <<< "42 1 $commit latest"; then exit 1; fi
parse_request <<< "$payload"
[[ $DRIFTLOG_SHA == "$commit" && $DRIFTLOG_DIGEST == "$manifest" ]]

github() {
  case "$1" in
    actions/runs/42)
      jq -n --arg sha "$commit" --arg event "$event" --arg branch "$branch" '
        {head_repository:{id:1432691070}, head_branch:$branch, event:$event, head_sha:$sha,
         path:".github/workflows/ci.yml", status:"in_progress", run_attempt:1}' ;;
    actions/runs/42/attempts/1/jobs*)
      jq -n --arg sha "$commit" --arg result "$result" --arg status "$status" --arg digest "$manifest" '
        {jobs:([{name:"check",conclusion:"success"}, {name:"publish-api",conclusion:$result},
          {name:("deploy-api-wif " + $digest),status:$status}] | map(. + {head_sha:$sha,run_attempt:1}))}' ;;
    git/ref/heads/main) jq -n --arg sha "$head" '{object:{sha:$sha}}' ;;
    *) return 1 ;;
  esac
}
event=push branch=main head=$commit result=success status=in_progress
authorize
event=workflow_dispatch authorize
if event=pull_request authorize || branch=feature authorize || head=stale authorize; then exit 1; fi
if status=completed authorize || result=failure authorize; then exit 1; fi
if DRIFTLOG_ATTEMPT=2 authorize || DRIFTLOG_DIGEST="sha256:${commit:0:24}$commit" authorize; then exit 1; fi
