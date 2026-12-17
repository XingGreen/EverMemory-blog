<script lang="ts">
// 通用 JSON 可视表单编辑器（分组 + 可视化控件版）：
// 递归渲染传入的配置对象（$state 引用），所有编辑直接写回该对象。
// 顶层字段按 settingsSchema 的分组声明拆成若干 section；
// 布尔 → 开关，有界数字 → 拖拽条，枚举 → 分段选择 / 下拉，其余才是输入框。
type JsonValue =
	| string
	| number
	| boolean
	| null
	| JsonValue[]
	| { [k: string]: JsonValue };

import Icon from "@/components/common/Icon.svelte";
import { configFieldLabel } from "@/config/configFieldLabels";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import {
	ENUM_LABELS,
	SETTINGS_SECTIONS,
	hintFor,
	optionsFor,
	rangeFor,
	type RangeSpec,
} from "./settingsSchema";

let {
	data,
	fileKey = "",
}: {
	data: Record<string, JsonValue>;
	fileKey?: string;
} = $props();

const HUE_PRESETS = [20, 95, 150, 200, 270, 335] as const;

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
		arr.push("" as JsonValue);
	} else if (typeof template === "number") {
		arr.push(0 as JsonValue);
	} else if (typeof template === "boolean") {
		arr.push(false as JsonValue);
	} else {
		arr.push(null as JsonValue);
	}
}

function clamp(value: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, value));
}

function formatNumber(value: number): string {
	if (Number.isInteger(value)) return String(value);
	return value.toFixed(2).replace(/\.?0+$/, "");
}

// 当前值可能落在预设范围之外（历史配置/手改源码），此时把轨道临时扩展到包含当前值，
// 避免滑块显示被夹到端点而看不出真实值。
function rangeBounds(spec: RangeSpec, value: number) {
	const min = Math.min(spec.min, value);
	const max = Math.max(spec.max, value);
	const pct = max === min ? 0 : ((value - min) / (max - min)) * 100;
	return { min, max, pct: `${clamp(pct, 0, 100)}%` };
}

function optionLabel(option: string): string {
	const key = ENUM_LABELS[option];
	return key ? i18n(key) : option;
}

function itemLabel(item: JsonValue, index: number): string {
	if (isObject(item)) {
		for (const key of ["name", "title", "id"]) {
			const v = item[key];
			if (typeof v === "string" && v.trim()) return v;
		}
	}
	return `#${index + 1}`;
}

// ── 分组 ────────────────────────────────────────────────────────────────────
type ResolvedSection = {
	id: string;
	title: string;
	/** 分组说明（显示在标题下方） */
	hint: string;
	keys: string[];
	/** 单字段成组（标题即该字段名）：对象直接展开，避免标题重复出现两次 */
	flatten: boolean;
};

const sections = $derived.by<ResolvedSection[]>(() => {
	const keys = Object.keys(data);
	const specs = SETTINGS_SECTIONS[fileKey];
	if (!specs) {
		return [{ id: "all", title: "", hint: "", keys, flatten: false }];
	}
	const seen = new Set<string>();
	const out: ResolvedSection[] = [];
	for (const spec of specs) {
		const present = spec.keys.filter((key) => key in data && !seen.has(key));
		if (!present.length) continue;
		for (const key of present) seen.add(key);
		const title =
			spec.title ??
			(spec.titleField
				? configFieldLabel(spec.titleField)
				: spec.titleKey
					? i18n(spec.titleKey)
					: "");
		// 单字段成组（flatten）不会渲染字段行，字段级解释上提到分组标题下
		const hintKey =
			spec.hintKey ??
			(spec.titleField ? hintFor(fileKey, spec.titleField) : undefined);
		out.push({
			id: spec.id,
			title,
			hint: hintKey ? i18n(hintKey) : "",
			keys: present,
			flatten:
				present.length === 1 &&
				!!spec.titleField &&
				spec.titleField === present[0],
		});
	}
	const rest = keys.filter((key) => !seen.has(key));
	if (rest.length) {
		out.push({
			id: "__other",
			title: i18n(I18nKey.configSecOther),
			hint: "",
			keys: rest,
			flatten: false,
		});
	}
	return out;
});
</script>

