<script lang="ts">
// Visual preview for the settings page: an iframe of the real home page.
// Clicking a mapped region jumps to the config field that owns it.
// Nothing on the front end is modified — the iframe is same-origin, so this
// component attaches its listeners to `contentDocument` directly.
// Every region also has a real <button> below the frame: pointer events inside
// an iframe are not keyboard reachable, so the buttons are the a11y path.
import { onDestroy } from "svelte";
import Icon from "@/components/common/Icon.svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";

type Target = {
	/** CONFIG_ITEMS key that owns the field */
	configKey: string;
	/** Key path from the config object root, matching ConfigEditor's field rows */
	path: string;
	/** Front-end selector; empty means "button only, no page region" */
	selector: string;
	labelKey: I18nKey;
};

// Only regions that are visible on the home page and map to exactly one field.
// Banner text lives in the wallpaper config, the brand and theme hue in site.
const TARGETS: Target[] = [
	{
		configKey: "site",
		path: "title",
		selector: "#navbar a.h-13",
		labelKey: I18nKey.configPreviewSiteTitle,
	},
	{
		configKey: "wallpaper",
		path: "common.homeText.title",
		selector: ".banner-title",
		labelKey: I18nKey.configPreviewBannerTitle,
	},
	{
		configKey: "wallpaper",
		path: "common.homeText.subtitle",
		selector: "#banner-subtitle",
		labelKey: I18nKey.configPreviewBannerSubtitle,
	},
	// The theme hue tints the whole page, so there is no single region for it —
	// it only gets a button.
	{
		configKey: "site",
		path: "themeColor.hue",
		selector: "",
		labelKey: I18nKey.themeColor,
	},
];

const HIT_ATTR = "data-admin-preview-hit";
const PREVIEW_SRC = import.meta.env.BASE_URL ?? "/";
// The frame is laid out at a fixed desktop width and scaled down to fit the
// panel. A narrow iframe would make the site render its mobile layout, where the
// banner text does not exist — the whole point of the preview.
const PREVIEW_WIDTH = 1024;
// 首页横幅占 65vh（BANNER_HEIGHT + BANNER_HEIGHT_EXTEND），留一点余量让
// 预览正好框住横幅本身，而不是把整页缩成看不清的小图
const PREVIEW_HEIGHT = 500;

let {
	onpick,
}: { onpick: (pick: { configKey: string; path: string }) => void } = $props();

let frame = $state<HTMLIFrameElement | null>(null);
let viewport = $state<HTMLDivElement | null>(null);
let scale = $state(0.4);
// Visible height of the frame in the page's own pixels: the banner region only.
// The content panel starts at 35vh - 3.5rem, which shifts with the viewport, so
// it is measured after load instead of hard-coded.
let clipHeight = $state(PREVIEW_HEIGHT);
let hoverLabel = $state("");
// Cross-origin or a failed document must degrade to the button list, not blank
let unavailable = $state(false);

let frameDoc: Document | null = null;
let styleEl: HTMLStyleElement | null = null;
let hitEl: Element | null = null;

// Keep the scaled frame exactly as tall as its visual result, so the panel does
// not reserve empty space below it.
$effect(() => {
	const el = viewport;
	if (!el) return;
	const ro = new ResizeObserver(([entry]) => {
		const width = entry.contentRect.width;
		if (width > 0) scale = Math.min(1, width / PREVIEW_WIDTH);
	});
	ro.observe(el);
	return () => ro.disconnect();
});

// Banner text sits inside `#banner-overlay-container`, which is
// `pointer-events: none` so the wallpaper stays draggable. Re-enabling pointer
// events on the mapped regions only (inside the preview document) is what makes
// them clickable here without touching the real front end.
const PROBE_CSS = `
${TARGETS.filter((t) => t.selector)
	.map((t) => `${t.selector}`)
	.join(",")} { pointer-events: auto; cursor: pointer; }
[${HIT_ATTR}] {
	outline: 2px solid var(--primary, currentColor);
	outline-offset: 2px;
	border-radius: 6px;
}
`;

/**
 * Resolve the mapped region at a point instead of trusting `event.target`.
 * The home page paints a transparent `z-30` content wrapper over the lower part
 * of the banner, so the topmost hit-tested element at the middle of the banner
 * title is that wrapper, not the title. `elementsFromPoint` returns the whole
 * stack, so the mapped region is still found underneath it.
 */
function resolveAt(
	x: number,
	y: number,
): { target: Target; el: Element } | null {
	if (!frameDoc) return null;
	for (const el of frameDoc.elementsFromPoint(x, y)) {
		for (const t of TARGETS) {
			if (t.selector && el.matches(t.selector)) return { target: t, el };
		}
	}
	return null;
}

function setHit(el: Element | null) {
	if (hitEl === el) return;
	hitEl?.removeAttribute(HIT_ATTR);
	hitEl = el;
	el?.setAttribute(HIT_ATTR, "");
}

function onOver(e: MouseEvent) {
	const hit = resolveAt(e.clientX, e.clientY);
	hoverLabel = hit ? i18n(hit.target.labelKey) : "";
	setHit(hit?.el ?? null);
}

function onOut() {
	hoverLabel = "";
	setHit(null);
}

