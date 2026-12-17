// 设置页的分组与控件声明（纯 UI 元数据，不参与配置读写）。
//
// 两类信息：
// 1. SETTINGS_SECTIONS：每个配置页把顶层字段分成若干语义分组；
//    未列出的字段会兜底进「其他」，保证任何配置项都不会从界面上消失。
// 2. RANGE_FIELDS / ENUM_OPTIONS：把数字与枚举字段升级成可视化控件
//    （拖拽条 / 分段选择），而不是一律铺输入框与下拉框。
import I18nKey from "@/i18n/i18nKey";

export type RangeSpec = {
	min: number;
	max: number;
	step?: number;
	unit?: string;
	/** 0–360 色相专用：彩虹轨道 + 预设色块 */
	hue?: boolean;
};

export type SectionSpec = {
	id: string;
	/** 分组标题的 i18n key */
	titleKey?: I18nKey;
	/** 分组标题直接复用某个字段的已翻译标签（适合单一对象字段成组） */
	titleField?: string;
	/** 专有名词标题（Umami / 51LA 等，无需翻译） */
	title?: string;
	/** 分组说明（显示在分组标题下方） */
	hintKey?: I18nKey;
	keys: string[];
};

export const SETTINGS_SECTIONS: Record<string, SectionSpec[]> = {
	site: [
		{
			id: "basics",
			titleKey: I18nKey.configSecBasics,
			hintKey: I18nKey.configSecHintBasics,
			keys: [
				"title",
				"subtitle",
				"site_url",
				"description",
				"keywords",
				"lang",
				"siteStartDate",
				"timezone",
			],
		},
		{
			id: "theme",
			titleKey: I18nKey.configSecTheme,
			hintKey: I18nKey.configSecHintTheme,
			keys: ["themeColor", "pageWidth", "card", "favicon"],
		},
		{ id: "navbar", titleField: "navbar", keys: ["navbar"] },
		{ id: "pages", titleField: "pages", keys: ["pages"] },
		{
			id: "articles",
			titleKey: I18nKey.configSecArticles,
			hintKey: I18nKey.configSecHintArticles,
			keys: [
				"categoryBar",
				"foldArticle",
				"postListLayout",
				"post",
				"pagination",
			],
		},
		{
			id: "content",
			titleKey: I18nKey.configSecContent,
			hintKey: I18nKey.configSecHintContent,
			keys: ["imageOptimization", "feed"],
		},
		{
			id: "integration",
			titleKey: I18nKey.configSecIntegration,
			hintKey: I18nKey.configSecHintIntegration,
			keys: ["bangumi", "anime", "music"],
		},
	],
	profile: [
		{
			id: "basics",
			titleKey: I18nKey.configSecBasics,
			keys: ["avatar", "name", "bio"],
		},
		{ id: "social", titleKey: I18nKey.configSecSocial, keys: ["links"] },
	],
	music: [
		{
			id: "basics",
			titleKey: I18nKey.configSecBasics,
			hintKey: I18nKey.configSecHintMusic,
			keys: ["showInNavbar", "mode", "volume", "playMode", "showLyrics"],
		},
		{
			id: "sources",
			titleKey: I18nKey.configSecMusic,
			keys: ["meting", "local"],
		},
	],
	friends: [
		{
			id: "basics",
			titleKey: I18nKey.configSecBasics,
			keys: ["title", "description"],
		},
		{
			id: "display",
			titleKey: I18nKey.configSecDisplay,
			keys: ["showCustomContent", "showComment", "randomizeSort"],
		},
	],
	comment: [
		{ id: "basics", titleKey: I18nKey.configSecBasics, keys: ["type"] },
		{
			id: "providers",
			titleKey: I18nKey.configSecProviders,
			keys: ["twikoo", "waline", "artalk", "giscus", "disqus"],
		},
	],
	font: [
		{
			id: "basics",
			titleKey: I18nKey.configSecBasics,
			keys: ["enable", "selected"],
		},
		{
			id: "fonts",
			titleKey: I18nKey.configSecFonts,
			keys: [
				"bannerTitleFont",
				"bannerSubtitleFont",
				"navbarTitleFont",
				"codeFont",
			],
		},
		{
			id: "advanced",
			titleKey: I18nKey.configSecAdvanced,
			keys: ["subsetFonts"],
		},
	],
	wallpaper: [
		{
			id: "display",
			titleKey: I18nKey.configSecDisplay,
			hintKey: I18nKey.configSecHintWallpaper,
			keys: ["mode", "switchable", "playerEnable"],
		},
		{
			id: "sources",
			titleKey: I18nKey.configSecWallpaper,
			keys: ["src"],
		},
		{
			id: "appearance",
			titleKey: I18nKey.configSecAppearance,
			keys: ["common"],
		},
		{
			id: "layout",
			titleKey: I18nKey.configSecLayout,
			keys: ["banner", "fullscreen", "overlay"],
		},
	],
	announcement: [
		{
			id: "basics",
			titleKey: I18nKey.configSecBasics,
			keys: ["title", "content"],
		},
		{
			id: "display",
			titleKey: I18nKey.configSecDisplay,
			keys: ["closable", "link"],
		},
	],
	analytics: [
		{
			id: "stats",
			titleKey: I18nKey.configSecStats,
			keys: ["googleAnalyticsId", "microsoftClarityId"],
		},
		{ id: "umami", title: "Umami", keys: ["umamiAnalytics"] },
		{ id: "la51", title: "51LA", keys: ["la51Analytics"] },
	],
	gallery: [
		{ id: "albums", titleField: "albums", keys: ["albums"] },
		{
			id: "layout",
			titleKey: I18nKey.configSecLayout,
			keys: ["columnWidth"],
		},
	],
	"cover-image": [
		{
			id: "display",
			titleKey: I18nKey.configSecDisplay,
			keys: ["enableInPost"],
		},
		{
			id: "cover",
			titleKey: I18nKey.configSecCover,
			keys: ["randomCoverImage"],
		},
	],
	effects: [
		{
			id: "display",
			titleKey: I18nKey.configSecDisplay,
			keys: ["enable", "switchable"],
		},
		{
			id: "effects",
			titleKey: I18nKey.configSecEffects,
			keys: [
				"sakuraNum",
				"limitTimes",
				"size",
				"opacity",
				"speed",
				"zIndex",
			],
		},
	],
	plantuml: [
		{
			id: "basics",
			titleKey: I18nKey.configSecBasics,
			keys: ["enable", "server"],
		},
		{
			id: "theme",
			titleKey: I18nKey.configSecTheme,
			keys: ["lightTheme", "darkTheme"],
		},
	],
	"code-theme": [
		{
			id: "theme",
			titleKey: I18nKey.configSecTheme,
			keys: ["darkTheme", "lightTheme"],
		},
		{
			id: "plugins",
			titleKey: I18nKey.configSecPlugins,
			keys: ["pluginCollapsible", "pluginLanguageBadge"],
		},
	],
	"pio-spine": [
		{
			id: "display",
			titleKey: I18nKey.configSecDisplay,
			keys: ["enable"],
		},
		{
			id: "model",
			titleKey: I18nKey.configSecModel,
			keys: ["model"],
		},
		{
			id: "layout",
			titleKey: I18nKey.configSecLayout,
			keys: ["position", "size", "zIndex", "opacity"],
		},
		{
			id: "behavior",
			titleKey: I18nKey.configSecBehavior,
			keys: ["interactive", "responsive"],
		},
	],
	"pio-live2d": [
		{
			id: "display",
			titleKey: I18nKey.configSecDisplay,
			keys: ["enable"],
		},
		{
			id: "model",
			titleKey: I18nKey.configSecModel,
			keys: ["model", "position", "size", "primaryColor"],
		},
		{
			id: "animation",
			titleKey: I18nKey.configSecAnimation,
			keys: ["transitionDuration", "transitionType"],
		},
		{
			id: "menu",
			titleKey: I18nKey.configSecMenu,
			keys: ["menus", "tips"],
		},
		{
			id: "behavior",
			titleKey: I18nKey.configSecBehavior,
			keys: ["responsive"],
		},
	],
	sidebar: [
		{
			id: "layout",
			titleKey: I18nKey.configSecLayout,
			keys: [
				"enable",
				"position",
				"tabletSidebar",
				"hideSidebarOnPostPage",
				"showBothSidebarsOnPostPage",
			],
		},
		{
			id: "components",
			titleKey: I18nKey.configSecSidebar,
			keys: ["leftComponents", "rightComponents", "mobileBottomComponents"],
		},
	],
	admin: [
		{
			id: "appearance",
			titleKey: I18nKey.configSecAdmin,
			hintKey: I18nKey.configSecHintAdmin,
			keys: ["appearanceStrategy", "sidebarFlush", "squircleCorners"],
		},
		{ id: "transition", titleField: "pageTransition", keys: ["pageTransition"] },
		{ id: "dialog", titleField: "dialogBlur", keys: ["dialogBlur"] },
		{ id: "background", titleField: "background", keys: ["background"] },
	],
};

