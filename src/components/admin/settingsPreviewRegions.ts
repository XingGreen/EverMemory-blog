/**
 * 设置页预览的区域映射。
 *
 * 画布只暴露「具名锚点」，每个页面自己把锚点映射到本文件的字段路径。
 * 这样同一块区域在不同页面可以指向不同字段（导航菜单在 site 页是 pages、
 * 在 navbar 页是 links），而画布组件不需要知道任何配置语义。
 *
 * 只收录「首页上确实有对应位置」的配置项：analytics / plantuml / license /
 * admin / code-theme / music / friends / comment / announcement / gallery /
 * app / sponsor / pio-* 在首页没有可见区域；footer / footer-html 的内容来自
 * 原始 HTML 文件，画布只能画到「首页首屏 + 文章列表」，不伪造页脚；
 * cover-image 的字段只作用于文章详情页——这些都不挂画布。
 */
import I18nKey from "@/i18n/i18nKey";
import { getConfigLabelKey } from "@/utils/admin-settings";

export type PreviewRegion = {
	/** 画布上的具名锚点；没有锚点的项只能靠下方按钮定位 */
	anchor?: string;
	/** 按钮文案的 i18n 键；没给时退回字段标签 */
	labelKey?: I18nKey;
	/** configFieldLabel 的键，决定按钮文案 */
	field?: string;
	/** 本配置文件内的字段路径，与 ConfigEditor 的 data-config-path 对齐 */
	path: string;
};

export const PREVIEW_REGIONS: Record<string, PreviewRegion[]> = {
	// 品牌名在导航栏左侧；页面开关决定导航菜单里出现哪几项；色相染全站，没有单块区域
	site: [
		{ anchor: "brand", field: "title", path: "title" },
		{ anchor: "menu", field: "pages", path: "pages" },
		{ labelKey: I18nKey.themeColor, path: "themeColor.hue" },
	],
	// 横幅的底图与两行文字都在壁纸配置里
	wallpaper: [
		{ anchor: "banner", field: "homeText", path: "common.homeText" },
		{ anchor: "bannerTitle", field: "title", path: "common.homeText.title" },
		{
			anchor: "bannerSub",
			field: "subtitle",
			path: "common.homeText.subtitle",
		},
	],
	profile: [
		{ anchor: "avatar", field: "avatar", path: "avatar" },
		{ anchor: "name", field: "name", path: "name" },
		{ anchor: "bio", field: "bio", path: "bio" },
		{ anchor: "links", field: "links", path: "links" },
	],
	navbar: [{ anchor: "menu", field: "links", path: "links" }],
	sidebar: [
		{ anchor: "sidebar", field: "leftComponents", path: "leftComponents" },
	],
	// 全站字体与动效没有单块区域：画布本身就是示例，只给按钮，文案用配置页自己的名字
	font: [{ labelKey: getConfigLabelKey("font"), path: "selected" }],
	effects: [{ labelKey: getConfigLabelKey("effects"), path: "enable" }],
};

/** 挂载画布的配置项 */
export const PREVIEW_CONFIG_KEYS = Object.keys(PREVIEW_REGIONS);

/** 少数几处文案沿用已有的 configPreview* 键，其余用字段标签 */
export const PREVIEW_LABEL_KEYS: Record<string, I18nKey> = {
	"site:title": I18nKey.configPreviewSiteTitle,
	"wallpaper:common.homeText.title": I18nKey.configPreviewBannerTitle,
	"wallpaper:common.homeText.subtitle": I18nKey.configPreviewBannerSubtitle,
};
