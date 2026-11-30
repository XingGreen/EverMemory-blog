# 交接文档

> 面向**新接手的 AI 助手**。读完这一份即可开工，不必重新分析仓库。
> 生成于 2026-11-30，对应 master `cb51f207`。
> 凡是与本文冲突的旧说法，以本文与 `AGENTS.md` 为准；§11 列出已失效的旧条目。

---

## 0. 三十秒速览

**这是什么**：Astro 7 + Svelte 5 的个人博客，前台纯静态预渲染，后台是内嵌 SPA + 服务端 API + 双 Provider 适配层的迷你 CMS。文章是 `src/content/posts/` 下的 Markdown/MDX。

**一句话架构**：一个 Astro 应用里塞了两套运行时——静态前台（构建期完成一切）、动态后台（`prerender = false`，走服务器适配器）。

**当前状态**：master 干净、已同步 origin、测试与类型检查全绿。后台媒体库刚合并。

**署名边界**：本项目是**公开、由维护者社区共同维护**的项目，不属于个人。OOBE 与整个后台是**本项目原创**，与任何上游无继承关系；上游署名只保留在 Footer / SiteInfo / README，**绝不把上游名称、链接、痕迹带进自研模块**。

---

## 1. 开工前必须读的文件（按顺序）

| 顺序 | 文件 | 为什么 |
|---|---|---|
| 1 | `AGENTS.md` | 规范总纲。**其 Workflow 块优先级最高**，与任何其他文件冲突时它赢 |
| 2 | `docs/ADMIN_UI.md` | 后台视觉标准（字号/间距/颜色/禁用清单/图标状态）。动 `/admin/` 前必读 |
| 3 | `rules/project-rules.md` | 规则全文（Git 政策、`!important` 边界、零负担可选特性） |
| 4 | `rules/a11y.md` | 无障碍硬规则，动交互组件前必读 |
| 5 | `rules/pitfalls.md` | dev server / 构建 / 样式陷阱，全是真实事故 |
| 6 | `docs/PROVIDERS.md` | 认证与存储适配层，动后台 API 前必读 |
| 7 | `todo.md` + `.todo` | 待办台账（两个文件职责不同，见 §7） |

---

## 2. 架构全景

```
浏览器
 ├─ 前台：静态 HTML + 少量 client:load 岛（搜索/设置/分页/评论/播放器）
 │        Swup 接管站内导航，ignore ["/admin/", "/login/"]  ← astro.config.mjs:118
 │
 └─ 后台：整页加载（不参与 Swup）→ AdminDashboard.svelte 用 History API 自己路由
          ↓ fetch
      /api/admin/**  (34 个端点)
          ↓ requireAuth(JWT) → 会话表
          ├─ getAuthProvider()    → github OAuth | breakglass token
          └─ getStorageProvider() → github App | 未配置占位
                  ↓
          ├─ 本地文件系统（dev / node 自托管）
          ├─ persist-store（.data/persist 文件 或 Vercel KV）
          └─ GitHub GraphQL（生产写入，一次 commit 触发一次部署）
```

**核心设计契约**：路由只依赖接口，不依赖平台 SDK（`src/utils/providers/registry.ts:14-21`）。加平台 = 写一个 adapter 文件 + 在 map 里加一行，路由一行不改。`getStorageProvider()` **永不为 null**，未配置时返回占位实现（`registry.ts:31-53`），调用方只有一条代码路径。

### 2.1 实测规模

| 项 | 数值 |
|---|---|
| `src/` TypeScript | 187 文件 / 28.5k 行 |
| `src/` Svelte | 64 文件 / 28.8k 行 |
| `src/` Astro | 92 文件 / 16.3k 行 |
| `src/` CSS | 19 文件 / 3.9k 行 |
| 后台 API 端点 | 34 |
| 后台组件 | 36 个平铺在 `src/components/admin/` |
| 测试 | 24 文件 / 293 用例 |
| `!important` | 551 处 / 21 文件（已 grandfather，见 §6.5） |

**最大单文件**：`src/components/admin/AdminDashboard.svelte` **6,071 行**，占 Svelte 总量 21%。其次 `PostEditor.svelte` 2,523 行、`Layout.astro` 1,920 行、`PostList.svelte` 1,897 行、`SecretManager.svelte` 1,819 行。

---

## 3. 前台：内容与渲染

### 3.1 内容集合（`src/content.config.ts`）

