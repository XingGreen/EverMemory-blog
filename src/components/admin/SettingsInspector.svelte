<script lang="ts">
// Site settings workbench (scheme F): structure list + selectable home canvas + inspector.
//
// The canvas is the home page rendered in the admin document (no iframe): objects that
// this config file owns carry data-object attributes; clicking one selects it and the
// inspector shows only that object's properties. The structure list is the keyboard path
// (the canvas itself is decorative and aria-hidden), and it also hosts the page toggles.
import Icon from "@/components/common/Icon.svelte";
import {
	backgroundWallpaper,
	navBarConfig,
	profileConfig,
	siteConfig,
} from "@/config";
import { configFieldLabel } from "@/config/configFieldLabels";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import { configImageUrl } from "./previewAssets";

type PreviewPost = {
	title: string;
	published?: string;
	category?: string;
};

type JsonObject = Record<string, unknown>;

const PAGE_KEYS = [
	"friends",
	"sponsor",
	"guestbook",
	"bangumi",
	"gallery",
	"anime",
	"app",
	"music",
] as const;
type PageKey = (typeof PAGE_KEYS)[number];

const PAGE_LABEL_KEYS: Record<PageKey, I18nKey> = {
	friends: I18nKey.friends,
	sponsor: I18nKey.sponsor,
	guestbook: I18nKey.guestbook,
	bangumi: I18nKey.bangumi,
	gallery: I18nKey.gallery,
	anime: I18nKey.anime,
	app: I18nKey.app,
	music: I18nKey.music,
};

const HUE_PRESETS = [20, 95, 150, 200, 270, 335] as const;

const MODE_OPTIONS = [
	{ value: "light", labelKey: I18nKey.lightMode },
	{ value: "dark", labelKey: I18nKey.darkMode },
	{ value: "system", labelKey: I18nKey.systemMode },
] as const;

// Top-level navbar links; only the ones bound to a page switch are selectable here.
const TOP_LINKS = navBarConfig.links.map((link) => ({
	name: link.name,
	pageKey: (PAGE_KEYS as readonly string[]).includes(link.pageKey ?? "")
		? (link.pageKey as PageKey)
		: null,
}));

type Selection =
	| { kind: "title" }
	| { kind: "hue" }
	| { kind: "page"; key: PageKey };

let {
	data,
	posts = [],
}: {
	data: JsonObject;
	posts?: PreviewPost[];
} = $props();

let selected = $state<Selection | null>(null);
let showOutlines = $state(false);
let toolbarPos = $state<{ left: number; top: number } | null>(null);
let canvasWidth = $state(0);

let canvasEl = $state<HTMLDivElement | null>(null);
let canvasInnerEl = $state<HTMLDivElement | null>(null);
let toolbarEl = $state<HTMLDivElement | null>(null);
let titleInputEl = $state<HTMLInputElement | null>(null);
let hueInputEl = $state<HTMLInputElement | null>(null);

function asObject(value: unknown): JsonObject | null {
	return value && typeof value === "object" && !Array.isArray(value)
		? (value as JsonObject)
		: null;
}

function at(source: unknown, ...keys: string[]): unknown {
	let cur: unknown = source;
	for (const key of keys) {
		if (!cur || typeof cur !== "object") return undefined;
		cur = (cur as JsonObject)[key];
	}
	return cur;
}

function firstImage(value: unknown): string | null {
	return configImageUrl(Array.isArray(value) ? value[0] : value);
}

// ── Values shown on the canvas ──────────────────────────────────────────────
const title = $derived.by(() => {
	const value = at(data, "title");
	return typeof value === "string" ? value : siteConfig.title;
});

const hue = $derived.by(() => {
	const value = Number(at(data, "themeColor", "hue"));
	return Number.isFinite(value)
		? Math.max(0, Math.min(360, value))
		: siteConfig.themeColor.hue;
});

const defaultMode = $derived.by(() => {
	const value = at(data, "themeColor", "defaultMode");
	return typeof value === "string" &&
		MODE_OPTIONS.some((option) => option.value === value)
		? value
		: siteConfig.themeColor.defaultMode;
});

const fixedHue = $derived(at(data, "themeColor", "fixed") === true);

const pages = $derived(asObject(data.pages) ?? {});

function isPageOn(key: PageKey): boolean {
	return pages[key] !== false;
}

// Other config files only supply context on this page; site settings never edit them.
const bannerTitle = backgroundWallpaper.common.homeText.title;
const bannerSubtitle = backgroundWallpaper.common.homeText.subtitle;
const bannerImage = firstImage(backgroundWallpaper.src.desktop);
const profileName = profileConfig.name;
const profileBio = profileConfig.bio;
const profileAvatar = firstImage(profileConfig.avatar);

// ── Selection ───────────────────────────────────────────────────────────────
function isSelected(candidate: Selection): boolean {
	if (!selected || candidate.kind !== selected.kind) return false;
	if (candidate.kind === "page" && selected.kind === "page") {
		return candidate.key === selected.key;
	}
	return true;
}

