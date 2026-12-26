# 站点标题字段分散问题：评估与优化方案

> 评估时间：2026-12-26。状态：owner 选 A，已于 2026-12-26 实施，见文末 §5。关联：`src/config/siteConfig.ts`、`src/layouts/Layout.astro`、`src/components/layout/Navbar.astro`、`src/components/setup/SetupPage.svelte`、`src/components/admin/settingsSchema.ts`。

## 1. 现状盘点

站点「名字」目前由两个独立字段保存，默认值相同，但在设置页里分处两个页签：

| 字段 | 配置位置 | 设置页位置 | 标签 | 默认值 | 实际消费点 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `siteConfig.title` | `siteConfig.ts:9` | 网站配置 → **基础信息**（第 1 项） | 站点标题 | `EverMemory's Blog` | 浏览器标签页 `<title>`（`Layout.astro:88,92`）、`og:site_name`（`:166`）、JSON-LD（`schema-utils.ts:131,184`）、RSS / Atom / llms.txt / OG 图、评论系统 `site`、后台遮罩与侧栏 `siteName`、Logo `alt` 兜底、文章页 `siteTitle` |
| `siteConfig.navbar.title` | `siteConfig.ts:108` | 网站配置 → **导航栏**（navbar 对象内） | 导航栏标题 | `EverMemory's Blog` | 仅 `Navbar.astro:43` 一行：`const navbarTitle = siteConfig.navbar.title \|\| siteConfig.title`，渲染于 `Navbar.astro:140` |
| `siteConfig.subtitle` | `siteConfig.ts:11` | 网站配置 → **基础信息**（第 2 项） | 副标题 | `demo` | 首页 `<title>` 后缀（`title - subtitle`，`Layout.astro:90-92`）、RSS description 兜底、Atom subtitle |

分组依据：`settingsSchema.ts` 中 `SETTINGS_SECTIONS.site` 的 `basics` 段包含 `title / subtitle / ...`，`navbar` 段以 `navbar` 整对象成组，因此 `navbar.title` 落在另一个页签。

## 2. 问题

1. **语义重复、默认值复制而非引用**：两个字段都表示「站点叫什么」，默认都写成 `EverMemory's Blog`。看起来是一处配置，实际是两份独立字符串。
2. **回退逻辑形同虚设**：`navbar.title || site.title` 只有在 `navbar.title` 为空时才生效；而默认配置、模板初始化都写入非空值，所以回退几乎永不触发。用户只改「站点标题」后，导航栏仍显示旧名，且没有任何提示。
3. **真实触发路径（非假设）**：OOBE 安装引导 `SetupPage.svelte:368` 只提交 `title / subtitle / description` 三个字段，不写 `navbar.title`。新用户把站名改成自己的博客名后，浏览器标签页、分享卡片、RSS 都是新名，导航栏仍是模板默认名——首屏就出现品牌不一致。
4. **设置项分散在两个页签**：改全站名字需要记得去「基础信息」和「导航栏」各改一次；搜索能找到，但用户不会主动搜。设置页也没有任何预览能暴露不一致。
5. **命名歧义**：`navbar.title` 与 `title` 标签只差前缀；`siteConfig.subtitle`（首页标题后缀）又容易和壁纸配置里的 `homeText.subtitle`（首页横幅副文案）混为一谈。

## 3. 方案对比

### A. 单一来源 + 可选覆盖（推荐）

`siteConfig.title` 作为全站品牌名唯一来源；`navbar.title` 降级为**可选的显示覆盖**，默认空字符串表示跟随站点标题。

- 配置：`navbar.title` 默认值改为 `""`，注释写明「留空跟随站点标题」。
- 读取：`Navbar.astro` 现有 `navbar.title || site.title` 保持不变；旧配置若 `navbar.title === site.title` 视为未覆盖（读取时归一即可），若不同则保留为覆盖，不丢用户数据。
- 设置页：
  - 「基础信息」的「站点标题」说明改为「用于浏览器标签页、导航栏、RSS 与分享卡片」。
  - 「导航栏」页签的「导航栏标题」保持一个常驻输入框，placeholder 显示当前站点标题；留空即跟随，填写即覆盖（见 §5 的 owner 后续裁决：不设「启用 / 使用不同名称」按钮）。
  - 覆盖值非空且与站点标题不同时，在该项下显示提示并提供「跟随站点标题」按钮（单字段重置的现成模式）。
  - 搜索「导航栏标题」命中该字段。
- 成本：配置默认值、类型注释、设置页一个折叠项 + 少量文案；`Navbar.astro` 不用改。
- 优点：改一次全生效；仍保留「导航栏用短名」的自由度；旧配置可迁移、不丢数据。
- 缺点：常驻一个输入框；字段描述已说明「留空跟随、填写即覆盖」，无需额外启用按钮。

