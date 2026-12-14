<script lang="ts">
// 设置页的可视化预览：一块按真实桌面版式搭的 DOM 缩影。
//
// 不用 iframe：后台与前台同源时 iframe 能给出最真实的画面，但它是另一个文档，
// 命中解析、缩放、滚动都要跨文档处理；这块画布只需要回答「这个字段在页面的哪
// 一块」，用 DOM 画反而简单。
//
// 画布按 1024 宽建版，整体 transform: scale() 贴合侧栏宽度——比例与字号都是
// 站点真实值，不是手调出来的「像」。可见高度取「可用高度 ÷ 缩放比」与画布自然
// 高度中的较小者：宁可侧栏底部留白，也不伪造超出页面的内容。
import { onMount } from "svelte";
import { configFieldLabel } from "@/config/configFieldLabels";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import {
	PREVIEW_LABEL_KEYS,
	type PreviewRegion,
} from "./settingsPreviewRegions";

type PreviewPost = {
	title: string;
	published?: string;
	category?: string;
};

type PreviewValues = {
	title: string;
	hue: number;
	/** 导航菜单项；on 为 false 的不显示 */
	menu: { label: string; on: boolean }[];
	bannerTitle: string;
	bannerSubtitle: string;
	bannerImage: string | null;
	avatar: string | null;
	name: string;
	bio: string;
};

const CANVAS_WIDTH = 1024;
/** 窗口标题栏高度，与样式里的 .pv-bar 一致 */
const BAR_HEIGHT = 38;

let {
	configKey,
	regions,
	values,
	posts = [],
	/** 侧栏给这块窗口的高度（含标题栏） */
	height = 0,
	onpick,
}: {
	configKey: string;
	regions: PreviewRegion[];
	values: PreviewValues;
	posts?: PreviewPost[];
	height?: number;
	onpick: (path: string) => void;
} = $props();

let windowEl = $state<HTMLDivElement | null>(null);
let canvasEl = $state<HTMLDivElement | null>(null);
let host = $state("");
let width = $state(0);
let naturalHeight = $state(0);
let footerEl = $state<HTMLDivElement | null>(null);
let footerHeight = $state(0);
let hot = $state<string | null>(null);

const items = $derived(
	regions.map((region) => ({
		...region,
		label: labelOf(region),
	})),
);

// 字体、特效这类配置在首页上没有对应区域，画布点了也没反应，
// 提示语要换成「用下方按钮」，不能让人去点一个点不动的地方
const DEFAULT_HINT = $derived(
	items.some((item) => item.anchor)
		? i18n(I18nKey.configPreviewHint)
		: i18n(I18nKey.configPreviewHintButtons),
);

function labelOf(region: PreviewRegion): string {
	if (region.labelKey) return i18n(region.labelKey);
	const key = PREVIEW_LABEL_KEYS[`${configKey}:${region.path}`];
	if (key) return i18n(key);
	return region.field ? configFieldLabel(region.field) : region.path;
}

const scale = $derived(width > 0 ? width / CANVAS_WIDTH : 0);
/* 窗口下方还有按钮行与提示行，它们和窗口一起占满侧栏，所以要从可用高度里扣掉 */
const frameRoom = $derived(Math.max(0, height - BAR_HEIGHT - footerHeight));
/* 缩放后的画布实际有多高：窗口最多长到这里，再多就靠滚动看 */
const contentHeight = $derived(
	scale > 0 && naturalHeight > 0 ? Math.round(naturalHeight * scale) : 0,
);
const frameHeight = $derived(
	contentHeight > 0 ? Math.min(frameRoom, contentHeight) : 0,
);
/** 窗口这一屏露出多少设计高度（= 视口高度），滚动能看完整页 */
const visible = $derived(scale > 0 ? Math.floor(frameHeight / scale) : 0);
const sizeLabel = $derived(
	naturalHeight > 0 ? `${CANVAS_WIDTH} × ${visible}` : "",
);

/**
 * 从事件目标往上找最近的一个「本页映射过」的锚点。
 * 必须往上走而不是只用 closest：头像嵌在侧栏里，在侧栏页面上头像没有映射，
 * 但它的外层侧栏有——只看最内层会漏掉。
 */
function resolveRegion(
	target: EventTarget | null,
): (typeof items)[number] | null {
	let el = target instanceof Element ? target : null;
	while (el) {
		const anchor = el.getAttribute("data-anchor");
		if (anchor) {
			const hit = items.find((item) => item.anchor === anchor);
			if (hit) return hit;
		}
		el = el.parentElement;
	}
	return null;
}

function onOver(event: MouseEvent) {
	hot = resolveRegion(event.target)?.anchor ?? null;
}

