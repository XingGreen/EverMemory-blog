/**
 * 配置里的图片路径 → 后台可用的 URL。
 *
 * 配置文件写的是构建期相对路径（如 `assets/images/avatar.avif`），Astro 会在
 * 构建时把它们改写成带哈希的产物地址；后台是运行时渲染，拿不到那次改写，
 * 直接塞进 <img src> 会 404。
 *
 * 这里用 `import.meta.glob` 在构建期把 src/assets/images 下每个文件的最终 URL
 * 收成一张表，运行时按相对路径查表。只收 URL 字符串，不收图片本身。
 *
 * 已经是绝对地址（远程、data:、以 `/` 开头的 public 路径）的原样返回——
 * 它们不需要构建期改写。
 */

const IMAGE_URLS = import.meta.glob(
	"/src/assets/images/**/*.{avif,webp,jpg,jpeg,png,gif}",
	{ eager: true, query: "?url", import: "default" },
) as Record<string, string>;

export function configImageUrl(value: unknown): string | null {
	if (typeof value !== "string") return null;
	const raw = value.trim();
	if (!raw) return null;

	// 远程地址 / data: / public 下的站内绝对路径：不需要换算
	if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(raw)) return raw;
	if (raw.startsWith("data:") || raw.startsWith("/")) return raw;

	const relative = raw.replace(/^\.\//, "");
	return IMAGE_URLS[`/src/${relative}`] ?? null;
}
