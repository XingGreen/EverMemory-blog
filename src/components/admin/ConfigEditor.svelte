<script lang="ts">
// 通用 JSON 可视表单编辑器：
// 递归渲染传入的配置对象（$state 引用），所有编辑直接写回该对象，
// 支持对象分组、数组增删、布尔开关、数字/文本输入。
type JsonValue =
	| string
	| number
	| boolean
	| null
	| JsonValue[]
	| { [k: string]: JsonValue };

import { configFieldLabel } from "@/config/configFieldLabels";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";

let {
	data,
	fileKey = "",
	focusRequest = null,
}: {
	data: Record<string, JsonValue>;
	fileKey?: string;
	/**
	 * A request to reveal one field, created by the settings preview.
	 * Object identity is the trigger: the same path can be requested twice.
	 */
	focusRequest?: { path: string } | null;
} = $props();

// 需要以下拉菜单切换的枚举字段（路径 = 从当前配置对象根开始的键路径）
// navbar 配置单独编辑时根即导航栏本身，故同时收录前缀（navbar.x）与裸键（x）两种路径
const SELECT_OPTIONS: Record<string, readonly string[]> = {
	// 站点配置（site）
	"themeColor.defaultMode": ["light", "dark", "system"],
	"postListLayout.defaultMode": ["list", "grid"],
	"postListLayout.mobileDefaultMode": ["list", "grid"],
	"post.rehypeCallouts.theme": [
		"github",
		"obsidian",
		"vitepress",
		"docusaurus",
	],
	"bangumi.mode": ["static", "dynamic"],
	// 站点配置里的音乐区块与音乐播放器配置（musicConfig）同名键取值不同，需分开
	"site.music.mode": ["static", "dynamic"],
	"imageOptimization.formats": ["avif", "webp", "both"],
	// 后台外观（admin）：策略 / 动画效果 / 背景图来源都是枚举，必须给下拉而不是自由文本
	"admin.appearanceStrategy": ["inherit", "custom"],
	"admin.pageTransition.effect": ["slide-fade", "fade", "slide", "zoom"],
	"admin.background.source": ["inherit", "custom"],
	// 导航栏（navbar，含单独编辑时的裸键回退）
	"navbar.menuAlign": ["left", "center"],
	"navbar.mode": ["attached", "detached"],
	"navbar.logo.type": ["icon", "image", "url"],
	menuAlign: ["left", "center"],
	mode: ["attached", "detached"],
	"logo.type": ["icon", "image", "url"],
	// 背景壁纸（wallpaper）
	"wallpaper.mode": ["banner", "fullscreen", "overlay", "none"],
	// 音乐播放器（music）
	"music.mode": ["meting", "local"],
	"music.playMode": ["list", "one", "random"],
};

function isObject(v: JsonValue | undefined): v is Record<string, JsonValue> {
	return !!v && typeof v === "object" && !Array.isArray(v);
}

function setValue(
	obj: Record<string, JsonValue>,
	key: string,
	value: JsonValue,
) {
	obj[key] = value;
}

function removeItem(arr: JsonValue[], idx: number) {
	arr.splice(idx, 1);
}

// 新增数组项：以首项为模板（对象/数组用克隆，标量用同类型默认值）
function addItem(arr: JsonValue[]) {
	const template = arr[0];
	if (isObject(template)) {
		const copy: Record<string, JsonValue> = {};
		for (const k of Object.keys(template)) copy[k] = template[k];
		arr.push(copy as JsonValue);
	} else if (Array.isArray(template)) {
		arr.push([...(template as JsonValue[])] as JsonValue);
	} else if (typeof template === "string") {
		// 字符串列表（如关键词）：新增一个空输入框
		arr.push("" as JsonValue);
	} else if (typeof template === "number") {
		arr.push(0 as JsonValue);
	} else if (typeof template === "boolean") {
		arr.push(false as JsonValue);
	} else {
		arr.push(null as JsonValue);
	}
}

