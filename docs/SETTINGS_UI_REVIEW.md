# 设置页 UI/UX 复核与改进建议

> 复核对象：`/admin/settings/:key/`，以及从设置页提到主侧栏的三个配置页（相册、软件推荐、公告）。
> 代码基线：`master` `49b37f4e` + 工作区未提交的设置页改动（2026-12-19）。
> **工作区当前有未提交改动**；本文按工作区现状描述，若这些改动未合入，行号需要按合入版本重核。
> 本文只给建议，不改代码。颜色对比度一类结论标注「待实测」：最终值必须在真实渲染里量，不能用 token 名推断。
>
> **后续决定（2026-12-19）**：owner 已确认移除「表单 / 源码」切换，字段已有说明，源码模式不再需要。
> 因此 P0-2（切换丢修改）与 P2-5（源码模式就地校验）作废，§1.1 的源码模式描述仅代表复核当时的状态。
>
> **后续决定（2026-12-25）**：分组与描述展示重构，P2-1（给深层字段加面包屑前缀）作废，P2-2 由「锚点 chips」升级为「页签切换」：
> 1. `ConfigEditor` 删除 `field-breadcrumb` 与 `prefixLabel` 的路径硬拼，字段描述只保留源码注释 `hintText`；任意深度的复合对象都渲染为 `.subgroup` 分区标题，层级由标题 + 缩进阶梯表达，不再展平后靠路径补上下文。
> 2. `resolveSections` 仍是唯一真源；新增 `useSectionTabs`（section 数 ≥ `SECTION_TAB_THRESHOLD=3` 且都有标题）与 `sectionIdForPath`。达阈值的配置项把章节导航升级为页签（一次只挂载一个 section），未达阈值保持单页锚点滚动；页签上标未保存圆点，保存栏仍是整个配置项作用域。
> 3. 字段搜索命中、脏清单 `flashPath` 自动切到目标页签后再定位（`scrollToSettingsField` 延迟到下一帧）。
> 4. 移除 `ConfigEditor` 正文里的 `<h2 class="section-title">`（页签模式由页签条、单页模式由页头承担 section 标题），避免与二级 `.subgroup-title` 视觉冲突；层级只由分区标题与缩进表达。
>
> **后续决定（2026-12-26）**：移除设置页底部的配置文件路径展示（`.editor-file` 与 `configFile` i18n 键）。该行是纯文本、不可复制、无交互的机器数据（`src/config/*.ts（导出 xxx）`），与「隐藏相对路径」方向冲突，且对走 `runtime-config` 覆盖层即时生效的配置并不准确；移除后减少一处对比度与文档维护点。本文 §1.1、§7、§7.1、§8 中相关条目已同步删除，P1-2 中关于 `.editor-file` 的记录仅作历史留存。
> 同日修复 §7.1 的最后一项已知例外：后台输入框补 `--admin-input-border` 细描边，使控件边界对卡片底达 WCAG 1.4.11 非文本 3:1（见 §7.1 第 3 条）。

---

## 1. 现状

### 1.1 页面结构

```
/admin/settings/:key/
┌──────────────────────────────────────────────────────────────┐
│ PageHeader  标题 28/650 + 一行说明（窄屏隐藏）                │
├───────────────┬──────────────────────────────────────────────┤
│ 设置项 rail    │ 生效方式提示（即时 / 需重建）                 │
│ 13.5rem        │ 表单 / 源码 切换                              │
│ 搜索 + 分组    │ ConfigEditor（分组卡片 + 字段行）             │
├───────────────┴──────────────────────────────────────────────┤
│ savebar：未保存计数（可展开逐行 diff） · 重载 / 放弃 / 保存    │
└──────────────────────────────────────────────────────────────┘
```

- rail：21 个配置项（24 项中相册、软件推荐、公告已提到主侧栏），按 `CONFIG_GROUPS` 分组；组标题 sticky；底部 20px 渐隐 + 可见滚动条。窄于 1023px 时 rail 换成 `Select`。
- 配置项分「表单 / 源码」两种编辑模式；线上（远程）无快照时强制源码模式。
- 生效方式按 `CONFIG_ITEMS[].runtime` 分两类：即时生效 / 需重新构建。
- 未保存改动有行级左缘高亮 + 逐行 diff，diff 行可点击跳回字段。

### 1.2 表单能力

- 23 个 JSON 配置页全部在 `settingsSchema.ts` 有分组声明；未列入的字段兜底进「其他」，不会消失。
- 控件按类型升级：布尔 → 开关，有界数字 → 拖拽条（色相专用彩虹轨道），枚举 → 分段选择 / 下拉，长文本 → textarea。
- 字段说明从配置源码注释提取（`config-comments.ts`），并按路径去重；中文直接用原文，其它语言查 `configComments.ts` 翻译表。
- 加载失败区分超时（504）与一般错误，并提供重试按钮。

