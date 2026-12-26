<script lang="ts">
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";

/**
 * 导航栏标题覆盖项（siteConfig.navbar.title）。
 *
 * 常驻单个输入框，不再用「启用 / 使用不同名称」按钮多一步操作：
 * 留空即跟随站点标题（placeholder 显示当前站点标题），填写即覆盖；
 * 字段用途由配置注释描述说明。覆盖态补一句差异提示与「跟随站点标题」快捷清空。
 */
let {
	value,
	siteTitle,
	onChange,
}: {
	value: string;
	siteTitle: string;
	onChange: (next: string) => void;
} = $props();

const trimmed = $derived(value.trim());
/** 非空且与站点标题不同才算覆盖；与站点标题相同的旧值按未覆盖处理 */
const overridden = $derived(trimmed !== "" && trimmed !== siteTitle.trim());

function onInput(event: Event) {
	onChange((event.currentTarget as HTMLInputElement).value);
}

function followSiteTitle() {
	onChange("");
}
</script>

<div class="nav-title-override">
	<input
		class="ui-input"
		type="text"
		{value}
		placeholder={siteTitle}
		aria-label={i18n(I18nKey.cfgEdNavTitleAria)}
		oninput={onInput}
	/>
	{#if overridden}
		<div class="nav-title-foot">
			<span class="nav-title-hint">
				{i18n(I18nKey.cfgEdNavTitleDiff)}
			</span>
			<button
				type="button"
				class="ui-btn ui-btn-ghost ui-btn-sm"
				onclick={followSiteTitle}
			>
				{i18n(I18nKey.cfgEdNavTitleFollow)}
			</button>
		</div>
	{/if}
</div>

<style>
	.nav-title-override {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		width: 100%;
		min-width: 0;
	}

	.nav-title-foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		flex-wrap: wrap;
	}

	.nav-title-hint {
		font-size: var(--admin-fs-meta, 0.75rem);
		line-height: 1.5;
		color: var(--content-meta);
	}
</style>
