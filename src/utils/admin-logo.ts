import path from "node:path";
import type { ImageMetadata } from "astro";
import { siteConfig } from "@/config/siteConfig";
import {
	DEFAULT_LOGO_ICON,
	resolveLogoKindWithLegacy,
} from "@/utils/logo-utils";

export type AdminLogo = {
	/** 兼容旧字段：由自动识别结果映射回旧三态，供仍按 type 分支的调用方使用 */
	type: "icon" | "image" | "url";
	value: string;
	alt: string;
	followTheme: boolean;
	src: string | null;
};

/**
 * 解析前台导航栏 Logo（siteConfig.navbar.logo）供后台侧边栏品牌区复用。
 * 与 Navbar.astro 同一套自动识别逻辑：按 value 形态推导来源，旧 type 仅作兜底；
 * src 目录图片走 import.meta.glob 取优化后的 URL，查找范围覆盖整个 src/，
 * 路径不硬编码——增删/改名图片只需改 siteConfig。
 */
export async function resolveAdminLogo(): Promise<AdminLogo> {
	const logo = siteConfig.navbar.logo;
	const rawValue = logo?.value ?? "";
	const kind = resolveLogoKindWithLegacy(rawValue, logo?.type);
	const value = kind === "default" ? DEFAULT_LOGO_ICON : rawValue;
	const alt = logo?.alt ?? siteConfig.title;
	let src: string | null = null;

	if (kind === "src") {
		const files = import.meta.glob<ImageMetadata>(
			"../**/*.{png,jpg,jpeg,webp,avif,gif,svg}",
			{ import: "default" },
		);
		const normalizedPath = path
			.normalize(path.join("../", value))
			.replace(/\\/g, "/");
		const file = files[normalizedPath];
		if (file) {
			src = (await file()).src;
		}
	}

	return {
		type:
			kind === "icon" || kind === "default"
				? "icon"
				: kind === "remote"
					? "url"
					: "image",
		value,
		alt,
		followTheme: Boolean(siteConfig.navbar.followTheme),
		src,
	};
}
