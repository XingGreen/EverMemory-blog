/**
 * 后台（管理面板）自身的外观配置。
 *
 * 与 siteConfig 分开：这些开关只影响 /admin/ 的观感，不影响前台站点。
 * 之所以做成独立配置文件，是为了让「后台独立配置」这个策略本身也是可配置的：
 * appearanceStrategy = "inherit" 时，后台尽量跟随前台（配色、背景图）；
 * "custom" 时才使用下面的独立取值。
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

export type AdminConfig = {
	/**
	 * 整体配置策略
	 * - inherit：复用前台配置（背景图、配色跟随前台，动画与模糊仍按下方开关）
	 * - custom：后台完全独立配置
	 */
	appearanceStrategy?: "inherit" | "custom";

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

	/** 背景图 */
	background?: {
		/**
		 * 图片来源
		 * - inherit：与前台对应（使用 backgroundWallpaper 的桌面图）
		 * - custom：使用下面的 customUrl
		 */
		source?: "inherit" | "custom";
		/** 自定义背景图地址（source=custom 时生效） */
		customUrl?: string;
		/** 遮罩不透明度 0-1，越大背景越淡（保证后台文字可读） */
		overlay?: number;
	};
};