// ── Reveal a field requested from the preview ───────────────────────────────
let root = $state<HTMLDivElement | null>(null);
// Requests are one-shot: once a row was found and revealed it is not retried,
// otherwise every keystroke (the config object is mutated in place) would
// scroll the page back to the field.
let handled: { path: string } | null = null;
let flashTimer: ReturnType<typeof setTimeout> | undefined;

function rowFor(path: string): HTMLElement | null {
	if (!root) return null;
	for (const el of root.querySelectorAll<HTMLElement>("[data-config-path]")) {
		if (el.dataset.configPath === path) return el;
	}
	return null;
}

$effect(() => {
	const req = focusRequest;
	// Dependency on `data`: a request can arrive before the payload is loaded
	// (cross-file jump), so retry when the payload reference changes.
	void data;
	if (!req || handled === req) return;
	const row = rowFor(req.path);
	if (!row) return;
	handled = req;
	const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	row.scrollIntoView({
		block: "center",
		behavior: reduce ? "auto" : "smooth",
	});
	// Keyboard users should land on the control itself, not just near it.
	row
		.querySelector<HTMLElement>("input, select, textarea, button")
		?.focus({ preventScroll: true });
	row.classList.add("is-picked");
	clearTimeout(flashTimer);
	flashTimer = setTimeout(() => row.classList.remove("is-picked"), 1600);
});
</script>

