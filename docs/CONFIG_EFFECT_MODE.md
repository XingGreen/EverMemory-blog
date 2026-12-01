# 配置生效方式分级

> owner 指令（2026-12-01）：**高频配置走实时更新，低频配置继续用重建方式**，
> 等以后有更好的办法再说。本文把这个划分写死，避免以后每次改配置都要重新讨论一遍。

## 为什么分两级

后台改配置有两种落盘方式，前台读到它的时机完全不同：

| 方式 | 写入位置 | 生效时机 |
| :--- | :--- | :--- |
| **实时（runtime）** | 覆盖层 `runtime-config:<key>`（KV 或本地文件） | 前端加载后拉取覆盖层并合并，**刷新即变** |
| **重建（source）** | 改 `src/config/*.ts` 源码 | 必须重新构建站点，产物里的值才会更新 |

实时路线的代价是：每个要支持的配置项都得在前台手写一段"拉取—合并—重渲染"的逻辑，
并且这段逻辑跑在浏览器里。低频配置为它付出这些代价并不划算——**改一次等一次部署，
比多维护一套运行时合并代码便宜**。

## 分级结果

### 实时（3 项，已实现）

| 配置项 | 前台消费点 | 判断依据 |
| :--- | :--- | :--- |
| `announcement` | `src/components/widget/Announcement.astro` | 全站小部件，每页出现；临时公告需要马上可见 |
| `friends` | `src/pages/friends.astro` | 友链增删频繁，且改完要立刻能验证链接 |
| `app` | `src/pages/app/index.astro` | 推荐列表经常调整，内容型而非结构型 |

这三项的共同点：**内容型配置、改得勤、改了要立刻验证**，且都有独立页面或部件承接重渲染。

### 重建（21 项，保持现状）

`site` `profile` `navbar` `footer` `footer-html` `music` `comment` `font` `wallpaper`
`analytics` `gallery` `sponsor` `license` `cover-image` `effects` `plantuml` `code-theme`
`pio-spine` `pio-live2d` `sidebar` `admin`

共同点：**结构型配置、改得少、牵涉面广**。例如 `site` 被 7 个文件编译期直接引用、
`profile` 被 5 个，把任何一个改成实时，都要改这些引用点的消费方式。

## 界面上的责任

`SettingsEditor` 会按 `CONFIG_ITEMS[].runtime` 自动显示对应提示，不需要逐页配置：

- 实时项：「保存后立即生效，无需重新构建」
- 重建项：「保存会改源码，需要重新构建站点后才在前台生效」

**这条提示是分级的可见结果**。用户看到"保存成功"却在前台看不到变化，是这个项目
历史上最容易被误解的地方——提示的作用就是让"保存成功 ≠ 前台已变"这件事当场说清。

## 把一个配置项从「重建」升到「实时」要做什么

不是把 `runtime: true` 加上就完事，那样只会让后台显示"即时生效"而前台根本没读。三件事缺一不可：

1. `admin-settings.ts` 里给该项加 `runtime: true`
2. `RUNTIME_CONFIG_KEYS` 会自动收录（它由 `CONFIG_ITEMS.filter(item => item.runtime)` 派生）
3. **在前台消费点手写运行时合并逻辑**：加载后 `fetch("/api/runtime-config/")`，
   取对应 key 的覆盖值，用 DOM 更新替换掉构建期的默认值

第 3 步是真正的成本，也是这条分级的理由。第 3 步没做，前两步等于假象。

## 相关文件

- `src/utils/admin-settings.ts` — `CONFIG_ITEMS` 与 `runtime` 标记、`RUNTIME_CONFIG_KEYS`
- `src/utils/runtime-config.ts` — 覆盖层读写（`getRuntimeConfig` / `setRuntimeConfig`）
- `src/pages/api/runtime-config.ts` — 公开只读端点，返回全部覆盖层
- `src/components/admin/SettingsEditor.svelte` — 按 `runtime` 显示生效方式提示
- `docs/ADMIN_MANUAL.md` — 面向使用者的说明
