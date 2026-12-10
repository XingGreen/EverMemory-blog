<script lang="ts">
/**
 * 发布 / 更新日期：一个控件管两个日期。
 *
 * 形态（owner 2026-12-10 定）：左右两栏各是一个月份网格，可以各自翻月；
 * 两个日期落在同一个月时只画一栏（「月份不得重复」），此时下方两个标签变成可点选的
 * 目标切换——否则同一格里点一天，没法知道你在设发布还是更新。
 *
 * 日期格：选中的实心，其余透明底。两个日期同色，靠下方标签区分（owner 选择「标签」）。
 * 更新日期可以被清空（语义 = 跟随发布日期），清空入口在「更新」标签上的 ×。
 * 先后约束沿用 §U12 一.9：更新早于发布时拒绝，发布改晚时清空更新。
 */
import Icon from "@/components/common/Icon.svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import { floatingStyle, placeUnder, portalToBody } from "@/utils/floating";

let {
	published = "",
	updated = "",
	maxDate,
	onChange,
}: {
	published?: string;
	updated?: string;
	maxDate?: string;
	onChange: (next: { published: string; updated: string }) => void;
} = $props();

/* 信息面板只有 275px：两栏日历并排需要 ~520px，所以做成点击展开的浮层。
   浮层挂到 body（面板会裁切），坐标用 placeUnder 算。 */
let open = $state(false);
let pos = $state<ReturnType<typeof placeUnder> | null>(null);
let fieldEl = $state<HTMLDivElement | null>(null);
let popEl = $state<HTMLDivElement | null>(null);

function toggle() {
	if (open) {
		open = false;
		pos = null;
		return;
	}
	if (!fieldEl) return;
	pos = placeUnder(fieldEl, "start", 420, false);
	open = true;
}

$effect(() => {
	const el = popEl;
	if (!el) return;
	return portalToBody(el);
});

$effect(() => {
	if (!open) return;
	const onDown = (e: MouseEvent) => {
		const target = e.target as Node;
		if (popEl?.contains(target) || fieldEl?.contains(target)) return;
		open = false;
		pos = null;
	};
	const onKey = (e: KeyboardEvent) => {
		if (e.key === "Escape") {
			open = false;
			pos = null;
		}
	};
	document.addEventListener("mousedown", onDown, true);
	document.addEventListener("keydown", onKey);
	return () => {
		document.removeEventListener("mousedown", onDown, true);
		document.removeEventListener("keydown", onKey);
	};
});

const todayDate = new Date().toISOString().slice(0, 10);
const limit = $derived(maxDate || todayDate);

function parse(dateStr: string): Date {
	return new Date(`${dateStr}T00:00:00Z`);
}

function iso(date: Date): string {
	return date.toISOString().slice(0, 10);
}

function monthKey(date: Date): string {
	return `${date.getUTCFullYear()}-${date.getUTCMonth()}`;
}

function daysInMonth(view: Date): number {
	return new Date(
		Date.UTC(view.getUTCFullYear(), view.getUTCMonth() + 1, 0),
	).getUTCDate();
}

function firstWeekday(view: Date): number {
	return new Date(
		Date.UTC(view.getUTCFullYear(), view.getUTCMonth(), 1),
	).getUTCDay();
}

function dayValue(view: Date, day: number): string {
	return iso(
		new Date(Date.UTC(view.getUTCFullYear(), view.getUTCMonth(), day)),
	);
}

function shiftMonth(view: Date, delta: number): Date {
	return new Date(
		Date.UTC(view.getUTCFullYear(), view.getUTCMonth() + delta, 1),
	);
}

let pubView = $state<Date>(parse(published || limit));
let updView = $state<Date>(parse(updated || published || limit));

$effect(() => {
	if (published) pubView = parse(published);
});
$effect(() => {
	if (updated) updView = parse(updated);
});

/** 两栏指向同一个月时只画一栏 */
const sameMonth = $derived(monthKey(pubView) === monthKey(updView));
/** 只画一栏时，这一栏当前在改哪个日期 */
let activeTarget = $state<"published" | "updated">("published");

const localeTag = $derived(
	typeof document !== "undefined" && document.documentElement.lang
		? document.documentElement.lang
		: "zh-CN",
);

const daysOfWeek = $derived(
	Array.from({ length: 7 }, (_, index) =>
		new Intl.DateTimeFormat(localeTag, {
			weekday: "narrow",
			timeZone: "UTC",
		}).format(new Date(Date.UTC(2024, 0, 7 + index))),
	),
);