- `posts`：`title` `published` `updated` `draft` `description` `image` `tags` `category` `lang` `pinned` `author` `sourceLink` `licenseName` `licenseUrl` `comment` `password` `passwordHint` + 内部字段 `prev*/next*`
- `spec`：`about.md` / `friends.mdx` / `guestbook.md`，schema 为空。**这是三个特定页面的内容，不是"通用特殊页集合"**

### 3.2 三个必须记住的行为

1. **草稿在 dev 下会出现在列表、RSS、分类统计里**（`src/utils/content-utils.ts:9`：`import.meta.env.PROD ? data.draft !== true : true`）。生产才过滤。本地看到的文章数和线上不一致不是 bug。
2. **排序双层**：先 `pinned` 置顶，再 `published` 倒序。`getSortedPosts()` 会**就地写回** `nextSlug/prevSlug`（`:28-35`），有副作用。
3. **相关文章**是自研打分（`content-utils.ts:159-242`）：标签 Jaccard×100 + 标题分词 Jaccard×100（`Intl.Segmenter` 中文分词）+ 6 个月半衰期时效分 30 + 同分类 10。

### 3.3 Markdown/MDX 三条通道（**极易混淆，务必区分**）

| 通道 | 入口 | 用途 |
|---|---|---|
| Astro 构建期 | `astro.config.mjs:239-297` 的 `markdown.processor` | 前台文章页 |
| MD 预览 | `renderMarkdown()` in `src/utils/markdown-renderer.ts` | 后台 `.md` 预览 |
| MDX 双通道 | `renderMdxRuntime()` → 失败降级 `renderMdxFallback()` | 后台 `.mdx` 预览 |

`/api/admin/preview/` 在**服务端**按扩展名分叉（`preview.ts:49-66`）。MDX 走 `evaluate` **真实执行代码**，所以有 512K 字符上限（`:14`）。**绝不要自建第二套 Markdown 管线**——复用 `markdown-renderer.ts` / `mdx-runtime.ts` / `mdx-fallback.ts`。

插件链 16 个（`src/plugins/`）：Mermaid、PlantUML、KaTeX、GitHub 卡片、reading-time、excerpt、image-grid、外链、邮箱混淆（base64）、autolink 等。GitHub 卡片**构建期缓存**（`pnpm github-cards`）。

---

## 4. 后台：SPA 与 API

### 4.1 服务端门禁（两个入口文件，逻辑几乎相同）

`src/pages/admin/index.astro` 与 `src/pages/admin/[...slug].astro`：

1. `export const prerender = false` —— **必须**，否则 `canBootstrap` 读不到 `Astro.request.headers`，生产守卫恒判假
2. `canBootstrap(Astro.request)` → 302 `/setup/`（首配阶段让位 OOBE）
3. 无 `admin_session` cookie → 302 `/login/`（服务端直接跳，省一次整页加载）

> ⚠️ 这两个文件近乎重复（92 行 vs 87 行，门禁逻辑 + 40 行全局样式一字不差）。**改一处必须同步另一处**，否则左右不一致。

### 4.2 客户端路由（`AdminDashboard.svelte:688-779` 的 `parseRoute`）

手写 switch 表，三类地址：

- **正式**：`/admin/`、`/admin/posts/`、`/admin/posts/new/`、`/admin/posts/edit/:slug/`、`/admin/posts/edit/:slug/history/:revId/`、`/admin/sync/:slug/`、`/admin/media/`、`/admin/links/`、`/admin/settings/:key/`、`/admin/env/`、`/admin/sessions/`
- **兼容旧地址**：`/admin/articles/*`→posts、`/admin/categories|tags/`→合并工作台、`/admin/user|secrets/`→env、`/admin/settings/gallery|app|announcement`→提为主侧栏独立页（`MOVED_SETTINGS:61`）
- **其他一律 `{ page: "404" }`** —— 非法子路径不会静默落到别的页

### 4.3 认证（`src/utils/auth.ts`，自研 JWT，无第三方库）

HS256 手写签名。payload：`ver`(令牌版本) / `sid`(会话 ID) / `authAt`(强认证时间) / `amr`(认证方式)。有效期 12h，记住我 7 天。

**四道校验**（`:211-235`）：过期 → 版本号不符（改密钥全体失效）→ 无 sid 拒绝（旧令牌强制重登）→ 会话表查不到拒绝。**存储故障时降级为"仅 JWT 校验"并告警**（`:227-233`），代价是熔断窗口内踢下线不即时生效——有意的可用性取舍。

