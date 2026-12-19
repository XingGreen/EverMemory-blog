<script lang="ts">
import { untrack } from "svelte";
import Icon from "@/components/common/Icon.svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import type { AdminConfigItem } from "@/utils/admin-settings";
import ConfigEditor from "./ConfigEditor.svelte";

let {
	item,
	data,
	error,
	isLoading,
	hints = {},
	dirtyPaths = new Set<string>(),
	flashPath = "",
	onUpdate,
	onRetry,
}: {
	item: AdminConfigItem;
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	data: Record<string, any> | string | null;
	error: string;
	isLoading: boolean;
	/** 从配置源码注释提取出的字段描述（路径 → 中文原文） */
	hints?: Record<string, string>;
	/** 未保存改动的字段路径（用于行级高亮） */
	dirtyPaths?: Set<string>;
	/** 从脏清单跳转过来时高亮的字段路径 */
	flashPath?: string;
	onUpdate?: (value: string | Record<string, any>) => void;
	/** 加载失败/超时后的重试入口 */
	onRetry?: () => void;
} = $props();

// html 等原始文本配置的本地编辑副本（受控组件，随 data 刷新）
let htmlText = $state(untrack(() => (typeof data === "string" ? data : "")));
$effect(() => {
	if (item.kind === "html" && typeof data === "string") htmlText = data;
});
</script>

<div class="settings-editor">
	<!-- 生效方式是这一页最容易被误解的地方：保存成功 ≠ 前台已变。
	     两条文案对应后台的两类配置（CONFIG_ITEMS 的 runtime 标记）：
	     标了 runtime 的写覆盖层、立刻生效；其余改的是源码，要重新构建才进产物。 -->
	{#if !isLoading && !error}
		{#if item.runtime}
			<div class="editor-status runtime-tip">
				<Icon icon="material-symbols:bolt" class="tab-icon" />
				{i18n(I18nKey.configEffectRuntime)}
			</div>
		{:else}
			<div class="editor-status rebuild-tip">
				<Icon icon="material-symbols:schedule" class="tab-icon" />
				{i18n(I18nKey.configEffectRebuild)}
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
		<div class="editor-status error">
			<span>{i18n(I18nKey.configLoadFailed)}: {error}</span>
			{#if onRetry}
				<button type="button" class="ui-btn ui-btn-soft" onclick={onRetry}>
					<Icon icon="material-symbols:refresh" class="tab-icon" />
					{i18n(I18nKey.configRetry)}
				</button>
			{/if}
		</div>
	{:else if item.kind === "html" && typeof data === "string"}
		<div class="editor-body">
			<textarea
				class="json-editor"
				class:dirty={dirtyPaths.size > 0}
				class:field-flash={!!flashPath}
				value={htmlText}
				spellcheck="false"
				aria-label={i18n(I18nKey.configHtmlContent)}
				oninput={(e) => {
					htmlText = e.currentTarget.value;
					onUpdate?.(htmlText);
				}}
			></textarea>
		</div>
	{:else if data && typeof data === "object"}
		<div class="editor-body">
			<ConfigEditor
				data={data}
				fileKey={item.key}
				{hints}
				{dirtyPaths}
				{flashPath}
			/>
		</div>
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
	/* 编辑器不再自带卡片表面：它始终嵌在页面卡片（设置工作区 / AdminPage）里，
	   再套一层 card-base 会形成「卡片套卡片」。内边距与背景交给外层页面卡承担，
	   这里只负责纵向排布。 */
	.settings-editor {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		min-width: 0;
	}

	.editor-status {
		padding: 2.5rem 1.5rem;
		text-align: center;
		color: var(--content-meta);
		font-size: 0.875rem;
	}

	.editor-status.error {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.75rem;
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

	/* ── 原始文本编辑（html 配置） ── */

	:global(.tab-icon) {
		font-size: 1.125rem;
	}

	.editor-body {
		padding-top: 0.125rem;
		min-width: 0;
	}

	/* 原始文本编辑器：沿用统一输入框的描边与圆角，字号保留等宽代码规格 */
	.json-editor {
		width: 100%;
		min-height: 18rem;
		padding: 1rem;
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--admin-fs-body, 0.875rem);
		line-height: 1.6;
		color: var(--deep-text);
		background: var(--card-bg);
		border: 1px solid var(--line-divider);
		border-radius: 0.75rem;
		resize: vertical;
		box-sizing: border-box;
		transition: border-color 0.15s;
		tab-size: 2;
	}

	.json-editor:focus {
		outline: none;
		border-color: var(--primary);
	}

	.json-editor:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 1px;
	}

	/* 源码/HTML 编辑器的脏高亮与跳转闪烁，沿用 env 字段行视觉 */
	.json-editor.dirty {
		box-shadow: inset 2px 0 0 var(--primary);
	}

	.json-editor.field-flash {
		animation: field-breathe 0.8s ease-in-out 2;
	}

	@keyframes field-breathe {
		0%,
		100% {
			background: color-mix(in oklab, var(--primary) 6%, transparent);
			box-shadow: inset 3px 0 0
				color-mix(in oklab, var(--primary) 35%, transparent);
		}
		50% {
			background: color-mix(in oklab, var(--primary) 14%, transparent);
			box-shadow: inset 3px 0 0 var(--primary);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.json-editor.field-flash {
			animation: none;
			background: color-mix(in oklab, var(--primary) 12%, transparent);
		}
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
