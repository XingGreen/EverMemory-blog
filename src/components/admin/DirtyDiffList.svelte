<script module lang="ts">
/** 未保存改动的一行：符号 + 字段名 + 变更内容 */
export type DirtyDiffRow = {
	key: string;
	kind: "add" | "replace" | "remove";
	from: string;
	to: string;
	masked: boolean;
	/** 字段名（已按界面语言翻译）；文本 diff 行没有，直接显示行号 */
	label?: string;
	/** 「分组 › 字段路径」，给需要精确定位的人看 */
	path?: string;
};
</script>

<script lang="ts">
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";

let {
	rows,
	listId,
	onJump,
	embedded = false,
}: {
	rows: DirtyDiffRow[];
	listId: string;
	/** 点击某一行时定位到对应字段（路径为 row.key） */
	onJump: (key: string) => void;
	/** 放进浮层时去掉自身边框与高度，由浮层负责尺寸与滚动 */
	embedded?: boolean;
} = $props();
</script>

<!-- 逐行 diff：说清改了哪一项，而不只是「有未保存修改」 -->
<div class="dirty-list" class:embedded id={listId}>
	{#each rows as row (row.key)}
		<button
			class="dirty-item"
			type="button"
			title={i18n(I18nKey.configJumpToField)}
			onclick={() => onJump(row.key)}
		>
			<span class="dirty-sign {row.kind}"
				>{row.kind === "add" ? "+" : row.kind === "remove" ? "−" : "~"}</span
			>
			<span class="dirty-key" class:stacked={!!row.label}>
				{#if row.label}
					<span class="dirty-label">{row.label}</span>
					<span class="dirty-path">{row.path}</span>
				{:else}
					{row.key}
				{/if}
			</span>
			<span class="dirty-change">
				{#if row.masked}
					{row.kind === "remove"
						? i18n(I18nKey.configDiffRemoved)
						: i18n(I18nKey.configDiffMasked)}
				{:else if row.kind === "replace"}
					<span class="old">{row.from}</span>
					<span class="arrow">→</span>
					<span class="new">{row.to}</span>
				{:else if row.kind === "add"}
					<span class="new">{row.to}</span>
				{:else}
					<span class="new">{i18n(I18nKey.configDiffRemoved)}</span>
				{/if}
			</span>
		</button>
	{/each}
</div>

<style>
	.dirty-list {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		max-height: 15rem;
		overflow-y: auto;
		padding: 0.5rem 1.5rem 0.75rem;
		border-top: 1px solid var(--line-divider);
		background: var(--admin-inset-surface);
	}

	/* 浮层内：列表占满中间区域并只做垂直滚动，不参与拖拽排序 */
	.dirty-list.embedded {
		flex: 1;
		min-height: 0;
		max-height: none;
		overflow-x: hidden;
		overflow-y: auto;
		overscroll-behavior: contain;
		touch-action: pan-y;
		padding: 8px 0;
		border-top: none;
		background: transparent;
	}

	.dirty-item {
		display: grid;
		grid-template-columns: 0.75rem 11rem minmax(0, 1fr);
		gap: 0.75rem;
		align-items: baseline;
		padding: 0.5rem;
		border: none;
		border-radius: 6px;
		background: transparent;
		font-family: inherit;
		text-align: left;
		cursor: pointer;
		transition: background-color 0.15s ease;
	}

	.dirty-item:hover {
		background: var(--btn-plain-bg-hover);
	}

	.dirty-item:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: -2px;
	}

	.dirty-sign {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--admin-fs-body, 14px);
		font-weight: 600;
		line-height: 1.4;
	}

	.dirty-sign.add {
		color: var(--success);
	}

	.dirty-sign.replace {
		color: var(--primary);
	}

	.dirty-sign.remove {
		color: var(--destructive);
	}

	.dirty-key {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--admin-fs-data, 11px);
		letter-spacing: 0.02em;
		color: var(--deep-text);
		overflow: hidden;
		text-overflow: ellipsis;
	}

	/* 配置字段行：字段名做主文本，路径做副文本（路径是机器标识，不是字段名） */
	.dirty-key.stacked {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		min-width: 0;
		font-family: inherit;
		font-size: var(--admin-fs-body, 14px);
		letter-spacing: 0;
	}

	.dirty-label {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--deep-text);
	}

	.dirty-path {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--admin-fs-data, 11px);
		letter-spacing: 0.02em;
		color: var(--content-meta);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.dirty-change {
		min-width: 0;
		font-size: var(--admin-fs-meta, 12px);
		line-height: 1.6;
		color: var(--content-meta);
		overflow-wrap: anywhere;
	}

	.dirty-change .old {
		color: var(--content-meta);
		text-decoration: line-through;
	}

	.dirty-change .arrow {
		margin: 0 0.375rem;
		color: var(--content-meta);
	}

	.dirty-change .new {
		color: var(--deep-text);
	}

	/* 窄屏：路径列固定 11rem 会把变更内容压成一条缝，
	   改成「符号 + 字段名」一行、「变更」另起一行 */
	@media (max-width: 768px) {
		.dirty-item {
			grid-template-columns: 0.75rem minmax(0, 1fr);
		}

		.dirty-change {
			grid-column: 2;
		}
	}
</style>
