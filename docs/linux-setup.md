# Linux 环境重建指南

> 目标：把 `E:\EverMemory-blog` 搬到 Linux 后，从零把开发环境跑起来。
> 本文是可复用的重建步骤；迁移当次的状态摘要与文件清单属于本地过程记录，
> 不进版本库（`handoff.md`、`migration-files.txt`）。架构背景见 `HANDOVER.md`。
> 文中命令按执行环境标注：**[Linux]** / **[Win]**。带 ⚠️ 的是高风险操作。

---

## 1. 目标环境要求

| 项 | 要求 | 本机（Windows）实测值 |
|---|---|---|
| 架构 | `x86_64` 或 `aarch64` 均可 | x86_64 |
| libc | glibc 或 musl 都行（`pnpm-workspace.yaml` 已同时声明） | — |
| Node | **22.12.0 以上**（`astro@7.0.2` 的 `engines` 硬要求 `>=22.12.0`，Node 20 装不上） | v22.23.4 |
| pnpm | **9.14.4**（`package.json` 的 `packageManager` 锁定，`preinstall` 会拒绝 npm/yarn） | 9.14.4 |
| Git | ≥ 2.30 | — |
| 磁盘 | ≥ 3 GB（`node_modules` 因双 libc 声明会偏大） | — |

---

## 2. 系统依赖

**[Linux] Debian / Ubuntu**

```bash
sudo apt update
sudo apt install -y git curl ca-certificates build-essential python3 unzip
```

**[Linux] Fedora / RHEL**

```bash
sudo dnf install -y git curl ca-certificates gcc-c++ make python3 unzip
```

**[Linux] Arch**

```bash
sudo pacman -S --needed git curl base-devel python unzip
```

**为什么需要这些**

| 包 | 用途 |
|---|---|
| `build-essential` / `base-devel` | 极少数包没有预编译产物时现场编译 |
| `python3` | `node-gyp` 依赖 |
| `unzip` | `pagefind` 等工具解包 |
| `ca-certificates` | 从 GitHub 拉依赖与 `pagefind` 二进制 |

> **不需要**单独装 `libvips`——`sharp` 自带预编译二进制。
> **不需要**单独装 Chrome——只有 `scripts/probe-*.mjs` 这些调试探针要它，且可通过 `CHROME_PATH` 指定。

**[Win]** 系统依赖不用管（Git for Windows 自带 bash 与 curl），只要装好 Node 与 pnpm：

```bash
# [Win] PowerShell
winget install OpenJS.NodeJS.LTS
corepack enable
```

---

## 3. 获取代码

**[Linux]**

```bash
git clone https://github.com/XingGreen/EverMemory-blog.git
cd EverMemory-blog

# 若迁移包是从某个特定提交打的，对齐到同一提交
git log --oneline -1          # 应为 545070da 或更新
```

然后把迁移包（打包时由 `migration-files.txt` 列出的本地文件清单生成）解到仓库根目录
（会覆盖出 `.env.local`、`.key/`、`.data/`、`todo.md` 等不在 Git 里的文件）。

**换行符配置**（重要）：

```bash
# [Linux] 关掉自动转换，避免把 CRLF 带进提交
git config core.autocrlf false
git config core.eol lf
```

仓库自带 `.gitattributes`：

```
* text=auto eol=lf
*.bat text eol=crlf
```

意思是「工作区一律 LF，只有 `.bat` 保持 CRLF」。**别删这两行**，它保证 Windows 和 Linux
两边 checkout 出来的文本一致。实测已跟踪文件里 **0 个 CRLF**，基线是干净的。

---

## 4. 安装依赖

**[Linux]**

```bash
corepack enable
corepack prepare pnpm@9.14.4 --activate
pnpm -v                        # 必须输出 9.14.4

pnpm install
```

**注意事项**

1. **不要复用 Windows 的 `node_modules`**。`sharp`、`turbo`、`esbuild`、`pagefind` 都按平台下载二进制，
   混用会报 `Exec format error` 或 `invalid ELF header`。所以 `node_modules` 从不进迁移包。
2. `pnpm-workspace.yaml` 里声明了 `supportedArchitectures.libc: [glibc, musl]`，
   所以两套 Linux 二进制都会装，`node_modules` 比预期大，属正常。
3. 仓库根目录有个旧的 `.pnpm-store/`（19 MB），**不要复制**。`pnpm config get store-dir` 现在是
   `undefined`，pnpm 用默认的全局 store（`~/.local/share/pnpm/store`）。
4. `preinstall` 脚本是 `npx only-allow pnpm`，用 npm/yarn 装会直接失败——这是有意的。
5. 若 `node_modules` 里有 `.vite.bak` 这种递归垃圾目录（Windows 遗留），重新安装会自然清掉；
   手动删时用 `rm -rf node_modules` 即可。

---

## 5. 环境变量

模板在 `.env.example`（已跟踪，可直接读，共 15 个键），真实值在 `.env.local`（未跟踪，随迁移包过来）。

**[Linux]**

```bash
cp .env.example .env.local      # 仅当没有迁移包时
chmod 600 .env.local
```

