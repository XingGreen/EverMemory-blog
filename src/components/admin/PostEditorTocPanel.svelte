<script lang="ts">
import { getContext } from "svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import {
	extractTocItems,
	POST_EDITOR_CONTEXT,
	tocDepthLevelFn,
} from "./postEditorContext";

const { state: editorState, actions } = getContext<{
	state: import("./postEditorContext").PostEditorContextValue["state"];
	actions: import("./postEditorContext").PostEditorContextValue["actions"];
}>(POST_EDITOR_CONTEXT);

const tocItems = $derived(extractTocItems(editorState.content));
const tocMinDepth = $derived(
	tocItems.length ? Math.min(...tocItems.map((i) => i.level)) : 6,
);

let tocListEl: HTMLElement | undefined = $state();
let indicatorTop = $state(0);
let indicatorHeight = $state(0);
let indicatorOpacity = $state(0);

/**
 * 连续指示器包住所有可见项，随可见集变化重算。
 *
 * 位置一律用 offsetTop / offsetHeight（相对列表的布局坐标），不用
 * getBoundingClientRect —— 后者是视口坐标，列表一滚动它整段位移，
 * 指示器就会跟着"飘"。之前只在 rAF 与 380ms 两个时点测一次，
 * 滚动或切换章节后不再重算，于是每次跳跃都留在了屏幕上。
 */
$effect(() => {
	// 读一次可见集，建立依赖
	const lines = editorState.visibleTocLines;
	const list = tocListEl;
	if (!list) return;

	const measure = () => {
		const items = Array.from(
			list.querySelectorAll<HTMLElement>(".toc-item.visible"),
		);
		if (!items.length) {
			indicatorHeight = 0;
			indicatorOpacity = 0;
			return;
		}
		const first = items[0];
		const last = items[items.length - 1];
		indicatorTop = first.offsetTop;
		indicatorHeight = last.offsetTop + last.offsetHeight - first.offsetTop;
		indicatorOpacity = 1;
	};

	measure();
	// 布局尚未稳定时（抽屉展开动画中）补测一次
	const raf = requestAnimationFrame(measure);
	const timer = setTimeout(measure, 380);
	return () => {
		cancelAnimationFrame(raf);
		clearTimeout(timer);
	};
});
</script>

<aside class="toc-panel">
	{#if tocItems.length > 0}
		<nav class="toc-list" bind:this={tocListEl}>
			{#each tocItems as item, idx (item.lineIndex)}
				<button
					type="button"
					class="toc-item toc-level-{tocDepthLevelFn(item.level, tocMinDepth)}"
					class:visible={editorState.visibleTocLines.includes(item.lineIndex)}
					aria-label={item.text}
					title={item.text}
					onclick={() => actions.jumpToToc(item)}
				>
					<div
						class="toc-badge {item.level === tocMinDepth
							? 'toc-badge-index'
							: ''}"
					>
						{#if item.level === tocMinDepth}
							{idx + 1}
						{:else if item.level <= tocMinDepth + 1}
							<span class="toc-badge-dot"></span>
						{:else}
							<span class="toc-badge-dot toc-badge-dot-sm"></span>
						{/if}
					</div>
					<div
						class="toc-label {item.level <= tocMinDepth + 1
							? 'toc-label-primary'
							: 'toc-label-secondary'}"
					>
						{item.text}
					</div>
				</button>
			{/each}
			<div
				class="toc-active-indicator"
				style="top: {indicatorTop}px; height: {indicatorHeight}px; opacity: {indicatorOpacity};"
				aria-hidden="true"
			></div>
		</nav>
	{:else}
		<p class="toc-empty">{i18n(I18nKey.postTocEmpty)}</p>
	{/if}
</aside>

<style>
	/* 作为抽屉内容渲染：外壳（卡片/滚动）由抽屉提供 */
	.toc-list {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 0.28rem;
	}

	/* 指示器位于条目之下作为底衬 */
	.toc-list .toc-item {
		position: relative;
		z-index: 1;
		/* toc.css 的 .toc-item 原为 <a> 设计，原生按钮需重置默认外观 */
		background: none;
		border: none;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}

	.toc-list .toc-active-indicator {
		z-index: 0;
		background: color-mix(in oklab, var(--primary) 12%, var(--btn-regular-bg));
	}

	.toc-list .toc-badge-index {
		background: color-mix(in oklab, var(--primary) 16%, var(--btn-regular-bg));
		color: color-mix(in oklab, var(--primary) 75%, var(--deep-text));
	}

	.toc-empty {
		font-size: 0.8125rem;
		line-height: 1.6;
		color: var(--content-meta);
	}
</style>