已做对的地方：签名比较用 `timingSafeEqual`（`:197`）；应急令牌同样常量时间（`:334`）；cookie `HttpOnly; Secure; SameSite=Strict`（`:360`）；危险操作 5 分钟 step-up（`:304`）。

**JWT 密钥双源读取**（`:54-94`）：先 `.env.local` 文件，再平台环境变量。**踩过的坑**（注释有记录）：只读 `getEnv()`（启动快照）看不见运行期写入的密钥 → 每个新进程重新生成一把 → 旧 token 全废 → 后台与登录页来回打转。生产缺失直接抛错，拒绝可预测默认密钥。

### 4.4 持久化（`src/utils/persist-store.ts`）

`file`(`.data/persist`) / `kv`(Vercel KV) 双后端。顺序：`PERSIST_BACKEND` → dev 强制 file → 有 KV 凭据用 KV → 否则 file。KV 超时 3s、连续 3 次失败熔断 30s（`:25-31`）。键名白名单正则（`:51`）。

**Windows 坑**（`:65-71`）：键里的 `:` 编码成 `%3A` 再做文件名，否则 `audit:<ts>` 这类键会 `writeFile ENOENT`——真实原因是非法字符而不是目录缺失。

### 4.5 配置读写：三条路径并存（**最实质的架构缺陷**）

| 路径 | 位置 | 生效条件 |
|---|---|---|
| 构建快照 | `AdminLayout.astro:22-36` 注入 `<div id="admin-config-snapshot" data-snapshot>` | 仅 `PROD`，dev 为 `{}` |
| 服务端 import 快照 | `config-io.ts:46-57` | 仅 `isRemoteRuntime()`(VERCEL/CF_WORKERS/Lambda) |
| 实时读盘（tsx 子进程求值） | `config-io.ts:111-142` | dev 唯一可用 |

写路径同样分叉：本地可写写文件，否则整份文件经 GitHub 提交触发重建。`saveConfigSource()`（`:158-194`）**先写盘再用 tsx 真解析一遍，失败立即还原**——这个"改坏配置自动回滚"的设计值得保留。

**运行时配置覆盖层**（`runtime-config.ts`）：`CONFIG_ITEMS` 中 `runtime: true` 的项写入 KV `runtime-config:<key>`，前台经公开只读端点 `/api/runtime-config/` 拉取合并。**但 43 个文件直接 `import "@/config"`**，拿到编译期常量，永远看不到覆盖 —— 这就是"后台显示已保存、前台却不生效"的根因（`todo.md:446-451`，**至今未解决**）。

### 4.6 同步工作台（`/api/admin/sync/*`，最复杂的写链路）

`plan.ts` 只拉远端目录元数据（name/path/sha），**绝不下载正文**；本地用 `gitBlobSha` 算 blob 哈希比对。状态：`same/differs/local-only/remote-only/unknown`。

三个值得保留的设计判断（注释都写了理由）：
- **不含方向**（`:11-13`）：sha 不同只说明内容不同，判断"谁更新"要逐文件拉 commit，会退化成 N 次请求
- **CRLF 怀疑标记**（`:38-39`）：本地含 CRLF 时 sha 比对不可信，单独标 `crlfSuspect`
- **远端不可达时不清空列表**（`:290-305`）：全部标 `unknown`。避免"网络抖一下列表空了、用户以为文件丢了"，也避免被误判成 local-only 而一键全推

apply 走 GitHub App GraphQL 一次提交多文件 → 只触发一次部署。

---

## 5. 构建与部署

`turbo run icons lqips github-cards snapshot astro-build subset-fonts pagefind`（`package.json:12`）。

| 条件 | 适配器 | 输出 |
|---|---|---|
| `CF_WORKERS` 设置 | `@astrojs/cloudflare` | `dist/client` + `dist/server/entry.mjs` |
| `VERCEL`（无 CF_WORKERS） | `@astrojs/vercel` | Vercel 平台产物 |
| 都没有 | `@astrojs/node` standalone | `dist/` |

`CF_WORKERS` 优先。`BASE_PATH` 控制 `base`。`scripts/site-root.ts` 解析真实产物根（`dist/client` / `.vercel/output/static` / `dist`），供字体子集化与 Pagefind 定位。

> ⚠️ **turbo 2 严格 env 模式**：`CF_WORKERS` / `VERCEL` / `BASE_PATH` 必须在 `turbo.json` 的 `astro-build` env 里声明，否则变量进不了任务，**构建静默产出错误产物**。