必填项（缺失时的表现写在第 3 列）：

| 变量 | 说明 | 缺失后果 |
|---|---|---|
| `AUTH_PROVIDER` | 当前为 `github` | 后台登录不可用 |
| `STORAGE_PROVIDER` | 当前为 `github` | 写文章/推送/改配置会提示「请配置 GitHub App 凭证」 |
| `GITHUB_APP_ID` | GitHub App ID（纯数字） | 同上 |
| `GITHUB_OWNER` / `GITHUB_REPO` / `GITHUB_BRANCH` | 仓库定位，分支是 `master` | 同上 |
| `GITHUB_INSTALLATION_ID` | 安装 ID（纯数字） | 同上 |
| `GITHUB_PRIVATE_KEY` **或** `GITHUB_PRIVATE_KEY_PATH` | 二选一，优先前者（Base64） | 同上 |
| `ADMIN_BREAKGLASS_TOKEN` | 应急登录令牌，**调试探针也用它** | 无法用令牌登录；`scripts/probe-*.mjs` 全部失效 |

**换环境后要重新确认的第三方服务**

| 服务 | 要做什么 |
|---|---|
| **GitHub App** | 私钥路径若改（`.key/` 文件名不变就不用动）；确认 App 仍安装在该仓库上。**回调地址**若绑定域名，自托管后需在 App 设置里改成新域名 |
| **GitHub OAuth** | `AUTH_PROVIDER=github` 时，OAuth App 的 callback URL 必须与新访问地址一致，否则登录回调 404 |
| **Cloudflare / Vercel** | 只在用对应平台时需要 `CF_WORKERS` / `VERCEL`；Linux 自托管**两个都不设**，走 `node` 适配器 |
| **评论系统 / 统计 / 图床等外链服务** | 键名在 `src/config/` 里，换域名后检查各服务的「允许来源」白名单 |

> 自托管时若用域名 + 反代，记得把 `siteConfig.site_url` 改成新域名（`src/config/siteConfig.ts`），
> 它决定 RSS、sitemap 与绝对链接。

---

## 6. 私钥、数据与权限

**[Linux]**

```bash
# 私钥必须收紧权限（Windows 复制过来默认 644）
chmod 700 .key
chmod 600 .key/*.pem
ls -l .key          # 期望 -rw------- 

# 本地持久化数据（草稿、会话、审计）
chmod -R u+rwX .data
```

**`.data/persist/` 说明**（文件后端，无需数据库）

| 前缀 | 数量 | 含义 | 可否丢弃 |
|---|---|---|---|
| `admin_draft%3A*` | 11 | 后台未保存草稿 | **不可**，唯一副本 |
| `rev*` | 7 | 版本快照 | 建议留 |
| `audit%3A*` | 1572 | 审计日志 | 可丢（会重新累积） |
| `admin_sess%3A*` | 3 | 登录会话 | 可丢（换环境本来就要重登） |
| `admin_touch_*` | 787 | 限流计数器 | 可丢 |

文件名里的 `%3A` 是 URL 编码的冒号——Linux 文件名不允许冒号，**这个编码是必须的，别改名**。

> 若以后改用 SQL 后端：`migrations/0001_app_store.sql` 是通用建表语句
> （只用 `TEXT`/`INTEGER`，D1 / Postgres / MySQL 都能跑），清理策略写在文件尾部注释里。

---

## 7. 启动与构建

### 7.1 开发

**[Linux]**

```bash
pnpm dev
```

`pnpm dev` 会并行起两个进程（`scripts/dev.mjs`，跨平台，无 shell 拼接）：

1. `scripts/generate-icons.js --watch` —— 监听 `src/` 重新生成图标表
2. `astro dev` —— 开发服务器，默认 `http://localhost:4321`

**只起 Astro、不要图标监听**：`pnpm start`。

> ⚠️ **端口只绑 IPv6 的坑（本机实测）**：dev server 监听的是 `[::1]:4321`，
> 用 `curl http://127.0.0.1:4321` 会连不上，而 `curl http://localhost:4321` 正常。
> 需要 IPv4 或局域网访问时加 `--host 0.0.0.0`：
> `node ./node_modules/astro/bin/astro.mjs dev --host 0.0.0.0`

### 7.2 构建

**[Linux]**

```bash
pnpm build
```

依次跑：`icons` → `lqips`（生成低质量占位图）→ `github-cards` → `snapshot` →
`astro-build` → `subset-fonts`（字体子集化）→ `pagefind`（站内搜索索引）。
首次构建约数分钟，`pagefind` 会联网下载平台二进制。

### 7.3 自托管（Linux 服务器）

不设 `CF_WORKERS` / `VERCEL` 时，适配器是 `@astrojs/node` 的 standalone 模式：

```bash
pnpm build
HOST=0.0.0.0 PORT=4321 node ./dist/server/entry.mjs
```

systemd 单元示例（`/etc/systemd/system/evermemory.service`）：