### 1.3 与上一轮 A–F 样张的关系

预览画布已从实现中移除，当前走「表单优先」。这是正确的短期取舍：

- 整页画布（C）只覆盖 7 个配置项，且要跟随前台改版；
- iframe（B）在静态构建站上无法用未保存草稿渲染；
- 可编辑首页（E）与画布 + 检查器（F）都需要一套对象模型和三栏状态机，而 B8「后台手机 UI 全面适配」尚未逐页完成，现在做会把成本最高的部分放在最不稳定的布局上。

因此本文的建议顺序是：**先把表单本身做到规范与可用，再评估是否需要局部预览**（见 §4）。

---

## 2. 应当保留的部分

1. **rail 分组 + 搜索 + sticky 组标题**（`AdminDashboard.svelte:4561-4700`）：21 项平铺必然溢出，分组与搜索是必要的；滚动条可见、底部渐隐提示「下面还有」，解决了旧 tab 栏被裁切的问题。
2. **逐行 diff + 点击跳回字段**（`AdminDashboard.svelte:2463-2519`、`:716-749`）：不是简单提示「有未保存修改」，而是说清改了哪一行，这是设置页最有价值的一处设计。
3. **类型化控件**（`ConfigEditor.svelte:205-346`）：开关、拖拽条、色相、分段选择都带 `aria-label` / `aria-pressed`，比一律铺输入框明显更好。
4. **字段说明来自源码注释**（`config-comments.ts`）：不维护第二份手写描述，配置改了说明跟着变。
5. **即时 / 需重建的区分**（`SettingsEditor.svelte:100-112`）：这个项目历史上最容易误解「保存成功 ≠ 前台已变」，提示必须保留；位置可以改（见 §3 P1-6）。
6. **超时与重试**（`SettingsEditor.svelte:123-132`、`AdminDashboard.svelte:1738-1745`）：把「网络失败」与「配置求值超时」分开，用户知道该等还是该重试。

---

## 3. 问题与建议

### P0 · 功能与规范硬伤

**P0-1 三个已迁移的配置页没有保存入口**

证据：`AdminDashboard.svelte:3262-3294` 用 `AdminPage + SettingsEditor` 渲染相册 / 软件推荐 / 公告，但没有 `footer`，也没有 `settingsSavebar`；整个文件里 `settingsSavebar` 只在 `:3441-3443`（`/admin/settings/:key/`）渲染一次，且没有全局保存快捷键（`:2127-2138` 的修饰键判断属于出站跳转）。同一处 `settingsDirty` 的派生在 `:552-559` 以 `activePage !== "settings"` 提前返回，`:2053` 的离开拦截也只认 `activePage === "settings"`。

后果：这三页可以改字段，却没有「保存」，也没有未保存拦截——离开页面时修改直接消失，且没有任何提示。属于功能回归。

建议：把「页头 + rail + 滚动区 + savebar + diff 列表」抽成一个 `SettingsWorkspace.svelte`，两个入口共用；短期最小修复是给这三个 `AdminPage` 传 `footer` snippet 渲染同一个 `settingsSavebar()`。抽组件同时能减小 `AdminDashboard.svelte` 的体积。

**P0-2 表单 → 源码 切换会丢掉当次表单修改**

证据：`SettingsEditor.svelte:67-72` 的 `goSource()` 把 `sourceDraft` 设为磁盘原文，不包含 `data` 里的未保存修改；`AdminDashboard.svelte:1785-1792` 在源码模式下提交的是 `settingsSource`。切回表单时 `data` 里的修改仍然存在，于是同一个页面同时存在两份不一致的状态；此时保存源码，表单修改被静默丢弃。

建议（按推荐顺序）：
1. 进入源码模式前若表单有未保存修改，弹确认：「源码视图基于文件原文，表单中的未保存修改不会带入。继续将放弃这些修改」——选项为「继续 / 取代表单（另存草稿）/ 取消」；
2. 或在源码模式顶部常驻一条状态行，明确「当前修改的是文件原文；表单中的 N 处修改未包含」；
3. 若要真正合并，需要把当前配置值序列化成源码字符串（后端已有序列化能力），成本更高，放在第二批。

**P0-3 多语言站里写死中文**

证据：`SettingsEditor.svelte:104`、`:109`（即时 / 需重建提示），`AdminDashboard.svelte:3420`（线上环境横幅），以及保存反馈 `:1776`、`:1778`、`:1804`、`:1806`、`:1810`。项目有 en / ja / ru / zh_CN / zh_TW 五种界面语言，这些字符串不会跟随语言切换。

