# 后台手机 UI 摸底清单（2026-12-26）

> 对应 `todo.md` §U12 九 / §P B8「后台手机 UI 全面适配」的前置摸底。
> **本阶段只实测、列清单，不改任何代码**（`todo.md` 原文：「逐页实测 390 / 375 宽度后再列具体缺陷，不要凭印象改」）。

## 1. 方法与口径

- 工具：`agent-browser` 0.45.1 + Chromium，dev server `http://localhost:4321/`。
- 视口：`390×844` 与 `375×844`（iPhone 14 / SE 主流宽度），亮色主题、已登录态。
- 每页测量四项（对应 `todo.md` 方法原文）：
  1. **横向溢出**：`docW = document.documentElement.scrollWidth`，`docW > vw` 即溢出；并扫描所有可见且位于视口内的元素 `getBoundingClientRect().right > vw + 1`（排除横向滚动容器内部与关闭态抽屉侧栏）。
  2. **元素被挤到 <120px**：扫描窄元素，并额外检测 `scrollWidth > clientWidth`（非有意 `ellipsis` / 滚动容器）判断内容是否真的显示不全。
  3. **触控目标 <44px**：扫描 `button, a, [role=button], input, select, summary`；**按「有效热区」判定**——把 `::before` / `::after` 的 `inset` 外扩与 `@media (max-width:640px),(pointer:coarse)` 的 `min-height:44px` 计入，避免把「视觉小但热区已补」的控件误报为缺陷。视觉隐藏的原生 checkbox（1×1，由 label 承载热区）不计。
  4. **仅靠 hover 可见**：扫描 `[class*=action|btn|menu|tool]` 中 `opacity:0` / `visibility:hidden` 的元素。
- 测量脚本（临时，非项目源码）：`/tmp/mobile-audit.js`（v1 全量）、`/tmp/mobile-audit-v2.js`（含伪元素热区计算）、`/tmp/mobile-clip.js`（文本截断）。

### 覆盖范围

| 类别 | 页面 / 状态 |
| --- | --- |
| 主后台页（12 页 × 2 宽度） | `/admin/`、`/admin/posts/`、`/admin/categories-and-tags/`、`/admin/settings/site/`、`/admin/env/`、`/admin/links/`、`/admin/sessions/`、`/admin/gallery/`、`/admin/media/`、`/admin/apps/`、`/admin/announcement/`、`/admin/sync/` |
| 设置页其它配置壳（× 2 宽度） | `/admin/settings/profile/`、`wallpaper/`、`admin/`、`effects/` |
| 历史版本页（× 2 宽度） | `/admin/posts/edit/demo/history/`（自动落到具体 revision） |
| 登录页（× 2 宽度） | `/login/`（清 cookie 后实测） |
| 交互态（375） | 侧栏抽屉展开态、媒体库「清单」模式、友链「新增友链」弹窗、分类标签「重命名」弹窗 |
| 未覆盖 | `/setup/` OOBE 引导：非 bootstrap 模式下自动重定向到 `/login/`，本机无法进入；文章编辑器分屏预览/抽屉态属 `d7b491c3` 已修范围，本轮未重复遍历 |

## 2. 总体结论

| 检查项 | 结果 |
| --- | --- |
| 页面级横向溢出 | **0 / 32 页次**（所有页面 `docW === vw`，无溢出元素） |
| 内容被挤到 <120px 导致显示不全 | **0**（<120px 元素均为短文本标签 / 紧凑按钮，属预期；仅 6 处容器内部 3–14px 轻微裁剪，被父级吸收、未溢出视口） |
| 仅靠 hover 可见的内容 | **0** |
| 触控热区 <44px（有效热区口径） | **18 类真实缺陷**；另有 3 类已通过伪元素补偿达标 |

**核心判断**：`d7b491c3` 已解决窄屏侧栏 `fixed` 导致内容只剩 52px 的根因，且已在多个组件里补了触屏热区。当前后台手机端**没有布局崩坏或横向滚动**，剩余问题集中在**触控热区不达标（<44px）与补偿不统一**，属于「可点但偏小、易误触」的体验问题，而非功能性阻断。