```ini
[Unit]
Description=EverMemory Blog
After=network.target

[Service]
Type=simple
User=www-data
WorkingDirectory=/srv/EverMemory-blog
Environment=HOST=0.0.0.0
Environment=PORT=4321
Environment=NODE_ENV=production
ExecStart=/usr/bin/node ./dist/server/entry.mjs
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

⚠️ 用 `www-data` 跑时，`.data/` 与 `.key/` 必须对该用户可读写：`chown -R www-data:www-data .data .key`。
`.key` 权限保持 `700/600`，不要为了省事改成 `777`。

### 7.4 部署到云平台

```bash
# Cloudflare Workers/Pages
CF_WORKERS=1 pnpm build

# Vercel
VERCEL=1 pnpm build
```

平台配置文件：`wrangler.jsonc`、`vercel.json`（都已跟踪）。

---

## 8. 测试与检查

**[Linux]**

```bash
pnpm test:run                  # Vitest，期望 288 个用例全过
npx biome check src            # lint + 格式
pnpm type-check                # tsc --noEmit --isolatedDeclarations
```

> ⚠️ **`pnpm check`（`astro check`）要小心**：它会起第二个 Vite 并试图清
> `node_modules/.vite/deps`，在有 dev server 运行时会让服务重新优化、甚至互相锁住。
> 项目约定是**平时只用 `biome check` + dev 编译报错**，`astro check` 只在收尾时跑。
> 详见 `.workbuddy-ai/memory/MEMORY.md`。

---

## 9. 迁移后验证清单

按顺序跑，每步都有明确判据。

| # | 检查 | 命令 | 期望 |
|---|---|---|---|
| 1 | Node / pnpm 版本 | `node -v && pnpm -v` | `v22.x` / `9.14.4` |
| 2 | 依赖装齐 | `pnpm install` | 退出码 0，无 `ELIFECYCLE` |
| 3 | 图标表可重建 | `pnpm icons` | 输出图标数量，`src/constants/icons.ts` 被写入 |
| 4 | 开发服务器 | `pnpm dev` | `curl -s -o /dev/null -w '%{http_code}' http://localhost:4321/` → `200` |
| 5 | 前台页面 | 浏览器打开 `/` 与任一 `/posts/<slug>/` | 样式、配图、代码高亮正常 |
| 6 | 配图（大小写） | 打开有图的文章 | 图片全部加载，无 404（Linux 大小写敏感） |
| 7 | 后台登录 | `/admin/` → 用 `ADMIN_BREAKGLASS_TOKEN` 登录 | 进入后台，侧栏完整 |
| 8 | 存储链路 | 后台打开一篇文章 → 改一个字 → 保存 | 保存成功；GitHub 上有新提交 |
| 9 | 本地数据 | `ls .data/persist \| head` | 草稿仍在（`admin_draft%3A*` 计数与迁移前一致） |
| 10 | 私钥权限 | `stat -c '%a %n' .key/*.pem` | `600` |
| 11 | 换行符 | `git ls-files --eol \| grep -c 'i/crlf'` | `0` |
| 12 | 工作区干净度 | `git status --short` | 只剩迁移带来的本地配置改动，没有多余未跟踪文件 |
| 13 | 测试 | `pnpm test:run` | 288 passed |
| 14 | 构建 | `pnpm build` | 生成 `dist/server/entry.mjs` |
| 15 | 生产启动 | `node ./dist/server/entry.mjs` | 监听 4321，页面与后台可用 |
| 16 | AI 上下文可读 | `cat .workbuddy-ai/memory/MEMORY.md` | 内容完整，中文不乱码 |
| 17 | 台账可读 | `head -20 todo.md` | 中文正常，条目结构完整 |
| 18 | 调试探针 | `node scripts/probe-editor-width.mjs` | 若装了 Chrome：7 项判据全通过；未装则设 `CHROME_PATH` |

---

## 10. 常见故障

| 现象 | 原因 | 处理 |
|---|---|---|
| `Exec format error` / `invalid ELF header` | 复用了 Windows 的 `node_modules` | `rm -rf node_modules && pnpm install` |
| `pnpm install` 报 `only-allow` 失败 | 用了 npm/yarn | 改用 `pnpm` |
| `curl 127.0.0.1:4321` 连不上 | dev server 只绑 `[::1]` | 用 `localhost`，或加 `--host 0.0.0.0` |
| `Icon not found` | 图标表没重建 | `pnpm icons`（`pnpm dev` 会自动跑） |
| 后台能登录但保存失败 | GitHub App 凭证缺失或私钥权限不对 | 查 `.env.local`、`chmod 600 .key/*.pem` |
| 中文显示成方框/宋体 | 系统缺中文字体 | `sudo apt install fonts-noto-cjk` |
| 文件名含 `:` 无法创建 | 迁移包里的文件名被还原成冒号 | `.data/persist` 里的 `%3A` 是编码后的冒号，**保持原样** |
| `astro check` 卡住或 dev 服务重新优化 | 两者抢 `node_modules/.vite/deps` | 先停 dev，再跑 check |
| 中文文件名乱码 | 解包时 locale 不是 UTF-8 | `export LANG=zh_CN.UTF-8`（或 `en_US.UTF-8`）后重新解包 |
