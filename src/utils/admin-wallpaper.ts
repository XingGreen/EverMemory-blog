import type { WallpaperSource } from "@/types/backgroundWallpaper";
import {
	type AdminRuntimeConfig,
	getAdminRuntimeConfig,
	resolveAdminConfigAsset,
} from "./admin-runtime-config";

function normalizeSource(src: WallpaperSource | undefined): string[] {
	if (!src) return [];
	if (typeof src === "string") return [src];
	if (Array.isArray(src)) return src;
	if (src.fixed) return [src.fixed];
	return src.images ?? [];
}

type BannerSrcObject = {
	desktop?: WallpaperSource;
	mobile?: WallpaperSource;
	playerUrl?: string | string[];
};

function isBannerSrcObject(src: unknown): src is BannerSrcObject {
	return (
		typeof src === "object" &&
		src !== null &&
		!Array.isArray(src) &&
		("desktop" in src || "mobile" in src || "playerUrl" in src)
	);
}

/**
 * 解析前台壁纸的首张图（桌面 / 移动），供后台外壳铺底。
 * 配置在运行时读取；前台配置允许数组，后台只取第一张——后台不需要轮播。
 * 相对 src 路径走运行时取图端点，不依赖构建期 glob。
 */
export async function resolveAdminWallpaper(
	config?: AdminRuntimeConfig,
): Promise<{ desktop: string; mobile: string }> {
	const wallpaper = (config ?? (await getAdminRuntimeConfig())).wallpaper;
	const bgSrc = wallpaper.src as unknown;
	let desktop: string[] = [];
	let mobile: string[] = [];
	if (isBannerSrcObject(bgSrc)) {
		const desktopImages = normalizeSource(bgSrc.desktop);
		const mobileImages = normalizeSource(bgSrc.mobile);
		desktop = desktopImages.length > 0 ? desktopImages : mobileImages;
		mobile = mobileImages.length > 0 ? mobileImages : desktopImages;
	} else {
		const images = normalizeSource(bgSrc as WallpaperSource | undefined);
		desktop = images;
		mobile = images;
	}
	return {
		desktop: resolveAdminConfigAsset(desktop[0] ?? ""),
		mobile: resolveAdminConfigAsset(mobile[0] ?? ""),
	};
}
