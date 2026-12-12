# 迁移交接：Windows → Linux

> 生成于 2026-12-12，对应 `master` `545070da`（已推送到 `origin`，本地与远端 0/0 同步）。
> **本文只写「迁移这一刻的状态」**——架构背景、模块职责、API 清单请读 `HANDOVER.md`。
> 环境重建的完整步骤在 `docs/linux-setup.md`，可直接复制的文件清单在 `migration-files.txt`。

---

## 0. 一句话状态

代码与台账已全部提交并推送，远端与本地一致；**本地还有 3 个 owner 手工改的配置文件未提交**（见 §4）。
代码不用打包——Linux 上 `git clone` 就够。需要单独搬的只有「Git 拉不到」的 23 项本地文件，
共 **6.46 MB / 1758 个文件**，已打成 `EverMemory-blog-local-20261212.zip`（6.13 MB），
分类与校验结果见 §5。

---

## 1. 项目基本信息（自动检测）

| 项 | 实测值 |
|---|---|
| 类型 | Astro 7 静态前台 + 内嵌 SPA 后台（迷你 CMS）的单仓库应用 |
| 语言 | TypeScript / Svelte 5（runes）/ 少量 JS 脚本 |
| 框架 | `astro@7.0.2`、`svelte@5`、`@astrojs/node`、`@astrojs/cloudflare`、`@astrojs/vercel` |
| 运行时 | Node **v22.23.4**（本机）；包管理器 **pnpm 9.14.4**（`package.json` 的 `packageManager` 锁定） |
| 数据库 | **无数据库依赖**。持久化走自研 `persist-store`，默认后端是文件系统 `.data/persist/`；`migrations/0001_app_store.sql` 是可选的 SQL 后端（D1/Postgres/MySQL 通用） |
| 部署目标 | 三选一，由环境变量决定：`CF_WORKERS` → Cloudflare、`VERCEL` → Vercel、**都不设 → `node({mode:"standalone"})`** |
| 内容 | `src/content/posts/` 下的 Markdown/MDX，共 15 张配图在 `src/content/posts/images/` |
| 测试 | Vitest（288 个用例）；`biome` 做 lint/format |
| 构建 | `pnpm build` → `turbo run icons lqips github-cards snapshot astro-build subset-fonts pagefind` |

**对迁移最要紧的一条**：不设 `CF_WORKERS` / `VERCEL` 时构建产物是独立的 Node 服务器
（`dist/server/entry.mjs`），Linux 上可直接 `node ./dist/server/entry.mjs` 自托管，不依赖任何云平台。

---

## 2. 当前进度（本次会话完成）

| 事项 | 结果 |
|---|---|
| §R4 工作区残留 | **已关闭**。原记录的 36 张根目录调试图现为 0 张；`icons.ts`/`friends.mdx` 的未提交改动已随提交带走；`images/` 下 5 个未跟踪文件只剩 1 个（`[__1].avif`，零引用），owner 确认后已删除 |
| §U2 2a「纯黑无样式文字」 | **已关闭**：2026-12-03 实测不复现，面板其后已整块重写 |
| §U2 3a「图标纯黑」 | **已关闭**：实测图标走 `currentColor`，零处纯黑 |
| §U3「字体过细」 | **已关闭**：真正原因是等宽栈缺中文字形（`b2a59b76` 已修），不是字重 |
| §U3 B4「编辑器宽度」 | **已完成**。阻塞点（预览容器上的 `max-w-none!`）早已改成 `max-w-none`，本次补了逐模式实测：单栏预览/源码都收到 640px 且居中，分屏约束落在 `.split-stage`，Tabs 栏不受约束。新增 `scripts/probe-editor-width.mjs`（已提交） |
| 台账计数修正 | B7 原记「6 条 `[~]`」实测为 5 条，已改正 |

提交（两次）：
- `62ee0ea1 test(scripts): probe the editor width handle in all three stages`
- `545070da docs: add the Linux setup guide and the migration handoff`

推送：`50353f82..62ee0ea1` 然后 `62ee0ea1..545070da`，均为 `master -> master`。
此前积压的 46 个提交一并推送；远端是本地祖先，属纯快进，没有强推、没有改写远端历史。
备份分支：`backup/pre-push-20261212`（本地）。

---

## 3. 未完成任务

台账：`todo.md` **50 条未完成 / 1 条进行中**；`todo-done.md` **203 条已归档**。