function onClick(event: MouseEvent) {
	const hit = resolveRegion(event.target);
	if (!hit) return;
	// 预览不是浏览器：任何点击都只用来定位字段，不该触发导航
	event.preventDefault();
	onpick(hit.path);
}

onMount(() => {
	host = window.location.host;
});

// 宽度：决定缩放比；自然高度：决定最多能露出多少
$effect(() => {
	const el = windowEl;
	if (!el) return;
	width = el.clientWidth;
	const observer = new ResizeObserver(() => {
		width = el.clientWidth;
	});
	observer.observe(el);
	return () => observer.disconnect();
});

$effect(() => {
	const el = canvasEl;
	if (!el) return;
	naturalHeight = el.offsetHeight;
	const observer = new ResizeObserver(() => {
		naturalHeight = el.offsetHeight;
	});
	observer.observe(el);
	return () => observer.disconnect();
});

$effect(() => {
	const el = footerEl;
	if (!el) return;
	footerHeight = el.offsetHeight;
	const observer = new ResizeObserver(() => {
		footerHeight = el.offsetHeight;
	});
	observer.observe(el);
	return () => observer.disconnect();
});
</script>

<div
	class="pv-window"
	bind:this={windowEl}
	style:height={frameHeight > 0 ? `${frameHeight + BAR_HEIGHT}px` : undefined}
