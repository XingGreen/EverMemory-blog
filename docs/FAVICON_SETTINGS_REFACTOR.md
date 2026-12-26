# 标签页图标（Favicon）设置重构方案

## 1. 现状与问题

当前 `siteConfig.favicon` 是 `Array<{ src: string; theme?: "light" | "dark"; sizes?: string }>`，
在设置页里完全交给 `ConfigEditor.svelte` 的通用「对象数组」渲染。由此产生：

1. **没有图片选择器**：`src` 只是一个相对路径文本输入框，用户必须自己知道文件放在
   `public/favicon/` 下并手写 `/favicon/xxx.png`，比直接改 IDE 还麻烦。
2. **没有预览**：改完前不知道图标长什么样、当前尺寸是多少。
3. **`theme` 与 `sizes` 都是手工字段**：主题是下拉/输入，尺寸是手填字符串 `"32x32"`，
   容易填错、填重，且与图片真实像素脱节。
4. **交互形态不合理**：一个「网站图标」被拆成 9 条结构相同的对象卡片，字段全是输入框；
   通用数组的折叠/展开逻辑还让首屏变成一叠折叠行（与折叠方案讨论中的问题同源）。
5. **基础设施缺口**：现有 `MediaPicker.svelte` 只列 `src/content/posts/images`（`root=posts`），
   无上传；`/api/admin/media/` 只平铺列目录、不列 `public/favicon` 子目录，且 `ALLOWED_EXT`
   不含 `.ico`，而默认图标里就有 `favicon.ico`。

结论：`favicon` 不是通用数组，而是一个有明确语义的「站点图标槽位」，应给它一个**专用编辑器**，
而不是继续在通用数组表单上打补丁。

---

## 2. 目标与非目标

### 目标
- 用专用 `FaviconEditor` 取代 `favicon` 的通用数组渲染，不再出现折叠卡片堆叠。
- 插入/更换图标通过图片选择器完成：从媒体库选、或直接上传本地文件；主界面不再暴露路径输入框。
- 主题模式由「分组」自动决定，用户不需要手动选。
- 尺寸由图片本身自动推导并展示，不再让用户手填。
- 数据结构保持兼容，前台 `Layout.astro`、`schema-image.ts` 不需要改。

### 非目标（本期不做）
- 不在线裁剪/自动生成多尺寸（可作为后续用 sharp 生成 32/180/192 的增强项）。
- 不改变前台 `<link rel="icon">` 的输出语义与现有字段。
- 不重构通用 `ConfigEditor` 的数组渲染（只加一个字段级 override 入口）。

---

## 3. 交互设计

### 3.1 整体结构：按主题分组的图标瓦片

把 `favicon` 字段渲染为一个常显面板，内部按「浏览器如何使用」分成三组，
**分组即主题，组内不再有 theme 字段**：

```
标签页图标
  实时预览：[亮色标签页] [暗色标签页]        （可选，取 32px 图标渲染）

  通用（所有主题）
    ┌─────────┐
    │ ico 预览 │  favicon.ico        更换  删除
    │         │  多尺寸 ICO
    └─────────┘
    [ ＋ 添加通用图标 ]

  亮色模式（prefers-color-scheme: light）
    ┌─────────┐  ┌─────────┐  ┌─────────┐
    │ 32 预览  │  │ 180 预览 │  │ 192 预览 │ ...
    │ 32×32    │  │ 180×180  │  │ 192×192  │
    │ light-32 │  │ light-180│  │ light-192│
    │ 更换 删除 │  │ 更换 删除 │  │ 更换 删除 │
    └─────────┘  └─────────┘  └─────────┘
    [ ＋ 添加亮色图标 ]

  暗色模式（prefers-color-scheme: dark）
    ...同亮色
```

- 瓦片显示：缩略图（放在浅/深中性底上以便看清透明图）、自动识别的尺寸徽标、文件名；
  悬停/点击展开操作：更换、删除。
- 每个分组内的「＋ 添加…」按钮打开图片选择器，选中后自动写入该组的 `theme`。
- 空状态给出继承说明：例如亮色组为空时提示「未配置亮色图标时，亮色模式会回退到通用图标」。
- 数据顺序保持不变；UI 只按 `theme` 过滤展示，避免保存时无谓重排造成大 diff。
- 同组内出现相同 `sizes` 时给出非阻断提示（「同主题已有 32×32 图标」），不禁止保存。

### 3.2 图片选择器（新增 `AssetPicker` / 扩展 `MediaPicker`）