function pageName(key: PageKey): string {
	return i18n(PAGE_LABEL_KEYS[key]);
}

function selectorFor(sel: Selection): string {
	if (sel.kind === "title") return '[data-object="title"]';
	if (sel.kind === "hue") return '[data-object="hue"]';
	return `[data-object="page"][data-page="${sel.key}"]`;
}

function select(next: Selection | null, reveal = false) {
	selected = next;
	if (!reveal || !next || !canvasEl) return;
	canvasEl
		.querySelector(selectorFor(next))
		?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function resolveSelection(target: EventTarget | null): Selection | null {
	let el = target instanceof Element ? target : null;
	while (el) {
		const kind = el.getAttribute("data-object");
		if (kind === "title") return { kind: "title" };
		if (kind === "hue") return { kind: "hue" };
		if (kind === "page") {
			const key = el.getAttribute("data-page");
			if (key && (PAGE_KEYS as readonly string[]).includes(key)) {
				return { kind: "page", key: key as PageKey };
			}
		}
		el = el.parentElement;
	}
	return null;
}

function onCanvasClick(event: MouseEvent) {
	event.preventDefault();
	select(resolveSelection(event.target));
}

// ── Writes back to the draft object ─────────────────────────────────────────
// 与 ConfigEditor 相同：通过函数参数写回草稿对象，而不是直接给 prop 属性赋值
// （Svelte 5 会把直接赋值识别为修改未绑定 prop 并在开发态告警）。
function write(target: JsonObject, key: string, value: unknown) {
	target[key] = value;
}

function setTitle(value: string) {
	write(data, "title", value);
}

function themeColorObject(): JsonObject {
	let theme = asObject(data.themeColor);
	if (!theme) {
		theme = { ...siteConfig.themeColor };
		write(data, "themeColor", theme);
	}
	return theme;
}

function setHue(value: number) {
	const next = Math.max(0, Math.min(360, Math.round(value)));
	write(themeColorObject(), "hue", next);
}

function setDefaultMode(value: string) {
	write(themeColorObject(), "defaultMode", value);
}

function setFixedHue(value: boolean) {
	write(themeColorObject(), "fixed", value);
}

function togglePage(key: PageKey, next?: boolean) {
	let pagesObj = asObject(data.pages);
	if (!pagesObj) {
		pagesObj = {};
		write(data, "pages", pagesObj);
	}
	write(pagesObj, key, typeof next === "boolean" ? next : !isPageOn(key));
}

// ── Selected-object toolbar ─────────────────────────────────────────────────
const toolbarLabel = $derived.by(() => {
	if (!selected) return "";
	if (selected.kind === "title") return configFieldLabel("title");
	if (selected.kind === "hue") return i18n(I18nKey.themeColor);
	return pageName(selected.key);
});

const toolbarAction = $derived.by(() => {
	if (!selected) return null;
	if (selected.kind === "title") {
		return { label: i18n(I18nKey.configStudioEdit), act: "focus" as const };
	}
	if (selected.kind === "hue") {
		return { label: i18n(I18nKey.configStudioAdjust), act: "focus" as const };
	}
	return isPageOn(selected.key)
		? { label: i18n(I18nKey.configStudioDisable), act: "toggle" as const }
		: { label: i18n(I18nKey.configStudioEnable), act: "toggle" as const };
});

function runToolbarAction() {
	if (!selected || !toolbarAction) return;
	if (toolbarAction.act === "toggle" && selected.kind === "page") {
		togglePage(selected.key);
		return;
	}
	if (selected.kind === "title") {
		titleInputEl?.focus();
		titleInputEl?.select();
	} else if (selected.kind === "hue") {
		hueInputEl?.focus();
	}
}

// Width is tracked so the toolbar follows layout changes (column reflow, resize).
$effect(() => {
	const el = canvasInnerEl;
	if (!el) return;
	canvasWidth = el.offsetWidth;
	const observer = new ResizeObserver(() => {
		canvasWidth = el.offsetWidth;
	});
	observer.observe(el);
	return () => observer.disconnect();
});

$effect(() => {
	// Re-measure whenever the selected object or the canvas content changes.
	void canvasWidth;
	void title;
	void hue;
	void pages;
	if (!selected || !canvasEl || !canvasInnerEl) {
		toolbarPos = null;
		return;
	}
	const target = canvasEl.querySelector(selectorFor(selected));
	if (!target) {
		toolbarPos = null;
		return;
	}
	const inner = canvasInnerEl.getBoundingClientRect();
	const rect = target.getBoundingClientRect();
	const width = toolbarEl?.offsetWidth ?? 110;
	const height = toolbarEl?.offsetHeight ?? 26;
	const left = Math.max(
		0,
		Math.min(rect.left - inner.left, inner.width - width),
	);
	let top = rect.top - inner.top - height - 6;
	if (top < 0) top = rect.bottom - inner.top + 6;
	toolbarPos = { left: Math.round(left), top: Math.round(top) };
});
</script>

<div class="studio-wrap">
	<div class="studio">
		<aside class="structure" aria-label={i18n(I18nKey.configStudioStructure)}>
			<div class="structure-head">
				<span class="structure-title">{i18n(I18nKey.configStudioStructure)}</span>
				<span class="structure-sub">{i18n(I18nKey.configStudioStructureHint)}</span>
			</div>
			<div class="structure-body">
				<div class="s-group">
					<div class="s-group-title">{i18n(I18nKey.configStudioObjects)}</div>
					<div class="s-list">
						<button
							type="button"
							class="s-row"
							class:selected={isSelected({ kind: "title" })}
							aria-pressed={isSelected({ kind: "title" })}
							onclick={() => select({ kind: "title" }, true)}
						>
							{configFieldLabel("title")}
						</button>
						<button
							type="button"
							class="s-row"
							class:selected={isSelected({ kind: "hue" })}
							aria-pressed={isSelected({ kind: "hue" })}
							onclick={() => select({ kind: "hue" }, true)}
						>
							{i18n(I18nKey.themeColor)}
						</button>
					</div>
				</div>

				<div class="s-group">
					<div class="s-group-title">{configFieldLabel("pages")}</div>
					<div class="s-list">
						{#each PAGE_KEYS as key (key)}
							{@const on = isPageOn(key)}
							<div
								class="s-row-page"
								class:selected={isSelected({ kind: "page", key })}
								class:off={!on}
							>
								<button
									type="button"
									class="s-name"
									aria-pressed={isSelected({ kind: "page", key })}
									onclick={() => select({ kind: "page", key }, true)}
								>
									{pageName(key)}
								</button>
								<button
									type="button"
									class="s-eye"
									aria-pressed={on}
									aria-label={`${i18n(I18nKey.configStudioShow)} ${pageName(key)}`}
									onclick={() => togglePage(key)}
								>
									<Icon
										icon={on
											? "material-symbols:visibility-outline"
											: "material-symbols:visibility-off-outline-rounded"}
									/>
								</button>
							</div>
						{/each}
					</div>
				</div>
			</div>
		</aside>

		<div class="canvas-col">
			<div class="canvas-bar">
				<span class="canvas-title">{i18n(I18nKey.home)}</span>
				<span class="canvas-hint">{i18n(I18nKey.configStudioCanvasHint)}</span>
				<button
					type="button"
					class="mark-btn"
					aria-pressed={showOutlines}
					onclick={() => (showOutlines = !showOutlines)}
				>
					{i18n(I18nKey.configStudioMarkSelectable)}
				</button>
			</div>

			<div class="canvas-scroll">
				<div class="canvas-inner" bind:this={canvasInnerEl}>
					<!-- Decorative canvas: selection is mirrored by the structure list and the inspector. -->
					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<div
						class="canvas"
						class:show-outlines={showOutlines}
						aria-hidden="true"
						bind:this={canvasEl}
						style:--pv-hue={hue}
						onclick={onCanvasClick}
					>
						<header class="c-nav">
							<span
								class="c-mark selectable"
								class:selected={isSelected({ kind: "hue" })}
								data-object="hue"
							></span>
							<span
								class="c-brand selectable"
								class:selected={isSelected({ kind: "title" })}
								data-object="title"
							>
								{title || "\u00a0"}
							</span>
							<nav class="c-menu">
								{#each TOP_LINKS as link (link.name)}
									{#if link.pageKey}
										{@const on = isPageOn(link.pageKey)}
										<span
											class="c-menu-item selectable"
											class:off={!on}
											class:selected={isSelected({
												kind: "page",
												key: link.pageKey,
											})}
											data-object="page"
											data-page={link.pageKey}
										>
											{link.name}
										</span>
									{:else}
										<span class="c-menu-item">{link.name}</span>
									{/if}
								{/each}
							</nav>
							<span class="c-tools">
								<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
									<circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
								</svg>
								<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
									<circle cx="12" cy="12" r="9" /><circle cx="12" cy="9" r="2" />
									<circle cx="16" cy="13" r="2" /><circle cx="8" cy="13" r="2" />
								</svg>
							</span>
						</header>

						<section class="c-banner">
							<div
								class="c-banner-bg"
								style:background-image={bannerImage
									? `url("${bannerImage}")`
									: `linear-gradient(135deg, oklch(0.78 0.09 var(--pv-hue)), oklch(0.5 0.14 calc(var(--pv-hue) + 40)))`}
							></div>
							<div class="c-banner-scrim"></div>
							<div class="c-banner-text">
								<div class="c-banner-title">{bannerTitle}</div>
								<div class="c-banner-sub">{bannerSubtitle}</div>
							</div>
						</section>

						<div class="c-body">
							<aside class="c-card c-profile">
								<div class="c-avatar">
									{#if profileAvatar}
										<img src={profileAvatar} alt="" />
									{:else}
										<span>{profileName.slice(0, 1)}</span>
									{/if}
								</div>
								<div class="c-name">{profileName}</div>
								<div class="c-rule"></div>
								<div class="c-bio">{profileBio}</div>
								<div class="c-links">
									<i>
										<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
											<path d="M3 11 12 3l9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1Z" />
										</svg>
									</i>
									<i>
										<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
											<rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" />
										</svg>
									</i>
									<i>
										<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
											<path d="M8 5v14l11-7Z" />
										</svg>
									</i>
								</div>
							</aside>

							<main class="c-posts">
								{#if posts.length}
									{#each posts as post (post.title)}
										<article class="c-post">
											<div class="c-post-text">
												<div class="c-post-title">{post.title}</div>
												<div class="c-post-meta">
													{[post.published, post.category].filter(Boolean).join(" · ")}
												</div>
											</div>
											<div class="c-post-cover"></div>
										</article>
									{/each}
								{:else}
									{#each [0, 1] as ghost (ghost)}
										<article class="c-post c-post-ghost">
											<div class="c-post-text">
												<div class="c-ghost-line"></div>
												<div class="c-ghost-line short"></div>
											</div>
											<div class="c-post-cover"></div>
										</article>
									{/each}
								{/if}
							</main>
						</div>
					</div>

					{#if selected && toolbarPos && toolbarAction}
						<div
							class="sel-toolbar"
							bind:this={toolbarEl}
							style:left={`${toolbarPos.left}px`}
							style:top={`${toolbarPos.top}px`}
						>
							<span class="tb-label">{toolbarLabel}</span>
							<button type="button" tabindex="-1" onclick={runToolbarAction}>
								{toolbarAction.label}
							</button>
						</div>
					{/if}
				</div>
			</div>
		</div>

		<aside class="inspector" aria-label={i18n(I18nKey.configStudioInspector)}>
			<div class="insp-head">
				<span class="insp-title">{i18n(I18nKey.configStudioInspector)}</span>
				{#if selected}
					<span class="insp-kind">
						{selected.kind === "title"
							? i18n(I18nKey.configStudioKindText)
							: selected.kind === "hue"
								? i18n(I18nKey.configStudioKindTheme)
								: i18n(I18nKey.configStudioKindSwitch)}
					</span>
				{/if}
			</div>
			<div class="insp-body">
				{#if !selected}
					<div class="insp-empty">
						<Icon icon="material-symbols:palette-outline" class="empty-icon" />
						<p>{i18n(I18nKey.configStudioEmpty)}</p>
						<ul>
							<li>{i18n(I18nKey.configStudioEmptyTip1)}</li>
							<li>{i18n(I18nKey.configStudioEmptyTip2)}</li>
						</ul>
					</div>
				{:else if selected.kind === "title"}
					<h3>{configFieldLabel("title")}</h3>
					<div class="field">
						<label for="si-title">{i18n(I18nKey.configStudioText)}</label>
						<input
							id="si-title"
							class="ui-input"
							type="text"
							value={title}
							bind:this={titleInputEl}
							oninput={(event) => setTitle(event.currentTarget.value)}
						/>
					</div>
					<p class="hint">{i18n(I18nKey.configStudioTitleHint)}</p>
				{:else if selected.kind === "hue"}
					<h3>{i18n(I18nKey.themeColor)}</h3>
					<div class="field">
						<span class="lbl" id="si-hue-label">{configFieldLabel("hue")}</span>
						<div class="hue-row">
							<input
								type="range"
								min="0"
								max="360"
								step="1"
								value={hue}
								aria-labelledby="si-hue-label"
								bind:this={hueInputEl}
								oninput={(event) => setHue(Number(event.currentTarget.value))}
							/>
							<output>{Math.round(hue)}°</output>
						</div>
						<div class="swatches">
							{#each HUE_PRESETS as preset (preset)}
								<button
									type="button"
									class="swatch"
									class:active={Math.round(hue) === preset}
									style:background={`oklch(0.70 0.14 ${preset})`}
									aria-label={`${preset}°`}
									aria-pressed={Math.round(hue) === preset}
									onclick={() => setHue(preset)}
								></button>
							{/each}
						</div>
					</div>
					<div class="field">
						<label for="si-mode">{configFieldLabel("defaultMode")}</label>
						<select
							id="si-mode"
							class="ui-select"
							value={defaultMode}
							onchange={(event) => setDefaultMode(event.currentTarget.value)}
						>
							{#each MODE_OPTIONS as option (option.value)}
								<option value={option.value}>{i18n(option.labelKey)}</option>
							{/each}
						</select>
					</div>
					<div class="field row">
						<span class="lbl" id="si-fixed-label">{configFieldLabel("fixed")}</span>
						<button
							type="button"
							class="toggle"
							class:on={fixedHue}
							aria-pressed={fixedHue}
							aria-labelledby="si-fixed-label"
							onclick={() => setFixedHue(!fixedHue)}
						>
							<span class="toggle-dot"></span>
							{fixedHue ? i18n(I18nKey.configOn) : i18n(I18nKey.configOff)}
						</button>
					</div>
					<p class="hint">{i18n(I18nKey.configStudioFixedHint)}</p>
					<p class="hint">{i18n(I18nKey.configStudioHueHint)}</p>
				{:else}
					{@const on = isPageOn(selected.key)}
					<h3>{pageName(selected.key)}</h3>
					<div class="field row">
						<span class="lbl" id="si-page-label">{i18n(I18nKey.configStudioPageEnable)}</span>
						<button
							type="button"
							class="toggle"
							class:on={on}
							aria-pressed={on}
							aria-labelledby="si-page-label"
							onclick={() => togglePage(selected.key)}
						>
							<span class="toggle-dot"></span>
							{on ? i18n(I18nKey.configOn) : i18n(I18nKey.configOff)}
						</button>
					</div>
					<p class="hint">{i18n(I18nKey.configStudioPageHint)}</p>
				{/if}
			</div>
		</aside>
	</div>
</div>

<style>
	.studio-wrap {
		container: studio / inline-size;
	}

	/* 三栏工作台只保留一层细描边外框，结构 / 画布 / 属性之间用分隔线区分；
	   不再各自铺底色，避免在页面卡片内再叠出第三层「卡片」。 */
	.studio {
		--studio-h: clamp(400px, calc(100vh - 460px), 620px);
		display: grid;
		grid-template-columns: 136px minmax(0, 1fr) 200px;
		height: var(--studio-h);
		min-height: 0;
		overflow: hidden;
		border: 1px solid var(--line-divider);
		border-radius: 0.75rem;
		background: transparent;
	}

	/* ── Structure list ── */
	.structure {
		display: flex;
		flex-direction: column;
		min-height: 0;
		border-right: 1px solid var(--line-divider);
		background: transparent;
	}

	.structure-head {
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
		flex: none;
		padding: 0.75rem 0.75rem 0.5rem;
	}

	.structure-title {
		font-size: var(--admin-fs-body, 0.875rem);
		font-weight: 600;
		color: var(--deep-text);
	}

	.structure-sub {
		font-size: var(--admin-fs-meta, 0.75rem);
		color: var(--content-meta);
	}

	.structure-body {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 0 0.5rem 0.75rem;
	}

	.s-group {
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
	}

	.s-group-title {
		padding: 0.5rem 0.25rem 0.25rem;
		font-size: var(--admin-fs-meta, 0.75rem);
		color: var(--content-meta);
	}

	.s-list {
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
	}

	.s-row,
	.s-name {
		font-family: inherit;
		font-size: var(--admin-fs-body, 0.875rem);
		color: var(--deep-text);
		text-align: left;
		background: transparent;
		border: none;
		cursor: pointer;
	}

	.s-row {
		display: flex;
		align-items: center;
		width: 100%;
		padding: 0.375rem 0.5rem;
		border-radius: 0.5rem;
	}

	.s-row:hover,
	.s-row-page:hover {
		background: var(--btn-regular-bg);
	}

	.s-row.selected {
		background: color-mix(in oklab, var(--primary) 12%, transparent);
		color: var(--primary);
		font-weight: 600;
	}

	.s-row-page {
		display: flex;
		align-items: center;
		border-radius: 0.5rem;
	}

	.s-row-page.selected {
		background: color-mix(in oklab, var(--primary) 12%, transparent);
	}

	.s-row-page.selected .s-name {
		color: var(--primary);
		font-weight: 600;
	}

	.s-row-page.off .s-name {
		color: var(--content-meta);
		text-decoration: line-through;
	}

	.s-name {
		flex: 1;
		min-width: 0;
		padding: 0.375rem 0.25rem 0.375rem 0.5rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		border-radius: 0.5rem;
	}

	.s-eye {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: 1.5rem;
		height: 1.5rem;
		margin-right: 0.25rem;
		padding: 0;
		border: none;
		border-radius: 0.375rem;
		background: transparent;
		color: var(--content-meta);
		cursor: pointer;
	}

	.s-eye:hover {
		background: var(--btn-regular-bg);
		color: var(--deep-text);
	}

	.s-eye :global(.inline-icon) {
		font-size: 1rem;
	}

	.s-row:focus-visible,
	.s-name:focus-visible,
	.s-eye:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: -2px;
	}

	/* ── Canvas column ── */
	.canvas-col {
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
	}

	.canvas-bar {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		flex: none;
		padding: 0.5rem 0.75rem;
		border-bottom: 1px solid var(--line-divider);
	}

	.canvas-title {
		flex: none;
		font-size: var(--admin-fs-meta, 0.75rem);
		font-weight: 600;
		color: var(--deep-text);
	}

	.canvas-hint {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: var(--admin-fs-meta, 0.75rem);
		color: var(--content-meta);
	}

	.mark-btn {
		flex: none;
		padding: 0.25rem 0.5rem;
		font-family: inherit;
		font-size: var(--admin-fs-meta, 0.75rem);
		color: var(--content-meta);
		background: transparent;
		border: 1px solid var(--input-border);
		border-radius: 999px;
		cursor: pointer;
	}

	.mark-btn:hover {
		background: var(--btn-regular-bg);
		color: var(--deep-text);
	}

	.mark-btn[aria-pressed="true"] {
		color: var(--primary);
		border-color: color-mix(in oklab, var(--primary) 45%, transparent);
		background: color-mix(in oklab, var(--primary) 10%, transparent);
	}

	.mark-btn:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}

	.canvas-scroll {
		flex: 1;
		min-height: 0;
		overflow: auto;
		padding: 0.5rem;
	}

	.canvas-inner {
		container: canvas / inline-size;
		position: relative;
		max-width: 760px;
		margin: 0 auto;
	}

	.canvas {
		--pv-primary: oklch(0.72 0.14 var(--pv-hue, 270));
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding: 0.5rem;
		border-radius: 0.75rem;
		background: var(--page-bg);
		color: var(--deep-text);
		font-size: 0.8125rem;
		line-height: 1.45;
		box-shadow: 0 0 0 1px var(--line-divider);
	}

	.selectable {
		cursor: pointer;
		border-radius: 0.375rem;
	}

	.selectable:hover {
		outline: 1.5px dashed color-mix(in oklab, var(--primary) 65%, transparent);
		outline-offset: 2px;
	}

	.selectable.selected {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}

	.canvas.show-outlines .selectable {
		outline: 1.5px dashed color-mix(in oklab, var(--primary) 55%, transparent);
		outline-offset: 2px;
	}

	.canvas.show-outlines .selectable.selected {
		outline: 2px solid var(--primary);
	}

	.c-nav {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		min-height: 2.75rem;
		padding: 0 0.625rem;
		border-radius: 0.75rem;
		background: var(--card-bg);
		box-shadow: 0 0 0 1px var(--line-divider);
	}

	.c-mark {
		flex: none;
		width: 1.125rem;
		height: 1.125rem;
		border-radius: 50%;
		background: var(--pv-primary);
	}

	.c-brand {
		flex: none;
		max-width: 6.5rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 0.875rem;
		font-weight: 700;
		color: var(--pv-primary);
	}

	.c-menu {
		display: flex;
		align-items: center;
		gap: 0.125rem;
		flex: 1;
		min-width: 0;
		overflow: hidden;
	}

	.c-menu-item {
		flex: none;
		padding: 0.25rem 0.375rem;
		border-radius: 0.375rem;
		font-size: 0.6875rem;
		color: var(--content-meta);
		white-space: nowrap;
	}

	.c-menu-item.off {
		color: var(--content-meta);
		text-decoration: line-through;
	}

	.c-tools {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		flex: none;
		margin-left: auto;
		color: var(--content-meta);
	}

	.c-tools svg {
		display: block;
		width: 0.875rem;
		height: 0.875rem;
	}

	.c-banner {
		position: relative;
		display: grid;
		place-items: center;
		height: 8.25rem;
		overflow: hidden;
		border-radius: 0.75rem;
		box-shadow: 0 0 0 1px var(--line-divider);
	}

	.c-banner-bg {
		position: absolute;
		inset: 0;
		background-size: cover;
		background-position: center;
	}

	.c-banner-scrim {
		position: absolute;
		inset: 0;
		background: rgb(0 0 0 / 0.24);
	}

	.c-banner-text {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.25rem;
		padding: 0 1rem;
		text-align: center;
	}

	.c-banner-title {
		font-size: 1.0625rem;
		font-weight: 700;
		line-height: 1.25;
		color: #fff;
		text-shadow: 2px 2px 4px rgb(0 0 0 / 0.65);
	}

	.c-banner-sub {
		font-size: 0.6875rem;
		color: rgb(255 255 255 / 0.92);
		text-shadow: 1px 1px 2px rgb(0 0 0 / 0.55);
	}

	.c-body {
		display: grid;
		grid-template-columns: 8.25rem minmax(0, 1fr);
		gap: 0.5rem;
		align-items: start;
	}

	.c-card {
		border-radius: 0.75rem;
		background: var(--card-bg);
		box-shadow: 0 0 0 1px var(--line-divider);
	}

	.c-profile {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.25rem;
		padding: 0.625rem;
		text-align: center;
	}

	.c-avatar {
		display: grid;
		place-items: center;
		width: 3.25rem;
		height: 3.25rem;
		overflow: hidden;
		border-radius: 50%;
		background: color-mix(in oklab, var(--pv-primary) 16%, var(--card-bg));
		color: var(--pv-primary);
		font-size: 1.25rem;
		font-weight: 700;
	}

	.c-avatar img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	.c-name {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 0.75rem;
		font-weight: 700;
	}

	.c-rule {
		width: 0.875rem;
		height: 0.1875rem;
		border-radius: 999px;
		background: var(--pv-primary);
	}

	.c-bio {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		overflow: hidden;
		font-size: 0.625rem;
		line-height: 1.4;
		color: var(--content-meta);
	}

	.c-links {
		display: flex;
		gap: 0.25rem;
		padding-top: 0.25rem;
	}

	.c-links i {
		display: grid;
		place-items: center;
		width: 1.375rem;
		height: 1.375rem;
		border-radius: 0.375rem;
		background: var(--btn-regular-bg);
		color: var(--btn-content);
	}

	.c-links svg {
		display: block;
		width: 0.75rem;
		height: 0.75rem;
	}

	.c-posts {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		min-width: 0;
	}

	.c-post {
		display: flex;
		gap: 0.5rem;
		padding: 0.625rem 0.625rem 0.625rem 0.75rem;
		border-radius: 0.75rem;
		background: var(--card-bg);
		box-shadow: 0 0 0 1px var(--line-divider);
	}

	.c-post-text {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		flex: 1;
		min-width: 0;
	}

	.c-post-title {
		position: relative;
		padding-left: 0.5rem;
		font-size: 0.75rem;
		font-weight: 700;
		line-height: 1.35;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		overflow: hidden;
	}

	.c-post-title::before {
		content: "";
		position: absolute;
		left: 0;
		top: 0.1875rem;
		width: 0.1875rem;
		height: 0.75rem;
		border-radius: 0.1875rem;
		background: var(--pv-primary);
	}

	.c-post-meta {
		font-size: 0.625rem;
		color: var(--content-meta);
	}

	.c-post-cover {
		flex: none;
		width: 3rem;
		min-height: 2.5rem;
		border-radius: 0.5rem;
		background: color-mix(in oklab, var(--pv-primary) 16%, var(--card-bg));
	}

	.c-ghost-line {
		height: 0.5rem;
		border-radius: 999px;
		background: var(--btn-regular-bg);
	}

	.c-ghost-line.short {
		width: 60%;
	}

	/* ── Selection toolbar ── */
	.sel-toolbar {
		position: absolute;
		z-index: 5;
		display: flex;
		align-items: center;
		gap: 0.125rem;
		padding: 0.25rem 0.25rem 0.25rem 0.5rem;
		border-radius: 0.5rem;
		background: var(--primary);
		color: var(--primary-foreground);
		font-size: var(--admin-fs-meta, 0.75rem);
		white-space: nowrap;
		box-shadow: 0 4px 14px rgb(0 0 0 / 0.2);
	}

	.sel-toolbar .tb-label {
		margin-right: 0.25rem;
		font-weight: 600;
	}

	.sel-toolbar button {
		height: 1.5rem;
		padding: 0 0.5rem;
		border: none;
		border-radius: 0.375rem;
		background: transparent;
		color: inherit;
		font-family: inherit;
		font-size: inherit;
		cursor: pointer;
	}

	.sel-toolbar button:hover {
		background: rgb(255 255 255 / 0.22);
	}

	/* ── Inspector ── */
	.inspector {
		display: flex;
		flex-direction: column;
		min-height: 0;
		border-left: 1px solid var(--line-divider);
		background: transparent;
	}

	.insp-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		flex: none;
		padding: 0.75rem;
		border-bottom: 1px solid var(--line-divider);
	}

	.insp-title {
		font-size: var(--admin-fs-body, 0.875rem);
		font-weight: 600;
		color: var(--deep-text);
	}

	.insp-kind {
		font-size: var(--admin-fs-meta, 0.75rem);
		color: var(--content-meta);
	}

	.insp-body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 0.75rem;
	}

	.insp-body h3 {
		margin: 0 0 0.75rem;
		font-size: var(--admin-fs-body, 0.875rem);
		font-weight: 600;
		color: var(--deep-text);
	}

	.insp-empty {
		padding: 1.5rem 0.25rem;
		text-align: center;
		color: var(--content-meta);
		font-size: var(--admin-fs-meta, 0.75rem);
		line-height: 1.6;
	}

	.insp-empty :global(.empty-icon) {
		display: inline-flex;
		margin-bottom: 0.5rem;
		font-size: 1.5rem;
		color: var(--content-meta);
	}

	.insp-empty p {
		margin: 0 0 0.5rem;
	}

	.insp-empty ul {
		margin: 0;
		padding-left: 1rem;
		text-align: left;
	}

	.insp-empty li {
		margin-bottom: 0.25rem;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		margin-bottom: 0.75rem;
	}

	.field.row {
		flex-direction: row;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.field label,
	.field .lbl {
		font-size: var(--admin-fs-meta, 0.75rem);
		color: var(--content-meta);
	}

	.field.row .lbl {
		flex: 1;
		min-width: 0;
	}

	.field .ui-input {
		height: 2.25rem;
		font-size: var(--admin-fs-body, 0.875rem);
	}

	.field .ui-select {
		width: 100%;
		height: 2.25rem;
		font-size: var(--admin-fs-body, 0.875rem);
	}

	.hint {
		margin: 0 0 0.5rem;
		font-size: var(--admin-fs-meta, 0.75rem);
		line-height: 1.55;
		color: var(--content-meta);
	}

	.hue-row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.hue-row input[type="range"] {
		flex: 1;
		min-width: 0;
		height: 0.5rem;
		-webkit-appearance: none;
		appearance: none;
		border-radius: 999px;
		cursor: pointer;
		background: linear-gradient(
			to right,
			oklch(0.70 0.14 0),
			oklch(0.70 0.14 60),
			oklch(0.70 0.14 120),
			oklch(0.70 0.14 180),
			oklch(0.70 0.14 240),
			oklch(0.70 0.14 300),
			oklch(0.70 0.14 360)
		);
	}

	.hue-row input[type="range"]::-webkit-slider-thumb {
		-webkit-appearance: none;
		width: 1rem;
		height: 1rem;
		border-radius: 50%;
		background: var(--card-bg);
		border: 2px solid var(--primary);
		cursor: pointer;
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.25);
	}

	.hue-row input[type="range"]::-moz-range-thumb {
		width: 1rem;
		height: 1rem;
		border-radius: 50%;
		background: var(--card-bg);
		border: 2px solid var(--primary);
		cursor: pointer;
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.25);
	}

	.hue-row input[type="range"]:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}

	.hue-row output {
		flex: none;
		min-width: 2.25rem;
		text-align: right;
		font-size: var(--admin-fs-meta, 0.75rem);
		font-variant-numeric: tabular-nums;
		color: var(--content-meta);
	}

	.swatches {
		display: flex;
		gap: 0.375rem;
		margin-top: 0.25rem;
	}

	.swatch {
		width: 1.375rem;
		height: 1.375rem;
		padding: 0;
		border: none;
		border-radius: 50%;
		cursor: pointer;
		box-shadow: inset 0 0 0 1px var(--line-divider);
	}

	.swatch.active {
		box-shadow:
			0 0 0 2px var(--card-bg),
			0 0 0 3px var(--primary);
	}

	.swatch:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}

	.toggle {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		flex: none;
		padding: 0.375rem 0.75rem;
		font-family: inherit;
		font-size: var(--admin-fs-meta, 0.75rem);
		font-weight: 500;
		color: var(--content-meta);
		background: var(--btn-regular-bg);
		border: 1px solid transparent;
		border-radius: 999px;
		cursor: pointer;
	}

	.toggle-dot {
		width: 0.5rem;
		height: 0.5rem;
		border-radius: 50%;
		background: currentColor;
	}

	.toggle.on {
		color: var(--primary);
		background: color-mix(in oklab, var(--primary) 14%, transparent);
	}

	.toggle:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}

	/* ── Responsive: container-driven, not viewport-driven ── */
	@container canvas (max-width: 380px) {
		.c-body {
			grid-template-columns: minmax(0, 1fr);
		}

		.c-profile {
			display: none;
		}
	}

	@container studio (max-width: 700px) {
		.studio {
			grid-template-columns: minmax(0, 1fr) 208px;
			grid-template-rows: auto minmax(0, 1fr);
			height: 560px;
		}

		.structure {
			grid-column: 1 / -1;
			flex-direction: row;
			align-items: center;
			max-height: 7rem;
			overflow-y: auto;
			border-right: none;
			border-bottom: 1px solid var(--line-divider);
		}

		.structure-head {
			display: none;
		}

		.structure-body {
			flex-direction: row;
			flex-wrap: wrap;
			align-items: center;
			gap: 0.25rem;
			padding: 0.5rem;
			overflow: visible;
		}

		.s-group {
			flex-direction: row;
			flex-wrap: wrap;
			align-items: center;
			gap: 0.25rem;
		}

		.s-group-title {
			padding: 0 0.25rem;
		}

		.s-list {
			flex-direction: row;
			flex-wrap: wrap;
			align-items: center;
		}

		.s-row {
			width: auto;
			padding: 0.25rem 0.5rem;
		}

		.s-name {
			padding: 0.25rem 0.25rem 0.25rem 0.5rem;
		}
	}

	@container studio (max-width: 480px) {
		.studio {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: auto 320px auto;
			height: auto;
		}

		.structure {
			grid-column: 1;
		}

		.canvas-col {
			grid-column: 1;
		}

		.inspector {
			grid-column: 1;
			max-height: 20rem;
			border-left: none;
			border-top: 1px solid var(--line-divider);
		}
	}
</style>
