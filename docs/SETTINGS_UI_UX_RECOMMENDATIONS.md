# 设置页 UI/UX 改进建议（2026-12-22）

> 审查对象：后台设置页 `/admin/settings/:key/` 及 `SettingsWorkspace` 外壳。
> 代码基线：`master` `e74087be`（`refactor(admin): collapse nested settings groups into single-layer rows`）+ 工作区未提交改动（关键词标签流、保存栏复用等）。
> 方法：逐文件读代码 + 浏览器实测（1440×900 桌面 / 390×844 移动端），文中数值均为真实渲染量得，不是按 token 推算。
> 本文只给建议，不改代码。优先级按「对当前使用的影响 × 修复成本」排序。

---

## 1. 结论摘要

当前设置页的骨架是成立的：`PageHeader` → 左侧配置 rail + 章节 chips → 内容滚动区 → 底部保存栏，脏状态已复用环境变量页的「逐行 diff + 点击跳转 + 字段行高亮」。这一轮不应该再改结构，而应补齐**移动端可用性**与**长页导航闭环**。

| 优先级 | 问题 | 影响 | 建议 |
| --- | --- | --- | --- |
| P0 | 移动端触控热区缩水（输入框 37px、chips 25px、搜索框 24px） | 手机上难以点准，低于 44px 下限 | 在 `admin.css` 移动端块补齐 `.ui-input` / `.ui-search` / `.section-chip` 的 px 下限，不动全局根字号 |
| P0 | 移动端保存栏 dirty 态高达 166px，内容区只剩约 408px | 未保存时主要编辑区被挤压近三分之一 | 压缩 dirty 态为「一行提示 + 一行操作」，目标 ≤ 112px |
| P1 | 章节 chips 高亮在页底停在倒数第二段 | 位置感错误 | 增加「滚到底强制最后一段」规则，并让 active chip 自动滚入可视区 |
| P1 | 字段搜索点击结果后搜索面板仍占位、目标字段不置顶 | 跳转后看不到落点，还要手动关搜索 | 点击结果即清空查询并关闭结果面板，目标字段滚到顶部并展开折叠组 |
| P1 | 折叠逻辑自相矛盾：对象组默认收起、数组项默认展开，且跳转只展开组 | 字段被无提示藏起、长页失控、跳转落点不可见 | 重做折叠模型：取消对象组折叠，折叠只用于数组项且默认收起，跳转展开完整路径（见 P1-3） |
| P1 | HTML 配置说明残留 `{exportName}`；错误文案硬编码中文 | 文案残缺 / 破坏 i18n | 补 `{exportName}` 替换或拆专用 key；错误文案接入 i18n |
| P2 | 标签 chip 用 13px 字号、高 25px，偏离字号与热区档位 | 与统一控件规格不一致 | 字号改用 `--admin-fs-meta` 或统一档位；移动端提高命中区 |
| P2 | 保存栏容器 `role="status"` 包住按钮 | 读屏会把整条操作栏当状态播报 | 去掉容器 role，仅在未保存计数文本上加 `aria-live="polite"` |

**明确不建议做的事**

- 不恢复可视化工作台 / 预览画布：当前「表单优先」与 `docs/SETTINGS_UI_REVIEW.md` 的取舍一致，长页问题应靠导航和折叠解决，不是再引一套渲染。
- 不为字段搜索建跨配置构建期索引：当前只在已打开的配置项内搜索，线上每次进页不额外访问 GitHub，这个边界合理。
- 不全局改 `Layout.astro` 的 `text-[14px] md:text-[16px]`：移动端 14px 根字号是前台阅读基准，不能为了后台控件热区影响全站。只在后台作用域内用 px 兜底。
- 不为标签输入另写输入框外观：上一轮已统一为标准 `.ui-input`，保持现状。

---

## 2. 当前实现快照

### 2.1 结构

