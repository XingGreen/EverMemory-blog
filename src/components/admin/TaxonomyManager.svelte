<script lang="ts">
import { onMount } from "svelte";
import Icon from "@/components/common/Icon.svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import type { TaxonomyKind } from "@/utils/taxonomy";

/**
 * 分类 / 标签管理面板（单一工作台，左栏顶部切换 kind）
 *
 * 布局与交互严格对照参考项目 taxonomy-workspace / taxonomy-explorer /
 * taxonomy-posts 的 CSS 数值，技术栈按本项目重写。
 *
 * kind 仍由 props 传入作为初始值，但切换后由内部状态决定——参考项目的
 * taxonomy-explorer 也是用 taxonomy-mode-tabs 在同一面板里切，而不是两个页面。
 */
let {
	kind: initialKind,
	onNotify,
}: {
	kind: TaxonomyKind;
	onNotify: (message: string, type: "success" | "error") => void;
} = $props();

let kind = $state<TaxonomyKind>(initialKind);

/** mode-tabs 的无障碍标签 */
const modeTabsLabel = $derived(i18n(I18nKey.adminCategoriesAndTags));

const NAME_MAX = 40;
const PAGE_SIZE = 12;
const UNCATEGORIZED = "__uncategorized__";

type Entry = {
	name: string;
	kind: TaxonomyKind;
	count: number;
	publishedCount: number;
	uncategorized?: boolean;
};

type PostRow = {
	slug: string;
	title: string;
	category: string;
	tags: string[];
	published: string;
	updated: string | null;
	draft: boolean;
	pinned?: boolean;
};

type Scope = "all" | "published";
type SortKey = "updated" | "newest" | "oldest" | "title";

let entries = $state<Entry[]>([]);
let uncategorizedCount = $state(0);
let uncategorizedPublishedCount = $state(0);
let loading = $state(true);
let loadError = $state("");

let selectedName = $state("");
let navSearch = $state("");

let posts = $state<PostRow[]>([]);
let postsLoading = $state(false);
let postSearch = $state("");
let sortBy = $state<SortKey>("updated");
let scope = $state<Scope>("all");
let page = $state(1);

/* 窄屏采用「列表页 → 详情页」两层导航，桌面仍保留左右分栏 */
let isMobile = $state(false);
let mobileDetail = $state(false);
let mobileDetailPushed = $state(false);

let dialogMode = $state<"" | "create" | "edit" | "delete">("");
let dialogName = $state("");
let dialogOriginal = $state("");
let dialogBusy = $state(false);
let dialogError = $state("");
let dialogInputEl = $state<HTMLInputElement | null>(null);

const navEntries = $derived.by(() => {
	const base = entries
		.filter((e) => e.kind === kind)
		.filter((e) =>
			navSearch.trim()
				? e.name.toLowerCase().includes(navSearch.trim().toLowerCase())
				: true,
		);
	if (kind !== "category") return base;
	return [
		...base,
		{
			name: UNCATEGORIZED,
			kind: "category" as const,
			count: uncategorizedCount,
			publishedCount: uncategorizedPublishedCount,
			uncategorized: true,
		},
	];
});

const selectedEntry = $derived(navEntries.find((e) => e.name === selectedName));
const isUncategorized = $derived(selectedName === UNCATEGORIZED);

const scopedPosts = $derived.by(() => {
	if (!selectedName) return [];
	return posts.filter((p) => {
		if (isUncategorized) return !p.category;
		return kind === "category"
			? p.category === selectedName
			: p.tags.includes(selectedName);
	});
});

const visiblePosts = $derived.by(() => {
	let list = scopedPosts;
	if (scope === "published") list = list.filter((p) => !p.draft);
	if (postSearch.trim()) {
		const q = postSearch.trim().toLowerCase();
		list = list.filter(
			(p) =>
				p.title.toLowerCase().includes(q) || p.slug.toLowerCase().includes(q),
		);
	}
	const sorted = [...list];
	switch (sortBy) {
		case "newest":
			sorted.sort(
				(a, b) =>
					new Date(b.published).getTime() - new Date(a.published).getTime(),
			);
			break;
		case "oldest":
			sorted.sort(
				(a, b) =>
					new Date(a.published).getTime() - new Date(b.published).getTime(),
			);
			break;
		case "title":
			sorted.sort((a, b) => a.title.localeCompare(b.title));
			break;
		default:
			sorted.sort((a, b) => {
				const at = new Date(a.updated ?? a.published).getTime();
				const bt = new Date(b.updated ?? b.published).getTime();
				return bt - at;
			});
	}
	return sorted;
});

const totalPages = $derived(
	Math.max(1, Math.ceil(visiblePosts.length / PAGE_SIZE)),
);
const pagedPosts = $derived(
	visiblePosts.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
);

const publishedCount = $derived(scopedPosts.filter((p) => !p.draft).length);

function syncUrl(replace = true, state: Record<string, unknown> = {}) {
	const params = new URLSearchParams();
	const showName = !isMobile || mobileDetail;
	if (showName && selectedName) params.set("name", selectedName);
	if (page > 1) params.set("page", String(page));
	if (postSearch.trim()) params.set("q", postSearch.trim());
	if (sortBy !== "updated") params.set("sort", sortBy);
	if (scope !== "all") params.set("scope", scope);
	const qs = params.toString();
	const next = `${window.location.pathname}${qs ? `?${qs}` : ""}`;
	const cur = `${window.location.pathname}${window.location.search}`;
	if (next === cur) return;
	if (replace) {
		window.history.replaceState(window.history.state ?? state, "", next);
	} else {
		window.history.pushState(state, "", next);
	}
}

function readUrl() {
	const params = new URLSearchParams(window.location.search);
	const name = params.get("name");
	if (name) selectedName = name;
	const p = Number(params.get("page"));
	if (Number.isInteger(p) && p > 0) page = p;
	const q = params.get("q");
	if (q) postSearch = q;
	const s = params.get("sort");
	if (s === "newest" || s === "oldest" || s === "title" || s === "updated") {
		sortBy = s;
	}
	const sc = params.get("scope");
	if (sc === "published" || sc === "all") scope = sc;
}

async function load(silent = false) {
	if (!silent) loading = true;
	loadError = "";
	try {
		/* 不带 no-store 的话，浏览器会拿删除前的缓存，表现为「删了但列表没变」 */
		const res = await fetch("/api/admin/taxonomy/", { cache: "no-store" });
		const data = await res.json();
		if (!data.success) throw new Error(data.message || "load failed");
		entries = data.entries ?? [];
		uncategorizedCount = data.uncategorizedCount ?? 0;
		uncategorizedPublishedCount = data.uncategorizedPublishedCount ?? 0;
		const list = navEntries;
		if (!selectedName || !list.some((e) => e.name === selectedName)) {
			selectedName = list[0]?.name ?? "";
			page = 1;
		}
	} catch {
		loadError = i18n(I18nKey.taxonomyLoadFailed);
	} finally {
		if (!silent) loading = false;
	}
}

async function loadPosts() {
	postsLoading = true;
	try {
		const res = await fetch("/api/admin/posts/");
		const data = await res.json();
		if (!data.success) throw new Error("load failed");
		posts = data.posts ?? [];
	} catch {
		posts = [];
	} finally {
		postsLoading = false;
	}
}