{#snippet renderScalar(value: JsonValue, onUpdate: (v: JsonValue) => void, options?: readonly string[])}
	{#if typeof value === "boolean"}
		<button
			class="toggle"
			class:on={value}
			type="button"
			onclick={() => onUpdate(!value)}
			aria-pressed={value}
		>
			<span class="toggle-dot"></span>
			{value ? i18n(I18nKey.configOn) : i18n(I18nKey.configOff)}
		</button>
	{:else if typeof value === "number"}
		<input
			class="ui-input"
			type="number"
			value={value}
			oninput={(e) => {
				const v = e.currentTarget.value;
				onUpdate(v === "" ? 0 : Number(v));
			}}
		/>
	{:else if typeof value === "string" && options && options.length > 0}
		<select
			class="ui-select"
			value={value}
			onchange={(e) => onUpdate(e.currentTarget.value)}
		>
			{#if !options.includes(value)}
				<option value={value} selected>{value}</option>
			{/if}
			{#each options as opt (opt)}
				<option value={opt}>{opt}</option>
			{/each}
		</select>
	{:else if typeof value === "string"}
		{#if value.length > 60 || value.includes("\n")}
			<textarea
				class="ui-input"
				rows={Math.min(6, Math.max(2, Math.ceil(value.length / 60)))}
				value={value}
				oninput={(e) => onUpdate(e.currentTarget.value)}
			></textarea>
		{:else}
			<input
				class="ui-input"
				type="text"
				value={value}
				oninput={(e) => onUpdate(e.currentTarget.value)}
			/>
		{/if}
	{:else}
		<span class="null-value">{i18n(I18nKey.configNullValue)}</span>
	{/if}
{/snippet}

{#snippet renderArray(arr: JsonValue[], depth: number, path: string[])}
	<div class="array-block">
		{#each arr as item, i (i)}
			{#if isObject(item) || Array.isArray(item)}
				<div class="array-item">
					{#if isObject(item)}
						{@render renderObject(item, depth + 1, path)}
					{:else}
						{@render renderArray(item as JsonValue[], depth + 1, path)}
					{/if}
					<button
						class="icon-btn remove-btn"
						type="button"
						title={i18n(I18nKey.configDeleteItem)}
						onclick={() => removeItem(arr, i)}
					>✕</button>
				</div>
			{:else}
				<!-- 纯标量列表（如关键词）：直接 输入框 + 删除按钮，不加虚线框 -->
				<div class="scalar-item">
					{@render renderScalar(item, (nv) => (arr[i] = nv))}
					<button
						class="icon-btn remove-btn"
						type="button"
						title={i18n(I18nKey.configDeleteItem)}
						onclick={() => removeItem(arr, i)}
					>✕</button>
				</div>
			{/if}
		{/each}
		<button class="add-btn" type="button" onclick={() => addItem(arr)}>{i18n(I18nKey.configAdd)}</button>
	</div>
{/snippet}

{#snippet renderObject(obj: Record<string, JsonValue>, depth: number, path: string[])}
	<div class="obj-fields">
		{#each Object.keys(obj) as key (key)}
			{@const v = obj[key]}
			{@const keyPath = [...path, key]}
			{#if isObject(v)}
				<div class="group-card">
					<div class="group-title" title={key}>{configFieldLabel(key)}</div>
					<div class="group-body">{@render renderObject(v, depth + 1, keyPath)}</div>
				</div>
			{:else if Array.isArray(v)}
				{#if v.every((item) => !isObject(item) && !Array.isArray(item))}
					<!-- 纯标量数组（如关键词）：直接以字段呈现，不包外层分组框 -->
					<div class="field-row" data-config-path={keyPath.join(".")}>
						<div class="field-label" title={key}>{configFieldLabel(key)}</div>
						<div class="field-control">
							{@render renderArray(v as JsonValue[], depth + 1, keyPath)}
						</div>
					</div>
				{:else}
					<div class="group-card">
						<div class="group-title" title={key}>{configFieldLabel(key)}</div>
						<div class="group-body">{@render renderArray(v as JsonValue[], depth + 1, keyPath)}</div>
					</div>
				{/if}
			{:else}
				{@const options = (fileKey ? SELECT_OPTIONS[`${fileKey}.${keyPath.join(".")}`] : undefined) ?? SELECT_OPTIONS[keyPath.join(".")]}
				<div class="field-row" data-config-path={keyPath.join(".")}>
					<div class="field-label" title={key}>{configFieldLabel(key)}</div>
					<div class="field-control">
						{@render renderScalar(v, (nv) => setValue(obj, key, nv), options)}
					</div>
				</div>
			{/if}
		{/each}
	</div>
{/snippet}

<div class="config-root" bind:this={root}>
	{@render renderObject(data, 0, [])}
</div>

<style>
	/* 定位用的锚点容器：本身不参与排版，只给「定位字段」提供查询范围 */
	.config-root {
		display: contents;
	}
	.obj-fields {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.field-row {
		display: flex;
		flex-direction: column;
		align-items: stretch;
		gap: 0.25rem;
		padding: 0.375rem 0;
	}

	/* 预览点击定位后的短暂高亮：只用 box-shadow / background，
	   不改盒模型尺寸，避免高亮时整页抖动。
	   `:global` 是必需的：`is-picked` 由脚本在运行时加，Svelte 会把
	   模板里没出现过的类名当成未使用样式裁掉。 */
	.field-row:global(.is-picked) {
		border-radius: 8px;
		animation: field-pick 1.6s ease-out;
	}

	@keyframes field-pick {
		0%,
		55% {
			box-shadow: 0 0 0 2px color-mix(in oklab, var(--primary) 55%, transparent);
			background: color-mix(in oklab, var(--primary) 10%, transparent);
		}
		100% {
			box-shadow: 0 0 0 2px transparent;
			background: transparent;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.field-row:global(.is-picked) {
			animation: none;
			box-shadow: 0 0 0 2px color-mix(in oklab, var(--primary) 55%, transparent);
			background: color-mix(in oklab, var(--primary) 10%, transparent);
		}
	}

	.field-label {
		display: block;
		font-size: 0.8125rem;
		color: var(--deep-text);
		font-weight: 500;
		text-align: left;
		word-break: break-word;
	}

	.field-control {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}

	/* 布尔开关 */
	/* 布尔开关：无边框胶囊，开启时用主色浅底 + 主色文字 */
	.toggle {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		width: fit-content;
		padding: 0.375rem 0.875rem;
		font-size: 0.8125rem;
		font-weight: 500;
		font-family: inherit;
		border: 1px solid transparent;
		border-radius: 999px;
		background: var(--btn-regular-bg);
		color: var(--content-meta);
		cursor: pointer;
		transition: background 0.2s, color 0.2s;
	}

	.toggle-dot {
		width: 0.5rem;
		height: 0.5rem;
		border-radius: 50%;
		background: var(--content-meta);
		transition: background 0.2s;
	}

	.toggle.on {
		background: color-mix(in oklab, var(--primary) 14%, transparent);
		border-color: transparent;
		color: var(--primary);
	}

	.toggle.on .toggle-dot {
		background: var(--primary);
	}

	.null-value {
		font-size: 0.8125rem;
		color: var(--content-meta);
		padding-top: 0.5rem;
	}

	/* 嵌套分组：去掉实线边框，用比外层卡片略深/浅的底色区分层级 */
	.group-card {
		border: 1px solid transparent;
		border-radius: var(--radius-large);
		padding: 1rem 1.25rem 1.25rem;
		width: 100%;
		box-sizing: border-box;
		background: color-mix(in oklab, var(--card-bg) 55%, transparent);
		-webkit-backdrop-filter: blur(8px);
		backdrop-filter: blur(8px);
	}

	/* 组标题：靠字号与灰度区分，不做整行加粗 */
	.group-title {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		font-size: 0.8125rem;
		font-weight: 600;
		color: var(--btn-content);
		margin-bottom: 0.75rem;
		letter-spacing: 0.01em;
	}

	.group-body {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		/* 组内内容向右缩进，便于区分组名与内部配置项 */
		padding-left: 0.875rem;
	}

	/* 数组 */
	.array-block {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		width: 100%;
	}

	.array-item {
		position: relative;
		border: 1px solid transparent;
		border-radius: var(--radius-xl);
		padding: 0.75rem 2.25rem 0.75rem 0.875rem;
		background: color-mix(in oklab, var(--card-bg) 45%, transparent);
	}

	/* 纯标量列表项：不加虚线框，输入框 + 删除按钮一行排列 */
	.scalar-item {
		display: flex;
		align-items: flex-start;
		gap: 0.5rem;
		width: 100%;
	}

	.scalar-item .ui-input {
		flex: 1;
	}

	.scalar-item .remove-btn {
		/* relative 而非 static：让 ::after 命中区（见 .remove-btn）有定位基准 */
		position: relative;
		margin-top: 0.25rem;
		flex-shrink: 0;
	}

	.remove-btn {
		position: absolute;
		top: 0.5rem;
		right: 0.5rem;
		width: 1.5rem;
		height: 1.5rem;
		font-size: 0.75rem;
	}

	/* 视觉 24px（手机上 1.5rem=21px）太小，伪元素外扩命中区到 45px；
	   命中区落在按钮自身周围，不会和相邻控件重叠 */
	.remove-btn::after {
		content: "";
		position: absolute;
		inset: -12px;
		border-radius: var(--radius-md);
	}

	.icon-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border: 1px solid transparent;
		border-radius: var(--radius-md);
		background: var(--btn-regular-bg);
		color: var(--content-meta);
		opacity: 0.6;
		cursor: pointer;
		transition: opacity 0.2s, color 0.2s, background 0.2s;
		padding: 0;
	}

	.icon-btn:hover {
		opacity: 1;
		color: var(--destructive);
		border-color: transparent;
	}

	.add-btn {
		width: fit-content;
		padding: 0.375rem 0.875rem;
		font-size: 0.8125rem;
		font-weight: 500;
		font-family: inherit;
		border: 1px solid transparent;
		border-radius: var(--radius-xl);
		background: color-mix(in oklab, var(--primary) 8%, transparent);
		color: var(--primary);
		cursor: pointer;
		transition: background 0.2s;
	}

	.add-btn:hover {
		background: color-mix(in oklab, var(--primary) 16%, transparent);
	}
</style>