---

## 6. 开发规则（会直接卡住你的那几条）

### 6.1 工作流（AGENTS.md Workflow 块，优先级最高）

1. **发现 bug 当场修**，不记账后补
2. **修不好就回滚**（`git revert` / `git checkout <good> -- <file>`），**绝不手工打补丁掩盖失败尝试**
3. **每个改动独立分支**，禁止直接提交 master
4. **完成即合并**：squash 成一条提交 → 合并 → 删分支（本地+远端）→ 切回 → `git pull`，不要问
5. **`APPROVAL.md` 与 `todo.md` 严格分离**：前者记"已交付待人工验收"，后者记"待办与失败"。按对话轮次追加，不改写历史
6. **未执行的任务必须记入 `.todo`**，禁止"口头记住"
7. **单项 10 分钟预算**，超时记录原因并跳过
8. **长清单按难度模块化**：机械修复 → 分析评估 → 重构迁移

### 6.2 三条容易违反的红线

- **术语含糊就停手**：用户说法自相矛盾时（如"加载进度条"vs"加载圈"）**不写任何代码**，先确认
- **UI 改动必须有截图为证**：在真实视口截图自检，指出问题→修→重拍。"Done"没截图不算完成
- **不许宣称未验证的工作**：报告要给证据（命令输出、文件路径、哈希、diff），不许说"应该没问题"

### 6.3 复用优先（"No reinvention"）

- 先用 `package.json` / `node_modules` 里已有的，再看官方文档，最后才考虑手写
- 加依赖**必须先报告取舍**
- 复用 `src/i18n/` 的 key，不另写文案
- 复用 `src/utils/markdown-renderer.ts` / `mdx-runtime.ts` / 现有 preview API，**不自建第二套 Markdown 管线**

### 6.4 后台 UI 标准（`docs/ADMIN_UI.md`）

- **五个字号，没有第六个**。页面标题 28 / 列表页 21，行标题 17/600，正文 14，元信息 12，机器数据 11 mono
- **间距闭合集**：4 / 8 / 12 / 16 / 24 / 32 px。超出要写注释说明
- **颜色只有两种职责**：`--primary` = "需要你处理"，`--destructive` = "会删东西"。其余全是墨色
- 禁止：新建页头、第六字号、彩色状态胶囊、用透明度弱化文字、图标无文字的工具条、**屏幕上出现"设计说明/重构说明/机制名"之类的内部话术**
- 图标实心/空心**只在后台**表选中态，前台不管

### 6.5 CSS `!important`

`!important` 是**所有权声明**，不是特异性捷径。用之前按序尝试：删掉错误的上游规则 → 修选择器/作用域 → 暴露 prop 或 CSS 变量 → 同所有权内重排 → 提高特异性。仅限四种允许场景；新增必须带英文边界注释。**现有 551 处已 grandfather，不要大规模清扫**。

### 6.6 零负担可选特性

任何可关闭的功能（Turnstile、登录提醒、小组件、第三方集成）关闭时必须：**零外部请求、零 DOM 占位、零包体积增长、零内容迁移负担**。审查时**必须验证关闭态**，只看启用态不算。

---

## 7. 台账体系（别搞混）

| 文件 | 记什么 | 谁勾 |
|---|---|---|
| `todo.md` | 本项目待办（含已完成，带 commit hash） | agent 勾 |
| `.todo` | **未执行任务**（失败/挂起/被跳过/提了没确认） | agent 勾 |
| `APPROVAL.md` | 已交付、**等人工验收**的条目，按对话轮次分组 | **只有 owner 能勾**，agent 永远不勾 |

三条铁律：`todo.md` 与 `APPROVAL.md` **永不合并**；`APPROVAL.md` 只追加不改写；条目写证据（commit hash、实测数值），不写主观评价。

---

## 8. 验证命令（实测可用）

| 命令 | 结果 |
|---|---|
| `pnpm test:run` | **24 文件 / 293 用例，全绿，退出码 0** |
| `pnpm check`（`astro check`） | **0 errors / 0 warnings / 7 hints，退出码 0**（307 文件） |
| `pnpm type-check` | `tsc --noEmit --isolatedDeclarations`，**既有错误数不得增长**，也不要顺手去"修" |
| `npx biome check <files>` | 样式改动必跑（`astro check` **不解析 `<style>` 里的 CSS**） |
| 花括号配平 | 改动 `<style>` 后必须核对 `{` 与 `}` 数量 |

