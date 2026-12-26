<script lang="ts">
import Icon from "@/components/common/Icon.svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import {
	assetPreviewUrl,
	DEFAULT_LOGO_ICON,
	resolveLogoKind,
} from "@/utils/logo-utils";
import AssetPicker from "./AssetPicker.svelte";

/**
 * 导航栏 Logo（siteConfig.navbar.logo）专用编辑器。
 *
 * 主界面只呈现「一张可见的图 + 对其的操作」，不向用户暴露相对路径文本；
 * 选图走通用 AssetPicker，且只开放站点图片库（src/assets 单根、禁外链）——
 * Logo 是站点自有资源，必须进构建优化、随仓库走，不允许外部图片链接。
 * 底层存储仍是 `{ value, alt?, type? }`：来源按 value 形态自动识别，
 * 旧 type 仅作读取兜底，一旦编辑即删除；折叠「高级」只保留 Iconify 图标名，
 * 并按 `prefix:name` 校验格式（旧配置里的远程图片仍可读取显示，但不能再新设）。
 */
type LogoConfig = {
	type?: "icon" | "image" | "url";
	value: string;
	alt?: string;
};

let { value }: { value: LogoConfig } = $props();

const kind = $derived(resolveLogoKind(value.value));
const isImage = $derived(
	kind === "remote" || kind === "public" || kind === "src",
);
const previewUrl = $derived(assetPreviewUrl(value.value));
const unrecognized = $derived(kind === "default" && !!value.value.trim());

const KIND_LABEL_KEY: Record<ReturnType<typeof resolveLogoKind>, I18nKey> = {
	icon: I18nKey.cfgEdLogoKindIcon,
	remote: I18nKey.cfgEdLogoKindRemote,
	public: I18nKey.cfgEdLogoKindPublic,
	src: I18nKey.cfgEdLogoKindSrc,
	default: I18nKey.cfgEdLogoKindDefault,
};

let pickerOpen = $state(false);
let imageFailed = $state(false);

/** Iconify 图标名：`前缀:名称`，两段都只允许小写字母、数字与连字符 */
const ICON_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*:[a-z0-9]+(?:-[a-z0-9]+)*$/;

let iconInput = $state(kind === "icon" ? value.value : "");
let iconError = $state(false);
let iconEl = $state<HTMLInputElement | null>(null);

// 外部改动（选图 / 恢复默认 / 重置）后同步输入框；正在输入时不覆盖草稿
$effect(() => {
	const actual = kind === "icon" ? value.value : "";
	if (document.activeElement !== iconEl) {
		iconInput = actual;
		iconError = false;
	}
});

function onPick(payload: { configValue: string }) {
	value.value = payload.configValue;
	delete value.type;
	imageFailed = false;
	iconInput = "";
	iconError = false;
	pickerOpen = false;
}

function onAltInput(event: Event) {
	const next = (event.currentTarget as HTMLInputElement).value;
	if (next) value.alt = next;
	else delete value.alt;
}

function onIconInput(event: Event) {
	const next = (event.currentTarget as HTMLInputElement).value.trim();
	iconInput = next;
	if (!next || !ICON_NAME_RE.test(next)) {
		iconError = !!next;
		return;
	}
	iconError = false;
	value.value = next;
	delete value.type;
	imageFailed = false;
}

/** 失焦时丢弃非法草稿，输入框回到当前真实值，避免「看着改了其实没生效」 */
function onIconBlur() {
	if (iconError) {
		iconInput = kind === "icon" ? value.value : "";
		iconError = false;
	}
}

function restoreDefault() {
	value.value = "";
	delete value.type;
	delete value.alt;
	imageFailed = false;
	iconInput = "";
	iconError = false;
}
</script>

