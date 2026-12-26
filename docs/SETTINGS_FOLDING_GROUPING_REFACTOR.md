# 设置页折叠与分组重构方案（2026-12-22 重新评估）

> 代码基线：`master` `e74087be` + 工作区未提交改动。
> 范围：`src/components/admin/ConfigEditor.svelte`、`src/components/admin/settingsSchema.ts`、`src/components/admin/SettingsWorkspace.svelte`。
> 约束：不改变配置数据结构、读写链路与源码注释提取；不恢复预览工作台；不把所有输入框藏起来。
> 状态：**2026-12-23 已按本方案落地**（实现摘要见文末第 8 节）。

---

## 1. 结论

当前问题不是「折叠阈值定得不合适」，而是把三类不同性质的东西都塞进了同一个折叠/分组模型：

1. **对象分区**（`themeColor`、`card`、`feed` 等）被渲染成可折叠的「组」；
2. **可重复数组项**（`apps`、`links`、`albums` 等）也被折叠，但默认值恰好与对象组相反；
3. **单字段对象 / 单标量 section** 也被提升成「组」，出现「一个设置项折叠成一个组」「一个设置项占一个分组」的情况。

目标模型只有三条：

- **section 是唯一的页面级语义分组**；对象只是字段分区，不折叠。
- **单字段对象不立组，单标量 section 不画分组外壳**；空对象不渲染。
- **折叠只属于可重复数组项**；一条默认规则、一张状态表、跳转展开完整路径。

---

## 2. 现状核查

### 2.1 代码路径

`ConfigEditor.svelte`：

- `renderEntry` 在 `isObject(v)` 且 `depth === 0` 时走 `renderGroup`；非纯标量数组且 `depth === 0` 时也走 `renderGroup`。
- `expandedGroupPaths = []`、`isGroupExpanded()` 默认返回 `false` → **所有 depth 0 对象/非标量数组组默认折叠**。
- `collapsedIds = []`、`isCollapsed()` 默认返回 `false` → **数组项默认全部展开**。
- `renderGroup` 有折叠外壳、`aria-expanded`、`groupDirty` 与摘要；折叠后 body 不渲染。
- `flashPath` effect 只把路径前缀写入 `expandedGroupPaths`，完全不处理 `collapsedIds`。
- 数组卡片只有 `.array-toggle` 小箭头可点；折叠态没有未保存标记；`itemSummary()` 只取前两个标量字段。
- 状态键不统一：组按路径字符串记，数组项按 `WeakMap` 对象身份记；保存 / 放弃 / 重载替换数据对象后，数组项状态丢失而组状态按旧路径保留。
- 视觉层级：`.section-card` → `.config-group-card` → `.array-card`，分组表面叠加，分组感过重。

### 2.2 数据规模（配置快照实测）

按 `src/constants/admin-config-snapshot.ts` 统计顶层对象/数组字段：

| 配置页 | depth 0 对象/数组字段 | 后果 |
| --- | --- | --- |
| `site` | `themeColor{3}`、`card{2}`、`postListLayout{6}`、`post{7}`、`pagination{1}`、`imageOptimization{3}`、`feed{1}`、`bangumi{5}`、`anime{1}`、`music{2}`、`navbar{7}`、`pages{8}` | `navbar` / `pages` 因 schema `flatten` 直接展开；`themeColor` / `card` / `post` / `feed` 等默认折叠。`pagination{1}`、`feed{1}`、`anime{1}` 是**单字段对象也被折叠成组** |
| `wallpaper` | `src{3}`、`common{7}`、`banner{1}`、`overlay{5}`、`fullscreen{1}` | 没有 `SETTINGS_SECTIONS`，整页默认是一排折叠行；`banner{1}`、`fullscreen{1}` 同样是单字段组 |
| `comment` | `twikoo{5}`、`waline{5}`、`artalk{3}`、`giscus{11}`、`disqus{1}` | 提供方配置默认折叠，`disqus{1}` 为单字段组 |
| `music` | `meting{6}`、`local{1}` | `local{1}` 为单字段组 |
| `code-theme` | `pluginCollapsible{4}`、`pluginLanguageBadge{1}` | `pluginLanguageBadge{1}` 为单字段组 |

同时存在一批**单标量 section**（一个 section 只有一个设置项）：

- `comment` → `basics: ["type"]`
- `gallery` → `layout: ["columnWidth"]`
- `cover-image` → `display: ["enableInPost"]`
- `pio-spine` → `display: ["enable"]`
- 其余单 key 且值为对象/数组的 section 会走 `singleObject` / `singleArray` 直接展开，但判定逻辑分散在 `ConfigEditor` 的 `section.flatten`、`singleObject`、`singleArray` 三处。