// 有界数字字段 → 拖拽条。键为 `文件 key:字段路径`，避免不同配置里的同名键串味。
export const RANGE_FIELDS: Record<string, RangeSpec> = {
	// site
	"site:themeColor.hue": { min: 0, max: 360, step: 1, unit: "°", hue: true },
	"site:pageWidth": { min: 60, max: 160, step: 1, unit: "rem" },
	"site:postListLayout.descriptionLines": { min: 1, max: 6, step: 1 },
	"site:postListLayout.grid.columnWidth": { min: 180, max: 480, step: 10, unit: "px" },
	"site:post.outdatedThreshold": { min: 7, max: 365, step: 1, unit: "天" },
	"site:post.titleFallback.maxLength": { min: 4, max: 60, step: 1 },
	"site:pagination.postsPerPage": { min: 1, max: 30, step: 1 },
	"site:imageOptimization.quality": { min: 10, max: 100, step: 1, unit: "%" },
	// music
	"music:volume": { min: 0, max: 1, step: 0.05 },
	// wallpaper
	"wallpaper:common.dimOpacity": { min: 0, max: 1, step: 0.01 },
	"wallpaper:common.homeText.typewriter.speed": { min: 10, max: 300, step: 5, unit: "ms" },
	"wallpaper:common.homeText.typewriter.deleteSpeed": { min: 10, max: 300, step: 5, unit: "ms" },
	"wallpaper:common.homeText.typewriter.pauseTime": { min: 0, max: 10000, step: 100, unit: "ms" },
	"wallpaper:common.navbar.blur": { min: 0, max: 30, step: 1, unit: "px" },
	"wallpaper:common.carousel.interval": { min: 1000, max: 20000, step: 500, unit: "ms" },
	"wallpaper:overlay.zIndex": { min: -10, max: 100, step: 1 },
	"wallpaper:overlay.opacity": { min: 0, max: 1, step: 0.01 },
	"wallpaper:overlay.blur": { min: 0, max: 40, step: 1, unit: "px" },
	"wallpaper:overlay.cardOpacity": { min: 0, max: 1, step: 0.01 },
	// effects
	"effects:sakuraNum": { min: 1, max: 200, step: 1 },
	"effects:limitTimes": { min: -1, max: 100, step: 1 },
	"effects:size.min": { min: 0, max: 5, step: 0.1 },
	"effects:size.max": { min: 0, max: 5, step: 0.1 },
	"effects:opacity.min": { min: 0, max: 1, step: 0.05 },
	"effects:opacity.max": { min: 0, max: 1, step: 0.05 },
	"effects:speed.horizontal.min": { min: -10, max: 10, step: 0.1 },
	"effects:speed.horizontal.max": { min: -10, max: 10, step: 0.1 },
	"effects:speed.vertical.min": { min: -10, max: 10, step: 0.1 },
	"effects:speed.vertical.max": { min: -10, max: 10, step: 0.1 },
	"effects:speed.rotation": { min: -1, max: 1, step: 0.01 },
	"effects:speed.fadeSpeed": { min: 0, max: 1, step: 0.01 },
	"effects:zIndex": { min: -10, max: 1000, step: 10 },
	// pio-spine
	"pio-spine:model.scale": { min: 0.1, max: 5, step: 0.1 },
	"pio-spine:model.x": { min: -1000, max: 1000, step: 1 },
	"pio-spine:model.y": { min: -1000, max: 1000, step: 1 },
	"pio-spine:position.offsetX": { min: -1000, max: 1000, step: 1, unit: "px" },
	"pio-spine:position.offsetY": { min: -1000, max: 1000, step: 1, unit: "px" },
	"pio-spine:size.width": { min: 50, max: 800, step: 5, unit: "px" },
	"pio-spine:size.height": { min: 50, max: 800, step: 5, unit: "px" },
	"pio-spine:interactive.messageDisplayTime": { min: 500, max: 15000, step: 100, unit: "ms" },
	"pio-spine:interactive.idleInterval": { min: 1000, max: 60000, step: 500, unit: "ms" },
	"pio-spine:responsive.mobileBreakpoint": { min: 320, max: 1440, step: 10, unit: "px" },
	"pio-spine:zIndex": { min: -10, max: 2000, step: 10 },
	"pio-spine:opacity": { min: 0, max: 1, step: 0.05 },
	// pio-live2d
	"pio-live2d:model.volume": { min: 0, max: 1, step: 0.05 },
	"pio-live2d:model.scale": { min: 0.1, max: 5, step: 0.1 },
	"pio-live2d:model.x": { min: -1000, max: 1000, step: 1 },
	"pio-live2d:model.y": { min: -1000, max: 1000, step: 1 },
	"pio-live2d:size.width": { min: 50, max: 800, step: 5, unit: "px" },
	"pio-live2d:size.height": { min: 50, max: 800, step: 5, unit: "px" },
	"pio-live2d:transitionDuration": { min: 0, max: 5000, step: 50, unit: "ms" },
	"pio-live2d:tips.duration": { min: 500, max: 15000, step: 100, unit: "ms" },
	"pio-live2d:tips.interval": { min: 500, max: 60000, step: 500, unit: "ms" },
	"pio-live2d:tips.offset.x": { min: -1000, max: 1000, step: 1, unit: "px" },
	"pio-live2d:tips.offset.y": { min: -1000, max: 1000, step: 1, unit: "px" },
	"pio-live2d:responsive.mobileBreakpoint": { min: 320, max: 1440, step: 10, unit: "px" },
	// admin
	"admin:pageTransition.duration": { min: 0, max: 1500, step: 10, unit: "ms" },
	"admin:dialogBlur.radius": { min: 0, max: 40, step: 1, unit: "px" },
	"admin:background.overlay": { min: 0, max: 1, step: 0.01 },
	// analytics
	"analytics:umamiAnalytics.replays.sampleRate": { min: 0, max: 1, step: 0.05 },
	"analytics:umamiAnalytics.replays.maxDuration": { min: 1000, max: 1800000, step: 1000, unit: "ms" },
	// gallery
	"gallery:columnWidth": { min: 120, max: 480, step: 10, unit: "px" },
	// code-theme
	"code-theme:pluginCollapsible.lineThreshold": { min: 1, max: 100, step: 1 },
	"code-theme:pluginCollapsible.previewLines": { min: 1, max: 50, step: 1 },
};