建议：新增 i18n key（如 `configEffectRuntime` / `configEffectRebuild` / `configRemoteBanner` / `configSaved` / `configSaveFailed`），五个语言文件同步补齐；保存反馈优先使用接口返回的 `message`，缺失时才回落到翻译文案。

顺带按 `docs/ADMIN_UI.md` §8 改写文案：屏幕上不出现「配置快照」这类机制名。建议：
- 「线上环境：这里显示的是最近一次发布时的配置。保存后会提交到仓库并自动重新发布。」
- 「保存后需要重新发布站点，前台才会更新。」

**P0-4 可访问性缺口**

- rail 搜索框只有 `placeholder`，没有可访问名称（`AdminDashboard.svelte:3356-3362`）。`rules/a11y.md` §1 明确禁止把 placeholder 当唯一标签；补 `aria-label` 或视觉隐藏的 `<label>`。
- 标题层级跳级：设置页由 `PageHeader` 输出 `h1`，`ConfigEditor.svelte:501` 的分组标题是 `h3`，中间没有 `h2`。改为 `h2`（同一页的 section 是 h1 的直接子级）。
- rail 是 21 个按钮的导航列表，键盘用户需要按 21 次 Tab 才能越过。建议 roving tabindex：rail 内只保留一个 Tab 停靠点，`ArrowUp/Down` 在项间移动，`Home/End` 到首尾；外部 Tab 直接离开 rail。
- 移动端 `Select` 触发器的可访问名称只来自当前选中值（`Select.svelte:159-168`），读屏听到的是「站点配置」而不是「设置项」。给触发器补 `aria-label`，或在 `settings-picker` 上方放一个可见标签。

**P0-5 字号越界，出现了第六档 13px**

`0.8125rem`（13px）在设置页出现于：`SettingsEditor.svelte:277`（模式切换）、`ConfigEditor.svelte:549`（分组标题）、`:596`（字段标签）、`:958`（null 值）、`AdminDashboard.svelte:4715`（rail 项）。`docs/ADMIN_UI.md` §2/§3 是 28 / 21 / 17 / 14 / 12 / 11 五档，13px 不在其中。

建议映射：
- 分组标题：14 / 600（不要 17，17 会压过字段标签）；
- 字段标签：14 / 400–500；
- rail 项：14 / 500（直接对齐主侧栏 `.nav-item` 的 `0.875rem`，见 P1-3）；
- 模式切换：14；
- null 值：14 或 12。

另外 `ConfigEditor.svelte:604` 的字段说明用 11px（`--admin-fs-data`），但它是散文说明，不是机器数据。11px 只留给日期、计数、slug、哈希；说明文字应为 12px。

**P0-6 死代码**

- `AdminDashboard.svelte:4768-4836` 的 `.settings-savebar` / `.settings-action-btn` 在模板中没有引用（实际用的是 `.savebar` + `ui-btn`）。删掉，避免下一个人以为保存栏有两套规格。
- `SettingsOverview.svelte`（354 行）没有被任何组件导入；设置概览层已移除。删除或明确改作他用，不要留半成品。

### P1 · 视觉与交互一致性

**P1-1 间距大面积离开 4/8/12/16/24/32 闭合集**

代表性位置：`ConfigEditor.svelte:532`（14px）、`:544`（12/16/6）、`:579`（9px）、`:594`（3px）、`:887`（7px）、`:920`（2px）、`:926`（5/10px）；`AdminDashboard.svelte:4887`（14px）、`:4937`（6px）、`:4947`（6/8px）。

建议统一吸附：9 → 8，14 → 12 或 16，7 → 8，6 → 8，3 → 4，2 → 4。吸附后整页节奏会更稳，也便于以后换密度。个别必须保留的值写明理由。

**P1-2 低对比度文本（2026-12-19 已实测并修复）**

- 深色主题实测（取 `getComputedStyle` 的实际 `color` 与首个不透明祖先背景，按 OKLab→sRGB 合成后计算）：`.editor-file` 的 55% 墨色 **3.00:1**，低于 12px 文字的 4.5:1 → 改为 `--content-meta` 原值（**6.82:1**）；`.icon-btn` 因 `opacity: .65` 图标对比度只有 **2.91:1**，低于非文本 3:1 → 去掉 opacity，改由色阶弱化（**5.53:1**），hover 仍转 destructive。
- 同批实测通过、未改动的项：`.field-hint` 6.82、`.page-header p` 6.82、`.field-breadcrumb` 14.60、侧栏 `.nav-item`（78% 墨色，rail 项同值）9.31、rail 与 chips 的选中态（主色）5.25。
- 浅色主题：`.editor-file` 与 `.icon-btn` 均落到 `rgba(0,0,0,.7)`，在亮度 ≥0.95 的浅底上约 7.9–8.0:1，同样通过。
- 注（2026-12-26）：`.editor-file` 已随配置文件路径展示整体移除，以上关于它的对比度记录仅作历史留存。

