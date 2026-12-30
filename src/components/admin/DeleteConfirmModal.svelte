<script lang="ts">
import Icon from "@/components/common/Icon.svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import ConfirmDialog from "./ConfirmDialog.svelte";

/**
 * 删除文章确认。
 *
 * 外壳走通用 ConfirmDialog——蒙层、焦点圈、Esc、点遮罩关闭这些行为只该有一份实现。
 * 本组件只负责它特有的一件事：必须输入标题才允许确认（不可撤销的操作值得多一步）。
 */
let {
	open = true,
	title,
	onConfirm,
	onCancel,
}: {
	/** 由调用方常驻本组件、用 open 开关：组件整体卸载时，被 portal 到 body
	    的节点不会被移除，会留下一个「点不动的幽灵弹窗」。 */
	open?: boolean;
	title: string;
	onConfirm: () => void;
	onCancel: () => void;
} = $props();

let confirmText = $state("");
let isSubmitting = $state(false);
let shakeError = $state(false);
let inputEl = $state<HTMLInputElement | null>(null);

const matched = $derived(confirmText === title);

/* 常驻挂载后每次打开都要回到初始态：否则上次输入（甚至已经匹配成功的标题）
   会留在框里，重新打开时「确认删除」直接可点，等于把防误删的那一步抹掉了。 */
$effect(() => {
	if (open) {
		confirmText = "";
		isSubmitting = false;
		shakeError = false;
	}
});

/* 挂载后把焦点送进输入框：否则回车会继续触发遮罩后的删除按钮。
   焦点归还交给调用方——只有它知道删除后触发它的那一行是否还在。 */
$effect(() => {
	inputEl?.focus();
});

/* 标题来自文章，可能带 < & > 等字符；i18n 文案把它嵌进 <strong>，
   不转义就等于把文章标题当 HTML 执行。 */
function escapeHtml(value: string) {
	return value.replace(
		/[&<>"']/g,
		(ch) =>
			({
				"&": "&amp;",
				"<": "&lt;",
				">": "&gt;",
				'"': "&quot;",
				"'": "&#39;",
			})[ch] ?? ch,
	);
}

function handleConfirm() {
	if (!matched) {
		shakeError = true;
		setTimeout(() => {
			shakeError = false;
		}, 500);
		return;
	}

	isSubmitting = true;
	onConfirm();
}
</script>

<ConfirmDialog
	{open}
	title={i18n(I18nKey.deleteTitle)}
	body=""
	tone="danger"
	confirmText={isSubmitting
		? i18n(I18nKey.deleteDeleting)
		: i18n(I18nKey.deleteConfirm)}
	cancelText={i18n(I18nKey.deleteCancel)}
	confirmDisabled={!matched || isSubmitting}
	onConfirm={handleConfirm}
	onCancel={onCancel}
>
	{#snippet children()}
		<p class="warning-text">
			{@html i18n(I18nKey.deleteBody).replace("{title}", escapeHtml(title))}
		</p>

		<div class="confirm-instructions">
			<p>{i18n(I18nKey.deleteInstruction)}</p>
			<code>{title}</code>
		</div>

		<input
			type="text"
			bind:this={inputEl}
			bind:value={confirmText}
			placeholder={i18n(I18nKey.deletePlaceholder)}
			class={`ui-input confirm-input ${shakeError ? "shake" : ""} ${matched ? "matched" : ""}`}
		/>

		{#if confirmText && !matched}
			<p class="hint-text">{i18n(I18nKey.deleteHint)}</p>
		{:else if matched}
			<p class="success-text">
				<Icon icon="material-symbols:check" class="text-sm" />
				{i18n(I18nKey.deleteMatched)}
			</p>
		{/if}
	{/snippet}
</ConfirmDialog>

<style>
	/* 只保留本弹窗特有的部分：外壳、按钮排布、禁用态都来自 ConfirmDialog。 */
	.warning-text {
		line-height: 1.6;
	}

	.confirm-instructions {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding: 1rem;
		background: var(--btn-regular-bg);
		border-radius: var(--radius-md);
	}

	.confirm-instructions p {
		font-size: var(--admin-fs-body, 14px);
		color: var(--content-meta);
	}

	.confirm-instructions code {
		padding: 0.5rem 0.75rem;
		background: var(--btn-regular-bg);
		border-radius: var(--radius-sm);
		font-size: var(--admin-fs-data, 11px);
		color: var(--destructive);
		font-family: "Monaco", "Consolas", monospace;
		word-break: break-all;
	}

	.confirm-input.matched {
		border-color: var(--success);
		background: color-mix(in srgb, var(--success) 10%, transparent);
	}

	.confirm-input.shake {
		animation: shake 0.5s;
		border-color: var(--destructive);
	}

	@keyframes shake {
		0%,
		100% {
			transform: translateX(0);
		}
		10%,
		30%,
		50%,
		70%,
		90% {
			transform: translateX(-5px);
		}
		20%,
		40%,
		60%,
		80% {
			transform: translateX(5px);
		}
	}

	.hint-text {
		color: var(--warning);
		font-size: var(--admin-fs-meta, 12px);
	}

	.success-text {
		color: var(--success);
		font-size: var(--admin-fs-meta, 12px);
		font-weight: 500;
		display: flex;
		align-items: center;
		gap: 0.375rem;
	}
</style>