**唯一 `[~]` 进行中**：`§U2 1. 路径逻辑按图床改造` —— 图片目前是相对路径 `./images/x.avif`，
目标是站内绝对路径 `/images/{uuid}.webp`。**要同时兼容存量 15 篇文章的 frontmatter**，改动面大，
需要单独开批次（详见 `todo.md` 该条目）。

**最近新立项**：`B8 · 后台手机 UI 全面适配`（owner 2026-12-11：「整个后台对手机的适配都不行」）。
`d7b491c3` 已修掉根因（壁纸层把 fixed 侧栏顶成 relative，375px 下内容被挤到 52px）并简化了文章列表，
但**其余页面一页都没核对过**，`todo.md` §九 有待办清单与实测方法。

其余高优先级：`§U12 六.1` 后台字号向前台对齐、`§U12 一.1` OOBE 教程页、`§U10 6` 卡片式设计留白。

---

## 4. 关键决策（换环境后不要推翻）

1. **Git 策略**：本仓库规则是「永不推送」，一次例外需 owner 明确授权 + 备份分支 + `--force-with-lease`。
   本次推送即按此执行（授权来自本轮指令）。
2. **只提交本次改动涉及的文件**，不 `git add -A`。因此工作区仍有 3 个 owner 手工改动**故意没提交**：

   | 文件 | 改了什么 | 判断 |
   |---|---|---|
   | `src/config/adminConfig.ts` | 后台壁纸 `inherit` → `custom`，指向 `assets/images/DesktopWallpaper/d9.webp` | 有效配置 |
   | `src/config/siteConfig.ts` | 打开 `sponsor`/`guestbook`/`bangumi`/`gallery`/`anime` 五个页面开关 | 有效配置 |
   | `src/content/taxonomy.json` | 标签列表末尾加了 `"ddd"` | **疑似测试残留**，建议删掉再提交 |

   迁移时这 3 个文件随工作区一起走（`git status` 会带过去），不需要额外操作。
3. **台账是本地文件**：`todo.md`、`todo-done.md`、`.todo` 都被 `.gitignore` 忽略，**不在 Git 里**，
   丢了就没有了。必须进迁移包。
4. **`.gitignore` 刚在 `5a0f0f2b` 重排过**（73 → 56 条，按原因分组）。当时 owner 明确否决了所有
   「删掉根目录杂物」的提议，结论是「以后不要再提议删」。
5. **`src/content/.revisions/` 被忽略**：这是文章历史版本，属本地数据，不是产物。
6. **`.data/` 与 `.key/` 删掉即丢数据**：前者是会话与草稿，后者是 GitHub App 私钥。

---

## 5. 未跟踪 / 被忽略文件：分类与复制清单

`git status --untracked-files=all` 现在**输出为空**（唯一的 `scripts/probe-editor-width.mjs` 已提交）。
所以「需要迁移但不在 Git 里」的，全部是**被 `.gitignore` 忽略**的文件。
共 23 项，实际字节 **6.46 MB**（`du` 会显示 9.4 MB——1572 个审计日志都是小文件，占满簇）。

### 5.1 必迁（丢了不可恢复）

| 路径 | 体积 | 为什么必须 |
|---|---|---|
| `.env.local` | 3.5 KB | 真实密钥：`ADMIN_BREAKGLASS_TOKEN`、GitHub App ID/Installation/私钥等 |
| `.key/emblog-ghapp.2026-09-24.private-key.pem` | 1.7 KB | GitHub App 私钥，写文章入库全靠它 |
| `.workbuddy-ai/memory/` | 21 KB | 项目长期记忆（`MEMORY.md` + 3 篇日志），含「不准停 dev server」这类硬约定 |
| `todo.md` / `todo-done.md` / `.todo` | 132 KB | 台账：50 条待办、203 条已完成、全部决策记录 |
| `HANDOVER.md` | 20 KB | 架构交接文档（305 行），**它本身也被忽略** |
| `.dsh/skills/` | 16 KB | 两个参考项目（flare-stack-blog / fuwari）的分析笔记，UI 对标依据 |
| `.ai/个人项目 Git 提交与推送规范.md` | 4 KB | 提交规范 |
| `.vscode/settings.json` | 1 KB | 编辑器配置（格式化、缩进） |
| `src/content/.revisions/` | 64 KB | 11 篇文章的历史版本 |

### 5.2 建议迁（有用但不致命）

