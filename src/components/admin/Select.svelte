<script lang="ts">
/**
 * 通用下拉选择器：结构与视觉照搬参考项目 src/components/ui/select.tsx，
 * 触发器沿用 DatePicker 的 h-10 / rounded-xl / --btn-regular-bg 规格，
 * 保证同一表单里的「日期」与「下拉」看起来是同一套控件。
 *
 * 参考的 Select 是 Radix 风格（触发器 + portal 浮层 + 键盘导航），这里用
 * 原生 button + 绝对定位浮层实现同等交互：点击展开、点击外部收起、Esc 关闭、
 * 上下键在选项间移动、Enter 选中。
 */
import Icon from "@/components/common/Icon.svelte";
import {
	type FloatingPosition,
	floatingStyle,
	placeUnder,
	portalToBody,
} from "@/utils/floating";

let {
	value = "",
	options = [],
	onChange,
	placeholder,
	id,
	disabled = false,
	/** 传入即开启「新建」：菜单顶部出现输入框与创建行，回调收到去掉首尾空白的名称 */
	onCreate,
	createLabel,
	createPlaceholder,
	ariaLabel,
}: {
	value?: string;
	options: { value: string; label: string }[];
	onChange: (next: string) => void;
	placeholder?: string;
	id?: string;
	disabled?: boolean;
	onCreate?: (name: string) => void | Promise<void>;
	createLabel?: string;
	createPlaceholder?: string;
	/**
	 * 控件用途的名称（如「设置项」）。触发器随之带上「名称: 当前值」，
	 * 否则读屏只听到当前值，不知道这个下拉是做什么的。
	 */
	ariaLabel?: string;
} = $props();

/** 新建输入框的内容（仅在提供 onCreate 时使用） */
let createText = $state("");

let open = $state(false);
let containerEl = $state<HTMLDivElement | undefined>();
let activeIndex = $state(-1);
let menuEl = $state<HTMLElement | null>(null);
let pos = $state<FloatingPosition | null>(null);

const selectedLabel = $derived(
	options.find((o) => o.value === value)?.label ?? "",
);

/** 可访问名称：用途 + 当前值；未传 ariaLabel 时回落到内容自身（当前值） */
const accessibleName = $derived(
	ariaLabel
		? [ariaLabel, selectedLabel || placeholder || ""].filter(Boolean).join(": ")
		: undefined,
);

function toggle() {
	if (disabled) return;
	if (open) {
		open = false;
		pos = null;
		return;
	}
	/* 浮层挂到 body，坐标必须在这里算好 */
	/* matchWidth：菜单与触发器等宽。下拉在视觉上是「输入框展开的那一列」，
	   宽度跳变会让它看起来像另一个控件。 */
	if (containerEl) pos = placeUnder(containerEl, "start", 180, true);
	activeIndex = options.findIndex((o) => o.value === value);
	open = true;
}

function pick(next: string) {
	onChange(next);
	open = false;
}

/** 新建：交给调用方落库，成功后清空输入并收起菜单 */
async function submitCreate() {
	const name = createText.trim();
	if (!name || !onCreate) return;
	await onCreate(name);
	createText = "";
	open = false;
}

function handleKey(e: KeyboardEvent) {
	if (disabled) return;
	if (!open) {
		if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
			e.preventDefault();
			toggle();
		}
		return;
	}
	if (e.key === "Escape") {
		open = false;
		return;
	}
	if (e.key === "ArrowDown") {
		e.preventDefault();
		activeIndex = Math.min(options.length - 1, activeIndex + 1);
		return;
	}
	if (e.key === "ArrowUp") {
		e.preventDefault();
		activeIndex = Math.max(0, activeIndex - 1);
		return;
	}
	if (e.key === "Enter") {
		e.preventDefault();
		const opt = options[activeIndex];
		if (opt) pick(opt.value);
	}
}

/* 菜单挂到 body，脱离 .admin-page 的 overflow 裁切 */
$effect(() => {
	const el = menuEl;
	if (!el) return;
	portalToBody(el);
	return () => {
		el.remove();
	};
});

/* 页面滚动收起，但菜单自己内部滚动不算 */
$effect(() => {
	if (!open) return;
	const close = () => {
		open = false;
		pos = null;
	};
	const onScroll = (e: Event) => {
		if (menuEl?.contains(e.target as Node)) return;
		close();
	};
	window.addEventListener("scroll", onScroll, true);
	window.addEventListener("resize", close);
	return () => {
		window.removeEventListener("scroll", onScroll, true);
		window.removeEventListener("resize", close);
	};
});

