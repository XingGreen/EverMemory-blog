// 设置页的分组与控件声明（纯 UI 元数据，不参与配置读写）。
//
// 两类信息：
// 1. SETTINGS_SECTIONS：每个配置页把顶层字段分成若干语义分组；
//    未列出的字段会兜底进「其他」，保证任何配置项都不会从界面上消失。
// 2. RANGE_FIELDS / ENUM_OPTIONS：把数字与枚举字段升级成可视化控件
//    （拖拽条 / 分段选择），而不是一律铺输入框与下拉框。
import { configFieldLabel } from "@/config/configFieldLabels";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";

export type RangeSpec = {
	min: number;
	max: number;
	step?: number;
	unit?: string;
	/** 非通用符号单位（如「天」）走 i18n，避免英文界面露出中文单位 */
	unitKey?: I18nKey;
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
	/**
	 * 复合配置（如带嵌套对象的配置）：分组 keys 相对于该前缀对象，
	 * 渲染时从 `data[prefix]` 读取字段，字段路径仍带前缀（如 `page.title`）。
	 */
	prefix?: string;
	keys: string[];
};

export const SETTINGS_SECTIONS: Record<string, SectionSpec[]> = {
	site: [
		{
			id: "basics",
			titleKey: I18nKey.configSecBasics,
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
			keys: ["themeColor", "card", "favicon"],
		},
		{
			id: "layout",
			titleKey: I18nKey.configSecPageLayout,
			keys: ["pageWidth", "categoryBar", "foldArticle"],
		},
		{ id: "navbar", titleField: "navbar", keys: ["navbar"] },
		{ id: "pages", titleField: "pages", keys: ["pages"] },
		{
			id: "articles",
			titleKey: I18nKey.configSecArticles,
			keys: ["postListLayout", "post", "pagination"],
		},
		{
			id: "content",
			titleKey: I18nKey.configSecContent,
			keys: ["imageOptimization", "feed"],
		},
		{
			id: "integration",
			titleKey: I18nKey.configSecIntegration,
			keys: ["bangumi", "anime", "music"],
		},
	],
	navbar: [{ id: "links", titleField: "links", keys: ["links"] }],
	footer: [
		{ id: "basics", titleKey: I18nKey.configSecBasics, keys: ["enable"] },
	],
	app: [{ id: "apps", titleField: "apps", keys: ["apps"] }],
	sponsor: [
		{
			id: "basics",
			titleKey: I18nKey.configSecBasics,
			keys: ["title", "description", "usage"],
		},
		{
			id: "display",
			titleKey: I18nKey.configSecDisplay,
			keys: ["showSponsorsList", "showComment", "showButtonInPost"],
		},
		{
			id: "methods",
			titleKey: I18nKey.configSecSponsorMethods,
			keys: ["methods"],
		},
		{
			id: "sponsors",
			titleKey: I18nKey.configSecSponsorList,
			keys: ["sponsors"],
		},
	],
	license: [
		{
			id: "basics",
			titleKey: I18nKey.configSecBasics,
			keys: ["enable", "name", "url", "icon"],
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
			keys: ["showInNavbar", "volume", "playMode", "showLyrics"],
		},
		{
			id: "sources",
			titleKey: I18nKey.configSecMusic,
			keys: ["mode", "meting", "local"],
		},
	],
	// 友链页面配置（friendsPageConfig）；友链列表在 /admin/links/ 独立管理，
	// 不再作为配置字段塞进设置表单。
	friends: [
		{
			id: "basics",
			titleKey: I18nKey.configSecBasics,
			keys: ["title", "description"],
		},
		{
			id: "display",
			titleKey: I18nKey.configSecDisplaySort,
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
			keys: ["mode", "switchable", "playerEnable"],
		},
		{
			id: "sources",
			titleKey: I18nKey.configSecWallpaper,
			keys: ["src"],
		},
		{
			id: "common",
			titleKey: I18nKey.configSecCommon,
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
			keys: ["sakuraNum", "limitTimes", "size", "opacity", "speed", "zIndex"],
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
			keys: ["model"],
		},
		{
			id: "layout",
			titleKey: I18nKey.configSecLayout,
			keys: ["position", "size"],
		},
		{
			id: "appearance",
			titleKey: I18nKey.configSecAppearance,
			keys: ["primaryColor"],
		},
		{
			id: "animation",
			titleKey: I18nKey.configSecAnimation,
			keys: ["transitionDuration", "transitionType"],
		},
		{
			id: "menu",
			titleKey: I18nKey.configSecMenu,
			keys: ["menus"],
		},
		{
			id: "tips",
			titleKey: I18nKey.configSecTips,
			keys: ["tips"],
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
			titleField: "appearance",
			keys: ["appearance"],
		},
		{
			id: "shell",
			titleKey: I18nKey.configSecAdmin,
			keys: ["sidebarFlush", "squircleCorners"],
		},
		{
			id: "transition",
			titleField: "pageTransition",
			keys: ["pageTransition"],
		},
		{ id: "dialog", titleField: "dialogBlur", keys: ["dialogBlur"] },
		{
			id: "developer",
			titleKey: I18nKey.configSecDeveloper,
			keys: ["editLock"],
		},
	],
};

