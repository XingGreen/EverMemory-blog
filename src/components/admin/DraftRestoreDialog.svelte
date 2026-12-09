<script lang="ts">
/**
 * 询问是否恢复上次未保存的草稿。
 *
 * 草稿与正文是同一篇文档的两个时间点，不是两份要对账的内容——所以这里只问
 * 一个问题：要不要接着上次写？不摆并排对比，也不让用户去判断「哪份更好」，
 * 那既判断不了，也不是这个弹窗该回答的事。
 *
 * 三个出口：
 *   onUseDraft  把草稿内容套进编辑区（正文文件不动，之后仍需发布）
 *   onUseBody   丢弃草稿，保持正文（会删除草稿，文案里明确说明）
 *   onCancel    暂不决定，草稿留着，下次进来还会再问一次
 *
 * 用项目自己的弹窗而不是 window.confirm：原生弹窗拿不到主题，
 * 也放不下「多久之前 · 哪台设备 · 多少字」这行事实。
 */
import Icon from "@/components/common/Icon.svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";

let {
	open,
	draft,
	onUseDraft,
	onUseBody,
	onCancel,
}: {
	open: boolean;
	/** 草稿事实：meta 已拼好「19 分钟前 · Chrome · Windows」 */
	draft: { words: number; meta: string; fromCloud: boolean };
	onUseDraft: () => void;
	onUseBody: () => void;
	onCancel: () => void;
} = $props();

let primaryBtn = $state<HTMLButtonElement | undefined>();

/** 打开时把焦点放到「使用草稿」上：它是默认选择，回车即可确认 */
$effect(() => {
	if (open) primaryBtn?.focus();
});

function handleKeydown(e: KeyboardEvent) {
	if (!open) return;
	if (e.key === "Escape") onCancel();
}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
	<div
		class="modal-overlay"
		role="presentation"
		onclick={(e) => {
			if (e.target === e.currentTarget) onCancel();
		}}
	>
		<div
			class="modal-content"
			role="alertdialog"
			aria-modal="true"
			aria-labelledby="draft-restore-title"
			aria-describedby="draft-restore-lead"
			tabindex="-1"
			onclick={(e) => e.stopPropagation()}
			onkeydown={(e) => e.stopPropagation()}
		>
			<div class="modal-header">
				<span class="header-icon">
					<Icon icon="material-symbols:history-rounded" />
				</span>
				<h2 id="draft-restore-title">{i18n(I18nKey.postDraftRestoreTitle)}</h2>
			</div>

			<div class="modal-body">
				<p id="draft-restore-lead" class="lead">
					{i18n(I18nKey.postDraftRestoreLead)}
				</p>

				<!-- 决定「要不要恢复」够用的事实：多久之前、哪台设备、多少字 -->
				<p class="facts">
					<span class="facts-label">
						{i18n(I18nKey.postDraftRestoreSource)}
					</span>
					<span>{draft.meta}</span>
					<span class="dot">·</span>
					<span>
						{i18n(I18nKey.postDraftRestoreWords).replace(
							"{n}",
							String(draft.words),
						)}
					</span>
					{#if draft.fromCloud}
						<span class="side-tag">
							{i18n(I18nKey.postDraftRestoreCloud)}
						</span>
					{/if}
				</p>

				<p class="hint">{i18n(I18nKey.postDraftRestoreHint)}</p>
			</div>

			<div class="modal-footer">
				<button class="ui-btn ui-btn-soft" type="button" onclick={onUseBody}>
					{i18n(I18nKey.postDraftRestoreUseBody)}
				</button>
				<button
					bind:this={primaryBtn}
					class="ui-btn ui-btn-primary"
					type="button"
					onclick={onUseDraft}
				>
					{i18n(I18nKey.postDraftRestoreUseDraft)}
				</button>
			</div>
		</div>
	</div>
{/if}

<style>
	.modal-overlay {
		position: fixed;
		inset: 0;
		/* 与 ConfirmDialog 同层：都是压住内容的询问框 */
		z-index: 12000;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1rem;
		background: rgb(0 0 0 / 0.25);
		-webkit-backdrop-filter: blur(4px);
		backdrop-filter: blur(4px);
		animation: fadeIn 0.2s ease-out;
	}

	@keyframes fadeIn {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	.modal-content {
		width: 94%;
		/* 单栏询问框：只有一句话 + 一行事实，与 ConfirmDialog 同尺度（440px），
		   再宽就只剩空白，读起来像被拉长的提示条。 */
		max-width: 440px;
		background: var(--float-panel-bg);
		border-radius: var(--radius-large);
		box-shadow: var(--shadow-card-hover);
		overflow: hidden;
		animation: slideIn 0.3s ease-out;
	}

	@keyframes slideIn {
		from {
			opacity: 0;
			transform: translateY(-20px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	.modal-header {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 1.25rem 1.5rem 0.75rem;
	}

	.header-icon {
		display: flex;
		color: var(--primary);
		font-size: 1.25rem;
	}

	.modal-header h2 {
		margin: 0;
		font-size: 1.0625rem;
		font-weight: 600;
		color: var(--deep-text);
	}

	.modal-body {
		padding: 0 1.5rem 1rem;
	}

	/* 引导句是这一屏的主句：正文级字号、正常墨色、1.7 行高。
	   上一版删对比样式时把它一起删掉了，结果这句话没有任何样式，
	   直接继承了 14px 默认值、贴着弹窗左边缘。 */
	.lead {
		margin: 0 0 0.875rem;
		font-size: 0.875rem;
		line-height: 1.7;
		color: var(--deep-text);
	}

	.facts {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.375rem;
		margin: 0.25rem 0 0;
		font-size: var(--admin-fs-meta, 0.75rem);
		/* 用全局的 --content-meta：--md-ink-2 只在 PostList 内部定义，
		   弹窗 portal 到 body 之后取不到，会退回继承色（暗色下尤其明显）。 */
		color: var(--content-meta);
	}

	/* 标签比取值略重一档：一行里有两个语义（来源 / 字数），
	   靠字重而不是靠颜色区分，免得再多一个灰阶。 */
	.facts-label {
		font-weight: 500;
	}

	.side-tag {
		padding: 0.0625rem 0.375rem;
		border-radius: 999px;
		background: color-mix(in oklab, var(--primary) 16%, transparent);
		font-size: 0.6875rem;
		/* 主色直接压在淡主色底上对比只有 3:1 出头，11px 达不到 AA；
		   --btn-content 就是为「彩色底上的文字」定的那一档。 */
		color: var(--btn-content);
	}

	.dot {
		opacity: 0.5;
	}

	.hint {
		margin: 0.75rem 0 0;
		font-size: 0.75rem;
		line-height: 1.6;
		color: var(--content-meta);
	}

	.modal-footer {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
		padding: 0 1.5rem 1.5rem;
	}
</style>
