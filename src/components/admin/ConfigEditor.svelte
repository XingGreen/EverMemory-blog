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

import { onDestroy, untrack } from "svelte";
import Icon from "@/components/common/Icon.svelte";
import { configFieldLabel } from "@/config/configFieldLabels";
import I18nKey from "@/i18n/i18nKey";
import { i18n, i18nComment } from "@/i18n/translation";
import { isRedundantHint, normalizeConfigPath } from "@/utils/config-comments";
import {
	ENUM_LABELS,
	optionsFor,
	type RangeSpec,
	rangeFor,
	resolveSections,
} from "./settingsSchema";

let {
	data,
	fileKey = "",
	hints = {},
	dirtyPaths = new Set<string>(),
	flashPath = "",
	baseline = null,
}: {
	data: Record<string, JsonValue>;
	fileKey?: string;
	/** 从配置源码注释提取出的字段描述（路径 → 中文原文） */
	hints?: Record<string, string>;
	/** 未保存改动的字段路径（来自设置页 diff，用于行级高亮） */
	dirtyPaths?: Set<string>;
	/** 从脏清单跳转过来时高亮的字段路径 */
	flashPath?: string;
	/** 已保存/加载时的基准对象，用于单字段重置 */
	baseline?: Record<string, unknown> | null;
} = $props();

const HUE_PRESETS = [20, 95, 150, 200, 270, 335] as const;

function isObject(v: JsonValue | undefined): v is Record<string, JsonValue> {
	return !!v && typeof v === "object" && !Array.isArray(v);
}

/** 后台外观的单个选项：只含 source（follow / custom）与 value 两个键 */
function isAppearanceOption(
	v: JsonValue | undefined,
): v is Record<string, JsonValue> {
	if (!isObject(v)) return false;
	const keys = Object.keys(v);
	return (
		keys.every((key) => key === "source" || key === "value") &&
		"source" in v &&
		"value" in v
	);
}

function setValue(
	obj: Record<string, JsonValue>,
	key: string,
	value: JsonValue,
) {
	obj[key] = value;
}

function stripArrayIndex(path: string): string {
	return path.replace(/\.\d+(?=\.|$)/g, "");
}

/** 未保存字段路径同时匹配带数组下标与不带下标的渲染路径 */
const dirtyPathsStripped = $derived.by(() => {
	const set = new Set<string>();
	for (const path of dirtyPaths) set.add(stripArrayIndex(path));
	return set;
});

function isFieldDirty(path: string): boolean {
	return dirtyPaths.has(path) || dirtyPathsStripped.has(stripArrayIndex(path));
}

function isFieldFlash(path: string): boolean {
	if (!flashPath) return false;
	return (
		flashPath === path || stripArrayIndex(flashPath) === stripArrayIndex(path)
	);
}

function cloneJson(value: JsonValue): JsonValue {
	if (value === null || typeof value !== "object") return value;
	return JSON.parse(JSON.stringify(value)) as JsonValue;
}

/** 按点路径取值（数组下标按数字段处理） */
function getAtPath(
	root: unknown,
	segments: string[],
): { found: boolean; value: JsonValue } {
	let current: unknown = root;
	for (const segment of segments) {
		if (Array.isArray(current)) {
			const index = Number(segment);
			if (!Number.isInteger(index) || index < 0 || index >= current.length) {
				return { found: false, value: null };
			}
			current = current[index];
		} else if (
			current !== null &&
			typeof current === "object" &&
			segment in (current as Record<string, unknown>)
		) {
			current = (current as Record<string, unknown>)[segment];
		} else {
			return { found: false, value: null };
		}
	}
	return { found: true, value: current as JsonValue };
}

/** 单字段重置：把该路径的值恢复为已保存基准；新增数组项等基准里不存在的字段不提供重置 */
function canResetField(path: string): boolean {
	if (!baseline) return false;
	return getAtPath(baseline, path.split(".")).found;
}

function resetField(path: string) {
	if (!baseline) return;
	const segments = path.split(".");
	const original = getAtPath(baseline, segments);
	if (!original.found) return;
	let current: JsonValue = data;
	for (let i = 0; i < segments.length - 1; i++) {
		const segment = segments[i];
		if (Array.isArray(current)) {
			const index = Number(segment);
			if (!Number.isInteger(index) || !(index in current)) return;
			current = current[index];
		} else if (current !== null && typeof current === "object") {
			current = (current as Record<string, JsonValue>)[segment];
		} else {
			return;
		}
	}
	const last = segments[segments.length - 1];
	if (Array.isArray(current)) {
		const index = Number(last);
		if (!Number.isInteger(index) || !(index in current)) return;
		current[index] = cloneJson(original.value);
	} else if (current !== null && typeof current === "object") {
		(current as Record<string, JsonValue>)[last] = cloneJson(original.value);
	}
}

/** 输入示例占位符：按字段名给常见格式示例，空值时可见；未知字段不硬造示例 */
function fieldPlaceholder(path: string): string | undefined {
	const parts = path.split(".");
	if (parts[parts.length - 1] === "value" && parts.length > 1) parts.pop();
	const leaf = (parts[parts.length - 1] ?? "").toLowerCase();
	if (leaf === "googleanalyticsid") return "G-XXXXXXXXXX";
	if (leaf === "microsoftclarityid") return "xxxxxxxxxx";
	if (leaf === "websiteid") return "00000000-0000-0000-0000-000000000000";
	if (leaf === "blockselector" || leaf === "selector" || leaf === "classname") {
		return ".my-class";
	}
	if (leaf === "icon") return "material-symbols:home";
	if (leaf === "qrcode") return "https://example.com/qr.png";
	if (leaf === "navbartitlefont") return "--font-inter";
	if (leaf === "family") return "Inter, sans-serif";
	if (path.includes("wallpaper") && (leaf === "desktop" || leaf === "mobile")) {
		return "https://example.com/wallpaper.jpg";
	}
	if (leaf === "sourcecode") return "https://github.com/user/repo";
	if (/(url|link|href|sdkurl|auth)$/.test(leaf)) return "https://example.com";
	if (/(avatar|cover|image|src)$/.test(leaf)) return "/images/example.jpg";
	if (/(path|dir)$/.test(leaf)) return "/about/";
	if (leaf === "lrc") return "/lrc/example.lrc";
	if (leaf === "lighttheme" || leaf === "theme") return "default";
	if (leaf === "pricetype") return "free";
	if (/email/.test(leaf)) return "name@example.com";
	if (/date/.test(leaf)) return "2026-01-01";
	if (/color|colour/.test(leaf)) return "#ffffff";
	if (/description|summary|subtitle|bio|intro/.test(leaf)) {
		return i18n(I18nKey.configPlaceholderDescription);
	}
	if (/title/.test(leaf)) return i18n(I18nKey.configPlaceholderTitle);
	if (/name/.test(leaf)) return i18n(I18nKey.configPlaceholderName);
	if (/font/.test(leaf)) return "--font-inter";
	return undefined;
}