### B. 直接删除 `navbar.title`

导航栏只读 `siteConfig.title`。

- 改动最小、最不可能误解，符合「个人博客品牌名只有一个」的直觉。
- 代价：失去导航栏短名能力；已有自定义 `navbar.title` 的配置会被忽略，需要迁移说明或一次性并入 `title`。
- 若确认无人使用短名，A 落地后可再收敛为 B（删掉覆盖开关即可）。

### C. 引入品牌实体 `brand: { name, shortName }`

全站统一引用 `brand.name / brand.shortName`，`title` 与 `navbar.title` 都退场。

- 概念最干净，但要改全站所有 `siteConfig.title` 消费点、配置结构、i18n 与旧值迁移，改动面远大于收益；个人博客场景不必要。

### D. 保留双字段，只加提示

在「站点标题」下加一行「导航栏标题在『导航栏』页签设置」，不一致时显示横幅。

- 成本最低，但不解决「两份数据」的根因，用户仍需改两处；属于补丁而非修复。

## 4. 推荐

**采用 A**，若 owner 确认不需要导航栏短名，可在 A 的基础上直接收敛为 B。

理由：满足「改一次全生效」的核心诉求；保留覆盖能力；迁移不丢数据；改动集中在 `siteConfig.ts` 默认值、设置页单个输入框与文案，`Navbar.astro` 的兜底逻辑已经存在，无需重写。

### 落地清单（实施时）

1. `src/config/siteConfig.ts`：`navbar.title` 改为 `""`，注释注明跟随规则；`siteConfig.title` 注释补充「全站品牌名」。
2. `i18nKey.ts` / 六语言文件：新增字段标签、输入框 aria-label、差异提示与「跟随站点标题」文案（`tests/i18n-keys.test.ts` 会校验）。
3. 设置页：`navbar.title` 渲染为常驻输入框（placeholder 为站点标题），保留搜索命中与脏清单跳转。
4. 迁移归一：读取旧配置时若 `navbar.title === title` 则视为空（未覆盖）；不相等保留。
5. 测试：补一条「navbar.title 为空时回退 site.title」与「读取归一」的单元测试；OOBE 无需改（只写 `title` 即可让导航栏跟随）。

### 验收

- 只改「站点标题」，浏览器标签页、导航栏、RSS/OG、后台侧栏同步变化，无需再进「导航栏」页签。
- 填写覆盖值后导航栏显示覆盖值，标签页仍用站点标题；清空后恢复跟随。
- 搜索「导航栏标题」能命中并展开；未开启覆盖时不出现空输入框。
- 旧配置 `navbar.title` 与 `title` 相同 → 归一为跟随；不同 → 保留覆盖并提示。

## 5. 实施结果（方案 A，2026-12-26）

- `siteConfig.ts`：`title` 注释改为「全站品牌名，用于浏览器标签页、导航栏、RSS 与分享卡片」；`navbar.title` 默认改为 `""`，注释注明留空跟随。
- `src/utils/site-title.ts`：`resolveNavbarTitle()`（导航显示）与 `normalizeSiteTitleConfig()`（旧配置读取归一）两个纯函数，新增 `tests/site-title.test.ts` 6 用例。
- `Navbar.astro` 改用 `resolveNavbarTitle`；`AdminDashboard.svelte` 加载 `site` 配置时先归一再设基线，归一不会凭空变脏。
- 新增 `NavbarTitleOverride.svelte` 并由 `ConfigEditor.svelte` 挂接到 `navbar.title`：常驻单个输入框，占位为当前站点标题，覆盖时提示差异并提供「跟随站点标题」。
- **owner 后续裁决（2026-12-26）**：初版用「导航栏使用不同名称」按钮展开输入框，但该按钮不改变配置、只增加一次点击，且字段描述已说明用途，故移除启用按钮，改为直接常驻输入框，并清理对应的 `cfgEdNavTitleOverride` / `cfgEdNavTitleFollowHint` 键。
- 路径感知标签 `fieldLabelForPath()` 让表单和字段搜索都把 `navbar.title` 显示为「导航栏标题」（不再误显示「站点标题」）；新增 `cfgEdNavTitle*` 六语言键与两条配置注释译文。
- 实测：输入框常驻且占位为站点标题；输入 `EM Short` 保存后前台导航栏为 `EM Short`、`<title>` 仍为 `EverMemory's Blog - demo`；点「跟随站点标题」清空后回到跟随且 dirty 归零；还原后导航栏重新跟随站点标题；`astro check` 0 errors、`vitest` 32 文件 / 345 用例、本次改动文件 `biome check` 通过。
