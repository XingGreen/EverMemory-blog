<script module lang="ts">
import type { DirtyDiffRow } from "./DirtyDiffList.svelte";

/**
 * 保存栏需要的全部状态与回调。设置工作区与环境变量页各自组装一份，
 * 组件本身不持有任何状态，只负责呈现与转发点击。
 */
export type ConfigSaveBarProps = {
	/** 是否存在未保存改动：决定计数按钮与「放弃」是否出现 */
	dirty: boolean;
	/** 未保存字段数，显示在计数按钮上 */
	count: number;
	saving: boolean;
	loading: boolean;
	/** 保存按钮文案：保存中与常态由调用方翻译好再传 */
	saveLabel: string;
	/** 生效方式：true = 即时生效，false = 需重建；不传则不显示该状态 */
	runtime?: boolean;
	/** 重新加载；不传则不显示该按钮（环境变量页没有重载语义） */
	onReload?: () => void;
	onDiscard: () => void;
	onSave: () => void;
	rows: DirtyDiffRow[];
	listId: string;
	open: boolean;
	onToggleList: () => void;
	onJump: (key: string) => void;
};
</script>

<script lang="ts">
import Icon from "@/components/common/Icon.svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import DirtyDiffList from "./DirtyDiffList.svelte";

/**
 * 配置页保存栏：未保存计数（点开是逐行 diff）+ 放弃 / 重新加载 / 保存。
 *
 * 设置工作区与环境变量页原本各有一份几乎逐字相同的实现，改一处必须记得改
 * 另一处；统一到这里后只保留一份。保存栏渲染在页面滚动容器之外，因此天然
 * 常驻底部，不需要 sticky。
 */
let {
	dirty,
	count,
	saving,
	loading,
	saveLabel,
	runtime,
	onReload,
	onDiscard,
	onSave,
	rows,
	listId,
	open,
	onToggleList,
	onJump,
}: ConfigSaveBarProps = $props();
</script>

<div class="savebar" role="status">
	{#if dirty}
		<!-- 复用环境变量页的未保存提示：点开就是逐字段 diff -->
		<button
			class="savebar-notice"
			type="button"
			aria-expanded={open}
			aria-controls={listId}
			onclick={onToggleList}
		>
			<Icon icon="material-symbols:error-outline" />
			<span
				>{i18n(I18nKey.secretsUnsavedCount).replace(
					"{count}",
					String(count),
				)}</span
			>
			<Icon
				icon={open
					? "material-symbols:keyboard-arrow-up-rounded"
					: "material-symbols:keyboard-arrow-down-rounded"}
				class="notice-chevron"
			/>
		</button>
	{/if}
	<div class="savebar-actions">
		<!-- 生效方式是配置页最容易被误解的地方：保存成功 ≠ 前台已变。
		     常驻在保存按钮旁，不占据字段上方首屏。 -->
		{#if runtime !== undefined}
			<span
				class="savebar-effect"
				class:runtime
				title={i18n(
					runtime ? I18nKey.configEffectRuntime : I18nKey.configEffectRebuild,
				)}
			>
				<Icon
					icon={runtime
						? "material-symbols:bolt"
						: "material-symbols:schedule"}
					class="effect-icon"
				/>
				<span
					>{i18n(
						runtime
							? I18nKey.configEffectRuntimeShort
							: I18nKey.configEffectRebuildShort,
					)}</span
				>
			</span>
		{/if}
		{#if onReload}
			<button
				type="button"
				class="ui-btn ui-btn-ghost"
				onclick={onReload}
				disabled={loading || saving}
			>
				<Icon icon="material-symbols:refresh" />
				<span>{i18n(I18nKey.configReload)}</span>
			</button>
		{/if}
		{#if dirty}
			<button
				class="ui-btn ui-btn-ghost"
				type="button"
				disabled={saving}
				onclick={onDiscard}
			>
				{i18n(I18nKey.secretsDiscard)}
			</button>
		{/if}
		<button
			type="button"
			class="ui-btn ui-btn-primary"
			onclick={onSave}
			disabled={saving || loading || !dirty}
		>
			{#if saving}
				<span class="btn-spinner" aria-hidden="true"></span>
			{:else}
				<Icon icon="material-symbols:save-outline" />
			{/if}
			<span>{saveLabel}</span>
		</button>
	</div>
</div>

{#if open && dirty && rows.length > 0}
	<DirtyDiffList {rows} {listId} onJump={onJump} />
{/if}

<style>
	/* 保存栏：容器页脚，靠 border-top 与内容分隔。
	   因为不在滚动容器内，无需 sticky —— 它天然不参与内容滚动。 */
	.savebar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		flex-wrap: wrap;
		padding: 0.75rem var(--admin-gutter, 1.5rem);
		border-top: 1px solid var(--line-divider);
		background: var(--admin-inset-surface);
	}

	/* 未保存改动提示：警告色（琥珀），不是危险色。
	   这里的语义是「有东西没保存」，需要你处理但没出错；用 --destructive 会读成
	   「出问题了」。基准与 hover 用同一个色相、只提浓度，避免紫黄混搭。 */
	.savebar-notice {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		margin: 0;
		padding: 0.5rem 0.75rem;
		border: none;
		border-radius: 10px;
		background: color-mix(in srgb, var(--warning) 12%, transparent);
		color: var(--warning);
		font-size: var(--admin-fs-meta, 0.75rem);
		font-family: inherit;
		font-weight: 500;
		cursor: pointer;
		transition: background-color 0.15s ease;
	}

	.savebar-notice:hover {
		background: color-mix(in srgb, var(--warning) 20%, transparent);
	}

	.savebar-notice:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}

	.savebar-notice :global(.inline-icon) {
		flex-shrink: 0;
	}

	.notice-chevron {
		margin-left: 0.25rem;
	}

	.savebar-actions {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		flex-shrink: 0;
		margin-left: auto;
		/* 375px 下「生效方式 + 重载 + 放弃 + 保存」四个块合起来超过一行，
		   允许换行，不让主按钮被挤出屏幕 */
		flex-wrap: wrap;
	}

	/* 窄屏：操作组独占一行，保存按钮占满整行——它是最需要拇指够到的那个 */
	@media (max-width: 768px) {
		.savebar-actions {
			width: 100%;
			margin-left: 0;
		}

		.savebar-actions :global(.ui-btn-primary) {
			flex: 1 1 100%;
			justify-content: center;
		}
	}

	/* 保存栏里的生效方式：常驻状态，不是提示条 */
	.savebar-effect {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		font-size: var(--admin-fs-meta, 0.75rem);
		color: var(--content-meta);
		white-space: nowrap;
	}

	.savebar-effect.runtime {
		color: var(--success);
	}

	.savebar-effect :global(.effect-icon) {
		font-size: 1rem;
	}

	/* 按钮内转圈：saving 时替代图标，防连点由 disabled 承担 */
	.btn-spinner {
		width: 14px;
		height: 14px;
		border: 2px solid color-mix(in srgb, currentColor 30%, transparent);
		border-top-color: currentColor;
		border-radius: 50%;
		animation: btn-spin 0.7s linear infinite;
	}

	@keyframes btn-spin {
		to {
			transform: rotate(360deg);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.btn-spinner {
			animation: none;
		}
	}
</style>