function monthLabel(view: Date): string {
	return new Intl.DateTimeFormat(localeTag, {
		year: "numeric",
		month: "long",
		timeZone: "UTC",
	}).format(view);
}

/** 短标签：1月5日 */
function shortDate(value: string): string {
	if (!value) return "";
	return new Intl.DateTimeFormat(localeTag, {
		month: "numeric",
		day: "numeric",
		timeZone: "UTC",
	}).format(parse(value));
}

function pick(target: "published" | "updated", day: number, view: Date) {
	const next = dayValue(view, day);
	if (target === "published") {
		/* 发布改晚时，早于它的更新日期清空——沿用一.9 的规则 */
		const keepUpdated = updated && updated >= next ? updated : "";
		onChange({ published: next, updated: keepUpdated });
		return;
	}
	if (published && next < published) return;
	onChange({ published, updated: next });
}

function clearUpdated() {
	onChange({ published, updated: "" });
}
</script>

{#snippet calendar(target: "published" | "updated", view: Date)}
	<div class="range-pane">
		<div class="pane-head">
			<button
				type="button"
				class="pane-nav"
				aria-label="-1"
				onclick={() => (target === "published" ? (pubView = shiftMonth(pubView, -1)) : (updView = shiftMonth(updView, -1)))}
			>
				<Icon icon="material-symbols:chevron-left" />
			</button>
			<span class="pane-month">{monthLabel(view)}</span>
			<button
				type="button"
				class="pane-nav"
				aria-label="+1"
				onclick={() => (target === "published" ? (pubView = shiftMonth(pubView, 1)) : (updView = shiftMonth(updView, 1)))}
			>
				<Icon icon="material-symbols:chevron-right" />
			</button>
		</div>

		<div class="weekdays">
			{#each daysOfWeek as label, index (index)}
				<span>{label}</span>
			{/each}
		</div>

		<div class="grid">
			{#each Array.from({ length: firstWeekday(view) }, (_, i) => i) as i (i)}
				<span></span>
			{/each}
			{#each Array.from({ length: daysInMonth(view) }, (_, i) => i + 1) as day (day)}
				{@const value = dayValue(view, day)}
				{@const selected = value === published || value === updated}
				<button
					type="button"
					class="cell"
					class:is-selected={selected}
					disabled={value > limit}
					aria-pressed={selected}
					onclick={() => pick(sameMonth ? activeTarget : target, day, view)}
				>
					{day}
				</button>
			{/each}
		</div>
	</div>
{/snippet}

<div class="range-field" bind:this={fieldEl}>
	<span class="range-title">{i18n(I18nKey.postDateRange)}</span>
	<button
		type="button"
		class="range-trigger"
		aria-expanded={open}
		onclick={toggle}
	>
		<Icon icon="material-symbols:calendar-month-outline-rounded" class="trigger-icon" />
		<span class:is-empty={!published}>
			{published ? shortDate(published) : i18n(I18nKey.postPubDate)}
		</span>
		{#if updated}
			<span class="trigger-sep">·</span>
			<span class="trigger-updated">更新 {shortDate(updated)}</span>
		{/if}
	</button>
</div>

{#if open && pos}
	<div
		class="range-pop"
		bind:this={popEl}
		style={floatingStyle(pos)}
		onmousedown={(e) => e.stopPropagation()}
	>
		<div class="panes" class:is-single={sameMonth}>
			{@render calendar("published", pubView)}
			{#if !sameMonth}
				<div class="pane-divider" aria-hidden="true"></div>
				{@render calendar("updated", updView)}
			{/if}
		</div>

		<div class="chips">
			{#if sameMonth}
				<!-- 只画一栏时，标签兼作目标切换：点「发布」再点日期 = 设发布日 -->
				<button
					type="button"
					class="chip"
					class:is-active={activeTarget === "published"}
					onclick={() => (activeTarget = "published")}
				>
					{i18n(I18nKey.postPubDate)}
					{#if published}<span class="chip-date">{shortDate(published)}</span>{/if}
				</button>
				<button
					type="button"
					class="chip"
					class:is-active={activeTarget === "updated"}
					onclick={() => (activeTarget = "updated")}
				>
					{i18n(I18nKey.postUpdateDate)}
					{#if updated}<span class="chip-date">{shortDate(updated)}</span>{/if}
				</button>
			{:else}
				<span class="chip is-active">
					{i18n(I18nKey.postPubDate)}
					{#if published}<span class="chip-date">{shortDate(published)}</span>{/if}
				</span>
				<span class="chip">
					{i18n(I18nKey.postUpdateDate)}
					{#if updated}<span class="chip-date">{shortDate(updated)}</span>{/if}
				</span>
			{/if}

			{#if updated}
				<button type="button" class="chip-clear" onclick={clearUpdated}>
					{i18n(I18nKey.postDateClearUpdated)}
				</button>
			{/if}
		</div>
	</div>
{/if}

<style>
	.range-field {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
	}

	.range-trigger {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		width: 100%;
		height: 2.5rem;
		padding: 0 0.75rem;
		border: none;
		border-radius: 0.75rem;
		background: var(--btn-regular-bg);
		color: var(--deep-text);
		font-size: var(--admin-fs-meta, 0.75rem);
		cursor: pointer;
		text-align: left;
	}

	.range-trigger:hover {
		background: var(--btn-plain-bg-hover);
	}

	.trigger-icon {
		font-size: 1rem;
		color: var(--content-meta);
	}

	.trigger-sep,
	.trigger-updated {
		color: var(--content-meta);
	}

	.is-empty {
		color: var(--content-meta);
	}

	/* 两栏日历需要 ~520px，信息面板放不下，所以走浮层 */
	.range-pop {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		min-width: 32rem;
		padding: 0.75rem;
		border-radius: var(--radius-lg, 0.75rem);
		background: var(--float-panel-bg);
		box-shadow: var(--shadow-lg);
		z-index: 60;
	}

	.range-title {
		font-size: var(--admin-fs-meta, 0.75rem);
		color: var(--content-meta);
	}

	.panes {
		display: grid;
		grid-template-columns: 1fr 1px 1fr;
		gap: 0.75rem;
		padding: 0.75rem;
		border-radius: var(--radius-md, 0.5rem);
		background: var(--btn-regular-bg);
	}

	.panes.is-single {
		grid-template-columns: 1fr;
	}

	.pane-divider {
		background: var(--line-divider);
	}

	.pane-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.25rem;
		margin-bottom: 0.375rem;
	}

	.pane-month {
		font-size: var(--admin-fs-meta, 0.75rem);
		font-weight: 500;
		color: var(--deep-text);
	}

	.pane-nav {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.5rem;
		height: 1.5rem;
		padding: 0;
		border: none;
		border-radius: var(--radius-sm, 0.375rem);
		background: transparent;
		color: var(--content-meta);
		cursor: pointer;
	}

	.pane-nav:hover {
		background: var(--btn-plain-bg-hover);
		color: var(--deep-text);
	}

	.weekdays,
	.grid {
		display: grid;
		grid-template-columns: repeat(7, 1fr);
		gap: 2px;
		text-align: center;
	}

	.weekdays span {
		font-size: var(--admin-fs-data, 0.6875rem);
		color: var(--content-meta);
		padding-bottom: 0.125rem;
	}

	.cell {
		padding: 0.25rem 0;
		border: none;
		border-radius: var(--radius-sm, 0.375rem);
		background: transparent;
		color: var(--deep-text);
		font-size: var(--admin-fs-meta, 0.75rem);
		font-variant-numeric: tabular-nums;
		cursor: pointer;
	}

	.cell:hover:not(:disabled) {
		background: var(--btn-plain-bg-hover);
	}

	/* 选中：实心；未选中：透明底（owner 指定） */
	.cell.is-selected {
		background: var(--primary);
		color: var(--card-bg);
		font-weight: 500;
	}

	.cell:disabled {
		color: color-mix(in srgb, var(--content-meta) 55%, transparent);
		cursor: not-allowed;
	}

	.chips {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		flex-wrap: wrap;
	}

	.chip {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		padding: 0.1875rem 0.5rem;
		border: none;
		border-radius: 999px;
		background: transparent;
		color: var(--content-meta);
		font-size: var(--admin-fs-meta, 0.75rem);
		cursor: default;
	}

	button.chip {
		cursor: pointer;
	}

	.chip.is-active {
		background: color-mix(in oklab, var(--primary) 14%, transparent);
		color: var(--deep-text);
	}

	.chip-date {
		font-variant-numeric: tabular-nums;
		color: var(--btn-content);
	}

	.chip-clear {
		padding: 0.1875rem 0.5rem;
		border: none;
		border-radius: 999px;
		background: transparent;
		color: var(--content-meta);
		font-size: var(--admin-fs-meta, 0.75rem);
		cursor: pointer;
		text-decoration: underline;
		text-underline-offset: 2px;
	}

	.chip-clear:hover {
		color: var(--deep-text);
	}
</style>