### 2.3 为什么看起来「乱」

1. **两套默认策略相反**：对象组被藏起来，重复数组项却全部摊开；同一页里可见性无法预测。
2. **同一结构因 schema 写法表现不同**：`navbar` / `pages` 因为写了 `titleField` + 单 key 被 `flatten` 直接展开；结构相同的 `themeColor` / `card` 走 `renderGroup` 默认折叠。
3. **单字段对象 / 单标量 section 被提升为组**：用户看到「一个开关被折进一个组」「一个字段占一个分组标题 + 卡片」。
4. **状态生命周期不一致**：组按路径、数组项按对象身份；保存/重载后行为不同。
5. **折叠态信息不完整**：折叠卡片没有脏标记，摘要信息弱，只有小箭头可点，移动端命中区不足。
6. **视觉层级过重**：section 卡片里再套 group 卡片，group 里再套 array 卡片；即使取消「禁止嵌套卡片」规则，也不应让分组表面代替信息层级。

---

## 3. 目标模型

### 3.1 分组层级

| 层级 | 呈现 | 是否折叠 | 说明 |
| --- | --- | --- | --- |
| 页面级 section | 标题 + `.section-card` | 否 | 由 `settingsSchema` 声明；语义分组 |
| 对象分区（多字段对象） | 轻量小标题 + 可选说明 + 字段行 | 否 | 无卡片外壳、无 chevron、无 `aria-expanded`；只承担视觉分区 |
| 单字段对象 | 一行字段行（父级作为 breadcrumb） | 否 | 不再立组；例如 `site.feed.enable` 显示为「Feed › 启用」一行 |
| 可重复数组项（对象/数组） | 卡片头 + 展开内容 | 是 | 唯一可折叠单元 |
| 纯标量数组 / 字符串数组 | 字段行内行列表 / 标签流 | 否 | 标签数组继续走 `.tag-list + .ui-input` |
| 深层对象（`depth >= 1`） | 展平为字段行 + breadcrumb | 否 | 保持现状，不新增组 |
| 空对象 | 不渲染 | 否 | 如 `font.subsetFonts{}` 不生成空组 |

**分组规则**

- 对象只有在同一 section 下有 **≥ 2 个字段** 时才显示轻量小标题；只有 1 个标量/标量数组子字段时直接展平为字段行，用父级名称做 breadcrumb。
- 只有一个复合子字段（对象/数组）的对象：仍按小标题 + 子内容渲染（保留上下文），但不折叠；空对象跳过。
- 单标量 section 标记为 `bare`：不渲染 `.section-head` 与 `.section-card`，只渲染字段行；chips / 滚动高亮跳过 `bare` section。
- 单复合 key section 继续直接展开（`flatten`），但判定统一收口到 `resolveSections`，`ConfigEditor` 不再维护 `flatten` / `singleObject` / `singleArray` 三套分支。
- 非纯标量数组在 section 内作为对象分区处理（小标题 + 数组卡片），不再套 `renderGroup` 折叠壳；若 section 只有这一个数组 key 则直接展开数组卡片，标题由 section 承担。

### 3.2 折叠规则

**只有可重复数组项可折叠。**

- 默认值：`arr.length <= 1` 时该项展开（单个条目不值得再点一次）；`arr.length >= 2` 时各项默认收起。
- 用户点击后写入显式布尔值，覆盖默认值。
- 状态统一为展开表：

```ts
let itemOpenStates = $state<Record<number, boolean>>({});

function isItemOpen(item: JsonValue, arrLength: number): boolean {
	const id = itemId(item);
	return itemOpenStates[id] ?? arrLength <= 1;
}

function toggleItemOpen(item: JsonValue, arrLength: number) {
	const id = itemId(item);
	itemOpenStates[id] = !isItemOpen(item, arrLength);
}
```

- `itemId` 继续用 `WeakMap` 对象身份：拖拽换位后状态跟着条目走；切换配置项时清空；保存 / 放弃 / 重载替换数据对象后自然回到默认收起态（行为一致）。
- 折叠卡片头：
  - 整块头部（箭头 + 标题 + 摘要）做成一个按钮；拖拽手柄与删除按钮留在独立区域，不触发折叠。
  - 折叠态显示 `itemLabel()` + `itemSummary()` + `hasDirtyUnder([...path, String(i)].join("."))` 的未保存标记。
  - 移动端命中高度 ≥ 44px。
