<script lang="ts">
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import PostEditorFmPanel from "./PostEditorFmPanel.svelte";

let {
	mode,
	onDelete,
}: {
	mode: "edit" | "create";
	onDelete?: (trigger?: HTMLElement | null) => void;
} = $props();
</script>

<!-- 文章属性。面板本体就是窄屏抽屉里那份 PostEditorFmPanel，
     两处共用同一实现，不另做一套表单；历史版本入口在顶栏，不放在表单里 -->
<aside class="inspector" aria-label={i18n(I18nKey.postBasicInfo)}>
	<header class="pane-head">
		<span class="pane-title">{i18n(I18nKey.postBasicInfo)}</span>
	</header>

	<div class="insp-body">
		<PostEditorFmPanel {mode} {onDelete} />
	</div>
</aside>

<style>
	.inspector {
		display: flex;
		flex-direction: column;
		min-height: 0;
		min-width: 0;
	}
	/* 面板头与左栏目录头同规格：2.75rem 高、一条分隔线 */
	.pane-head {
		display: flex;
		align-items: center;
		flex-shrink: 0;
		height: 2.75rem;
		padding: 0 1rem;
		border-bottom: 1px solid var(--line-divider);
	}
	.pane-title {
		font-size: var(--admin-fs-meta);
		font-weight: 600;
		color: var(--deep-text);
	}
	.insp-body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 1rem;
	}
</style>
