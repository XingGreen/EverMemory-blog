/**
 * 后台（管理面板）自身的外观配置。
 *
 * 与 siteConfig 分开：这些开关只影响 /admin/ 的观感，不影响前台站点。
 *
 * 每一项都有自己的策略（AppearanceSource）：
 * - follow：跟随前台（取 siteConfig / backgroundWallpaper / fontConfig 的值）
 * - custom：后台单独设置（取该项的 value）
 *
 * 默认全部 follow，即「后台长得像前台」；需要时逐项切换，不再有整体策略。
 */

export type AdminPageTransitionEffect =
	/** 滑动 + 淡入 */
	| "slide-fade"
	/** 仅淡入淡出 */
	| "fade"
	/** 仅滑动 */
	| "slide"
	/** 缩放 */
	| "zoom";

/** 单项外观策略：跟随前台 / 后台单独设置 */
export type AppearanceSource = "follow" | "custom";

/** 一项可独立跟随的外观设置 */
export type AppearanceItem<T> = {
	/** 默认 follow */
	source?: AppearanceSource;
	/** source = custom 时生效 */
	value?: T;
};

/** 主题与配色（对应 siteConfig.themeColor） */
export type AppearanceThemeColor = {
	/** 主题色相 0-360 */
	hue?: number;
	/** 是否对访问者隐藏主题色选择器 */
	fixed?: boolean;
	/** 默认明暗模式 */
	defaultMode?: "light" | "dark" | "system";
};

/** 卡片（对应 siteConfig.card） */
export type AppearanceCard = {
	/** 卡片描边与阴影 */
	border?: boolean;
	/** 卡片是否跟随主题色相 */
	followTheme?: boolean;
};

/** 壁纸（对应 backgroundWallpaper） */
export type AppearanceWallpaper = {
	/** 壁纸模式 */
	mode?: "banner" | "fullscreen" | "overlay" | "none";
	/** 桌面背景图地址（空则用前台壁纸） */
	desktop?: string;
	/** 移动背景图地址 */
	mobile?: string;
	/** 遮罩不透明度 0-1，越大背景越淡 */
	overlay?: number;
};

/** 字体（对应 fontConfig） */
export type AppearanceFont = {
	/** 字体族，如 "system-ui, sans-serif" */
	family?: string;
};

/** 布局（对应 siteConfig.pageWidth） */
export type AppearanceLayout = {
	/** 内容区最大宽度（rem）。0 表示铺满，即后台默认形态 */
	pageWidth?: number;
};

export type AdminConfig = {
	/** 逐项外观策略（默认全部跟随前台） */
	appearance?: {
		themeColor?: AppearanceItem<AppearanceThemeColor>;
		card?: AppearanceItem<AppearanceCard>;
		wallpaper?: AppearanceItem<AppearanceWallpaper>;
		font?: AppearanceItem<AppearanceFont>;
		layout?: AppearanceItem<AppearanceLayout>;
	};

	/**
	 * 侧边栏紧贴模式
	 * - true：侧栏贴屏幕左缘、全高、四角直角；内容区保持画布式空隙
	 * - false：侧栏与内容区均为悬浮卡片布局（四周留白 + 大圆角）
	 */
	sidebarFlush?: boolean;

	/**
	 * 连续圆角（squircle）。
	 * - false / 未设置：关闭（默认）。圆角是普通圆弧。
	 * - true：开启。用 `corner-shape` 把圆角换成超椭圆。
	 *
	 * 默认关闭（owner 指令 2026-11-30）：连续圆角影响性能，且在部分环境会导致渲染失败。
	 * 该属性是 CSS Borders Level 4，仅 Chrome/Edge 139+ 支持，其余浏览器忽略并退回普通圆弧。
	 */
	squircleCorners?: boolean;

	/** 页面切换动画 */
	pageTransition?: {
		/** 是否开启 */
		enable?: boolean;
		/** 效果 */
		effect?: AdminPageTransitionEffect;
		/** 时长（毫秒） */
		duration?: number;
	};

	/** 对话框（弹窗 / 抽屉）背后的模糊效果 */
	dialogBlur?: {
		enable?: boolean;
		/** 模糊半径（px） */
		radius?: number;
	};

	/**
	 * 编辑页面锁定（只读模式）。
	 * - true：后台的内容编辑页整块只读——仍可滚动浏览，但按钮、表单、保存栏都不响应，
	 *   避免开发前台时误改数据。
	 * - false / 未设置：正常编辑（默认）。
	 *
	 * 设置页不受此开关影响：开关本身在那里，锁上就无法再关闭。
	 */
	editLock?: boolean;
};