- 数组级批量控制：数组含 ≥ 2 个对象/数组项时，在数组块顶部提供「全部展开 / 全部折叠」；新增 `configExpandAll` / `configCollapseAll` i18n key（6 个语言文件同步）。
- 跳转展开完整路径：重写 `flashPath` effect，按 `target.split(".")` 沿 `data` 向下走，遇到数组下标段时把该下标对应项的 `itemOpenStates[itemId(item)] = true`，逐层展开所有祖先数组项（支持嵌套数组），再滚动 + 高亮。
- 纯字符串标签数组与纯标量数组不参与折叠。

### 3.3 需要删除的旧机制

- 删除 `expandedGroupPaths`、`isGroupExpanded()`、`toggleGroup()`。
- 删除 `renderGroup` 的折叠外壳、`aria-expanded`、摘要与 `groupDirty`；替换为非折叠的对象分区渲染（或单字段展平）。
- 删除 `.config-group-card`、`.config-group-head`、`.config-group-summary`、`.config-group-body`、`.config-group-card.collapsed` 等死样式。
- `groupDirty` 不再需要：字段行已直接可见并有行级未保存标记。

---

## 4. 代码改造清单

### 4.1 `ConfigEditor.svelte`

1. **状态**
   - `collapsedIds` → `itemOpenStates` 展开表（见 3.2）。
   - 切换 `fileKey` 时重置 `itemOpenStates = {}`（沿用现有重置点）。
2. **`renderEntry`**
   - 删除 `depth === 0 → renderGroup` 分支。
   - 对象：多字段 → 渲染 `renderSubgroup`（标题 + 可选 hint + `renderObject`）；单字段且子项为标量/标量数组 → 展平为一行字段（父级 label 作为 breadcrumb）；单字段且子项为复合值 → 非折叠小标题 + 子内容；空对象 → 不渲染。
   - 非标量数组：section 内作为非折叠对象分区 + `renderArray`；单 key section 直接 `renderArray`。
   - `section.bare` 时跳过 section 外壳，直接渲染字段行。
3. **`renderArray`**
   - `collapsed` 改为 `!isItemOpen(item, arr.length)`。
   - 卡片头整体可点（按钮包住箭头 + 标题/摘要），拖拽手柄与删除按钮独立；折叠态显示脏标记；移动端命中区 ≥ 44px。
   - 数组级「全部展开 / 全部折叠」按钮（≥ 2 个对象/数组项时显示）。
4. **`flashPath` effect**
   - 按路径沿 `data` 解析，展开所有祖先数组项后再滚动 + 高亮；不再写 `expandedGroupPaths`。
5. **样式 / i18n**
   - 清理旧 group 折叠样式；新增 `.subgroup` 轻量标题与缩进；`configExpandAll` / `configCollapseAll` 补齐 6 个语言文件。

### 4.2 `settingsSchema.ts`

- `ResolvedSection` 增加 `bare: boolean`：当 `!prefix && present.length === 1` 且该字段值为标量时置 `true`。
- `flatten` 判定统一在 `resolveSections` 内完成：`present.length === 1` 且该字段值为对象/数组时为 `true`，避免 `ConfigEditor` 再重复判断 `singleObject` / `singleArray`。
- `SectionSpec` 约束：一个 section 至少包含 2 个字段或 1 个复合字段；单标量 section 允许存在但按 `bare` 渲染。后续可把语义相邻的单标量 section 合并（如 `comment.basics["type"]` 并入评论提供方分组），但非本次必需。

### 4.3 `SettingsWorkspace.svelte`

- chips / 滚动高亮过滤 `bare` section；`bare` section 的字段行仍保留 `data-config-section` 锚点，避免跳转失效。
- 章节导航与 `ConfigEditor` 继续共用 `resolveSections` 结果，不另算一套。

### 4.4 测试与验证

- 为 `resolveSections` 的 `bare` / `flatten` 判定补单元测试。
- 为 `isItemOpen` 默认规则、路径展开（含嵌套数组）补单元测试或纯函数测试。
- `npx astro check`、`npx vitest run` 通过。

---

## 5. 实施顺序

1. **先改分组呈现**：去对象组折叠 + 单字段对象展平 + 单标量 section 裸渲染 + 空对象跳过。  
   这一步直接解决「首屏一排折叠行」「单个设置项折叠成组」「单字段占一个分组」。
2. **再改数组项折叠**：统一 `itemOpenStates`、默认规则、整头点击、脏标记、批量控制、跳转展开完整路径。
3. **最后清理**：删除旧 group 折叠代码与样式、补 i18n、补测试、回归各配置页。

