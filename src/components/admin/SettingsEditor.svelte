<script lang="ts">
import { untrack } from "svelte";
import Icon from "@/components/common/Icon.svelte";
import { backgroundWallpaper, profileConfig, siteConfig } from "@/config";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import type { AdminConfigItem } from "@/utils/admin-settings";
import ConfigEditor from "./ConfigEditor.svelte";
import { configImageUrl } from "./previewAssets";
import SettingsInspector from "./SettingsInspector.svelte";
import SettingsPreview from "./SettingsPreview.svelte";
import { PREVIEW_CONFIG_KEYS, PREVIEW_REGIONS } from "./settingsPreviewRegions";

let {
	item,
	data,
	error,
	isLoading,
	source = "",
	remote = false,
	posts = [],
	onUpdate,
	onModeChange,
	onSourceChange,
}: {
	item: AdminConfigItem;
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	data: Record<string, any> | string | null;
	error: string;
	isLoading: boolean;
	source: string;
	// 线上（Serverless）环境：无本地文件，仅有远程源码，只能源码模式
	remote: boolean;
	/** 预览用的最近文章，由父级传入；没有时预览只剩首屏骨架 */
	posts?: { title: string; published?: string; category?: string }[];
	onUpdate?: (value: string | Record<string, any>) => void;
	onModeChange?: (mode: "form" | "source") => void;
	onSourceChange?: (source: string) => void;
} = $props();

/**
 * 方案 F 单页验证：site 配置页改用「结构列表 + 画布 + 选中检查器」，
 * 完整字段表收进下方「高级设置」，旧预览在该页停用。
 */
const usesStudio = $derived(item.key === "site");

/**
 * 可视化预览挂在「首页上有可见区域」的配置页上，映射表见 settingsPreviewRegions。
 * 预览只定位本文件自己的字段——跨文件跳转在改成「每页各自的区域」之后不再需要。
 */
const hasPreview = $derived(PREVIEW_CONFIG_KEYS.includes(item.key));
const previewRegions = $derived(PREVIEW_REGIONS[item.key] ?? []);

// 高级设置折叠区（仅 site 工作区使用）
let advancedOpen = $state(false);

// 本文件内的定位请求；带上 key，切到别的配置文件后自动失效
let localFocus = $state<{
	key: string;
	request: { path: string };
} | null>(null);

// 传下去的对象必须引用稳定，否则 ConfigEditor 的 effect 会反复触发
const activeFocus = $derived(
	localFocus?.key === item.key ? localFocus.request : null,
);

function handlePick(path: string) {
	localFocus = { key: item.key, request: { path } };
}

// ── 预览的取值 ──
// 当前正在编辑的字段直接反映到画布上（改标题、拖色相立刻能看见）；
// 不属于本文件的字段回落到构建期的静态配置。
function text(value: unknown): string {
	if (typeof value === "string") return value;
	if (Array.isArray(value)) {
		return value.filter((part) => typeof part === "string").join("\n");
	}
	return "";
}

function firstImage(value: unknown): string | null {
	return configImageUrl(Array.isArray(value) ? value[0] : value);
}

// 配置是半结构化的：编辑中的草稿可能只填了一半，所以统一用 at() 逐层取，
// 取不到就是 undefined，由下面的 || 兜底到构建期配置，不做非空断言。
function at(source: unknown, ...keys: string[]): unknown {
	let cur = source;
	for (const key of keys) {
		if (!cur || typeof cur !== "object") return undefined;
		cur = (cur as Record<string, unknown>)[key];
	}
	return cur;
}