现有 `MediaPicker` 是文章场景专用（只读 `posts` 根、返回仓库路径、无上传）。建议抽出
一个可配置的资产选择器供两处复用，或给 `MediaPicker` 增加 `scope` 参数，避免复制一份：

| 能力 | 说明 |
| --- | --- |
| 来源 | 默认列 `public/favicon/`（favicon 场景），也允许切换到 `public/` 其它已有图片 |
| 展示 | 网格缩略图 + 文件名 + 真实尺寸（复用媒体 API 已返回的 `width/height`） |
| 选择 | 点选即回调，关闭弹窗；输出为站点可用的 `/favicon/xxx.png`（public 相对 URL） |
| 上传 | 弹窗内提供「上传新图片」：本地选文件 → 预览与尺寸检测 → 命名 → 上传到 `public/favicon/` → 自动选中 |
| 格式 | `.ico / .png / .svg / .webp / .jpg / .jpeg / .avif`；`.ico` 需补进 `ALLOWED_EXT` |
| 冲突 | 同名返回 409 时在弹窗内提示并允许改名，或提供明确的「覆盖」二次确认 |
| 只读环境 | 生产/远程只读时隐藏上传，只允许选择已有资源 |
| 外部链接 | 作为折叠的「高级」项保留：`https://...` 直接作为 `src`（前台已支持），不占主流程 |

**后端配套（最小改动）**：
- `GET /api/admin/media/` 增加可选 `dir` 参数（如 `dir=favicon`），用于列出 `public` 下子目录；
  返回项带可直接用于 `<img>` 的 URL（`public` 根去掉前缀即可）。
- `ALLOWED_EXT` 增加 `.ico`；上传沿用现有 `POST` 的 `root=public` + `name=favicon/<file>`，
  已有路径校验与建目录逻辑可直接复用。
- 上传体积上限（建议 512KB～1MB）与扩展名白名单在前端/服务端双重校验。

### 3.3 尺寸自动推导逻辑

不提供手填 `sizes` 的输入框，改为按文件类型自动得出，并以只读徽标展示：

| 类型 | `sizes` 取值 | 说明 |
| --- | --- | --- |
| PNG / JPG / WebP / AVIF | `${naturalWidth}x${naturalHeight}` | 优先用媒体 API 返回的宽高；上传时用浏览器 `Image`/`createImageBitmap` 读取真实像素 |
| SVG | `"any"` | 矢量图标的标准写法；`schema-image.ts` 的 `parseSizes` 对 `any` 返回 null，不会误用 |
| ICO | 不写 `sizes`（字段省略） | ICO 可包含多尺寸，交给浏览器自行选择；前台 `sizes={undefined}` 不输出该属性 |

- 若图片尺寸读取失败（损坏文件/跨域 URL）：不阻塞添加，显示「尺寸未知」提示，`sizes` 省略。
- 添加时若用户选了与目标组现有项同尺寸的图，给出重复提示但仍允许。
- 界面在分组标题旁给出推荐尺寸提示（如「建议 32 / 180 / 192」），不强制。

### 3.4 主题逻辑

- 主题不是用户逐项填写的属性，而是**由所在分组决定**：
  - 通用组 → 不写 `theme`（前台不输出 `media`，对所有配色生效）；
  - 亮色组 → `theme: "light"`；
  - 暗色组 → `theme: "dark"`。
- 读取旧数据时按现有 `theme` 值归组；无 `theme` 的归通用组。用户要改主题，只需在目标组
  重新添加（或提供「移动到…」次级操作，本期可不做）。
- 不再出现主题下拉框/文本输入框。

---

## 4. 数据模型与兼容性

存储结构保持不变：

```ts
favicon: Array<{
  src: string;              // public 相对 URL，如 /favicon/favicon-light-32.png
  theme?: "light" | "dark"; // 通用项省略
  sizes?: string;           // "32x32" | "any" | 省略（ICO/未知）
}>
```

- `src/layouts/Layout.astro` 现有渲染逻辑（`sizes`、`media` 条件输出）无需改动。
- `src/utils/schema-image.ts` 的 `parseSizes` 只识别 `^\d+x\d+$`，`any`/缺省均安全回退。
- `src/constants/icon.ts` 默认图标不受影响。
- 保存仍走现有 `/api/admin/configs/site/` 与配置序列化器，无需新增接口。
- 仅新增字段级渲染入口：在 `ConfigEditor` 中按路径覆盖（如 `favicon` → `FaviconEditor`），
  `onChange` 写回原数组路径，复用现有的脏检查、差异清单、单字段重置与保存栏。