// 枚举字段 → 分段选择（选项少）/ 下拉（选项多）。
// 同时保留 `文件 key:路径` 与裸路径两种写法，兼容 navbar 单独成文件时的根键。
export const ENUM_OPTIONS: Record<string, readonly string[]> = {
	// site
	"site:themeColor.defaultMode": ["light", "dark", "system"],
	"site:postListLayout.defaultMode": ["list", "grid"],
	"site:postListLayout.mobileDefaultMode": ["list", "grid"],
	"site:post.titleFallback.mode": ["extract", "filename", "require"],
	"site:post.rehypeCallouts.theme": ["github", "obsidian", "vitepress", "docusaurus"],
	"site:bangumi.mode": ["static", "dynamic"],
	"site:music.mode": ["static", "dynamic"],
	"site:imageOptimization.formats": ["avif", "webp", "both"],
	"site:feed.contentMode": ["full", "summary"],
	"themeColor.defaultMode": ["light", "dark", "system"],
	"postListLayout.defaultMode": ["list", "grid"],
	"postListLayout.mobileDefaultMode": ["list", "grid"],
	"post.rehypeCallouts.theme": ["github", "obsidian", "vitepress", "docusaurus"],
	"bangumi.mode": ["static", "dynamic"],
	"music.mode": ["static", "dynamic"],
	"imageOptimization.formats": ["avif", "webp", "both"],
	// admin
	"admin:appearanceStrategy": ["inherit", "custom"],
	"admin:pageTransition.effect": ["slide-fade", "fade", "slide", "zoom"],
	"admin:background.source": ["inherit", "custom"],
	"admin.appearanceStrategy": ["inherit", "custom"],
	"admin.pageTransition.effect": ["slide-fade", "fade", "slide", "zoom"],
	"admin.background.source": ["inherit", "custom"],
	// navbar（含单独编辑时的裸键回退）
	"navbar:menuAlign": ["left", "center"],
	"navbar:mode": ["attached", "detached"],
	"navbar:logo.type": ["icon", "image", "url"],
	"navbar.menuAlign": ["left", "center"],
	"navbar.mode": ["attached", "detached"],
	"navbar.logo.type": ["icon", "image", "url"],
	menuAlign: ["left", "center"],
	mode: ["attached", "detached"],
	"logo.type": ["icon", "image", "url"],
	// wallpaper
	"wallpaper:mode": ["banner", "fullscreen", "overlay", "none"],
	"wallpaper:common.playerMode": ["order", "random"],
	"wallpaper:common.navbar.transparentMode": ["semi", "semifull", "full"],
	"wallpaper:common.carousel.transitionEffect": ["fade", "zoom", "slide", "kenburns"],
	"wallpaper.mode": ["banner", "fullscreen", "overlay", "none"],
	// music
	"music:mode": ["meting", "local"],
	"music:playMode": ["list", "one", "random"],
	// comment
	"comment:type": ["none", "twikoo", "waline", "artalk", "giscus", "disqus"],
	// analytics
	"analytics:umamiAnalytics.replays.maskLevel": ["moderate", "strict"],
	// sidebar
	"sidebar:position": ["left", "right", "both"],
	"sidebar:tabletSidebar": ["left", "right"],
	// pio
	"pio-spine:position.corner": ["bottom-left", "bottom-right", "top-left", "top-right"],
	"pio-live2d:position": ["bottom-left", "bottom-right"],
	"pio-live2d:transitionType": ["slide", "fade"],
	"pio-live2d:menus.align": ["left", "right"],
};

