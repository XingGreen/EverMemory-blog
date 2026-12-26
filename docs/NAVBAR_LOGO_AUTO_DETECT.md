# 导航栏 LOGO 改为按路径自动识别

## 结论

现有配置结构确实存在设计问题：`navbar.logo.type` 是可由 `value` 形态推导出来的冗余字段，而且各个使用该配置的位置判断规则不一致，已经导致真实的行为分叉。改为按路径自动识别是可行的，识别规则清晰，风险主要集中在旧配置兼容和各使用位置统一上，整体属于中等偏小的改造。

## 现有结构

```ts
// src/types/siteConfig.ts
navbar: {
  logo?: {
    type: "icon" | "image" | "url";
    value: string;   // icon 名 / 本地路径 / 远程 URL
    alt?: string;
  };
}
```

目前有 4 处逻辑各自判断 Logo 类型：

| 使用位置 | 当前判断方式 |
| :--- | :--- |
| `Navbar.astro` | `type === "icon"` / `type === "image"`（再按 `/`、`http` 区分 public 与 src）/ `type === "url"` |
| `admin-logo.ts` | 仅对 `type === "image"` 且非 `/`、非 `http` 的值，在 **`src/assets/**`** 中做 glob |
| `schema-image.ts` | `type === "url"` 直接使用；`type === "image"` 一律按 **src 相对路径**解析 |
| `AdminEntryVeil` / `IntroSplash` | 按 `^(https?:|\/)` 判断能否直接作为 `src` |

## 发现的设计问题

1. **`type` 与 `value` 重复，且允许互相矛盾**
   - `https://...`、`/assets/...`、`assets/...`、`material-symbols:home` 本身就能唯一确定来源与渲染方式。
   - 手动选择可能配错：`type: "image"` + `https://...`、`type: "url"` + 本地路径、`type: "icon"` + 图片路径，都不会在保存时报错，但运行时表现异常。
   - 修改路径后如果忘记同步修改 `type`，就会直接失效。

2. **同一个 `image` 类型混合了两种构建语义**
   - `/assets/...` 是 public 路径，不经过 Astro 优化，直接作为 URL 输出；
   - `assets/...` 是 src 相对路径，会走 `import.meta.glob` 打包优化；
   - 后台只给出「本地图片」一个选项和「内容」输入框，用户无法从界面看出两者的区别，也没有图片选择器或上传入口。

3. **使用位置实现不一致（已构成 bug）**
   - `schema-image.ts` 的 `computeSiteLogo()` 对 `type: "image"` 无条件调用 `getLocalImageInfo(logo.value, "", site_url)`：
     - public 路径 `/assets/logo.png` 会被拼成 `/src//assets/logo.png`，找不到文件后返回 `null`，且**不会回退到 favicon**；
     - 远程地址若误配成 `image` 同样会失败。
   - `admin-logo.ts` 只在 `src/assets/**` 中查找图片，而 `Navbar.astro` 在整个 `src/**` 中查找：Logo 放在 `src/images/` 时，前台正常、后台侧栏显示裂图。
   - 协议相对地址 `//cdn...`、`data:` 在不同使用位置的判断也不一致。

4. **后台表单形态不合理**
   - `settingsSchema.ts` 把 `logo.type` 声明为枚举下拉，但 `ENUM_LABELS` 只登记了 `image` / `url`，`icon` 直接显示原始英文 `icon`。
   - 「类型 / 内容 / 图片描述」三个字段平铺展示，用户需要先理解内部渲染模式，再手动填写路径；`alt` 在图标模式下也没有意义。
   - 与已经改造过的 favicon 设置相比，Logo 还停留在纯输入框阶段，没有媒体库选择与实时预览。

## 自动识别规则（建议）

按优先级从高到低匹配 `value`：

1. **空值或纯空白** → 默认图标（`material-symbols:home-pin-outline`）。
2. **远程图片**：`^https?://`、`^//`、`^data:image/` → 直接输出 `src`。
3. **public 本地图片**：以单个 `/` 开头（排除 `//`）→ 使用 `url(value)` 输出，不优化。
4. **src 本地图片**：以 `./`、`../` 开头，或包含路径分隔符/图片扩展名（如 `assets/images/logo.png`）→ 用 `import.meta.glob` 解析优化；找不到时明确回退到 public URL 或默认图标。
5. **图标名**：形如 `collection:name`（`^[a-z0-9-]+:[a-z0-9-]+$`，不含 `/`、`://`、图片扩展名）→ 按 Iconify 图标渲染。
6. **无法识别** → 后台给出校验提示，运行时回退到默认图标。

边界处理：`//cdn` 与 `/assets` 的区分、带 query/hash 的本地路径、相对路径越界（`../../`）、文件不存在时的回退策略。

## 可行性评估

可行性高：

- 识别规则基本无歧义，`icon` 名称（带 `:` 前缀）、远程 URL、public 路径、src 相对路径在形态上互不重叠。
- 数据层可以平滑兼容：保留 `logo.type` 为可选字段；读取时优先按 `value` 自动判断，仅当 `value` 无法判断时才参考旧 `type` 作为兜底；保存时写回 `{ value, alt }` 即可，旧配置无需批量迁移。
- 主要改动集中在统一解析工具、各使用位置改造、后台专用 Logo 编辑器三部分。

## 具体改动清单

### 1. 类型与配置定义

- `src/types/siteConfig.ts`：`logo.type` 改为可选 `type?: "icon" | "image" | "url"`，注释说明按 `value` 自动识别，`type` 仅作旧配置兼容兜底。
- `src/config/siteConfig.ts`：更新 `navbar.logo` 上方三种写法的注释；现有值可保留 `type` 或省略。
- `src/config/data/site.json`：构建快照重新生成时同步（无需手改）。