---

## 5. 代码改动清单

| 文件 | 改动 |
| --- | --- |
| `src/components/admin/FaviconEditor.svelte`（新增） | 三组瓦片 UI、预览、添加/更换/删除、自动尺寸、重复提示、调用选择器 |
| `src/components/admin/AssetPicker.svelte`（新增）或扩展 `MediaPicker.svelte` | 支持 `public/favicon` 列举、上传、尺寸读取、URL 输出 |
| `src/components/admin/ConfigEditor.svelte` | 增加字段路径 override 钩子，`favicon` 字段交给 `FaviconEditor`；不再用通用数组卡片渲染它 |
| `src/pages/api/admin/media.ts` | GET 支持 `dir` 子目录；`ALLOWED_EXT` 增加 `.ico`；上传大小校验；返回可展示 URL |
| `src/i18n/i18nKey.ts` 与各语言文件 | 新增分组标题、空状态、上传/替换/尺寸提示等文案 |
| `src/config/configFieldLabels*.ts`（可选） | 差异清单里的 favicon 字段展示更可读的标签 |

---

## 6. 实施顺序与验收标准

### 阶段一：核心可用
1. 扩展媒体 API（子目录列举 + `.ico` + 上传上限）。
2. 实现 `AssetPicker` 的 favicon 场景：选择、上传、返回 URL 与尺寸。
3. 实现 `FaviconEditor` 三组瓦片 + 自动 `theme`/`sizes`，接入 `ConfigEditor` 的字段 override。
4. 文案补齐。

### 验收
- 设置页不再把 favicon 渲染成折叠的对象数组卡片；三组图标平铺可见。
- 添加图标全程无需输入路径：选图或上传后即出现瓦片，带缩略图与自动尺寸徽标。
- 亮/暗/通用分组与保存后的 `siteConfig.favicon` 数据对应正确；现有默认数据打开无变化。
- 上传的 PNG 自动写入真实 `sizes`；SVG 写 `any`；ICO 不写 `sizes`。
- 保存后 `npx astro check` 无新增错误，前台生成的 `<link rel="icon">` 与改动前一致。
- 折叠/展开问题不再作用于 favicon（因为不再走通用数组折叠卡片）。

---

## 7. 实施结果（已落地，按原意修正）

按第 3 轮复核的原作者意图实现，和初版方案有差异的地方以「保留数组语义」为准：

- **专用编辑器**：`src/components/admin/FaviconEditor.svelte`
  - 三组瓦片（通用 / 亮色 / 暗色），分组只是呈现，`theme` 由分组自动写入或省略。
  - 瓦片显示缩略图、文件名、`sizes` 徽标；支持「更换 / 删除」、组内拖拽换位（含方向键换位）。
  - 空数组时提示「前台回退默认图标（defaultFavicons）」；开启 OG 图片但缺少 PNG 时给出非阻断提示。
  - 折叠的「高级设置」保留手动 `src`、主题下拉、`sizes` 覆盖（支持 `any` / 多尺寸 / 留空）、外部链接与原始列表编辑。
- **图片选择器**：`src/components/admin/FaviconPicker.svelte`
  - 列举 `public/favicon/` 已有图标（含 `.ico`，带缩略图与真实尺寸）；
  - 支持本地上传（≤2MB，ico/png/svg/webp/jpg/avif），上传前展示预览与自动尺寸，保存到 `public/favicon/`；
  - 支持折叠的外部链接入口；只读环境隐藏上传。
- **自动尺寸**：`src/components/admin/favicon-utils.ts`
  - 位图按真实像素写 `WxH`，SVG 写 `any`，ICO 省略 `sizes`，识别失败时省略。
- **接入方式**：`ConfigEditor.svelte` 对 `site` 配置的 `favicon` 路径做字段级 override，复用现有脏状态/重置/保存机制。
- **后端**：`src/pages/api/admin/media.ts`
  - `GET` 增加 `dir` 参数以列举 `public` 子目录（如 `dir=favicon`）；
  - `ALLOWED_EXT` 增加 `.ico`；上传增加 5MB 上限。
- 存储结构仍为 `Array<{ src, theme?, sizes? }>`，`Layout.astro`、`schema-image.ts`、`defaultFavicons` 未改。
- 验证：`astro check` 0 errors，`vitest run` 301 项通过；浏览器实测选择已有图标、上传、自动尺寸、分组、拖拽换位与高级面板正常。