// 有界数字字段 → 拖拽条。键为 `文件 key:字段路径`，避免不同配置里的同名键串味。
export const RANGE_FIELDS: Record<string, RangeSpec> = {
	// site
	"site:themeColor.hue": { min: 0, max: 360, step: 1, unit: "°", hue: true },
	"site:pageWidth": { min: 60, max: 160, step: 1, unit: "rem" },
	"site:postListLayout.descriptionLines": { min: 1, max: 6, step: 1 },
	"site:postListLayout.grid.columnWidth": {
		min: 180,
		max: 480,
		step: 10,
		unit: "px",
	},
	"site:post.outdatedThreshold": {
		min: 7,
		max: 365,
		step: 1,
		unit: "天",
		unitKey: I18nKey.siteStatsUnitDay,
	},
	"site:post.titleFallback.maxLength": { min: 4, max: 60, step: 1 },
	"site:pagination.postsPerPage": { min: 1, max: 30, step: 1 },
	"site:imageOptimization.quality": { min: 10, max: 100, step: 1, unit: "%" },
	// music
	"music:volume": { min: 0, max: 1, step: 0.05 },
	// wallpaper
	"wallpaper:common.dimOpacity": { min: 0, max: 1, step: 0.01 },
	"wallpaper:common.homeText.typewriter.speed": {
		min: 10,
		max: 300,
		step: 5,
		unit: "ms",
	},
	"wallpaper:common.homeText.typewriter.deleteSpeed": {
		min: 10,
		max: 300,
		step: 5,
		unit: "ms",
	},
	"wallpaper:common.homeText.typewriter.pauseTime": {
		min: 0,
		max: 10000,
		step: 100,
		unit: "ms",
	},
	"wallpaper:common.navbar.blur": { min: 0, max: 30, step: 1, unit: "px" },
	"wallpaper:common.carousel.interval": {
		min: 1000,
		max: 20000,
		step: 500,
		unit: "ms",
	},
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
	"pio-spine:interactive.messageDisplayTime": {
		min: 500,
		max: 15000,
		step: 100,
		unit: "ms",
	},
	"pio-spine:interactive.idleInterval": {
		min: 1000,
		max: 60000,
		step: 500,
		unit: "ms",
	},
	"pio-spine:responsive.mobileBreakpoint": {
		min: 320,
		max: 1440,
		step: 10,
		unit: "px",
	},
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
	"pio-live2d:responsive.mobileBreakpoint": {
		min: 320,
		max: 1440,
		step: 10,
		unit: "px",
	},
	// admin
	"admin:pageTransition.duration": { min: 0, max: 1500, step: 10, unit: "ms" },
	"admin:dialogBlur.radius": { min: 0, max: 40, step: 1, unit: "px" },
	"admin:appearance.wallpaper.overlay.value": {
		min: 0,
		max: 1,
		step: 0.01,
	},
	"appearance.wallpaper.overlay.value": { min: 0, max: 1, step: 0.01 },
	// 色相与前台一致：0-360 的拖拽条（spec.hue 会渲染彩虹轨道 + 预设色块）
	"admin:appearance.themeColor.hue.value": {
		min: 0,
		max: 360,
		step: 1,
		unit: "°",
		hue: true,
	},
	"appearance.themeColor.hue.value": {
		min: 0,
		max: 360,
		step: 1,
		unit: "°",
		hue: true,
	},
	"admin:appearance.layout.pageWidth.value": {
		min: 60,
		max: 160,
		step: 1,
		unit: "rem",
	},
	"appearance.layout.pageWidth.value": {
		min: 60,
		max: 160,
		step: 1,
		unit: "rem",
	},
	// analytics
	"analytics:umamiAnalytics.replays.sampleRate": { min: 0, max: 1, step: 0.05 },
	"analytics:umamiAnalytics.replays.maxDuration": {
		min: 1000,
		max: 1800000,
		step: 1000,
		unit: "ms",
	},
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
	"site:post.rehypeCallouts.theme": [
		"github",
		"obsidian",
		"vitepress",
		"docusaurus",
	],
	"site:bangumi.mode": ["static", "dynamic"],
	"site:music.mode": ["static", "dynamic"],
	"site:imageOptimization.formats": ["avif", "webp", "both"],
	"site:feed.contentMode": ["full", "summary"],
	"themeColor.defaultMode": ["light", "dark", "system"],
	"postListLayout.defaultMode": ["list", "grid"],
	"postListLayout.mobileDefaultMode": ["list", "grid"],
	"post.rehypeCallouts.theme": [
		"github",
		"obsidian",
		"vitepress",
		"docusaurus",
	],
	"bangumi.mode": ["static", "dynamic"],
	"music.mode": ["static", "dynamic"],
	"imageOptimization.formats": ["avif", "webp", "both"],
	// admin
	"admin:appearance.wallpaper.mode.value": [
		"banner",
		"fullscreen",
		"overlay",
		"none",
	],
	"admin:pageTransition.effect": ["slide-fade", "fade", "slide", "zoom"],
	// 裸键回退（分组展开后路径可能不带文件名）
	"appearance.wallpaper.mode.value": [
		"banner",
		"fullscreen",
		"overlay",
		"none",
	],
	// navbar（含单独编辑时的裸键回退）
	"navbar:menuAlign": ["left", "center"],
	"navbar:mode": ["attached", "detached"],
	"navbar.menuAlign": ["left", "center"],
	"navbar.mode": ["attached", "detached"],
	menuAlign: ["left", "center"],
	mode: ["attached", "detached"],
	// wallpaper
	"wallpaper:mode": ["banner", "fullscreen", "overlay", "none"],
	"wallpaper:common.playerMode": ["order", "random"],
	"wallpaper:common.navbar.transparentMode": ["semi", "semifull", "full"],
	"wallpaper:common.carousel.transitionEffect": [
		"fade",
		"zoom",
		"slide",
		"kenburns",
	],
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
	"pio-spine:position.corner": [
		"bottom-left",
		"bottom-right",
		"top-left",
		"top-right",
	],
	"pio-live2d:position": ["bottom-left", "bottom-right"],
	"pio-live2d:transitionType": ["slide", "fade"],
	"pio-live2d:menus.align": ["left", "right"],
};

