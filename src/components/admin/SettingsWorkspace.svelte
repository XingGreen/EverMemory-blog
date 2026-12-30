<script lang="ts">
import { onMount, tick } from "svelte";
import Icon from "@/components/common/Icon.svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n, i18nComment } from "@/i18n/translation";
import type { AdminConfigItem } from "@/utils/admin-settings";
import { normalizeConfigPath } from "@/utils/config-comments";
import { fieldLabelForPath } from "@/utils/config-field-label";
import { playMobileCoverTransition } from "@/utils/cover-transition";
import AdminPage from "./AdminPage.svelte";
import ConfigSaveBar, { type ConfigSaveBarProps } from "./ConfigSaveBar.svelte";
import SettingsEditor from "./SettingsEditor.svelte";
import {
	resolveSections,
	sectionIdForPath,
	useSectionTabs,
} from "./settingsSchema";
import PageHeader from "./ui/PageHeader.svelte";

/** 交给 SettingsEditor 的配置项与加载状态（两者字段一一对应） */
type EditorProps = {
	item: AdminConfigItem;
	data: Record<string, unknown> | string | null;
	error: string;
	isLoading: boolean;
	/** 从配置源码注释提取出的字段描述（路径 → 中文原文） */
	hints: Record<string, string>;
	/** 未保存改动的字段路径（用于行级高亮） */
	dirtyPaths: Set<string>;
	/** 从脏清单跳转过来时高亮的字段路径 */
	flashPath: string;
	/** 已保存基准对象，供单字段重置 */
	baseline?: Record<string, unknown> | null;
	onUpdate: (value: string | Record<string, unknown>) => void;
	onRetry: () => void;
};

/** 设置导航（左侧 rail + 窄屏下拉）所需的数据与回调 */
type SettingsNav = {
	groups: {
		id: string;
		labelKey: I18nKey;
		items: { id: string; labelKey: I18nKey }[];
	}[];
	/** 窄屏下拉的全部选项：不受搜索过滤影响，避免选项凭空消失 */
	tabs: { id: string; labelKey: I18nKey }[];
	/** 当前配置项 */
	active: string;
	/** 当前配置项所属的分组，组标题跟随高亮 */
	activeGroup: string;
	/** rail 唯一的 Tab 停靠点（roving tabindex） */
	tabStop: string;
	/** 选中态实心、其余空心的成对图标 */
	icons: Record<string, { solid: string; outline: string }>;
	query: string;
	onQuery: (value: string) => void;
	onSelect: (id: string) => void;
	onKeydown: (event: KeyboardEvent, id: string) => void;
};

/**
 * 设置工作区：配置项编辑的唯一外壳。
 *
 * 两种入口、一套内部结构：
 *   - 传 `nav`：设置页详情（页头 + 左侧 rail + 编辑区 + 保存栏）；
 *   - 不传 `nav`：从设置页提到主侧栏的三个配置页（相册 / 软件推荐 / 公告），
 *     复用 AdminPage 的页头与滚动区，编辑区与保存栏完全一致。
 *
 * 保存栏必须落在滚动容器之外，因此两种外壳都把 ConfigSaveBar 放在滚动区之后
 * （设置页在工作区末尾，另一条走 AdminPage 的 footer 槽位）。
 */
let {
	title,
	intro = "",
	editor,
	savebar,
	nav,
	remote = false,
	onJumpToField,
}: {
	title: string;
	intro?: string;
	editor: EditorProps;
	savebar: ConfigSaveBarProps;
	nav?: SettingsNav;
	/** 线上（Serverless）环境：表单基于最近一次发布的配置快照 */
	remote?: boolean;
	/** 字段搜索结果定位到具体字段（由宿主提供滚动与高亮） */
	onJumpToField?: (path: string) => void;
} = $props();

/** 一个可在表单里定位的字段：标签已本地化，说明取自源码注释 */
type FlatField = { path: string; label: string; hint: string };

function pushField(
	path: string[],
	hints: Record<string, string>,
	out: FlatField[],
) {
	if (!path.length) return;
	const full = path.join(".");
	const rawHint = hints[normalizeConfigPath(full)] ?? "";
	out.push({
		path: full,
		label: fieldLabelForPath(full, path[path.length - 1]),
		hint: rawHint ? i18nComment(rawHint) : "",
	});
}

/** 后台外观的单选项节点：{ source, value } 在表单里渲染成一行，搜索按一行命中 */
function isAppearanceOptionNode(value: unknown): boolean {
	if (!value || typeof value !== "object" || Array.isArray(value)) return false;
	const keys = Object.keys(value as Record<string, unknown>);
	return (
		keys.length > 0 &&
		keys.every((key) => key === "source" || key === "value") &&
		"source" in value
	);
}

/**
 * 把配置对象摊平成「能定位到的字段」，遍历规则与 ConfigEditor 一致：
 * 对象按键递归，纯标量数组算一个字段行，对象数组与嵌套数组按索引递归。
 * 两边规则必须一致，否则搜出来的路径点不到对应控件。
 */