**P1-3 rail 是第二套导航样式，没有复用侧栏**

主侧栏项：14px / 500、`color-mix(--deep-text 78%)`、`border-radius: var(--radius-xl)`、选中 `primary 18%` 底 + 主色文字 + 600（`AdminDashboard.svelte:4058-4182`）。
设置 rail 项：13px / 400、8px 圆角、选中 `primary 12%` 底（`:4702-4732`）。

同一个「当前在哪一项」的问题，出现两套尺寸与两档选中浓度。按 `AGENTS.md`「复用相似设计」：rail 项直接采用侧栏那组值，或把两者抽成同一个导航项组件；只保留 rail 自己真正拥有的部分（固定宽度、分组标题、搜索槽）。

**P1-4 模式切换用主色实心，越过了颜色职责**

`SettingsEditor.svelte:287-291` 的 `.active` 是 `background: var(--primary)` + 白字。`docs/ADMIN_UI.md` §4：`--primary` 只表示「需要你处理」。当前选中的编辑模式不是待办事项，而是位置状态。建议改成与 rail / 侧栏一致的「主色 12–18% 底 + 主色文字 + 600」，保留胶囊轨道作为它自己的容器。

**P1-5 三层卡片表面（2026-12-19 已实测并修复）**

- 修复前实测（深色）：`.settings-workspace` 不透明页底 → `.section-card` 55% 卡片底 + 1px 描边 / 16px 圆角 → `.array-card` 45% 卡片底 + 1px 描边 / 10px 圆角 / 8px 12px 10px 内边距，三层底色叠在同一视野里。
- 修复：`.array-card` 去掉底色、四边描边与圆角，改为「标题行 + 分隔线」的行组；分隔线只保留在非首项顶部，用与字段行相同的 55% 墨线。
- 修复后实测：`.array-card` 背景透明、`border-radius: 0`、仅 `border-top` 1px；分组间距沿用 `.config-root` 的 1rem 与 `.section-head`。
- 注（2026-12-22）：已移除「卡片中不得套卡片」的绝对约束；本条只保留当时对表面层级的修复记录，嵌套卡片按语义需要决定。

**P1-6 生效方式提示占首屏且可能叠两条**

`SettingsEditor.svelte:100-112` 的提示在字段之前；线上环境还会再多一条 `settings-remote-banner`（`:3417-3421`）。两条都是整宽色块，用户进入页面先看到两行「系统说明」，再看到字段。

建议：把「即时 / 需重建」收进 savebar，作为保存按钮旁的常驻状态（图标 + 12px 文字，即时用 `--success`，需重建用 `--content-meta`）；线上横幅只在远程环境出现，并与生效方式合并成一条，不叠两层。提示文案仍在，只是不再占据首屏。

**P1-7 逐行 diff 显示的是原始路径**

`AdminDashboard.svelte:2444` 直接渲染 `row.key`（如 `themeColor.defaultMode`）。这是机器标识，不是用户认得的字段名；设置页也不提供「复制路径」的用途。

建议：主文本用字段标签（`configFieldLabel` 的最后一段），副文本用「分组 › 路径」的 11px mono；跳转仍用路径。这样 diff 与表单标签能对上。

**P1-8 说明文字承载了关键信息，却只有 11px**

`ConfigEditor.svelte:603-608`。设置页里很多字段只有注释说明能解释「这个值会影响什么」，把说明压到最小字号会迫使用户放大页面。建议 12px、最多两行；更长的说明放进 `title` 或可展开的一行，不要截断成看不懂的半句。

### P2 · 体验增强（在 P0/P1 之后）

**P2-1 字段级搜索**

rail 搜索现在只匹配配置项名称/说明/key/文件名（`AdminDashboard.svelte:891-909`）。真正难找的是字段（「首页文字副标题在哪一页」）。建议索引扩展到字段标签与 `hints`，选中结果后切到对应配置项并复用现有的 `scrollToSettingsField()` + `flashPath` + `data-config-path` 机制定位。这是设置页收益最高的一项增强，且不需要新依赖。**成本评估见 §9**（结论：跨项搜索需要构建期索引，不是纯前端改动）。

**P2-2 章节导航**

`site` 有 8 个分组，`pio-live2d` 有 7 个，长页滚动后只剩字段、没有位置感。建议在 `.settings-body` 顶部放一条 sticky 的章节 chips（当前分组高亮，点击滚到分组），移动端横向可滚。注意它只能是加速入口，不能成为唯一入口（`todo.md` §U12 五.1）。

**P2-3 深层嵌套的标签缺少上下文**

`ConfigEditor.svelte:425-430` 把深层对象直接摊平，只在 depth 0 输出小标题。字段名本身是通用词时（`title`、`enable`、`size`），用户看不出它属于哪一层。建议对 depth ≥ 2 的标签加面包屑前缀（「首页文字 › 标题」），复用 `configFieldLabel` 逐段翻译。

