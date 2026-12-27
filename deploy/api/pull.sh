#!/usr/bin/env bash
set -euo pipefail

repo=wling-art/driftlog
state=/var/lib/driftlog-deploy
image=driftlog-api

github() {
  curl -fsS --connect-timeout 8 --max-time 20 "https://api.github.com/repos/$repo/actions/$1"
}

candidate() {
  github 'workflows/ci.yml/runs?branch=main&event=push&status=in_progress&per_page=5' |
    jq -r --arg repo "$repo" '
      .workflow_runs[] | select(.head_repository.full_name == $repo and .event == "push"
        and .head_branch == "main" and .path == ".github/workflows/ci.yml" and .status == "in_progress")
      | [.id, .run_attempt, .head_sha] | @tsv' | sed -n '1p'
}

authorized() {
  local run=$1 attempt=$2 sha=$3
  github "runs/$run/jobs?filter=latest&per_page=100" |
    jq -e --arg sha "$sha" --argjson attempt "$attempt" '
      [.jobs[] | select(.head_sha == $sha)] |
      any(.[]; .name == "check" and .conclusion == "success") and
      any(.[]; .name == "deploy-api" and .status == "in_progress" and .run_attempt == $attempt)' >/dev/null
}

ready() {
  curl -fsS --max-time 5 http://127.0.0.1:3900/health/ready |
    jq -se --arg sha "$1" 'length == 1 and (.[0] | .ok == true and .worker == true and .revision == $sha)' >/dev/null
}

deploy() {
  local run=$1 attempt=$2 sha=$3 current old previous tag
  [[ $run =~ ^[0-9]+$ && $attempt =~ ^[0-9]+$ && $sha =~ ^[0-9a-f]{40}$ ]] || return 1
  if [[ -f "$state/complete" && $(<"$state/complete") == "$run-$attempt" ]]; then return; fi
  authorized "$run" "$attempt" "$sha" || return 0
  if ! ready "$sha" 2>/dev/null; then
    echo "CI $run/$attempt：构建 $sha"
    local -a git=(git -C "$state/repo.git" -c credential.helper= -c http.version=HTTP/1.1)
    timeout 180 "${git[@]}" fetch -q --no-tags "https://github.com/$repo.git" refs/heads/main:refs/heads/main
    "${git[@]}" merge-base --is-ancestor "$sha" main
    if [[ -f "$state/current" ]]; then
      current=$(<"$state/current")
      "${git[@]}" merge-base --is-ancestor "$current" "$sha" || { echo "拒绝退回旧提交"; return 1; }
    fi
    old=$(docker compose ps -aq api)
    [[ -n "$old" && $(docker inspect -f '{{.Config.Image}}' "$old") == "$image" ]] || {
      echo "线上 Compose 的 api 镜像不是 $image，停止发布"; return 1;
    }
    previous=$(docker inspect -f '{{.Image}}' "$old")
    tag="$image:$sha"
    "${git[@]}" archive "$sha" | docker build --build-arg "DRIFTLOG_REVISION=$sha" -t "$tag" -
    # 构建时可能已取消发布，切换前再核实一次。
    authorized "$run" "$attempt" "$sha" || return 1
    docker tag "$tag" "$image"
    docker compose up -d --no-deps --no-build --pull never api
    docker image rm "$tag" >/dev/null
    for ((i=0; i<45; i++)); do
      if ready "$sha" 2>/dev/null; then break; fi
      sleep 2
    done
    ready "$sha"
    # 只清本次被替换且已无标签的旧镜像，不在共享宿主上做全局 prune。
    if [[ $(docker image inspect -f '{{len .RepoTags}}' "$previous") == 0 ]]; then
      docker image rm --no-prune "$previous" >/dev/null || true
    fi
  fi
  echo "$sha" >"$state/current.new"
  mv "$state/current.new" "$state/current"
  echo "$run-$attempt" >"$state/complete"
  echo "API 和队列已就绪：$sha"
}

main() {
  cd /opt/driftlog
  exec 9>"$state/lock"
  flock -n 9 || return 0
  export GIT_TERMINAL_PROMPT=0
  if [[ ! -d "$state/repo.git" ]]; then git init -q --bare "$state/repo.git"; fi
  local target run attempt sha
  target=$(candidate)
  [[ -n "$target" ]] || return 0
  read -r run attempt sha <<< "$target"
  deploy "$run" "$attempt" "$sha"
}

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then main; fi
