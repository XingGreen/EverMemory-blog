import {
	type AdminRuntimeConfig,
	getAdminRuntimeConfig,
} from "./admin-runtime-config";
import {
	assetPreviewUrl,
	DEFAULT_LOGO_ICON,
	resolveLogoKindWithLegacy,
} from "./logo-utils";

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
 * 图片地址走运行时取图端点（assetPreviewUrl），配置在运行时读取，
 * 不依赖构建期 import.meta.glob，后台重新部署前也能反映最新 Logo 配置。
 */
export async function resolveAdminLogo(
	config?: AdminRuntimeConfig,
): Promise<AdminLogo> {
	const site = (config ?? (await getAdminRuntimeConfig())).site;
	const logo = site.navbar?.logo;
	const rawValue = logo?.value ?? "";
	const kind = resolveLogoKindWithLegacy(rawValue, logo?.type);
	const value = kind === "default" ? DEFAULT_LOGO_ICON : rawValue;
	const alt = logo?.alt ?? site.title;
	const src = assetPreviewUrl(value);

	return {
		type:
			kind === "icon" || kind === "default"
				? "icon"
				: kind === "remote"
					? "url"
					: "image",
		value,
		alt,
		followTheme: Boolean(site.navbar?.followTheme),
		src,
	};
}
