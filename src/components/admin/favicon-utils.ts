/**
 * Favicon 编辑器的纯函数与类型。
 *
 * 存储结构沿用 siteConfig.favicon 的原设计：
 * 数组逐项映射 `<link rel="icon">`，theme/sizes 都是可选透传属性。
 * 编辑器里的「分组」只是呈现方式，不改变底层数组语义。
 */
export type FaviconTheme = "light" | "dark";
export type FaviconGroupKey = "general" | "light" | "dark";

export type FaviconItem = {
	src: string;
	theme?: FaviconTheme;
	sizes?: string;
};

export const FAVICON_ACCEPT = ".ico,.png,.svg,.webp,.jpg,.jpeg,.avif";
export const FAVICON_EXTENSIONS = new Set([
	"ico",
	"png",
	"svg",
	"webp",
	"jpg",
	"jpeg",
	"avif",
]);
export const FAVICON_UPLOAD_MAX_BYTES = 2 * 1024 * 1024;

export function faviconGroupOf(item: FaviconItem): FaviconGroupKey {
	return item.theme === "light" || item.theme === "dark"
		? item.theme
		: "general";
}

export function isRemoteFavicon(src: string): boolean {
	return /^(https?:)?\/\//i.test(src) || src.startsWith("data:");
}

/** 从 src 取展示用文件名（远程取 host + 末段，本地取末段） */
export function faviconFileName(src: string): string {
	if (!src) return "未设置";
	if (isRemoteFavicon(src)) {
		try {
			const url = new URL(src, "http://local");
			const base = url.pathname.split("/").filter(Boolean).pop();
			return base ? `${url.host}/${base}` : url.host;
		} catch {
			return src;
		}
	}
	const clean = src.split(/[?#]/)[0];
	return clean.split("/").filter(Boolean).pop() || src;
}

export function faviconExt(src: string): string {
	const clean = src.split(/[?#]/)[0].toLowerCase();
	const match = clean.match(/\.([a-z0-9]+)$/);
	return match?.[1] ?? "";
}

/** public 根下的仓库路径转站点 URL（`public/favicon/x.png` → `/favicon/x.png`） */
export function publicPathToUrl(repoPath: string): string {
	const clean = repoPath.replace(/\\/g, "/");
	return clean.startsWith("public/")
		? `/${clean.slice("public/".length)}`
		: clean;
}

/**
 * 按文件类型与真实像素推导 sizes（HTML `<link sizes>` 属性值）：
 * - SVG → "any"
 * - ICO → 省略（ICO 可内含多尺寸，交给浏览器选择）
 * - 位图且已知宽高 → "WxH"
 * - 未知 → 省略
 */
export function inferFaviconSizes(
	src: string,
	width?: number | null,
	height?: number | null,
): string | undefined {
	const ext = faviconExt(src);
	if (ext === "svg") return "any";
	if (ext === "ico") return undefined;
	if (width && height && width > 0 && height > 0) {
		return `${width}x${height}`;
	}
	return undefined;
}

export function isAllowedFaviconFile(name: string): boolean {
	const ext = name.split(".").pop()?.toLowerCase() ?? "";
	return FAVICON_EXTENSIONS.has(ext);
}

/** 清理上传文件名：去目录、只留安全字符，缺扩展名时保留原名 */
export function sanitizeFaviconFileName(raw: string): string {
	const base = raw.replace(/\\/g, "/").split("/").pop() ?? "";
	const cleaned = base
		.trim()
		.replace(/[^a-zA-Z0-9._-]+/g, "-")
		.replace(/^-+|-+$/g, "");
	return cleaned || "favicon";
}