```
PageHeader（标题 + 说明）
┌──────────────┬─────────────────────────────────────────┐
│ settings-rail │ 窄屏：settings-picker（搜索 + 下拉）      │
│ 搜索 + 分组    │ section-chips（横向滚动的章节入口）       │
│ 配置项列表     │ ┌─ settings-body（滚动容器）─────────┐ │
│              │ │ 字段搜索结果（搜索时出现）            │ │
│              │ │ 线上配置提示条（remote 时）           │ │
│              │ │ SettingsEditor → ConfigEditor        │ │
│              │ └───────────────────────────────────┘ │
└──────────────┴─────────────────────────────────────────┘
ConfigSaveBar（在滚动容器外，天然常驻底部）
  └─ DirtyDiffList（未保存时展开，点击行跳字段）
```

相关文件：

- `src/components/admin/SettingsWorkspace.svelte`：外壳、rail、chips、字段搜索、滚动监听。
- `src/components/admin/SettingsEditor.svelte`：加载态 / 错误态 / HTML 文本编辑 / 包裹 `ConfigEditor`。
- `src/components/admin/ConfigEditor.svelte`：字段、分组、数组、标签输入、脏高亮。
- `src/components/admin/ConfigSaveBar.svelte`、`DirtyDiffList.svelte`：保存栏与逐行 diff，和环境变量页共用。
- `src/components/admin/AdminDashboard.svelte`：数据加载、脏基准、保存/放弃/重载、跳转。
- `src/styles/ui-base.css`、`src/styles/admin.css`：统一控件基座与后台软底覆盖。

### 2.2 已经做对、应保留的部分

1. **逐行 diff + 点击跳回字段**（`DirtyDiffList.svelte` + `scrollToSettingsField`）：说清改了哪一行，不是只提示「有未保存修改」。设置页最有价值的一处设计。
2. **保存栏复用环境变量页**（`ConfigSaveBar.svelte`）：`.savebar` / `.savebar-notice` / `.dirty-item` 与环境变量页同一套结构与样式，不再分叉。
3. **字段说明来自源码注释**（`config-comments.ts` + `hints` 链路）：不维护第二份手写描述，i18n 通过 `i18nComment()` 查表。
4. **类型化控件**：布尔开关、有界数字、色相、枚举分段选择都有 `aria-label` / `aria-pressed`，不是一律铺输入框。
5. **统一输入框**：关键词输入已改回标准 `<input class="ui-input">`，标签只做流式展示；桌面实测与站点标题输入框计算样式一致（42px / 12px / 14px / 1px 边框 / 同底色）。
6. **超时与重试**：`fetchWithTimeout` 用 `Promise.race` 覆盖正文读取，加载失败区分超时与一般错误，有重试按钮。
7. **嵌套分组扁平化**：顶层 section 保留卡片，嵌套对象降级为轻量小标题，更深对象展平为字段行，不再出现多重「组」。

### 2.3 与旧文档 `docs/SETTINGS_UI_REVIEW.md` 的关系

旧文档基线是 `49b37f4e`（2026-12-19），其中多项已落地或作废，**不要按旧文档直接施工**：

- 已解决：三个迁移页无保存入口（现统一 `SettingsWorkspace` / `AdminPage footer`）、生效方式占首屏（已移入保存栏）、表单/源码切换丢修改（已确认移除切换）、字段描述手写维护（已改为源码注释提取）。
- 仍有效但形态变了：移动端适配（旧文档只提「未逐页核对」，本文给出实测数值与具体控件）、长页导航（旧文档提过 rail/chips，本文补充高亮算法与搜索闭环问题）。
- 作废：源码模式就地校验、预览画布相关建议。

---

## 3. 问题与建议

### P0-1 移动端触控热区缩水

**证据**

- `src/layouts/Layout.astro:123`：`<html class="text-[14px] md:text-[16px]">`，手机上 `1rem = 14px`。
- `src/styles/ui-base.css:22`：`.ui-input { height: 2.625rem }` → 桌面 42px，移动端 36.75px（实测约 37px）。
- `src/styles/admin.css:186-232` 的移动端热区块已把 `.sec-btn`、`.select-trigger` 等抬到 44px，但**没有包含** `.ui-input`、`.ui-search`、`.section-chip`、`.tag-chip`。
- 390×844 实测：
  - 搜索输入框高约 24px；
  - section chips 高约 25px（`chipScrollW=643`、`chipClientW=362`，需横向滚动）；
  - `.ui-input` 高约 37px；
  - 关键词标签 chip 高约 25px，删除按钮约 21px。
