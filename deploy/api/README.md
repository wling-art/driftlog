# API 发布

生产主机已有 Compose 项目 `/opt/driftlog`，服务名 `api`、镜像名 `driftlog-api`、本机端口 `127.0.0.1:3900`。保留主机的 Compose、环境文件、挂载和网络，不要用仓库示例覆盖。推送到 `main` 的权限相当于生产代码发布权限。

## CI 与生产主机

- `check` 在 GitHub 托管的 Linux amd64 上构建镜像，用新数据库测试迁移、元数据及就绪接口。只有主分支的推送或手动运行且 `API_DEPLOY=true` 时才导出镜像。普通推送仍按改动范围决定是否发布，PR 不发布。
- `publish-api` 只从同一次运行下载指定构件，确认镜像 ID 与测试时一致，再用本次任务的 `packages: write` 权限推送 `ghcr.io/wling-art/driftlog-api`。提交 SHA 是标签，部署只认 registry 返回的 manifest digest，不用 latest。
- `API_TRANSPORT=tailscale` 时，`notify-api` 在 `production-api` 环境通过 OIDC 加入 Tailnet。临时节点只向部署端口发送一行：运行 ID、尝试次数、提交 SHA、镜像摘要。没有 SSH、远程 shell 或构建上下文上传，生产密钥不离开主机。
- 主机只接受来自 `tailscale0` 且具有专用标签的连接，按通知向 GitHub API 核实仓库、工作流、主分支当前版本、检查结果、正在运行的部署任务及任务名中的摘要；不轮询。校验镜像标签和内置版本后，切换前再次检查 CI。只更新 API，自动迁移，**不回滚**。同一镜像已就绪时不重启。主机确认运行的镜像 ID、API 版本和 Worker 后，CI 还会核对公网就绪接口。

## 一次性设置

1. 在 GitHub 设置仓库变量 `API_DEPLOY=true`，先让一次主分支 CI 完成镜像推送。GHCR 新包一般是私有的，公开仓库不等于公开包。由管理员选择将包公开，或自行在主机为 Docker 配置仅允许拉取的凭据。**不要把个人令牌放进通知或仓库**。切换前在主机确认 `docker pull ghcr.io/wling-art/driftlog-api@sha256:…` 成功。
2. 在生产主机所在的 Tailnet 定义 `tag:driftlog-ci`，仅允许访问该主机的 TCP 9431。合并以下示意到现有策略，替换主机地址，并检查其他 grant 或 ACL 没有给 CI 额外权限（允许规则叠加）。无需给生产主机改标签。

```json
{
  "tagOwners": { "tag:driftlog-ci": [] },
  "grants": [{ "src": ["tag:driftlog-ci"], "dst": ["100.x.y.z"], "ip": ["tcp:9431"] }]
}
```

3. 在 [Trust credentials](https://console.tailscale.com/admin/settings/trust-credentials) 新建 GitHub Actions 的 OpenID Connect 凭据。签发方为 `https://token.actions.githubusercontent.com`，使用仓库的[不可变 Subject](https://docs.github.com/en/actions/reference/security/oidc#immutable-subject-claims)：
   `repo:wling-art@90316914/driftlog@1432691070:environment:production-api`。额外限定 `ref=refs/heads/main` 及 `workflow_ref=wling-art/driftlog/.github/workflows/ci.yml@refs/heads/main`。仅授予 Auth Keys 写入权限，限定标签 `tag:driftlog-ci`。在 GitHub 的 `production-api` 环境设置变量 `TS_OAUTH_CLIENT_ID`、`TS_AUDIENCE`（控制台生成的标识）和 `TS_DEPLOY_HOST`（主机的 Tailscale IPv4）。不需要 OAuth secret。
4. 在 Debian 主机安装审核过的脚本和 unit。依赖 Bash、curl、jq、flock、timeout、Docker Compose v2 以上、systemd 和使用内核网络接口的 Tailscale。脚本变更后需重新同步，不从待部署的提交直接执行脚本。

```bash
install -d -m 0755 /usr/local/libexec
for f in notify authorize apply-image; do
  install -m 0755 "deploy/api/$f.sh" "/usr/local/libexec/driftlog-$f"
done
install -m 0644 deploy/api/driftlog-notify{.socket,@.service} /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now driftlog-notify.socket
ss -lnt 'sport = :9431'  # 只应监听 %tailscale0
```

5. 设置仓库变量 `API_TRANSPORT=tailscale`，在 GitHub Actions 手动运行 `CI`（选择 main，仅构建发布 API），或推送后端变更。成功后核对 `/var/lib/driftlog-deploy/{current,digest}` 和线上版本，执行 `systemctl disable --now driftlog-deploy.timer` 停用旧轮询。迁移期间未设置传输方式的 push 仍生成原 `deploy-api` 任务供旧定时器识别。私网模式的任务名不同，失败也不会退回本地构建。

## 排查

- 先看 GitHub Actions 的 `check`、`publish-api` 和 `deploy-api-wif …`，再看主机 `journalctl -u 'driftlog-notify@*'` 和 `cd /opt/driftlog && docker compose logs api`。GitHub API 或 GHCR 不可达时不切换；换容器后启动失败则修复再发，不能假定数据库可以降级。
- 仅接受当前 main，所有任务须属于同次尝试。失败后手动运行主分支 CI 或选择 **Re-run all jobs**，不要只重跑最后一个任务。停用发布设置 `API_DEPLOY=false`；暂停接收新通知用 `systemctl stop driftlog-notify.socket`。
