<script lang="ts">
import { untrack } from "svelte";
import Icon from "@/components/common/Icon.svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import type { AdminConfigItem } from "@/utils/admin-settings";
import ConfigEditor from "./ConfigEditor.svelte";
import SettingsPreview from "./SettingsPreview.svelte";

let {
	item,
	data,
	error,
	isLoading,
	source = "",
	remote = false,
	focusRequest = null,
	onUpdate,
	onModeChange,
	onSourceChange,
	onjump,
}: {
	item: AdminConfigItem;
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	data: Record<string, any> | string | null;
	error: string;
	isLoading: boolean;
	source: string;
	// 线上（Serverless）环境：无本地文件，仅有远程源码，只能源码模式
	remote: boolean;
	/** 由父级发起、指向本文件某个字段的定位请求（跨文件跳转落地时用） */
	focusRequest?: { path: string } | null;
	onUpdate?: (value: string | Record<string, any>) => void;
	onModeChange?: (mode: "form" | "source") => void;
	onSourceChange?: (source: string) => void;
	/** 预览命中的字段属于另一个配置文件：交给父级换页 */
	onjump?: (configKey: string, path: string) => void;
} = $props();

/**
 * 可视化预览只在「站点配置」和「背景壁纸」两页开放。
 * 这两页合起来才凑齐首页的可见区域：品牌名与主题色在 site，横幅文字在 wallpaper。
 * 两边都放预览，是因为跨文件跳转是双向的——从站点配置点横幅标题落到壁纸页后，
 * 如果那一页没有预览，刚建立的视觉上下文就断了。
 * 同文件内直接定位，跨文件交给父级换页后再定位。
 */
const PREVIEW_CONFIG_KEYS = new Set(["site", "wallpaper"]);

// 本文件内的定位请求；带上 key，切到别的配置文件后自动失效
let localFocus = $state<{
	key: string;
	request: { path: string };
} | null>(null);

// 传下去的对象必须引用稳定，否则 ConfigEditor 的 effect 会反复触发
const activeFocus = $derived(
	localFocus?.key === item.key ? localFocus.request : focusRequest,
);

function handlePick(pick: { configKey: string; path: string }) {
	if (pick.configKey === item.key) {
		localFocus = { key: item.key, request: { path: pick.path } };
		return;
	}
	onjump?.(pick.configKey, pick.path);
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
</script>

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
			{#if PREVIEW_CONFIG_KEYS.has(item.key)}
				<SettingsPreview onpick={handlePick} />
			{/if}
			<div class="editor-body">
				<ConfigEditor
					data={data}
					fileKey={item.key}
					focusRequest={activeFocus}
				/>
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

<style>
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