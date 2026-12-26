# 后台图片选择通用方案：src 资源库、隐藏路径与背景图配置重构

## 1. 问题本质

后台图片配置的根因是**「候选图库」「当前选用」被混在同一份配置文件里，且后台媒体体系不覆盖 `src/assets/` 这个主资源库**：

- `src/assets/` 是全站主图片库（20 张：桌面壁纸 9、移动壁纸 7、头像 `avatar.avif`、封面 `cover.avif`、Logo `Forget-me-not.png`），原作者注释明确「推荐 `src` 目录走构建优化」。
- 后台媒体 API `media.ts` 只认 `posts`（`src/content/posts/images`）与 `public` 两个根；`post-asset.ts` 只放行 `src/content/` 与 `public/`。`src/assets/` 列不出、选不到、预览不了。
- 于是 `ConfigEditor.svelte` 里除 `favicon`、`navbar.logo` 外，Logo、壁纸 `src.desktop`/`src.mobile`、头像 `avatar`、封面 `fallback` 全部是裸露的相对路径输入框。
- **背景图尤甚**：`src.desktop` / `src.mobile` 用 `string | string[]` 隐式区分「固定一张」与「多张随机」，没有独立的「指定图片」语义；想固定某张只能把其它候选注释掉（`backgroundWallpaper.ts` 里 `/* d1…d8 */`、只留 `d9.webp` 就是这么来的）。用户要切换背景图必须改源码、动注释，后台无法完成。

## 2. 设计目标

1. **必须有图片选择器**：用户能在后台切换 Logo、桌面壁纸、移动壁纸（及后续所有图片字段），无需编辑配置文件源码。
2. **隐藏相对路径**：图片字段主界面以缩略图与图片名呈现，不把 `assets/...` 相对路径字符串摊给用户。
3. **消灭「注释排除」**：配置结构显式区分「固定指定」与「随机池」，固定某张只需指定它，无需注释其它项。
4. **兼容存量配置与前台渲染**：`resolveLogoKind`、`getBackgroundImages()` 等归一化层统一承接新旧写法，旧配置零迁移。

## 3. 通用基础设施（Logo 与壁纸共用）

### 3.1 `media.ts` 增加 `assets` 根

- `ROOTS` 增加 `assets: "src/assets"`（与 `posts`、`public` 并列）。
- `listDir()` 支持子目录 / 递归列举（覆盖 `DesktopWallpaper/`、`MobileWallpaper/` 等），返回 `path` 保留子目录；`GET` 对 `assets` 根生效。
- `POST` 上传复用 `resolveInRoot("assets", name)`，沿用「本地可写、生产只读」规则，不新增权限模型。

### 3.2 `post-asset.ts` 放行 `src/assets/` 只读预览

- `ALLOWED_PREFIXES` 增加 `src/assets/`，让 `/api/admin/post-asset/?path=src/assets/images/...` 可只读预览（本机读盘 + 只读部署回源 GitHub raw）。
- 写入映射不动（`POST` 仍按 `public/` 保留、其余归 `src/content/`），不会误写 `src/assets/`；新图上传统一走 `media.ts` 的 `assets` 根。
- 路径 ⇄ 资源映射：配置值 `assets/images/x.png`（相对 `src/`，前台 `import.meta.glob` 命中）↔ 预览 URL `/api/admin/post-asset/?path=src/assets/images/x.png`。

### 3.3 通用图片选择器 `AssetPicker.svelte`（新建）

- 数据源 `root=assets`（主）+ 可选 `public`；支持目录筛选、搜索、上传新图。
- 选中回调返回 `{ configValue, previewUrl }`：
  - 选 `src/assets` 图 → `configValue = "assets/images/..."`（保持构建优化，符合原作者推荐）；
  - 选 `public` 图 → `configValue = "/..."`；
  - 远程图 → 折叠「外部链接」填写 URL。