- `src/styles/admin.css:192` 的注释已经点明这个问题，只是覆盖清单没补齐。

**方案比较**

| 方案 | 做法 | 评价 |
| --- | --- | --- |
| A. 改全局根字号 | 移动端 `html` 改回 16px | 影响前台全部 rem 布局与阅读基准，不可取 |
| B. 后台作用域内 px 下限（推荐） | 在 `admin.css` 现有 `@media (max-width: 768px)` 块补充输入框、搜索框、chips、标签的 min-height / 命中区 | 改动局部、与现有规则同源、不影响前台 |
| C. 组件内逐个改 | 每个组件写媒体查询 | 分散、容易漏，违背「基座统一」 |

**推荐：B**。在 `admin.css` 移动端块中：

- `.admin-shell .ui-input`、`.admin-shell .ui-search`：`min-height: 44px`（`.ui-input` 是 `height`，需同时用 `height: auto` 或直接 `height: 44px` 覆盖；注意保持 12px 圆角与 14px 字号不变）。
- `.admin-shell .section-chip`：`min-height: 44px; padding-block: 0.5rem`（或保持视觉 32px、用 `::after` 外扩命中区，避免 chips 条变高挤压内容）。**推荐 `::after` 外扩**，视觉高度不变，仅扩大点击区。
- `.tag-chip`：视觉可保持 28–32px，删除按钮用 `::after` 扩到 44×44 命中区；`.tag-chip` 本身 `min-height: 36px` 即可，避免标签流过于松散。
- 顺带核对 `admin.css:198` 提到的 `.ui-btn` 移动端规则是否覆盖保存栏里的按钮。

**验收**

- 390 宽度下，输入框、搜索框、chips、标签删除按钮的实际命中高度 ≥ 44px（用 `getBoundingClientRect` 量视觉盒或 `::after` 外扩后的盒）。
- 桌面 1440 下 `.ui-input` 仍为 42px，不受影响。
- 无横向溢出（`docScrollW === 390`）。

---

### P0-2 移动端保存栏 dirty 态过高

**证据**

- `src/components/admin/ConfigSaveBar.svelte:157-227`：`.savebar` 为 `flex-wrap: wrap`；`@media (max-width: 768px)` 下 `.savebar-actions` 占满整行，主按钮 `flex: 1 1 100%`。
- 390×844 实测：保存栏常态高约 119px，dirty 态高约 166px，内容区高度被压到约 408px（不到视口一半）。
- dirty 态同时出现：未保存计数按钮（一行）+ 生效方式标签 + 重载 + 放弃 + 保存（主按钮独占一行），共 3 行左右。

**方案比较**

| 方案 | 做法 | 评价 |
| --- | --- | --- |
| A. 维持现状 | — | 内容区被挤压，移动端编辑体验差 |
| B. 压缩为两行（推荐） | 第一行：未保存计数 + 生效方式（图标化或短文案）；第二行：重载（图标按钮）+ 放弃 + 保存 | 信息不丢，高度可控 |
| C. 折叠为「保存」悬浮按钮 + 展开抽屉 | 把全部操作收进底部抽屉 | 改动大、增加交互层级，且与桌面保存栏分叉 |

**推荐：B**，只在 `max-width: 768px` 生效：

- `.savebar` 改 `flex-direction: column; align-items: stretch; gap: 0.5rem; padding: 0.5rem 1rem;`。
- 第一行放 `.savebar-notice`（flex: 1，文本可截断）与 `.savebar-effect`（移动端只留图标 + `title`/`aria-label`，或保留「即时 / 需重建」短文案，字号 `--admin-fs-meta`）。
- 第二行 `.savebar-actions` 不换行：重载做成图标按钮（`aria-label` 保留），放弃为 ghost，保存为 primary 且 `flex: 1`。目标 dirty 态总高 ≤ 112px，常态 ≤ 64px。
- 展开的 `DirtyDiffList` 在移动端给 `max-height: 40vh; overflow-y: auto`，避免把保存栏顶到屏幕外。
- 检查保存栏底部是否需要 `padding-bottom: env(safe-area-inset-bottom)`（若后台已有全局处理则跳过）。

**验收**

