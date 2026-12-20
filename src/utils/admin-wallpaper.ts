import { getBackgroundImages } from "@/utils/layout-utils";

/**
 * 后台壁纸的图片来源（跟随前台时使用）。
 *
 * 前台壁纸支持三种写法：public 路径（`/assets/...`）、远程 URL、
 * `src/assets/...` 相对路径。前两种原样可用；第三种必须经 Vite 解析成产物 URL，
 * 否则 CSS 里拿到的是源码相对路径，浏览器请求 404。
 * 与 resolveAvatarUrl 同一套做法：eager glob + `?url`。
 */
const wallpaperAssets = import.meta.glob(
	"/src/assets/images/**/*.{avif,webp,jpg,jpeg,png,gif}",
	{ eager: true, query: "?url", import: "default" },
) as Record<string, string>;

function toUrl(src: string): string {
	if (!src) return "";
	if (src.startsWith("http") || src.startsWith("/")) return src;
	return wallpaperAssets[`/src/${src}`] || "";
}

/**
 * 解析前台壁纸的首张图（桌面 / 移动），供后台外壳铺底。
 * 前台配置允许数组，后台只取第一张——后台不需要轮播。
 */
export function resolveAdminWallpaper(): { desktop: string; mobile: string } {
	const images = getBackgroundImages();
	return {
		desktop: toUrl(images.desktop[0] ?? ""),
		mobile: toUrl(images.mobile[0] ?? ""),
	};
}
