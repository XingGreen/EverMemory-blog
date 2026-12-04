<script lang="ts">
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import {
	type EditorBlock,
	blockLabel,
	parseBlocks,
} from "./postEditorBlocks";

let {
	content,
	selectedId,
	onSelect,
	onAdd,
}: {
	content: string;
	selectedId: string | null;
	onSelect: (id: string) => void;
	onAdd: () => void;
} = $props();

const blocks = $derived(parseBlocks(content));
const bodyBlocks = $derived(
	blocks.map((b, i) => ({ b, i })).filter(({ b }) => b.kind !== "code"),
);
const mediaBlocks = $derived(
	blocks.map((b, i) => ({ b, i })).filter(({ b }) => b.kind === "code"),
);

function glyph(block: EditorBlock): string {
	if (block.kind === "heading") return "H";
	if (block.kind === "code") return "▣";
	if (block.kind === "quote") return "❝";
	if (block.kind === "list") return "☰";
	return "¶";
}

const bodyLabel = i18n(I18nKey.postGroupBody);
const mediaLabel = i18n(I18nKey.postGroupMedia);
</script>

<aside class="structure-rail" aria-label="内容结构">
	<header class="rail-head">
		<span class="rail-title">{i18n(I18nKey.postStructure)}</span>
		<span class="rail-count">{blocks.length} 块</span>
	</header>

	<button type="button" class="add-block" onclick={onAdd}>＋ {i18n(I18nKey.postAddBlock) ?? "添加内容块"}</button>

	<div class="rail-scroll">
		{#if bodyBlocks.length}
			<div class="group-label">{bodyLabel}</div>
			{#each bodyBlocks as { b } (b.id)}
				<button
					type="button"
					class="block-item"
					class:active={selectedId === b.id}
					onclick={() => onSelect(b.id)}
					title={blockLabel(b)}
				>
					<span class="grip" aria-hidden="true">⠿</span>
					<span class="glyph" aria-hidden="true">{glyph(b)}</span>
					<span class="name">{blockLabel(b)}</span>
				</button>
			{/each}
		{/if}
		{#if mediaBlocks.length}
			<div class="group-label">{mediaLabel}</div>
			{#each mediaBlocks as { b } (b.id)}
				<button
					type="button"
					class="block-item"
					class:active={selectedId === b.id}
					onclick={() => onSelect(b.id)}
					title={blockLabel(b)}
				>
					<span class="grip" aria-hidden="true">⠿</span>
					<span class="glyph" aria-hidden="true">{glyph(b)}</span>
					<span class="name">{blockLabel(b)}</span>
				</button>
			{/each}
		{/if}
	</div>
</aside>

<style>
	.structure-rail {
		display: flex;
		flex-direction: column;
		min-height: 0;
		min-width: 0;
	}

	.rail-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-shrink: 0;
		height: 2.75rem;
		padding: 0 1rem;
		border-bottom: 1px solid var(--line-divider);
	}
	.rail-title {
		font-size: var(--admin-fs-meta, 0.75rem);
		font-weight: 600;
		color: var(--deep-text);
	}
	.rail-count {
		font-family: var(--font-mono);
		font-size: var(--admin-fs-data, 0.6875rem);
		color: var(--content-meta);
	}

	.add-block {
		flex-shrink: 0;
		margin: 0.75rem;
		padding: 0.5rem;
		border: 1px dashed var(--line-divider);
		border-radius: 8px;
		background: transparent;
		color: var(--content-meta);
		font: inherit;
		font-size: var(--admin-fs-meta, 0.75rem);
		cursor: pointer;
	}
	.add-block:hover {
		border-color: var(--primary);
		color: var(--primary);
	}

	.rail-scroll {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 0 0.5rem 1rem;
	}

	.group-label {
		padding: 0.5rem 0.5rem 0.25rem;
		font-size: var(--admin-fs-data, 0.6875rem);
		color: var(--content-meta);
	}

	.block-item {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		width: 100%;
		padding: 0.375rem 0.5rem;
		border: none;
		border-radius: 7px;
		background: transparent;
		color: var(--content-meta);
		font: inherit;
		font-size: var(--admin-fs-meta, 0.75rem);
		text-align: left;
		cursor: pointer;
	}
	.block-item:hover {
		background: var(--btn-regular-bg);
		color: var(--deep-text);
	}
	.block-item.active {
		background: color-mix(in srgb, var(--primary) 14%, transparent);
		color: var(--primary);
	}
	.grip {
		color: var(--content-meta);
		font-size: 0.75rem;
	}
	.glyph {
		flex: 0 0 1rem;
		text-align: center;
		font-family: var(--font-mono);
		font-size: var(--admin-fs-data, 0.6875rem);
	}
	.name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