{#snippet renderSwitch(value: boolean, onUpdate: (v: JsonValue) => void, label: string)}
	<button
		type="button"
		class="switch"
		class:on={value}
		role="switch"
		aria-checked={value}
		aria-label={label}
		onclick={() => onUpdate(!value)}
	>
		<span class="switch-knob"></span>
	</button>
{/snippet}

{#snippet renderRange(value: number, onUpdate: (v: JsonValue) => void, spec: RangeSpec, label: string)}
	{@const bounds = rangeBounds(spec, value)}
	{#if spec.hue}
		{@const current = clamp(value, 0, 360)}
		<div class="hue-field">
			<div class="hue-top">
				<span
					class="hue-chip"
					style:background={`oklch(0.68 0.16 ${current})`}
				></span>
				<output class="range-value">{Math.round(value)}{spec.unit ?? ""}</output>
			</div>
			<input
				class="range hue-range"
				type="range"
				min={bounds.min}
				max={bounds.max}
				step={spec.step ?? 1}
				value={value}
				aria-label={label}
				style:--hue={`${current}`}
				oninput={(e) => onUpdate(Number(e.currentTarget.value))}
			/>
			<div class="hue-presets">
				{#each HUE_PRESETS as preset (preset)}
					<button
						type="button"
						class="hue-preset"
						class:active={Math.round(value) === preset}
						style:background={`oklch(0.68 0.16 ${preset})`}
						aria-label={`${preset}°`}
						aria-pressed={Math.round(value) === preset}
						onclick={() => onUpdate(preset)}
					></button>
				{/each}
			</div>
		</div>
	{:else}
		<div class="range-field">
			<input
				class="range"
				type="range"
				min={bounds.min}
				max={bounds.max}
				step={spec.step ?? 1}
				value={value}
				aria-label={label}
				style:--pct={bounds.pct}
				oninput={(e) => onUpdate(Number(e.currentTarget.value))}
			/>
			<output class="range-value">{formatNumber(value)}{spec.unit ?? ""}</output>
		</div>
	{/if}
{/snippet}

{#snippet renderSegmented(value: string, onUpdate: (v: JsonValue) => void, options: readonly string[], label: string)}
	<div class="segmented" role="group" aria-label={label}>
		{#each options as opt (opt)}
			<button
				type="button"
				class:active={opt === value}
				aria-pressed={opt === value}
				onclick={() => onUpdate(opt)}
			>
				{optionLabel(opt)}
			</button>
		{/each}
	</div>
{/snippet}

{#snippet renderScalar(value: JsonValue, onUpdate: (v: JsonValue) => void, path: string, label: string)}
	{#if typeof value === "boolean"}
		{@render renderSwitch(value, onUpdate, label)}
	{:else if typeof value === "number"}
		{@const spec = rangeFor(fileKey, path)}
		{#if spec}
			{@render renderRange(value, onUpdate, spec, label)}
		{:else}
			<input
				class="ui-input num-input"
				type="number"
				value={value}
				aria-label={label}
				oninput={(e) => {
					const v = e.currentTarget.value;
					onUpdate(v === "" ? 0 : Number(v));
				}}
			/>
		{/if}
	{:else if typeof value === "string"}
		{@const rawOptions = optionsFor(fileKey, path)}
		{#if rawOptions && rawOptions.length > 0}
			{@const options = rawOptions.includes(value) ? rawOptions : [value, ...rawOptions]}
			{#if options.length <= 4}
				{@render renderSegmented(value, onUpdate, options, label)}
			{:else}
				<select
					class="ui-select"
					value={value}
					aria-label={label}
					onchange={(e) => onUpdate(e.currentTarget.value)}
				>
					{#each options as opt (opt)}
						<option value={opt}>{optionLabel(opt)}</option>
					{/each}
				</select>
			{/if}
		{:else if value.length > 60 || value.includes("\n")}
			<textarea
				class="ui-input"
				rows={Math.min(6, Math.max(2, Math.ceil(value.length / 60)))}
				value={value}
				aria-label={label}
				oninput={(e) => onUpdate(e.currentTarget.value)}
			></textarea>
		{:else}
			<input
				class="ui-input"
				type="text"
				value={value}
				aria-label={label}
				oninput={(e) => onUpdate(e.currentTarget.value)}
			/>
		{/if}
	{:else}
		<span class="null-value">{i18n(I18nKey.configNullValue)}</span>
	{/if}
{/snippet}

{#snippet renderArray(arr: JsonValue[], depth: number, path: string[], label: string)}
	<div class="array-block">
		{#each arr as item, i (i)}
			{#if isObject(item)}
				<div class="array-card">
					<div class="array-card-head">
						<span class="array-card-title">{itemLabel(item, i)}</span>
						<button
							class="icon-btn remove-btn"
							type="button"
							title={i18n(I18nKey.configDeleteItem)}
							aria-label={i18n(I18nKey.configDeleteItem)}
							onclick={() => removeItem(arr, i)}
						>
							<Icon icon="material-symbols:close-rounded" />
						</button>
					</div>
					{@render renderObject(item, depth + 1, path)}
				</div>
			{:else if Array.isArray(item)}
				<div class="array-card">
					<div class="array-card-head">
						<span class="array-card-title">{`#${i + 1}`}</span>
						<button
							class="icon-btn remove-btn"
							type="button"
							title={i18n(I18nKey.configDeleteItem)}
							aria-label={i18n(I18nKey.configDeleteItem)}
							onclick={() => removeItem(arr, i)}
						>
							<Icon icon="material-symbols:close-rounded" />
						</button>
					</div>
					{@render renderArray(item as JsonValue[], depth + 1, path, label)}
				</div>
			{:else}
				<!-- 纯标量列表（如关键词）：输入框 + 删除按钮一行排列 -->
				<div class="scalar-item">
					{@render renderScalar(item, (nv) => (arr[i] = nv), path.join("."), label)}
					<button
						class="icon-btn remove-btn"
						type="button"
						title={i18n(I18nKey.configDeleteItem)}
						aria-label={i18n(I18nKey.configDeleteItem)}
						onclick={() => removeItem(arr, i)}
					>
						<Icon icon="material-symbols:close-rounded" />
					</button>
				</div>
			{/if}
		{/each}
		<button class="add-btn" type="button" onclick={() => addItem(arr)}>
			<Icon icon="material-symbols:add-rounded" />
			{i18n(I18nKey.configAdd)}
		</button>
	</div>
{/snippet}

{#snippet renderEntry(obj: Record<string, JsonValue>, key: string, depth: number, path: string[])}
	{@const v = obj[key]}
	{@const keyPath = [...path, key]}
	{@const pathStr = keyPath.join(".")}
	{@const label = configFieldLabel(key)}
	{@const hintKey = hintFor(fileKey, pathStr)}
	{@const hint = hintKey ? i18n(hintKey) : ""}
	{#if isObject(v)}
		<div class="subgroup">
			<div class="subgroup-title" title={key}>{label}</div>
			{#if hint}<p class="subgroup-hint">{hint}</p>{/if}
			<div class="subgroup-body">{@render renderObject(v, depth + 1, keyPath)}</div>
		</div>
	{:else if Array.isArray(v)}
		{#if v.every((item) => !isObject(item) && !Array.isArray(item))}
			<div class="field-row stack" data-config-path={pathStr}>
				<div class="field-label" title={key}>
					<span class="field-label-text">{label}</span>
					{#if hint}<span class="field-hint">{hint}</span>{/if}
				</div>
				<div class="field-control">
					{@render renderArray(v as JsonValue[], depth + 1, keyPath, label)}
				</div>
			</div>
		{:else}
			<div class="subgroup">
				<div class="subgroup-title" title={key}>{label}</div>
				{#if hint}<p class="subgroup-hint">{hint}</p>{/if}
				<div class="subgroup-body">
					{@render renderArray(v as JsonValue[], depth + 1, keyPath, label)}
				</div>
			</div>
		{/if}
	{:else}
		{@const wide = typeof v === "string" && (v.length > 60 || v.includes("\n"))}
		<div class="field-row" class:stack={wide} data-config-path={pathStr}>
			<div class="field-label" title={key}>
				<span class="field-label-text">{label}</span>
				{#if hint}<span class="field-hint">{hint}</span>{/if}
			</div>
			<div class="field-control">
				{@render renderScalar(v, (nv) => setValue(obj, key, nv), pathStr, label)}
			</div>
		</div>
	{/if}
{/snippet}

{#snippet renderObject(obj: Record<string, JsonValue>, depth: number, path: string[])}
	<div class="obj-fields">
		{#each Object.keys(obj) as key (key)}
			{@render renderEntry(obj, key, depth, path)}
		{/each}
	</div>
{/snippet}

<div class="config-root">
	{#each sections as section (section.id)}
		<section class="section">
			{#if section.title}
				<header class="section-head">
					<h3 class="section-title">{section.title}</h3>
					{#if section.hint}
						<p class="section-hint">{section.hint}</p>
					{/if}
				</header>
			{/if}
			<div class="section-body">
				{#each section.keys as key (key)}
					{#if section.flatten && isObject(data[key])}
						{@render renderObject(data[key] as Record<string, JsonValue>, 0, [key])}
					{:else if section.flatten && Array.isArray(data[key])}
						{@render renderArray(data[key] as JsonValue[], 0, [key], section.title)}
					{:else}
						{@render renderEntry(data, key, 0, [])}
					{/if}
				{/each}
			</div>
		</section>
	{/each}
</div>

<style>
	.config-root {
		display: flex;
		flex-direction: column;
		gap: 0.875rem;
	}

	/* ── 分组 section：单层细描边 + 轻底色，不再嵌套多层卡片 ── */
	.section {
		border: 1px solid var(--line-divider);
		border-radius: var(--radius-large);
		background: color-mix(in oklab, var(--card-bg) 55%, transparent);
		min-width: 0;
	}

	.section-head {
		padding: 0.75rem 1rem 0.375rem;
	}

	.section-title {
		margin: 0;
		font-size: 0.8125rem;
		font-weight: 600;
		color: var(--deep-text);
		letter-spacing: 0.01em;
	}

	.section-hint {
		margin: 0.25rem 0 0;
		font-size: 0.75rem;
		line-height: 1.5;
		color: var(--content-meta);
	}

	.section-body {
		display: flex;
		flex-direction: column;
		padding: 0 1rem 0.5rem;
	}

	.obj-fields {
		display: flex;
		flex-direction: column;
	}

	/* ── 字段行：左标签右控件，窄屏自动折成上下两行 ── */
	.field-row {
		display: grid;
		grid-template-columns: minmax(0, 0.82fr) minmax(0, 1.18fr);
		align-items: center;
		gap: 0.375rem 1rem;
		padding: 0.5625rem 0;
	}

	.field-row + .field-row {
		border-top: 1px solid color-mix(in oklab, var(--line-divider) 55%, transparent);
	}

	.field-row.stack {
		grid-template-columns: minmax(0, 1fr);
		align-items: stretch;
	}

	.field-label {
		display: flex;
		flex-direction: column;
		gap: 0.1875rem;
		min-width: 0;
		font-size: 0.8125rem;
		font-weight: 500;
		color: var(--deep-text);
		text-align: left;
		word-break: break-word;
	}

	.field-hint {
		font-size: 0.6875rem;
		font-weight: 400;
		line-height: 1.45;
		color: var(--content-meta);
	}

	.field-control {
		min-width: 0;
		display: flex;
		align-items: center;
		justify-content: flex-end;
	}

	.field-row.stack .field-control {
		justify-content: stretch;
	}

	.field-control :global(.ui-input) {
		width: 100%;
	}

	.field-control :global(.ui-select) {
		width: 100%;
		min-width: 0;
	}

	.num-input {
		max-width: 9rem;
	}

	/* ── 嵌套对象分组 ── */
	.subgroup {
		padding: 0.5rem 0 0.25rem;
		min-width: 0;
	}

	.subgroup + .subgroup,
	.field-row + .subgroup,
	.subgroup + .field-row {
		border-top: 1px solid color-mix(in oklab, var(--line-divider) 55%, transparent);
	}

	.subgroup-title {
		display: flex;
		align-items: center;
		gap: 0.4375rem;
		padding: 0.25rem 0 0.125rem;
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--content-meta);
		letter-spacing: 0.01em;
	}

	.subgroup-title::before {
		content: "";
		width: 3px;
		height: 0.75rem;
		border-radius: 2px;
		background: color-mix(in oklab, var(--primary) 55%, transparent);
		flex: none;
	}

	.subgroup-hint {
		margin: 0.125rem 0 0.25rem 0.75rem;
		font-size: 0.6875rem;
		line-height: 1.45;
		color: var(--content-meta);
	}

	.subgroup-body {
		margin-left: 0.125rem;
		padding-left: 0.625rem;
		border-left: 1px solid color-mix(in oklab, var(--line-divider) 70%, transparent);
		min-width: 0;
	}

	/* ── 开关 ── */
	.switch {
		position: relative;
		flex: none;
		width: 2.375rem;
		height: 1.375rem;
		padding: 0;
		border: none;
		border-radius: 999px;
		background: color-mix(in oklab, var(--content-meta) 28%, transparent);
		cursor: pointer;
		transition: background 0.2s;
	}

	.switch-knob {
		position: absolute;
		top: 3px;
		left: 3px;
		width: 1rem;
		height: 1rem;
		border-radius: 50%;
		background: #fff;
		box-shadow: 0 1px 2px rgb(0 0 0 / 0.25);
		transition: transform 0.2s;
	}

	.switch.on {
		background: var(--primary);
	}

	.switch.on .switch-knob {
		transform: translateX(1rem);
	}

	.switch:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}

	/* ── 拖拽条 ── */
	.range-field {
		display: flex;
		align-items: center;
		gap: 0.625rem;
		width: 100%;
		min-width: 0;
	}

	.range {
		flex: 1;
		min-width: 0;
		width: 100%;
		height: 4px;
		margin: 0;
		border-radius: 999px;
		appearance: none;
		-webkit-appearance: none;
		outline: none;
		cursor: pointer;
		background: linear-gradient(
			to right,
			var(--primary) 0%,
			var(--primary) var(--pct, 50%),
			color-mix(in oklab, var(--content-meta) 24%, transparent) var(--pct, 50%),
			color-mix(in oklab, var(--content-meta) 24%, transparent) 100%
		);
	}

	.range::-webkit-slider-thumb {
		-webkit-appearance: none;
		appearance: none;
		width: 0.875rem;
		height: 0.875rem;
		border-radius: 50%;
		background: var(--card-bg);
		border: 2px solid var(--primary);
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.2);
		cursor: grab;
		transition: transform 0.15s;
	}

	.range::-webkit-slider-thumb:hover {
		transform: scale(1.12);
	}

	.range::-moz-range-thumb {
		width: 0.875rem;
		height: 0.875rem;
		border-radius: 50%;
		background: var(--card-bg);
		border: 2px solid var(--primary);
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.2);
		cursor: grab;
	}

	.range:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 4px;
	}

	.range-value {
		flex: none;
		min-width: 3rem;
		text-align: right;
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
		color: var(--content-meta);
	}

	/* 色相专用：彩虹轨道 + 跟随色相的滑块 */
	.hue-field {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		width: 100%;
		min-width: 0;
	}

	.hue-top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.hue-chip {
		flex: none;
		width: 1.25rem;
		height: 1.25rem;
		border-radius: 0.375rem;
		box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.12);
	}

	.hue-top .range-value {
		margin-left: auto;
	}

	.hue-range {
		background: linear-gradient(
			to right,
			oklch(0.68 0.16 0),
			oklch(0.68 0.16 60),
			oklch(0.68 0.16 120),
			oklch(0.68 0.16 180),
			oklch(0.68 0.16 240),
			oklch(0.68 0.16 300),
			oklch(0.68 0.16 360)
		);
	}

	.hue-range::-webkit-slider-thumb {
		background: oklch(0.68 0.16 var(--hue, 270));
		border: 2px solid #fff;
		box-shadow:
			0 0 0 1px rgb(0 0 0 / 0.18),
			0 1px 4px rgb(0 0 0 / 0.25);
	}

	.hue-range::-moz-range-thumb {
		background: oklch(0.68 0.16 var(--hue, 270));
		border: 2px solid #fff;
		box-shadow:
			0 0 0 1px rgb(0 0 0 / 0.18),
			0 1px 4px rgb(0 0 0 / 0.25);
	}

	.hue-presets {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4375rem;
	}

	.hue-preset {
		width: 1.125rem;
		height: 1.125rem;
		padding: 0;
		border: 2px solid transparent;
		border-radius: 50%;
		cursor: pointer;
		transition: transform 0.15s;
	}

	.hue-preset:hover {
		transform: scale(1.12);
	}

	.hue-preset.active {
		border-color: var(--card-bg);
		box-shadow: 0 0 0 2px var(--primary);
	}

	.hue-preset:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}

	/* ── 分段选择 ── */
	.segmented {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 2px;
		max-width: 100%;
		padding: 2px;
		border-radius: 0.625rem;
		background: var(--btn-regular-bg);
	}

	.segmented button {
		padding: 0.3125rem 0.625rem;
		border: none;
		border-radius: 0.5rem;
		background: transparent;
		color: var(--content-meta);
		font-family: inherit;
		font-size: 0.75rem;
		font-weight: 500;
		white-space: nowrap;
		cursor: pointer;
		transition:
			background 0.15s,
			color 0.15s;
	}

	.segmented button:hover {
		color: var(--deep-text);
	}

	.segmented button.active {
		background: var(--card-bg);
		color: var(--deep-text);
		font-weight: 600;
		box-shadow: 0 1px 2px rgb(0 0 0 / 0.08);
	}

	.segmented button:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 1px;
	}

	.null-value {
		font-size: 0.8125rem;
		color: var(--content-meta);
	}

	/* ── 数组 ── */
	.array-block {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		width: 100%;
		min-width: 0;
	}

	.array-card {
		padding: 0.5rem 0.75rem 0.625rem;
		border: 1px solid color-mix(in oklab, var(--line-divider) 80%, transparent);
		border-radius: 0.625rem;
		background: color-mix(in oklab, var(--card-bg) 45%, transparent);
		min-width: 0;
	}

	.array-card-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		margin-bottom: 0.125rem;
	}

	.array-card-title {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--content-meta);
	}

	.scalar-item {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		width: 100%;
		min-width: 0;
	}

	.scalar-item :global(.ui-input) {
		flex: 1;
		min-width: 0;
	}

	.icon-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: 1.5rem;
		height: 1.5rem;
		padding: 0;
		border: 1px solid transparent;
		border-radius: 0.5rem;
		background: var(--btn-regular-bg);
		color: var(--content-meta);
		font-size: 0.875rem;
		opacity: 0.65;
		cursor: pointer;
		transition:
			opacity 0.2s,
			color 0.2s,
			background 0.2s;
	}

	.icon-btn:hover {
		opacity: 1;
		color: var(--destructive);
	}

	.add-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		width: fit-content;
		padding: 0.3125rem 0.75rem;
		border: none;
		border-radius: 999px;
		background: color-mix(in oklab, var(--primary) 10%, transparent);
		color: var(--primary);
		font-family: inherit;
		font-size: 0.75rem;
		font-weight: 600;
		cursor: pointer;
		transition: background 0.2s;
	}

	.add-btn:hover {
		background: color-mix(in oklab, var(--primary) 18%, transparent);
	}

	.add-btn:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}

	@media (max-width: 640px) {
		.field-row {
			grid-template-columns: minmax(0, 1fr);
			align-items: stretch;
			gap: 0.375rem;
		}

		.field-control {
			justify-content: flex-start;
		}

		.segmented {
			width: 100%;
		}
	}
</style>