const previewValues = $derived.by(() => {
	const draft: unknown = data && typeof data === "object" ? data : {};
	const owns = (key: string) => item.key === key;

	const site = owns("site") ? draft : siteConfig;
	const wallpaper = owns("wallpaper") ? draft : backgroundWallpaper;
	const profile = owns("profile") ? draft : profileConfig;

	const pages = (at(site, "pages") ?? {}) as Record<string, boolean>;
	const hue = Number(at(site, "themeColor", "hue"));

	return {
		title: text(at(site, "title")) || siteConfig.title,
		hue: Number.isFinite(hue) ? hue : siteConfig.themeColor.hue,
		menu: [
			{ label: i18n(I18nKey.home), on: true },
			{ label: i18n(I18nKey.archive), on: true },
			{ label: i18n(I18nKey.friends), on: pages.friends !== false },
			{ label: i18n(I18nKey.guestbook), on: pages.guestbook !== false },
		],
		bannerTitle:
			text(at(wallpaper, "common", "homeText", "title")) ||
			text(backgroundWallpaper.common.homeText.title),
		bannerSubtitle:
			text(at(wallpaper, "common", "homeText", "subtitle")) ||
			text(backgroundWallpaper.common.homeText.subtitle),
		bannerImage: firstImage(at(wallpaper, "src", "desktop")),
		avatar:
			firstImage(at(profile, "avatar")) ?? firstImage(profileConfig.avatar),
		name: text(at(profile, "name")) || profileConfig.name,
		bio: text(at(profile, "bio")) || profileConfig.bio,
	};
});

// ── 侧栏布局 ──
// 预览常驻表单右侧，高度吃掉滚动容器的剩余空间；容器窄到放不下两栏时
// 收成右下角按钮，点开是底部浮层。
const PREVIEW_ASIDE_MIN = 940;

let shellEl = $state<HTMLDivElement | null>(null);
let wide = $state(false);
let room = $state(0);
let sheetOpen = $state(false);
let sheetHeight = $state(0);
// 浮层里留给画布的高度：由容器实测，不靠固定扣减，避免头部/内边距一变就溢出
let sheetBodyEl = $state<HTMLDivElement | null>(null);
let sheetBodyHeight = $state(0);

$effect(() => {
	const el = shellEl;
	if (!el) return;
	const scroller = el.closest(".settings-body") as HTMLElement | null;

	function measure() {
		if (!el) return;
		wide = el.clientWidth >= PREVIEW_ASIDE_MIN;
		if (!scroller) {
			room = 0;
			return;
		}
		const styles = getComputedStyle(scroller);
		const padding =
			(Number.parseFloat(styles.paddingTop) || 0) +
			(Number.parseFloat(styles.paddingBottom) || 0);
		room = Math.max(320, Math.round(scroller.clientHeight - padding));
	}

	measure();
	const observer = new ResizeObserver(measure);
	observer.observe(el);
	if (scroller) observer.observe(scroller);
	return () => observer.disconnect();
});

function openSheet() {
	sheetHeight = Math.round(window.innerHeight * 0.86);
	sheetOpen = true;
}

// 浮层打开后才有这个容器，所以绑在 state 上让 effect 跟着重跑
$effect(() => {
	const el = sheetBodyEl;
	if (!el) return;
	sheetBodyHeight = el.clientHeight;
	const observer = new ResizeObserver(() => {
		sheetBodyHeight = el.clientHeight;
	});
	observer.observe(el);
	return () => observer.disconnect();
});

function closeSheet() {
	sheetOpen = false;
}

// html 等原始文本配置的本地编辑副本（受控组件，随 data 刷新）
let htmlText = $state(
	untrack(() =>
		typeof data === "string" ? data : remote && source ? source : "",
	),
);
$effect(() => {
	if (item.kind === "html") {
		const initial =
			typeof data === "string" ? data : remote && source ? source : null;
		if (initial !== null) htmlText = initial;
	}
});

// json 配置的可视表单 / 源码（真实文件）双模式
// 远程（线上）且无快照数据时首帧即源码模式，避免 data 为空时误渲染表单组件
let mode: "form" | "source" = $state(
	untrack(() => (remote && !data ? "source" : "form")),
);
let sourceDraft = $state("");