- 这是全站通用的选图入口，Logo、壁纸、头像、封面均复用。

## 4. 背景图配置结构重设计

### 4.1 新旧结构对比

当前（候选与选用混杂，靠注释排除）：

```ts
src: {
  desktop: [
    /* "assets/images/DesktopWallpaper/d1.avif",
       ... d2~d8 ... */
    "assets/images/DesktopWallpaper/d9.webp",
  ],
  mobile: [ /* m1~m6 ... */ "assets/images/MobileWallpaper/m7.jpg" ],
  playerUrl: [...],
}
```

新结构（显式区分「固定指定」与「随机池」，候选库交给文件系统 + 选择器）：

```ts
src: {
  // 固定一张：直接指定，无需注释其它图片
  desktop: { fixed: "assets/images/DesktopWallpaper/d9.webp" },
  // 随机 / 轮播多张（与 fixed 二选一）：
  // desktop: { images: ["assets/images/DesktopWallpaper/d1.avif", "..."] },
  mobile: { fixed: "assets/images/MobileWallpaper/m7.jpg" },
  playerUrl: [...],
}
```

类型定义（`src/types/backgroundWallpaper.ts`）：

```ts
type WallpaperSource =
  | string
  | string[]
  | { fixed?: string; images?: string[] }; // 新写法：fixed 与 images 二选一

src:
  | WallpaperSource
  | {
      desktop?: WallpaperSource;
      mobile?: WallpaperSource;
      playerUrl?: string | string[];
    };
```

- `fixed`：始终显示这一张，语义明确，无需注释其它项。
- `images`：多张候选，配合 `common.carousel.enable` 轮播或每次刷新随机。
- 旧 `string` / `string[]` 写法保留兼容。
- 示例注释里不再出现被注释掉的 d1-d8 / m1-m6 候选列表；候选图由 `AssetPicker` 从 `src/assets/images/DesktopWallpaper/`、`MobileWallpaper/` 自动列举。

### 4.2 归一化层（唯一改动消费端）

`src/utils/layout-utils.ts` 的 `getBackgroundImages()` 作为唯一归一化入口，把 `string` / `string[]` / `{ fixed, images }` 统一成既有返回结构：

```ts
function normalizeSource(src: WallpaperSource | undefined): string[] {
  if (!src) return [];
  if (typeof src === "string") return [src];
  if (Array.isArray(src)) return src;
  if (src.fixed) return [src.fixed];
  return src.images ?? [];
}
```

- `fixed` 视为单元素数组 → `isMultiple = false`（不轮播、每次都显示这一张）；
- `images` 视为多元素数组 → 保留随机 / 轮播行为；
- 返回值形态 `{ desktop, mobile, isMultiple }` 不变，消费端基本零改动；唯 `MainGridLayout.astro` 因 `WallpaperSource` 联合类型新增 `{ fixed, images }`，读取 `playerUrl` 处补了一个 `"playerUrl" in backgroundWallpaper.src` 类型守卫。

### 4.3 后台壁纸图片编辑器

在 `ConfigEditor.svelte` 对 `backgroundWallpaper` 的 `src.desktop` / `src.mobile` 挂接字段级 override，新增 `WallpaperImageEditor.svelte`：

- 顶部模式切换：「固定一张」/「随机多张」。
- 固定模式：当前图片缩略图 + 来源徽标 +「更换图片」按钮（打开 `AssetPicker`）+「恢复默认」；不渲染路径文本。
- 随机模式：已选图片缩略图列表（增删、拖拽排序）+「添加图片」；轮播开关复用 `common.carousel.enable`。
- `playerUrl` 仍走通用数组字段，不在本期改动。

## 5. Logo 编辑器（隐藏路径）

沿用上一版 `LogoEditor.svelte` 方案，改为接入通用 `AssetPicker`：

