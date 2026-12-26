/**
 * 导航栏 LOGO 来源识别（纯函数，客户端 / 服务端共用，不含 import.meta.glob 或 node 依赖）。
 *
 * siteConfig.navbar.logo 的旧形态是 { type, value, alt }，由用户手选
 * type（icon / image / url）决定渲染方式；但 value 本身已能唯一确定来源，
 * type 冗余且容易与 value 矛盾（如 type=image 配 https 链接、type=url 配本地路径）。
 * 这里按 value 形态自动推导来源，供前台 Navbar、后台侧栏品牌区、
 * 结构化数据 publisher logo、开屏遮罩等共用同一套判断。
 */

/** 图标名 / 远程图 / public 图 / src 图 / 默认图标 */
export type LogoKind = "icon" | "remote" | "public" | "src" | "default";

/** 旧配置里的可选类型，仅作无法识别时的兜底参考 */
export type LegacyLogoType = "icon" | "image" | "url" | null | undefined;

/** 默认图标（与 Navbar.astro 的兜底一致） */
export const DEFAULT_LOGO_ICON = "material-symbols:home-pin-outline";

const IMAGE_EXT = /\.(png|jpe?g|webp|avif|gif|svg|ico)(?:[?#].*)?$/i;
const ICON_NAME = /^[a-z0-9-]+:[a-z0-9_-]+$/i;

/**
 * 按 value 形态推导 Logo 来源，按优先级从高到低：
 * 1. 空值 / 纯空白 → default
 * 2. 远程图片（http: / https: / 协议相对 // / data:image/）→ remote
 * 3. public 本地图片（单个 / 开头，排除 //）→ public
 * 4. src 本地图片（./、../ 开头，或含路径分隔符 / 图片扩展名）→ src
 * 5. Iconify 图标名（collection:name）→ icon
 * 6. 其余 → default
 */
export function resolveLogoKind(raw: string | null | undefined): LogoKind {
	const value = (raw ?? "").trim();
	if (!value) return "default";
	if (/^(?:https?:)?\/\//i.test(value) || /^data:image\//i.test(value)) {
		return "remote";
	}
	if (value.startsWith("/")) return "public";
	if (
		value.startsWith("./") ||
		value.startsWith("../") ||
		value.includes("/") ||
		IMAGE_EXT.test(value)
	) {
		return "src";
	}
	if (ICON_NAME.test(value)) return "icon";
	return "default";
}

/**
 * 兼容旧配置：仅当 value 无法识别时参考旧 type 兜底。
 * 旧 type=icon 且 value 非图片路径时按图标处理；image / url 无有效 value 时仍回落默认。
 */
export function resolveLogoKindWithLegacy(
	raw: string | null | undefined,
	legacyType?: LegacyLogoType,
): LogoKind {
	const kind = resolveLogoKind(raw);
	if (kind !== "default") return kind;
	if (legacyType === "icon" && (raw ?? "").trim()) return "icon";
	return "default";
}

/** 能否直接作为 <img src>（remote / public 无需 import.meta.glob 解析） */
export function isDirectImageSrc(raw: string | null | undefined): boolean {
	const kind = resolveLogoKind(raw);
	return kind === "remote" || kind === "public";
}

/**
 * 把配置里的图片路径转成后台可预览的 URL（客户端 / 服务端共用）。
 * - remote 直接返回原地址
 * - public（/...）走 post-asset 的 public/... 映射
 * - src（assets/...）走 post-asset 的 src/assets/... 映射
 * - 图标 / 默认 / 空值返回 null（由调用方渲染 Iconify 图标）
 */
export function assetPreviewUrl(raw: string | null | undefined): string | null {
	const value = (raw ?? "").trim();
	const kind = resolveLogoKind(value);
	if (kind === "remote") return value;
	if (kind === "public") {
		return `/api/admin/post-asset/?path=${encodeURIComponent(`public${value}`)}`;
	}
	if (kind === "src") {
		return `/api/admin/post-asset/?path=${encodeURIComponent(`src/${value}`)}`;
	}
	return null;
}
