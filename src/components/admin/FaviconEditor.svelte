<script lang="ts">
import { onDestroy, tick } from "svelte";
import Icon from "@/components/common/Icon.svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import FaviconPicker from "./FaviconPicker.svelte";
import {
	type FaviconGroupKey,
	type FaviconItem,
	type FaviconTheme,
	faviconFileName,
	faviconGroupOf,
	isRemoteFavicon,
} from "./favicon-utils";

/**
 * 站点图标（siteConfig.favicon）专用编辑器。
 *
 * 底层存储仍是 `Array<{ src, theme?, sizes? }>`（逐项映射 <link rel="icon">）；
 * 这里只是按浏览器使用方式分成「通用 / 亮色 / 暗色」三组瓦片：
 * - 主题由所在分组决定，不再手选；分组只是呈现，数组语义不变。
 * - 选图/上传后自动推导 sizes（位图真实像素、SVG=any、ICO 留空）。
 * - 手动路径、尺寸覆盖、外部链接收进折叠的「高级设置」。
 */
let {
	value,
	ogImagesEnabled = false,
}: {
	value: FaviconItem[];
	ogImagesEnabled?: boolean;
} = $props();

const GROUPS: Array<{
	key: FaviconGroupKey;
	titleKey: I18nKey;
	hintKey: I18nKey;
	emptyKey: I18nKey;
}> = [
	{
		key: "general",
		titleKey: I18nKey.cfgEdFavGroupGeneral,
		hintKey: I18nKey.cfgEdFavGroupGeneralHint,
		emptyKey: I18nKey.cfgEdFavGroupGeneralEmpty,
	},
	{
		key: "light",
		titleKey: I18nKey.cfgEdFavGroupLight,
		hintKey: I18nKey.cfgEdFavGroupLightHint,
		emptyKey: I18nKey.cfgEdFavGroupLightEmpty,
	},
	{
		key: "dark",
		titleKey: I18nKey.cfgEdFavGroupDark,
		hintKey: I18nKey.cfgEdFavGroupDarkHint,
		emptyKey: I18nKey.cfgEdFavGroupDarkEmpty,
	},
];

type Entry = { item: FaviconItem; index: number };

const grouped = $derived.by(() => {
	const map: Record<FaviconGroupKey, Entry[]> = {
		general: [],
		light: [],
		dark: [],
	};
	value.forEach((item, index) => {
		map[faviconGroupOf(item)].push({ item, index });
	});
	return GROUPS.map((group) => ({ ...group, entries: map[group.key] }));
});

