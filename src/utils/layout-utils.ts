import { backgroundWallpaper } from "../config";
import type { WallpaperSource } from "../types/backgroundWallpaper";

/** 把 string / string[] / { fixed, images } 统一归一化为图片数组 */
export const normalizeSource = (src: WallpaperSource | undefined): string[] => {
	if (!src) return [];
	if (typeof src === "string") return [src];
	if (Array.isArray(src)) return src;
	if (src.fixed) return [src.fixed];
	return src.images ?? [];
};

// 类型守卫函数：区分「按端分别配置」与「单一来源」
export const isBannerSrcObject = (
	src:
		| WallpaperSource
		| {
				desktop?: WallpaperSource;
				mobile?: WallpaperSource;
				playerUrl?: string | string[];
		  },
): src is {
	desktop?: WallpaperSource;
	mobile?: WallpaperSource;
	playerUrl?: string | string[];
} => {
	return (
		typeof src === "object" &&
		src !== null &&
		!Array.isArray(src) &&
		("desktop" in src || "mobile" in src || "playerUrl" in src)
	);
};

// 背景图片处理工具函数
// 返回所有配置的图片（用于构建时渲染所有图片）
export const getBackgroundImages = () => {
	const bgSrc = backgroundWallpaper.src;

	if (isBannerSrcObject(bgSrc)) {
		const desktopImages = normalizeSource(bgSrc.desktop);
		const mobileImages = normalizeSource(bgSrc.mobile);
		return {
			desktop: desktopImages.length > 0 ? desktopImages : mobileImages,
			mobile: mobileImages.length > 0 ? mobileImages : desktopImages,
			isMultiple: desktopImages.length > 1 || mobileImages.length > 1,
		};
	}
	// 如果是单一来源（字符串 / 数组 / { fixed, images }），同时用于桌面端和移动端
	const images = normalizeSource(bgSrc as WallpaperSource);
	return {
		desktop: images,
		mobile: images,
		isMultiple: images.length > 1,
	};
};

// 获取默认背景图片（返回第一张，用于 SEO 等场景）
export const getDefaultBackground = (): string => {
	const images = getBackgroundImages();
	return images.desktop[0] || images.mobile[0] || "";
};

// 检查是否为首页
export const isHomePage = (pathname: string): boolean => {
	// 获取 base URL
	const baseUrl = import.meta.env.BASE_URL || "/";
	const baseUrlNoSlash = baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;

	if (pathname === baseUrl) return true;
	if (pathname === baseUrlNoSlash) return true;
	if (pathname === "/") return true;

	return false;
};

// 获取横幅偏移量
export const getBannerOffset = (position = "center") => {
	const bannerOffsetByPosition = {
		top: "100vh",
		center: "50vh",
		bottom: "0",
	};
	return (
		bannerOffsetByPosition[position as keyof typeof bannerOffsetByPosition] ||
		"50vh"
	);
};