/** 点击字段标签：把焦点交给该行第一个可用的取值控件 */
function focusFieldControl(event: MouseEvent) {
	const row = (event.currentTarget as HTMLElement).closest(".field-row");
	if (!row) return;
	const usable = (el: HTMLElement) =>
		!el.closest("[inert]") &&
		!(el as HTMLButtonElement).disabled &&
		!el.classList.contains("icon-btn") &&
		!el.classList.contains("add-btn") &&
		!el.classList.contains("remove-btn");
	const fieldControls = [
		...row.querySelectorAll<HTMLElement>(
			".field-control input, .field-control select, .field-control textarea",
		),
	].filter(usable);
	const target =
		fieldControls[0] ??
		[...row.querySelectorAll<HTMLElement>(".field-control button")].find(
			(el) =>
				usable(el) &&
				(el.classList.contains("active") ||
					el.getAttribute("aria-pressed") === "true"),
		) ??
		[...row.querySelectorAll<HTMLElement>(".field-control button")].find(
			usable,
		);
	target?.focus();
}

type DeletedItem = {
	arr: JsonValue[];
	index: number;
	item: JsonValue;
	label: string;
};

let lastDeleted = $state<DeletedItem | null>(null);
let undoTimer: ReturnType<typeof setTimeout> | undefined;

onDestroy(() => {
	if (undoTimer) clearTimeout(undoTimer);
});

function removeItem(arr: JsonValue[], idx: number, label: string) {
	const [item] = arr.splice(idx, 1);
	if (item === undefined) return;
	lastDeleted = { arr, index: idx, item, label };
	if (undoTimer) clearTimeout(undoTimer);
	undoTimer = setTimeout(() => {
		lastDeleted = null;
		undoTimer = undefined;
	}, 8000);
}

function undoDelete() {
	if (!lastDeleted) return;
	const { arr, index, item } = lastDeleted;
	arr.splice(Math.min(index, arr.length), 0, item);
	lastDeleted = null;
	if (undoTimer) {
		clearTimeout(undoTimer);
		undoTimer = undefined;
	}
}

function moveItem(arr: JsonValue[], idx: number, delta: number) {
	const target = idx + delta;
	if (target < 0 || target >= arr.length) return;
	const [item] = arr.splice(idx, 1);
	arr.splice(target, 0, item);
}

/** 数组项折叠状态：按对象身份记，排序后折叠状态跟着项走 */
let nextItemId = 1;
const itemIds = new WeakMap<object, number>();
let collapsedIds = $state<number[]>([]);

function itemId(item: JsonValue): number {
	if (item === null || typeof item !== "object") return 0;
	let id = itemIds.get(item);
	if (!id) {
		id = nextItemId++;
		itemIds.set(item, id);
	}
	return id;
}

function isCollapsed(item: JsonValue): boolean {
	return collapsedIds.includes(itemId(item));
}

function toggleCollapsed(item: JsonValue) {
	const id = itemId(item);
	collapsedIds = collapsedIds.includes(id)
		? collapsedIds.filter((value) => value !== id)
		: [...collapsedIds, id];
}

/** Nested object/array groups inside a section collapse by path; default collapsed */
let expandedGroupPaths = $state<string[]>([]);

function isGroupExpanded(pathStr: string): boolean {
	return expandedGroupPaths.includes(pathStr);
}

function toggleGroup(pathStr: string) {
	expandedGroupPaths = expandedGroupPaths.includes(pathStr)
		? expandedGroupPaths.filter((value) => value !== pathStr)
		: [...expandedGroupPaths, pathStr];
}

function hasDirtyUnder(base: string): boolean {
	const matches = (path: string) =>
		path === base || path.startsWith(`${base}.`);
	for (const path of dirtyPaths) {
		if (matches(path)) return true;
	}
	for (const path of dirtyPathsStripped) {
		if (matches(path)) return true;
	}
	return false;
}

/** 折叠时的摘要：对象取两三个标量字段，嵌套数组显示条目数 */
function itemSummary(item: JsonValue, index: number): string {
	if (Array.isArray(item)) {
		return i18n(I18nKey.configItemCount).replace(
			"{count}",
			String(item.length),
		);
	}
	if (isObject(item)) {
		const primary = ["name", "title", "id"].find(
			(key) => typeof item[key] === "string" && item[key].trim(),
		);
		const parts: string[] = [];
		for (const [key, value] of Object.entries(item)) {
			if (key === primary || parts.length >= 2) continue;
			if (value === null || typeof value === "object") continue;
			const text = String(value).trim();
			if (!text) continue;
			const clipped = text.length > 40 ? `${text.slice(0, 40)}…` : text;
			parts.push(`${configFieldLabel(key)}: ${clipped}`);
		}
		if (parts.length) return parts.join(" · ");
		return i18n(I18nKey.configItemCount).replace(
			"{count}",
			String(Object.keys(item).length),
		);
	}
	return `#${index + 1}`;
}