/** 枚举值的友好标签；没有登记的值直接显示原值（技术枚举保留原样更准确）。 */
export const ENUM_LABELS: Record<string, I18nKey> = {
	light: I18nKey.lightMode,
	dark: I18nKey.darkMode,
	system: I18nKey.systemMode,
	// 外观项策略：跟随前台 / 后台单独设置
	follow: I18nKey.configAppearanceFollow,
	custom: I18nKey.configAppearanceCustom,
	/* 同一个值在不同字段里含义不同（`none` 在壁纸里是纯色背景，在评论里是关闭），
	   所以这类选项用「文件:字段#值」的限定词条登记，通用词条只留给含义唯一的取值。 */
	"admin:appearance.wallpaper.mode.value#banner": I18nKey.wallpaperBannerMode,
	"admin:appearance.wallpaper.mode.value#fullscreen":
		I18nKey.wallpaperFullscreenMode,
	"admin:appearance.wallpaper.mode.value#overlay": I18nKey.wallpaperOverlayMode,
	"admin:appearance.wallpaper.mode.value#none": I18nKey.wallpaperNoneMode,
	"wallpaper:mode#banner": I18nKey.wallpaperBannerMode,
	"wallpaper:mode#fullscreen": I18nKey.wallpaperFullscreenMode,
	"wallpaper:mode#overlay": I18nKey.wallpaperOverlayMode,
	"wallpaper:mode#none": I18nKey.wallpaperNoneMode,
	"admin:pageTransition.effect#slide-fade": I18nKey.configTransitionSlideFade,
	"admin:pageTransition.effect#fade": I18nKey.configTransitionFade,
	"admin:pageTransition.effect#slide": I18nKey.configTransitionSlide,
	"admin:pageTransition.effect#zoom": I18nKey.configTransitionZoom,
	// 站点配置：布局、标题、图片与订阅
	"site:postListLayout.defaultMode#list": I18nKey.postListLayoutList,
	"site:postListLayout.defaultMode#grid": I18nKey.postListLayoutGrid,
	"site:postListLayout.mobileDefaultMode#list": I18nKey.postListLayoutList,
	"site:postListLayout.mobileDefaultMode#grid": I18nKey.postListLayoutGrid,
	"site:post.titleFallback.mode#extract": I18nKey.configTitleFallbackExtract,
	"site:post.titleFallback.mode#filename": I18nKey.configTitleFallbackFilename,
	"site:post.titleFallback.mode#require": I18nKey.configTitleFallbackRequire,
	"site:bangumi.mode#static": I18nKey.musicStaticMode,
	"site:bangumi.mode#dynamic": I18nKey.musicDynamicMode,
	"site:music.mode#static": I18nKey.musicStaticMode,
	"site:music.mode#dynamic": I18nKey.musicDynamicMode,
	"site:imageOptimization.formats#both": I18nKey.configImageFormatBoth,
	"site:feed.contentMode#full": I18nKey.configFeedFull,
	// 导航栏（独立配置页与站点配置内嵌的 navbar 对象）
	"navbar:menuAlign#left": I18nKey.configAlignLeft,
	"navbar:menuAlign#center": I18nKey.configAlignCenter,
	"navbar:mode#attached": I18nKey.configNavbarAttached,
	"navbar:mode#detached": I18nKey.configNavbarDetached,
	"site:navbar.menuAlign#left": I18nKey.configAlignLeft,
	"site:navbar.menuAlign#center": I18nKey.configAlignCenter,
	"site:navbar.mode#attached": I18nKey.configNavbarAttached,
	"site:navbar.mode#detached": I18nKey.configNavbarDetached,
	// 壁纸
	"wallpaper:common.playerMode#order": I18nKey.configPlayOrder,
	"wallpaper:common.playerMode#random": I18nKey.configPlayRandom,
	"wallpaper:common.navbar.transparentMode#semi": I18nKey.configTransparentSemi,
	"wallpaper:common.navbar.transparentMode#semifull":
		I18nKey.configTransparentSemiFull,
	"wallpaper:common.navbar.transparentMode#full": I18nKey.configTransparentFull,
	"wallpaper:common.carousel.transitionEffect#fade": I18nKey.configCarouselFade,
	"wallpaper:common.carousel.transitionEffect#zoom":
		I18nKey.configTransitionZoom,
	"wallpaper:common.carousel.transitionEffect#slide":
		I18nKey.configTransitionSlide,
	"wallpaper:common.carousel.transitionEffect#kenburns":
		I18nKey.configCarouselKenBurns,
	// 音乐
	"music:mode#local": I18nKey.configMusicLocal,
	"music:playMode#list": I18nKey.configMusicPlayList,
	"music:playMode#one": I18nKey.configMusicPlayOne,
	"music:playMode#random": I18nKey.configPlayRandom,
	// 评论
	"comment:type#none": I18nKey.configCommentDisabled,
	// 统计
	"analytics:umamiAnalytics.replays.maskLevel#moderate":
		I18nKey.configMaskModerate,
	"analytics:umamiAnalytics.replays.maskLevel#strict": I18nKey.configMaskStrict,
	// 侧边栏
	"sidebar:position#left": I18nKey.configSidebarLeft,
	"sidebar:position#right": I18nKey.configSidebarRight,
	"sidebar:position#both": I18nKey.configSidebarBoth,
	"sidebar:tabletSidebar#left": I18nKey.configSidebarLeft,
	"sidebar:tabletSidebar#right": I18nKey.configSidebarRight,
	// 桌宠位置与菜单
	"pio-spine:position.corner#bottom-left": I18nKey.configCornerBottomLeft,
	"pio-spine:position.corner#bottom-right": I18nKey.configCornerBottomRight,
	"pio-spine:position.corner#top-left": I18nKey.configCornerTopLeft,
	"pio-spine:position.corner#top-right": I18nKey.configCornerTopRight,
	"pio-live2d:position#bottom-left": I18nKey.configCornerBottomLeft,
	"pio-live2d:position#bottom-right": I18nKey.configCornerBottomRight,
	"pio-live2d:transitionType#slide": I18nKey.configTransitionSlide,
	"pio-live2d:transitionType#fade": I18nKey.configTransitionFade,
	"pio-live2d:menus.align#left": I18nKey.configAlignLeft,
	"pio-live2d:menus.align#right": I18nKey.configAlignRight,
};

