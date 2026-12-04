<script lang="ts">
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import {
	type EditorBlock,
	blockLabel,
	parseBlocks,
	renderInline,
	serializeBlocks,
} from "./postEditorBlocks";

let {
	content,
	coverUrl = "",
	onChange,
	selectedId = $bindable(null),
}: {
	content: string;
	coverUrl?: string;
	onChange: (next: string) => void;
	selectedId?: string | null;
} = $props();

const blocks = $derived(parseBlocks(content));
let editingId = $state<string | null>(null);
let draftText = $state("");

function commit(next: EditorBlock[]) {
	onChange(serializeBlocks(next));
}

function move(index: number, delta: number) {
	const target = index + delta;
	if (target < 0 || target >= blocks.length) return;
	const next = [...blocks];
	[next[index], next[target]] = [next[target], next[index]];
	commit(next);
	selectedId = next[target].id;
}

/** 在指定块之后插入一个空段落块（样张里的 ＋ 手柄） */
function insertAfter(index: number) {
	const next = [...blocks];
	next.splice(index + 1, 0, {
		id: `b${Date.now()}-${index}`,
		kind: "paragraph",
		source: "",
		startLine: 0,
		trailingBlankLines: 0,
	});
	commit(next);
	selectedId = next[index + 1].id;
	beginEdit(next[index + 1]);
}

function remove(index: number) {
	const next = blocks.filter((_, i) => i !== index);
	commit(next);
	selectedId = null;
	editingId = null;
}

function beginEdit(block: EditorBlock) {
	selectedId = block.id;
	editingId = block.id;
	draftText = block.source;
}

function saveEdit() {
	if (!editingId) return;
	const next = blocks.map((b) =>
		b.id === editingId ? { ...b, source: draftText } : b,
	);
	commit(next);
	editingId = null;
}

function cancelEdit() {
	editingId = null;
	draftText = "";
}

function handleEditKeydown(e: KeyboardEvent) {
	if (e.key === "Escape") {
		e.preventDefault();
		cancelEdit();
	} else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
		e.preventDefault();
		saveEdit();
	}
}
</script>