function flattenFields(
	value: unknown,
	path: string[],
	hints: Record<string, string>,
	out: FlatField[],
) {
	if (Array.isArray(value)) {
		const nested = value.some(
			(item) => item !== null && typeof item === "object",
		);
		if (!nested) {
			pushField(path, hints, out);
			return;
		}
		value.forEach((item, index) => {
			flattenFields(item, [...path, String(index)], hints, out);
		});
		return;
	}
	if (value !== null && typeof value === "object") {
		for (const [key, child] of Object.entries(
			value as Record<string, unknown>,
		)) {
			if (isAppearanceOptionNode(child)) {
				pushField([...path, key], hints, out);
				continue;
			}
			flattenFields(child, [...path, key], hints, out);
		}
		return;
	}
	pushField(path, hints, out);
}

/**
 * 字段搜索结果：只覆盖当前打开的配置项。
 * 跨配置项的字段搜索需要构建期索引（见 docs/SETTINGS_UI_REVIEW.md §9），
 * 这里不预取其它配置，避免线上每次进页都要访问 GitHub。
 */
const fieldMatches = $derived.by(() => {
	const query = (nav?.query ?? "").trim().toLowerCase();
	if (!query) return [];
	const data = editor.data;
	if (!data || typeof data !== "object") return [];
	const fields: FlatField[] = [];
	flattenFields(data, [], editor.hints, fields);
	return fields
		.filter((field) =>
			`${field.label} ${field.path} ${field.hint}`
				.toLowerCase()
				.includes(query),
		)
		.slice(0, 12);
});

/* ── 章节导航：section 数达阈值时升级为页签切换，否则保持单页锚点滚动 ──
   两者共用 resolveSections 一份结果，不新增第二套分类。 */
let bodyEl = $state<HTMLElement | null>(null);
const historySection = () => {
	if (typeof window === "undefined") return "";
	const value = window.history.state?.settingsSection;
	return typeof value === "string" ? value : "";
};
let activeSection = $state(historySection());
/** 手机端先显示配置目录；桌面端忽略此状态，始终显示 rail 与字段页。
   历史条目带 settingsDetail 标记时（刷新/前进回到字段页）直接停在字段页。 */
let mobileList = $state(
	typeof window === "undefined"
		? true
		: window.history.state?.settingsDetail !== true,
);
/** 手机端多章节配置先停在章节列表页（与配置目录同一套「列表项 → 页面」结构），
   点章节项进入该章节字段页；历史条目带 settingsSection 标记时直接落在该章节页。 */
let mobileSectionList = $state(!historySection());
/** 记录当前配置项：跨配置项切换走路由导航（navigate 自带 Cover Transition），
   导航完成后再切到字段页，让旧快照保持配置目录。 */
let lastActiveItem = $state(nav?.active ?? "");

$effect(() => {
	const active = nav?.active ?? "";
	if (active === lastActiveItem) return;
	lastActiveItem = active;
	/* 返回目录历史条目时保持目录；前进/切项进入字段页 */
	mobileList = window.history.state?.settingsDetail !== true;
	/* 进入新配置项：从章节列表开始（历史条目带章节标记则直接进入该章节页） */
	mobileSectionList = !historySection();
});

/** 打开字段页时压一条同地址历史，系统返回才能退回目录 */
function pushDetailEntry() {
	if (window.history.state?.settingsDetail === true) return;
	history.pushState(
		{ ...(window.history.state ?? {}), settingsDetail: true },
		"",
	);
}

function enterMobileDetail() {
	mobileList = false;
	mobileSectionList = true;
}

function selectMobileItem(id: string) {
	if (id === nav?.active) {
		/* 同一配置项：只切换视图，由这里播 Cover Transition */
		pushDetailEntry();
		if (playMobileCoverTransition(enterMobileDetail)) return;
		enterMobileDetail();
		return;
	}
	/* 跨配置项：交给 navigate() 的 Cover Transition（带 settingsDetail 标记） */
	nav?.onSelect(id);
}

/** 手机端章节列表 → 章节字段页：压一条带章节标记的同地址历史，系统返回回到章节列表 */
function openMobileSection(id: string) {
	if (window.history.state?.settingsSection === id) return;
	history.pushState(
		{
			...(window.history.state ?? {}),
			settingsDetail: true,
			settingsSection: id,
		},
		"",
	);
	const commit = () => {
		activeSection = id;
		mobileSectionList = false;
	};
	if (playMobileCoverTransition(commit)) return;
	commit();
}

/** 从章节字段页返回章节列表：优先走历史返回，让系统返回手势与按钮行为一致 */
function backToSectionList() {
	if (window.history.state?.settingsSection) {
		window.history.back();
		return;
	}
	if (playMobileCoverTransition(() => (mobileSectionList = true), "back"))
		return;
	mobileSectionList = true;
}

/** 从字段页返回配置目录：优先走历史返回，让系统返回手势与按钮行为一致 */
function backToMobileList() {
	if (window.history.state?.settingsDetail === true) {
		window.history.back();
		return;
	}
	if (playMobileCoverTransition(() => (mobileList = true), "back")) return;
	mobileList = true;
}