- 390×844 dirty 态保存栏高度 ≤ 112px，内容区 ≥ 500px。
- 保存、放弃、重载、展开 diff、点击 diff 跳转全部可点且不换行错位。
- 桌面保存栏布局不变。

---

### P1-1 章节 chips 高亮不准确 + active chip 可能滚出可视区

**证据**

- `SettingsWorkspace.svelte:216-231` 的 `updateActiveSection()` 取「最后一个 `top <= bodyTop + 12` 的 section」。
- 实测：站点配置（8 个 chips）滚到底部时，active chip 停在「文章与列表」，最后一个 chip 是「第三方集成」。原因是最末几个 section 较短，滚到最大滚动位置时其顶部仍未越过内容区顶线，算法永远选不到它们。
- 移动端 chips 容器宽 362px、内容宽 643px，当前代码没有把 active chip 滚入可视区，选中的 chip 可能在屏幕外。

**方案比较**

| 方案 | 做法 | 评价 |
| --- | --- | --- |
| A. 维持顶部线判定 | — | 页底高亮错误 |
| B. 顶部线 + 页底兜底（推荐） | 保留顶部线；当 `scrollTop + clientHeight >= scrollHeight - 2` 时强制最后一段 active | 改动小、语义正确 |
| C. 改成交点比例 / 视口中线判定 | 用 section 占据视口面积最大者 | 更平滑，但短 section 仍可能抖动，且改动大 |

**推荐：B**，并补两点：

- 滚动监听用 `requestAnimationFrame` 节流，避免每个 scroll 事件都查 DOM。
- `activeSection` 变化时，对 `[aria-current="location"]` 的 chip 调 `scrollIntoView({ inline: "nearest", block: "nearest" })`（仅在 chips 容器可滚动时），保证移动端当前段可见；不要用 `behavior: "smooth"` 以免与内容滚动抢动画。
- `scrollToSection()` 目前直接设 `activeSection = id`，滚到底部时会被 `updateActiveSection` 立即覆盖回错误值——页底兜底后该问题自然消失，但要注意点击最后一个 chip 后滚动结束应稳定高亮最后一段。

**验收**

- 站点配置滚到最底：最后一个 chip（第三方集成）高亮。
- 点击任意 chip：平滑滚动后高亮保持在被点击项。
- 390 宽度下选中靠后的 chip 时，chip 自动进入可视区。

---

### P1-2 字段搜索结果点击后的状态闭环不完整

**证据**

- `SettingsWorkspace.svelte:160-175` 的 `fieldMatches` 依赖 `nav.query`；`SettingsWorkspace.svelte:378-402` 的结果面板渲染在 `settings-body` 顶部、编辑器之前。
- 实测：输入「标题」后，rail 过滤到 2 项，当前页字段结果 5 项；点击字段结果后目标字段 `field-flash=true`，但搜索词与结果面板仍在，且目标字段只是闪烁，不一定滚到内容区顶部（被结果面板占位顶下去）。

**方案比较**

| 方案 | 做法 | 评价 |
| --- | --- | --- |
| A. 维持现状 | — | 跳转后落点被搜索面板遮挡，用户要手动清搜索 |
| B. 点击结果即清空查询（推荐） | `onJumpToField` 后清空 `nav.query`，结果面板自然消失，再滚动到字段 | 跳转是终止动作，状态干净；rail 同时恢复完整列表 |
| C. 保留查询、折叠结果面板为一行摘要 | 显示「N 个匹配 · 展开」 | 可回到结果列表，但多一个状态，移动端仍占位 |

**推荐：B**，同时修跳转落点：

- `scrollToSettingsField` 在清空查询后、下一帧再计算目标位置（等结果面板从 DOM 移除、布局稳定），把字段滚到内容区顶部留约 12px 间距，再触发 flash。
- 若字段位于默认收起的数组项内，先按 P1-3 的新折叠模型展开路径上的数组项（`flashPath` effect 沿 `data` 解析路径并展开祖先项），再滚动 + 高亮。
- 若用户搜索的是配置项名称而非字段（`fieldMatches` 为空），行为不变，仍只过滤 rail。
- 搜索结果项增加键盘可达性检查：当前是 `<button>`，Tab 可聚焦；跳转后焦点建议移到目标字段所在行或字段输入控件（可选，至少不要留在已被移除的结果按钮上导致焦点丢失到 body）。

