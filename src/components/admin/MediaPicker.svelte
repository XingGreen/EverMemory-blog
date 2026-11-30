<script lang="ts">
import Icon from "@/components/common/Icon.svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";

/**
 * 媒体选择器：一处实现，两处复用（页头封面、正文插图）。
 *
 * 结构对照参考项目的 MediaPicker：
 *   FuwariModal（标题 + 关闭）
 *     → 网格，自成滚动区
 *     → 选中即回调 onSelect(url)，调用方决定写进哪个字段
 *
 * 这里不自己发明选择器交互：参考项目就是「弹窗里放网格，点一张就选中」，
 * 不做多选、不做拖拽、不内嵌进表单。
 */

interface MediaItem {
	path: string;
	name: string;
	size: number;
	width: number | null;
	height: number | null;
}

let {
	open = false,
	title,
	onClose,
	onSelect,
}: {
	open: boolean;
	title: string;
	onClose: () => void;
	onSelect: (item: MediaItem) => void;
} = $props();

let items = $state<MediaItem[]>([]);
let loading = $state(false);
let loaded = false;

async function load() {
	if (loaded) return;
	loading = true;
	try {
		const res = await fetch("/api/admin/media/?root=posts&sort=mtime", { cache: "no-store" });
		const data = await res.json();
		if (data.success) items = data.items ?? [];
		loaded = true;
	} finally {
		loading = false;
	}
}

$effect(() => {
	if (open) void load();
});

function onKeydown(event: KeyboardEvent) {
	if (event.key === "Escape") onClose();
}
</script>

<svelte:window onkeydown={onKeydown} />

{#if open}
	<div
		class="picker-overlay"
		role="presentation"
		onclick={(e) => {
			if (e.target === e.currentTarget) onClose();
		}}
	>
		<div class="picker-modal" role="dialog" aria-modal="true" aria-label={title}>
			<header class="picker-head">
				<h2>{title}</h2>
				<button
					type="button"
					class="picker-close"
					onclick={onClose}
					aria-label={i18n(I18nKey.announcementClose)}
				>
					<Icon icon="material-symbols:close" />
				</button>
			</header>

			<div class="picker-body">
				{#if loading}
					<p class="picker-hint">{i18n(I18nKey.postLoading)}</p>
				{:else if items.length === 0}
					<p class="picker-hint">{i18n(I18nKey.adminMediaEmpty)}</p>
				{:else}
					<div class="picker-grid">
						{#each items as item (item.path)}
							<button type="button" class="picker-item" onclick={() => onSelect(item)} title={item.name}>
								<span class="picker-thumb">
									<img
										src={"/api/admin/post-asset/?path=" + encodeURIComponent(item.path)}
										alt=""
										loading="lazy"
									/>
								</span>
								<span class="picker-name">{item.name}</span>
							</button>
						{/each}
					</div>
				{/if}
			</div>
		</div>
	</div>
{/if}

<style>
	.picker-overlay {
		position: fixed;
		inset: 0;
		/* 与 ConfirmDialog 同层：都在内容编辑弹窗之上 */
		z-index: 12000;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1rem;
		background: rgb(0 0 0 / 0.25);
		-webkit-backdrop-filter: blur(4px);
		backdrop-filter: blur(4px);
	}

	.picker-modal {
		display: flex;
		flex-direction: column;
		width: min(56rem, 100%);
		max-height: 80dvh;
		border-radius: var(--radius-large, 0.75rem);
		background: var(--card-bg);
		box-shadow: 0 12px 32px rgb(0 0 0 / 0.24);
		overflow: hidden;
	}

	.picker-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 1.25rem 1.25rem 0.75rem;
	}

	.picker-head h2 {
		margin: 0;
		font-size: var(--admin-fs-body, 0.875rem);
		font-weight: 600;
		color: var(--deep-text);
	}

	.picker-close {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 2.25rem;
		height: 2.25rem;
		border: none;
		border-radius: 0.5rem;
		background: transparent;
		color: var(--content-meta);
		cursor: pointer;
	}

	.picker-close:hover {
		background: color-mix(in srgb, var(--deep-text) 8%, transparent);
		color: var(--deep-text);
	}

	/* 网格区自己滚动，弹窗整体不滚 */
	.picker-body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 0 1.25rem 1.25rem;
	}

	.picker-hint {
		margin: 0;
		padding: 3rem 0;
		text-align: center;
		font-size: var(--admin-fs-body, 0.875rem);
		color: var(--content-meta);
	}

	.picker-grid {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 0.75rem;
	}

	@media (min-width: 640px) {
		.picker-grid {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
	}

	.picker-item {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
		min-width: 0;
		padding: 0;
		border: none;
		background: transparent;
		text-align: left;
		cursor: pointer;
	}

	/* 选择器缩略图是正方形：参考项目的 picker 用 aspect-square，
	   与媒体库页的 1.12:1 不同——两处用途不同，比例也不同 */
	.picker-thumb {
		display: block;
		aspect-ratio: 1 / 1;
		border-radius: 0.75rem;
		overflow: hidden;
		background: color-mix(in srgb, var(--deep-text) 6%, transparent);
		outline: 2px solid transparent;
		transition: outline-color 0.15s;
	}

	.picker-item:hover .picker-thumb {
		outline-color: var(--primary);
	}

	.picker-thumb img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}

	.picker-name {
		font-size: var(--admin-fs-data, 0.6875rem);
		color: var(--content-meta);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
</style>