function onClick(e: MouseEvent) {
	const hit = resolveAt(e.clientX, e.clientY);
	// The preview is not a browser: a click never navigates away from the home
	// page, otherwise the frame ends up on an unrelated page and the mapped
	// regions disappear.
	const link = e.target instanceof Element ? e.target.closest("a[href]") : null;
	if (!hit && !link) return;
	// Links in the preview must not navigate: a click only picks a field.
	e.preventDefault();
	if (!hit) return;
	e.stopPropagation();
	onpick({ configKey: hit.target.configKey, path: hit.target.path });
}

function teardown() {
	if (!frameDoc) return;
	frameDoc.removeEventListener("mouseover", onOver, true);
	frameDoc.removeEventListener("mouseout", onOut, true);
	frameDoc.removeEventListener("click", onClick, true);
	styleEl?.remove();
	styleEl = null;
	frameDoc = null;
	hitEl = null;
}

function onFrameLoad() {
	teardown();
	hoverLabel = "";
	try {
		frameDoc = frame?.contentDocument ?? null;
		if (!frameDoc?.head) throw new Error("no document");
		styleEl = frameDoc.createElement("style");
		styleEl.textContent = PROBE_CSS;
		frameDoc.head.append(styleEl);
		frameDoc.addEventListener("mouseover", onOver, true);
		frameDoc.addEventListener("mouseout", onOut, true);
		frameDoc.addEventListener("click", onClick, true);
		unavailable = false;
		// Cut the frame at the content panel so the preview frames the banner
		// instead of showing a sliver of half-rendered post cards.
		const panelTop = frameDoc
			.querySelector("#main-grid")
			?.getBoundingClientRect().top;
		clipHeight =
			typeof panelTop === "number" && panelTop > 240
				? Math.min(PREVIEW_HEIGHT, Math.round(panelTop))
				: PREVIEW_HEIGHT;
	} catch {
		frameDoc = null;
		unavailable = true;
	}
}

onDestroy(teardown);
</script>

<div class="preview-panel">
	<!-- 标题与说明分行：两者同处一行会读成一句被截断的话 -->
	<div class="preview-head">
		<span class="preview-title">{i18n(I18nKey.configPreviewTitle)}</span>
		<span class="preview-hint">
			{hoverLabel || i18n(I18nKey.configPreviewHint)}
		</span>
	</div>

	<div
		class="preview-frame"
		bind:this={viewport}
		style={`height: ${Math.round(clipHeight * scale)}px`}
	>
		{#if unavailable}
			<p class="preview-fallback">{i18n(I18nKey.configPreviewUnavailable)}</p>
		{:else}
			<iframe
				bind:this={frame}
				src={PREVIEW_SRC}
				title={i18n(I18nKey.configPreviewTitle)}
				loading="lazy"
				style={`width: ${PREVIEW_WIDTH}px; height: ${PREVIEW_HEIGHT}px; transform: scale(${scale})`}
				onload={onFrameLoad}
			></iframe>
		{/if}
	</div>

	<!-- Keyboard path: same result as clicking the region inside the frame -->
	<div class="preview-targets">
		{#each TARGETS as t (t.path)}
			<button
				type="button"
				class="target-btn"
				onclick={() => onpick({ configKey: t.configKey, path: t.path })}
			>
				<Icon icon="material-symbols:my-location" />
				{i18n(t.labelKey)}
			</button>
		{/each}
	</div>
</div>

<style>
	.preview-panel {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		padding: 1rem;
		border: 1px solid transparent;
		border-radius: var(--radius-large);
		background: color-mix(in oklab, var(--card-bg) 55%, transparent);
		-webkit-backdrop-filter: blur(8px);
		backdrop-filter: blur(8px);
	}

	.preview-head {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		min-width: 0;
	}

	.preview-title {
		font-size: var(--admin-fs-body, 0.875rem);
		font-weight: 600;
		color: var(--deep-text);
	}

	.preview-hint {
		font-size: var(--admin-fs-meta, 0.75rem);
		color: var(--content-meta);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.preview-frame {
		position: relative;
		overflow: hidden;
		border-radius: var(--radius-xl);
		background: var(--page-bg);
	}

	.preview-frame iframe {
		display: block;
		border: 0;
		/* 固定桌面宽度后整体缩放：缩放不改变 iframe 的布局视口，
		   所以站点仍按桌面断点渲染，点击坐标也由浏览器换算 */
		transform-origin: top left;
	}

	.preview-fallback {
		margin: 0;
		padding: 1rem;
		font-size: var(--admin-fs-meta, 0.75rem);
		color: var(--content-meta);
	}

	.preview-targets {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	.target-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		padding: 0.5rem 0.75rem;
		font-family: inherit;
		font-size: var(--admin-fs-body, 0.875rem);
		color: var(--deep-text);
		background: var(--btn-regular-bg);
		border: 1px solid transparent;
		border-radius: 999px;
		cursor: pointer;
		transition: background 0.2s, border-color 0.2s;
	}

	.target-btn:hover {
		background: var(--btn-regular-bg-hover, var(--btn-regular-bg));
		border-color: var(--line-divider);
	}

	.target-btn:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}

	:global(.target-btn .inline-icon) {
		font-size: 1rem;
		color: var(--content-meta);
	}
</style>