### 2. 新增统一解析工具

- 新增 `src/utils/logo-utils.ts`（纯函数，客户端/服务端共用，不含 `import.meta.glob`）：
  - `resolveLogoKind(value: string): "icon" | "remote" | "public" | "src" | "default"`
  - `isDirectImageSrc(value: string): boolean`（判断能否直接作为 `<img src>`）
  - 按「自动识别规则」的 6 条优先级实现，含 `//cdn`、`data:`、query/hash、`../../` 越界等边界处理。
- 新增 `tests/logo-utils.test.ts`：覆盖 icon / remote / public / src / 默认 / 无法识别及各类边界。

### 3. 消费端统一（4 处 + 2 处）

- `src/components/layout/Navbar.astro`：移除 `isLocalSrcLogo` 与 4 分支三元，改用 `resolveLogoKind()`；`src` 类走 `import.meta.glob`（范围保持整个 `src/**`），找不到时回退到 public URL 或默认图标。
- `src/utils/admin-logo.ts`：glob 范围由 `../assets/**` 扩到整个 `src/**`（与 `Navbar.astro` 一致）；按 `resolveLogoKind()` 判断，返回值中的 `type` 保留兼容但不再作为判断依据。
- `src/utils/schema-image.ts`：`computeSiteLogo()` 改用统一解析，修复 public 路径与远程地址被当作 src 相对路径导致 `loadLocalImage` 失败且返回 `null` 不回退 favicon 的问题。
- `src/components/admin/AdminEntryVeil.svelte`：用 `isDirectImageSrc()` 替换 `^(https?:|\/)` 判断。
- `src/components/common/IntroSplash.svelte`：用 `isDirectImageSrc()` 替换 `logoType === "url" || /^(https?:|\/)/` 判断。
- `src/pages/setup.astro`：图标校验（`hasIcon`）分支改用 `resolveLogoKind() === "icon"` 触发。

### 4. 后台设置页

- `src/components/admin/settingsSchema.ts`：
  - 从 `ENUM_OPTIONS` 删除 `navbar:logo.type`、`navbar.logo.type`、`logo.type` 三条。
  - 从 `ENUM_LABELS` 删除 `navbar:logo.type#image`、`navbar:logo.type#url`、`site:navbar.logo.type#image`、`site:navbar.logo.type#url` 四条。
  - 保留 `configLogoLocalImage` / `configLogoRemoteImage` 两个 i18n key（供新编辑器提示文案复用或后续清理）。
- `src/config/configFieldLabels.ts` 等：`type` 是通用字段标签（还被 `comment.type` 等使用），**不删除**。
- `src/components/admin/ConfigEditor.svelte`：参照 `site.favicon` 的字段级 override，对 `navbar.logo` 挂接专用编辑器。
- 新增 `src/components/admin/LogoEditor.svelte`：
  - 单一「Logo 来源」输入框（图标名 / 本地路径 / HTTPS 链接），旁附实时预览；
  - 媒体库选择/上传入口（复用 `MediaPicker`），写入 `/...` 或 `assets/...` 路径；
  - `alt` 输入仅在识别为图片（remote / public / src）时显示；
  - 无法识别时给出校验提示。
- `src/i18n/i18nKey.ts` 与 6 个语言文件：按需补齐 Logo 编辑器文案（如来源输入提示、预览标签、校验提示）。

### 5. 兼容与验证

- 读取兼容旧 `type`：仅 `value` 无法识别时参考；保存写回 `{ value, alt }`，省略 `type`。
- 验证：`npx astro check`、`npx vitest run`、浏览器实测设置页 `site` 配置中的 Logo 编辑器与前台导航栏、后台侧栏品牌区、结构化数据 publisher logo。

## 实施结果

改动清单已全部落地：

- **类型与配置**：`src/types/siteConfig.ts` 将 `logo.type` 改为可选并注明自动识别规则；`src/config/siteConfig.ts` 更新注释并省略示例中的 `type`；`src/config/data/site.json` 在下次生成快照时同步。
- **统一解析工具**：新增 `src/utils/logo-utils.ts`（`resolveLogoKind` / `resolveLogoKindWithLegacy` / `isDirectImageSrc` / `DEFAULT_LOGO_ICON`），`tests/logo-utils.test.ts` 12 个用例覆盖全部识别规则与边界。
- **消费端统一**：`Navbar.astro`、`admin-logo.ts`（glob 扩至整个 `src/**`）、`schema-image.ts`、`AdminEntryVeil.svelte`、`IntroSplash.svelte`、`setup.astro` 全部改走统一解析，旧 `type` 仅作兜底。
- **后台设置页**：`settingsSchema.ts` 删除 `logo.type` 枚举与标签（保留 `configLogoLocalImage` / `configLogoRemoteImage` i18n key）；新增 `LogoEditor.svelte`（单一来源输入 + 实时类型徽标与预览 + 复用 `FaviconPicker` 选图/上传 + 图片型才显示 `alt` + 无法识别时校验提示，编辑来源即删除旧 `type`）；`ConfigEditor.svelte` 对 `site` 的 `navbar.logo` 挂接字段级 override。
- **验证**：`npx astro check` 0 errors；`npx vitest run` 28 文件 318 用例通过；浏览器实测前台导航栏图片与 publisher logo、后台侧栏品牌区、设置页 Logo 编辑器（src / remote / icon / 无法识别四种识别分支、alt 显隐、选图弹窗）均正常。

## 说明

上文「具体改动清单」为实施前的评估结论；对应改动已按清单执行完成，见「实施结果」。
