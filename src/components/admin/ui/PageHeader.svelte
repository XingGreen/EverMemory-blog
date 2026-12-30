<script lang="ts">
import type { Snippet } from "svelte";

/**
 * 页头（docs/ADMIN_UI.md §5）。
 *
 * 一行：标题（+ 可选一行说明）、轨道槽、右侧操作槽。
 * 两档字号：默认 28，列表页用 dense 的 21——那里列表才是内容，标题只是家具。
 *
 * 页头独占页脚那条通栏细线；页面里不许再画第二条，也不许自己覆盖内距。
 */
let {
	title,
	meta = "",
	dense = false,
	bordered = true,
	rail,
	actions,
}: {
	title: string;
	/** 标题下的一行说明，可省略；不要用它复述计数 */
	meta?: string;
	/** 列表页专用：标题降到 21，把高度让给内容 */
	dense?: boolean;
	/** 页头自带那条通栏细线。紧接 tab 栏的页面传 false，由 tab 栏提供那一条 */
	bordered?: boolean;
	/** 紧挨标题的筛选轨（状态、分面），可横滑 */
	rail?: Snippet;
	/** 右侧操作组：搜索、主次按钮 */
	actions?: Snippet;
} = $props();
</script>

<header class="page-header" class:dense class:bordered class:bare={!rail && !actions}>
	<div class="page-header-title">
		<h1>{title}</h1>
		{#if meta}
			<p>{meta}</p>
		{/if}
	</div>

	{#if rail}
		<div class="page-header-rail">
			{@render rail()}
		</div>
	{/if}

	<div class="page-header-spacer"></div>

	{#if actions}
		<div class="page-header-actions">
			{@render actions()}
		</div>
	{/if}
</header>

<style>
	.page-header {
		display: flex;
		align-items: center;
		gap: 1.5rem;
		flex-shrink: 0;
		/* 纵向 1.25rem(20px) 超出后台 4/8/12/16/24/32 间距闭合集：沿用页头既有高度，
		   横向才走 --admin-gutter(24px)；改为 16/24 会牵动所有后台页的首屏高度，暂不吸附。 */
		padding: 1.25rem var(--admin-gutter, 1.5rem);
	}

	/* 由页头画分隔线；页面里有 tab 栏时交给 tab 栏画，避免两条线相隔几十像素 */
	.page-header.bordered {
		border-bottom: 1px solid var(--line-divider);
	}

	.page-header-title {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		min-width: 0;
		/* 不收缩：§5 要求页头保持一行，标题是这一行里唯一不该被挤的东西。
		   挤到放不下时由轨道（可横向滚动）与操作组承担，而不是把标题
		   压成「文章管 / 理」两行。 */
		flex: 0 0 auto;
	}

	.page-header h1 {
		margin: 0;
		font-size: var(--admin-fs-page, 28px);
		font-weight: 600;
		line-height: 1.35;
		color: var(--deep-text);
		white-space: nowrap;
	}

	/* dense：列表页的标题不该和内容抢注意力 */
	.page-header.dense h1 {
		font-size: var(--admin-fs-page-dense, 21px);
		line-height: 1.3;
		letter-spacing: 0.01em;
	}

	.page-header p {
		margin: 0;
		font-size: var(--admin-fs-meta, 12px);
		line-height: 1.6;
		color: var(--content-meta);
	}

	.page-header-rail {
		display: flex;
		align-items: center;
		min-width: 0;
		overflow-x: auto;
		scrollbar-width: none;
	}

	.page-header-rail::-webkit-scrollbar {
		display: none;
	}

	.page-header-spacer {
		flex: 1 1 auto;
		min-width: 0;
	}

	.page-header-actions {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		flex-shrink: 0;
	}

	/* 窄屏：顶栏已经在显示页面名，页头只留轨道与操作 */
	@media (max-width: 1023px) {
		.page-header {
			flex-wrap: wrap;
			gap: 0.75rem 1rem;
			/* 12px 而不是 0.75rem：14px 根字号下 0.75rem 只有 10.5px，偏离间距档位 */
			padding: 12px var(--admin-gutter, 16px);
		}

		.page-header-title {
			display: none;
		}

		.page-header-spacer {
			display: none;
		}

		.page-header-rail {
			order: 1;
		}

		.page-header-actions {
			order: 2;
			flex: 1 1 100%;
			flex-wrap: wrap;
		}

		/* 既没有轨道也没有操作时，页头只剩一圈内距和一条细线。顶栏已经带着页名，
		   这条空条不再占高度，也不再画第二条线。 */
		.page-header.bare {
			display: none;
		}
	}
</style>