---

## 6. 验收标准

- `site` 页 `theme` 分组：`themeColor`、`card` 的字段直接可见；`card` 作为轻量小标题 + 2 行字段，不再折叠；`favicon` 仍走专用编辑器。
- `site` 页 `pagination{1}`、`feed{1}`、`anime{1}` 不再出现「一个字段的折叠组」，而是单行字段（带父级 breadcrumb）。
- `wallpaper` 页 `src` / `common` / `overlay` 字段直接可见；`banner{1}`、`fullscreen{1}` 不立组。
- 单标量 section（`comment.type`、`gallery.columnWidth`、`cover-image.enableInPost`、`pio-spine.enable`）不再渲染独立 section 标题 + 卡片，只显示字段行。
- 可重复数组（`apps` 18 项、`sponsor.methods` 4 项、`comment.giscus` 等）：
  - ≥ 2 项时默认收起为摘要卡片，单元素数组默认展开；
  - 点卡片头任意位置可展开/收起；拖拽手柄与删除按钮不误触折叠；
  - 折叠卡片头显示未保存标记；
  - 数组级全部展开/全部折叠正常；
  - 拖拽换位后展开状态跟随条目；保存/放弃/重载后回到默认收起。
- 从 dirty diff 列表或字段搜索跳转到折叠项内字段：自动展开所有祖先数组项并滚动高亮。
- 纯字符串标签数组外观与交互不变。
- 桌面与 390px 宽度下折叠头命中高度 ≥ 44px；`astro check`、`vitest run` 通过。

---

## 7. 明确不做

- 不改变 `siteConfig` / `friendsPageConfig` 等配置的数据结构与读写链路。
- 不恢复预览画布 / 可视化工作台。
- 不按 `arr.length > N` 阈值自动折叠（规则只保留「单元素展开、多项默认收起」）。
- 不把所有输入框藏起来，不改统一输入框规格（`.ui-input` / `.ui-select` / `.ui-search`）。
- 不修改第三方 MD3 技能参考中的条件性建议（`Avoid nested cards unless ...`）；本项目已移除「卡片中不得套卡片」的绝对约束，嵌套卡片按语义需要决定。

---

## 8. 实施结果（2026-12-23）

- `ConfigEditor.svelte`
  - 删除对象组折叠：移除 `expandedGroupPaths` / `isGroupExpanded` / `toggleGroup` / `renderGroup` 折叠外壳及旧 `.config-group-*` 样式。
  - 新增非折叠 `renderSubgroup`（轻量小标题 + 说明 + 字段行，无卡片外壳/无 chevron）；单字段对象展平为带父级 breadcrumb 的字段行；空对象不渲染。
  - 折叠状态统一为 `itemOpenStates` 展开表（`isItemOpen`：`arr.length <= 1` 默认展开，`>= 2` 默认收起）；新增 `setAllItemsOpen` 数组级全部展开/折叠。
  - 数组卡片头整体改为 `.array-card-toggle` 按钮，拖拽手柄与删除按钮独立；折叠态显示未保存标记；移动端命中高度 ≥ 44px。
  - `flashPath` effect 改为沿 `data` 路径展开所有祖先数组项；切换配置项清空展开表。
- `settingsSchema.ts`
  - `ResolvedSection` 新增 `bare`；单标量 section 不画分组标题与卡片，只渲染字段行；单复合 section 统一 `flatten`；空对象不生成空分组且不落入「其他」。
  - 无分组声明的配置页过滤空对象后返回单个 `all` 分组。
- `SettingsWorkspace.svelte`
  - 章节 chips 过滤 `bare` section。
- i18n
  - 新增 `configExpandAll` / `configCollapseAll`，补齐 en / ja / ru / zh_CN / zh_CN_zaku / zh_TW 六个语言文件。
- 测试与验证
  - 新增 `tests/settings-sections.test.ts`（5 个用例覆盖 bare / flatten / 空对象 / 兜底 / 无 schema）。
  - `npx astro check` 0 errors；`npx vitest run` 27 文件 306 用例通过。
  - 浏览器实测：site 页 0 个旧 group、对象分区与单字段展平正常、favicon 专用编辑器正常；sidebar 页 18 个数组项默认收起、批量展开/折叠、卡片头整块点击、折叠态未保存标记、差异清单跳转自动展开并高亮均正常；comment 页 `type` 为 bare 字段行；font 页空 `subsetFonts` 分组已隐藏。