| 路径 | 体积 | 说明 |
|---|---|---|
| `.data/persist/` | 2.6 MB | 2380 个文件，构成：11 个草稿、3 个会话、7 个版本、1572 条审计日志、787 个限流计数器。**真正不可再生的是那 11 个草稿**；`admin_touch_*` 是限流计数，纯垃圾 |
| `.workbuddy/memory/` | 302 KB | 更早的 agent 工作日志（10 月起） |
| `.workbuddy/design/` | 196 KB | 3 个设计原型 HTML（OOBE 首屏、视觉方向、Windows 复刻） |
| `.workbuddy/local-env.md`、`local-refs.md` | 2 KB | 本机环境与参考项目速记 |
| `.examples/` | 106 KB | 8 个设计对比 HTML，`docs/` 里有引用 |
| `docs/flows/` | 5.2 MB | 4 条流程文档 + 配图（`_images/`），被忽略是因为图大 |
| `docs/metadata/` | 53 KB | 流程图的 JSON 源数据 |
| `docs/index.md`、`docs/todo/` | 33 KB | 文档索引与一份设计长文 |
| `.opencode/skills/material-design-3-ui/` | 269 KB | 自写的 UI 技能包 |
| `.trae/rules/` | 2 KB | 另一个编辑器的规则 |

### 5.3 不必迁（到 Linux 重新生成或本来就没用）

| 路径 | 体积 | 原因 |
|---|---|---|
| `node_modules/` | 数 GB | 含 Windows 专用二进制（`sharp`、`turbo`、`esbuild`），**跨平台必须重装** |
| `node_modules/.vite.bak/` | — | 24 层递归嵌套的垃圾目录（Windows 下已出现「文件名过长」），重装即消失 |
| `.pnpm-store/` | 19 MB | 包存储，与平台绑定；且 `pnpm config get store-dir` 现在是 `undefined`，已不再指向它 |
| `.astro/`、`dist/`、`.turbo/` | — | 构建缓存与产物 |
| `.vercel/` | — | 平台元数据，重新部署时生成 |
| `src/constants/icons.ts` | — | `pnpm icons` 生成（`predev`/`precheck` 会自动跑） |
| `src/constants/admin-config-snapshot.ts` | — | `pnpm snapshot` 生成 |
| `.workbuddy/tmp/`（13 MB）、`.workbuddy/reviews/`（32 MB）、`.workbuddy/exports/`（1.3 MB） | 46 MB | 临时文件、评审产物、技能包 zip |
| `.dsh/*.log` | 500 KB | 历史 `astro check` 输出 |

### 5.4 打包方式：只打「Git 拉不到」的部分

**代码不用打包**——已经推到 `origin/master`，Linux 上 `git clone` 即可，历史和文件全都拿得到。
需要单独搬的只有 §5.1 / §5.2 这 23 项本地文件。