export function rangeFor(fileKey: string, path: string): RangeSpec | undefined {
	return RANGE_FIELDS[`${fileKey}:${path}`] ?? RANGE_FIELDS[path];
}

export function optionsFor(
	fileKey: string,
	path: string,
): readonly string[] | undefined {
	return ENUM_OPTIONS[`${fileKey}:${path}`] ?? ENUM_OPTIONS[path];
}

/** 解析后的分组：表单渲染与章节导航共用同一份结果 */
export type ResolvedSection = {
	id: string;
	title: string;
	keys: string[];
	/** 单字段成组（标题即该字段名）：对象/数组直接展开，避免标题重复出现两次 */
	flatten: boolean;
	/** 单标量字段成组：不画分组标题与卡片外壳，只渲染字段行 */
	bare: boolean;
	/** 复合配置的分组前缀 */
	prefix?: string;
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === "object" && !Array.isArray(value);
}

/**
 * 按 `data` 里实际存在的字段解析分组：声明里列了但数据中不存在的 key 不出现，
 * 未列出的字段兜底进「其他」。
 *
 * 表单（ConfigEditor）与章节导航（SettingsWorkspace）都必须用这份结果，
 * 否则 chips 会指向不存在的分组，或漏掉「其他」。
 */
export function resolveSections(
	fileKey: string,
	data: Record<string, unknown>,
): ResolvedSection[] {
	const keys = Object.keys(data);
	const isEmptyObject = (value: unknown) =>
		isPlainObject(value) && Object.keys(value).length === 0;
	const specs = SETTINGS_SECTIONS[fileKey];
	if (!specs) {
		const visible = keys.filter((key) => !isEmptyObject(data[key]));
		return visible.length
			? [{ id: "all", title: "", keys: visible, flatten: false, bare: false }]
			: [];
	}
	const seen = new Set<string>();
	const out: ResolvedSection[] = [];
	for (const spec of specs) {
		const prefix = spec.prefix;
		const scope = prefix
			? isPlainObject(data[prefix])
				? (data[prefix] as Record<string, unknown>)
				: undefined
			: data;
		if (!scope) continue;
		const declared = spec.keys.filter((key) => {
			const full = prefix ? `${prefix}.${key}` : key;
			return key in scope && !seen.has(full);
		});
		if (!declared.length) continue;
		for (const key of declared) {
			seen.add(prefix ? `${prefix}.${key}` : key);
		}
		if (prefix) seen.add(prefix);
		// 空对象没有可渲染字段，不生成空分组；但已记入 seen，避免落进「其他」
		const present = declared.filter((key) => !isEmptyObject(scope[key]));
		if (!present.length) continue;
		const singleValue = present.length === 1 ? scope[present[0]] : undefined;
		const singleComposite =
			isPlainObject(singleValue) || Array.isArray(singleValue);
		const title =
			spec.title ??
			(spec.titleField
				? configFieldLabel(spec.titleField)
				: spec.titleKey
					? i18n(spec.titleKey)
					: "");
		out.push({
			id: spec.id,
			title,
			keys: present,
			// 单复合字段直接展开，标题由 section 承担；单标量字段不画分组外壳
			flatten: !prefix && present.length === 1 && singleComposite,
			bare: !prefix && present.length === 1 && !singleComposite,
			prefix,
		});
	}
	const rest = keys.filter(
		(key) => !seen.has(key) && !isEmptyObject(data[key]),
	);
	if (rest.length) {
		out.push({
			id: "__other",
			title: i18n(I18nKey.configSecOther),
			keys: rest,
			flatten: false,
			bare: false,
		});
	}
	return out;
}

/** 启用页签切换的最少 section 数：少于此值保持单页，避免把简单配置拆碎 */
export const SECTION_TAB_THRESHOLD = 3;

/**
 * 字段路径属于哪个 section。
 * 用于字段搜索命中、脏清单跳转时自动切到对应页签；`resolveSections` 是唯一真源。
 */
export function sectionIdForPath(
	sections: readonly ResolvedSection[],
	path: string,
): string | undefined {
	const stripped = path.replace(/\.\d+(?=\.|$)/g, "");
	for (const section of sections) {
		for (const key of section.keys) {
			const full = section.prefix ? `${section.prefix}.${key}` : key;
			if (stripped === full || stripped.startsWith(`${full}.`)) {
				return section.id;
			}
		}
	}
	return undefined;
}

/** section 数达到阈值且每个 section 都有标题时，把章节升级为页签切换 */
export function useSectionTabs(sections: readonly ResolvedSection[]): boolean {
	return (
		sections.length >= SECTION_TAB_THRESHOLD &&
		sections.every((section) => Boolean(section.title))
	);
}