>
	<div class="pv-bar">
		<span class="pv-lights" aria-hidden="true"><i></i><i></i><i></i></span>
		<span class="pv-addr">
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
				<rect x="4" y="10" width="16" height="11" rx="2" />
				<path d="M8 10V7a4 4 0 0 1 8 0v3" />
			</svg>
			{host}
		</span>
		<span class="pv-size">{sizeLabel}</span>
	</div>

	<div class="pv-frame" style:height={`${frameHeight}px`}>
		<!-- 缩放后的占位层：transform 不改变布局盒，所以要显式给出缩放后的尺寸，
		     否则窗口的滚动范围还是 1024×1178 的原始尺寸 -->
		<div
			class="pv-scale"
			style:width={`${CANVAS_WIDTH * scale}px`}
			style:height={`${contentHeight}px`}
		>
				<!-- 画布是装饰性的首页缩影：读屏用户不需要它，键盘等价操作是下方那排按钮 -->
				<!-- svelte-ignore a11y_no_static_element_interactions -->
				<div
					class="pv-canvas"
					aria-hidden="true"
					bind:this={canvasEl}
					style:transform={`scale(${scale})`}
					style:--pv-hue={values.hue}
					style:visibility={scale > 0 ? undefined : "hidden"}
					onpointerover={onOver}
					onpointerleave={() => (hot = null)}
					onclick={onClick}
				>
				<header class="pv-nav">
					<div
						class="pv-brand"
						class:hot={hot === "brand"}
						data-anchor="brand"
					>
						<span class="pv-mark"></span>{values.title}
					</div>
					<nav class="pv-menu" class:hot={hot === "menu"} data-anchor="menu">
						{#each values.menu.filter((item) => item.on) as item (item.label)}
							<span>{item.label}</span>
						{/each}
					</nav>
					<div class="pv-tools">
						<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
							<circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
						</svg>
						<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
							<circle cx="12" cy="12" r="9" /><circle cx="12" cy="9" r="2" />
							<circle cx="16" cy="13" r="2" /><circle cx="8" cy="13" r="2" />
						</svg>
					</div>
				</header>

				<div class="pv-banner">
					<div
						class="pv-banner-cover"
						class:hot={hot === "banner"}
						data-anchor="banner"
					>
						{#if values.bannerImage}
							<img src={values.bannerImage} alt="" />
						{:else}
							<div class="pv-banner-fallback"></div>
						{/if}
					</div>
					<div class="pv-scrim"></div>
					<div class="pv-banner-text">
						<div
							class="pv-banner-title"
							class:hot={hot === "bannerTitle"}
							data-anchor="bannerTitle"
						>
							{values.bannerTitle}
						</div>
						<div
							class="pv-banner-sub"
							class:hot={hot === "bannerSub"}
							data-anchor="bannerSub"
						>
							{values.bannerSubtitle}
						</div>
					</div>
				</div>

				<div class="pv-body">
					<aside
						class="pv-card pv-profile"
						class:hot={hot === "sidebar"}
						data-anchor="sidebar"
					>
						<div
							class="pv-avatar"
							class:hot={hot === "avatar"}
							data-anchor="avatar"
						>
							{#if values.avatar}
								<img src={values.avatar} alt="" />
							{:else}
								<span>{values.name.slice(0, 1)}</span>
							{/if}
						</div>
						<div class="pv-name" class:hot={hot === "name"} data-anchor="name">
							{values.name}
						</div>
						<div class="pv-rule"></div>
						<div class="pv-bio" class:hot={hot === "bio"} data-anchor="bio">
							{values.bio}
						</div>
						<div class="pv-links" class:hot={hot === "links"} data-anchor="links">
							<i>⌂</i><i>✉</i><i>▶</i>
						</div>
					</aside>

					<main class="pv-posts">
						{#each posts as post (post.title)}
							<article class="pv-card pv-post">
								<div class="pv-post-text">
									<div class="pv-post-title">{post.title}</div>
									<div class="pv-post-meta">
										{[post.published, post.category].filter(Boolean).join(" · ")}
									</div>
								</div>
								<div class="pv-post-cover"></div>
							</article>
						{/each}
					</main>
				</div>
			</div>
		</div>
	</div>
</div>

<div class="pv-foot" bind:this={footerEl}>
	<div class="pv-targets">
		{#each items as item (item.path)}
			<button type="button" class="pv-target" onclick={() => onpick(item.path)}>
				<span class="pv-dot"></span>{item.label}
			</button>
		{/each}
	</div>

	<p class="pv-hint">
		{#if hot}
			{items.find((item) => item.anchor === hot)?.label ?? DEFAULT_HINT}
			<code>{items.find((item) => item.anchor === hot)?.path}</code>
		{:else}
			{DEFAULT_HINT}
		{/if}
	</p>
</div>

<style>
	.pv-window {
		display: flex;
		flex-direction: column;
		min-width: 0;
		overflow: hidden;
		border-radius: var(--radius-xl);
		background: color-mix(in oklab, var(--card-bg) 70%, transparent);
		box-shadow: 0 0 0 1px var(--line-divider);
	}

	.pv-bar {
		display: flex;
		align-items: center;
		gap: 0.625rem;
		flex: none;
		height: 38px;
		padding: 0 0.625rem;
		border-bottom: 1px solid var(--line-divider);
	}

	.pv-lights {
		display: flex;
		gap: 5px;
	}
	.pv-lights i {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--btn-regular-bg);
		box-shadow: inset 0 0 0 1px var(--line-divider);
	}

	.pv-addr {
		display: flex;
		align-items: center;
		gap: 5px;
		flex: 1;
		min-width: 0;
		height: 22px;
		padding: 0 0.5rem;
		border-radius: 999px;
		background: var(--btn-regular-bg);
		font-size: 11px;
		color: var(--content-meta);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.pv-addr svg {
		width: 10px;
		height: 10px;
		flex: none;
	}

	.pv-size {
		flex: none;
		font-size: 11px;
		color: var(--content-meta);
		font-variant-numeric: tabular-nums;
	}

	/* 窗口可以滚动：首屏之后的内容（文章列表等）能滚出来看，
	   和参考实现的 iframe 一致。contain 避免滚到底后把页面一起带走。 */
	.pv-frame {
		position: relative;
		overflow-x: hidden;
		overflow-y: auto;
		overscroll-behavior: contain;
		background: var(--page-bg);
	}

	/* 缩放后的占位层：transform 不改变布局盒，滚动范围由这层给出 */
	.pv-scale {
		position: relative;
	}

	/* ── 画布：1024 宽真实桌面版式 ── */
	.pv-canvas {
		--pv-primary: oklch(0.72 0.14 var(--pv-hue, 270));
		width: 1024px;
		transform-origin: top left;
		display: grid;
		grid-template-rows: 52px 280px auto;
		background: var(--page-bg);
		color: var(--deep-text);
	}

	.pv-nav {
		display: flex;
		align-items: center;
		gap: 22px;
		padding: 0 22px;
		background: var(--card-bg);
		border-bottom: 1px solid var(--line-divider);
	}
	.pv-brand {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 18px;
		font-weight: 700;
		color: var(--pv-primary);
		white-space: nowrap;
	}
	.pv-mark {
		width: 20px;
		height: 20px;
		border-radius: 50%;
		background: var(--pv-primary);
	}
	.pv-menu {
		display: flex;
		gap: 18px;
		font-size: 14px;
		color: var(--content-meta);
	}
	.pv-tools {
		display: flex;
		gap: 11px;
		margin-left: auto;
		color: var(--content-meta);
	}
	.pv-tools svg {
		width: 17px;
		height: 17px;
		display: block;
	}

	.pv-banner {
		position: relative;
		overflow: hidden;
	}
	.pv-banner-cover {
		position: absolute;
		inset: 0;
	}
	.pv-banner-cover img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}
	/* 没有可用底图时用色相铺一层，避免出现破图 */
	.pv-banner-fallback {
		width: 100%;
		height: 100%;
		background: linear-gradient(
			135deg,
			color-mix(in oklab, var(--pv-primary) 45%, var(--page-bg)),
			color-mix(in oklab, var(--pv-primary) 12%, var(--page-bg))
		);
	}
	.pv-scrim {
		position: absolute;
		inset: 0;
		background: rgb(0 0 0 / 0.22);
		pointer-events: none;
	}
	/* 与前台一致：横幅覆盖层不吃事件，只有被映射的区域重新打开 */
	.pv-banner-text {
		position: relative;
		height: 100%;
		padding: 0 56px;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 11px;
		text-align: center;
		pointer-events: none;
	}
	.pv-banner-text > * {
		pointer-events: auto;
	}
	.pv-banner-title {
		font-size: 38px;
		font-weight: 700;
		line-height: 1.2;
		color: #fff;
		text-shadow: 2px 2px 4px rgb(0 0 0 / 0.7);
	}
	.pv-banner-sub {
		font-size: 16px;
		line-height: 1.4;
		color: rgb(255 255 255 / 0.9);
		text-shadow: 1px 1px 2px rgb(0 0 0 / 0.6);
	}

	.pv-body {
		display: grid;
		grid-template-columns: 240px minmax(0, 1fr);
		gap: 16px;
		padding: 16px;
	}

	.pv-card {
		border-radius: var(--radius-large);
		background: var(--card-bg);
		overflow: hidden;
	}

	.pv-profile {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		padding: 12px;
		text-align: center;
		align-self: start;
	}
	.pv-avatar {
		width: 100%;
		height: 108px;
		border-radius: 12px;
		overflow: hidden;
		display: grid;
		place-items: center;
		background: color-mix(in oklab, var(--pv-primary) 16%, var(--card-bg));
		color: var(--pv-primary);
		font-size: 34px;
		font-weight: 700;
	}
	.pv-avatar img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}
	.pv-name {
		font-size: 20px;
		font-weight: 700;
		line-height: 1.25;
		margin-top: 2px;
	}
	.pv-rule {
		width: 20px;
		height: 4px;
		border-radius: 999px;
		background: var(--pv-primary);
	}
	.pv-bio {
		font-size: 13px;
		line-height: 1.4;
		color: var(--content-meta);
	}
	.pv-links {
		display: flex;
		gap: 8px;
		padding-top: 6px;
	}
	.pv-links i {
		width: 34px;
		height: 34px;
		border-radius: 8px;
		background: var(--btn-regular-bg);
		color: var(--btn-content);
		display: grid;
		place-items: center;
		font-size: 14px;
		font-style: normal;
	}

	.pv-posts {
		display: flex;
		flex-direction: column;
		gap: 16px;
		min-width: 0;
	}
	.pv-post {
		display: flex;
		gap: 14px;
		padding: 16px 16px 16px 20px;
		min-height: 150px;
	}
	.pv-post-text {
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
		flex: 1;
	}
	.pv-post-title {
		font-size: 21px;
		font-weight: 700;
		line-height: 1.3;
		position: relative;
		padding-left: 14px;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		overflow: hidden;
	}
	.pv-post-title::before {
		content: "";
		position: absolute;
		left: 0;
		top: 5px;
		width: 4px;
		height: 20px;
		border-radius: 4px;
		background: var(--pv-primary);
	}
	.pv-post-meta {
		font-size: 12px;
		color: var(--content-meta);
	}
	/* 文章封面来自各篇 frontmatter，后台拿不到，用色相块占位 */
	.pv-post-cover {
		width: 30%;
		border-radius: 12px;
		flex: none;
		background: color-mix(in oklab, var(--pv-primary) 14%, var(--card-bg));
	}

	/* ── 命中高亮：一次只亮一个 ── */
	.hot {
		outline: 2px dashed var(--pv-primary);
		outline-offset: 3px;
		border-radius: 6px;
	}

	/* ── 键盘路径 ── */
	.pv-foot {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding-top: 0.75rem;
	}

	.pv-targets {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.pv-target {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		padding: 0.375rem 0.75rem;
		font-family: inherit;
		font-size: var(--admin-fs-meta, 0.75rem);
		color: var(--deep-text);
		background: var(--btn-regular-bg);
		border: 1px solid transparent;
		border-radius: 999px;
		cursor: pointer;
	}
	.pv-target:hover {
		background: var(--btn-regular-bg-hover, var(--btn-regular-bg));
		border-color: var(--line-divider);
	}
	.pv-target:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}
	.pv-dot {
		width: 5px;
		height: 5px;
		border-radius: 50%;
		background: var(--pv-primary, var(--primary));
	}

	.pv-hint {
		margin: 0;
		font-size: var(--admin-fs-meta, 0.75rem);
		color: var(--content-meta);
		min-height: 1.2em;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.pv-hint code {
		font-size: 11px;
		padding: 0 0.25rem;
		border-radius: 4px;
		background: var(--btn-regular-bg);
		color: var(--btn-content);
	}
</style>