**验收**

- 搜索「标题」→ 点击字段结果：查询清空、结果面板消失、目标字段位于内容区顶部附近并高亮约 1.6s。
- 搜索一个不存在的词：显示空结果提示，不残留旧结果。
- 移动端窄屏 picker 的配置项搜索结果同样在选中配置后清空（检查 `railNav.onSelect` 是否清 query；若不清，保持现状即可，但字段结果必须清）。

---

### P1-3 折叠模型重做：取消对象组折叠，折叠只用于数组项

> 2026-12-22 重新评估后，完整方案（含单字段对象展平、单标量 section 裸渲染、分组规则与代码改造清单）已整理为 `docs/SETTINGS_FOLDING_GROUPING_REFACTOR.md`，**具体规则与验收以新文档为准**。以下保留早期折叠分析作为背景；其中 `favicon` 已改专用编辑器、`friends` 列表已迁到 `/admin/links/`，相关示例不再适用。

> 本节推翻上一版「按 `arr.length > 3` 默认折叠」的建议。重新检查代码后确认：**当前折叠的问题不只是数组太长，而是整套折叠设定本身矛盾且不完整**，因此不沿用原有默认值，重新定模型。

**当前逻辑的错误**

1. **两套机制默认值相反**
   - `ConfigEditor.svelte:411-421`：`expandedGroupPaths` 初始为空，`isGroupExpanded()` 返回 `false`，即所有深度 0 的对象/数组组**默认折叠**。`renderEntry` 在 `depth === 0 && isObject(v)`（或非纯标量数组）时走 `renderGroup`，所以 `site` 的 `theme` 分组下 `themeColor`、`card`、`favicon` 三个对象/数组全部默认收起，`layout` 下的 `categoryBar`、`foldArticle` 以及 `navbar.logo` 也一样；用户打开页面看到的是一排折叠行，不是字段。
   - `ConfigEditor.svelte:388-408`：`collapsedIds` 初始为空，`isCollapsed()` 返回 `false`，即数组项**默认全部展开**。`friends` 页 4 个数组项全摊开，37 个字段行、滚动高度约 2973px。
   - 同一个页面上，对象组被藏起来、重复数组却全部铺开，用户无法预测哪些内容默认可见。
2. **状态键与生命周期不统一**
   - 组按路径字符串记（`expandedGroupPaths`），数组项按 `WeakMap` 对象身份记（`collapsedIds`）。
   - 保存 / 重载 / 放弃后数据对象被替换：数组项折叠状态随新对象身份全部丢失，组折叠状态却按旧路径保留，同一页出现两种重置行为；`collapsedIds` 里的旧 id 也永不清理。
3. **跳转展开不完整（明确 bug）**
   - `ConfigEditor.svelte:612-630` 的 `flashPath` effect 只把路径前缀写进 `expandedGroupPaths`，完全不处理 `collapsedIds`。
   - 从 dirty 列表或字段搜索跳到**已手动折叠的数组项**内的字段时，目标仍被 `collapsed` 隐藏，只会发生一次看不见的 flash。
4. **折叠态信息不完整**
   - `renderGroup` 有 `groupDirty` 标记；数组卡片折叠态没有脏标记，字段改了也看不出。
   - 组摘要 `itemSummary()` 只取前两个标量字段，`favicon` 组只剩「9 项」；字段描述、当前值、未保存状态在折叠后全部不可见，与「页面即所见、源码注释即描述」的设定冲突。
5. **交互热区**
   - 卡片只有 `.array-toggle` 箭头按钮可点，标题区域不响应点击；移动端 `admin.css` 的 44px 热区清单也未覆盖 `.array-toggle`。

**新方案：对象组始终展开，折叠只作用于数组项**

| 方案 | 做法 | 评价 |
| --- | --- | --- |
| A. 全部默认展开，仅手动折叠 | 取消所有默认折叠 | 无隐藏，但 `friends` 仍约 2973px，长页问题原样保留 |
| B. 保留组折叠、数组默认展开（现状） | — | 自相矛盾，且跳转/脏标记不完整，拒绝 |
| C. 按长度阈值折叠（上一版建议） | `arr.length > 3` 自动折叠 | 阈值武断、两套机制仍在，拒绝 |
| D. 取消组折叠 + 数组项默认折叠（推荐） | 对象组永久展开；数组项统一默认收起，单元素数组展开；跳转展开完整路径；数组级全部展开/折叠 | 字段不再被组藏起，长页由重复项压缩，规则只有一条 |