/** 枚举值的友好标签；没有登记的值直接显示原值（技术枚举保留原样更准确）。 */
export const ENUM_LABELS: Record<string, I18nKey> = {
	light: I18nKey.lightMode,
	dark: I18nKey.darkMode,
	system: I18nKey.systemMode,
};

// 字段级解释：`文件 key:字段路径` → i18n 文案。
// 只给容易误解的字段补一句说明，不铺满整页；未登记的字段不显示解释。
export const FIELD_HINTS: Record<string, I18nKey> = {
	"site:title": I18nKey.configHintTitle,
	"site:themeColor.hue": I18nKey.configHintThemeHue,
	"site:themeColor.fixed": I18nKey.configHintThemeFixed,
	"site:pages": I18nKey.configHintPages,
	"site:siteStartDate": I18nKey.configHintSiteStartDate,
	"site:timezone": I18nKey.configHintTimezone,
	"site:pageWidth": I18nKey.configHintPageWidth,
	"site:themeColor.defaultMode": I18nKey.configHintDefaultMode,
	"site:postListLayout": I18nKey.configHintPostListLayout,
	"site:imageOptimization.quality": I18nKey.configHintImageQuality,
	"site:pagination.postsPerPage": I18nKey.configHintPostsPerPage,
	"site:post.outdatedThreshold": I18nKey.configHintOutdatedThreshold,
	"wallpaper:mode": I18nKey.configHintWallpaperMode,
	"wallpaper:common.dimOpacity": I18nKey.configHintDimOpacity,
	"music:volume": I18nKey.configHintMusicVolume,
	"admin:pageTransition.duration": I18nKey.configHintPageTransitionDuration,
	"admin:dialogBlur.radius": I18nKey.configHintDialogBlurRadius,
	"admin:background.overlay": I18nKey.configHintBackgroundOverlay,
};

export function rangeFor(fileKey: string, path: string): RangeSpec | undefined {
	return RANGE_FIELDS[`${fileKey}:${path}`] ?? RANGE_FIELDS[path];
}

export function hintFor(fileKey: string, path: string): I18nKey | undefined {
	return FIELD_HINTS[`${fileKey}:${path}`] ?? FIELD_HINTS[path];
}

export function optionsFor(
	fileKey: string,
	path: string,
): readonly string[] | undefined {
	return ENUM_OPTIONS[`${fileKey}:${path}`] ?? ENUM_OPTIONS[path];
}
