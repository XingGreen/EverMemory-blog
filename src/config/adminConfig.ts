import type { AdminConfig } from "../types/adminConfig";

export const adminConfig: AdminConfig = {
	// 逐项外观策略：默认全部跟随前台，按下开关后可单独为后台设置
	appearance: {
		themeColor: {
			source: "follow",
			value: { hue: 270, fixed: false, defaultMode: "system" },
		},
		card: {
			source: "follow",
			value: { border: false, followTheme: true },
		},
		wallpaper: {
			source: "follow",
			value: { mode: "banner", desktop: "", mobile: "", overlay: 0.82 },
		},
		font: {
			source: "follow",
			value: { family: "" },
		},
		layout: {
			source: "follow",
			// 0 = 内容区铺满可用宽度（后台默认形态）
			value: { pageWidth: 0 },
		},
	},
	// 侧边栏紧贴屏幕左缘（四角直角，内容区保持画布式空隙）；false = 悬浮卡片布局
	sidebarFlush: false,
	// 连续圆角（squircle）：默认关闭——影响性能，且部分环境下会导致渲染失败。
	// 开启后仅 Chrome/Edge 139+ 生效，其余浏览器忽略并退回普通圆弧。
	squircleCorners: false,
	// 页面切换动画（后台内部切页时生效）
	pageTransition: {
		enable: true,
		// slide-fade | fade | slide | zoom
		effect: "slide-fade",
		duration: 220,
	},
	// 对话框模糊：弹窗/抽屉打开时，遮罩层做背景模糊
	dialogBlur: {
		enable: true,
		radius: 6,
	},
};
