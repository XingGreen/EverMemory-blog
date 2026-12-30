<script lang="ts">
import Icon from "@/components/common/Icon.svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";

/**
 * 文章「提醒框主题」（siteConfig.post.rehypeCallouts.theme）专用选择器。
 *
 * 四个主题（github / obsidian / vitepress / docusaurus）在 rehype-callouts 里
 * 只是风格差异（左边框、底色、圆角、标题配色、阴影），纯文字按钮无法让用户
 * 预判效果。这里为每项渲染一个迷你 note 提醒框，忠实复刻各主题的官方 CSS
 * 关键声明（见 node_modules/rehype-callouts/dist/themes/ 下各主题 index.css），
 * 缩略尺寸下即可直接辨识，选中即写回底层字符串字段，沿用既有的脏检查 /
 * 重置 / 保存机制。
 *
 * 预览固定用浅色纸面：既贴近前台浅色阅读态，也让四个主题的色彩对比稳定、
 * 不随后台明暗模式翻转。项目里 src/content/posts/images/*.avif 那四张完整
 * 暗/亮对照图仍留在 markdown-extended.md 作完整效果展示，不在选择器里复用。
 */
type CalloutTheme = "github" | "obsidian" | "vitepress" | "docusaurus";

const THEMES: ReadonlyArray<{
	id: CalloutTheme;
	label: string;
	descKey: I18nKey;
}> = [
	{ id: "github", label: "GitHub", descKey: I18nKey.cfgEdCtGithub },
	{ id: "obsidian", label: "Obsidian", descKey: I18nKey.cfgEdCtObsidian },
	{ id: "vitepress", label: "VitePress", descKey: I18nKey.cfgEdCtVitePress },
	{
		id: "docusaurus",
		label: "Docusaurus",
		descKey: I18nKey.cfgEdCtDocusaurus,
	},
];

let {
	value,
	onChange,
}: {
	value: string;
	onChange: (next: string) => void;
} = $props();
</script>

<div class="ct-grid" role="group" aria-label={i18n(I18nKey.cfgEdCtGroupAria)}>
	{#each THEMES as theme (theme.id)}
		<button
			type="button"
			class="ct-card"
			class:active={value === theme.id}
			aria-pressed={value === theme.id}
			onclick={() => onChange(theme.id)}
		>
			<div class="ct-paper" data-ct-theme={theme.id}>
				<div class="ct-callout" data-callout="note">
					<div class="ct-title">
						<Icon icon="material-symbols:info-outline" class="ct-icon" />
						<span>Note</span>
					</div>
					<p class="ct-body">{i18n(I18nKey.cfgEdCtSample)}</p>
				</div>
			</div>
			<div class="ct-meta">
				<span class="ct-name">{theme.label}</span>
				<span class="ct-desc">{i18n(theme.descKey)}</span>
			</div>
			{#if value === theme.id}
				<span class="ct-check" aria-hidden="true">
					<Icon icon="material-symbols:check-rounded" />
				</span>
			{/if}
		</button>
	{/each}
</div>

<style>
	.ct-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.5rem;
		width: 100%;
		min-width: 0;
	}

	.ct-card {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		min-width: 0;
		padding: 0.5rem;
		border: 1px solid var(--line-divider);
		border-radius: 0.625rem;
		background: var(--card-bg);
		color: var(--deep-text);
		font: inherit;
		font-size: var(--admin-fs-body, 14px);
		text-align: left;
		cursor: pointer;
		transition:
			border-color 0.15s,
			background 0.15s,
			box-shadow 0.15s;
	}

	.ct-card:hover,
	.ct-card:focus-visible {
		border-color: var(--primary);
		outline: none;
	}

	.ct-card.active {
		border-color: var(--primary);
		box-shadow: 0 0 0 1px var(--primary);
	}

	/* 固定浅色纸面，忠实还原前台浅色阅读态下的提醒框效果 */
	.ct-paper {
		display: flex;
		align-items: center;
		padding: 0.5rem;
		border-radius: 0.375rem;
		background: #fff;
		color: #1f2328;
		overflow: hidden;
	}

	.ct-callout {
		width: 100%;
		font-size: var(--admin-fs-data, 11px);
		line-height: 1.45;
	}

	.ct-title {
		display: flex;
		align-items: center;
		gap: 0.25rem;
	}

	.ct-icon {
		flex: none;
		font-size: var(--admin-fs-meta, 12px);
	}

	.ct-body {
		margin: 0.25rem 0 0;
		color: #57606a;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	/* —— 以下四个主题的 padding / border-radius / 边框宽度按上游主题样式逐项复刻，
	   为了迷你预览与真实渲染一致，刻意不吸附后台 4/8/12/16/24/32 间距闭合集 —— */

	/* —— github：左侧 0.25em 纯色条，无底色、无圆角，标题用主题色 —— */
	.ct-paper[data-ct-theme="github"] .ct-callout {
		padding: 0.25rem 0.5rem;
		border-left: 3px solid #0969da;
	}
	.ct-paper[data-ct-theme="github"] .ct-title {
		color: #0969da;
		font-weight: 500;
	}

	/* —— obsidian：圆角 4px + 10% 淡底，主题色标题 —— */
	.ct-paper[data-ct-theme="obsidian"] .ct-callout {
		padding: 0.375rem 0.5rem 0.375rem 0.75rem;
		border-radius: 4px;
		background: rgb(8 109 221 / 0.1);
	}
	.ct-paper[data-ct-theme="obsidian"] .ct-title {
		color: rgb(8 109 221);
		font-weight: 600;
	}

	/* —— vitepress：圆角 8px + 14% 淡底，中性色标题，图标带主题色 —— */
	.ct-paper[data-ct-theme="vitepress"] .ct-callout {
		padding: 0.5rem 0.5rem 0.375rem;
		border-radius: 8px;
		background: rgb(142 150 170 / 0.14);
	}
	.ct-paper[data-ct-theme="vitepress"] .ct-title {
		color: #374151;
		font-weight: 600;
	}
	.ct-paper[data-ct-theme="vitepress"] .ct-icon {
		color: rgb(142 150 170);
	}

	/* —— docusaurus：圆角 0.4rem + 左侧 5px 边框 + 实色浅底 + 阴影，标题粗体 —— */
	.ct-paper[data-ct-theme="docusaurus"] .ct-callout {
		padding: 0.5rem;
		border-radius: 0.4rem;
		border-left: 4px solid rgb(212 213 216);
		background: rgb(253 253 254);
		box-shadow: 0 1px 2px rgb(0 0 0 / 0.1);
	}
	.ct-paper[data-ct-theme="docusaurus"] .ct-title {
		color: rgb(71 71 72);
		font-weight: 600;
	}

	.ct-meta {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		padding: 0 0.25rem;
	}

	.ct-name {
		font-size: var(--admin-fs-meta, 12px);
		font-weight: 600;
		color: var(--deep-text);
	}

	.ct-desc {
		font-size: var(--admin-fs-data, 11px);
		color: var(--content-meta);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.ct-check {
		position: absolute;
		top: 0.375rem;
		right: 0.375rem;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.125rem;
		height: 1.125rem;
		border-radius: 999px;
		background: var(--primary);
		color: var(--primary-foreground, #fff);
		font-size: var(--admin-fs-body, 14px);
		pointer-events: none;
	}

	.dark .ct-check {
		color: rgb(0 0 0 / 0.75);
	}

	@media (min-width: 56rem) {
		.ct-grid {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
	}
</style>
