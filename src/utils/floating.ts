/**
 * 浮层定位的公共计算。
 *
 * 后台的 .admin-content 带 zoom，子树里 getBoundingClientRect() 返回的是放大后的
 * 视觉坐标，而 fixed 偏移又在这个 zoom 空间里再乘一次。所以坐标要按 zoom 折算，
 * 菜单自身也要按同样比例缩放，两者才能对齐。
 *
 * 与 PostRowMenu 里那套算法一致，抽出来给 Dropdown 与 Select 共用。
 */

/** 触发器所在 zoom 容器相对视口的缩放比；取容器而非触发器，小尺寸取整误差会被放大 */
export function hostZoom(el: HTMLElement): number {
	const host = el.closest<HTMLElement>(".admin-content");
	if (!host) return 1;
	const visual = host.getBoundingClientRect().width;
	const layout = host.offsetWidth;
	return layout > 0 && visual > 0 ? visual / layout : 1;
}

export interface FloatingPosition {
	top?: number;
	bottom?: number;
	left?: number;
	right?: number;
	zoom: number;
	flip: boolean;
	/** 与锚点同宽（布局像素，未除 zoom）。用于输入框类触发器，菜单要和框等宽。 */
	width?: number;
}

/**
 * 计算贴住触发器下方的坐标（空间不足时翻到上方）。
 *
 * @param anchor   触发器元素
 * @param align    横向对齐方式："end" 右对齐，"start" 左对齐
 * @param flipNeed 距视口底部小于这个值时向上弹
 */
export function placeUnder(
	anchor: HTMLElement,
	align: "start" | "end" = "end",
	flipNeed = 200,
	/** 传 true 时菜单取锚点的布局宽度，与输入框等宽 */
	matchWidth = false,
): FloatingPosition {
	const rect = anchor.getBoundingClientRect();
	/* clientWidth/clientHeight 不含滚动条，页面有滚动条时右缘不会偏一截 */
	const vw = document.documentElement.clientWidth;
	const vh = document.documentElement.clientHeight;
	const flip = vh - rect.bottom < flipNeed;

	return {
		...(align === "end"
			? { right: Math.max(8, vw - rect.right) }
			: { left: rect.left }),
		...(flip ? { bottom: vh - rect.top + 4 } : { top: rect.bottom + 4 }),
		zoom: hostZoom(anchor),
		flip,
		/* offsetWidth 是布局宽度（不含 zoom 放大），scale 由 zoom 统一处理 */
		...(matchWidth ? { width: anchor.offsetWidth } : {}),
	};
}

/** 把计算结果摊成内联样式；坐标与缩放分别折算 */
export function floatingStyle(pos: FloatingPosition): string {
	const unit = (v: number | undefined) =>
		v === undefined ? "auto" : `${v / pos.zoom}px`;
	/* 未指定的边必须显式给 auto：ui-base 的 .ui-menu 带 left: 0，
	   内联不写 left 时它会压过 right，菜单跑到视口左边去。 */
	return [
		"position: fixed",
		`top: ${unit(pos.top)}`,
		`bottom: ${unit(pos.bottom)}`,
		`left: ${unit(pos.left)}`,
		`right: ${unit(pos.right)}`,
		...(pos.width === undefined
			? []
			: [`width: ${pos.width}px`, "min-width: 0", "max-width: none"]),
		`zoom: ${pos.zoom}`,
		`transform-origin: ${pos.flip ? "bottom" : "top"} right`,
	].join("; ");
}

/**
 * 只在 `.admin-shell` 上定义的 token。
 * 节点被挂到 body 后脱离这个作用域，这些变量会退回 initial——
 * 表现是进度条变透明、破坏性按钮丢掉红色，而不是报错。
 */
const SHELL_SCOPED_TOKENS = [
	"--destructive",
	"--destructive-foreground",
	"--success",
	"--warning",
	"--info",
	"--primary-foreground",
	"--admin-gutter",
	"--admin-block-gap",
	"--admin-fs-page",
	"--admin-fs-page-dense",
	"--admin-fs-item",
	"--admin-fs-body",
	"--admin-fs-meta",
	"--admin-fs-data",
	"--admin-input-bg",
	"--admin-input-bg-hover",
	"--admin-input-bg-focus",
	"--admin-input-border",
];

/**
 * 把节点挂到 body。
 *
 * 菜单留原地会被 .admin-page 的 overflow: hidden 与 .md3-list 的 overflow: auto
 * 裁掉；挂出去后 rect 与 fixed 偏移同在视口坐标系，也不受任何祖先裁剪。
 *
 * 移动前先把 shell 作用域的 token 读成内联值：挂到 body 之后它们不再继承，
 * 语义色与字号会静默失效（`rules/pitfalls.md`「Portalling loses inherited context」）。
 */
export function portalToBody(node: HTMLElement): (() => void) | undefined {
	if (node.parentElement === document.body) return;
	const computed = getComputedStyle(node);
	for (const token of SHELL_SCOPED_TOKENS) {
		const value = computed.getPropertyValue(token).trim();
		if (value) node.style.setProperty(token, value);
	}
	document.body.appendChild(node);
	/* 组件卸载时 Svelte 按原来的父级去移除节点，找不到就静默跳过——
	   结果遮罩留在 body 上，看得见、点不动。这里自己把它摘掉。 */
	return () => node.remove();
}