> ⚠️ **环境注意**：Vitest / astro check 启动 esbuild 时**需要创建子进程管道**，受限文件沙箱下会 `spawn EPERM`。这是沙箱限制不是项目问题，需要完整权限运行。

> ⚠️ **别用 `cmd | grep | head; echo $?` 形态验证**——管道末端退出码恒真，会骗过自己。以脚本/进程自身退出码为准。

---

## 9. 已确认的问题清单（接手后按需处理，**不要自行开工**）

| # | 问题 | 严重度 | 位置 |
|---|---|---|---|
| 1 | **配置双真相源**：43 处编译期 import 与 KV 运行时覆盖并存 | 高 | `todo.md:446-451` |
| 2 | `AdminDashboard.svelte` 6,071 行，路由/主题/toast/探针/导入导出/样式全在一起 | 中高 | `docs/ADMIN_UI.md:270` 自认 |
| 3 | `admin/index.astro` 与 `[...slug].astro` 近乎重复 | 中 | §4.1 |
| 4 | 36 个后台组件平铺根目录，建议分 `pages/ui/editor/secrets/shell`（约 30 处 import） | 中 | `docs/ADMIN_STRUCTURE_AUDIT.md` |
| 5 | 预览区被 `max-w-none!` 压制（`efee2e1b` 引入），编辑器宽度手柄在预览侧失效 | 中 | `todo.md:403-409` |
| 6 | `TaxonomyManager` 全部尺寸基于自身 `--tx-unit` | 低 | `docs/ADMIN_UI.md:269` |
| 7 | 约 171 处硬编码字号未收敛 | 低 | `.todo` |

---

## 10. 本轮已完成（2026-11-30）

1. **squash 合并 44 个提交** → master `5d6431ca`（25 文件，+3229/−164）。合并前验证：树哈希 `c5ac123e5f…` 与分支完全一致、`git diff` 为空、25 文件暂存无差异、无 `.png`/`.env` 混入
2. **分支清理**：`feat/posts-page-redesign` 删除（本地+远端均无残留）
3. **仓库卫生** → master `cb51f207`：36 张调试截图 + `.pnpm-store/`（34.6MB）纳入 `.gitignore`
4. **文档校准**：`docs/ARCHITECTURE.md` 测试章节、`HANDOVER.md` 重写、`.todo` 失效条目修正

**验证证据**：`pnpm test:run` 293/293 通过；`astro check` 0 errors / 0 warnings。

---

## 11. 上一版本文档中已失效的说法（**不要再照做**）

| 旧说法 | 现状 |
|---|---|
| "`src/utils/**`、`src/config/**` 必须先问；前台 `src/pages/**` 禁改" | **已废**。`AGENTS.md` 与 `rules/project-rules.md:30` 明确：整个仓库可编辑，只留质量规则 |
| "禁改写/删除既有代码注释" | 该条目已被 owner 撤销（commit `905bb99c`），但**随意改写注释仍被强烈反感**，行为红线仍在 |
| "唯一下一步：验证 `/setup/` 入场动画" | 该阶段已结束 |
| "当前处于 OOBE 首配向导动画迭代阶段" | 已不成立，重心在后台媒体库与管理界面收口 |
| "Svelte 组件验证唯一可信手段是 `.workbuddy/reviews/verify-svelte.cjs`" | `.workbuddy/` 属 gitignored 本地数据，**不能作为交接依赖**；以 `pnpm check` + `pnpm test:run` 为准 |

---

## 12. 交接者的第一个动作

```bash
git status                 # 应为干净（或只剩磁盘上的 3 个调试文件）
git log --oneline -3       # 应在 cb51f207 或之后
pnpm test:run              # 期望 293 passed
```

**关于磁盘上 3 个未跟踪文件**（`src/content/posts/huang-gua-bu-hao.md` 及 `images/` 下 2 张图）：经核实是**媒体库调试残留**——该 md 的 frontmatter 写的是绝对路径 `E:\EverMemory-blog\.posts-before.png`（项目规则明令禁止提交绝对路径），引用的图片不存在，正文链接指向 `http://localhost:3001/`，且两张图未被任何已跟踪文章引用。**不要提交它们**；是否删除由 owner 决定，**agent 不要擅自删用户文件**。

然后：**等 owner 给出具体任务再动手**。不要自行挑选 §9 里的问题开工。
