# Driftlog

Driftlog 是一个个人博客系统。博客前台是一张低饱和度的桌面，管理后台提供 Markdown 编辑、评论审核和站点管理。三个应用和共享包在同一个 Bun workspace 里，Eden Treaty 直接从服务端源码推导接口类型。项目结构参考 [mx-space/core](https://github.com/mx-space/core) 和 [Shiro](https://github.com/Innei/Shiro)。

```text
apps/blog          TanStack Start（SSR）+ boring-ui
apps/admin         Vite SPA + shadcn/ui
apps/server        Elysia API、Better Auth、BullMQ、Meilisearch、WebSocket、文件与备份
packages/schema    Zod 4，服务端校验、OpenAPI 和前后台表单共用
packages/db        Drizzle 表结构与迁移（bun-sql）
packages/markdown  unified 渲染管线和自定义 micromark 语法
packages/client    Eden Treaty 客户端
e2e/               Playwright 浏览器测试
```

## 本地开发

安装 Bun（版本参考仓库 CI），启动 PostgreSQL 18、Valkey 或 Redis、Meilisearch（默认端口 7700），并在本机创建空数据库 `driftlog`。备份和服务端测试还需要 `pg_dump`。

以下复制命令只用于首次配置，不要覆盖已有文件。开发配置放在各应用目录，根目录的 `.env` 留给独立的 Compose 部署。**开发 API 可能连接真实数据，不能当作测试服务。** 从根目录运行 `bun run db:migrate` 不会加载 `apps/server/.env`，默认连接 `postgres://postgres@localhost:5432/driftlog`。要迁移其他本机库，显式传入 `DATABASE_URL`；执行前确认当前环境没有指向真实库的同名变量。

```bash
git clone https://github.com/wling-art/driftlog.git
cd driftlog
bun install
cp .env.example apps/server/.env
cp apps/blog/.env.example apps/blog/.env
cp apps/admin/.env.example apps/admin/.env
bun run db:migrate
bun run dev
```

| 应用 | 地址                                                              | 单独启动            |
| ---- | ----------------------------------------------------------------- | ------------------- |
| 博客 | http://localhost:5173                                             | `bun run dev:blog`  |
| 后台 | http://localhost:5174                                             | `bun run dev:admin` |
| API  | http://localhost:3900（[OpenAPI](http://localhost:3900/openapi)） | `bun run dev:api`   |

修改 `packages/db/src/schema.ts` 后，用 `bun run db:generate` 生成迁移，检查 SQL 再运行 `bun run db:migrate`。

### 初始化站长

**先在未对外开放的新实例上注册站长。** 第一个通过邮箱注册的人是唯一站长，之后关闭邮箱注册。以下示例适用于本机新库，请替换邮箱、密码和名字：

```bash
curl -X POST http://localhost:3900/api/auth/sign-up/email \
  -H 'Content-Type: application/json' -H 'Origin: http://localhost:5174' \
  -d '{"email":"me@example.com","password":"请换成自己的长密码","name":"我"}'
```

站长可以在后台使用邮箱密码、Passkey 或已关联的第三方账号登录。读者只能通过 GitHub 或 Google 登录，也可以访客身份评论。服务端配置对应的 `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` 或 `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` 后，博客才显示相应按钮。

## 功能

- **博客**：文章页把左侧文件夹列换成目录，评论默认收在任务栏，标题栏按钮或方向键翻篇。按 ⌘K / Ctrl+K 全文搜索。WebSocket 推送在线人数、新评论和新文章。
- **订阅与分享**：页面元信息、JSON-LD、`/sitemap.xml`、`/feed.xml`（RSS）、`/atom.xml` 和 `/og/:type/:slug` 分享图。像素字体 Fusion Pixel 位于 `apps/blog/public/fonts`，授权为 SIL OFL 1.1。
- **后台**：概览图表、文章 / 手记 / 页面、分类排序（拖拽或上下移动）、评论审核、孤儿文件清理、备份和站点设置。CodeMirror 6 编辑器宽屏三栏「源码｜预览｜属性」，中屏两栏，预览和发布共用 Markdown 管线。粘贴或拖入图片即可上传，⌘S 保存。
- **可选集成**：在后台「设置」配置兼容 OpenAI 接口的供应商，启用 AI 摘要、翻译、评论审核。服务端按需配置 Resend 评论邮件（`RESEND_API_KEY`）、Sentry（`SENTRY_DSN`）、Umami 事件（`UMAMI_URL` 和 `UMAMI_WEBSITE_ID`）或 S3 存储（`STORAGE=s3`、`S3_PUBLIC_URL` 及 S3 凭据）。

### Markdown 扩展

| 写法                                   | 效果                                         |
| -------------------------------------- | -------------------------------------------- |
| `\|\|剧透\|\|`、`==标记==`、`++插入++` | 剧透、高亮、插入                             |
| `{GH@user}`、`{TW@user}`、`{TG@user}`  | 提及                                         |
| `:::banner{type=warning}` … `:::`      | 横幅：info / warning / error / success       |
| `:::details[标题]` … `:::`             | 折叠                                         |
| `:::grid{cols=3}`、`:::gallery`        | 网格、画廊                                   |
| `::link-card{url="https://…"}`         | 链接卡片，服务端用 HTMLRewriter 抓取 OG 信息 |
| `::video{src=…}`、`::bilibili{bv=BV…}` | 只允许白名单组件，未知组件显示为「不支持」   |
| `$…$`、`$$…$$`                         | KaTeX                                        |
| `mermaid`、`excalidraw` 围栏代码块     | 浏览器按需绘图，Excalidraw 使用剪贴板 JSON   |

评论只启用行内语法，输出经过 rehype-sanitize 清理。

## 检查与测试

从仓库根目录执行。**不要在放有生产 `.env` 的目录运行测试。** 先确认环境变量只指向本机专用空库和隔离的 Redis，完成本机迁移。`test:core` 会实际访问它们并调用 `pg_dump`。

```bash
bun run typecheck        # bun check
bun run lint             # 启用类型信息的 oxlint
bun run format           # bun fmt，写回文件
bun run format:check     # 只检查格式
bun run test             # test:core + test:web，不含 Playwright
bun run test:core        # 服务端与共享包
bun run test:web         # 前端逻辑
bun run storybook        # 博客 :6006，后台 :6007
bun run build:storybook  # 构建两套静态组件目录
```

### Playwright

首次使用先安装 Chromium（`bunx playwright install chromium`）。

**只读检查**：同时取消 `E2E_EMAIL` 和 `E2E_PASSWORD`，执行 `bun run e2e`。默认启动或复用博客 :5173，需要已有 API :3900；指定 `E2E_BLOG` 则使用已启动的博客。不启动后台。只提供一项凭据会报错。

**写入检查**：会发布和编辑文章、提交并审核评论。不要复用日常开发服务。先准备一套独立服务，确认数据源后再运行：

1. API :3901 设置 `PORT=3901`、`PUBLIC_URL=http://localhost:3901`、`ADMIN_URL=http://localhost:5175`、`BLOG_URL=http://localhost:5176`、`WORKER=off`。显式设置 `DATABASE_URL` 指向已迁移的本机空库，`REDIS_URL=redis://localhost:6379/1` 指向测试专用的 DB 1，搜索和文件存储也要隔离。用隔离 API 和后台地址注册测试站长。
2. 单独启动后台 :5175 和博客 :5176，二者都设 `VITE_API_URL=http://localhost:3901`。只给 API 设置 `PORT`，避免 Nitro 用同一个端口启动博客。下列命令中的凭据替换为测试站长的凭据。

```bash
E2E_ADMIN=http://localhost:5175 E2E_BLOG=http://localhost:5176 \
  E2E_EMAIL=… E2E_PASSWORD=… bun run e2e
```

写入模式必须显式指定这两个地址，不会启动服务或回退到开发环境。所有地址里的 `localhost` 可以统一换成 `127.0.0.1`。浏览器只允许向同一主机的 API :3901 写入，端口检查不能证明后端连接了隔离库。结束后只清理本轮专用的数据库和 Redis DB 1。

## 构建与部署

`bun run build` 构建三个应用。`bun run build:api` 只编译服务端，生成 `apps/server/dist/driftlog-server`；`bun run build:web` 只构建博客和后台。

### 服务端：Docker Compose

在独立部署目录的仓库根执行。首次部署用 `cp .env.example .env` 创建配置；已有部署保留原配置。设置 `PUBLIC_URL`、`BLOG_URL`、`ADMIN_URL`、`MEILI_KEY` 和随机生成的 `BETTER_AUTH_SECRET`（例如 `openssl rand -base64 32`）。生产模式不接受默认认证密钥。

全新部署：

```bash
docker compose up -d --build
```

Compose 启动 API、PostgreSQL 18、Valkey 和 Meilisearch。API 启动时自动迁移，`/data` 卷保存文件和备份。**迁移已有部署时，用下面的命令代替上面的命令**，将 `OLD_PROJECT` 换成原 Compose 项目名，后续操作也沿用它。改目录后如果不指定 `-p`，Compose 可能创建一套空卷。

```bash
docker compose -p OLD_PROJECT up -d --build
```

首次部署已有数据或恢复数据库后应[重建搜索索引](CLAUDE.md#数据维护)。若 API 前有 CDN，`/files/*` 按内容哈希命名，响应带 `immutable`，可长期缓存。

### 服务端自动发布（可选）

主机按 [部署说明](deploy/api/README.md) 安装定时器并设置仓库变量 `API_DEPLOY=true` 后，推送到 `main` 且 CI 检查通过时，主机按提交构建镜像，仅替换 API。启动时直接执行数据库迁移，没有自动回滚。CI 验证公网 `/health/ready` 返回的版本、数据库、Redis 和队列状态。

### 博客与后台：Cloudflare Workers

检查两份 `wrangler.json` 里的账号、Worker 名和自定义域名，确保域名没有冲突的 DNS 记录。构建时从以下文件或 CI 环境读取公开地址，勿在 `VITE_*` 中放密钥：

- `apps/blog/.env.production.local`：`VITE_SITE_URL`、`VITE_API_URL`，可选 `VITE_UMAMI_URL`、`VITE_UMAMI_ID`。
- `apps/admin/.env.production.local`：`VITE_BLOG_URL`、`VITE_API_URL`。

Wrangler 登录后运行 `bun run deploy`。博客使用 Nitro 的 `cloudflare_module` 预设，后台使用静态资源 Worker，未知路径回退到 SPA。**该命令不部署 API。**

GitHub Actions 的 CI 按改动范围构建。主分支 API 启用自动发布时与最近一次 `production-api` 部署比较，否则与上次成功的 CI 比较。CI 在新库上验证镜像启动、迁移和健康接口。前后台与最近一次 `production` 部署比较，若该部署未成功或无法确认基线则两端都构建，避免漏发之前失败的变更。只有推送到 `main` 且同一次 CI 检查成功后，才按需发布受影响的博客或后台。部署需设置仓库变量 `CF_DEPLOY=true` 和密钥 `CLOUDFLARE_API_TOKEN`。手动触发 Deploy 只发布博客和后台。

## 许可证

Driftlog 采用双重授权。遵守 [AGPL-3.0](LICENSE) 可免费使用、修改和分发；通过网络向用户提供修改版服务时，须向这些用户提供对应源码。若要闭源分发或无法遵守 AGPL-3.0，请另行取得[商业授权](COMMERCIAL.md)。
