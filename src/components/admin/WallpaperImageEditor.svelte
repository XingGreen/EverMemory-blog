<script lang="ts">
import Icon from "@/components/common/Icon.svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import type { WallpaperSource } from "@/types/backgroundWallpaper";
import { assetPreviewUrl } from "@/utils/logo-utils";
import AssetPicker from "./AssetPicker.svelte";

/**
 * 桌面 / 移动壁纸图片编辑器。
 *
 * 底层结构是 WallpaperSource（string | string[] | { fixed?, images? }），
 * 这里以「固定一张 / 随机多张」两种模式呈现，全程不暴露相对路径文本：
 * - 固定模式写 { fixed: "..." }，无需注释其它图片即可指定某张；
 * - 随机模式写 { images: ["...", ...] }，配合 common.carousel.enable 轮播。
 * 选图统一走 AssetPicker，只开放站点图片库（src/assets 单根、禁外链）：
 * 壁纸是站点自有大图，必须进构建优化；public 不参与候选，避免误选 favicon 等静态资源。
 */
let {
	value,
	onChange,
	initialDir = "",
	label = i18n(I18nKey.cfgEdWpDefaultLabel),
}: {
	value: WallpaperSource;
	onChange: (next: WallpaperSource) => void;
	initialDir?: string;
	label?: string;
} = $props();

type Mode = "fixed" | "multiple";
type PickerState =
	| { mode: "replace" }
	| { mode: "add" }
	| { mode: "swap"; index: number };

const state = $derived.by(() => {
	if (typeof value === "string") {
		return { mode: "fixed" as Mode, images: value ? [value] : [] };
	}
	if (Array.isArray(value)) {
		return { mode: "multiple" as Mode, images: value.filter(Boolean) };
	}
	if (value && "fixed" in value && value.fixed) {
		return { mode: "fixed" as Mode, images: [value.fixed] };
	}
	if (value && "images" in value && value.images?.length) {
		return { mode: "multiple" as Mode, images: value.images.filter(Boolean) };
	}
	return { mode: "fixed" as Mode, images: [] };
});

function commit(mode: Mode, images: string[]) {
	const cleaned = images.filter(Boolean);
	onChange(
		mode === "fixed" ? { fixed: cleaned[0] ?? "" } : { images: cleaned },
	);
}

function setMode(mode: Mode) {
	if (mode === state.mode) return;
	commit(mode, state.images);
}

let picker = $state<PickerState | null>(null);
/** 按图片路径记录加载失败，避免换图后旧下标/旧路径的失败标记锁死新图预览 */
let failed = $state<Record<string, boolean>>({});

function onPick(payload: { configValue: string }) {
	const active = picker;
	if (!active) return;
	const next = [...state.images];
	if (active.mode === "replace" || active.mode === "swap") {
		next[active.mode === "swap" ? active.index : 0] = payload.configValue;
	} else {
		next.push(payload.configValue);
	}
	commit(state.mode, next);
	picker = null;
}

function removeAt(index: number) {
	const next = state.images.filter((_, i) => i !== index);
	commit(state.mode, next);
}
</script>