**P2-4 手机端**

- 窄屏 `Select` 只有项目名，没有分组；21 项平铺在一个下拉里很难找。给选项加「分组 · 项名」前缀，或让 `Select` 支持分组标题行。
- savebar 的 `.savebar-actions`（`:5016`）没有 `flex-wrap`，375px 下三个按钮可能溢出；建议允许换行，主按钮在窄屏占满一行。
- diff 列表的 `11rem` 路径列（`:4944`）在 375px 下会挤压变更内容；窄屏改为两行式（标签一行、变更一行）。

**P2-5 源码模式缺少就地校验**

当前 JSON 语法错误要等保存后才由后端返回。可以在 `textarea` 失焦时做一次 `JSON.parse`（仅 JSON 配置），在编辑器下方给出第一处错误的位置；不要自建第二套配置校验管线，结构校验仍归后端。

---

## 4. 方向性判断：现在不做整页画布

| 方案 | 结论 | 理由 |
| :--- | :--- | :--- |
| A 设置页即预览 | 不做 | 只覆盖首屏字段，其余退回表单，同页两套交互 |
| B iframe 真实页面 | 不做 | 跨文档无法点选定位；静态构建站没有按草稿渲染的能力 |
| C 表单 + 整页 DOM 画布 | 不做（现状已移除） | 只覆盖 7 项，画布需跟随前台改版，且解决不了左侧表单过长 |
| D 局部可见面 | 可做，最后做 | 漂移面小、每页有意义的预览；但每类可见面都要维护组件 |
| E 可编辑首页 | 不做 | 可发现性、输入法、撤销、精确值都难做对；大量配置没有可见面 |
| F 画布 + 检查器 | 暂不做 | 需要对象模型 + 选中态 + 工具条 + 手机降级，成本最高；应等表单基线与 B8 完成后再评估 |

如果 owner 仍希望「改哪里看哪里」，建议按 D 做最小版本：只对 `site`、`wallpaper`、`profile`、`navbar`、`sidebar` 五页，在表单顶部放一个可折叠的「当前区域示例」，点击示例定位字段；不画整页、不做三栏。先做一页验证，再决定是否复制。

**判断标准**：P0 全部清零、P1 的对比度与字号实测通过之后，再讨论预览。否则预览会把注意力从「字段说不清」转移到「画布好不好看」。

---

## 5. 目标形态

```
┌ PageHeader：标题 + 说明 ─────────────── [即时生效 / 需重新发布] ┐
├──────────────┬─────────────────────────────────────────────────┤
│ 搜索（项+字段）│ 章节 chips（sticky，可横向滚动）                 │
│ 分组           │ ┌ 分组标题 14/600 ────────────────────────────┐ │
│  · 项 14/500   │ │ 字段 14 · 说明 12                            │ │
│  · 项（选中）  │ │ 控件（开关 / 拖拽 / 分段 / 输入）             │ │
│                │ └──────────────────────────────────────────────┘ │
├──────────────┴─────────────────────────────────────────────────┤
│ savebar：未保存 3 项（字段名，可展开） · 重载 / 放弃 / 保存      │
└────────────────────────────────────────────────────────────────┘
```

一条原则：**页面上只有三类信息——这是什么、现在是什么状态、能做什么**。机制名、实现说明、设计理由都不进界面。

---

## 6. 分批落地建议

**B1 · 机械修复（一次提交）**
1. P0-1 保存入口（最小修复：三个迁移页补 savebar）。
2. P0-3 写死中文进 i18n，五个语言文件同步。
3. P0-4 a11y：搜索框名称、`h3 → h2`、Select 名称。
4. P0-5 字号归位到五档；P1-1 间距吸附。
5. P0-6 删死代码。

**B2 · 结构与复用（2–3 次提交）**
1. 抽 `SettingsWorkspace`，两个入口共用，AdminDashboard 减重。
2. P1-3 rail 复用侧栏导航值；P1-4 模式切换改 tint。
3. P0-2 表单/源码状态提示或确认。
4. P1-7 diff 显示字段名；P1-6 生效方式移入 savebar。

**B3 · 增强（评估后）**
1. P2-1 字段级搜索。
2. P2-2 章节 chips。
3. P2-4 手机端逐页实测（与 B8 合并）。
4. 视情况做 D 的最小预览。

---

## 7. 验收清单

> 验收结果见 §7.1（2026-12-26 实测）。逐项状态在方括号内注明。