/* Predictive Back：系统返回/前进时同步目录、章节列表与字段页，并播对应方向的 Cover */
onMount(() => {
	let lastPath = window.location.pathname;
	const onPop = () => {
		const nextPath = window.location.pathname;
		const pathChanged = nextPath !== lastPath;
		lastPath = nextPath;
		const state = window.history.state ?? {};
		const nextList = state.settingsDetail !== true;
		const section =
			typeof state.settingsSection === "string" ? state.settingsSection : "";
		const validSection =
			!!section && sectionChips.some((item) => item.id === section);
		if (pathChanged) {
			/* 路由变化由 AdminDashboard 统一播反向/前进 Cover，这里只同步视图 */
			mobileList = nextList;
			if (!nextList) {
				if (validSection) activeSection = section;
				mobileSectionList = !validSection;
			}
			return;
		}
		if (nextList !== mobileList) {
			if (nextList) {
				if (playMobileCoverTransition(() => (mobileList = true), "back")) {
					return;
				}
				mobileList = true;
				return;
			}
			const commit = () => {
				mobileList = false;
				if (validSection) activeSection = section;
				mobileSectionList = !validSection;
			};
			if (playMobileCoverTransition(commit)) return;
			commit();
			return;
		}
		if (nextList || !tabMode) return;
		const nextSectionList = !validSection;
		if (nextSectionList === mobileSectionList) return;
		const commit = () => {
			if (validSection) activeSection = section;
			mobileSectionList = nextSectionList;
		};
		if (
			playMobileCoverTransition(commit, nextSectionList ? "back" : "forward")
		) {
			return;
		}
		commit();
	};
	window.addEventListener("popstate", onPop);
	return () => window.removeEventListener("popstate", onPop);
});

/** 与表单同源的完整解析结果；分组的标题由 resolveSections 统一翻译 */
const allSections = $derived.by(() => {
	const data = editor.data;
	if (!data || typeof data !== "object") return [];
	return resolveSections(editor.item.key, data as Record<string, unknown>);
});

/** section 多且都有标题时启用页签：一次只渲染一个 section，不再长页堆叠 */
const tabMode = $derived(useSectionTabs(allSections));

/** chips / 页签列表：页签模式含全部 section（bare 也要有页签），单页模式排除 bare */
const sectionChips = $derived(
	tabMode
		? allSections
		: allSections.filter((section) => section.title && !section.bare),
);

/**
 * 传给 ConfigEditor 的当前 section：页签模式只挂载激活项，
 * 单页模式传空串让编辑器渲染全部（滚动由锚点负责）。
 */
const activeSectionId = $derived(tabMode ? activeSection : "");

/** 哪些 section 下有未保存字段：在页签上标小圆点，避免切页后漏看别的页的改动 */
const dirtySectionIds = $derived.by(() => {
	const ids = new Set<string>();
	for (const path of editor.dirtyPaths) {
		const id = sectionIdForPath(allSections, path);
		if (id) ids.add(id);
	}
	return ids;
});

// 切换配置项后分组换了，高亮回到第一段（否则会停在上一页的 id 上）
$effect(() => {
	const ids = sectionChips.map((section) => section.id);
	if (!ids.length) return;
	if (!ids.includes(activeSection)) activeSection = ids[0];
});

/** 从脏清单 / 字段搜索跳过来时，自动切到该字段所在的页签 */
$effect(() => {
	const path = editor.flashPath;
	if (!path || !tabMode) return;
	const id = sectionIdForPath(allSections, path);
	if (id) {
		activeSection = id;
		/* 手机端从章节列表或别的章节页跳来时，离开章节列表展示目标章节页 */
		mobileSectionList = false;
	}
});

/** 点页签：切换挂载的 section，并把滚动区复位到顶部 */
function selectSection(id: string) {
	activeSection = id;
	bodyEl?.scrollTo({ top: 0, behavior: "smooth" });
}

/** 单页模式点 chips：把该分组滚到内容区顶部 */
function scrollToSection(id: string) {
	if (!bodyEl) return;
	const target = bodyEl.querySelector<HTMLElement>(
		`[data-config-section="${CSS.escape(id)}"]`,
	);
	if (!target) return;
	const offset =
		target.getBoundingClientRect().top -
		bodyEl.getBoundingClientRect().top +
		bodyEl.scrollTop -
		4;
	bodyEl.scrollTo({ top: offset, behavior: "smooth" });
	activeSection = id;
}

const activeSectionTitle = $derived(
	sectionChips.find((section) => section.id === activeSection)?.title ?? "",
);
/** 手机端字段页标题：多章节时是当前章节名，单页配置仍是配置项名 */
const detailHeadTitle = $derived(tabMode ? activeSectionTitle || title : title);

/** 字段搜索命中：先切到目标页签，等 DOM 挂载后再让宿主滚动 + 高亮 */
async function jumpToField(path: string) {
	if (tabMode) {
		const id = sectionIdForPath(allSections, path);
		if (id && (id !== activeSection || mobileSectionList)) {
			activeSection = id;
			mobileSectionList = false;
			await tick();
		}
	}
	onJumpToField?.(path);
}