### 系统性根因

后台根字号为 `14px`（`html { font-size: 14px }`），所有 `rem` 尺寸随之缩水：
- `.ui-input` 的 `2.625rem` = **36.75px**（设计意图 42px，按 16px 根字号计），影响全后台所有输入框；
- `.switch` 的 `1.375rem` = **19.25px**（`ConfigEditor` 已用伪元素补到 45×45）；
- `.ui-btn` 常态约 39px。

`ConfigEditor.svelte`、`AdminDashboard.svelte`、`PostList.svelte`、`TaxonomyManager.svelte`、`LinksPage.svelte`、`FieldHint.svelte`、`FaviconEditor.svelte` 等已各自加 `@media (max-width:640px),(pointer:coarse)` 或伪元素外扩，但**口径不统一**，仍遗留下表缺陷。

## 3. 真实缺陷清单（有效热区 <44px）

按高度严重度分三档；「视觉 / 有效」为 `宽×高` 实测像素。

### P1 · 明显偏小（有效高度 ≤32px，最易误触）

| # | 组件 / 类名 | 视觉 / 有效 | 出现页面 | 源文件 | 复现 |
| --- | --- | --- | --- | --- | --- |
| 1 | `button.rail-btn.svelte-1nj3qcq` | 32–43 × **20** | 文章管理 | `PostList.svelte` | 列表上方筛选「全部 / 已发布 / 草稿 / 未同步」 |
| 2 | `button.footer-reset.svelte-1nj3qcq` | 61 × **21** | 文章管理 | `PostList.svelte` | 列表底部「同步文章」 |
| 3 | `button.link.svelte-vc1gb1` | 21 × 24 | 环境变量 | `secrets/SecretFields.svelte` | 已配置密钥行的「查看 / 编辑 / 轮换」文字钮 |
| 4 | `button.link.svelte-8n9gwz` | 32 × 24 | 环境变量 | `SecretManager.svelte` | 顶栏提示条「知道了」 |
| 5 | `input.ui-search-input.svelte-1nj3qcq` | 192 × **24** | 文章管理 | `PostList.svelte` | 搜索文章输入框 |
| 6 | `input.svelte-1wg1fei` | 82–271 × **24** | 分类与标签管理 | `TaxonomyManager.svelte` | 分类/标签搜索框（弹窗内同样） |
| 7 | `input.svelte-7pat3a` | 266–281 × **24** | 设置页全部配置壳（site / profile / wallpaper / admin / effects …） | `SettingsWorkspace.svelte` | 左侧 rail「搜索设置项」 |
| 8 | `button.page-tab.svelte-8h04sq` | 64 × **27** | 友链管理 | `LinksPage.svelte` | 「友链列表 / 页面设置」页签 |
| 9 | `button.section-chip.svelte-7pat3a` | 72 × **27** | 设置页（profile / effects） | `SettingsWorkspace.svelte` | 内容区「基础信息 / 社交链接 / 显示选项 / 粒子参数」胶囊 |
| 10 | `button.secrets-nav-item.svelte-8n9gwz` | 86–98 × **32** | 环境变量 | `SecretManager.svelte` | 「仓库写入 / 后台登录 / 人机验证」分类导航 |

### P2 · 明显低于下限（有效高度 33–40px）

| # | 组件 / 类名 | 视觉 / 有效 | 出现页面 | 源文件 | 复现 |
| --- | --- | --- | --- | --- | --- |
| 11 | `input.ui-input.mono` | 299–314 × **37** | 环境变量 | `ui-base.css` + `SecretManager.svelte` | 仓库地址 / App ID / Installation ID 等输入框；代表全后台 `.ui-input` 36.75px 问题 |
| 12 | `button.svelte-lt1m7l` / `.selected` | 75 × **39** | 媒体库（网格 / 清单） | `MediaLibrary.svelte` | 「网格 / 清单」视图切换 |
| 13 | `button.group\/yr.flex` | 326–341 × **39** | 历史版本 | `PostHistoryPage.svelte` | 「2026 · 1 条版本记录」年份分组折叠钮 |
| 14 | `button.topbar-sync.svelte-1yrkgbb` | 32×32 / 有效 **40×40** | 文章管理 | `AdminDashboard.svelte` | 顶栏「同步文章」图标钮（伪元素已补 8px，仍差 4px） |