function selectEntry(name: string) {
	selectedName = name;
	page = 1;
	postSearch = "";
	syncUrl(false);
}

function openEntry(name: string) {
	if (!isMobile) {
		selectEntry(name);
		return;
	}
	selectedName = name;
	page = 1;
	postSearch = "";
	mobileDetail = true;
	mobileDetailPushed = true;
	syncUrl(false, { taxonomyDetail: true });
}

function closeMobileDetail() {
	if (mobileDetailPushed) {
		window.history.back();
		return;
	}
	mobileDetail = false;
	syncUrl();
}

function handlePopState(event: PopStateEvent) {
	if (!isMobile) return;
	const state = event.state as { taxonomyDetail?: boolean } | null;
	const inDetail = Boolean(state?.taxonomyDetail);
	mobileDetail = inDetail;
	if (!inDetail) mobileDetailPushed = false;
}

/**
 * 切换分类 / 标签。
 *
 * 两边的数据其实都已经在内存里：`/api/admin/taxonomy/` 一次返回 category + tag
 * 两类 entries，`/api/admin/posts/` 一次返回全部文章（列表由 scopedPosts 按选中项
 * 过滤）。所以切换不需要任何网络请求，只要重选该维度的第一项并清掉上一维度的
 * 搜索/分页状态——与参考项目点 mode-tab 的行为一致。
 */
function switchKind(next: TaxonomyKind) {
	if (next === kind) return;
	kind = next;
	navSearch = "";
	postSearch = "";
	page = 1;
	selectedName = navEntries[0]?.name ?? "";
	syncUrl();
}

function changeScope(next: Scope) {
	scope = next;
	page = 1;
	syncUrl();
}

function changeSort(next: SortKey) {
	sortBy = next;
	page = 1;
	syncUrl();
}

function changePage(next: number) {
	if (next < 1 || next > totalPages) return;
	page = next;
	syncUrl();
}

function clearPostSearch() {
	postSearch = "";
	page = 1;
	syncUrl();
}

function openCreate() {
	dialogMode = "create";
	dialogName = "";
	dialogOriginal = "";
	dialogError = "";
	void focusDialogInput();
}

function openEdit(name: string) {
	if (name === UNCATEGORIZED) return;
	dialogMode = "edit";
	dialogName = name;
	dialogOriginal = name;
	dialogError = "";
	void focusDialogInput();
}

/* 删除确认独立成叠加弹窗：原来的做法是把 dialogMode 改成 "delete"，
   等于把重命名/新建弹窗替换掉；用户要求保留原弹窗、确认框叠在上面。 */
let deleteTarget = $state<{ name: string; count: number } | null>(null);
let deleteBusy = $state(false);
let deleteError = $state("");

function openDelete(name: string) {
	/* 静默返回会让人以为按钮坏了：这是默认项，本来就删不掉，得说一声 */
	if (name === UNCATEGORIZED) {
		onNotify("「未分类」是默认项，不能删除", "error");
		return;
	}
	deleteTarget = {
		name,
		count: entries.find((e) => e.name === name)?.count ?? 0,
	};
	deleteError = "";
}

function closeDelete() {
	if (deleteBusy) return;
	deleteTarget = null;
	deleteError = "";
}

/** 确认删除：叠加弹窗的独立提交，不走 dialogMode 分支 */
async function confirmDelete() {
	const target = deleteTarget;
	if (!target) return;
	const name = target.name;
	deleteBusy = true;
	deleteError = "";
	try {
		const res = await fetch("/api/admin/taxonomy/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ action: "delete", kind, name }),
		});
		const data = await res.json();
		if (!data.success) {
			/* 后台已经没有了：这不是失败，是前端数据过期。
			   直接跟着清掉，别让幽灵条目反复要求用户删除。 */
			if (data.code === "NOT_FOUND") {
				entries = entries.filter((e) => e.name !== name);
				if (selectedName === name) selectedName = "";
				deleteTarget = null;
				onNotify(i18n(I18nKey.taxonomyDeleted), "success");
				await load();
				return;
			}
			deleteError = data.message || "failed";
			return;
		}
		onNotify(i18n(I18nKey.taxonomyDeleted), "success");
		/* 先从本地数组移除：不等网络往返，列表立刻消失。
		   随后的 load() 只做校准，即使它失败也不会让条目「复活」。 */
		entries = entries.filter((e) => e.name !== name);
		/* 只在删掉的正是当前选中项时清空右侧；否则会把无关的选择一起清掉，
		   看起来像是整页刷新了。 */
		if (selectedName === name) selectedName = "";
		deleteTarget = null;
		await load();
		await loadPosts();
		syncUrl();
	} catch {
		deleteError = i18n(I18nKey.taxonomyLoadFailed);
	} finally {
		deleteBusy = false;
	}
}

async function focusDialogInput() {
	await Promise.resolve();
	dialogInputEl?.focus();
	dialogInputEl?.select();
}

function closeDialog() {
	if (dialogBusy) return;
	dialogMode = "";
	dialogError = "";
}

async function submitDialog() {
	dialogError = "";
	const name = dialogName.trim();

	if (dialogMode !== "delete") {
		if (!name) {
			dialogError = i18n(I18nKey.taxonomyNameRequired);
			return;
		}
		if (name.length > NAME_MAX) {
			dialogError = i18n(I18nKey.taxonomyNameTooLong).replace(
				"{max}",
				String(NAME_MAX),
			);
			return;
		}
		const dup = entries.some(
			(e) =>
				e.kind === kind &&
				e.name === name &&
				!(dialogMode === "edit" && e.name === dialogOriginal),
		);
		if (dup) {
			dialogError = i18n(I18nKey.taxonomyNameExists);
			return;
		}
	}

	dialogBusy = true;
	try {
		const payload =
			dialogMode === "create"
				? { action: "create", kind, name }
				: dialogMode === "edit"
					? { action: "rename", kind, name: dialogOriginal, newName: name }
					: { action: "delete", kind, name: dialogOriginal };

		const res = await fetch("/api/admin/taxonomy/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(payload),
		});
		const data = await res.json();
		if (!data.success) {
			dialogError = data.message || "failed";
			return;
		}
		onNotify(
			dialogMode === "create"
				? i18n(I18nKey.taxonomyCreated)
				: dialogMode === "edit"
					? i18n(I18nKey.taxonomyRenamed)
					: i18n(I18nKey.taxonomyDeleted),
			"success",
		);
		if (dialogMode === "edit") selectedName = name;
		if (dialogMode === "delete") selectedName = "";
		dialogMode = "";
		await load();
		await loadPosts();
		syncUrl();
	} catch {
		dialogError = i18n(I18nKey.taxonomyLoadFailed);
	} finally {
		dialogBusy = false;
	}
}