**推荐：D**，具体规则：

1. **删除对象组折叠**
   - 移除 `expandedGroupPaths`、`isGroupExpanded()`、`toggleGroup()` 以及 `renderGroup` 的折叠外壳/摘要/`aria-expanded`；对象组渲染为普通分组标题 + 可选描述 + 字段行（保留标题、间距与缩进）。
   - `themeColor`、`card`、`navbar.logo`、`pages` 等对象内容直接可见；`favicon` 组只保留标题，内部数组项走数组折叠。
2. **数组项是唯一可折叠单元，默认收起**
   - 状态改为「展开表」而不是「折叠表」：`itemOpenStates: Record<number, boolean>`（仍用 `itemId` 对象身份键，排序后状态跟着项走）。
   - 默认值：`arr.length <= 1` 展开（单个条目不值得再点一次），`arr.length >= 2` 全部收起；用户点击后写入显式布尔值。
   - 折叠卡片头保留 `itemLabel()` + `itemSummary()`，并补 `hasDirtyUnder(pathStr)` 的未保存标记；`pathStr` 为 `[...path, String(i)]`。
   - 卡片头整体可点（箭头 + 标题/摘要做成一个按钮，移动/删除按钮留在右侧独立区域），不再只有小箭头响应；移动端命中区 ≥ 44px。
3. **数组级批量控制**
   - 每个对象数组块顶部（或 `add-btn` 旁）提供「全部展开 / 全部折叠」按钮，仅当数组含 ≥ 2 个对象/数组项时显示；新增 `configExpandAll` / `configCollapseAll` i18n key，6 个语言文件同步。
   - 纯字符串标签数组继续走 `tag-list + .ui-input`，不参与折叠；纯标量数组行也不折叠。
4. **跳转/搜索展开完整路径**
   - 重写 `flashPath` effect：按 `target.split(".")` 沿 `data` 向下走，遇到数组下标段时把该下标对应的对象/数组项 `itemOpenStates[itemId] = true`，逐层展开所有祖先数组项（支持嵌套数组），再滚动 + 高亮。
   - 切换配置项时清空 `itemOpenStates`（复用现有 `fileKey` 重置点）；同一配置内重载/放弃后数据对象替换，默认回到收起态，行为一致。
5. **删除不再需要的逻辑**
   - `groupDirty` 组级脏标记（字段行已可见并有行级标记）、`expandedGroupPaths` 相关 CSS（`.config-group-card.collapsed` 等）一并清理，避免留下死样式。

**验收**

- `site` 首屏 / `theme` 分组：`themeColor`、`card` 的字段直接可见，`favicon` 的条目以折叠卡片列出；不再有任何默认收起的对象组。
- `friends` 页首次打开：4 个数组项默认折叠为 4 张摘要卡片，页面高度明显下降（目标 < 1500px）；点卡片头可展开/收起，全部展开/全部折叠正常。
- 单元素数组默认展开；字符串标签数组外观与交互不变。
- 从 dirty 列表点击折叠项内的字段：自动展开该数组项（及嵌套祖先）并高亮。
- 搜索跳转到折叠项内字段：自动展开并高亮。
- 折叠卡片头显示未保存标记；排序后展开/收起状态跟随对应条目；重载后回到默认收起。
- 桌面与 390 宽度下卡片头可点、命中高度 ≥ 44px；`npx astro check`、`npx vitest run` 通过。

---

### P1-4 HTML 配置说明残留 `{exportName}` 与错误文案硬编码

> 注（2026-12-26）：「HTML 配置说明残留 `{exportName}`」部分已作废——设置页底部的配置文件路径展示（`.editor-file` 与 `configFile` i18n 键）已整体移除，详见 `docs/SETTINGS_UI_REVIEW.md` 开头「后续决定（2026-12-26）」。「错误文案硬编码」部分仍有效。

**证据**