- 主区：当前 Logo 缩略图预览 + 来源徽标 +「更换图片」主按钮 +「恢复默认」；**不再渲染 `value` 字符串**。
- `alt` 仅图片来源显示；网络图片 URL 与 Iconify 图标收进折叠「高级」，输入控件复用 `.ui-input` / `.ui-btn`。
- 默认 `assets/images/Forget-me-not.png` 通过 `post-asset` 预览，后台立即可见；`resolveLogoKind` 与前台链路不改。

## 6. 具体改动清单

1. `src/pages/api/admin/media.ts`：`ROOTS` 增加 `assets: "src/assets"`；`listDir` 支持子目录 / 递归列举。
2. `src/pages/api/admin/post-asset.ts`：`ALLOWED_PREFIXES` 增加 `src/assets/`（只读预览）。
3. 新增 `src/components/admin/AssetPicker.svelte`：覆盖 `src/assets/` 与 `public/`，支持目录 / 搜索 / 上传，回调 `{ configValue, previewUrl }`。
4. `src/types/backgroundWallpaper.ts`：新增 `WallpaperSource` 与 `{ fixed, images }` 结构，保留旧写法兼容。
5. `src/config/backgroundWallpaper.ts`：默认 `desktop` / `mobile` 改为 `{ fixed: ... }`，清除 `/* d1-d8 */`、`/* m1-m6 */` 注释块，更新注释说明。
6. `src/utils/layout-utils.ts`：`getBackgroundImages()` 增加 `normalizeSource()` 兼容新结构，返回形态不变。
7. 新增 `src/components/admin/WallpaperImageEditor.svelte`：固定 / 随机模式 + `AssetPicker` 选图；`ConfigEditor.svelte` 对 `backgroundWallpaper` 的 `src.desktop` / `src.mobile` 挂接 override。
8. `src/components/admin/LogoEditor.svelte`：去掉路径输入框，改预览卡 + 接入 `AssetPicker`。
9. 验证：`npx astro check`、`npx vitest run`（补 `normalizeSource` 单测）、浏览器实测设置页 Logo 与壁纸（无路径文本、默认图可预览、能列出并选取 `src/assets/` 含子目录图片、上传新图、固定 / 随机切换、恢复默认）与前台导航栏、壁纸渲染。

## 7. 验收标准

- 后台 Logo、桌面壁纸、移动壁纸主界面**不出现相对路径文本**，只显示缩略图与操作按钮，且默认图可正常预览。
- 图片选择器能列出 `src/assets/` 全部图片（含 `DesktopWallpaper/`、`MobileWallpaper/` 子目录）并上传新图。
- **固定某张背景图无需注释其它图片**：在后台切到「固定一张」并点选，配置写入 `{ fixed: "..." }`，前台始终显示该图；切到「随机多张」勾选多张，保持随机 / 轮播行为。
- `getBackgroundImages()` 归一化后消费端零改动；旧 `string` / `string[]` 配置与 `resolveLogoKind` 全部兼容；默认 Logo 配置未迁移。
- 底层媒体能力通用，头像 / 封面等字段后续可复用同一选择器。

## 8. 实施结果（已完成）

上述方案已全部落地并验证：

- **媒体与预览链路**：`media.ts` 增加 `assets` 根并递归列举；`post-asset.ts` 放行 `src/assets/` 只读预览（写入仍限 `src/content/` 与 `public/`）。
- **通用选择器**：`AssetPicker.svelte` 覆盖 `src/assets` 与 `public`，支持目录筛选、搜索、上传、外部链接，回调 `{ configValue, previewUrl }`。
  - 关键实现：`CONFIG_BASE.assets = "src"`，`toConfigValue()` 以 `src/` 为基准剥离前缀，保证 `src/assets/images/...` → 配置值 `assets/images/...`，避免 `toConfigValue()` 误用 `ROOT_DIR.assets` 导致预览 URL 拼成 `src/images/...` 404。
