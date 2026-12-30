<script lang="ts">
import Icon from "@/components/common/Icon.svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";

/**
 * 文章元数据栏（日期 / 分类 / 标签）。
 * 结构与样式对应前台 src/components/layout/PostMeta.astro + main.css 的 .meta-icon，
 * 但前台那个是 Astro 组件，Svelte 侧无法直接使用，故在此复刻一份并共用：
 *   · 历史版本页：传快照自身的 savedAt / category / tags
 *   · 编辑器预览区：传 editorState 的 published / category / tags
 */
let {
	published = "",
	category = "",
	tags = [],
	image = "",
}: {
	/** 接受 YYYY-MM-DD 或时间戳字符串 */
	published?: string;
	category?: string;
	tags?: string[];
	/** 封面图地址，对应 frontmatter 的 image */
	image?: string;
} = $props();

function fmtDate(value: string): string {
	if (!value) return "";
	const ts = /^\d+$/.test(value) ? Number(value) : Date.parse(value);
	if (!Number.isFinite(ts)) return value;
	const d = new Date(ts);
	return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(
		d.getDate(),
	).padStart(2, "0")}`;
}
</script>

<div class="post-meta-root">
	<div class="post-meta-item">
		<div class="meta-icon">
			<Icon icon="material-symbols:calendar-today-outline-rounded" />
		</div>
		<span>{fmtDate(published) || "—"}</span>
	</div>
	<div class="post-meta-item">
		<div class="meta-icon">
			<Icon icon="material-symbols:book-2-outline-rounded" />
		</div>
		<span>{category || i18n(I18nKey.postCategoryPlaceholder)}</span>
	</div>
	<div class="post-meta-item">
		<div class="meta-icon">
			<Icon icon="material-symbols:tag-rounded" />
		</div>
		{#if tags.length > 0}
			{#each tags as tag, i (tag)}
				{#if i > 0}
					<span class="post-meta-divider">/</span>
				{/if}
				<span>{tag.trim()}</span>
			{/each}
		{:else}
			<span>{i18n(I18nKey.postMetaTagsEmpty)}</span>
		{/if}
	</div>
</div>

<!-- 封面图：对应前台文章页 CoverImage 的位置（元数据栏之后、正文之前）。
     必须放在 .post-meta-root 之外——它是 flex 容器，img 放在里面会被当成
     一个 flex item 参与横向排布，导致封面挤在标签旁边。 -->
{#if image}
	<img class="post-cover" src={image} alt="" loading="lazy" />
{/if}

<style>
	/* 抄前台 PostMeta.astro + main.css 442-449 的 .meta-icon */
	.post-meta-root {
		display: flex;
		flex-direction: row;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-start;
		gap: 0.75rem 1.25rem;
		margin: 0 0 1.5rem;
		padding: 0 0 1.25rem;
		border-bottom: 1px solid var(--post-editor-rule);
		font-size: var(--admin-fs-body, 14px);
		font-weight: 500;
		color: var(--content-meta);
	}

	.post-meta-item {
		display: flex;
		flex-direction: row;
		flex-wrap: wrap;
		align-items: center;
		flex-shrink: 0;
		flex-grow: 0;
		max-width: 100%;
	}

	.post-meta-item > span {
		white-space: nowrap;
		flex-shrink: 0;
	}

	.meta-icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 2rem;
		height: 2rem;
		margin-right: 0.5rem;
		border-radius: 0.375rem;
		background: var(--btn-regular-bg);
		color: var(--btn-content, var(--deep-text));
		transition: colors 0.15s;
	}

	.post-meta-item :global(svg) {
		width: 1.25rem;
		height: 1.25rem;
		fill: currentcolor;
	}

	.post-meta-divider {
		margin-inline: 0.375rem;
		color: var(--line-divider);
		white-space: nowrap;
		flex-shrink: 0;
	}

	/* 封面：只约束宽度，高度交给图片自身比例。
	   之前写了 max-height: 22rem + object-fit: cover，高图会被上下裁掉一截；
	   现在 height: auto + object-fit: contain，保证整张图完整可见。 */
	.post-cover {
		display: block;
		width: 100%;
		height: auto;
		margin: 0 0 1.75rem;
		border-radius: 0.75rem;
		object-fit: contain;
	}

	@media (max-width: 900px) {
		.post-meta-root {
			gap: 0.5rem 0.875rem;
		}
	}
</style>