- `SettingsEditor.svelte:98`：HTML 分支只写 `i18n(I18nKey.configFile).replace("{file}", item.file)`。
- `src/i18n/languages/zh_CN.ts`：`[Key.configFile]: "配置文件: {file}（导出 {exportName}）"`，HTML 配置没有 `exportName`，占位符会残留或显示异常。
- `AdminDashboard.svelte:1954`：`settingsError = json.message || "读取配置失败"`；`:1964`：`settingsError = err instanceof Error ? err.message : "网络请求失败"`，硬编码中文，非中文界面会露出中文。

**方案**

- HTML 配置说明：二选一。
  - 推荐：在 `SettingsEditor.svelte` 对 `item.kind === "html"` 使用不带 `{exportName}` 的独立 key（如 `configFileHtml`，文案「配置文件: {file}」），避免用空字符串替换造成「导出 」残句。
  - 或在现有 key 上同时替换 `{exportName}` 为空并清理空括号；但 6 个语言文件都要处理括号，容易漏，不推荐。
- 错误文案：为「读取配置失败」「网络请求失败」「服务器返回异常（HTTP {status}）」补 i18n key，`AdminDashboard.svelte` 改用 `i18n(...)`；`json.message` 来自服务端时保留原文（服务端已是本地化/明确错误），但需确认 API 返回的 `message` 语言是否随界面语言变化，若不是，至少在 UI 上把通用前缀本地化。
- 顺带检查 `SettingsEditor.svelte` 错误态 `i18n(I18nKey.configLoadFailed): {error}` 的拼接格式在各语言下是否自然（冒号前后空格）。

**验收**

- 打开 HTML 页脚配置：说明完整，无 `{exportName}`、无空括号。
- 切换英文界面并制造加载失败：错误提示全英文，不出现中文硬编码。
- `npx astro check` 与 `npx vitest run` 通过。

---

### P2-1 标签 chip 字号与高度偏离档位

**证据**

- `ConfigEditor.svelte:2099`：`.tag-chip { font-size: 0.8125rem; height: 1.75rem; }`（13px / 28px 视觉，移动端因根字号 14px 实际更矮，实测约 25px）。
- 项目其他元信息使用 `--admin-fs-meta`（0.75rem），控件字号统一 0.875rem；13px 不在五档字号里。

**建议**

- 字号二选一：标签文本用 `var(--admin-fs-meta)`（12px 桌面 / 移动端随根字号 14px 仍是 12px）或统一 0.875rem。**推荐 `--admin-fs-meta`**，标签是辅助元信息，不需要和输入文本同大；同时把硬编码 `0.8125rem` 删掉，避免后续再出现编外字号。
- 高度：桌面保持 28px 左右即可；移动端按 P0-1 的方案把命中区扩到 44px，视觉高度不必强行拉到 44px。
- `.tag-chip-name` 的 `max-width: 14rem` 在移动端 390 宽度下会接近整行，可加 `max-width: min(14rem, 70vw)` 防止长标签把删除按钮挤出行。

**验收**

- 关键词标签与项目其他 meta 文本字号一致；移动端长标签截断正常，删除按钮不被挤出。

---

### P2-2 保存栏 `role="status"` 语义过宽

**证据**

- `ConfigSaveBar.svelte:62`：`<div class="savebar" role="status">` 包裹了未保存计数按钮、重载、放弃、保存等交互控件。
- `role="status"` 是 live region，内部应只有状态文本；包住按钮会让读屏把整条操作栏当作状态区域播报，且交互控件在 live region 内语义不清。

**建议**

- 去掉 `.savebar` 上的 `role="status"`。
- 未保存计数文本加 `aria-live="polite"`（或仅当 dirty 变化时更新一个隐藏的 `aria-live` 文本），让读屏在出现未保存改动时得到通知即可。
- 展开/收起的 diff 列表已有 `aria-expanded` / `aria-controls`，保持不变。

**验收**

- 保存栏按钮在无障碍树中仍是普通按钮；出现未保存改动时读屏只播报计数变化，不重复播报按钮。

---

### P2-3 其他可顺手处理的小项（低优先级）

