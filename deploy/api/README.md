# API 发布

仅适用于受信任的公开仓库 `wling-art/driftlog` 和现有 Linux Compose 部署。主机仅需出站访问 GitHub、Docker 镜像源和 npm。无需 GitHub Runner、登录令牌或入站 SSH。**能推送到 main 的人可以发布执行生产代码**，请限制主分支写入权限。不要把生产环境配置放进仓库或构建上下文。

## 安装

主机需有 Bash、Git、Docker Compose v2 以上、systemd、curl、jq、flock 和 timeout。现有 `/opt/driftlog/compose.yaml` 中的服务名为 `api`，使用本地 `image: driftlog-api`，映射到 `127.0.0.1:3900`，已配置文件挂载与数据库连接。不要用仓库示例覆盖生产 Compose 或 .env。新环境先完成首次启动。

在主机上从已审查的提交安装下列文件。主机脚本和 unit 不从远端自动更新，改动后需重新安装。

```bash
install -m 0755 deploy/api/pull.sh /usr/local/sbin/driftlog-deploy
install -m 0644 deploy/api/driftlog-deploy.{service,timer} /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now driftlog-deploy.timer
```

设置 GitHub Actions 仓库变量 `API_DEPLOY=true`，确认生产域名与 CI 中的就绪检查地址一致。首次没有发布记录时会全量构建。

## 运行与排查

- 主机每两分钟匿名查询主分支 CI。只处理已通过 `check` 且正在运行 `deploy-api` 的 push；拉取并归档该提交，不使用主机工作区。构建后再次确认任务有效，随后只重建 API，保留其他容器、网络、环境文件和数据。
- 启动直接执行 Drizzle 迁移，切换时有短暂中断。**不自动回滚，也不降级**。迁移应向前兼容。CI 最长等 20 分钟，版本不一致、队列未就绪或公网不可达均不算成功。
- 用 `journalctl -u driftlog-deploy.service`、`cd /opt/driftlog && docker compose logs api` 查看失败原因。修复后在 GitHub 重跑整次 CI，或推送修复提交。主机会跳过已就绪的相同 SHA。上次 API 发布失败时下次推送会重新检查并发布。
- 设置 `API_DEPLOY=false` 停止新发布；紧急暂停主机拉取用 `systemctl stop driftlog-deploy.timer`。停止定时器不会中断已开始的迁移。