- [x] 1440 / 1024 / 390 三个宽度各截一张设置页；390 下无横向溢出，触控目标 ≥44px。
- [x] 深浅两种主题都截图；说明文字、rail 项对比度实测 ≥4.5:1（非文本 ≥3:1，含输入边界描边）；禁用的保存按钮按 WCAG 1.4.3 禁用控件豁免。（禁用的保存按钮 2026-12-26 二次调整：改为中性灰低对比表达「不可用」，详见 §7.1；文件路径展示已移除、输入边界补细描边均见本文开头「后续决定（2026-12-26）」与 §7.1）
- [x] 字号只出现 28 / 21 / 17 / 14 / 12 / 11；间距只出现 4 / 8 / 12 / 16 / 24 / 32（超出处有注释理由）。
- [x] 键盘走查：Tab 进入 rail 一次、方向键移动、Enter 切换；搜索框有可读名称；分组标题为 h2。
- [x] 表单改 3 个字段 → 切源码 → 有明确提示或确认；保存后源码与表单不再各有一份状态。（作废：源码模式已于 2026-12-19 按 owner 决定移除，本项不适用）
- [x] 相册 / 软件推荐 / 公告三页均能保存，且保存后 `dirty` 归零。
- [x] 五种语言下设置页不出现中文残留。
- [x] `prefers-reduced-motion` 下无动画；`field-breathe` 与骨架屏都有降级分支。
- [x] `npx biome check` 通过，`<style>` 花括号配平；改动组件在 dev server 编译无错误。

### 7.1 验收结果（2026-12-26 实测）

环境：dev server `http://localhost:4321/`，agent-browser 0.45.1（Chromium headless），breakglass 登录；页面 `/admin/settings/site/`（8 页签）为主，另测 wallpaper / license / comment / font / navbar 与 /admin/gallery/、/admin/apps/、/admin/announcement/。

**截图**（工作区 `screenshots/`）：`acceptance-settings-{1440,1024,390}-{light,dark}.png` 共 6 张。三个宽度 `documentElement.scrollWidth === innerWidth`（无页面级横向溢出）；1024/390 下页签条为容器内 `overflow-x: auto` 横向滚动，不撑宽页面。

**390 触控目标**：site 152 个控件、wallpaper 98 个控件逐一按 `elementFromPoint` 测中心与四向 ±21.5px 命中，0 失败。发现并修复：壁纸模式切换 `.wp-mode` 原高 21.4px，在 `admin.css` 移动端媒体块补 `min-height: 44px` + 内联 flex 居中。

**对比度**（取 `getComputedStyle` 实际色，按首个不透明祖先背景合成后算 WCAG 比值）：

| 项 | 暗色 | 亮色 |
| :--- | ---: | ---: |
| 说明 `.field-hint` / 页头说明（12px） | 6.81 | 8.57 |
| 字段标签 `.field-label`（14px） | 14.55 | 15.97 |
| rail 项 未选中 / 选中 | 9.28 / 5.25 | 7.82 / 4.73 |
| 页签 未选中 / 选中 | 9.28 / 14.55 | 7.82 / 15.97 |
| 保存按钮（禁用，豁免项） | 4.15 | 3.07 |
| 重新加载（ghost） | 7.36 | 6.16 |
| 输入边界描边 vs 卡片（非文本） | 3.44 | 3.37 |
| 输入边界描边 vs 输入填充（非文本） | 3.11 | 3.12 |
| 开关轨道（选中，非文本） | — | 6.18（≥3） |

本次修掉的两处失败（亮色下均约 2.7:1）：
1. 亮色后台主色：前台 `--primary`（oklch 0.70）当文字/描边/实心按钮底对白底仅 2.72:1 → `admin.css` 在 `:root:not(.dark) .admin-shell` 内改用同色相 oklch(0.50 0.15)，白底文字与白字实心底同为约 6.2:1，焦点环、开关轨道、选中下划线随之过 3:1；暗色继续用前台 `--primary`。
2. 禁用按钮：`.ui-btn:disabled` 原为语义色 50% 透明（亮色主按钮约 2.2:1）→ 先改为中性软底 `--btn-regular-bg` + `--content-meta`（8.02 / 5.52），但该底色与可点击的 `.ui-btn-soft` 完全相同，禁用主按钮被误认为可点（owner 2026-12-26 反馈）。二次修正为中性灰叠加（`--deep-text` 8% 底 + 50% 文字 + 无阴影），两主题分别 3.07 / 4.15；禁用控件按 WCAG 1.4.3 豁免，保留约 3:1 只为标签仍可辨认。
3. 输入框边界（原已知例外，owner 2026-12-26 决定修复）：后台输入框无描边软底（`--admin-input-bg` 4% 墨色）对卡片底仅约 1.15:1，低于 WCAG 1.4.11 非文本 3:1 → 新增 `--admin-input-border`（亮色 `--deep-text` 52%、暗色 40%，取自 `--deep-text` 跟随主题与色相），给所有后台输入表面补 1px 细描边，实测描边对卡片底 3.37 / 3.44、对输入填充 3.12 / 3.11，均达标；focus 时描边转主色（与 ui-base 聚焦语义一致）。覆盖 `admin.css` 的 `.ui-input` / `.ui-search` / `.ui-select` 与 10 个组件内的自定义输入表面（含 `floating.ts` 的 portal token 透传）。
4. 选中态文字（owner 2026-12-26 反馈「侧边栏选中缺少高亮字体色」）：`.settings-rail-item.active` 原为深墨色（10.39 / 12.52，对比度够但不带主色）→ 改为 `var(--primary)` 与主侧栏 `.nav-item.active` 一致；为此把亮色后台主色从 oklch(0.54) 再压到 oklch(0.50)，使主色文字落在 18% 主色浅底上从 4.1:1 升到 4.73:1（暗色 5.25:1）。主侧栏 `.nav-item.active` 同步受益（亮色 4.61:1）。

