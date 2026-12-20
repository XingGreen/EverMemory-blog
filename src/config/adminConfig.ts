import type { AdminConfig } from "../types/adminConfig";

export const adminConfig: AdminConfig = {
	appearance: {
		// 主题色相、固定色相与默认明暗模式
		themeColor: {
			// 主题色的默认色相，范围从 0 到 360。例如：红色：0，青色：200，蓝绿色：250，粉色：345
			hue: { source: "follow", value: 270 },
			// 是否对访问者隐藏主题色选择器
			fixed: { source: "follow", value: false },
			// 默认模式："light" 亮色，"dark" 暗色，"system" 跟随系统
			defaultMode: { source: "follow", value: "system" },
		},
		// 卡片边框与是否跟随主题色
		card: {
			// 是否开启卡片边框和阴影，开启后让网站更有立体感
			border: { source: "follow", value: false },
			// 是否让卡片风格跟随主题色相
			followTheme: { source: "follow", value: true },
		},
		// 壁纸模式、图片与遮罩
		wallpaper: {
			// 壁纸模式："banner" 横幅壁纸，"fullscreen" 全屏壁纸，"overlay" 全屏透明，"none" 纯色背景无壁纸
			mode: { source: "follow", value: "banner" },
			// 桌面背景图地址（留空则使用前台壁纸）
			desktop: { source: "follow", value: "" },
			// 移动背景图地址（留空则复用桌面图）
			mobile: { source: "follow", value: "" },
			// 遮罩不透明度，越大背景越淡
			overlay: { source: "follow", value: 0.82 },
		},
		// 后台界面使用的字体
		font: {
			// 字体族，如 "system-ui, sans-serif"
			family: { source: "follow", value: "" },
		},
		// 内容区最大宽度
		layout: {
			// 内容区最大宽度（单位：rem），0 表示铺满
			pageWidth: { source: "follow", value: 0 },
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
	// 仅供开发使用，生产环境请关闭
	editLock: false,
};