<div class="logo-editor">
	<div class="logo-preview-row">
		<span class="logo-preview" aria-label={i18n(I18nKey.cfgEdLogoPreviewAria)}>
			{#if !isImage}
				<Icon icon={value.value || DEFAULT_LOGO_ICON} />
			{:else if previewUrl && !imageFailed}
				<img
					src={previewUrl}
					alt={value.alt || "Logo"}
					onerror={() => (imageFailed = true)}
				/>
			{:else}
				<Icon icon="material-symbols:broken-image" />
			{/if}
		</span>
		<div class="logo-preview-meta">
			<span class="logo-kind" class:warn={kind === "default"}>
				{i18n(KIND_LABEL_KEY[kind])}
			</span>
			<span class="logo-preview-hint">
				{#if unrecognized}
					{i18n(I18nKey.cfgEdLogoUnrecognized)}
				{:else if kind === "icon"}
					{i18n(I18nKey.cfgEdLogoIconHint)}
				{:else if isImage}
					{i18n(I18nKey.cfgEdLogoImageHint)}
				{:else}
					{i18n(I18nKey.cfgEdLogoUnsetHint)}
				{/if}
			</span>
		</div>
		<div class="logo-actions">
			<button
				type="button"
				class="ui-btn ui-btn-soft"
				onclick={() => (pickerOpen = true)}
			>
				<Icon icon="material-symbols:image-search" />
				{i18n(I18nKey.cfgEdChangeImage)}
			</button>
			{#if value.value}
				<button
					type="button"
					class="ui-btn ui-btn-ghost"
					onclick={restoreDefault}
				>
					{i18n(I18nKey.cfgEdLogoRestoreDefault)}
				</button>
			{/if}
		</div>
	</div>

	{#if isImage}
		<div class="logo-alt-row">
			<span class="logo-alt-label">{i18n(I18nKey.cfgEdLogoAltLabel)}</span>
			<input
				class="ui-input"
				type="text"
				value={value.alt ?? ""}
				placeholder={i18n(I18nKey.cfgEdLogoAltPlaceholder)}
				aria-label={i18n(I18nKey.cfgEdLogoAltAria)}
				oninput={onAltInput}
			/>
		</div>
	{/if}

	<details class="logo-advanced">
		<summary>{i18n(I18nKey.cfgEdLogoAdvanced)}</summary>
		<div class="logo-advanced-body">
			<p class="logo-advanced-hint">
				{i18n(I18nKey.cfgEdLogoAdvancedHint)}
			</p>
			{#if kind === "remote"}
				<p class="logo-advanced-hint">
					{i18n(I18nKey.cfgEdLogoRemoteLegacy)}
				</p>
			{/if}
			<input
				class="ui-input"
				type="text"
				bind:this={iconEl}
				value={iconInput}
				placeholder={i18n(I18nKey.cfgEdLogoAdvancedPlaceholder)}
				aria-label={i18n(I18nKey.cfgEdLogoAdvancedAria)}
				aria-invalid={iconError}
				spellcheck="false"
				autocapitalize="off"
				oninput={onIconInput}
				onblur={onIconBlur}
			/>
			{#if iconError}
				<p class="logo-advanced-error" role="alert">
					{i18n(I18nKey.cfgEdLogoIconInvalid)}
				</p>
			{/if}
		</div>
	</details>
</div>

<AssetPicker
	open={pickerOpen}
	title={i18n(I18nKey.cfgEdLogoPickerTitle)}
	roots={["assets"]}
	allowExternal={false}
	initialDir="images"
	onClose={() => (pickerOpen = false)}
	onPick={onPick}
/>

<style>
	.logo-editor {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		width: 100%;
		min-width: 0;
	}

	.logo-preview-row {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.75rem;
		padding: 0.75rem;
		border-radius: 0.75rem;
		background: var(--admin-panel-surface);
	}

	.logo-preview {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: 3rem;
		height: 3rem;
		padding: 0.5rem;
		border-radius: 0.5rem;
		background: var(--card-bg);
		box-shadow: inset 0 0 0 1px var(--line-divider);
		color: var(--content-meta);
		overflow: hidden;
		font-size: 1.5rem;
	}

	.logo-preview img {
		max-width: 100%;
		max-height: 100%;
		object-fit: contain;
	}

	.logo-preview-meta {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		flex: 1;
		min-width: 10rem;
	}

	.logo-kind {
		align-self: flex-start;
		display: inline-flex;
		align-items: center;
		height: 1.25rem;
		padding: 0 0.5rem;
		border-radius: 999px;
		background: color-mix(in oklab, var(--primary) 14%, transparent);
		color: var(--primary);
		font-size: 0.6875rem;
		font-weight: 600;
	}

	.logo-kind.warn {
		background: color-mix(in oklab, var(--warning, #d97706) 14%, transparent);
		color: var(--warning, #d97706);
	}

	.logo-preview-hint {
		font-size: 0.6875rem;
		line-height: 1.4;
		color: var(--content-meta);
	}

	.logo-actions {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		flex: none;
	}

	.logo-alt-row {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.logo-alt-label {
		font-size: 0.75rem;
		color: var(--content-meta);
	}

	.logo-advanced {
		border-radius: 0.625rem;
		background: var(--admin-panel-surface);
		padding: 0.5rem 0.75rem;
	}

	.logo-advanced summary {
		font-size: 0.75rem;
		color: var(--content-meta);
		cursor: pointer;
	}

	.logo-advanced-body {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		margin-top: 0.5rem;
	}

	/* 补回被组件 display:flex 覆盖的原生 details 收起行为 */
	.logo-advanced:not([open]) > .logo-advanced-body {
		display: none;
	}

	.logo-advanced-hint {
		margin: 0;
		font-size: 0.6875rem;
		line-height: 1.5;
		color: var(--content-meta);
	}

	.logo-advanced-error {
		margin: 0;
		font-size: 0.6875rem;
		line-height: 1.5;
		color: var(--destructive, #d33);
	}

	@media (max-width: 640px) {
		.logo-actions {
			width: 100%;
			justify-content: flex-start;
		}
	}
</style>