function handleOutside(e: PointerEvent) {
	if (!open) return;
	const target = e.target as Node;
	if (containerEl?.contains(target) || menuEl?.contains(target)) return;
	open = false;
	pos = null;
}
</script>

<svelte:window onpointerdown={handleOutside} />

<div class="select-root" bind:this={containerEl}>
	<button
		{id}
		type="button"
		class="select-trigger"
		aria-haspopup="listbox"
		aria-expanded={open}
		aria-label={accessibleName}
		{disabled}
		onclick={toggle}
		onkeydown={handleKey}
	>
		<span class={selectedLabel ? "" : "is-empty"}>
			{selectedLabel || placeholder || ""}
		</span>
		<span class="select-caret" aria-hidden="true">
			<Icon icon="material-symbols:expand-more" />
		</span>
	</button>

	{#if open && pos}
		<ul
			class="ui-menu"
			role="listbox"
			tabindex="-1"
			bind:this={menuEl}
			style={floatingStyle(pos)}
			onmousedown={(e) => e.stopPropagation()}
		>
			{#if onCreate}
				<!-- 与标签栏同一套做法：输入即过滤思路不适用于固定选项，
				     这里只在顶部给一个输入框，回车或点「创建」时回写。 -->
				<li class="ui-menu-create">
					<input
						type="text"
						class="ui-input ui-menu-create-input"
						placeholder={createPlaceholder || placeholder || ""}
						bind:value={createText}
						onkeydown={(e) => {
							if (e.key === "Enter") {
								e.preventDefault();
								void submitCreate();
							}
						}}
					/>
					<button
						type="button"
						class="ui-menu-item ui-menu-create-btn"
						disabled={!createText.trim()}
						onclick={() => void submitCreate()}
					>
						<span class="ui-menu-item-label">{createLabel || "+"}</span>
					</button>
				</li>
			{/if}
			{#each options as opt, i (opt.value)}
				<li>
					<button
						type="button"
						class="ui-menu-item"
						data-active={i === activeIndex}
						aria-selected={opt.value === value}
						onclick={() => pick(opt.value)}
						onmouseenter={() => (activeIndex = i)}
					>
						<span class="ui-menu-item-label">{opt.label}</span>
						{#if opt.value === value}
							<Icon icon="material-symbols:check" class="ui-menu-item-check" />
						{/if}
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	/* 新建区：输入框 + 创建按钮，贴在选项列表顶部 */
	.ui-menu-create {
		display: flex;
		gap: 0.375rem;
		padding: 0.25rem 0.25rem 0.375rem;
		margin-bottom: 0.25rem;
		border-bottom: 1px solid var(--line-divider);
	}

	.ui-menu-create-input {
		flex: 1;
		min-width: 0;
		height: 2rem;
		font-size: var(--admin-fs-meta, 12px);
	}

	.ui-menu-create-btn {
		flex-shrink: 0;
		width: auto;
		padding: 0 0.625rem;
		font-size: var(--admin-fs-meta, 12px);
		color: var(--primary);
	}

	.ui-menu-create-btn:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.select-root {
		position: relative;
		width: 100%;
	}

	/* 触发器：与 .ui-input / .ui-select 同一规格（42px / 12px / card-bg / line-divider） */
	.select-trigger {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		width: 100%;
		height: 2.625rem;
		padding: 0 0.875rem;
		border: 1px solid var(--admin-input-border);
		border-radius: 0.75rem;
		background: var(--admin-input-bg);
		color: var(--deep-text);
		font-family: inherit;
		font-size: var(--admin-fs-body, 14px);
		text-align: left;
		cursor: pointer;
		transition: background-color 0.15s, border-color 0.15s;
	}

	.select-trigger:hover:not(:disabled) {
		background: var(--admin-input-bg-hover);
	}

	.select-trigger:focus {
		border-color: var(--primary);
		background: var(--admin-input-bg-focus);
	}

	.select-trigger:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 1px;
	}

	.select-trigger:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	.select-trigger .is-empty {
		color: color-mix(in srgb, var(--content-meta) 60%, transparent);
	}

	.select-caret {
		display: inline-flex;
		flex-shrink: 0;
		color: var(--content-meta);
	}

	/* 浮层：absolute top-full mt-1 w-full rounded-xl bg-card ring-1 */
	/* 浮层与选项的外观已并入 ui-base 的 .ui-menu / .ui-menu-item */
</style>