/** 滚动时高亮「最后一个越过内容区顶部的分组」；页签模式不需要滚动联动 */
function updateActiveSection() {
	if (!bodyEl || tabMode) return;
	const top = bodyEl.getBoundingClientRect().top + 12;
	let current = sectionChips[0]?.id ?? "";
	for (const el of bodyEl.querySelectorAll<HTMLElement>(
		"[data-config-section]",
	)) {
		if (el.getBoundingClientRect().top <= top) {
			current = el.dataset.configSection ?? current;
		}
	}
	if (current && current !== activeSection) activeSection = current;
}
</script>

{#snippet editorPane()}
	<SettingsEditor
		item={editor.item}
		data={editor.data}
		error={editor.error}
		isLoading={editor.isLoading}
		hints={editor.hints}
		dirtyPaths={editor.dirtyPaths}
		flashPath={editor.flashPath}
		baseline={editor.baseline}
		{activeSectionId}
		onUpdate={editor.onUpdate}
		onRetry={editor.onRetry}
	/>
{/snippet}

{#snippet saveBar()}
	<ConfigSaveBar {...savebar} />
{/snippet}

{#snippet sectionNav()}
	<!-- 章节导航：页签模式一次只渲染一个 section，单页模式仅作锚点加速入口 -->
	{#if sectionChips.length > 1}
		<nav
			class="section-chips"
			class:tabs={tabMode}
			role={tabMode ? "tablist" : undefined}
			aria-label={i18n(I18nKey.configSectionNav)}
		>
			{#each sectionChips as section (section.id)}
				<button
					type="button"
					class="section-chip"
					class:active={activeSection === section.id}
					role={tabMode ? "tab" : undefined}
					aria-selected={tabMode
						? activeSection === section.id
						: undefined}
					aria-current={!tabMode && activeSection === section.id
						? "location"
						: undefined}
					onclick={() =>
						tabMode
							? selectSection(section.id)
							: scrollToSection(section.id)}
				>
					{section.title}
					{#if dirtySectionIds.has(section.id)}
						<span
							class="section-chip-dot"
							title={i18n(I18nKey.secretsUnsaved)}
						></span>
					{/if}
				</button>
			{/each}
		</nav>
	{/if}
{/snippet}

{#snippet searchBox(query: string, onQuery: (value: string) => void)}
	<!-- 桌面在 rail 顶部，窄屏在配置项下拉上方：同一个搜索框，两处只是位置不同 -->
	<div class="settings-rail-search">
		<Icon icon="material-symbols:search-rounded" />
		<input
			type="search"
			placeholder={i18n(I18nKey.adminSearch)}
			aria-label={i18n(I18nKey.configSearchLabel)}
			value={query}
			oninput={(e) => onQuery(e.currentTarget.value)}
		/>
		{#if query}
			<button
				type="button"
				class="rail-search-clear"
				aria-label={i18n(I18nKey.postSearchClear)}
				onclick={() => onQuery("")}
			>
				<Icon icon="material-symbols:close-rounded" />
			</button>
		{/if}
	</div>
{/snippet}

{#if nav}
	{@const railNav = nav}
	<div
		class="settings-workspace card-base"
		class:mobile-list={mobileList}
		class:section-list={tabMode && mobileSectionList}
		class:has-dirty={savebar.dirty}
	>
		<PageHeader {title} meta={intro} />
		<div class="settings-mobile-index">
			<div class="settings-mobile-search">
				{@render searchBox(railNav.query, railNav.onQuery)}
			</div>
			<nav aria-label={i18n(I18nKey.adminSettings)}>
				{#each railNav.groups as group (group.id)}
					<section class="settings-mobile-group">
						<h2>{i18n(group.labelKey)}</h2>
						<div class="settings-mobile-card">
							{#each group.items as tab (tab.id)}
								<button
									type="button"
									class="settings-mobile-item"
									onclick={() => selectMobileItem(tab.id)}
								>
									<Icon
										icon={railNav.icons[tab.id]?.outline ??
											"material-symbols:tune"}
									/>
									<span class="settings-mobile-item-label">
										{i18n(tab.labelKey)}
									</span>
									<Icon icon="material-symbols:chevron-right-rounded" />
								</button>
							{/each}
						</div>
					</section>
				{:else}
					<p class="settings-rail-empty">{i18n(I18nKey.adminNoResults)}</p>
				{/each}
			</nav>
		</div>
		{#if tabMode}
			<div class="settings-mobile-section-index">
				<div class="settings-mobile-detail-head">
					<button
						type="button"
						class="ui-btn ui-btn-ghost"
						aria-label={i18n(I18nKey.adminSettings)}
						onclick={backToMobileList}
					>
						<Icon icon="material-symbols:arrow-back" />
					</button>
					<h2>{title}</h2>
				</div>
				<nav
					class="settings-mobile-sections"
					aria-label={i18n(I18nKey.configSectionNav)}
				>
					{#each allSections as section (section.id)}
						<button
							type="button"
							class="settings-mobile-item"
							onclick={() => openMobileSection(section.id)}
						>
							<span class="settings-mobile-item-label">
								{section.title}
								{#if dirtySectionIds.has(section.id)}
									<span
										class="section-chip-dot"
										title={i18n(I18nKey.secretsUnsaved)}
									></span>
								{/if}
							</span>
							<Icon icon="material-symbols:chevron-right-rounded" />
						</button>
					{/each}
				</nav>
			</div>
		{/if}
		<div class="settings-main">
			<!-- 20 多个配置项竖排会占满左侧一列，分组标题给出结构；
			     窄屏换成一个下拉，避免横向裁切（旧 tab 栏的毛病） -->
			<nav class="settings-rail" aria-label={i18n(I18nKey.adminSettings)}>
				{@render searchBox(railNav.query, railNav.onQuery)}
				{#each railNav.groups as group (group.id)}
					<p
						class="settings-rail-group"
						class:active={railNav.activeGroup === group.id}
					>
						{i18n(group.labelKey)}
					</p>
					{#each group.items as tab (tab.id)}
						<button
							type="button"
							class="settings-rail-item"
							class:active={railNav.active === tab.id}
							aria-current={railNav.active === tab.id ? "page" : undefined}
							tabindex={railNav.tabStop === tab.id ? 0 : -1}
							data-rail-item={tab.id}
							onclick={() => railNav.onSelect(tab.id)}
							onkeydown={(e) => railNav.onKeydown(e, tab.id)}
						>
							<Icon
								icon={railNav.icons[tab.id]?.[
									railNav.active === tab.id ? "solid" : "outline"
								] ?? "material-symbols:tune"} />
							{i18n(tab.labelKey)}
						</button>
					{/each}
				{:else}
					<p class="settings-rail-empty">{i18n(I18nKey.adminNoResults)}</p>
				{/each}
			</nav>

			<div class="settings-pane">
				<div class="settings-mobile-detail-head">
					<button
						type="button"
						class="ui-btn ui-btn-ghost"
						aria-label={i18n(
							tabMode ? I18nKey.configSectionNav : I18nKey.adminSettings,
						)}
						onclick={tabMode ? backToSectionList : backToMobileList}
					>
						<Icon icon="material-symbols:arrow-back" />
					</button>
					<h2>{detailHeadTitle}</h2>
				</div>
				{@render sectionNav()}
				<div
					class="settings-body"
					bind:this={bodyEl}
					onscroll={updateActiveSection}
				>
					{#if fieldMatches.length > 0}
						<!-- rail 搜索同时匹配当前配置项的字段：命中即定位并高亮 -->
						<div class="field-results">
							<p class="field-results-title">
								{i18n(I18nKey.configFieldResults).replace(
									"{count}",
									String(fieldMatches.length),
								)}
							</p>
							{#each fieldMatches as field (field.path)}
								<button
									type="button"
									class="field-result"
									onclick={() => void jumpToField(field.path)}
								>
									<span class="field-result-label">{field.label}</span>
									<span class="field-result-path">{field.path}</span>
									{#if field.hint}
										<span class="field-result-hint">{field.hint}</span>
									{/if}
								</button>
							{/each}
						</div>
					{/if}
					{#if remote}
						<!-- 线上环境的生效方式与保存栏共用同一份状态（savebar.runtime），
						     避免「顶部说即时生效、底部说需重建」这种自相矛盾 -->
						<div class="settings-remote-banner">
							<Icon icon="material-symbols:cloud-sync" />
							<span>{i18n(
								savebar.runtime
									? I18nKey.configRemoteBannerRuntime
									: I18nKey.configRemoteBanner,
							)}</span>
						</div>
					{/if}
					{@render editorPane()}
				</div>
			</div>
		</div>
		{@render saveBar()}
	</div>
{:else}
	<AdminPage {title} {intro}>
		{@render editorPane()}
		{#snippet footer()}
			{@render saveBar()}
		{/snippet}
	</AdminPage>
{/if}

<style>
	/* ── 工作区容器 ──
	   与前台一致：页面底是 --page-bg，工作区是一张 card-base 卡片（--card-bg）。
	   分组靠标题与间距分层，数组项用卡内次级表面（--btn-regular-bg）。
	   关键：必须有确定高度（height:100% + min-height:0），
	   否则高度被内容撑开，.settings-body 的 flex:1 拿不到可分配空间，
	   overflow-y:auto 失效，滚动会落到外层 .admin-content 上。 */
	.settings-workspace {
		display: flex;
		flex-direction: column;
		/* 用视口变量而不是 100%：窄屏 .admin-content 是 flex 分配高度，
		   百分比在 display: contents 链路里解析不到，页面会缩成内容高 */
		height: var(--admin-viewport-h, calc(100vh - 3rem));
		min-height: 0;
		overflow: hidden;
		padding: 0;
	}

	/* ── 设置页左侧导航 ──
	   20 多个配置项横排必溢出（旧的 tab 栏被裁掉 9 项且滚动条不可见），改为竖排 + 分组：
	   左列固定宽度独立滚动，右侧内容区自己滚，保存栏常驻底部。 */
	.settings-main {
		display: flex;
		flex: 1;
		min-height: 0;
	}

	/* 内容区：设置页自己的滚动区域；子项 flex-shrink:0 防压缩。 */
	.settings-body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		scrollbar-gutter: stable;
		display: flex;
		flex-direction: column;
		gap: 1rem;
		/* 桌面 1.5rem，窄屏由 .admin-layout 把两个 token 收到 1rem */
		padding: var(--admin-block-gap, 1.5rem) var(--admin-gutter, 1.5rem);
	}

	.settings-body > :global(*) {
		flex-shrink: 0;
	}

	.settings-rail {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		width: 13.5rem;
		flex-shrink: 0;
		padding: 0.75rem 0.75rem 1rem var(--admin-gutter, 1.5rem);
		border-right: 1px solid var(--line-divider);
		overflow-y: auto;
		overscroll-behavior: contain;
		/* 20 多项必然滚出可视区，滚动条必须看得见：覆盖式滚动条在桌面端
		   等于把「下面还有内容」这件事藏起来（旧 tab 栏失败的原因） */
		scrollbar-width: thin;
		scrollbar-color: var(--line-color) transparent;
		/* 末尾 20px 渐隐：滚动条在部分平台是覆盖式的、抓不到，
		   这层渐变是「下面还有内容」的兜底提示 */
		-webkit-mask-image: linear-gradient(
			to bottom,
			#000 calc(100% - 20px),
			transparent 100%
		);
		mask-image: linear-gradient(
			to bottom,
			#000 calc(100% - 20px),
			transparent 100%
		);
	}

	/* 搜索框：rail 顶部，占满窄列 */
	.settings-rail-search {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-bottom: 0.75rem;
		padding: 0.5rem 0.5rem;
		border: 1px solid var(--admin-input-border);
		border-radius: 0.75rem;
		background: var(--admin-input-bg);
		transition: background-color 0.15s, border-color 0.15s;
	}

	.settings-rail-search:hover {
		background: var(--admin-input-bg-hover);
	}

	.settings-rail-search:focus-within {
		border-color: var(--primary);
		background: var(--admin-input-bg-focus);
	}

	.settings-rail-search :global(.inline-icon) {
		font-size: 16px;
		color: var(--content-meta);
	}

	.settings-rail-search input {
		flex: 1;
		min-width: 0;
		border: none;
		background: none;
		font-size: var(--admin-fs-meta, 12px);
		color: var(--deep-text);
		outline: none;
		/* 原生清除按钮在部分主题下渲染成渐变色块，隐藏并换成图标库按钮 */
		-webkit-appearance: none;
		appearance: none;
	}

	.settings-rail-search input::-webkit-search-cancel-button {
		-webkit-appearance: none;
		appearance: none;
	}

	.rail-search-clear {
		display: grid;
		place-items: center;
		width: 1.25rem;
		height: 1.25rem;
		padding: 0;
		border: none;
		background: none;
		color: var(--content-meta);
		cursor: pointer;
	}

	.rail-search-clear :global(.inline-icon) {
		font-size: 14px;
	}

	/* 组标题：数据级字号，只做结构提示，不参与点击。
	   20 多项在 900px 高下必然滚出可视区，标题吸顶让人始终知道自己在哪一组。 */
	.settings-rail-group {
		position: sticky;
		top: 0;
		z-index: 1;
		margin: 0.5rem 0 0.25rem;
		padding: 0.25rem 0.5rem;
		background: var(--admin-inset-surface);
		-webkit-backdrop-filter: var(--admin-inset-blur);
		backdrop-filter: var(--admin-inset-blur);
		font-size: var(--admin-fs-data, 11px);
		letter-spacing: 0.04em;
		color: var(--content-meta);
	}

	/* 组标题高亮：仅文字变色，不带背景——与可点击的页面项区分开 */
	.settings-rail-group.active {
		color: var(--primary);
	}

	.settings-rail-group:first-child {
		margin-top: 0.25rem;
	}

	/* 导航项与主侧栏 .nav-item 共用同一组值：同一个「当前在哪一项」，
	   两套尺寸和两档选中浓度只会让人以为是两种状态。rail 只保留自己拥有的
	   部分（固定宽度、分组标题、搜索槽）。 */
	.settings-rail-item {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		width: 100%;
		padding: 0.5rem 0.5rem;
		border: none;
		border-radius: var(--radius-xl);
		background: none;
		color: color-mix(in srgb, var(--deep-text) 78%, transparent);
		font: inherit;
		font-size: var(--admin-fs-body, 14px);
		font-weight: 500;
		text-align: left;
		cursor: pointer;
		transition:
			background-color 0.15s,
			color 0.15s;
	}

	.settings-rail-item:hover {
		background: var(--btn-regular-bg);
		color: var(--deep-text);
	}

	.settings-rail-item.active {
		background: color-mix(in oklab, var(--primary) 18%, transparent);
		/* 选中态与主侧栏 .nav-item.active 一致：主色文字 + 600 字重。
		   亮色后台主色已压到 oklch(0.50)，在 18% 主色浅底上约 4.8:1；
		   暗色 0.75 主色约 5.2:1，两主题都不必退回深墨色。 */
		color: var(--primary);
		font-weight: 600;
	}

	.settings-rail-item:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: -2px;
	}

	.settings-rail-item :global(.inline-icon) {
		font-size: 15px;
		line-height: 1;
		flex-shrink: 0;
	}

	.settings-rail-empty {
		margin: 0.25rem 0;
		font-size: var(--admin-fs-meta, 12px);
		color: var(--content-meta);
	}

	.settings-rail::-webkit-scrollbar {
		width: 8px;
	}

	.settings-rail::-webkit-scrollbar-thumb {
		border-radius: 4px;
		background: var(--line-color);
	}

	.settings-rail::-webkit-scrollbar-track {
		background: transparent;
	}

	.settings-pane {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-width: 0;
		min-height: 0;
	}

	/* ── 章节导航 ──
	   常驻在滚动区之上（不是 sticky 在滚动区内）：这样不必用负边距把底色
	   铺到内容区留白上，滚动内容也不会从 chips 两侧的空隙里穿过。
	   页签模式（.tabs）贴合底部一条细线，明确「切换页面」而非锚点跳转。 */
	.section-chips {
		display: flex;
		gap: 0.5rem;
		flex-shrink: 0;
		padding: 0.75rem var(--admin-gutter, 1.5rem) 0;
		overflow-x: auto;
		overscroll-behavior-x: contain;
		scrollbar-width: none;
	}

	.section-chips.tabs {
		gap: 0.25rem;
		padding-bottom: 0;
		border-bottom: 1px solid var(--line-divider);
	}

	.section-chips::-webkit-scrollbar {
		display: none;
	}

	.section-chip {
		flex: 0 0 auto;
		padding: 0.25rem 0.75rem;
		border: 1px solid var(--line-divider);
		border-radius: 999px;
		background: var(--card-bg);
		color: color-mix(in srgb, var(--deep-text) 78%, transparent);
		font: inherit;
		font-size: var(--admin-fs-body, 14px);
		font-weight: 500;
		white-space: nowrap;
		cursor: pointer;
		transition:
			background-color 0.15s,
			color 0.15s,
			border-color 0.15s;
	}

	.section-chip:hover {
		background: var(--btn-regular-bg);
		color: var(--deep-text);
	}

	/* 选中态与主侧栏 / rail 同一组值：同一个「当前在哪一项」只该有一种浓度 */
	.section-chip.active {
		background: color-mix(in oklab, var(--primary) 18%, transparent);
		border-color: color-mix(in oklab, var(--primary) 35%, transparent);
		color: var(--deep-text);
		font-weight: 600;
	}

	/* 页签：去掉胶囊描边，选中态用底部主色条表达「当前页」 */
	.section-chips.tabs .section-chip {
		border: none;
		border-bottom: 2px solid transparent;
		border-radius: 0;
		background: none;
		padding: 0.5rem 0.75rem;
	}

	.section-chips.tabs .section-chip:hover {
		background: var(--btn-regular-bg);
	}

	.section-chips.tabs .section-chip.active {
		background: none;
		border-bottom-color: var(--primary);
	}

	.section-chip:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}

	/* 页签未保存圆点：提示其它页签也有未保存改动，避免切页后漏存 */
	.section-chip-dot {
		display: inline-block;
		flex-shrink: 0;
		width: 0.375rem;
		height: 0.375rem;
		margin-left: 0.5rem;
		vertical-align: middle;
		border-radius: 50%;
		background: var(--primary);
	}

	.settings-mobile-index,
	.settings-mobile-section-index,
	.settings-mobile-detail-head {
		display: none;
	}

	/* 手机端：配置目录 → 章节列表 → 章节字段页，三层都沿用「列表项 → 页面」结构。 */
	@media (max-width: 1023px) {
		.settings-rail,
		.section-chips {
			display: none;
		}

		.settings-mobile-index {
			display: flex;
			flex: 1;
			min-height: 0;
			flex-direction: column;
			overflow-y: auto;
			padding: 0 var(--admin-gutter, 16px) 16px;
		}

		.settings-mobile-section-index {
			display: flex;
			flex: 1;
			min-height: 0;
			flex-direction: column;
			overflow-y: auto;
		}

		.settings-mobile-section-index .settings-mobile-detail-head {
			position: sticky;
			top: 0;
			z-index: 2;
			background: var(--card-bg);
		}

		.settings-mobile-sections {
			display: flex;
			flex-direction: column;
			margin: 12px var(--admin-gutter, 16px) 16px;
			border-radius: var(--radius-large, 1rem);
			background: var(--admin-panel-surface);
			overflow: hidden;
		}

		.settings-workspace:not(.mobile-list) .settings-mobile-index,
		.settings-workspace.mobile-list .settings-main,
		.settings-workspace.mobile-list .settings-mobile-section-index,
		.settings-workspace:not(.section-list) .settings-mobile-section-index,
		.settings-workspace.section-list .settings-main {
			display: none;
		}

		.settings-workspace.mobile-list:not(.has-dirty) :global(.savebar),
		.settings-workspace.section-list:not(.has-dirty) :global(.savebar) {
			display: none;
		}

		.settings-mobile-search {
			position: sticky;
			top: 0;
			z-index: 2;
			padding: 12px 0;
			background: var(--card-bg);
		}

		.settings-mobile-search .settings-rail-search {
			margin: 0;
		}

		.settings-mobile-group h2 {
			margin: 16px 0 8px;
			font-size: var(--admin-fs-data, 11px);
			font-weight: 500;
			color: var(--content-meta);
		}

		.settings-mobile-group:first-child h2 {
			margin-top: 4px;
		}

		/* 设置组是独立卡片：组内条目不再逐行分隔，分组靠卡片间距与块级表面区分 */
		.settings-mobile-card {
			display: flex;
			flex-direction: column;
			border-radius: var(--radius-large, 1rem);
			background: var(--admin-panel-surface);
			overflow: hidden;
		}

		.settings-mobile-item {
			display: flex;
			align-items: center;
			gap: 12px;
			width: 100%;
			min-height: 48px;
			padding: 8px 12px;
			border: none;
			background: none;
			color: var(--deep-text);
			font: inherit;
			font-size: var(--admin-fs-body, 14px);
			font-weight: 500;
			text-align: left;
			cursor: pointer;
			transition: background-color 0.15s;
		}

		.settings-mobile-item:hover {
			background: var(--admin-panel-surface-hover);
		}

		.settings-mobile-item:active {
			background: var(--admin-panel-surface-active);
		}

		.settings-mobile-item-label {
			flex: 1;
			min-width: 0;
		}

		.settings-mobile-item :global(.inline-icon) {
			flex-shrink: 0;
			font-size: 20px;
			color: var(--content-meta);
		}

		.settings-mobile-item:focus-visible {
			outline: 2px solid var(--primary);
			outline-offset: -2px;
		}

		.settings-mobile-detail-head {
			display: flex;
			align-items: center;
			gap: 8px;
			flex-shrink: 0;
			/* 与全局移动顶栏同高、同内边距、同 36px 按钮 */
			height: 56px;
			padding: 10px var(--admin-gutter, 16px);
			border-bottom: 1px solid var(--line-divider);
		}

		.settings-mobile-detail-head h2 {
			flex: 1;
			min-width: 0;
			margin: 0;
			overflow: hidden;
			font-size: var(--admin-fs-item, 17px);
			font-weight: 600;
			color: var(--deep-text);
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		/* 24px 图标在 36px 按钮里居中，按钮外移 6px 让图标左缘落在 16px gutter 上 */
		.settings-mobile-detail-head .ui-btn:first-child {
			margin-left: -6px;
		}

		.settings-mobile-detail-head .ui-btn :global(.inline-icon) {
			font-size: 24px;
		}
	}

	/* 线上环境提示：说明这里改的是「最近一次发布时的配置」 */
	.settings-remote-banner {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.75rem 1rem;
		margin-bottom: 1rem;
		border-radius: 0.75rem;
		font-size: var(--admin-fs-body, 14px);
		line-height: 1.6;
		color: var(--content-meta);
		background: color-mix(in oklab, var(--primary) 8%, transparent);
	}

	.settings-remote-banner :global(.icon) {
		flex-shrink: 0;
		color: var(--primary);
	}

	/* ── 字段搜索结果 ──
	   行结构与脏清单一致（左标签、右路径与说明），保持在同一个视觉语汇里。 */
	.field-results {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		padding: 0.75rem;
		border-radius: var(--radius-large, 0.75rem);
		background: var(--admin-panel-surface);
	}

	.field-results-title {
		margin: 0 0 0.25rem;
		font-size: var(--admin-fs-meta, 12px);
		color: var(--content-meta);
	}

	.field-result {
		display: grid;
		grid-template-columns: 11rem minmax(0, 1fr);
		gap: 0.25rem 0.75rem;
		align-items: baseline;
		padding: 0.5rem;
		border: none;
		border-radius: 6px;
		background: transparent;
		font-family: inherit;
		text-align: left;
		cursor: pointer;
		transition: background-color 0.15s ease;
	}

	.field-result:hover {
		background: var(--btn-plain-bg-hover);
	}

	.field-result:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: -2px;
	}

	.field-result-label {
		font-size: var(--admin-fs-body, 14px);
		color: var(--deep-text);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.field-result-path {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--admin-fs-data, 11px);
		letter-spacing: 0.02em;
		color: var(--content-meta);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.field-result-hint {
		grid-column: 2;
		font-size: var(--admin-fs-meta, 12px);
		color: var(--content-meta);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* 窄屏：与脏清单同一条规则——标签一行，路径与说明另起一行 */
	@media (max-width: 768px) {
		.field-result {
			grid-template-columns: minmax(0, 1fr);
		}

		.field-result-path,
		.field-result-hint {
			grid-column: 1;
		}
	}

	/* Touch: raise the rail search input hit area to 44px (at the 14px root
	   font the input itself is only 24px high). */
	@media (max-width: 640px), (pointer: coarse) {
		.settings-rail-search {
			min-height: 44px;
			padding-block: 0;
		}

		.settings-rail-search input {
			min-height: 44px;
		}
	}
</style>