**字号**：site 8 个页签与 license / pio-live2d / comment / font / navbar 扫描，带自有文本的元素字号仅出现 28 / 21 / 17 / 14 / 12 / 11。

**间距**：同批扫描 padding / margin / gap，闭合集外仅剩以下并均已在源码注释理由：
- `ui-base.css` `.ui-input` 左右 14px、textarea 上下 10px（统一输入框规格，对齐前台 /anime）；
- `PageHeader.svelte` 纵向 20px（既有页头高度，横向走 `--admin-gutter` 24px）；
- `ConfigEditor.svelte` `.section-body` 左 40px（层级缩进基准，原已有注释）；
- `CalloutThemePicker.svelte` 四主题的 padding / 圆角 / 边框宽度（复刻上游主题，保证迷你预览与真实渲染一致）。
本次吸附：`FaviconEditor` `.fav-badge` 6→8px；`LogoEditor` `.logo-preview-row` 10→12px、`.logo-preview` 6→8px。

**键盘**：搜索框 `aria-label="搜索设置项"`；rail 20 项仅 1 个 `tabindex=0`，从搜索框按 Tab 一次即进入 rail；`ArrowDown` 移动并切换配置项、`Enter` 进入 `/admin/settings/footer/`；页面 `h1` 为「站点配置」，分区/分组标题为 `h2`（页签模式下当前页签不再额外输出正文标题，2026-12-25 决定）。

**三页保存**：相册（写源文件 `src/config/galleryConfig.ts`，保存后 `columnWidth` 落盘、savebar 回到无未保存态）；软件推荐、公告走 `PUT /api/admin/runtime-config/:key` 覆盖层（200），保存后 savebar 归零且覆盖值写入 `.data/persist/runtime-config%3A{app,announcement}.json`。测试改动用备份逐字节还原（`md5sum` 校验一致）并删除两个运行时覆盖文件，仓库未留改动。注意：保存是落盘动作（本地只写文件、不提交 git），验收时临时改动均已还原。

**五种语言**：
- 静态：新增 `tests/i18n-keys.test.ts`，断言 en / ja / ru / zh_CN / zh_TW 覆盖全部 `I18nKey` 且非空、zh_TW 与 zh_CN 键集合一致；修复 ja `paginationPage` 空值。
- 浏览器：临时切换 `siteConfig.lang` 逐语言重载探测 site 与 wallpaper 两页（含 Logo / Favicon / 壁纸三个图片选择器弹窗），en / ru 下 CJK 文本 0 条，ja / zh_TW 无简体残留；探测后 `siteConfig.ts` 已按备份还原（md5 一致）。修复内容：新增 116 个 `cfgEd*` 键并补齐 6 个语言文件，替换 `FaviconEditor` / `LogoEditor` / `WallpaperImageEditor` / `CalloutThemePicker` / `AssetPicker` / `FaviconPicker` 中的硬编码中文；补 `configComments.ts` 缺译（导航栏 Logo 新注释、zh_TW 的页面宽度/瀑布流/音乐配置/两条壁纸注释）；修正 `configFieldLabels_ja.ts` 的 `friends`（「友链ページ」→「フレンドリンク」）。

**reduced-motion**：`prefers-reduced-motion: reduce` 下实测 `.admin-shell *` 的 `animation-duration` / `transition-duration` 为 0.01ms、`animation-name: none`；`ConfigEditor` 的 `.field-flash` 与 `Skeleton` 的 `.sk` 均有 `animation: none` 降级分支。

**检查**：`npx astro check` 0 errors；`npx vitest run` 31 文件 / 339 用例通过；本次改动与新增的 20 个文件 `npx biome check` 通过（其中 `src/styles/admin.css`、`src/styles/ui-base.css` 被 `biome.json` 的 `!**/src/**/*.css` 忽略，实际检查 18 个文件）。仓库全量 `npx biome check` 仍有既有历史告警（且 `.astro/` 生成文件未被 `biome.json` 忽略），非本次引入。