### P3 · 接近下限（有效高度 41–43px，仅差 1–3px）

| # | 组件 / 类名 | 视觉 / 有效 | 出现页面 | 源文件 | 复现 |
| --- | --- | --- | --- | --- | --- |
| 15 | `button.welcome-btn.primary` | 305–320 × **41** | 首页 | `AdminDashboard.svelte` | 「新建文章」主按钮 |
| 16 | `input.svelte-1cazuih` | 305–320 × **41** | 登录页 | `src/pages/login/index.astro` 对应组件 | 应急令牌输入框 |
| 17 | `button.expand-animation.rounded-lg` | 73 × **35** | 登录页 | 同上 | 「返回」按钮 |
| 18 | `select.taxonomy-sort-trigger.svelte-1wg1fei` / `a.post-list-title-link.svelte-1wg1fei` | 117×**42** / 103–117×**43** | 分类与标签管理 | `TaxonomyManager.svelte` | 排序下拉、文章标题链接 |

> 登录页另有 `button.theme-toggle.-mr-1.5` 32×32（暗色切换）同属 P2，因属前台风格登录页、与后台主体不同源，单列于此。

## 4. 已做触屏补偿（不计缺陷）

| 组件 / 类名 | 视觉 | 有效热区 | 补偿方式 |
| --- | --- | --- | --- |
| `button.icon-action.download` | 32×32 | **44×44** | `PostList.svelte` 伪元素 `inset:-6px` |
| `button.switch.svelte-du197h` | 33×19 | **45×45** | `ConfigEditor.svelte` `@media` 下 `::after inset:-13px -6px` |
| `button.topbar-help-btn.svelte-1yrkgbb` | 28×28 | **44×44** | `AdminDashboard.svelte` `::after inset:-8px` |

## 5. 其它观察

- **轻微容器内部裁剪**（非页面溢出，优先级低）：`/admin/` `dashboard-grid` 355/347、`/admin/posts/` `md3-list-container` 361/347、`/admin/categories-and-tags/` `taxonomy-browser` 309/306、`/admin/env/` `secrets-page` 与 `foot-row` 309/306。均为 3–14px 内差，父级已裁剪，视觉上未溢出视口；如追求像素级严谨可一并核查 padding。
- **侧栏抽屉展开态**：14 个 `nav-item` 视觉高 40px（<44px），在抽屉打开时真实可见可达；同属 P2/P3 触控热区问题，建议与统一热区方案一并处理。
- **弹窗态**：友链「新增友链」、分类标签「重命名」弹窗在 375 下均无横向溢出；弹窗内输入框同为 `.ui-input` 36.75px（见 P1/P2 #11）。
- **媒体库网格 / 清单两态**：均无溢出；清单模式 0 个小热区，网格模式仅「网格 / 清单」切换按钮 39px（#12）。

## 6. 整改建议（待 owner 裁决，本轮不执行）

1. **统一触屏热区基座**：把「根字号 14px 下 `rem` 缩水」作为根因处理——在主后台 `@media (max-width:640px),(pointer:coarse)` 下统一给交互控件补到 ≥44px（输入框 `.ui-input` 抬到 44px、rail 筛选 / chip / tab / 搜索框 / 文字钮 / 导航项补热区），替代当前各组件零散的伪元素写法。
2. **按 `AGENTS.md` 先调研再动控件**：动控件前先调研 2–3 个主流后台（参考项目 `flare-stack-blog` 优先）的移动端触控与导航做法，再定方案。
3. **优先级**：先 P1（10 类，20–32px 高，误触风险最高）→ P2（4 类）→ P3（4 类）+ 侧栏抽屉 14 项。
4. **回归口径**：整改后复跑 `/tmp/mobile-audit-v2.js` 与 `/tmp/mobile-clip.js`，目标「真实缺陷 0、横向溢出 0、无 hover 依赖」。