// 进入源码模式：以磁盘文件原文生成草稿
function goSource() {
	mode = "source";
	sourceDraft = source;
	onModeChange?.("source");
	onSourceChange?.(sourceDraft);
}

// 切回可视化表单：直接切换（保存时后端会做源码语法校验并回滚）
function goFormMode() {
	mode = "form";
	onModeChange?.("form");
}

// 外部重新加载配置（source 变化）时，若正处于源码模式则同步刷新草稿
$effect(() => {
	if (mode === "source" && source) {
		sourceDraft = source;
	}
});

// 线上环境无快照数据时强制源码模式（有快照数据则表单/源码皆可用）
$effect(() => {
	if (remote && !data) {
		mode = "source";
		if (source) sourceDraft = source;
	}
});

const showPreview = $derived(
	!usesStudio &&
		hasPreview &&
		mode === "form" &&
		!!data &&
		typeof data === "object",
);
</script>

<svelte:window
	onkeydown={(event) => {
		if (event.key === "Escape" && sheetOpen) closeSheet();
	}}
/>

<div class="settings-shell" class:wide bind:this={shellEl}>
	<div class="card-base settings-editor">
		<!-- 生效方式是这一页最容易被误解的地方：保存成功 ≠ 前台已变。
		     两条文案对应后台的两类配置（CONFIG_ITEMS 的 runtime 标记）：
		     标了 runtime 的写覆盖层、立刻生效；其余改的是源码，要重新构建才进产物。 -->
		{#if mode === "form"}
			{#if item.runtime}
				<div class="editor-status runtime-tip">
					<Icon icon="material-symbols:bolt" class="tab-icon" />
					保存后立即生效，无需重新构建
				</div>
			{:else}
				<div class="editor-status rebuild-tip">
					<Icon icon="material-symbols:schedule" class="tab-icon" />
					保存会改源码，需要重新构建站点后才在前台生效
				</div>
			{/if}
		{/if}
		{#if isLoading}
			<!-- 骨架屏：占住表单的真实排版高度，加载完成不跳动 -->
			<div class="editor-skeleton" aria-hidden="true">
				<div class="sk sk-title"></div>
				<div class="sk sk-line"></div>
				<div class="sk sk-line"></div>
				<div class="sk sk-area"></div>
				<div class="sk sk-line"></div>
				<div class="sk sk-line"></div>
			</div>
		{:else if error}
			<div class="editor-status error">{i18n(I18nKey.configLoadFailed)}: {error}</div>
		{:else if item.kind === "html" && (typeof data === "string" || (remote && source))}
			<div class="editor-body">
				<textarea
					class="json-editor"
					value={htmlText}
					spellcheck="false"
					oninput={(e) => {
						htmlText = e.currentTarget.value;
						onUpdate?.(htmlText);
					}}
				></textarea>
			</div>
		{:else if (data && typeof data === "object") || (remote && source)}
			<!-- json 配置：可视化表单 / 源码（真实文件）模式切换 -->
			<div class="mode-tabs">
				{#if !(remote && !data)}
					<button
						type="button"
						class:active={mode === "form"}
						onclick={goFormMode}
					>
						<Icon icon="material-symbols:view-quilt-outline" class="tab-icon" />
						{i18n(I18nKey.configModeForm)}
					</button>
				{/if}
				<button
					type="button"
					class:active={mode === "source"}
					onclick={goSource}
				>
					<Icon icon="material-symbols:data-object" class="tab-icon" />
					{i18n(I18nKey.configModeSource)}
				</button>
			</div>
			{#if mode === "form" && data && typeof data === "object"}
				<div class="editor-body">
					{#if usesStudio}
						<SettingsInspector data={data} {posts} />
						<details class="advanced" bind:open={advancedOpen}>
							<summary>
								<span class="advanced-icon">
									<Icon icon="material-symbols:tune" />
								</span>
								<span class="advanced-text">
									<span class="advanced-title">
										{i18n(I18nKey.configStudioAdvanced)}
									</span>
									<span class="advanced-hint">
										{i18n(I18nKey.configStudioAdvancedHint)}
									</span>
								</span>
								<span class="advanced-chevron">
									<Icon icon="material-symbols:expand-more-rounded" />
								</span>
							</summary>
							<div class="advanced-body">
								<ConfigEditor data={data} fileKey={item.key} />
							</div>
						</details>
					{:else}
						<ConfigEditor
							data={data}
							fileKey={item.key}
							focusRequest={activeFocus}
						/>
					{/if}
				</div>
			{:else}
				<div class="editor-body">
					<textarea
						class="json-editor"
						value={sourceDraft}
						spellcheck="false"
						oninput={(e) => {
							sourceDraft = e.currentTarget.value;
							onSourceChange?.(sourceDraft);
						}}
					></textarea>
				</div>
			{/if}
		{/if}

		<div class="editor-file">
			{#if item.kind === "html"}
				{i18n(I18nKey.configFile).replace("{file}", item.file)}
			{:else}
				{i18n(I18nKey.configFile)
					.replace("{file}", item.file)
					.replace("{exportName}", item.exportName)}
			{/if}
		</div>
	</div>

	{#if showPreview && wide}
		<aside class="settings-preview-aside">
			<SettingsPreview
				configKey={item.key}
				regions={previewRegions}
				values={previewValues}
				{posts}
				height={room}
				onpick={handlePick}
			/>
		</aside>
	{/if}
</div>

{#if showPreview && !wide && !sheetOpen}
	<button type="button" class="preview-launcher" onclick={openSheet}>
		<Icon icon="material-symbols:visibility-outline" class="tab-icon" />
		{i18n(I18nKey.configPreviewTitle)}
	</button>
{/if}

{#if showPreview && !wide && sheetOpen}
	<!-- 遮罩点一下即关；Esc 已绑定，键盘用户不依赖这块遮罩 -->
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<div
		class="preview-sheet-backdrop"
		role="presentation"
		onclick={closeSheet}
	></div>
	<div class="preview-sheet" style:height={`${sheetHeight}px`}>
		<div class="preview-sheet-head">
			<span>{i18n(I18nKey.configPreviewTitle)}</span>
			<button
				type="button"
				class="preview-sheet-close"
				aria-label={i18n(I18nKey.configPreviewClose)}
				onclick={closeSheet}
			>
				<Icon icon="material-symbols:close-rounded" />
			</button>
		</div>
		<div class="preview-sheet-body" bind:this={sheetBodyEl}>
			<SettingsPreview
				configKey={item.key}
				regions={previewRegions}
				values={previewValues}
				{posts}
				height={sheetBodyHeight}
				onpick={(path) => {
					handlePick(path);
					closeSheet();
				}}
			/>
		</div>
	</div>
{/if}

<style>
	/* 两栏：表单在左，预览常驻在右。窄到放不下两栏时预览收成按钮。 */
	.settings-shell {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-items: start;
		gap: 1.25rem;
	}

	/* 两栏比例由 JS 的 wide 决定；侧栏只在 wide 时渲染。
	   侧栏宽度随容器伸缩：太窄时预览看不清，太宽时表单被挤扁，所以夹在 420~560 之间 */
	.settings-shell.wide {
		grid-template-columns: minmax(0, 1fr) clamp(420px, 38%, 560px);
	}

	.settings-preview-aside {
		position: sticky;
		top: 0;
		min-width: 0;
	}

	.settings-editor {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		/* 卡片内边距 24px，留出呼吸感 */
		padding: 1.5rem;
		border: 1px solid transparent;
		border-radius: var(--radius-large);
		background: color-mix(in oklab, var(--card-bg) 88%, transparent);
		-webkit-backdrop-filter: blur(12px);
		backdrop-filter: blur(12px);
		box-shadow: var(--shadow-card);
	}

	/* site 工作区在窄工作区内三栏并排，卡片内边距收紧一档把宽度让给画布 */
	.settings-editor.studio-card {
		padding: 1rem 1.25rem 1.25rem;
	}

	.editor-status {
		padding: 2.5rem 1.5rem;
		text-align: center;
		color: var(--content-meta);
		font-size: 0.875rem;
	}

	.editor-status.error {
		color: var(--destructive);
	}

	/* 生效方式提示条：.editor-status 的空状态内边距不适合当横幅，这里收紧成一行 */
	.editor-status.runtime-tip,
	.editor-status.rebuild-tip {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.5rem 0.75rem;
		border-radius: var(--radius-large);
		text-align: left;
		font-size: var(--admin-fs-meta, 0.75rem);
	}

	/* 运行时项用主色：它确实是「保存即完成」，值得一个正向标记 */
	.editor-status.runtime-tip {
		color: var(--primary);
		background: color-mix(in oklab, var(--primary) 12%, transparent);
	}

	/* 需重建项用中性墨色：这不是需要你处理的事，只是一个事实 */
	.editor-status.rebuild-tip {
		color: var(--content-meta);
		background: var(--btn-regular-bg);
	}

	/* ── 模式切换 ── */
	.mode-tabs {
		display: inline-flex;
		gap: 0.25rem;
		padding: 0.25rem;
		background: var(--btn-regular-bg);
		border: 1px solid transparent;
		border-radius: 999px;
		align-self: flex-start;
	}

	.mode-tabs button {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		padding: 0.4rem 1rem;
		border: none;
		border-radius: 999px;
		background: transparent;
		color: var(--content-meta);
		font-size: 0.8125rem;
		white-space: nowrap;
		cursor: pointer;
		transition: background 0.2s, color 0.2s;
	}

	.mode-tabs button:hover {
		color: var(--deep-text);
	}

	.mode-tabs button.active {
		background: var(--primary);
		color: var(--primary-foreground);
		font-weight: 600;
	}

	:global(.tab-icon) {
		font-size: 1.125rem;
	}

	.editor-body {
		padding-top: 0.125rem;
	}

	/* ── 高级设置折叠区（site 工作区）：默认收起，保留完整字段覆盖 ── */
	.advanced {
		margin-top: 0.75rem;
		border-radius: var(--radius-xl);
		background: color-mix(in oklab, var(--btn-regular-bg) 55%, transparent);
	}

	.advanced > summary {
		display: flex;
		align-items: center;
		gap: 0.625rem;
		padding: 0.625rem 0.75rem;
		list-style: none;
		cursor: pointer;
		border-radius: var(--radius-xl);
	}

	.advanced > summary::-webkit-details-marker {
		display: none;
	}

	.advanced > summary:hover {
		background: color-mix(in oklab, var(--btn-regular-bg) 85%, transparent);
	}

	.advanced > summary:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}

	.advanced-icon {
		display: inline-flex;
		flex: none;
		color: var(--content-meta);
		font-size: 1.125rem;
	}

	.advanced-text {
		display: flex;
		flex-direction: column;
		gap: 0.0625rem;
		flex: 1;
		min-width: 0;
	}

	.advanced-title {
		font-size: var(--admin-fs-body, 0.875rem);
		font-weight: 600;
		color: var(--deep-text);
	}

	.advanced-hint {
		font-size: var(--admin-fs-meta, 0.75rem);
		color: var(--content-meta);
	}

	.advanced-chevron {
		display: inline-flex;
		flex: none;
		color: var(--content-meta);
		transition: transform 0.2s;
	}

	.advanced[open] .advanced-chevron {
		transform: rotate(180deg);
	}

	.advanced-body {
		padding: 0.25rem 0.75rem 0.75rem;
	}

	/* 源码编辑器：无边框，底色比卡片暗一档 */
	.json-editor {
		width: 100%;
		min-height: 18rem;
		padding: 1rem;
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: 0.8125rem;
		line-height: 1.6;
		color: var(--deep-text);
		background: color-mix(in oklab, var(--page-bg) 70%, var(--card-bg));
		border: 1px solid transparent;
		border-radius: var(--radius-xl);
		resize: vertical;
		box-sizing: border-box;
		transition: background 0.2s, box-shadow 0.2s;
		tab-size: 2;
	}

	.json-editor:focus {
		outline: none;
		background: var(--page-bg);
		box-shadow: 0 0 0 2px color-mix(in oklab, var(--primary) 55%, transparent);
	}

	/* 文件位置：去掉虚线分隔，用极低对比度纯文本 */
	.editor-file {
		margin-top: 0.5rem;
		padding-top: 0.5rem;
		font-size: 0.75rem;
		color: color-mix(in oklab, var(--content-meta) 55%, transparent);
		font-family: var(--font-mono, monospace);
		word-break: break-all;
	}

	/* ── 窄屏：右下角按钮 + 底部浮层 ── */
	.preview-launcher {
		position: fixed;
		right: 1.5rem;
		bottom: 5.5rem;
		z-index: 30;
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		padding: 0.625rem 1.125rem;
		border: none;
		border-radius: 999px;
		background: var(--primary);
		color: var(--primary-foreground);
		font-family: inherit;
		font-size: 0.8125rem;
		font-weight: 600;
		cursor: pointer;
		box-shadow: 0 6px 20px color-mix(in oklab, var(--primary) 35%, transparent);
	}

	.preview-sheet-backdrop {
		position: fixed;
		inset: 0;
		z-index: 40;
		background: rgb(0 0 0 / 0.35);
	}

	/* 宽底浮层：贴住底边、接近满宽，画布才能按 ~1:1 渲染。
	   常规宽屏（1440/1512）下这是预览的主要形态，右侧粘性栏要 ≥1600 才出现。 */
	.preview-sheet {
		position: fixed;
		left: 50%;
		bottom: 0;
		transform: translateX(-50%);
		z-index: 41;
		width: min(1080px, calc(100vw - 2rem));
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		padding: 0.75rem 0.75rem 1rem;
		border-radius: var(--radius-xl) var(--radius-xl) 0 0;
		background: var(--card-bg);
		box-shadow: 0 -8px 48px rgb(0 0 0 / 0.24);
	}

	/* 画布吃掉剩余高度；height 由这个容器的实测值传给画布做几何计算 */
	.preview-sheet-body {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}

	.preview-sheet-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		font-size: var(--admin-fs-body, 0.875rem);
		font-weight: 600;
		color: var(--deep-text);
	}

	.preview-sheet-close {
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		border: none;
		border-radius: 8px;
		background: transparent;
		color: var(--content-meta);
		cursor: pointer;
	}

	.preview-sheet-close:hover {
		background: var(--btn-regular-bg);
		color: var(--deep-text);
	}

	/* ── 加载骨架屏：shimmer 扫过，reduced-motion 时静止为灰块 ── */
	.editor-skeleton {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		padding: 0.5rem 0;
	}

	.sk {
		border-radius: 8px;
		background: linear-gradient(
			100deg,
			var(--input-bg) 40%,
			color-mix(in oklab, var(--deep-text) 8%, var(--input-bg)) 50%,
			var(--input-bg) 60%
		);
		background-size: 200% 100%;
		animation: sk-sweep 1.4s ease-in-out infinite;
	}

	.sk-title {
		height: 1.25rem;
		width: 30%;
	}

	.sk-line {
		height: 2.5rem;
		width: 100%;
	}

	.sk-area {
		height: 8rem;
		width: 100%;
	}

	@keyframes sk-sweep {
		from {
			background-position: 200% 0;
		}
		to {
			background-position: -200% 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.sk {
			animation: none;
		}
	}
</style>