<div class="wallpaper-editor">
	<div class="wp-head">
		<span class="wp-title">{label}</span>
		<div class="wp-modes" role="tablist">
			<button
				type="button"
				class="wp-mode"
				class:active={state.mode === "fixed"}
				role="tab"
				aria-selected={state.mode === "fixed"}
				onclick={() => setMode("fixed")}
			>
				{i18n(I18nKey.cfgEdWpFixed)}
			</button>
			<button
				type="button"
				class="wp-mode"
				class:active={state.mode === "multiple"}
				role="tab"
				aria-selected={state.mode === "multiple"}
				onclick={() => setMode("multiple")}
			>
				{i18n(I18nKey.cfgEdWpMultiple)}
			</button>
		</div>
	</div>

	{#if state.mode === "fixed"}
		{@const current = state.images[0]}
		{@const preview = assetPreviewUrl(current)}
		<div class="wp-fixed">
			<span class="wp-thumb" aria-label={i18n(I18nKey.cfgEdWpPreviewAria)}>
				{#if current && preview && !failed[preview]}
					{#key preview}
						<img
							src={preview}
							alt=""
							onerror={() => (failed = { ...failed, [preview]: true })}
						/>
					{/key}
				{:else}
					<Icon icon="material-symbols:image-outline" />
				{/if}
			</span>
			<div class="wp-fixed-meta">
				<span class="wp-fixed-name">
					{current ? current.split("/").pop() : i18n(I18nKey.cfgEdWpNoImage)}
				</span>
				<span class="wp-fixed-hint">
					{state.mode === "fixed" ? i18n(I18nKey.cfgEdWpFixedHint) : ""}
				</span>
			</div>
			<button
				type="button"
				class="ui-btn ui-btn-soft"
				onclick={() => (picker = { mode: "replace" })}
			>
				<Icon icon="material-symbols:image-search" />
				{current ? i18n(I18nKey.cfgEdChangeImage) : i18n(I18nKey.cfgEdChooseImage)}
			</button>
		</div>
	{:else}
		<div class="wp-list">
			{#each state.images as src, index (index)}
				{@const preview = assetPreviewUrl(src)}
				<div class="wp-item">
					<span class="wp-item-thumb">
						{#if preview && !failed[preview]}
							{#key preview}
								<img
									src={preview}
									alt=""
									onerror={() => (failed = { ...failed, [preview]: true })}
								/>
							{/key}
						{:else}
							<Icon icon="material-symbols:broken-image" />
						{/if}
					</span>
					<span class="wp-item-name" title={src}>{src.split("/").pop()}</span>
					<button
						type="button"
						class="wp-icon-btn"
						title={i18n(I18nKey.cfgEdChange)}
						aria-label={i18n(I18nKey.cfgEdWpSwapAria).replace("{n}", String(index + 1))}
						onclick={() => (picker = { mode: "swap", index })}
					>
						<Icon icon="material-symbols:swap-horiz-rounded" />
					</button>
					<button
						type="button"
						class="wp-icon-btn"
						title={i18n(I18nKey.cfgEdRemove)}
						aria-label={i18n(I18nKey.cfgEdWpRemoveAria).replace("{n}", String(index + 1))}
						onclick={() => removeAt(index)}
					>
						<Icon icon="material-symbols:close-rounded" />
					</button>
				</div>
			{/each}
			<button
				type="button"
				class="ui-btn ui-btn-soft wp-add"
				onclick={() => (picker = { mode: "add" })}
			>
				<Icon icon="material-symbols:add-rounded" />
				{i18n(I18nKey.cfgEdAddImage)}
			</button>
		</div>
		<p class="wp-list-hint">
			{i18n(I18nKey.cfgEdWpListHint)}
		</p>
	{/if}
</div>

<AssetPicker
	open={picker !== null}
	title={label === i18n(I18nKey.cfgEdWpDesktop) ? i18n(I18nKey.cfgEdDesktopWallpaperTitle) : i18n(I18nKey.cfgEdMobileWallpaperTitle)}
	roots={["assets"]}
	allowExternal={false}
	{initialDir}
	onClose={() => (picker = null)}
	onPick={onPick}
/>

<style>
	.wallpaper-editor {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		width: 100%;
		min-width: 0;
	}

	.wp-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		flex-wrap: wrap;
	}

	.wp-title {
		font-size: var(--admin-fs-meta, 12px);
		font-weight: 600;
		color: var(--deep-text);
	}

	.wp-modes {
		display: inline-flex;
		gap: 0.25rem;
		padding: 0.1875rem;
		border-radius: 0.5rem;
		background: var(--admin-panel-surface);
	}

	.wp-mode {
		padding: 0.25rem 0.625rem;
		border: none;
		border-radius: 0.375rem;
		background: transparent;
		color: var(--content-meta);
		font: inherit;
		font-size: var(--admin-fs-data, 11px);
		cursor: pointer;
	}

	.wp-mode.active {
		background: var(--card-bg);
		color: var(--deep-text);
		font-weight: 600;
		box-shadow: 0 1px 2px rgb(0 0 0 / 0.08);
	}

	.wp-fixed {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.75rem;
		padding: 0.625rem 0.75rem;
		border-radius: 0.75rem;
		background: var(--admin-panel-surface);
	}

	.wp-thumb {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: 3.75rem;
		height: 2.75rem;
		padding: 0.25rem;
		border-radius: 0.5rem;
		background: var(--card-bg);
		box-shadow: inset 0 0 0 1px var(--line-divider);
		color: var(--content-meta);
		overflow: hidden;
	}

	.wp-thumb img {
		max-width: 100%;
		max-height: 100%;
		object-fit: cover;
	}

	.wp-fixed-meta {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		flex: 1;
		min-width: 8rem;
	}

	.wp-fixed-name {
		font-size: var(--admin-fs-meta, 12px);
		font-weight: 500;
		color: var(--deep-text);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.wp-fixed-hint {
		font-size: var(--admin-fs-data, 11px);
		color: var(--content-meta);
	}

	.wp-list {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
	}

	.wp-item {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.375rem 0.5rem;
		border-radius: 0.5rem;
		background: var(--admin-panel-surface);
	}

	.wp-item-thumb {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: 3rem;
		height: 2.25rem;
		padding: 0.125rem;
		border-radius: 0.375rem;
		background: var(--card-bg);
		box-shadow: inset 0 0 0 1px var(--line-divider);
		color: var(--content-meta);
		overflow: hidden;
	}

	.wp-item-thumb img {
		max-width: 100%;
		max-height: 100%;
		object-fit: cover;
	}

	.wp-item-name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: var(--admin-fs-meta, 12px);
		color: var(--deep-text);
	}

	.wp-icon-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: 1.5rem;
		height: 1.5rem;
		padding: 0;
		border: none;
		border-radius: 0.375rem;
		background: var(--btn-regular-bg);
		color: var(--content-meta);
		font-size: 0.875rem;
		cursor: pointer;
	}

	.wp-icon-btn:hover {
		color: var(--deep-text);
	}

	.wp-add {
		align-self: flex-start;
	}

	.wp-list-hint {
		margin: 0;
		font-size: var(--admin-fs-data, 11px);
		color: var(--content-meta);
	}
</style>
