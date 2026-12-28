# Driftlog 开发约定

`apps/{server,blog,admin}` 与 `packages/*` 共用一套 Bun workspace、锁文件和根脚本。开发、测试、构建与部署命令见 [README](README.md)。改接口就是改前后台类型，连同消费者、Storybook 数据和测试一起更新，在根目录运行 `bun run typecheck`。

本机专用说明如有，见不入库的 `CLAUDE.local.md`。

## 先确认数据隔离

- **开发 API 连接真实数据。不要读取或改写已有的 `apps/server/.env`，不要在真实库上迁移、测试或清理。** 新开发环境从根目录的 `.env.example` 复制到 `apps/server/.env`。`bun run dev` 同时启动 API :3900、博客 :5173、后台 :5174。`WORKER=off` 仅停用 BullMQ 消费者，不会隔离数据源。
- 仅从干净的仓库根运行 `bun run test` 和本机迁移。Bun 会加载当前目录的 `.env`；**放有生产 `.env` 的 Compose 目录禁止跑测试**，包括触发测试的 pre-push。检查继承的环境变量，数据库只用默认本机空库 `postgres://postgres@localhost:5432/driftlog` 或显式指定的本机测试 `DATABASE_URL`，Redis 也必须隔离。根脚本 `db:migrate` 不读取应用目录的配置。
- Playwright 不带凭据时只读。写入必须按 [隔离流程](README.md#playwright) 单独启动 API :3901、后台 :5175、博客 :5176，使用测试站长、本机空库和 Redis DB 1。不得放宽 `e2e/env.ts` 的地址检查或 `e2e/flow.spec.ts` 的写请求拦截。保持串行：发布并编辑 → 访客评论 → 站长审核 → 回复。评论按 IP 每分钟限 5 次。结束后再次确认目标，只重建专用测试库、重跑迁移并清空专用 Redis DB 1。

## 工具链与协作

- `bunfig.toml` 使用 `linker = "isolated"`。依赖声明在使用它的包里，不能依赖提升或硬编码 `../../node_modules`；用 `import.meta.resolve` 或 `Bun.resolveSync`。Vite 必须通过 `bun --bun vite` 运行，直接执行 `vite` 会走 Node 并出错。
- `bun run typecheck` 用 `bun check` 检查根项目、E2E 和各应用。各项目从 `tsconfig.base.json` 继承 strict、`noUncheckedIndexedAccess` 和 `verbatimModuleSyntax`。`bun run lint` 用带类型信息的 oxlint（oxlint-tsgolint）；`bun run format` 和 `bun run format:check` 用 `bun fmt`，遵循 `.oxfmtrc.json`。
- Lefthook 在 pre-commit 格式化暂存文件、重新暂存并检查代码；pre-push 运行类型检查和测试。保留 `.lefthook/pre-push/verify.sh` 的 `script` 形式，Lefthook 2.x 在没有待推送文件时会静默跳过 `run` 任务。
- 先查 `apps/*/src/lib` 和共享包，再看已有依赖的源码与类型、Bun、Web API 和 `Intl.*`。格式化、重试、缓存、标签映射、Hook 等不要重复实现；结果不一致先统一（如后台 `stateLabel`）。有现成库就复用，手写前说明缺口。Bun 有对应 API 时不用 `node:`。替换前读源码，沿真实调用路径验证，不能只看文档或直接调用处理函数。
- 禁止 `any` 和不安全的 `as`。从源头收紧类型，例如搜索结果使用 `EntryType`。`unwrap` 抛带 `status` 的 `ApiError`，错误文案用 `messageOf(e)`。事件目标用 `instanceof Element`，选择值用 `entryType.parse` 或 `z.enum`，宽松数据用类型守卫，泛型表单用 `z.output<S>`。运行时全局用 `declare global`，CSS 变量用 `css-vars.d.ts` 的 `--*` 类型。明确不等待的 Promise 写 `void promise`。
- 局部豁免以 `.oxlintrc.json` 为准（unified 自定义节点、旧数据导入、生成的 UI 和部分测试）；单行例外须在 `oxlint-disable-next-line` 写明原因。`oxlint --fix` 曾错误移除必要的 `as Record<string, string>`，修复后重跑类型检查。
- 界面文案、文档和注释用简体中文，中西文和数字间留空格，用「」和易读的时间。默认不写注释；只用一句话说明代码表达不出的契约、原因、限制或外部依据，过期注释随代码改删。
- 按主题合并提交，只有一行简体中文标题 `type(scope): 摘要`，无正文。类型限 feat / fix / refactor / perf / docs / style / chore，范围用模块名（如 server、db、blog、admin、ci）。保留 [双重授权](COMMERCIAL.md)；接受外部贡献前先约定贡献者授权条款。

## 服务端与共享包

- 依赖方向见 `apps/server/test/architecture.test.ts`：`schema` 不依赖其他工作区包，`db` 和 `markdown` 只依赖 `schema`；`server` 可使用这三者。`client` 使用 `schema`，对 `@driftlog/server` 只能用 `import type`，否则浏览器会打包整个服务端。校验放 `packages/schema`，供 API、OpenAPI 和前后台表单共用。
- 条目和评论的写入规则归 `apps/server/src/services/`。条目引用与正文同事务，渲染在事务前，缓存、队列和广播在提交后；评论人工审核优先，通知按批准版本去重。路由和服务只从 `jobs/queue.ts` 投递，消费者由 `jobs/worker.ts` 启动。
- 修改 `packages/db/src/schema.ts` 后在根目录运行 `bun run db:generate`，审查并提交生成的迁移，在隔离库执行 `bun run db:migrate`。容器通过 `MIGRATIONS_DIR` 在启动时迁移；本地二进制不要假设会自动迁移。
- **Eden 路径与查询**：`post`、`get` 等路径值会被当成方法，详情保持 `/entries/slug/:slug?type=post`，不要改成 `/entries/:type/:slug`。Eden 从 Zod 的输出类型推导查询参数，`.default()` 会让客户端必须传值；可省略的参数用 `.optional()`，在处理函数里给默认值（见 `listQuery`）。
- **认证**：仅首次邮箱注册产生唯一站长，之后关闭邮箱注册。`/admin/*` 必须在服务端校验站长身份，没登录返回 401，非站长返回 403。读者只用 GitHub / Google 登录。`GET /site` 的 `oauth` 只列出凭据齐全的提供方。AI、邮件、Sentry、S3、OAuth 等未配置时保持停用，不阻断启动。
- **构建**：`apps/server/src/index.ts` 的第一条导入必须是 `import "reflect-metadata"`。Passkey 插件的 tsyringe 依赖它，打包重排导入会让编译后的二进制启动失败。
- **缓存与搜索**：`lib/redis.ts` 的 `cached()` 以代号区分缓存，写内容后调用 `invalidate()` 递增代号，不逐个删键。博客以 HTML 显示搜索高亮，`lib/search.ts` 必须先转义再插入 `<mark>`。
- **备份**：`Bun.Glob.scan` 遇到不存在的目录会抛错；`Bun.Archive` 把惰性的 `Bun.file()` 写成零字节文件，必须先 `.bytes()` 读入。见 `lib/backup.ts` 和 `test/backup.test.ts`。
- **翻译**：后台管理 `ai_settings`。`lib/translate.ts` 让模型用 `submit` 提交，检查代码块、链接、标题数量和指令行数，不匹配就退回修正。保持工具选择为自动，DeepSeek 思考模式不接受 `tool_choice: required`。

### 数据维护

以下脚本位于 `apps/server/src/cli`。从 `apps/server` 执行时会加载该应用配置，只能在专门准备且已确认源库、目标库、存储和索引的环境中操作，不要直接在日常开发环境试跑。

- 迁移 mx-space：`bun src/cli/import-mx.ts`。`MX_DATABASE_URL` 指向只读源库，`MX_STATIC_DIR` 指向旧站 `static` 副本，`DATABASE_URL` 和 `DATA_DIR` 指向新站。脚本验证源连接只读，按 `legacy_id` 更新或插入，可重复执行。它从静态目录读取 `/api/v*/objects/<kind>/<name>`，重新上传并改写 URL。手记保留 `nid` 作为 slug，旧地址记入 `slug_redirects`。`mxCompat()` 在渲染时兼容 `::: info` 和带空格的剧透标记，不改原文。
- `bun src/cli/import-ai.ts` 只适用于经授权的一次性 AI 配置迁移，不覆盖已有设置。旧配置可能含密钥，禁止打印、提交或复制到测试环境。
- 首次部署已有数据或恢复数据库后，用 `bun src/cli/reindex.ts` 重建索引。检查 `MEILI_URL` 和 `MEILI_KEY`，该操作先清空目标索引。
- 修改 Markdown 管线后，先用 `bun src/cli/rerender.ts` 预览差异，经确认再加 `--write`。只回写条目的 HTML、目录和摘要，保留 `updated_at`，不处理译文。新译文有 Markdown 原文，导入的旧译文可能只有 HTML。

## 前端

- 前台从工作区只引入 `@driftlog/client`，后台另可用 `@driftlog/markdown`；跨包使用包名，不跨目录相对导入。`features/` 按功能组织编辑、翻译、文章详情和评论等逻辑，它和 `components/` 均不反向引用路由。简单页面直接留在路由中。
- 博客通过 TanStack Router loader 和 TanStack Query 在 SSR 时预取数据，客户端复用。根路由加载一次 `GET /site`，组件用 `useSite()`，`head()` 用 `siteOf(matches)`。站名、描述和站长资料来自后台设置，不新增 `VITE_SITE_NAME` 等变量。
- `loadEntry` 遇到 404 时通过 `/entries/resolve` 查询旧 slug，找到则 301 到新地址。分类、标签、专栏筛选无匹配时抛 `notFound()`，不要返回状态码 200 的空页。
- UI 状态使用 Zustand。博客 `lib/store.ts` 管理 `useUI`、`useIdentity`，主题在博客 `components/boring/use-theme.ts` 和后台 `lib/theme.ts`。依赖 DOM 或 localStorage 的状态先用服务端初值，挂载后在 effect 中 `load()` 或 `sync()`，保证水合一致。水合标志 `useHydrated` 和任务栏时钟用 `useSyncExternalStore`，时钟的服务端快照为 `null`。
- 博客开始菜单的 `components/account.tsx` 按 `site.oauth` 显示登录按钮，使用 `lib/auth.ts` 的 Better Auth 客户端；登录后评论取账号名字、邮箱和头像。邮箱登录只在后台，读者误入后台时退出并提示。
- 字段出现错误后要在输入时重新校验。只在失焦时去掉错误行会让按钮移位，点击落空。`useArrowNav` 的目标存入 ref，在 `useLayoutEffect` 更新；不要用 `JSON.stringify` 比较目标，`search` 常是函数，序列化会丢失。

### 博客桌面

- **设计来源**：沿用 boring-ui 的「低饱桌面」。`apps/blog/src/styles/{tokens,desktop,patterns}.css` 和 `components/boring` 随仓库维护，`components/ui` 是重设样式的 shadcn。`.icon-link`、`.archive`、`.folder-intro`、`.lang-switch`、`.copyright`、`.article-end` 放 `patterns.css`，不放 `app.css`。外壳或设计规则变更要同步 boring-ui 技能并在其 `CHANGELOG.md` 记录原因。同步时保留任务栏的 Router `Link`、关闭窗口的 portal 和博客版 `toc.tsx`、`start-menu.tsx`。
- **宽屏（≥ 761 px）**：`html, body` 用 `overflow: clip` 阻止整页滚动，不能换成 `hidden`，锚点仍会滚动后者。`.desktop-area` 是尺寸容器，窗口高度受它限制，只有 `.win-body` 内部滚动；图标和任务栏保持固定。
- **外壳与过渡**：正常页面由 `__root.tsx` 的 `AppShell` 只挂载一次任务栏，根错误页用不依赖 `/site` 的独立外壳。路由只渲染 `SiteShell`。每页重建任务栏会打断标签升降动画。桌面区域按 pathname 重新挂载，窗口列播放 CSS `page-in`，不用浏览器 View Transitions。翻篇前先调用 `lib/keys.ts` 的 `markDirection("forward" | "back")`。新评论用 Motion，动效沿用 tokens 中的四条曲线。
- **窗口**：右下角拖动调大小，用 `margin-bottom` 补偿高度差。窗口均可关闭，宽屏通过 `data-closed` 和 `visibility: hidden` 保留位置，不能换成 `hidden` 属性。缩放、关闭都不能挤动其他窗口。`ClosedTasks` 把恢复按钮传送到 `#tb-closed`，换页时重置。
- **阅读与导航**：文章页左栏是目录，分类页文件夹代表分类。阅读场景 `--measure: 40em`（约 40 个汉字，WCAG 1.4.8），窗口贴合正文；不要给小字号子元素重复设置 `max-width: var(--measure)`，`em` 会随自身字号缩小。图标占固定 76 × 82 px 单元格，像素字标签用 16 px 整数行高。评论默认最小化到任务栏，点击打开浮窗（`comments-dock.tsx`）；翻篇用标题栏「‹ ›」，归档按年分组，不分页。
- **图表**：`features/entries/article.tsx` 仅在页面含图时在浏览器动态加载 Mermaid 或 Excalidraw。除 `excalidraw` 围栏的剪贴板 JSON 外，还要按内容识别旧 HTML 和译文里的 Shiki 代码块。
- **Workers 构建**：仅生产构建使用 Nitro `cloudflare_module` 预设。用 `import.meta.env.SSR` 从服务端构建中排除 Mermaid 和 Excalidraw，避免 Worker 超过 3 MB；不要用 Nitro 全局别名替换图表库，否则浏览器也会拿到空模块。Nitro 合并 `wrangler.json` 时只接受纯 JSON，不能有注释或尾逗号。OG 图用可在 workerd 和 Bun 运行的 `@cf-wasm/og`，字体通过 `globalThis.__env__` 的 `ASSETS` 绑定读取，Worker 无法请求自身域名。自定义域名不能覆盖已有 DNS 记录。

### 管理后台

- 后台不用 boring-ui。`apps/admin/src/index.css` 定义独立的 shadcn/ui 主题，参考 Vercel 控制台：Geist、中性灰，蓝色只给链接和焦点。内容区全宽，宽屏多栏。
- 概览用 Recharts，列表用 TanStack Table v9。shadcn `Table` 的 `overflow-x-auto` 包裹层会使 sticky 表头盖住首行，不要给表头加 `position: sticky`。分类排序保留 dnd-kit 拖拽和上下移动按钮两种操作。
- CodeMirror 6 预览用 `@driftlog/markdown`，不要另写渲染器。保存后验证站内导航立即重开能读到新内容，刷新会掩盖查询缓存过期问题。

## 测试

只保留能捕获项目自身回归的测试，不追覆盖率，不测试第三方库本身。引入 DOM 或组件测试环境前说明要保护哪个组件、哪种回归会悄然发生。

- **`bun run test:core`**：用真实的本机 PostgreSQL、Redis 和匹配版本的 `pg_dump`，不模拟自有数据库与缓存。重点覆盖权限和认证、孤儿文件扫描、限流与缓存代号、Markdown 方言、schema 默认值、搜索转义、Umami 请求和包依赖方向。不要测试 Zod 是否会执行 `min(8)`。
- 服务端测试共享进程，导入时读取环境的模块只初始化一次。需要不同环境时用 `Bun.spawn` 带变量启动子进程（`security.test.ts`、`umami.test.ts`），不要在测试文件里临时改 `process.env`。根目录 `bunfig.toml` 预加载 `apps/server/test/setup.ts`，只接受本机数据库和 Redis，并把备份、上传隔离到临时目录。涉及时钟时模拟 `Date.now` 并在 `finally` 恢复；测试不要向标准输出打印。
- **`bun run test:web`**：并行跑 `apps/blog/test` 和 `apps/admin/test`，每个文件有独立全局对象，防止 `mock.module` 泄漏。为 `lib/` 和 `server/` 新增的纯逻辑补测试。SEO 规则（`entryHead`、`listHead`、canonical）留在 `lib/seo.ts`，日期和文本辅助函数在 `lib/site.ts`，博客请求测试用 `apps/blog/test/mock-api.ts` 逐例替换并还原 `fetch`，避免在同一进程里污染共享客户端。
- **`bun run e2e`**：Playwright 独立于 Bun 测试。TanStack `Link` 在 URL 变化时立即设置 `aria-current`，新路由的数据可能还没到；等待新内容出现。视觉变更用 Playwright 截图检查亮色、暗色和 390 px 窄屏。

## Storybook

- 博客和后台各有 `.storybook` 和 `src/stories`。用各自独立的 `.storybook/vite.config.ts`（React、Tailwind、`@` 别名），不要引入应用配置里的 TanStack Start、Nitro 或路由插件。根目录 `bun run storybook` 同时启动 :6006 和 :6007，`bun run build:storybook` 构建两套目录。
- `Providers.tsx` 为每个故事提供 QueryClient、提示框和内存路由，任何路径都回到同一故事，避免点链接后空白。工具栏切换明暗主题时，博客写 `data-theme`，后台切换 `.dark` 并同步 `useTheme`。
- 请求用 MSW 和 `msw-storybook-addon` 模拟，保留纳入版本控制的 `.storybook/public` 下的 worker 脚本。默认处理器和示例数据放 `src/mocks/handlers.ts`，类型从 Eden 推导，让接口变更能在类型检查时暴露。特殊场景在 `beforeEach` 里用 `msw.use(commentsHandler([...]))` 覆盖。
- 新增或重设基础组件样式时补故事。覆盖博客窗口、任务栏、归档、评论（空、对话串、加载、错误），以及后台 shadcn 基础组件、AI 队列等少量组合组件；不要模拟整页。