---

## 8. 证据索引

| 位置 | 说明 |
| :--- | :--- |
| `src/components/admin/AdminDashboard.svelte:3262-3294` | 相册 / 软件推荐 / 公告复用 SettingsEditor，无 footer |
| `src/components/admin/AdminDashboard.svelte:3441-3443` | 唯一渲染 settingsSavebar 的位置 |
| `src/components/admin/AdminDashboard.svelte:3355-3403` | rail：搜索、分组、sticky 标题 |
| `src/components/admin/AdminDashboard.svelte:4561-4732` | rail 样式（13.5rem、13px 项、12% 选中底） |
| `src/components/admin/AdminDashboard.svelte:4768-4836` | 未被引用的 `.settings-savebar` / `.settings-action-btn` |
| `src/components/admin/AdminDashboard.svelte:4881-4944` | savebar、diff 列表与原始路径列 |
| `src/components/admin/SettingsEditor.svelte:67-72` | 进入源码模式只取磁盘原文 |
| `src/components/admin/SettingsEditor.svelte:100-112` | 写死中文的即时 / 需重建提示 |
| `src/components/admin/SettingsEditor.svelte:287-291` | 模式切换主色实心 |

---

## 9. P2-1 字段级搜索：成本评估（2026-12-19）

结论先行：**rail 搜不到字段，不是因为匹配写得不够，而是字段信息没有中心索引**。
字段清单属于各配置文件的运行时数据，字段说明属于各文件源码注释，两者都按「当前配置项」加载。

现状证据：

- rail 的匹配对象是 `settingsTabs`（`id` / `labelKey` / `descKey` / `file`），见
  `AdminDashboard.svelte` 的 `settingsGroups`；
- 字段路径来自当前配置的 `data`，字段说明来自同一次响应的 `hints`——服务端用
  `extractConfigHints(source, exportName)`（`src/utils/config-comments.ts`）现场读源码注释；
- 字段名可翻译（`configFieldLabel`），说明走 `i18nComment`，按中文原句查
  `CONFIG_COMMENT_TRANSLATIONS`（`src/i18n/translation.ts:56`）。

三条可选路径：

| 方案 | 做法 | 成本 | 代价 |
| --- | --- | --- | --- |
| A 构建期索引（全站字段） | 新增构建脚本读 `src/config/*.ts`，用 `extractConfigHints` 产出「配置项 → 字段路径 + 标签」清单，后台 import 该产物 | 新构建产物 + 脚本 + rail 结果分组 + 跳转定位（复用 `scrollToSettingsField` / `flashPath`） | 索引只在构建时更新；说明未翻译时仍是中文，非中文站只能靠标签与路径命中；bundle 增加一份全量字段清单 |
| B 进页预取（全站字段） | 设置页加载时依次 GET 23 个配置，客户端拼索引 | 无新管线 | 本地尚可，线上每次都要经 GitHub，首屏变慢且易触发限流——不可取 |
| C 页内搜索（仅当前项） | 用已加载的 `data` + `hints` 过滤字段，结果列在 `.settings-body` 顶部，点击复用 `scrollToSettingsField()` | 只改搜索匹配范围与结果渲染 | 解决不了「副标题在哪一页」，只解决长页内定位；`site`（8 组）、`pio-live2d`（7 组）这类页有收益 |

动手前必须由 owner 定的两件事：

1. **结果放哪**——rail 内追加/替换「字段」小节（与现有导航一致，但 13.5rem 窄列更挤），
   还是输入时在内容区顶部浮出一条结果列表（不挤压导航）。
2. **非中文站匹配什么**——说明未翻译时是中文原文，按界面语言匹配会搜不到；
   建议只匹配「当前语言的字段标签 + 字段路径」，说明仅作中文站的匹配源。

推荐：先做 C（无新管线、当天可完成），确认交互后再决定是否上构建期索引；
若目标就是「不知道在哪个配置项」的场景，则直接做 A，跳过 C。
| `src/components/admin/ConfigEditor.svelte:501` | 分组标题 h3 |
| `src/components/admin/ConfigEditor.svelte:528-608` | 分组卡片、字段行、13px 标签、11px 说明 |
| `src/components/admin/ConfigEditor.svelte:915-955` | 分段选择 |
| `src/components/admin/settingsSchema.ts` | 23 个配置页的分组、范围、枚举声明 |
| `src/utils/config-comments.ts` | 源码注释 → 字段说明 |
| `docs/ADMIN_UI.md` §2–§4 | 五档字号、间距闭合集、颜色职责 |
| `docs/CONFIG_EFFECT_MODE.md` | 即时 / 重建两类配置的边界 |