function formatDate(iso: string): string {
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return "";
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
		d.getDate(),
	).padStart(2, "0")}`;
}

$effect(() => {
	void load();
	void loadPosts();
	readUrl();
});

onMount(() => {
	const mq = window.matchMedia("(max-width: 1023px)");
	const sync = () => {
		isMobile = mq.matches;
		if (!isMobile) {
			mobileDetail = false;
			mobileDetailPushed = false;
		}
	};
	sync();
	if (isMobile && new URLSearchParams(window.location.search).get("name")) {
		mobileDetail = true;
	}
	mq.addEventListener("change", sync);
	window.addEventListener("popstate", handlePopState);
	return () => {
		mq.removeEventListener("change", sync);
		window.removeEventListener("popstate", handlePopState);
	};
});

/* 在别处改过数据（另一个标签页、后台脚本、直接改文件）之后回到本页，
   列表不该还停在旧状态。静默校准，不闪 loading。 */
$effect(() => {
	const onVisible = () => {
		if (document.visibilityState === "visible") void load(true);
	};
	document.addEventListener("visibilitychange", onVisible);
	return () => document.removeEventListener("visibilitychange", onVisible);
});
</script>

<div
	class="taxonomy-browser"
	class:mobile-detail={isMobile && mobileDetail}
>
	<aside class="taxonomy-explorer">
		<div class="taxonomy-mode-tabs" role="group" aria-label={modeTabsLabel}>
			<button
				type="button"
				aria-pressed={kind === "category"}
				onclick={() => switchKind("category")}
			>
				{i18n(I18nKey.adminCategories)}
			</button>
			<button
				type="button"
				aria-pressed={kind === "tag"}
				onclick={() => switchKind("tag")}
			>
				{i18n(I18nKey.adminTags)}
			</button>
		</div>

		<div class="taxonomy-nav-search taxonomy-search">
			<Icon icon="material-symbols:search" class="search-icon" />
			<input
				type="search"
				bind:value={navSearch}
				placeholder={i18n(I18nKey.taxonomySearch)}
				aria-label={i18n(I18nKey.taxonomySearch)}
			/>
		</div>

		{#if !loading && !loadError}
			<p class="taxonomy-nav-summary">
				{kind === "category"
					? i18n(I18nKey.allCategories)
					: i18n(I18nKey.allTags)} · {navEntries.length}
			</p>
		{/if}

		<div class="taxonomy-nav-scroll">
			{#if loading}
				<div class="nav-state">
					<Icon icon="material-symbols:progress-activity" class="spin" />
				</div>
			{:else if loadError}
				<div class="nav-state error">
					<span>{loadError}</span>
					<button class="ui-btn ui-btn-soft" type="button" onclick={load}>
						{i18n(I18nKey.secretsReload)}
					</button>
				</div>
			{:else if navEntries.length === 0}
				<p class="taxonomy-nav-empty">
					{navSearch.trim()
						? i18n(I18nKey.taxonomyNoMatch)
						: i18n(I18nKey.taxonomyEmpty)}
				</p>
			{:else}
				{#each navEntries as entry (entry.name)}
					{#if entry.uncategorized}
						<div class="taxonomy-uncategorized">
							<button
								class="taxonomy-nav-item"
								type="button"
								aria-pressed={selectedName === entry.name}
								onclick={() => openEntry(entry.name)}
							>
								<span class="taxonomy-nav-name"
									>{i18n(I18nKey.taxonomyUncategorized)}</span
								>
								<span class="taxonomy-nav-count">
									{entry.count}
									{#if entry.publishedCount > 0 && entry.count === 0}
										<small>
											{i18n(I18nKey.taxonomyPublishedShort).replace(
												"{count}",
												String(entry.publishedCount),
											)}
										</small>
									{/if}
								</span>
								<Icon
									icon="material-symbols:chevron-right-rounded"
									class="taxonomy-nav-chevron"
								/>
							</button>
						</div>
					{:else}
						<button
							class="taxonomy-nav-item"
							type="button"
							aria-pressed={selectedName === entry.name}
							onclick={() => openEntry(entry.name)}
						>
							<span class="taxonomy-nav-name"
								>{kind === "tag" ? `#${entry.name}` : entry.name}</span
							>
							<span class="taxonomy-nav-count">
								{entry.count}
								{#if entry.publishedCount > 0 && entry.count === 0}
									<small>
										{i18n(I18nKey.taxonomyPublishedShort).replace(
											"{count}",
											String(entry.publishedCount),
										)}
									</small>
								{/if}
							</span>
							<Icon
								icon="material-symbols:chevron-right-rounded"
								class="taxonomy-nav-chevron"
							/>
						</button>
					{/if}
				{/each}
			{/if}
		</div>
	</aside>

	<section class="taxonomy-results">
		<header class="taxonomy-mobile-head">
			<button
				class="taxonomy-mobile-icon-btn"
				type="button"
				aria-label={i18n(I18nKey.paginationPrev)}
				onclick={closeMobileDetail}
			>
				<Icon icon="material-symbols:chevron-left-rounded" />
			</button>
			<h1>
				{isUncategorized
					? i18n(I18nKey.taxonomyUncategorized)
					: selectedName ||
						i18n(
							kind === "category" ? I18nKey.adminCategories : I18nKey.adminTags,
						)}
			</h1>
			{#if selectedName && !isUncategorized}
				<button
					class="taxonomy-mobile-icon-btn"
					type="button"
					aria-label={i18n(I18nKey.taxonomyRename)}
					aria-haspopup="dialog"
					onclick={() => openEdit(selectedName)}
				>
					<Icon icon="material-symbols:edit-outline" />
				</button>
			{/if}
		</header>
		<header class="taxonomy-selection-heading">
			<h2>
				{isUncategorized
					? i18n(I18nKey.taxonomyUncategorized)
					: selectedName ||
						i18n(
							kind === "category" ? I18nKey.adminCategories : I18nKey.adminTags,
						)}
			</h2>
			{#if selectedName && !isUncategorized}
				<button
					class="taxonomy-context-action"
					type="button"
					title={i18n(I18nKey.taxonomyRename)}
					aria-label={i18n(I18nKey.taxonomyRename)}
					aria-haspopup="dialog"
					onclick={() => openEdit(selectedName)}
				>
					<Icon icon="material-symbols:more-horiz" />
				</button>
			{/if}
		</header>

		{#if selectedName}
			<div class="taxonomy-scope-tabs" role="group">
				<button
					type="button"
					aria-pressed={scope === "all"}
					onclick={() => changeScope("all")}
				>
					{i18n(I18nKey.taxonomyScopeAll)} <span>{scopedPosts.length}</span>
				</button>
				<button
					type="button"
					aria-pressed={scope === "published"}
					onclick={() => changeScope("published")}
				>
					{i18n(I18nKey.taxonomyScopePublished)} <span>{publishedCount}</span>
				</button>
			</div>

			<p class="taxonomy-scope-hint">
				{scope === "all"
					? i18n(I18nKey.taxonomyScopeAllHint)
					: i18n(I18nKey.taxonomyScopePublishedHint)}
			</p>

			<div class="taxonomy-post-controls">
				<div class="taxonomy-search">
					<Icon icon="material-symbols:search" class="search-icon" />
					<input
						type="search"
						bind:value={postSearch}
						oninput={() => {
							page = 1;
							syncUrl();
						}}
						placeholder={i18n(I18nKey.taxonomySearch)}
						aria-label={i18n(I18nKey.taxonomySearch)}
					/>
					{#if postSearch}
						<button
							type="button"
							aria-label={i18n(I18nKey.taxonomyCancel)}
							onclick={clearPostSearch}
						>
							<Icon icon="material-symbols:close" />
						</button>
					{/if}
				</div>
				<div class="taxonomy-sort">
					<span>{i18n(I18nKey.taxonomySortLabel)}</span>
					<select
						class="taxonomy-sort-trigger"
						value={sortBy}
						onchange={(e) => changeSort(e.currentTarget.value as SortKey)}
					>
						<option value="updated">{i18n(I18nKey.postSortUpdated)}</option>
						<option value="newest">{i18n(I18nKey.postSortNewest)}</option>
						<option value="oldest">{i18n(I18nKey.postSortOldest)}</option>
						<option value="title">{i18n(I18nKey.postSortTitleAsc)}</option>
					</select>
				</div>
			</div>

			<div class="taxonomy-post-scroll">
				{#if !selectedName}
					<div class="taxonomy-empty">
						<Icon icon="material-symbols:tag" class="empty-icon" />
						<p>{i18n(I18nKey.taxonomyEmptyHint)}</p>
					</div>
				{:else if postsLoading}
					<div class="taxonomy-empty">
						<Icon icon="material-symbols:progress-activity" class="spin" />
					</div>
				{:else}
					<table class="post-list-table">
						<colgroup>
							<col class="post-list-title-col" />
							<col class="post-list-status-col" />
							<col class="post-list-date-col" />
							<col class="post-list-actions-col" />
						</colgroup>
						<thead>
							<tr>
								<th>{i18n(I18nKey.taxonomyPostTitle)}</th>
								<th>{i18n(I18nKey.taxonomyPostStatus)}</th>
								<th>
									{sortBy === "updated"
										? i18n(I18nKey.postSortUpdated)
										: i18n(I18nKey.postSortNewest)}
								</th>
								<th>{i18n(I18nKey.taxonomyPostActions)}</th>
							</tr>
						</thead>
						<tbody>
							{#each pagedPosts as post (post.slug)}
								<tr>
									<td>
										<div class="post-list-title-cell">
											<span class="post-list-pin">
												{#if post.pinned}
													<Icon icon="material-symbols:keep" />
												{/if}
											</span>
											<a
												class="post-list-title-link"
												href={`/admin/posts/edit/${post.slug}/`}
											>
												<strong>{post.title || i18n(I18nKey.taxonomyUntitled)}</strong>
												<span>{post.slug}</span>
											</a>
										</div>
									</td>
									<td>
										<span
											class="post-list-status"
											class:published={!post.draft}
											class:draft={post.draft}
										>
											{post.draft
												? i18n(I18nKey.taxonomyDraftBadge)
												: i18n(I18nKey.postPublished)}
										</span>
									</td>
									<td class="post-list-date">
										{#if post.updated ?? post.published}
											<time dateTime={post.updated ?? post.published}
												>{formatDate(post.updated ?? post.published)}</time
											>
										{:else}
											—
										{/if}
									</td>
									<td>
										<div class="post-list-row-actions">
											<a href={`/admin/posts/edit/${post.slug}/`}>
												{i18n(I18nKey.taxonomyEditPost)}
											</a>
										</div>
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
					{#if pagedPosts.length > 0}
						<div class="taxonomy-post-cards">
							{#each pagedPosts as post (post.slug)}
								<a
									class="taxonomy-post-card"
									href={`/admin/posts/edit/${post.slug}/`}
								>
									<span class="taxonomy-post-card-body">
										<span class="taxonomy-post-card-title">
											{#if post.pinned}
												<Icon
													icon="material-symbols:keep"
													class="taxonomy-post-card-pin"
												/>
											{/if}
											{post.title || i18n(I18nKey.taxonomyUntitled)}
										</span>
										<span class="taxonomy-post-card-slug">{post.slug}</span>
										<span class="taxonomy-post-card-meta">
											<span
												class="taxonomy-post-card-dot"
												class:draft={post.draft}
											></span>
											{post.draft
												? i18n(I18nKey.taxonomyDraftBadge)
												: i18n(I18nKey.postPublished)}
											{#if post.updated ?? post.published}
												· {formatDate(post.updated ?? post.published)}
											{/if}
										</span>
									</span>
									<Icon
										icon="material-symbols:chevron-right-rounded"
										class="taxonomy-post-card-chevron"
									/>
								</a>
							{/each}
						</div>
					{/if}
					{#if visiblePosts.length === 0}
						<div class="taxonomy-empty">
							<Icon icon="material-symbols:menu-book" class="empty-icon" />
							<p>
								{postSearch.trim()
									? i18n(I18nKey.taxonomyNoMatch)
									: i18n(I18nKey.taxonomyNoPosts)}
							</p>
							{#if postSearch.trim()}
								<button class="ui-btn ui-btn-ghost ui-btn-sm" type="button" onclick={clearPostSearch}>
									{i18n(I18nKey.taxonomyClearFilters)}
								</button>
							{:else}
								<a href="/admin/posts/">{i18n(I18nKey.adminPosts)}</a>
							{/if}
						</div>
					{/if}
				{/if}
			</div>

			{#if selectedName && visiblePosts.length > 0}
				<footer class="taxonomy-post-footer">
					{#if totalPages > 1}
						<div class="taxonomy-pager">
							<button
								class="taxonomy-context-action"
								type="button"
								disabled={page <= 1}
								aria-label={i18n(I18nKey.paginationPrev)}
								onclick={() => changePage(page - 1)}
							>
								<Icon icon="material-symbols:chevron-left" />
							</button>
							<span>{page} / {totalPages}</span>
							<button
								class="taxonomy-context-action"
								type="button"
								disabled={page >= totalPages}
								aria-label={i18n(I18nKey.paginationNext)}
								onclick={() => changePage(page + 1)}
							>
								<Icon icon="material-symbols:chevron-right" />
							</button>
						</div>
					{:else}
						<span>
							{i18n(I18nKey.taxonomyPostCount).replace(
								"{count}",
								String(visiblePosts.length),
							)}
						</span>
					{/if}
				</footer>
			{/if}
		{/if}
	</section>
</div>

{#if dialogMode}
	<div
		class="modal-overlay ui-modal-overlay"
		role="dialog"
		aria-modal="true"
		tabindex="-1"
		onclick={(e) => {
			if (e.target === e.currentTarget) closeDialog();
		}}
		onkeydown={(e) => {
			if (e.key === "Escape") closeDialog();
		}}
	>
		<div class="modal-card card-base">
			<div class="modal-head">
				<h3 class="ui-modal-title">
					{dialogMode === "create"
						? i18n(I18nKey.taxonomyCreateTitle)
						: dialogMode === "edit"
							? i18n(I18nKey.taxonomyRenameTitle)
							: i18n(I18nKey.taxonomyDeleteTitle)}
				</h3>
			</div>

			{#if dialogMode === "delete"}
				<p class="modal-desc">
					{i18n(I18nKey.taxonomyDeleteConfirm)
						.replace("{name}", dialogOriginal)
						.replace(
							"{count}",
							String(
								entries.find(
									(e) => e.kind === kind && e.name === dialogOriginal,
								)?.count ?? 0,
							),
						)}
				</p>
				{#if kind === "category"}
					<p class="modal-hint">
						{i18n(I18nKey.taxonomyDeleteToUncategorized)}
					</p>
				{/if}
				{#if dialogError}
					<p class="modal-error">{dialogError}</p>
				{/if}
				<div class="modal-actions ui-modal-footer">
					<button
						class="ui-btn ui-btn-soft"
						type="button"
						onclick={closeDialog}
						disabled={dialogBusy}
					>
						{i18n(I18nKey.taxonomyCancel)}
					</button>
					<button
						class="ui-btn ui-btn-primary danger"
						type="button"
						onclick={submitDialog}
						disabled={dialogBusy}
					>
						{dialogBusy
							? i18n(I18nKey.taxonomySaving)
							: i18n(I18nKey.taxonomyDelete)}
					</button>
				</div>
			{:else}
				<form
					onsubmit={(e) => {
						e.preventDefault();
						void submitDialog();
					}}
				>
					<label class="modal-field">
						<span>{i18n(I18nKey.taxonomyNameLabel)}</span>
						<input
							class="ui-input"
							bind:this={dialogInputEl}
							type="text"
							bind:value={dialogName}
							maxlength={NAME_MAX}
							placeholder={i18n(I18nKey.taxonomyNamePlaceholder)}
							disabled={dialogBusy}
						/>
					</label>
					{#if dialogError}
						<p class="modal-error">{dialogError}</p>
					{/if}
					<div class="modal-actions ui-modal-footer">
						{#if dialogMode === "edit"}
							<button
								class="ui-btn ui-btn-ghost danger modal-delete"
								type="button"
								disabled={dialogBusy}
								onclick={() => openDelete(dialogOriginal)}
							>
								{i18n(I18nKey.taxonomyDelete)}
							</button>
						{/if}
						<button
							class="ui-btn ui-btn-soft"
							type="button"
							onclick={closeDialog}
							disabled={dialogBusy}
						>
							{i18n(I18nKey.taxonomyCancel)}
						</button>
						<button
							class="ui-btn ui-btn-primary"
							type="submit"
							disabled={dialogBusy}
						>
							{dialogBusy
								? i18n(I18nKey.taxonomySaving)
								: i18n(I18nKey.taxonomyConfirm)}
						</button>
					</div>
				</form>
			{/if}
		</div>
	</div>
{/if}

<!-- 删除确认：叠加在主弹窗之上，不替换它（取消后原弹窗仍在，可继续改名/新建） -->
{#if deleteTarget}
	<div
		class="modal-overlay is-stacked ui-modal-overlay"
		role="dialog"
		aria-modal="true"
		tabindex="-1"
		onclick={(e) => {
			if (e.target === e.currentTarget) closeDelete();
		}}
		onkeydown={(e) => {
			if (e.key === "Escape") closeDelete();
		}}
	>
		<div class="modal-card card-base">
			<div class="modal-head">
				<h3 class="ui-modal-title">{i18n(I18nKey.taxonomyDeleteTitle)}</h3>
			</div>
			<p class="modal-desc">
				{i18n(I18nKey.taxonomyDeleteConfirm)
					.replace("{name}", deleteTarget.name)
					.replace("{count}", String(deleteTarget.count))}
			</p>
			{#if deleteError}
				<p class="modal-error">{deleteError}</p>
			{/if}
			<div class="dialog-actions ui-modal-footer">
				<button
					class="ui-btn ui-btn-soft"
					type="button"
					onclick={closeDelete}
					disabled={deleteBusy}
				>
					{i18n(I18nKey.taxonomyCancel)}
				</button>
				<button
					class="ui-btn ui-btn-primary danger"
					type="button"
					onclick={confirmDelete}
					disabled={deleteBusy}
				>
					{deleteBusy ? i18n(I18nKey.taxonomySaving) : i18n(I18nKey.taxonomyDelete)}
				</button>
			</div>
		</div>
	</div>
{/if}

<style>
	/* 尺寸单位固定 1px：后台不再做视口缩放，密度由字号/间距阶梯决定，
	   这里若用 0.07vw，会因为浏览器缩放而反向变化。 */
	.taxonomy-browser {
		--tx-unit: 1px;
		--tx-rule: color-mix(in srgb, var(--content-meta) 20%, transparent);

		display: grid;
		grid-template-columns: calc(225 * var(--tx-unit)) minmax(0, 1fr);
		gap: calc(28 * var(--tx-unit));
		flex: 1;
		min-height: 0;
	}

	.taxonomy-mobile-head,
	.taxonomy-nav-summary,
	.taxonomy-post-cards {
		display: none;
	}

	:global(.taxonomy-nav-chevron),
	:global(.taxonomy-post-card-chevron),
	:global(.taxonomy-post-card-pin) {
		display: none;
	}

	/* ── 左栏 ── */
	.taxonomy-explorer {
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		border-right: 1px solid var(--tx-rule);
		padding-right: calc(20 * var(--tx-unit));
	}

	/* 分类 / 标签切换：数值对齐参考项目 .taxonomy-mode-tabs */
	.taxonomy-mode-tabs {
		display: flex;
		gap: 3px;
		flex-shrink: 0;
		padding: 4px;
		border-radius: 11px;
		background: color-mix(in srgb, var(--btn-regular-bg) 30%, var(--card-bg));
		margin-bottom: calc(18 * var(--tx-unit));
	}

	.taxonomy-mode-tabs button {
		flex: 1;
		/* 32px / 13px：截图像素比对得出参考项目的 tab 文字墨迹 21px@2x，
		   而 36px+14px 实测 31px，整体偏高一档。 */
		min-height: calc(32 * var(--tx-unit));
		border: none;
		border-radius: 8px;
		background: transparent;
		color: var(--content-meta);
		font-family: inherit;
		font-size: var(--admin-fs-meta, 12px);
		cursor: pointer;
		transition: background 0.15s ease, color 0.15s ease;
	}

	.taxonomy-mode-tabs button[aria-pressed="true"] {
		background: var(--btn-regular-bg);
		color: var(--primary);
		font-weight: 500;
	}

	.taxonomy-nav-scroll {
		flex: 1;
		min-height: 0;
		overflow: auto;
		overscroll-behavior: contain;
		scrollbar-gutter: stable;
		padding: 3px;
		margin: -3px;
	}

	.taxonomy-nav-item {
		display: flex;
		align-items: center;
		gap: calc(10 * var(--tx-unit));
		width: 100%;
		min-height: calc(48 * var(--tx-unit));
		padding: calc(12 * var(--tx-unit));
		text-align: left;
		border: none;
		background: transparent;
		color: var(--content-meta);
		border-radius: 10px;
		font-size: var(--admin-fs-body, 14px);
		font-family: inherit;
		cursor: pointer;
		transition:
			background-color 150ms,
			color 150ms;
	}

	.taxonomy-nav-item:hover {
		background: color-mix(in srgb, var(--btn-regular-bg) 50%, transparent);
	}

	.taxonomy-nav-item[aria-pressed="true"] {
		background: var(--btn-regular-bg);
		color: var(--primary);
		font-weight: 500;
	}

	.taxonomy-nav-name {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.taxonomy-nav-count {
		text-align: right;
		font-size: var(--admin-fs-meta, 12px);
		color: var(--content-meta);
		font-variant-numeric: tabular-nums;
		flex-shrink: 0;
	}

	.taxonomy-nav-count small {
		display: block;
		margin-top: calc(4 * var(--tx-unit));
		font-size: 0.95em;
		white-space: nowrap;
	}

	.taxonomy-nav-item[aria-pressed="true"] .taxonomy-nav-count {
		color: var(--primary);
	}

	.taxonomy-uncategorized {
		margin-top: calc(16 * var(--tx-unit));
		padding-top: calc(16 * var(--tx-unit));
		border-top: 1px solid var(--tx-rule);
	}

	.taxonomy-nav-empty {
		padding: 20px 10px;
		font-size: var(--admin-fs-meta, 12px);
		color: var(--content-meta);
	}

	.nav-state {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.5rem;
		padding: 2rem 0.5rem;
		font-size: var(--admin-fs-meta, 12px);
		color: var(--content-meta);
	}

	.nav-state.error {
		color: var(--destructive);
	}

	/* ── 右栏 ── */
	.taxonomy-results {
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
	}

	.taxonomy-selection-heading {
		display: flex;
		align-items: center;
		gap: calc(12 * var(--tx-unit));
		min-height: calc(36 * var(--tx-unit));
		margin-bottom: calc(18 * var(--tx-unit));
		flex-shrink: 0;
	}

	.taxonomy-selection-heading h2 {
		margin: 0;
		font-size: var(--admin-fs-page-dense, 21px);
		font-weight: 600;
		color: var(--deep-text);
		overflow-wrap: anywhere;
	}

	.taxonomy-context-action {
		display: grid;
		place-items: center;
		width: calc(34 * var(--tx-unit));
		height: calc(34 * var(--tx-unit));
		border: none;
		background: transparent;
		border-radius: 8px;
		color: var(--content-meta);
		flex-shrink: 0;
		cursor: pointer;
		transition: background 150ms, color 150ms;
	}

	.taxonomy-context-action:hover:not(:disabled) {
		color: var(--primary);
		background: var(--btn-regular-bg);
	}

	.taxonomy-context-action:disabled {
		opacity: 0.35;
		cursor: not-allowed;
	}

	/* 范围切换：下划线 tab（对齐参考项目 .taxonomy-scope-tabs） */
	.taxonomy-scope-tabs {
		display: flex;
		align-items: center;
		gap: calc(28 * var(--tx-unit));
		flex-shrink: 0;
		border-bottom: 1px solid var(--tx-rule);
	}

	.taxonomy-scope-tabs button {
		display: flex;
		align-items: center;
		gap: calc(10 * var(--tx-unit));
		padding: 10px 4px 13px;
		border: none;
		border-bottom: 2px solid transparent;
		margin-bottom: -1px;
		background: transparent;
		color: var(--content-meta);
		font-size: var(--admin-fs-body, 14px);
		font-family: inherit;
		white-space: nowrap;
		cursor: pointer;
		transition: color 150ms, border-color 150ms;
	}

	.taxonomy-scope-tabs button[aria-pressed="true"] {
		color: var(--primary);
		border-bottom-color: var(--primary);
		font-weight: 500;
	}

	.taxonomy-scope-tabs span {
		font-size: 0.9em;
	}

	.taxonomy-scope-hint {
		margin: 12px 0 18px;
		font-size: var(--admin-fs-meta, 12px);
		line-height: 1.6;
		color: var(--content-meta);
		flex-shrink: 0;
	}

	.taxonomy-post-controls {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: calc(20 * var(--tx-unit));
		margin-bottom: calc(22 * var(--tx-unit));
		flex-shrink: 0;
	}

	/* 搜索框（对齐参考项目 .taxonomy-search） */
	.taxonomy-search {
		display: flex;
		align-items: center;
		gap: calc(10 * var(--tx-unit));
		min-width: 0;
		min-height: calc(42 * var(--tx-unit));
		padding: 0 calc(12 * var(--tx-unit));
		border: 1px solid var(--admin-input-border);
		border-radius: 0.75rem;
		background: var(--admin-input-bg);
		color: var(--content-meta);
		transition: background-color 150ms, border-color 150ms;
	}

	.taxonomy-search:hover {
		background: var(--admin-input-bg-hover);
	}

	.taxonomy-post-controls > .taxonomy-search {
		width: min(100%, calc(340 * var(--tx-unit)));
	}

	.taxonomy-search input {
		width: 100%;
		min-width: 0;
		border: none;
		background: transparent;
		outline: none;
		font-size: var(--admin-fs-body, 14px);
		font-family: inherit;
		color: var(--deep-text);
	}

	.taxonomy-search input::-webkit-search-cancel-button {
		appearance: none;
	}

	.taxonomy-search .search-icon {
		flex-shrink: 0;
	}

	.taxonomy-search button {
		display: grid;
		place-items: center;
		width: 26px;
		height: 32px;
		padding: 0;
		border: none;
		background: transparent;
		color: var(--content-meta);
		flex-shrink: 0;
		cursor: pointer;
	}

	.taxonomy-search:focus-within {
		border-color: var(--primary);
		background: var(--admin-input-bg-focus);
	}

	.taxonomy-nav-search {
		flex-shrink: 0;
		margin-bottom: calc(14 * var(--tx-unit));
	}

	.taxonomy-sort {
		display: flex;
		align-items: center;
		gap: calc(10 * var(--tx-unit));
		font-size: var(--admin-fs-meta, 12px);
		color: var(--content-meta);
		white-space: nowrap;
	}

	.taxonomy-sort-trigger {
		min-height: calc(42 * var(--tx-unit));
		padding: 0 calc(12 * var(--tx-unit));
		border: 1px solid var(--admin-input-border);
		border-radius: 0.75rem;
		color: var(--deep-text);
		background: var(--admin-input-bg);
		font-family: inherit;
		font-size: var(--admin-fs-body, 14px);
		cursor: pointer;
		transition: background-color 0.15s, border-color 0.15s;
	}

	.taxonomy-sort-trigger:hover {
		background: var(--admin-input-bg-hover);
	}

	.taxonomy-sort-trigger:focus {
		border-color: var(--primary);
		background: var(--admin-input-bg-focus);
		outline: none;
	}

	.taxonomy-sort-trigger:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 1px;
	}

	/* 列表滚动区 */
	.taxonomy-post-scroll {
		flex: 1;
		min-height: 0;
		overflow: auto;
		overscroll-behavior: contain;
		scrollbar-gutter: stable;
		overflow-anchor: none;
		padding-inline: 3px;
		margin-inline: -3px;
	}

	/* ── 文章表格：数值对齐参考项目 post-manager.css ── */
	.post-list-table {
		width: 100%;
		table-layout: fixed;
		border-collapse: collapse;
	}

	.post-list-title-col {
		width: 57%;
	}

	.post-list-status-col {
		width: 13%;
	}

	.post-list-date-col {
		width: 17%;
	}

	.post-list-actions-col {
		width: 13%;
	}

	.post-list-table th {
		position: sticky;
		top: 0;
		z-index: 1;
		height: calc(44 * var(--tx-unit));
		padding: 0 calc(12 * var(--tx-unit));
		border-bottom: 1px solid var(--tx-rule);
		background: var(--admin-panel-surface);
		color: var(--content-meta);
		font-size: var(--admin-fs-meta, 12px);
		font-weight: 500;
		text-align: left;
	}

	.post-list-table td {
		height: calc(76 * var(--tx-unit));
		padding: calc(13 * var(--tx-unit)) calc(12 * var(--tx-unit));
		border-bottom: 1px solid var(--tx-rule);
		vertical-align: middle;
	}

	.post-list-table tr {
		transition: background-color 150ms;
	}

	.post-list-table tbody tr:hover,
	.post-list-table tbody tr:focus-within {
		background: color-mix(in srgb, var(--btn-regular-bg) 60%, transparent);
	}

	.post-list-title-cell {
		display: flex;
		align-items: flex-start;
		gap: calc(12 * var(--tx-unit));
		min-width: 0;
	}

	.post-list-pin {
		width: calc(20 * var(--tx-unit));
		flex-shrink: 0;
		padding-top: 2px;
		color: var(--primary);
	}

	.post-list-title-link {
		display: block;
		min-width: 0;
		text-decoration: none;
	}

	.post-list-title-link strong {
		display: block;
		font-size: var(--admin-fs-body, 14px);
		font-weight: 600;
		line-height: 1.5;
		color: var(--deep-text);
		overflow-wrap: anywhere;
	}

	.post-list-title-link:hover strong {
		color: var(--primary);
	}

	.post-list-title-link > span {
		display: block;
		margin-top: 4px;
		color: var(--content-meta);
		font-size: var(--admin-fs-meta, 12px);
		line-height: 1.5;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* 状态是一个词，不是带底色的胶囊（docs/ADMIN_UI.md §4）。
	   已发布不需要你做任何事，所以它是最安静的一档；草稿用墨色区分即可。 */
	.post-list-status {
		display: inline-flex;
		align-items: center;
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--admin-fs-data, 11px);
		white-space: nowrap;
	}

	.post-list-status.published {
		color: var(--content-meta);
	}

	.post-list-status.draft {
		color: var(--deep-text);
	}

	.post-list-date {
		font-size: var(--admin-fs-meta, 12px);
		font-variant-numeric: tabular-nums;
		color: var(--content-meta);
		white-space: nowrap;
	}

	.post-list-row-actions {
		display: flex;
		align-items: center;
		gap: calc(17 * var(--tx-unit));
		font-size: var(--admin-fs-meta, 12px);
		color: var(--primary);
	}

	.post-list-row-actions > a {
		padding: calc(8 * var(--tx-unit)) 0;
		white-space: nowrap;
		color: var(--primary);
		text-decoration: none;
	}

	.post-list-row-actions > a:hover {
		text-decoration: underline;
	}

	.taxonomy-post-footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: calc(16 * var(--tx-unit));
		flex-shrink: 0;
		min-height: calc(48 * var(--tx-unit));
		border-top: 1px solid var(--tx-rule);
		padding-top: 12px;
		font-size: var(--admin-fs-meta, 12px);
		color: var(--content-meta);
	}

	.taxonomy-pager {
		display: flex;
		align-items: center;
		gap: 0.375rem;
	}

	.taxonomy-empty {
		min-height: 220px;
		padding: 30px 16px;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 14px;
		font-size: var(--admin-fs-body, 14px);
		color: var(--content-meta);
		line-height: 1.7;
		text-align: center;
	}

	.taxonomy-empty a {
		color: var(--primary);
	}

	.empty-icon {
		font-size: 1.75rem;
		opacity: 0.6;
	}

	.spin {
		animation: spin 1s linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	/* ── 弹窗 ── */
	/* 遮罩基座走 ui-modal-overlay；主弹窗 9999、删除确认叠加层 10000 */
	.modal-overlay {
		z-index: 9999;
	}

	/* 叠加层：删除确认盖在主弹窗之上，主弹窗保持打开 */
	.modal-overlay.is-stacked {
		z-index: 10000;
		background: rgb(0 0 0 / 0.38);
	}

	.dialog-actions {
		margin-top: 1rem;
	}

	.modal-card {
		/* 宽度取参考 confirmation-modal 的原值 clamp(420px, 30vw, 520px)：
		   比 fuwari-modal 的 28rem 更宽，长文案不再被挤成矮胖一块。
		   padding 同为参考的 clamp(24px, 1.5vw, 32px)。 */
		width: min(clamp(420px, 30vw, 520px), calc(100% - 32px));
		padding: clamp(24px, 1.5vw, 32px);
		background: var(--float-panel-bg);
		box-shadow: var(--shadow-card);
		border-radius: var(--radius-large);
	}

	.modal-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 1rem;
	}

	.modal-desc {
		margin: 0 0 1.25rem;
		font-size: var(--admin-fs-body, 14px);
		line-height: 1.7;
		color: var(--content-meta);
	}

	.modal-hint {
		margin: -0.75rem 0 1.25rem;
		font-size: var(--admin-fs-meta, 12px);
		color: var(--content-meta);
		opacity: 0.8;
	}

	.modal-field {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		margin-bottom: 1.25rem;
		font-size: var(--admin-fs-meta, 12px);
		color: var(--deep-text);
	}

	.modal-error {
		margin: 0 0 0.75rem;
		font-size: var(--admin-fs-meta, 12px);
		color: var(--destructive);
	}

	.modal-actions {
		align-items: center;
		gap: 0.625rem;
	}

	/* 危险动作退到操作栏左侧：只做布局对齐，尺寸/配色/字重走 ui-btn-ghost.danger */
	.modal-delete {
		margin-right: auto;
		margin-left: -1rem;
	}

	/* 详情页隐藏全局顶栏，由组件自己的返回顶栏取代（与设置字段页同构） */
	:global(.admin-layout:has(.taxonomy-browser.mobile-detail)) {
		--admin-viewport-h: 100vh;
		--admin-viewport-h: 100dvh;
	}

	:global(.admin-layout:has(.taxonomy-browser.mobile-detail) .mobile-topbar) {
		display: none;
	}

	@media (max-width: 1023px) {
		:global(.admin-layout:has(.taxonomy-browser.mobile-detail) .admin-page-body) {
			padding-top: 0;
			padding-bottom: 0;
			gap: 0;
			overflow: hidden;
		}

		.taxonomy-browser {
			display: flex;
			flex-direction: column;
			gap: 0;
			min-width: 0;
			min-height: 0;
		}

		.taxonomy-browser:not(.mobile-detail) .taxonomy-results {
			display: none;
		}

		.taxonomy-browser.mobile-detail .taxonomy-explorer {
			display: none;
		}

		.taxonomy-explorer {
			flex: 1;
			border-right: none;
			padding-right: 0;
		}

		/* ── 列表页 ── */
		/* 分类 / 标签是同一层级的页面切换：手机端采用 Primary tabs 样式 */
		.taxonomy-mode-tabs {
			display: grid;
			grid-template-columns: 1fr 1fr;
			gap: 0;
			margin: 0 calc(-1 * var(--admin-gutter, 16px));
			padding: 0 var(--admin-gutter, 16px);
			border-bottom: 1px solid var(--line-divider);
			border-radius: 0;
			background: transparent;
		}

		.taxonomy-mode-tabs button {
			position: relative;
			min-height: 48px;
			border-radius: 0;
			font-size: var(--admin-fs-body, 14px);
			font-weight: 500;
		}

		.taxonomy-mode-tabs button[aria-pressed="true"] {
			background: transparent;
			color: var(--primary);
			font-weight: 600;
			box-shadow: none;
		}

		.taxonomy-mode-tabs button[aria-pressed="true"]::after {
			content: "";
			position: absolute;
			left: 0;
			right: 0;
			bottom: -1px;
			height: 3px;
			border-radius: 3px 3px 0 0;
			background: var(--primary);
		}

		.taxonomy-search {
			min-height: 44px;
		}

		.taxonomy-nav-search {
			margin-top: 16px;
			margin-bottom: 0;
		}

		.taxonomy-nav-summary {
			display: block;
			margin: 16px 0 8px;
			font-size: var(--admin-fs-data, 11px);
			font-weight: 500;
			letter-spacing: 0.04em;
			color: var(--content-meta);
		}

		.taxonomy-nav-scroll {
			flex: 0 1 auto;
			min-height: 0;
			overflow-y: auto;
			overscroll-behavior: contain;
			scrollbar-gutter: auto;
			padding: 0;
			margin: 0;
			border-radius: var(--radius-large, 14px);
			background: var(--admin-panel-surface);
		}

		.taxonomy-nav-item {
			gap: 12px;
			min-height: 52px;
			padding: 8px 12px;
			border-radius: 0;
			color: var(--deep-text);
			font-size: var(--admin-fs-body, 14px);
			font-weight: 500;
		}

		.taxonomy-nav-item:hover,
		.taxonomy-nav-item[aria-pressed="true"]:hover {
			background: var(--admin-panel-surface-hover);
		}

		.taxonomy-nav-item:active,
		.taxonomy-nav-item[aria-pressed="true"]:active {
			background: var(--admin-panel-surface-active);
		}

		.taxonomy-nav-item[aria-pressed="true"] {
			background: transparent;
			color: var(--deep-text);
			font-weight: 500;
		}

		.taxonomy-nav-item[aria-pressed="true"] .taxonomy-nav-count {
			color: var(--content-meta);
		}

		.taxonomy-nav-count {
			font-size: 13px;
		}

		.taxonomy-nav-count small {
			display: inline;
			margin: 0 0 0 4px;
			font-size: var(--admin-fs-data, 11px);
		}

		:global(.taxonomy-nav-chevron) {
			display: inline-flex;
			flex-shrink: 0;
			font-size: 20px;
			color: var(--content-meta);
		}

		.taxonomy-uncategorized {
			margin-top: 0;
			padding-top: 0;
			border-top: none;
		}

		/* ── 详情页 ── */
		.taxonomy-results {
			flex: 1;
		}

		.taxonomy-mobile-head {
			display: flex;
			align-items: center;
			gap: 8px;
			height: 56px;
			min-height: 56px;
			margin: 0 calc(-1 * var(--admin-gutter, 16px)) 12px;
			padding: 10px var(--admin-gutter, 16px);
			border-bottom: 1px solid var(--line-divider);
			background: var(--card-bg);
			flex-shrink: 0;
		}

		.taxonomy-mobile-head h1 {
			flex: 1;
			min-width: 0;
			margin: 0;
			font-size: var(--admin-fs-item, 17px);
			font-weight: 600;
			line-height: 1.4;
			color: var(--deep-text);
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		.taxonomy-mobile-icon-btn {
			display: grid;
			place-items: center;
			width: 44px;
			height: 44px;
			margin-left: -10px;
			padding: 0;
			border: none;
			border-radius: 8px;
			background: none;
			color: var(--deep-text);
			flex-shrink: 0;
			cursor: pointer;
		}

		.taxonomy-mobile-icon-btn:last-child {
			margin-right: -10px;
			margin-left: 0;
		}

		.taxonomy-mobile-icon-btn :global(.inline-icon) {
			font-size: 24px;
		}

		.taxonomy-selection-heading {
			display: none;
		}

		.taxonomy-scope-tabs {
			display: grid;
			grid-template-columns: 1fr 1fr;
			gap: 4px;
			padding: 4px;
			border-bottom: none;
			border-radius: 12px;
			background: var(--admin-panel-surface);
		}

		.taxonomy-scope-tabs button {
			justify-content: center;
			min-height: 40px;
			padding: 0 8px;
			border-bottom: none;
			margin-bottom: 0;
			border-radius: 9px;
			font-weight: 500;
		}

		.taxonomy-scope-tabs button[aria-pressed="true"] {
			background: var(--card-bg);
			color: var(--primary);
			font-weight: 600;
			box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
		}

		.taxonomy-scope-hint {
			margin: 8px 0 0;
		}

		.taxonomy-post-controls {
			justify-content: flex-start;
			gap: 8px;
			margin: 12px 0 0;
		}

		.taxonomy-post-controls > .taxonomy-search {
			flex: 1;
			width: auto;
			min-width: 0;
			min-height: 44px;
		}

		.taxonomy-sort {
			gap: 0;
		}

		.taxonomy-sort > span {
			display: none;
		}

		.taxonomy-sort-trigger {
			min-height: 44px;
			max-width: 128px;
			padding: 0 10px;
			font-size: var(--admin-fs-meta, 12px);
			font-weight: 500;
		}

		.taxonomy-post-scroll {
			margin-top: 12px;
			margin-inline: 0;
			padding: 0;
			scrollbar-gutter: auto;
			overflow-y: auto;
		}

		.post-list-table {
			display: none;
		}

		.taxonomy-post-cards {
			display: flex;
			flex-direction: column;
		}

		.taxonomy-post-card {
			display: flex;
			align-items: flex-start;
			gap: 10px;
			padding: 12px 4px;
			color: var(--deep-text);
			text-decoration: none;
			transition: background-color 150ms;
		}

		.taxonomy-post-card + .taxonomy-post-card {
			border-top: 1px solid var(--line-divider);
		}

		.taxonomy-post-card:active {
			background: var(--admin-panel-surface-active);
		}

		.taxonomy-post-card-body {
			flex: 1;
			min-width: 0;
			display: flex;
			flex-direction: column;
			gap: 4px;
		}

		.taxonomy-post-card-title {
			display: -webkit-box;
			-webkit-line-clamp: 2;
			-webkit-box-orient: vertical;
			overflow: hidden;
			font-size: var(--admin-fs-body, 14px);
			font-weight: 500;
			line-height: 1.45;
			color: var(--deep-text);
		}

		:global(.taxonomy-post-card-pin) {
			display: inline-block;
			margin-right: 4px;
			font-size: 14px;
			color: var(--primary);
			vertical-align: -1px;
		}

		.taxonomy-post-card-slug {
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
			font-size: var(--admin-fs-meta, 12px);
			line-height: 1.4;
			color: var(--content-meta);
		}

		.taxonomy-post-card-meta {
			display: flex;
			align-items: center;
			gap: 6px;
			margin-top: 2px;
			font-size: var(--admin-fs-meta, 12px);
			line-height: 1.4;
			color: var(--content-meta);
		}

		.taxonomy-post-card-dot {
			width: 6px;
			height: 6px;
			border-radius: 50%;
			background: var(--primary);
			flex-shrink: 0;
		}

		.taxonomy-post-card-dot.draft {
			background: rgba(0, 0, 0, 0.35);
		}

		:global(.taxonomy-post-card-chevron) {
			display: inline-flex;
			margin-top: 2px;
			flex-shrink: 0;
			font-size: 20px;
			color: var(--content-meta);
		}

		.taxonomy-post-footer {
			justify-content: center;
			min-height: 0;
			padding: 12px 0 max(12px, env(safe-area-inset-bottom));
			border-top: none;
			text-align: center;
		}

		.taxonomy-context-action {
			width: 44px;
			height: 44px;
		}
	}

	/* Touch: raise the taxonomy search input hit area to 44px (at the 14px
	   root font the input is only 24px high). */
	@media (max-width: 640px), (pointer: coarse) {
		.taxonomy-search {
			min-height: 44px;
		}

		.taxonomy-search input {
			min-height: 44px;
		}
	}
</style>
