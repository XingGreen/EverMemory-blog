<script lang="ts">
import { untrack } from "svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";

/**
 * 字段 / 分区说明文字（P1-8）：12px（--admin-fs-meta），默认最多两行；
 * 超过两行时不把关键信息硬截成半句——提供「展开 / 收起」小按钮，完整内容同时放在 title。
 * 组件只负责呈现，不持有配置状态。
 */
let { text, block = false }: { text: string; block?: boolean } = $props();

let hintEl = $state<HTMLElement | null>(null);
let expanded = $state(false);
let overflows = $state(false);

function measure() {
	const el = hintEl;
	if (!el) return;
	// 仅在折叠态测量；展开态由 overflows 保持「收起」入口可用
	if (!expanded) {
		overflows = el.scrollHeight > el.clientHeight + 1;
	}
}

$effect(() => {
	// 文本变化（换字段 / 换语言）时复位为两行折叠
	void text;
	untrack(() => {
		expanded = false;
	});
});

$effect(() => {
	const el = hintEl;
	if (!el) return;
	measure();
	const ro = new ResizeObserver(measure);
	ro.observe(el);
	return () => ro.disconnect();
});

function toggle(event: MouseEvent) {
	event.stopPropagation();
	expanded = !expanded;
}
</script>

<p
	bind:this={hintEl}
	class="field-hint"
	class:block
	class:clamped={!expanded}
	title={text}
>{text}</p>{#if overflows || expanded}
	<button type="button" class="hint-toggle" onclick={toggle}>
		{expanded ? i18n(I18nKey.collapse) : i18n(I18nKey.configExpandItem)}
	</button>
{/if}

<style>
	.field-hint {
		margin: 0;
		font-size: var(--admin-fs-meta, 0.75rem);
		font-weight: 400;
		line-height: 1.45;
		color: var(--content-meta);
	}

	.field-hint.clamped {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}

	.hint-toggle {
		position: relative;
		display: inline-block;
		margin-top: 0.25rem;
		padding: 0;
		border: none;
		background: none;
		/* 浅色下 --primary(2.73:1) 达不到小字 4.5:1，--btn-content 实测约 4.95:1 */
		color: var(--btn-content);
		font: inherit;
		font-size: var(--admin-fs-meta, 0.75rem);
		line-height: 1.45;
		cursor: pointer;
	}

	.hint-toggle:hover {
		text-decoration: underline;
	}

	.hint-toggle:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}

	/* 窄屏 / 触屏给真实 44px 高点击区；不用 ::after 外扩，避免探入下一行输入框抢走顶部点击 */
	@media (max-width: 768px), (pointer: coarse) {
		.hint-toggle {
			display: inline-flex;
			align-items: center;
			min-height: 44px;
			margin-top: 0;
		}
	}
</style>
