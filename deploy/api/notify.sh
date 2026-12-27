#!/usr/bin/env bash
set -euo pipefail

# REMOTE_ADDR 由 systemd 的 Accept=yes 从连接对端生成，不接受请求里的身份字段。
trusted_peer() {
  [[ -n ${REMOTE_ADDR:-} ]] &&
    timeout 5 tailscale whois --json "$REMOTE_ADDR" |
      jq -se 'length == 1 and (.[0].Node.Tags | type == "array" and index("tag:driftlog-ci") != null)' >/dev/null
}

parse_request() {
  local line
  IFS= read -r -t 8 -n 160 line || return 1
  [[ $line =~ ^([1-9][0-9]{0,18})\ ([1-9][0-9]{0,8})\ ([0-9a-f]{40})\ (sha256:[0-9a-f]{64})$ ]] || return 1
  export DRIFTLOG_RUN="${BASH_REMATCH[1]}" DRIFTLOG_ATTEMPT="${BASH_REMATCH[2]}"
  export DRIFTLOG_SHA="${BASH_REMATCH[3]}" DRIFTLOG_DIGEST="${BASH_REMATCH[4]}"
}

receive() {
  trusted_peer || { echo "拒绝未授权的 Tailscale 节点" >&2; return 1; }
  parse_request || return 1
  local state=/var/lib/driftlog-deploy sha=$DRIFTLOG_SHA digest=$DRIFTLOG_DIGEST current

  exec 9>"$state/lock"
  flock -w 5 9 || return 1
  /usr/local/libexec/driftlog-authorize || return 1
  if [[ -s $state/current ]]; then
    current=$(<"$state/current")
    [[ $current =~ ^[0-9a-f]{40}$ ]] || return 1
    if [[ $sha != "$current" ]]; then
      curl -qfsS --max-time 20 --retry 1 \
        "https://api.github.com/repos/wling-art/driftlog/compare/$current...$sha?per_page=1" |
        jq -se 'length == 1 and .[0].status == "ahead"' >/dev/null || return 1
    fi
  fi
  echo "CI $DRIFTLOG_RUN/$DRIFTLOG_ATTEMPT: $sha $digest" >&2
  /usr/local/libexec/driftlog-apply-image "$sha" "$digest" >&2 || return 1
  printf '%s\n' "$sha" >"$state/current.new"
  mv "$state/current.new" "$state/current"
  printf '%s\n' "$digest" >"$state/digest"
  printf '%s-%s\n' "$DRIFTLOG_RUN" "$DRIFTLOG_ATTEMPT" >"$state/complete"
  printf 'OK %s %s\n' "$sha" "$digest"
}

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then receive; fi