const hasPng = $derived(
	value.some((item) => /\.png(?:[?#]|$)/i.test(item.src)),
);
const ogWarning = $derived(ogImagesEnabled && !hasPng);

type PickerState =
	| { mode: "add"; groupKey: FaviconGroupKey; theme?: FaviconTheme }
	| { mode: "replace"; index: number };
let picker = $state<PickerState | null>(null);

const pickerTitle = $derived.by(() => {
	if (!picker) return "";
	if (picker.mode === "replace") return i18n(I18nKey.cfgEdFavReplaceIcon);
	const group = GROUPS.find((g) => g.key === picker.groupKey);
	return i18n(I18nKey.cfgEdFavChooseIcon).replace(
		"{group}",
		group ? i18n(group.titleKey) : "",
	);
});

function openAdd(groupKey: FaviconGroupKey) {
	picker = {
		mode: "add",
		groupKey,
		theme: groupKey === "general" ? undefined : groupKey,
	};
}

function openReplace(index: number) {
	if (!value[index]) return;
	picker = { mode: "replace", index };
}

function handlePick(payload: { src: string; sizes?: string }) {
	const active = picker;
	if (!active) return;
	if (active.mode === "add") {
		const item: FaviconItem = { src: payload.src };
		if (active.theme) item.theme = active.theme;
		if (payload.sizes) item.sizes = payload.sizes;
		value.push(item);
	} else {
		const item = value[active.index];
		if (item) {
			item.src = payload.src;
			if (payload.sizes) item.sizes = payload.sizes;
			else delete item.sizes;
		}
	}
	picker = null;
}

function removeAt(index: number) {
	value.splice(index, 1);
}

function setItemTheme(item: FaviconItem, raw: string) {
	if (raw === "light" || raw === "dark") item.theme = raw;
	else delete item.theme;
}

function setItemSizes(item: FaviconItem, raw: string) {
	const next = raw.trim();
	if (next) item.sizes = next;
	else delete item.sizes;
}

function addBlankItem() {
	value.push({ src: "" });
}

/* ── 组内瓦片拖拽换位（与 ConfigEditor 数组项同一套 Pointer Events 思路） ── */
type TileDragState = {
	groupKey: FaviconGroupKey;
	fromIndex: number;
	fromPos: number;
	targetPos: number;
	tiles: HTMLElement[];
	tileEl: HTMLElement;
	ghost: HTMLElement;
	handle: HTMLElement;
	pointerId: number;
	startX: number;
	startY: number;
	cancelled: boolean;
};
let tileDrag: TileDragState | null = null;

function groupTilesOf(container: HTMLElement): HTMLElement[] {
	return Array.from(container.children).filter(
		(child): child is HTMLElement =>
			child instanceof HTMLElement && child.matches("[data-fav-tile]"),
	);
}

function clearTileDropMarkers(tiles: HTMLElement[]) {
	for (const tile of tiles) {
		tile.classList.remove("drop-before", "drop-after");
	}
}

function cleanupTileDrag(apply: boolean) {
	const drag = tileDrag;
	if (!drag) return;
	tileDrag = null;
	window.removeEventListener("pointermove", handleTileDragMove);
	window.removeEventListener("pointerup", handleTileDragEnd);
	window.removeEventListener("pointercancel", handleTileDragCancel);
	window.removeEventListener("keydown", handleTileDragKeydown);
	document.body.classList.remove("is-fav-dragging");
	drag.ghost.remove();
	drag.tileEl.classList.remove("is-dragging");
	clearTileDropMarkers(drag.tiles);
	if (drag.handle.hasPointerCapture?.(drag.pointerId)) {
		drag.handle.releasePointerCapture(drag.pointerId);
	}
	if (!apply || drag.cancelled) return;
	if (drag.targetPos === drag.fromPos || drag.targetPos === drag.fromPos + 1) {
		return;
	}
	const dragged = value[drag.fromIndex];
	if (!dragged) return;
	const groupItems = value.filter(
		(item) => faviconGroupOf(item) === drag.groupKey,
	);
	const fromPos = groupItems.indexOf(dragged);
	if (fromPos < 0) return;
	groupItems.splice(fromPos, 1);
	const insertAt =
		drag.targetPos > fromPos ? drag.targetPos - 1 : drag.targetPos;
	groupItems.splice(
		Math.max(0, Math.min(insertAt, groupItems.length)),
		0,
		dragged,
	);
	let gi = 0;
	for (let i = 0; i < value.length; i++) {
		if (faviconGroupOf(value[i]) === drag.groupKey) {
			value[i] = groupItems[gi++];
		}
	}
}

function handleTileDragMove(event: PointerEvent) {
	const drag = tileDrag;
	if (!drag || event.pointerId !== drag.pointerId) return;
	event.preventDefault();
	const dx = event.clientX - drag.startX;
	const dy = event.clientY - drag.startY;
	drag.ghost.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;

	// 找最近瓦片中心，按指针在中心左/右侧决定插入其前/后
	let bestPos = drag.tiles.length;
	let bestDist = Number.POSITIVE_INFINITY;
	for (let j = 0; j < drag.tiles.length; j++) {
		const rect = drag.tiles[j].getBoundingClientRect();
		const cx = rect.left + rect.width / 2;
		const cy = rect.top + rect.height / 2;
		const dist = (event.clientX - cx) ** 2 + (event.clientY - cy) ** 2;
		if (dist < bestDist) {
			bestDist = dist;
			bestPos = event.clientX > cx ? j + 1 : j;
		}
	}
	drag.targetPos = bestPos;
	clearTileDropMarkers(drag.tiles);
	if (bestPos === drag.fromPos || bestPos === drag.fromPos + 1) return;
	if (bestPos < drag.tiles.length) {
		drag.tiles[bestPos].classList.add("drop-before");
	} else if (drag.tiles.length > 0) {
		drag.tiles[drag.tiles.length - 1].classList.add("drop-after");
	}
}

function handleTileDragEnd(event: PointerEvent) {
	if (!tileDrag || event.pointerId !== tileDrag.pointerId) return;
	cleanupTileDrag(true);
}

function handleTileDragCancel(event: PointerEvent) {
	if (!tileDrag || event.pointerId !== tileDrag.pointerId) return;
	tileDrag.cancelled = true;
	cleanupTileDrag(false);
}

function handleTileDragKeydown(event: KeyboardEvent) {
	if (event.key !== "Escape" || !tileDrag) return;
	event.preventDefault();
	tileDrag.cancelled = true;
	cleanupTileDrag(false);
}

function startTileDrag(
	event: PointerEvent,
	groupKey: FaviconGroupKey,
	index: number,
) {
	if (event.button !== 0 || tileDrag) return;
	const handle = event.currentTarget as HTMLElement;
	const container = handle.closest(".fav-tiles");
	if (!(container instanceof HTMLElement)) return;
	const tiles = groupTilesOf(container);
	const tileEl = tiles.find((el) => Number(el.dataset.favIndex) === index);
	if (!tileEl || tiles.length < 2) return;
	const fromPos = tiles.indexOf(tileEl);
	event.preventDefault();

	const rect = tileEl.getBoundingClientRect();
	const ghost = tileEl.cloneNode(true) as HTMLElement;
	ghost.classList.add("fav-tile-ghost");
	ghost.classList.remove("is-dragging", "drop-before", "drop-after");
	ghost.removeAttribute("data-fav-tile");
	ghost.setAttribute("aria-hidden", "true");
	ghost.style.width = `${rect.width}px`;
	ghost.style.left = `${rect.left}px`;
	ghost.style.top = `${rect.top}px`;
	document.body.appendChild(ghost);
	tileEl.classList.add("is-dragging");
	document.body.classList.add("is-fav-dragging");

	tileDrag = {
		groupKey,
		fromIndex: index,
		fromPos,
		targetPos: fromPos,
		tiles,
		tileEl,
		ghost,
		handle,
		pointerId: event.pointerId,
		startX: event.clientX,
		startY: event.clientY,
		cancelled: false,
	};
	try {
		handle.setPointerCapture(event.pointerId);
	} catch {
		// 忽略不支持 pointer capture 的环境
	}
	window.addEventListener("pointermove", handleTileDragMove, {
		passive: false,
	});
	window.addEventListener("pointerup", handleTileDragEnd);
	window.addEventListener("pointercancel", handleTileDragCancel);
	window.addEventListener("keydown", handleTileDragKeydown);
}

/** 手柄上的方向键在组内换位，焦点跟随 */
async function handleTileKeydown(
	event: KeyboardEvent,
	groupKey: FaviconGroupKey,
	index: number,
) {
	let delta = 0;
	if (event.key === "ArrowLeft" || event.key === "ArrowUp") delta = -1;
	else if (event.key === "ArrowRight" || event.key === "ArrowDown") delta = 1;
	else return;
	const entries: Entry[] = [];
	value.forEach((item, i) => {
		if (faviconGroupOf(item) === groupKey) entries.push({ item, index: i });
	});
	const fromPos = entries.findIndex((entry) => entry.index === index);
	const targetPos = fromPos + delta;
	if (fromPos < 0 || targetPos < 0 || targetPos >= entries.length) return;
	event.preventDefault();
	const container = (event.currentTarget as HTMLElement).closest(".fav-tiles");
	const dragged = value[index];
	const reordered = entries.map((entry) => entry.item);
	reordered.splice(fromPos, 1);
	reordered.splice(targetPos, 0, dragged);
	let gi = 0;
	for (let i = 0; i < value.length; i++) {
		if (faviconGroupOf(value[i]) === groupKey) {
			value[i] = reordered[gi++];
		}
	}
	await tick();
	if (!(container instanceof HTMLElement)) return;
	const tiles = groupTilesOf(container);
	tiles[targetPos]?.querySelector<HTMLElement>(".fav-drag-handle")?.focus();
}

onDestroy(() => {
	if (tileDrag) {
		tileDrag.cancelled = true;
		cleanupTileDrag(false);
	}
});
</script>

<div class="fav-editor">
	{#if value.length === 0}
		<div class="fav-empty">
			<Icon icon="material-symbols:info-outline" />
			<span>{i18n(I18nKey.cfgEdFavEmpty)}</span>
		</div>
	{/if}
	{#if ogWarning}
		<div class="fav-notice" role="status">
			<Icon icon="material-symbols:warning-outline" />
			<span>{i18n(I18nKey.cfgEdFavOgWarning)}</span>
		</div>
	{/if}

	{#each grouped as group (group.key)}
		<section class="fav-group" data-fav-group={group.key}>
			<header class="fav-group-head">
				<div class="fav-group-heading">
					<h3>{i18n(group.titleKey)}</h3>
					<p>{i18n(group.hintKey)}</p>
				</div>
				<button
					type="button"
					class="ui-btn ui-btn-soft fav-add-btn"
					onclick={() => openAdd(group.key)}
				>
					<Icon icon="material-symbols:add-rounded" />
					{i18n(I18nKey.cfgEdFavAddIcon)}
				</button>
			</header>

			{#if group.entries.length === 0}
				<div class="fav-group-empty">{i18n(group.emptyKey)}</div>
			{:else}
				<div class="fav-tiles">
					{#each group.entries as entry (entry.index)}
						{@const name = faviconFileName(entry.item.src)}
						<div
							class="fav-tile"
							data-fav-tile
							data-fav-index={entry.index}
						>
							<div class="fav-tile-top">
								<span class="fav-preview theme-{group.key}">
									{#if entry.item.src}
										<img
											src={entry.item.src}
											alt=""
											loading="lazy"
											onerror={(e) => {
												e.currentTarget.style.visibility = "hidden";
											}}
										/>
									{:else}
										<Icon icon="material-symbols:broken-image" />
									{/if}
								</span>
								<button
									type="button"
									class="fav-drag-handle"
									disabled={group.entries.length < 2}
									title={i18n(I18nKey.cfgEdDragSort)}
									aria-label={i18n(I18nKey.cfgEdDragSortAria).replace("{name}", name)}
									onpointerdown={(e) => startTileDrag(e, group.key, entry.index)}
									onkeydown={(e) =>
										void handleTileKeydown(e, group.key, entry.index)}
								>
									<Icon icon="material-symbols:drag-indicator" />
								</button>
							</div>

							<div class="fav-tile-info">
								<span class="fav-tile-name" title={entry.item.src}>{name}</span>
								<span class="fav-tile-meta">
									{#if entry.item.sizes}
										<span class="fav-badge">{entry.item.sizes}</span>
									{:else}
										<span class="fav-badge muted">{i18n(I18nKey.cfgEdFavNoSizes)}</span>
									{/if}
									{#if isRemoteFavicon(entry.item.src)}
										<span class="fav-badge">{i18n(I18nKey.cfgEdFavExternal)}</span>
									{/if}
								</span>
							</div>

							<div class="fav-tile-actions">
								<button
									type="button"
									class="ui-btn ui-btn-soft fav-action-btn"
									onclick={() => openReplace(entry.index)}
								>
									{i18n(I18nKey.cfgEdChange)}
								</button>
								<button
									type="button"
									class="fav-icon-btn"
									title={i18n(I18nKey.cfgEdDelete)}
									aria-label={i18n(I18nKey.cfgEdFavDeleteAria).replace("{name}", name)}
									onclick={() => removeAt(entry.index)}
								>
									<Icon icon="material-symbols:close-rounded" />
								</button>
							</div>
						</div>
					{/each}
				</div>
			{/if}
		</section>
	{/each}

	<details class="fav-advanced">
		<summary>{i18n(I18nKey.cfgEdFavAdvanced)}</summary>
		<div class="fav-advanced-body">
			<p class="fav-advanced-hint">
				{i18n(I18nKey.cfgEdFavAdvancedHint)}
			</p>
			{#if value.length === 0}
				<p class="fav-advanced-empty">{i18n(I18nKey.cfgEdFavAdvancedEmpty)}</p>
			{/if}
			{#each value as item, index (index)}
				<div class="fav-adv-row">
					<span class="fav-adv-preview">
						{#if item.src}
							<img src={item.src} alt="" />
						{:else}
							<Icon icon="material-symbols:image" />
						{/if}
					</span>
					<input
						class="ui-input fav-adv-src"
						type="text"
						value={item.src}
						placeholder={i18n(I18nKey.cfgEdFavSrcPlaceholder)}
						aria-label={i18n(I18nKey.cfgEdFavSrcAria)}
						spellcheck="false"
						oninput={(e) => (item.src = e.currentTarget.value)}
					/>
					<select
						class="ui-select fav-adv-theme"
						value={item.theme ?? "general"}
						aria-label={i18n(I18nKey.cfgEdFavThemeAria)}
						onchange={(e) => setItemTheme(item, e.currentTarget.value)}
					>
						<option value="general">{i18n(I18nKey.cfgEdFavThemeGeneral)}</option>
						<option value="light">{i18n(I18nKey.cfgEdFavThemeLight)}</option>
						<option value="dark">{i18n(I18nKey.cfgEdFavThemeDark)}</option>
					</select>
					<input
						class="ui-input fav-adv-sizes"
						type="text"
						value={item.sizes ?? ""}
						placeholder={i18n(I18nKey.cfgEdFavSizesPlaceholder)}
						aria-label={i18n(I18nKey.cfgEdFavSizesAria)}
						spellcheck="false"
						oninput={(e) => setItemSizes(item, e.currentTarget.value)}
					/>
					<button
						type="button"
						class="fav-icon-btn"
						title={i18n(I18nKey.cfgEdDeleteEntry)}
						aria-label={i18n(I18nKey.cfgEdDeleteEntry)}
						onclick={() => removeAt(index)}
					>
						<Icon icon="material-symbols:close-rounded" />
					</button>
				</div>
			{/each}
			<button
				type="button"
				class="ui-btn ui-btn-soft fav-adv-add"
				onclick={addBlankItem}
			>
				<Icon icon="material-symbols:add-rounded" />
				{i18n(I18nKey.cfgEdFavAddBlank)}
			</button>
		</div>
	</details>
</div>

<FaviconPicker
	open={picker !== null}
	title={pickerTitle}
	onClose={() => (picker = null)}
	onPick={handlePick}
/>

<style>
	.fav-editor {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		width: 100%;
		min-width: 0;
	}

	.fav-empty,
	.fav-notice {
		display: flex;
		align-items: flex-start;
		gap: 0.5rem;
		padding: 0.625rem 0.75rem;
		border-radius: 0.625rem;
		background: var(--admin-panel-surface);
		font-size: var(--admin-fs-meta, 12px);
		line-height: 1.5;
		color: var(--content-meta);
	}

	.fav-notice {
		background: color-mix(in oklab, var(--warning, #d97706) 10%, transparent);
		color: var(--deep-text);
	}

	.fav-empty :global(svg),
	.fav-notice :global(svg) {
		flex: none;
		margin-top: 0.0625rem;
		font-size: 1rem;
	}

	.fav-group {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding: 0.75rem;
		border-radius: 0.75rem;
		background: var(--admin-panel-surface);
		min-width: 0;
	}

	.fav-group-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.fav-group-heading {
		min-width: 0;
	}

	.fav-group-heading h3 {
		margin: 0;
		font-size: var(--admin-fs-body, 14px);
		font-weight: 600;
		color: var(--deep-text);
	}

	.fav-group-heading p {
		margin: 0.25rem 0 0;
		font-size: var(--admin-fs-data, 11px);
		line-height: 1.4;
		color: var(--content-meta);
	}

	.fav-add-btn,
	.fav-action-btn {
		flex: none;
	}

	.fav-group-empty {
		padding: 0.75rem;
		border-radius: 0.5rem;
		border: 1px dashed var(--line-divider);
		font-size: var(--admin-fs-meta, 12px);
		color: var(--content-meta);
		text-align: center;
	}

	.fav-tiles {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr));
		gap: 0.5rem;
	}

	.fav-tile {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		min-width: 0;
		padding: 0.5rem;
		border-radius: 0.625rem;
		background: var(--card-bg);
		box-shadow: inset 0 0 0 1px var(--line-divider);
	}

	.fav-tile-top {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.fav-preview {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 3.25rem;
		height: 3.25rem;
		padding: 0.25rem;
		border-radius: 0.5rem;
		box-shadow: inset 0 0 0 1px var(--line-divider);
		font-size: 1.125rem;
		color: var(--content-meta);
	}

	.fav-preview.theme-general {
		background: repeating-conic-gradient(
				var(--btn-regular-bg) 0% 25%,
				transparent 0% 50%
			)
			50% / 12px 12px;
	}

	.fav-preview.theme-light {
		background: #f1f5f9;
		color: #64748b;
	}

	.fav-preview.theme-dark {
		background: #1e293b;
		color: #94a3b8;
	}

	.fav-preview img {
		max-width: 100%;
		max-height: 100%;
		object-fit: contain;
	}

	.fav-drag-handle {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: 1.5rem;
		height: 1.5rem;
		padding: 0;
		border: none;
		border-radius: 0.5rem;
		background: transparent;
		color: var(--content-meta);
		font-size: 1.125rem;
		cursor: grab;
		touch-action: none;
		opacity: 0.6;
		transition:
			opacity 0.15s,
			color 0.15s,
			background 0.15s;
	}

	.fav-tile:hover .fav-drag-handle,
	.fav-drag-handle:hover,
	.fav-drag-handle:focus-visible {
		opacity: 1;
	}

	.fav-drag-handle:hover {
		color: var(--deep-text);
		background: var(--btn-regular-bg);
	}

	.fav-drag-handle:active {
		cursor: grabbing;
	}

	.fav-drag-handle:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 1px;
	}

	.fav-drag-handle:disabled {
		opacity: 0.25;
		cursor: default;
		pointer-events: none;
	}

	.fav-tile.is-dragging {
		opacity: 0.35;
	}

	.fav-tile.drop-before::before,
	.fav-tile.drop-after::after {
		content: "";
		position: absolute;
		top: 0;
		bottom: 0;
		width: 2px;
		border-radius: 999px;
		background: var(--primary);
		box-shadow: 0 0 0 2px color-mix(in oklab, var(--primary) 18%, transparent);
		pointer-events: none;
	}

	.fav-tile.drop-before::before {
		left: -0.3125rem;
	}

	.fav-tile.drop-after::after {
		right: -0.3125rem;
	}

	:global(.fav-tile-ghost) {
		position: fixed;
		z-index: 13000;
		margin: 0;
		pointer-events: none;
		will-change: transform;
		opacity: 0.96;
		box-shadow:
			0 10px 24px rgb(0 0 0 / 0.22),
			0 0 0 1px var(--line-divider);
		transition: none !important;
	}

	:global(body.is-fav-dragging) {
		cursor: grabbing;
		user-select: none;
		-webkit-user-select: none;
	}

	.fav-tile-info {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		min-width: 0;
	}

	.fav-tile-name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: var(--admin-fs-meta, 12px);
		font-weight: 500;
		color: var(--deep-text);
	}

	.fav-tile-meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem;
	}

	.fav-badge {
		display: inline-flex;
		align-items: center;
		height: 1.125rem;
		padding: 0 0.5rem;
		border-radius: 999px;
		background: var(--btn-regular-bg);
		font-size: var(--admin-fs-data, 11px);
		color: var(--content-meta);
	}

	.fav-badge.muted {
		background: transparent;
		padding: 0;
	}

	.fav-tile-actions {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		margin-top: auto;
	}

	.fav-icon-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: 1.5rem;
		height: 1.5rem;
		padding: 0;
		border: none;
		border-radius: 0.5rem;
		background: var(--btn-regular-bg);
		color: var(--content-meta);
		font-size: 0.875rem;
		cursor: pointer;
		transition:
			color 0.15s,
			background 0.15s;
	}

	.fav-icon-btn:hover {
		color: var(--destructive);
	}

	.fav-advanced {
		border-radius: 0.625rem;
		background: var(--admin-panel-surface);
		padding: 0.5rem 0.75rem;
	}

	.fav-advanced summary {
		font-size: var(--admin-fs-meta, 12px);
		color: var(--content-meta);
		cursor: pointer;
	}

	.fav-advanced-body {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		margin-top: 0.625rem;
	}

	/* 作者 display:flex 会压过 UA 的 details:not([open]) > :not(summary) { display:none }，
	   不显式补上收起态，高级区内容会在 details 收起时漏出并叠到下方控件上。 */
	.fav-advanced:not([open]) > .fav-advanced-body {
		display: none;
	}

	.fav-advanced-hint {
		margin: 0;
		font-size: var(--admin-fs-data, 11px);
		line-height: 1.5;
		color: var(--content-meta);
	}

	.fav-advanced-hint code {
		padding: 0 0.25rem;
		border-radius: 0.25rem;
		background: var(--btn-regular-bg);
		font-size: var(--admin-fs-data, 11px);
	}

	.fav-advanced-empty {
		margin: 0;
		font-size: var(--admin-fs-meta, 12px);
		color: var(--content-meta);
	}

	.fav-adv-row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
	}

	.fav-adv-preview {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: 1.75rem;
		height: 1.75rem;
		padding: 0.125rem;
		border-radius: 0.375rem;
		background: var(--card-bg);
		box-shadow: inset 0 0 0 1px var(--line-divider);
		color: var(--content-meta);
		overflow: hidden;
	}

	.fav-adv-preview img {
		max-width: 100%;
		max-height: 100%;
		object-fit: contain;
	}

	.fav-adv-src {
		flex: 2;
		min-width: 6rem;
	}

	.fav-adv-theme {
		flex: 0 0 5.5rem;
		min-width: 5.5rem;
	}

	.fav-adv-sizes {
		flex: 1;
		min-width: 4.5rem;
	}

	.fav-adv-add {
		align-self: flex-start;
	}

	@media (max-width: 640px) {
		.fav-group-head {
			flex-direction: column;
			align-items: flex-start;
			gap: 0.5rem;
		}

		.fav-tiles {
			grid-template-columns: repeat(auto-fill, minmax(8.5rem, 1fr));
		}

		.fav-adv-row {
			flex-wrap: wrap;
		}

		.fav-adv-src {
			flex: 1 1 100%;
		}

		.fav-adv-theme,
		.fav-adv-sizes {
			flex: 1;
		}

		.fav-drag-handle,
		.fav-icon-btn {
			width: 44px;
			height: 44px;
		}

		.fav-advanced summary {
			display: flex;
			align-items: center;
			min-height: 44px;
			list-style: none;
		}

		.fav-adv-theme {
			min-height: 44px;
		}
	}
</style>