<div class="block-canvas">
	<!-- 封面：样张里画布顶部有封面承载区；无封面时给出占位提示 -->
	<div class="canvas-cover" class:has-image={Boolean(coverUrl)}>
		{#if coverUrl}
			<img src={coverUrl} alt="" />
		{:else}
			<span>{i18n(I18nKey.postCover)} · {i18n(I18nKey.postCoverPlaceholder)}</span>
		{/if}
	</div>
	{#if blocks.length === 0}
		<p class="canvas-empty">{i18n(I18nKey.postPreviewEmpty)}</p>
	{:else}
		{#each blocks as block, index (block.id)}
			<div
				class="block-row"
				class:selected={selectedId === block.id}
				class:editing={editingId === block.id}
			>
				<!-- 块手柄：样张里选中块左侧出现 ＋（插入）与 ⠿（移动） -->
				<div class="block-handle">
					<button
						type="button"
						aria-label="在下方插入块"
						title="在下方插入块"
						onclick={() => insertAfter(index)}>＋</button
					>
					<button
						type="button"
						aria-label="上移块"
						title="上移块"
						disabled={index === 0}
						onclick={() => move(index, -1)}>⠿</button
					>
				</div>

				<div class="block-main">
					{#if editingId === block.id}
						<textarea
							class="block-edit"
							bind:value={draftText}
							onkeydown={handleEditKeydown}
							rows={Math.max(2, block.source.split("\n").length)}
							aria-label={blockLabel(block)}
						></textarea>
						<div class="block-edit-actions">
							<button type="button" class="ui-btn ui-btn-soft" onclick={cancelEdit}>
								{i18n(I18nKey.postCancel)}
							</button>
							<button type="button" class="ui-btn ui-btn-primary" onclick={saveEdit}>
								{i18n(I18nKey.postSave)}
							</button>
						</div>
					{:else}
						<!-- svelte-ignore a11y_click_events_have_key_events -->
						<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
						<div
							class="block-view kind-{block.kind}"
							role="button"
							tabindex="0"
							onclick={() => beginEdit(block)}
							onkeydown={(e) => {
								if (e.key === "Enter" || e.key === " ") {
									e.preventDefault();
									beginEdit(block);
								}
							}}
						>
							{#each block.source.split("\n") as line}
								<div class="block-line">
									{#each renderInline(line) as part}
										{#if part.style === "strong"}
											<strong>{part.text}</strong>
										{:else if part.style === "code"}
											<code>{part.text}</code>
										{:else if part.style === "link"}
											<a href={part.href} onclick={(e) => e.preventDefault()}>
												{part.text}
											</a>
										{:else}
											{part.text}
										{/if}
									{/each}
								</div>
							{/each}
						</div>
					{/if}
				</div>

				<button
					type="button"
					class="block-delete"
					aria-label="删除块"
					onclick={() => remove(index)}>×</button
				>
			</div>
		{/each}
	{/if}
</div>

<style>
	.block-canvas {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}

	/* 封面承载区：无图时是安静的占位提示，不假装成正文 */
	.canvas-cover {
		height: 8.25rem;
		margin-bottom: 1.5rem;
		border: 1px dashed var(--line-divider);
		border-radius: 8px;
		display: grid;
		place-items: center;
		color: var(--content-meta);
		font-size: var(--admin-fs-meta, 0.75rem);
		overflow: hidden;
	}
	.canvas-cover.has-image {
		border-style: solid;
	}
	.canvas-cover img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	.canvas-empty {
		color: var(--content-meta);
		font-size: var(--admin-fs-body, 0.875rem);
	}

	.block-row {
		display: grid;
		grid-template-columns: 2.75rem minmax(0, 1fr) 1.5rem;
		gap: 0.75rem;
		align-items: start;
		padding: 0.5rem 0.625rem;
		border: 1px solid transparent;
		border-radius: var(--radius-md);
	}

	.block-row:hover {
		background: color-mix(in srgb, var(--deep-text) 4%, transparent);
	}

	.block-row.selected {
		border-color: color-mix(in srgb, var(--primary) 40%, transparent);
		background: color-mix(in srgb, var(--primary) 8%, transparent);
	}

	/* 块手柄贴块左侧外沿，选中或悬停时出现——与样张一致 */
	.block-handle {
		display: flex;
		gap: 0.125rem;
		opacity: 0;
		transition: opacity 0.15s;
	}
	.block-row:hover .block-handle,
	.block-row.selected .block-handle {
		opacity: 1;
	}
	.block-handle button {
		width: 1.25rem;
		height: 1.5rem;
		padding: 0;
		border: none;
		border-radius: 5px;
		background: var(--btn-regular-bg);
		color: var(--content-meta);
		font: inherit;
		font-size: 0.75rem;
		cursor: pointer;
	}
	.block-handle button:hover:not(:disabled) {
		background: var(--primary);
		color: var(--primary-foreground, #fff);
	}
	.block-handle button:disabled {
		opacity: 0.35;
		cursor: not-allowed;
	}

	.block-main {
		min-width: 0;
	}

	.block-view {
		cursor: text;
		border-radius: 6px;
		color: var(--deep-text);
		font-size: var(--admin-fs-body, 0.875rem);
		line-height: 1.7;
	}

	.block-line {
		min-height: 1.2em;
		overflow-wrap: anywhere;
	}

	.block-view.kind-heading .block-line {
		font-size: var(--admin-fs-item, 1.0625rem);
		font-weight: 600;
	}

	.block-view code {
		font-family: var(--font-mono);
		font-size: var(--admin-fs-data, 0.6875rem);
		background: var(--btn-regular-bg);
		padding: 0.0625rem 0.25rem;
		border-radius: 4px;
	}

	.block-view a {
		color: var(--primary);
	}

	.block-edit {
		width: 100%;
		min-height: 3rem;
		padding: 0.625rem;
		border: 1px solid var(--line-divider);
		border-radius: var(--radius-md);
		background: var(--card-bg);
		color: var(--deep-text);
		font-family: var(--font-mono);
		font-size: var(--admin-fs-meta, 0.75rem);
		line-height: 1.6;
		resize: vertical;
	}

	.block-edit:focus {
		outline: 2px solid var(--primary);
		outline-offset: 1px;
	}

	.block-edit-actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
		margin-top: 0.5rem;
	}

	.block-delete {
		width: 1.5rem;
		height: 1.5rem;
		padding: 0;
		border: none;
		border-radius: 6px;
		background: transparent;
		color: var(--content-meta);
		font: inherit;
		font-size: 1rem;
		line-height: 1;
		cursor: pointer;
		opacity: 0;
		transition: opacity 0.15s;
	}

	.block-row:hover .block-delete,
	.block-row.selected .block-delete {
		opacity: 1;
	}

	.block-delete:hover {
		color: var(--destructive);
		background: color-mix(in srgb, var(--destructive) 10%, transparent);
	}

	@media (prefers-reduced-motion: reduce) {
		.block-actions,
		.block-delete { transition: none; }
	}
</style>