/** 空数组的新增模板：优先用已保存基准里的首项形状，其次按已知字段兜底 */
const EMPTY_ARRAY_TEMPLATES: Record<string, JsonValue> = {
	links: { name: "", url: "", icon: "" },
	children: { name: "", url: "", icon: "" },
	apps: {
		name: "",
		description: "",
		tags: [],
		visitUrl: "",
		sourceCode: "",
		icon: "",
		platform: [],
		priceType: "",
	},
};

function emptyTemplate(value: JsonValue): JsonValue {
	if (Array.isArray(value)) return [];
	if (isObject(value)) {
		const out: Record<string, JsonValue> = {};
		for (const [key, child] of Object.entries(value)) {
			out[key] = emptyTemplate(child);
		}
		return out;
	}
	if (typeof value === "string") return "";
	if (typeof value === "number") return 0;
	if (typeof value === "boolean") return false;
	return null;
}

// 新增数组项：非空数组沿用首项形状（对象/数组深拷贝，标量用同类型默认值）；
// 空数组从已保存基准或字段兜底模板生成，避免插入无法编辑的 null
function addItem(arr: JsonValue[], path: string[] = []) {
	const existing = arr[0];
	if (existing !== undefined) {
		if (isObject(existing) || Array.isArray(existing)) {
			arr.push(cloneJson(existing));
		} else if (typeof existing === "string") {
			arr.push("");
		} else if (typeof existing === "number") {
			arr.push(0);
		} else if (typeof existing === "boolean") {
			arr.push(false);
		} else {
			arr.push(null);
		}
		return;
	}
	const leaf = path[path.length - 1] ?? "";
	const saved = baseline
		? getAtPath(baseline, path)
		: { found: false, value: null };
	const source =
		saved.found && Array.isArray(saved.value) && saved.value.length
			? saved.value[0]
			: (EMPTY_ARRAY_TEMPLATES[leaf] ?? "");
	arr.push(emptyTemplate(source));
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

/**
 * 提交拖拽条旁的精确数值（Material 3「滑块 + 外部数值框」、Ant Design
 * 「Slider + InputNumber」都是这一种：两个控件互为镜像）。
 *
 * 空值与非数字回退到当前值；越界按轨道范围夹紧。不按 step 取整——step 是
 * 拖拽条的粒度，键入的是用户明确给出的值；数字框标 step="any" 以免浏览器
 * 把合法输入判成非法。
 */
function commitRangeInput(
	event: Event,
	value: number,
	onUpdate: (v: JsonValue) => void,
	spec: RangeSpec,
) {
	const input = event.currentTarget as HTMLInputElement;
	const raw = input.value.trim();
	const next = Number(raw);
	if (raw === "" || !Number.isFinite(next)) {
		input.value = formatNumber(value);
		return;
	}
	const bounds = rangeBounds(spec, value);
	const clamped = clamp(next, bounds.min, bounds.max);
	input.value = formatNumber(clamped);
	if (clamped !== value) onUpdate(clamped);
}

/** 选项文案：先查「文件:字段#值」限定词条，再退回「值」通用词条。
    同一个值在不同字段含义不同（`none` 在壁纸里是纯色背景，在评论里是关闭），
    所以限定词条优先。 */
function optionLabel(option: string, path = ""): string {
	const scoped = path ? ENUM_LABELS[`${fileKey}:${path}#${option}`] : undefined;
	const key = scoped ?? ENUM_LABELS[option];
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
// 解析逻辑放在 settingsSchema：章节导航要用同一份结果，不能各算一套。
const sections = $derived(resolveSections(fileKey, data));

let lastFileKey: string | undefined;
$effect(() => {
	const key = fileKey;
	if (lastFileKey === undefined) {
		lastFileKey = key;
		return;
	}
	if (key === lastFileKey) return;
	lastFileKey = key;
	expandedGroupPaths = [];
	collapsedIds = [];
	lastDeleted = null;
	if (undoTimer) {
		clearTimeout(undoTimer);
		undoTimer = undefined;
	}
});

// Jumping from the dirty list expands any collapsed group on the way to the field
$effect(() => {
	const target = flashPath;
	if (!target) return;
	const segments = target.split(".");
	const prefixes: string[] = [];
	for (let i = 1; i <= segments.length; i++) {
		prefixes.push(segments.slice(0, i).join("."));
	}
	const next = new Set(untrack(() => expandedGroupPaths));
	let changed = false;
	for (const prefix of prefixes) {
		if (!next.has(prefix)) {
			next.add(prefix);
			changed = true;
		}
	}
	if (changed) expandedGroupPaths = [...next];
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

{#snippet renderRangeValue(value: number, onUpdate: (v: JsonValue) => void, spec: RangeSpec, label: string)}
	<!-- 精确数值框：与拖拽条双向同步，单位放在框外（数字框只能放数字） -->
	<span class="range-value">
		<input
			class="ui-input range-number"
			type="number"
			inputmode="decimal"
			min={spec.min}
			max={spec.max}
			step="any"
			value={formatNumber(value)}
			aria-label={i18n(I18nKey.configExactValue).replace("{field}", label)}
			onchange={(e) => commitRangeInput(e, value, onUpdate, spec)}
		/>
		{#if spec.unit}
			<span class="range-unit">{spec.unit}</span>
		{/if}
	</span>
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
				{@render renderRangeValue(value, onUpdate, spec, label)}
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
						style:--preset-color={`oklch(0.68 0.16 ${preset})`}
						aria-label={`${preset}°`}
						aria-pressed={Math.round(value) === preset}
						onclick={() => onUpdate(preset)}
					>
						<span class="hue-preset-dot"></span>
					</button>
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
			{@render renderRangeValue(value, onUpdate, spec, label)}
		</div>
	{/if}
{/snippet}

{#snippet renderSegmented(value: string, onUpdate: (v: JsonValue) => void, options: readonly string[], label: string, path: string)}
	<div class="segmented" role="group" aria-label={label}>
		{#each options as opt (opt)}
			<button
				type="button"
				class:active={opt === value}
				aria-pressed={opt === value}
				onclick={() => onUpdate(opt)}
			>
				{optionLabel(opt, path)}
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
				placeholder="0"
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
				{@render renderSegmented(value, onUpdate, options, label, path)}
			{:else}
				<select
					class="ui-select"
					value={value}
					aria-label={label}
					onchange={(e) => onUpdate(e.currentTarget.value)}
				>
					{#each options as opt (opt)}
						<option value={opt}>{optionLabel(opt, path)}</option>
					{/each}
				</select>
			{/if}
		{:else if value.length > 60 || value.includes("\n")}
			<textarea
				class="ui-input"
				rows={Math.min(6, Math.max(2, Math.ceil(value.length / 60)))}
				value={value}
				placeholder={fieldPlaceholder(path)}
				aria-label={label}
				oninput={(e) => onUpdate(e.currentTarget.value)}
			></textarea>
		{:else}
			<input
				class="ui-input"
				type="text"
				value={value}
				placeholder={fieldPlaceholder(path)}
				aria-label={label}
				oninput={(e) => onUpdate(e.currentTarget.value)}
			/>
		{/if}
	{:else}
		<span class="null-value">{i18n(I18nKey.configNullValue)}</span>
	{/if}
{/snippet}

{#snippet renderAppearanceOption(option: Record<string, JsonValue>, pathStr: string, label: string, hintText: string, dirty: boolean, flash: boolean)}
	{@const source = option.source === "custom" ? "custom" : "follow"}
	{@const follows = source !== "custom"}
	<div
		class="field-row appearance-row"
		class:dirty={dirty}
		class:field-flash={flash}
		data-config-path={pathStr}
	>
		<div class="field-label" title={pathStr} onclick={focusFieldControl}>
			<span class="field-label-row">
				<span class="field-label-text">{label}</span>
				{#if dirty}
					<span class="field-dirty-flag">{i18n(I18nKey.secretsUnsaved)}</span>
				{/if}
				{#if dirty && canResetField(pathStr)}
					<button
						type="button"
						class="icon-btn field-reset-btn"
						title={i18n(I18nKey.configResetField)}
						aria-label={`${i18n(I18nKey.configResetField)}: ${label}`}
						onclick={(e) => {
							e.stopPropagation();
							resetField(pathStr);
						}}
					>
						<Icon icon="material-symbols:undo" />
					</button>
				{/if}
			</span>
			{#if hintText}<span class="field-hint">{hintText}</span>{/if}
		</div>
		<div class="field-control appearance-control">
			<div class="appearance-source">
				{@render renderSegmented(
					source,
					(nv) => setValue(option, "source", nv),
					["follow", "custom"],
					`${label} ${configFieldLabel("source")}`,
					`${pathStr}.source`,
				)}
			</div>
			<!-- 跟随前台时取值由前台决定，控件置为 inert，避免能改却看不见变化 -->
			<div
				class="appearance-value"
				class:inert-block={follows}
				inert={follows ? true : undefined}
			>
				{@render renderScalar(
					option.value as JsonValue,
					(nv) => setValue(option, "value", nv),
					`${pathStr}.value`,
					label,
				)}
			</div>
		</div>
	</div>
{/snippet}

{#snippet renderArray(arr: JsonValue[], depth: number, path: string[], label: string)}
	{@const pathStr = path.join(".")}
	<div class="array-block">
		{#each arr as item, i (i)}
			{@const collapsed =
				(isObject(item) || Array.isArray(item)) && isCollapsed(item)}
			{@const itemName = isObject(item) ? itemLabel(item, i) : `#${i + 1}`}
			{#if isObject(item)}
				<div class="array-card" class:collapsed>
					<div class="array-card-head">
						<button
							type="button"
							class="array-toggle"
							aria-expanded={!collapsed}
							aria-label={collapsed
								? i18n(I18nKey.configExpandItem)
								: i18n(I18nKey.configCollapseItem)}
							title={collapsed
								? i18n(I18nKey.configExpandItem)
								: i18n(I18nKey.configCollapseItem)}
							onclick={() => toggleCollapsed(item)}
						>
							<span class="array-toggle-icon" class:collapsed>
								<Icon icon="material-symbols:expand-more" />
							</span>
						</button>
						<div class="array-card-heading">
							<span class="array-card-title">{itemName}</span>
							{#if collapsed}
								<span class="array-card-summary">{itemSummary(item, i)}</span>
							{/if}
						</div>
						<div class="array-card-actions">
							<button
								class="icon-btn array-move-btn"
								type="button"
								disabled={i === 0}
								title={i18n(I18nKey.configMoveUp)}
								aria-label={`${i18n(I18nKey.configMoveUp)}: ${itemName}`}
								onclick={() => moveItem(arr, i, -1)}
							>
								<Icon icon="material-symbols:keyboard-arrow-up-rounded" />
							</button>
							<button
								class="icon-btn array-move-btn"
								type="button"
								disabled={i === arr.length - 1}
								title={i18n(I18nKey.configMoveDown)}
								aria-label={`${i18n(I18nKey.configMoveDown)}: ${itemName}`}
								onclick={() => moveItem(arr, i, 1)}
							>
								<Icon icon="material-symbols:keyboard-arrow-down-rounded" />
							</button>
							<button
								class="icon-btn remove-btn"
								type="button"
								title={i18n(I18nKey.configDeleteItem)}
								aria-label={i18n(I18nKey.configDeleteItem)}
								onclick={() => removeItem(arr, i, itemName)}
							>
								<Icon icon="material-symbols:close-rounded" />
							</button>
						</div>
					</div>
					{#if !collapsed}
						{@render renderObject(item, depth + 1, [...path, String(i)])}
					{/if}
				</div>
			{:else if Array.isArray(item)}
				<div class="array-card" class:collapsed>
					<div class="array-card-head">
						<button
							type="button"
							class="array-toggle"
							aria-expanded={!collapsed}
							aria-label={collapsed
								? i18n(I18nKey.configExpandItem)
								: i18n(I18nKey.configCollapseItem)}
							title={collapsed
								? i18n(I18nKey.configExpandItem)
								: i18n(I18nKey.configCollapseItem)}
							onclick={() => toggleCollapsed(item)}
						>
							<span class="array-toggle-icon" class:collapsed>
								<Icon icon="material-symbols:expand-more" />
							</span>
						</button>
						<div class="array-card-heading">
							<span class="array-card-title">{itemName}</span>
							{#if collapsed}
								<span class="array-card-summary">{itemSummary(item, i)}</span>
							{/if}
						</div>
						<div class="array-card-actions">
							<button
								class="icon-btn array-move-btn"
								type="button"
								disabled={i === 0}
								title={i18n(I18nKey.configMoveUp)}
								aria-label={`${i18n(I18nKey.configMoveUp)}: ${itemName}`}
								onclick={() => moveItem(arr, i, -1)}
							>
								<Icon icon="material-symbols:keyboard-arrow-up-rounded" />
							</button>
							<button
								class="icon-btn array-move-btn"
								type="button"
								disabled={i === arr.length - 1}
								title={i18n(I18nKey.configMoveDown)}
								aria-label={`${i18n(I18nKey.configMoveDown)}: ${itemName}`}
								onclick={() => moveItem(arr, i, 1)}
							>
								<Icon icon="material-symbols:keyboard-arrow-down-rounded" />
							</button>
							<button
								class="icon-btn remove-btn"
								type="button"
								title={i18n(I18nKey.configDeleteItem)}
								aria-label={i18n(I18nKey.configDeleteItem)}
								onclick={() => removeItem(arr, i, itemName)}
							>
								<Icon icon="material-symbols:close-rounded" />
							</button>
						</div>
					</div>
					{#if !collapsed}
						{@render renderArray(item as JsonValue[], depth + 1, [...path, String(i)], label)}
					{/if}
				</div>
			{:else}
				<!-- 纯标量列表（如关键词）：输入框 + 排序 / 删除按钮一行排列 -->
				<div class="scalar-item">
					{@render renderScalar(item, (nv) => (arr[i] = nv), pathStr, label)}
					<button
						class="icon-btn array-move-btn"
						type="button"
						disabled={i === 0}
						title={i18n(I18nKey.configMoveUp)}
						aria-label={`${i18n(I18nKey.configMoveUp)}: ${itemName}`}
						onclick={() => moveItem(arr, i, -1)}
					>
						<Icon icon="material-symbols:keyboard-arrow-up-rounded" />
					</button>
					<button
						class="icon-btn array-move-btn"
						type="button"
						disabled={i === arr.length - 1}
						title={i18n(I18nKey.configMoveDown)}
						aria-label={`${i18n(I18nKey.configMoveDown)}: ${itemName}`}
						onclick={() => moveItem(arr, i, 1)}
					>
						<Icon icon="material-symbols:keyboard-arrow-down-rounded" />
					</button>
					<button
						class="icon-btn remove-btn"
						type="button"
						title={i18n(I18nKey.configDeleteItem)}
						aria-label={i18n(I18nKey.configDeleteItem)}
						onclick={() => removeItem(arr, i, itemName)}
					>
						<Icon icon="material-symbols:close-rounded" />
					</button>
				</div>
			{/if}
		{/each}
		{#if lastDeleted?.arr === arr}
			<div class="array-undo" role="status">
				<span
					>{i18n(I18nKey.configItemDeleted).replace(
						"{label}",
						lastDeleted.label,
					)}</span
				>
				<button type="button" class="array-undo-btn" onclick={undoDelete}>
					{i18n(I18nKey.configUndoDelete)}
				</button>
			</div>
		{/if}
		<button class="add-btn" type="button" onclick={() => addItem(arr, path)}>
			<Icon icon="material-symbols:add-rounded" />
			{i18n(I18nKey.configAdd)}
		</button>
	</div>
{/snippet}

{#snippet renderGroup(obj: Record<string, JsonValue>, key: string, depth: number, path: string[], label: string, hintText: string)}
	{@const value = obj[key]}
	{@const keyPath = [...path, key]}
	{@const pathStr = keyPath.join(".")}
	{@const expanded = isGroupExpanded(pathStr)}
	{@const groupDirty = hasDirtyUnder(pathStr)}
	<div
		class="config-group-card"
		class:collapsed={!expanded}
		data-config-group={pathStr}
	>
		<button
			type="button"
			class="config-group-head"
			aria-expanded={expanded}
			onclick={() => toggleGroup(pathStr)}
		>
			<span class="array-toggle-icon" class:collapsed={!expanded}>
				<Icon icon="material-symbols:expand-more" />
			</span>
			<span class="config-group-heading">
				<span class="config-group-title" title={key}>{label}</span>
				{#if !expanded}
					<span class="config-group-summary">{itemSummary(value, 0)}</span>
				{/if}
			</span>
			{#if groupDirty}
				<span class="field-dirty-flag">{i18n(I18nKey.secretsUnsaved)}</span>
			{/if}
		</button>
		{#if expanded}
			<div class="config-group-body">
				{#if hintText}<p class="subgroup-hint">{hintText}</p>{/if}
				{#if Array.isArray(value)}
					{@render renderArray(value, depth + 1, keyPath, label)}
				{:else}
					{@render renderObject(value as Record<string, JsonValue>, depth + 1, keyPath)}
				{/if}
			</div>
		{/if}
	</div>
{/snippet}

{#snippet renderEntry(obj: Record<string, JsonValue>, key: string, depth: number, path: string[])}
	{@const v = obj[key]}
	{@const keyPath = [...path, key]}
	{@const pathStr = keyPath.join(".")}
	{@const label = configFieldLabel(key)}
	{@const rawHint = hints[normalizeConfigPath(pathStr)] ?? ""}
	{@const translatedHint = rawHint ? i18nComment(rawHint) : ""}
	{@const hintText = isRedundantHint(label, translatedHint)
		? ""
		: translatedHint}
	{@const fieldDirty = isFieldDirty(pathStr)}
	{@const fieldFlash = isFieldFlash(pathStr)}
	<!-- 深层嵌套的字段名常是通用词（type / size / title），
	     出到第二层就补一行「父级 › 祖父级」面包屑，说明它属于哪一块；
	     数组下标不翻译也不展示，它由数组项标题负责。 -->
	{@const breadcrumb =
		depth >= 2
			? path
					.filter((segment) => !/^\d+$/.test(segment))
					.map((segment) => configFieldLabel(segment))
					.join(" › ")
			: ""}
	{@const optionDirty =
		fieldDirty ||
		isFieldDirty(`${pathStr}.source`) ||
		isFieldDirty(`${pathStr}.value`)}
	{@const optionFlash =
		fieldFlash ||
		isFieldFlash(`${pathStr}.source`) ||
		isFieldFlash(`${pathStr}.value`)}
	<!-- 数组项已有卡片表面与内边距承担层级；展平的深层对象按深度补缩进，最多两级 -->
	{@const extraIndent =
		!path.some((segment) => /^\d+$/.test(segment)) && depth >= 2
			? Math.min(depth - 1, 2) * 0.75
			: 0}
	{#if fileKey === "admin" && isAppearanceOption(v)}
		{@render renderAppearanceOption(
			v,
			pathStr,
			label,
			hintText,
			optionDirty,
			optionFlash,
		)}
	{:else if isObject(v)}
		{#if depth === 0}
			{@render renderGroup(obj, key, depth, path, label, hintText)}
		{:else}
			<!-- 深层嵌套对象直接展平为字段行，不再形成新的“组” -->
			{#each Object.keys(v) as childKey (childKey)}
				{@render renderEntry(v, childKey, depth + 1, keyPath)}
			{/each}
		{/if}
	{:else if Array.isArray(v)}
		{#if v.every((item) => !isObject(item) && !Array.isArray(item))}
			<div
				class="field-row stack"
				class:dirty={fieldDirty}
				class:field-flash={fieldFlash}
				style:--field-extra-indent={extraIndent ? `${extraIndent}rem` : undefined}
				data-config-path={pathStr}
			>
				<div class="field-label" title={key} onclick={focusFieldControl}>
					{#if breadcrumb}
						<span class="field-breadcrumb">{breadcrumb}</span>
					{/if}
					<span class="field-label-row">
						<span class="field-label-text">{label}</span>
						{#if fieldDirty}
							<span class="field-dirty-flag">{i18n(I18nKey.secretsUnsaved)}</span>
						{/if}
						{#if fieldDirty && canResetField(pathStr)}
							<button
								type="button"
								class="icon-btn field-reset-btn"
								title={i18n(I18nKey.configResetField)}
								aria-label={`${i18n(I18nKey.configResetField)}: ${label}`}
								onclick={(e) => {
									e.stopPropagation();
									resetField(pathStr);
								}}
							>
								<Icon icon="material-symbols:undo" />
							</button>
						{/if}
					</span>
					{#if hintText}<span class="field-hint">{hintText}</span>{/if}
				</div>
				<div class="field-control">
					{@render renderArray(v as JsonValue[], depth + 1, keyPath, label)}
				</div>
			</div>
		{:else if depth === 0}
			{@render renderGroup(obj, key, depth, path, label, hintText)}
		{:else}
			{@render renderArray(v as JsonValue[], depth + 1, keyPath, label)}
		{/if}
	{:else}
		{@const wide = typeof v === "string" && (v.length > 60 || v.includes("\n"))}
		<div
			class="field-row"
			class:stack={wide}
			class:dirty={fieldDirty}
			class:field-flash={fieldFlash}
			style:--field-extra-indent={extraIndent ? `${extraIndent}rem` : undefined}
			data-config-path={pathStr}
		>
			<div class="field-label" title={key} onclick={focusFieldControl}>
				{#if breadcrumb}
					<span class="field-breadcrumb">{breadcrumb}</span>
				{/if}
				<span class="field-label-row">
					<span class="field-label-text">{label}</span>
					{#if fieldDirty}
						<span class="field-dirty-flag">{i18n(I18nKey.secretsUnsaved)}</span>
					{/if}
					{#if fieldDirty && canResetField(pathStr)}
						<button
							type="button"
							class="icon-btn field-reset-btn"
							title={i18n(I18nKey.configResetField)}
							aria-label={`${i18n(I18nKey.configResetField)}: ${label}`}
							onclick={(e) => {
								e.stopPropagation();
								resetField(pathStr);
							}}
						>
							<Icon icon="material-symbols:undo" />
						</button>
					{/if}
				</span>
				{#if hintText}<span class="field-hint">{hintText}</span>{/if}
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
		<div class="section-group" data-config-section={section.id}>
			{#if section.title}
				<header class="section-head">
					<h2 class="section-title">{section.title}</h2>
				</header>
			{/if}
			<div class="section-card">
				<div class="section-body">
					{#each section.keys as key (key)}
						{@const scope = section.prefix ? data[section.prefix] : data}
						{@const sectionValue = isObject(scope) ? scope[key] : undefined}
						{@const singleObject =
							section.keys.length === 1 &&
							isObject(sectionValue) &&
							!(fileKey === "admin" && isAppearanceOption(sectionValue))}
						{@const singleArray =
							section.keys.length === 1 &&
							Array.isArray(sectionValue) &&
							sectionValue.some(
								(item) => isObject(item) || Array.isArray(item),
							)}
						{#if section.prefix && isObject(data[section.prefix])}
							{@render renderEntry(
								data[section.prefix] as Record<string, JsonValue>,
								key,
								0,
								[section.prefix],
							)}
						{:else if section.flatten && isObject(data[key])}
							{@render renderObject(data[key] as Record<string, JsonValue>, 0, [key])}
						{:else if section.flatten && Array.isArray(data[key])}
							{@render renderArray(data[key] as JsonValue[], 0, [key], section.title)}
						{:else if singleObject}
							{@render renderObject(
								sectionValue as Record<string, JsonValue>,
								0,
								[key],
							)}
						{:else if singleArray}
							{@render renderArray(
								sectionValue as JsonValue[],
								0,
								[key],
								section.title,
							)}
						{:else}
							{@render renderEntry(data, key, 0, [])}
						{/if}
					{/each}
				</div>
			</div>
		</div>
	{/each}
</div>

<style>
	.config-root {
		display: flex;
		flex-direction: column;
		gap: 2rem;
	}

	/* ── 分组：层级由标题、缩进与间距表达（章节 0 / 子分组 0.75rem / 字段 1.5rem）──
	   章节与子分组之间不画线；只有同级相邻字段行之间用一条内缩低对比度分隔线辅助扫读。 */
	.section-group {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		min-width: 0;
	}

	.section-head {
		padding: 0 1rem 0.25rem;
	}

	.section-title {
		margin: 0;
		font-size: var(--admin-fs-body, 0.875rem);
		font-weight: 600;
		color: var(--deep-text);
		letter-spacing: 0.01em;
	}

	/* 分组不是卡片：整页只有一张 card-base（由设置工作区提供），卡内靠分组标题与
	   间距分层，与前台「一张卡片里直接排内容」的结构一致。
	   这里不画底色也不画边框——否则要么与卡片同色看不出层次，要么得靠描边撑，
	   而描边又不受 card.border 开关控制。 */
	.section-card {
		min-width: 0;
	}

	.section-body {
		display: flex;
		flex-direction: column;
		/* 左侧 1rem 基础留白 + 1.5rem 字段缩进；子分组标题回退 0.75rem */
		padding: 0 1rem 0.5rem 2.5rem;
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
		padding: 0.5rem 0;
		margin-left: var(--field-extra-indent, 0rem);
	}

	/* Dividers only between adjacent fields at the same level; never inside
	   nested group panels or array cards. */
	.section-body > .field-row + .field-row,
	.section-body > .obj-fields > .field-row + .field-row,
	.config-group-body > .field-row + .field-row,
	.config-group-body > .obj-fields > .field-row + .field-row {
		border-top: 1px solid var(--line-color);
	}

	.field-row.stack {
		grid-template-columns: minmax(0, 1fr);
		align-items: stretch;
	}

	.field-label {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		min-width: 0;
		font-size: var(--admin-fs-body, 0.875rem);
		font-weight: 500;
		color: var(--deep-text);
		text-align: left;
		word-break: break-word;
		cursor: pointer;
	}

	.field-reset-btn {
		align-self: center;
	}

	/* 跟随前台时的取值块：控件 inert，视觉退到次要层级，表明当前不生效 */
	.inert-block {
		opacity: 0.5;
	}

	.field-hint {
		font-size: var(--admin-fs-meta, 0.75rem);
		font-weight: 400;
		line-height: 1.45;
		color: var(--content-meta);
	}

	/* 深层字段的归属路径：字段名之上的定位行，只做上下文，不与标签争主次。
	   颜色用 --content-meta 原值，不再叠透明度——11px 文字叠透明度必然低于 4.5:1。 */
	.field-breadcrumb {
		font-size: var(--admin-fs-data, 0.6875rem);
		font-weight: 400;
		letter-spacing: 0.02em;
		line-height: 1.4;
		color: var(--content-meta);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.field-label-row {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
		min-width: 0;
	}

	/* 未保存高亮复用环境变量页字段行：左缘 2px 竖线 + 标签变色 + 行末「未保存」 */
	.field-row.dirty {
		box-shadow: inset 2px 0 0 var(--primary);
		padding-left: 0.5rem;
		margin-left: calc(var(--field-extra-indent, 0rem) - 0.5rem);
	}

	.field-row.dirty .field-label-text {
		color: var(--primary);
	}

	.field-dirty-flag {
		margin-left: auto;
		flex: none;
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--admin-fs-data, 0.6875rem);
		color: var(--primary);
	}

	/* 从脏清单跳转定位：整行背景亮两次 + 左缘主色，与 env 字段行一致 */
	.field-row.field-flash {
		box-shadow: inset 3px 0 0 var(--primary);
		animation: field-breathe 0.8s ease-in-out 2;
	}

	@keyframes field-breathe {
		0%,
		100% {
			background: color-mix(in oklab, var(--primary) 6%, transparent);
			box-shadow: inset 3px 0 0
				color-mix(in oklab, var(--primary) 35%, transparent);
		}
		50% {
			background: color-mix(in oklab, var(--primary) 14%, transparent);
			box-shadow: inset 3px 0 0 var(--primary);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.field-row.field-flash {
			animation: none;
			background: color-mix(in oklab, var(--primary) 12%, transparent);
		}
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

	/* 外观单选项：策略切换与取值并排，空间不够时取值换行占满整行 */
	.appearance-control {
		flex-direction: column;
		align-items: stretch;
		gap: 0.5rem;
	}

	.appearance-source {
		flex: none;
		align-self: flex-end;
	}

	.appearance-value {
		flex: none;
		width: 100%;
		min-width: 0;
		display: flex;
		align-items: center;
		justify-content: flex-end;
	}

	.field-control :global(.ui-select) {
		width: 100%;
		min-width: 0;
	}

	.num-input {
		max-width: 9rem;
	}

	/* ── Nested objects/arrays: collapsible rows under the single section layer ──
	   Collapsed by default; expanded body reveals fields inline without creating
	   another permanent group heading. */
	.config-group-card {
		margin-top: 0.5rem;
		padding: 0.5rem 0.75rem;
		border-radius: 0.625rem;
		background: var(--admin-panel-surface);
		min-width: 0;
	}

	.config-group-card:first-child {
		margin-top: 0;
	}

	.config-group-head {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		width: 100%;
		min-height: 1.75rem;
		padding: 0;
		border: none;
		border-radius: 0.375rem;
		background: transparent;
		color: inherit;
		font-family: inherit;
		text-align: left;
		cursor: pointer;
	}

	.config-group-head:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}

	.config-group-heading {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
	}

	.config-group-title {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: var(--admin-fs-body, 0.875rem);
		font-weight: 600;
		color: var(--deep-text);
	}

	.config-group-summary {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: var(--admin-fs-meta, 0.75rem);
		color: var(--content-meta);
	}

	.config-group-body {
		padding-top: 0.25rem;
		min-width: 0;
	}

	.subgroup-hint {
		margin: 0.25rem 0;
		font-size: var(--admin-fs-meta, 0.75rem);
		line-height: 1.5;
		color: var(--content-meta);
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

	/* 精确数值：拖拽条右侧的数字框 + 框外单位（Material 3 / Ant Design 同款排布）。
	   高度取卡内紧凑控件规格（2rem，与 Select 菜单里的输入框一致），
	   42px 的表单输入框挂在 4px 轨道旁会把整行撑高。 */
	.range-value {
		flex: none;
		display: flex;
		align-items: center;
		gap: 0.25rem;
	}

	/* 选择器带上 .range-value：.field-control :global(.ui-input) 会把表单输入框
	   拉成整列宽，那条规则优先级更高，这里必须压过它。 */
	.range-value .range-number {
		width: 4.5rem;
		height: 2rem;
		padding: 0 0.5rem;
		font-size: var(--admin-fs-meta, 0.75rem);
		font-variant-numeric: tabular-nums;
		text-align: right;
		/* 原生步进箭头在窄框里挤掉数字；键盘上下键仍按整数步进 */
		-moz-appearance: textfield;
		appearance: textfield;
	}

	.range-number::-webkit-outer-spin-button,
	.range-number::-webkit-inner-spin-button {
		-webkit-appearance: none;
		appearance: none;
		margin: 0;
	}

	.range-unit {
		font-size: var(--admin-fs-meta, 0.75rem);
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
		gap: 0.5rem;
	}

	.hue-preset {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.125rem;
		height: 1.125rem;
		padding: 0;
		border: none;
		border-radius: 50%;
		background: transparent;
		cursor: pointer;
	}

	.hue-preset-dot {
		width: 100%;
		height: 100%;
		border: 2px solid transparent;
		border-radius: 50%;
		background: var(--preset-color);
		transition: transform 0.15s;
	}

	.hue-preset:hover .hue-preset-dot {
		transform: scale(1.12);
	}

	.hue-preset.active .hue-preset-dot {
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
		gap: 4px;
		max-width: 100%;
		padding: 4px;
		border-radius: 0.625rem;
		background: var(--btn-regular-bg);
	}

	.segmented button {
		padding: 0.375rem 0.75rem;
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
		font-size: var(--admin-fs-body, 0.875rem);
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

	/* 数组项是卡片内部的次级表面：用前台已有的 --btn-regular-bg（卡片内的块级底），
	   不再靠描边或分隔线成立——card.border 关掉时它依然是一个可辨认的块。 */
	.array-card {
		padding: 0.5rem 0.75rem 0.625rem;
		border-radius: 0.625rem;
		background: var(--admin-panel-surface);
		min-width: 0;
	}

	/* 嵌套数组沿用背景面作容器，每深一级再缩进 0.75rem，不画线 */
	.array-card .array-card {
		margin-left: 0.75rem;
	}

	.array-card-head {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		margin-bottom: 0.25rem;
		min-width: 0;
	}

	.array-card.collapsed .array-card-head {
		margin-bottom: 0;
	}

	.array-toggle {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: 1.5rem;
		height: 1.5rem;
		padding: 0;
		border: none;
		border-radius: 0.5rem;
		background: transparent;
		color: var(--content-meta);
		cursor: pointer;
	}

	.array-toggle:hover {
		color: var(--deep-text);
	}

	.array-toggle:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 1px;
	}

	.array-toggle-icon {
		display: inline-flex;
		font-size: 1.125rem;
		transition: transform 0.15s;
	}

	.array-toggle-icon.collapsed {
		transform: rotate(-90deg);
	}

	.array-card-heading {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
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

	.array-card-summary {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 0.75rem;
		color: var(--content-meta);
	}

	.array-card-actions {
		display: flex;
		align-items: center;
		gap: 0.25rem;
		flex: none;
	}

	.array-undo {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		padding: 0.5rem 0.75rem;
		border-radius: 0.5rem;
		background: var(--admin-panel-surface);
		color: var(--content-meta);
		font-size: 0.75rem;
		line-height: 1.4;
	}

	.array-undo-btn {
		flex: none;
		padding: 0.125rem 0.5rem;
		border: none;
		border-radius: 0.375rem;
		background: transparent;
		color: var(--primary);
		font-family: inherit;
		font-size: 0.75rem;
		font-weight: 600;
		cursor: pointer;
	}

	.array-undo-btn:hover {
		background: color-mix(in oklab, var(--primary) 12%, transparent);
	}

	.array-undo-btn:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 1px;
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
		cursor: pointer;
		/* 不叠 opacity 弱化：深色主题实测图标对比度只有 2.91:1，低于非文本下限 3:1。
		   改用 --content-meta 原值（5.53:1），主次由色阶承担，hover 变 destructive。 */
		transition:
			color 0.2s,
			background 0.2s;
	}

	.icon-btn:hover {
		color: var(--destructive);
	}

	.icon-btn:disabled {
		opacity: 0.35;
		cursor: default;
	}

	.icon-btn:disabled:hover {
		color: var(--content-meta);
	}

	.add-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		width: fit-content;
		padding: 0.25rem 0.75rem;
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

		.appearance-source {
			align-self: flex-start;
		}

		.segmented {
			width: 100%;
		}
	}

	/* 触屏 / 窄屏把点按热区补到 44px（后台根字号 14px，rem 不足 44px） */
	@media (max-width: 640px), (pointer: coarse) {
		.switch::after {
			content: "";
			position: absolute;
			inset: -12.5px -6px;
		}

		.hue-presets {
			gap: 0.25rem;
		}

		.hue-preset {
			width: 44px;
			height: 44px;
		}

		.hue-preset-dot {
			width: 1.125rem;
			height: 1.125rem;
		}

		.segmented button {
			min-height: 44px;
		}

		.array-toggle,
		.array-card-actions .icon-btn,
		.scalar-item .icon-btn {
			width: 44px;
			height: 44px;
		}

		.config-group-head {
			min-height: 44px;
		}

		.add-btn {
			min-height: 44px;
		}
	}
</style>