**已经打好的包**：`EverMemory-blog-local-20261212.zip`（**6.13 MB / 1758 个文件**），
放在仓库外面（`E:\` 根目录），内容就是 `migration-files.txt` 的 23 项，已排除
`.data/persist/admin_touch_*`。校验结果：清单 1758 项与包内条目**逐一对上，零缺失零多余**。

**Linux 接收步骤**：

```bash
git clone https://github.com/XingGreen/EverMemory-blog.git
cd EverMemory-blog
# 直接留在 master 即可。打包时 HEAD 是 7408c499，之后只改了文档，
# 代码与这个包无关——包里的文件都是 Git 之外的本地文件。
unzip /path/to/EverMemory-blog-local-20261212.zip -d .
ls -l .key/*.pem                   # 应为 -rw------- （包内已写入 600）
```

**若要自己重新打包**，两个坑都必须避开（都实测踩过）：

1. **不要在中文 Windows 上用 `bsdtar` / `Compress-Archive` 打含中文名的包。**
   两者都把非 ASCII 文件名按本地 ANSI 代码页（GBK）写入，且**不设 UTF-8 标志位**
   （general purpose bit 11）。实测 `bsdtar 3.8.4` 打出的全量包，69 个中文名条目
   解压后全部乱码（`E眉毛.png` → `Eüë.png`）。本包是用 Node 手工写的 ZIP，
   强制设了 bit 11，并写入 Unix 权限位，3 个中文名条目已验证完好。
2. **`--exclude` 必须写在 `-T` 前面**（GNU tar 的选项是位置敏感的）。
   写在 `-T` 之后会静默失效，787 个 `admin_touch_*` 全部进包（条目从 1804 变 2591）。
3. 输出路径用 POSIX 写法（`/tmp/x.zip`）。Git Bash 下 `$TMPDIR` 展开成 `C:\Users\...\Temp`，
   GNU tar 会把 `C:` 当成远程主机，报 `Cannot connect to C: resolve failed`。

**也可以用 rsync 直传**（跨平台最稳，天然保留权限与时间戳）：

```bash
# 在 Linux 目标机上执行，从 Windows 拉
rsync -av --files-from=migration-files.txt \
  --exclude='.data/persist/admin_touch_*' \
  user@windows-host:/path/to/EverMemory-blog/ ./
```

> 包里含**私钥与令牌**。走 U 盘或内网传输，不要过公网网盘。
> 传输后必须确认 `.key/*.pem` 是 `600`——在 Windows 上解包看不出权限差异，只有 Linux 上才生效。

---

## 6. 当前会话状态与导出

### 6.1 会话记录在哪

| 内容 | 路径 | 体积 |
|---|---|---|
| 本会话完整记录（JSONL，逐条消息） | `C:\Users\HRY\.workbuddy-ai\projects\e-EverMemory-blog\6c9bcb9e-729f-4684-8af9-410b50674a9e.jsonl` | 18.2 MB |
| 同目录下的文件回滚记录 | `...\6c9bcb9e-...-file-rollback.ndjson` | 5.9 KB |
| 会话附件目录 | `...\6c9bcb9e-729f-4684-8af9-410b50674a9e\` | — |
| 项目记忆（跨会话） | `E:\EverMemory-blog\.workbuddy-ai\memory\` | 21 KB |
| 用户级长期记忆 | `C:\Users\HRY\.workbuddy-ai\user-01ca4312-...-personal\MEMORY.md` | — |

### 6.2 导出方案

**方案 A（推荐，够用）**：只搬「项目记忆」，不搬原始会话。
`.workbuddy-ai/memory/` 已在必迁清单里；`MEMORY.md` 里是蒸馏过的长期结论。
原始 18 MB JSONL 只是逐字记录，新环境读它成本高、收益低。

**方案 B（要保留完整上下文）**：把整个项目目录一起搬：

```bash
# Windows Git Bash
cp -r "/c/Users/HRY/.workbuddy-ai/projects/e-EverMemory-blog" /path/to/usb/session-archive/
```

到 Linux 后放回 `~/.workbuddy-ai/projects/e-EverMemory-blog/`（目录名必须保持
`e-EverMemory-blog`，它是由项目路径 `E:\EverMemory-blog` 转写来的）。
**注意**：换了工作目录路径后，新会话可能不会自动关联这份旧记录——它更像档案而非活上下文。

**方案 C（只要可读摘要）**：本文件 §2–§4 就是从会话里提炼的「进度 / 决策 / 未完成」，
加上 `todo.md` 台账，已足够让下一个接手者开工，不需要任何原始日志。

---

## 7. 已知风险（迁移时会咬人的）

1. **平台二进制**：`sharp`、`turbo`、`esbuild`、`pagefind` 都是按平台下载的。
   `pnpm-workspace.yaml` 里 `supportedArchitectures.libc` 同时列了 `glibc` 和 `musl`，
   所以 Linux 上 `pnpm install` 会装两套，`node_modules` 会更大，属正常现象。
2. **换行符**：仓库 `.gitattributes` 是 `* text=auto eol=lf`，**已跟踪文件里 0 个 CRLF**，干净。
   但 Windows 全局 `core.autocrlf=true`，Linux 上应设为 `false`（或 `input`），否则新提交会混入 CRLF。
3. **大小写**：Linux 大小写敏感。已实测 28 处图片引用与实际文件名**零处大小写不一致**，这条风险目前为 0；
   但以后新增图片时要注意。
4. **`wmic.exe`**：Windows 上 Astro 的 dev server 端口检测会调 `wmic`（本机被安全策略拦过）。
   Linux 上走 `ps`/`lsof`，不需要处理——但别把「启动失败」误判成代码问题。
5. **私钥权限**：`.pem` 从 Windows 复制过去默认是 `644`，必须 `chmod 600`。
6. **`.env.local` 已是 LF**（实测 0 个 CRLF），不需要 `dos2unix`；若重新在 Windows 编辑过，要重查一次。
7. **`docs/` 里 14 MB 是已跟踪的图**，会随 clone 一起下来，不用单独搬。

---

## 8. 下一步

1. 按 `docs/linux-setup.md` 装环境（Node 22 / pnpm 9.14.4 / 构建工具）。
2. `pnpm install` → `pnpm dev`，跑 `docs/linux-setup.md` §9 的验证清单。
3. 打开 `todo.md`，从 `B8 后台手机 UI 全面适配` 或 `§U2 1 图床路径改造` 里挑一条开工。
