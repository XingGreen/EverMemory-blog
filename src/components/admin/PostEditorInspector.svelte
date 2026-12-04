<script lang="ts">
import { getContext } from "svelte";
import Icon from "@/components/common/Icon.svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import { POST_EDITOR_CONTEXT } from "./postEditorContext";
import PostEditorFmPanel from "./PostEditorFmPanel.svelte";

let {
	mode,
	onDelete,
	onHistory,
}: {
	mode: "edit" | "create";
	onDelete?: (trigger?: HTMLElement | null) => void;
	onHistory?: () => void;
} = $props();

const { state: editorState } = getContext<{
	state: import("./postEditorContext").PostEditorContextValue["state"];
}>(POST_EDITOR_CONTEXT);

let tab = $state<"post" | "block">("post");
const selected = $derived(
	editorState.selectedBlockId
		? editorState.selectedBlockId.match(/^b(\d+)-/)?.[1] ?? null
		: null,
);
</script>

<aside class="inspector" aria-label="检查器">
	<div class="insp-tabs" role="tablist">
		<button
			type="button"
			role="tab"
			aria-selected={tab === "post"}
			class:active={tab === "post"}
			onclick={() => (tab = "post")}
		>
			{i18n(I18nKey.postInspectorPost)}
		</button>
		<button
			type="button"
			role="tab"
			aria-selected={tab === "block"}
			class:active={tab === "block"}
			onclick={() => (tab = "block")}
		>
			{i18n(I18nKey.postInspectorBlock)}
		</button>
	</div>

	<div class="insp-body">
		{#if tab === "post"}
			<PostEditorFmPanel {mode} {onDelete} />
			{#if onHistory}
				<div class="insp-history">
					<button type="button" class="ui-btn ui-btn-soft" onclick={onHistory}>
						<Icon icon="material-symbols:history-rounded" class="text-sm" />
						{i18n(I18nKey.postHistory)}
					</button>
				</div>
			{/if}
		{:else}
			<div class="insp-section">
				<div class="section-title">{i18n(I18nKey.postInspectorBlock)}</div>
				<div class="field">
					<span class="field-label">{i18n(I18nKey.postBlockSelected)}</span>
					<span class="field-value mono">
						{editorState.selectedBlockId ?? i18n(I18nKey.postBlockNone)}
					</span>
				</div>
				<div class="field">
					<span class="field-label">{i18n(I18nKey.postBlockAnchor)}</span>
					<span class="field-value mono">
						{selected ? `#line-${selected}` : "—"}
					</span>
				</div>
			</div>
			<div class="insp-section">
				<div class="section-title">{i18n(I18nKey.postInspectorStyle)}</div>
				<p class="insp-note">{i18n(I18nKey.postBlockHint)}</p>
			</div>
		{/if}
	</div>
</aside>

<style>
	.inspector {
		display: flex;
		flex-direction: column;
		min-height: 0;
		min-width: 0;
	}
	.insp-tabs {
		display: flex;
		gap: 1.5rem;
		flex-shrink: 0;
		height: 2.75rem;
		padding: 0 1rem;
		border-bottom: 1px solid var(--line-divider);
	}
	.insp-tabs button {
		height: 100%;
		padding: 0;
		border: none;
		border-bottom: 2px solid transparent;
		background: transparent;
		color: var(--content-meta);
		font: inherit;
		font-size: var(--admin-fs-meta, 0.75rem);
		cursor: pointer;
	}
	.insp-tabs button.active {
		color: var(--deep-text);
		border-bottom-color: var(--primary);
	}
	.insp-body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 1rem;
	}
	.insp-section {
		padding-bottom: 1rem;
		margin-bottom: 1rem;
		border-bottom: 1px solid var(--line-divider);
	}
	.section-title {
		font-size: var(--admin-fs-meta, 0.75rem);
		font-weight: 600;
		color: var(--deep-text);
		margin-bottom: 0.75rem;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		margin-bottom: 0.75rem;
	}
	.field-label {
		font-size: var(--admin-fs-meta, 0.75rem);
		color: var(--content-meta);
	}
	.field-value {
		font-size: var(--admin-fs-body, 0.875rem);
		color: var(--deep-text);
		overflow-wrap: anywhere;
	}
	.mono {
		font-family: var(--font-mono);
		font-size: var(--admin-fs-data, 0.6875rem);
	}
	.insp-note {
		font-size: var(--admin-fs-meta, 0.75rem);
		line-height: 1.6;
		color: var(--content-meta);
	}
	.insp-history {
		margin-top: 1rem;
		padding-top: 1rem;
		border-top: 1px solid var(--line-divider);
	}
</style>