- **移动端 chips 横向滚动无渐隐提示**：`.section-chips` 隐藏了滚动条（`scrollbar-width: none`），390 宽度下内容 643px，用户未必知道右边还有。可在容器右缘加一层渐隐遮罩（`mask-image: linear-gradient(...)`），或在滚动到末端时去掉；不要恢复滚动条占用高度。
- **`settings-body` 滚动监听未节流**：当前每个 scroll 事件都执行 `querySelectorAll`，与 P1-1 一并改 rAF。
- **搜索框高度**：窄屏 `settings-picker` 的搜索框实测约 24px，除 P0-1 的高度兜底外，确认它用的是 `.ui-search` 基座而不是自定义样式；若是自定义样式，收敛回 `.ui-search`。
- **`ConfigEditor` 分组标题 `section-head` 已移出卡片**：保持现状；若后续加锚点，不要把它重新塞回卡片内。

---

## 4. 分批落地建议

**第一批（P0，移动端可用性）**

1. `admin.css` 移动端块补 `.ui-input` / `.ui-search` / `.section-chip` / `.tag-chip` 的命中高度。
2. `ConfigSaveBar.svelte` 移动端两行压缩 + dirty list 限高。

**第二批（P1，导航与长页闭环）**

3. `SettingsWorkspace.svelte`：chips 页底兜底 + active chip 滚入可视区 + rAF 节流。
4. `SettingsWorkspace.svelte` + `AdminDashboard.svelte`：字段搜索点击后清查询、下一帧滚动、焦点处理。
5. `ConfigEditor.svelte`：按 P1-3 重做折叠模型（删对象组折叠、数组项默认收起、数组级全部展开/折叠、跳转展开完整路径、折叠卡片脏标记）。
6. `SettingsEditor.svelte` + `AdminDashboard.svelte` + 6 个语言文件：HTML 配置文案与错误文案 i18n。

**第三批（P2，规范与无障碍）**

7. 标签 chip 字号/高度收敛。
8. 保存栏 live region 语义修正。
9. chips 渐隐遮罩、搜索框基座核对。

每批完成后跑：

```bash
npx astro check
npx vitest run
```

并用真实浏览器在 1440×900 与 390×844 各过一遍设置页（至少 `site`、`friends`、`pio-live2d`、HTML 配置、dirty 保存栏、字段搜索）。

---

## 5. 总验收清单

- [ ] 390 宽度：输入框 / 搜索框 / chips / 标签删除按钮命中高度 ≥ 44px；页面与内容区均无横向溢出。
- [ ] 390 宽度：保存栏 dirty 态 ≤ 112px，内容区 ≥ 500px；diff 展开后不把保存栏顶出视口。
- [ ] 1440 宽度：`.ui-input` 仍为 42px 高、12px 圆角、14px 字号；保存栏布局与现状一致。
- [ ] 站点配置滚到底：最后一个章节 chip 高亮；点击 chip 后高亮稳定；移动端 active chip 在可视区内。
- [ ] 字段搜索点击结果：查询清空、结果面板消失、字段滚到顶部并高亮；折叠项自动展开。
- [ ] 对象组（`themeColor` / `card` / `navbar.logo` 等）默认全部可见，无默认收起的组。
- [ ] `friends` 页首次打开数组项默认折叠为摘要卡片，页面高度明显下降；单卡展开、全部展开/全部折叠、单元素数组默认展开正常；dirty/搜索跳转自动展开嵌套祖先项；折叠卡片头有未保存标记。
- [ ] HTML 配置说明无 `{exportName}` 残留；非中文界面加载失败提示无中文硬编码。
- [ ] 保存栏不再用 `role="status"` 包裹按钮；读屏可获知未保存计数变化。
- [ ] `npx astro check` 0 errors；`npx vitest run` 全部通过。

---

## 6. 参考

- 旧复核文档：`docs/SETTINGS_UI_REVIEW.md`（基线 `49b37f4e`，部分结论已过时，以本文为准）。
- 统一控件基座：`src/styles/ui-base.css`（`.ui-input` / `.ui-search` / `.ui-select` 规格与「不得另起炉灶」约束）。
- 后台特化：`src/styles/admin.css`（软底输入框、移动端热区块）。
- 设计原则参考：`guidelines-web-app.md` 的 System Status Visibility、Progressive Disclosure、Action Hierarchy、Responsiveness、Constraint Over Decoration。