- **壁纸结构与编辑器**：`WallpaperSource` 与 `{ fixed, images }` 落地；`backgroundWallpaper.ts` 默认改为 `fixed` 并清除 d1-d8 / m1-m6 注释块；`layout-utils.ts` 以 `normalizeSource()` 归一化；`MainGridLayout.astro` 补 `playerUrl` 类型守卫；`WallpaperImageEditor.svelte` 提供「固定一张 / 随机多张」与选图，失败状态按预览 URL 记录并用 `{#key preview}` 强制重建图片元素，避免换图后旧失败标记锁死新图。
- **Logo 编辑器**：`LogoEditor.svelte` 去掉常驻路径输入框，改缩略图预览 + 来源徽标 +「更换图片 / 恢复默认」，网络 URL 与 Iconify 图标折叠进「高级」；默认配置 `assets/images/Forget-me-not.png` 未迁移。
- **接线**：`ConfigEditor.svelte` 对 `wallpaper` 的 `src.desktop` / `src.mobile` 挂接 `WallpaperImageEditor`（按目录 `images/DesktopWallpaper` / `images/MobileWallpaper` 筛选）。
- **测试**：新增 `tests/wallpaper-source.test.ts`（8 用例，覆盖 `normalizeSource()` 与 `assetPreviewUrl()`）；`tests/logo-utils.test.ts`（12 用例）。
- **验证结果**：
  - `npx astro check`：0 errors；`npx vitest run`：29 文件 / 326 用例全通过；本次实现文件 Biome 全通过。
  - 浏览器实测：前台 Logo（`Forget-me-not.png`）、桌面壁纸（`d9.webp`）、移动壁纸（`m7.jpg`）正常；后台 Logo 与壁纸主界面无路径文本、默认图可预览、选图（含子目录）与固定/随机切换正常，`d1.avif` / `d2.avif` 缩略图加载正常。
  - 上传链路实测：`POST /api/admin/media/`（`root=assets`, `name=images/...`）成功写入 `src/assets/images/...`，`/api/admin/post-asset/?path=src/assets/images/...` 返回 `200 image/png`，媒体列举可见；测试文件已清理。

## 9. 后续收窄：禁外链 + 职责边界（2026-12-26）

§3.3 初版把「外部链接」与「public 根」一并开放给所有调用方，带来两个问题：
Logo / 壁纸是站点自有资源，外链会让构建优化失效、离线构建与图片可用性不可控；
`public` 根混入候选后，`favicon.ico` 等静态资源会误入 Logo 与壁纸候选，上传也可能落到 `public/` 根。

收窄后的约定：

- `AssetPicker.svelte` 新增 `allowExternal`（默认 `true`），为 `false` 时不渲染「使用外部链接」区，`pickExternal()` 直接返回；`roots` 只传单个时自动隐藏根切换页签，且打开时若 `activeRoot` 不在 `roots` 内会回落到首个根。
- **Logo**（`LogoEditor.svelte`）：`roots={["assets"]}`、`allowExternal={false}`；「高级」区去掉网络图片链接，只保留 Iconify 图标名输入框，按 `前缀:名称`（小写字母、数字、连字符）校验，非法时提示且不写入，失焦丢弃非法草稿。旧配置里的远程图片仍可读取与显示，高级区会提示它将被站内资源替换。
- **壁纸**（`WallpaperImageEditor.svelte`）：同样 `roots={["assets"]}`、`allowExternal={false}`，候选只来自 `src/assets`。
- **站点图标**（`FaviconPicker.svelte`）：移除「使用外部链接」入口——favicon 必须落在 `public/favicon/` 才能被构建产物与 manifest 引用；该组件本来就只列 `public/favicon/`。
- 职责边界：`src/assets/` 承载可优化的站点自有图片（Logo、壁纸、封面、头像），由 `AssetPicker`（`assets` 根）管理；`public/` 只放必须原样输出的静态文件（favicon、robots 等），仍可通过媒体库管理，但不再作为 Logo / 壁纸的候选来源。
