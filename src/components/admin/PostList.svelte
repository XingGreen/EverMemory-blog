<script lang="ts">
import { onMount, tick } from "svelte";
import PageHeader from "@/components/admin/ui/PageHeader.svelte";
import Dropdown from "@/components/common/Dropdown.svelte";
import Icon from "@/components/common/Icon.svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import type { AdminPostSummary } from "@/types/adminApi";
import { floatingStyle, placeUnder, portalToBody } from "@/utils/floating";
import Select from "./Select.svelte";

let {
	posts,
	isLoading,
	error,
	onEdit,
	onRefresh,
	onCreate,
	onSync,
	onExport,
	importExportBusy = false,
	onOpenDiff,
	onDownload,
	contentSource = "local",
	onOpenSync,
	isSyncing = false,
	heading,
	lang = "en",
}: {
	posts: AdminPostSummary[];
	isLoading: boolean;
	error: string;
	/** tab 决定进编辑器后落在哪个面板：preview=预览，editor=书写 */
	onEdit: (post: AdminPostSummary, tab?: "editor" | "preview") => void;
	onRefresh: () => void;
	onCreate: () => void;
	onSync?: () => void;
	/** 导出全部文章为 JSON 附件 */
	onExport?: () => void;
	importExportBusy?: boolean;
	/** 跳转到独立差异页，由上层注入路由 */
	onOpenDiff?: (slug: string) => void;
	/** 打开同步工作台 */
	onOpenSync?: () => void;
	/** 单篇下载：交给后台层处理，列表只负责发出意图 */
	onDownload?: (post: AdminPostSummary) => void;
	/** 这批文章从哪读的：本地源码树还是远端仓库（接口下发，页脚展示） */
	contentSource?: "local" | "github";
	isSyncing?: boolean;
	/** 是否渲染自带页头。默认 true（独立使用）；
	 *  套进 AdminPage 时传 false，页头由外壳的 title/actions 承担。 */
	heading?: boolean;
	/** 站点语言（运行时配置传入），用于相对时间本地化 */
	lang?: string;
} = $props();

/** 页头溢出菜单（导出 / 导入 / 同步）的开合 */
let moreMenuOpen = $state(false);
/** 页头筛选弹层（分类 / 标签 / 排序）的开合 */
let filterMenuOpen = $state(false);
let filterTrigger = $state<HTMLButtonElement>();
let filterSheetEl = $state<HTMLElement>();
let filterCloseEl = $state<HTMLButtonElement>();
let filterReturnFocus: HTMLElement | null = null;

/** 手机行菜单：一个共享浮层服务所有行，避免每行各挂一份菜单。 */
let rowMenuOpen = $state(false);
let rowMenuPost = $state<AdminPostSummary | null>(null);
let rowMenuAnchor: HTMLElement | null = null;
let rowMenuStyle = $state("");
let rowMenuFirst = $state<HTMLButtonElement>();

/**
 * 手机断点（≤768px，与 CSS 里的媒体查询同值）。
 * 手机上没有悬停，行内动作按钮要藏起来、整行改成点击进编辑器；
 * 桌面保持原样——桌面点空白处进编辑器会误触（选文字、瞄一眼都会跳走）。
 */
let isPhone = $state(false);
$effect(() => {
	if (typeof window === "undefined") return;
	const mq = window.matchMedia("(max-width: 768px)");
	isPhone = mq.matches;
	const onChange = (e: MediaQueryListEvent) => {
		isPhone = e.matches;
	};
	mq.addEventListener("change", onChange);
	return () => mq.removeEventListener("change", onChange);
});
/** 同步面板开关：点「同步文章」打开专门的面板，不再直接触发同步 */

const showHeading = $derived(heading !== false);

type SortKey = "updated" | "newest" | "oldest" | "titleAsc" | "titleDesc";

/** 参与时间排序/时间列展示所需字段 */
type TimeFields = { updated?: string | null; published?: string };

type StatusFilter = "all" | "published" | "draft" | "unsynced";

/** 一份筛选条件快照，URL query 与 sessionStorage 共用同一形状 */
type SavedFilters = {
	q: string;
	status: StatusFilter;
	category: string;
	/** 标签改多选后存数组；旧链接里的单值 tag 仍能被 normalizeFilters 接住 */
	tags: string[];
	sort: SortKey;
};

const FILTER_STORAGE_KEY = "admin_posts_filters";
const DEFAULT_SORT: SortKey = "updated";
const STATUS_VALUES = new Set<string>([
	"all",
	"published",
	"draft",
	"unsynced",
]);
const SORT_VALUES = new Set<string>([
	"updated",
	"newest",
	"oldest",
	"titleAsc",
	"titleDesc",
]);

let searchTerm = $state("");
let statusFilter = $state<StatusFilter>("all");

/* ── 行右侧账目栏 ──
   一列校样 + 一条页边账：状态与时间靠右成栏，取代原先「日期」「状态」两列。
   分类与扩展名降级为标题下那行的尾注，不再是独立列。 */
type RailState = {
	label: string;
	/* attention = 需要你动手（待部署 / 未同步）；palette 里只有它会用主色 */
	tone: "attention" | "draft" | "plain";
	hint?: string;
};

function railState(post: AdminPostSummary): RailState {
	if (post.draft) {
		return { label: i18n(I18nKey.postDraft), tone: "draft" };
	}
	if (post.syncState === "pending-deploy") {
		return {
			label: i18n(I18nKey.postSyncPendingDeploy),
			tone: "attention",
			hint: i18n(I18nKey.postSyncPendingDeployHint),
		};
	}
	if (post.syncState === "not-on-github") {
		return { label: i18n(I18nKey.postSyncNotOnGithub), tone: "attention" };
	}
	return { label: i18n(I18nKey.postPublished), tone: "plain" };
}

/* 相对时间交给 Intl：五套语言自带词形（「昨天」「3 日前」「last week」），
   不必为它新增 i18n 词条。locale 取站点语言，下划线换连字符。 */
const RELATIVE_LOCALE = $derived(
	(lang || "en").replace(/_/g, "-").toLowerCase(),
);

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;

function timeAgo(post: TimeFields): string {
	const ts = timeOf(post);
	if (!ts) return "—";
	const diff = ts - Date.now();
	const abs = Math.abs(diff);
	const rtf = new Intl.RelativeTimeFormat(RELATIVE_LOCALE, { numeric: "auto" });
	if (abs < HOUR) return rtf.format(Math.round(diff / MINUTE), "minute");
	if (abs < DAY) return rtf.format(Math.round(diff / HOUR), "hour");
	if (abs < WEEK) return rtf.format(Math.round(diff / DAY), "day");
	if (abs < MONTH) return rtf.format(Math.round(diff / WEEK), "week");
	if (abs < YEAR) return rtf.format(Math.round(diff / MONTH), "month");
	return rtf.format(Math.round(diff / YEAR), "year");
}

/* 悬停时用 title 给出精确时间：相对时间好读，但不能用来核对 */
function absoluteTime(post: TimeFields): string {
	const raw = post.updated || post.published;
	return raw ? formatDate(raw) : "";
}

function fileExt(post: AdminPostSummary): string {
	return post.filePath.slice(post.filePath.lastIndexOf(".")) || "";
}

/**
 * 规格行：`249 字 · .md`。
 *
 * 字数直接用接口给的 `post.words`，不做任何重算——
 * 前台显示几个字，后台就显示几个字，这是两边一致的定义。
 * 曾试图在这里「修正」数字（认为只有图片的文章显示「3 字」不对），
 * 那是把一致性改成了不一致，已撤销。
 */
function specLine(post: AdminPostSummary): string {
	const ext = fileExt(post);
	return post.words ? `${formatWords(post.words)} 字 · ${ext}` : ext;
}

/** 千分位：249 保持 249，2874 读作 2,874 */
function formatWords(n: number): string {
	return new Intl.NumberFormat().format(n);
}

let categoryFilter = $state("");
/** 标签多选：选中任一即命中（OR）。标签是分类维度，用 AND 很容易筛成 0 篇 */
let tagFilters = $state<string[]>([]);
/* 默认按最近修改排：草稿没有 published，按发布时间排会全部沉底，
   「我刚写到哪」永远翻不到。 */
let sortKey = $state<SortKey>(DEFAULT_SORT);
/* 回填完成前不写回，否则刚挂载就会用默认值盖掉已保存的筛选 */
let filtersReady = $state(false);

/** 生效中的筛选器个数：分类、标签，以及非默认排序 */
const activeFilterCount = $derived(
	(categoryFilter ? 1 : 0) +
		tagFilters.length +
		(sortKey !== "updated" ? 1 : 0),
);

/** 骨架行：列结构与真实行一致，只占位、不填充，加载完成后行高不变 */
const SKELETON_ROWS = [
	{ titleWidth: "78%", intro: true },
	{ titleWidth: "52%", intro: false },
	{ titleWidth: "66%", intro: true },
	{ titleWidth: "84%", intro: false },
	{ titleWidth: "44%", intro: true },
	{ titleWidth: "70%", intro: false },
];

const categories = $derived.by(() =>
	[...new Set(posts.map((post) => post.category).filter(Boolean))].sort(
		(a, b) => a.localeCompare(b),
	),
);

const tags = $derived.by(() =>
	[...new Set(posts.flatMap((post) => post.tags ?? []).filter(Boolean))].sort(
		(a, b) => a.localeCompare(b),
	),
);

/** 标签筛选入参兼容三种形态：数组、逗号串、旧的单值 tag */
function parseTagList(raw: unknown): string[] {
	if (Array.isArray(raw)) {
		return raw.map((v) => String(v).trim()).filter(Boolean);
	}
	const text = String(raw ?? "").trim();
	return text
		? text
				.split(",")
				.map((v) => v.trim())
				.filter(Boolean)
		: [];
}

/** 每个分类 / 标签下有多少篇：菜单里直接给出「勾上会剩几篇」 */
const categoryCounts = $derived.by(() => {
	const map = new Map<string, number>();
	for (const post of posts) {
		if (!post.category) continue;
		map.set(post.category, (map.get(post.category) ?? 0) + 1);
	}
	return map;
});

const tagCounts = $derived.by(() => {
	const map = new Map<string, number>();
	for (const post of posts) {
		for (const tag of post.tags ?? []) {
			map.set(tag, (map.get(tag) ?? 0) + 1);
		}
	}
	return map;
});

/** 勾选 / 取消一个标签 */
function toggleTag(tag: string, on: boolean) {
	tagFilters = on
		? [...tagFilters, tag]
		: tagFilters.filter((value) => value !== tag);
}

const hasExtraFilter = $derived(
	searchTerm !== "" ||
		statusFilter !== "all" ||
		categoryFilter !== "" ||
		tagFilters.length > 0,
);

/* 同步状态统计：pending-deploy = 已提交 GitHub 但还没进这次构建；
   not-on-github = 构建里有、GitHub 上找不到（未推送，或远端已删）。
   API 拿不到远端清单时 syncState 为 null，两个计数都是 0，界面不显示。 */
const pendingDeployCount = $derived(
	posts.filter((post) => post.syncState === "pending-deploy").length,
);
const notOnGithubCount = $derived(
	posts.filter((post) => post.syncState === "not-on-github").length,
);
const unsyncedCount = $derived(pendingDeployCount + notOnGithubCount);

/** 已在远端仓库的篇数（已部署 + 等待部署） */
const remoteCount = $derived(
	posts.filter(
		(p) => p.syncState === "deployed" || p.syncState === "pending-deploy",
	).length,
);

/** 这些远端篇目里最近一次改动：样张「上次同步 12 分钟前」取的就是它 */
const lastSyncAt = $derived.by(() => {
	let latest = 0;
	for (const p of posts) {
		if (p.syncState !== "deployed" && p.syncState !== "pending-deploy")
			continue;
		const ts = timeOf(p);
		if (ts > latest) latest = ts;
	}
	return latest || null;
});

/** 页脚那条同步账的时间部分；没有远端记录时不编造时间 */
const syncTimeText = $derived.by(() => {
	if (!lastSyncAt) return "—";
	const diff = lastSyncAt - Date.now();
	const abs = Math.abs(diff);
	/* 词形取自 Intl（不编造单位词），只在数字与单位之间补一个空格：
	   Intl 的中文输出是 "12分钟前"，而项目既有写法与样张都是 "12 分钟前"。
	   "昨天""上周" 这类不带数字的词形不匹配正则，原样保留。 */
	const rtf = new Intl.RelativeTimeFormat(RELATIVE_LOCALE, { numeric: "auto" });
	let raw: string;
	if (abs < HOUR) raw = rtf.format(Math.round(diff / MINUTE), "minute");
	else if (abs < DAY) raw = rtf.format(Math.round(diff / HOUR), "hour");
	else if (abs < WEEK) raw = rtf.format(Math.round(diff / DAY), "day");
	else if (abs < MONTH) raw = rtf.format(Math.round(diff / WEEK), "week");
	else if (abs < YEAR) raw = rtf.format(Math.round(diff / MONTH), "month");
	else raw = rtf.format(Math.round(diff / YEAR), "year");
	return raw.replace(/^(\d+)(\D)/, "$1 $2");
});

const footLedger = $derived(
	i18n(I18nKey.postFootSyncLedger)
		.replace("{time}", syncTimeText)
		.replace("{count}", String(remoteCount)),
);

const footLedgerShort = $derived(
	i18n(I18nKey.postFootSyncLedgerShort).replace("{time}", syncTimeText),
);

const filteredPosts = $derived.by(() => {
	let result = [...posts];

	if (searchTerm) {
		const term = searchTerm.toLowerCase();
		result = result.filter(
			(post) =>
				post.title.toLowerCase().includes(term) ||
				post.author.toLowerCase().includes(term) ||
				post.category.toLowerCase().includes(term) ||
				post.tags.some((tag: string) => tag.toLowerCase().includes(term)),
		);
	}

	if (statusFilter === "published") {
		result = result.filter((post) => !post.draft);
	} else if (statusFilter === "draft") {
		result = result.filter((post) => post.draft);
	} else if (statusFilter === "unsynced") {
		/* 「未同步」= 尚未提交到 GitHub（not-on-github），或已提交但当前部署产物
		   还没带上（pending-deploy）。远端清单取不到时 syncState 为 null，此时
		   不并入本筛选，避免整表被误判为未同步。 */
		result = result.filter(
			(post) =>
				post.syncState === "pending-deploy" ||
				post.syncState === "not-on-github",
		);
	}

	if (categoryFilter) {
		result = result.filter((post) => post.category === categoryFilter);
	}

	if (tagFilters.length > 0) {
		/* 多选取并集：勾两个标签是「这两类都看看」，不是「同时属于两类」——
		   后者在只有两三个标签的文章里几乎总是 0 篇。 */
		result = result.filter((post) =>
			tagFilters.some((tag) => post.tags.includes(tag)),
		);
	}

	const byTitle = (a: AdminPostSummary, b: AdminPostSummary) =>
		a.title.localeCompare(b.title, "zh-CN");
	const byDate = (a: AdminPostSummary, b: AdminPostSummary) =>
		(a.published ? Date.parse(a.published) : 0) -
		(b.published ? Date.parse(b.published) : 0);
	const byUpdated = (a: TimeFields, b: TimeFields) => timeOf(a) - timeOf(b);

	if (sortKey === "updated") result.sort((a, b) => byUpdated(b, a));
	else if (sortKey === "newest") result.sort((a, b) => byDate(b, a));
	else if (sortKey === "oldest") result.sort(byDate);
	else if (sortKey === "titleAsc") result.sort(byTitle);
	else result.sort((a, b) => byTitle(b, a));

	return result;
});

/**
 * 时间分组：按最后一次改动把列表切成「本周 / 更早」两段。
 *
 * 为什么不是按月份分更多段：一屏能看到十行左右，再多分组头只会把列表切碎，
 * 且月份名本身不携带决定信息——真正要回答的是「哪些是我最近在动的」。
 * 分组只在默认的「最近修改」排序下成立：用户按标题排时，时间分组会自相矛盾。
 */
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const postGroups = $derived.by(() => {
	const groups: Array<{
		key: "week" | "earlier";
		label: string;
		posts: AdminPostSummary[];
	}> = [];

	if (sortKey !== "updated") {
		return groups;
	}

	const now = Date.now();
	const week: AdminPostSummary[] = [];
	const earlier: AdminPostSummary[] = [];
	for (const post of filteredPosts) {
		const ts = timeOf(post);
		if (ts && now - ts <= WEEK_MS) week.push(post);
		else earlier.push(post);
	}

	if (week.length) {
		groups.push({
			key: "week",
			label: i18n(I18nKey.postGroupThisWeek),
			posts: week,
		});
	}
	if (earlier.length) {
		groups.push({
			key: "earlier",
			label: i18n(I18nKey.postGroupEarlier),
			posts: earlier,
		});
	}
	return groups;
});

function clearAllFilters() {
	searchTerm = "";
	statusFilter = "all";
	categoryFilter = "";
	tagFilters = [];
}

function normalizeFilters(input: Record<string, unknown>): SavedFilters {
	const status = String(input.status ?? "");
	const sort = String(input.sort ?? "");
	return {
		q: String(input.q ?? ""),
		status: STATUS_VALUES.has(status) ? (status as StatusFilter) : "all",
		category: String(input.category ?? ""),
		tags: parseTagList(input.tags ?? input.tag),
		sort: SORT_VALUES.has(sort) ? (sort as SortKey) : DEFAULT_SORT,
	};
}

/* 恢复顺序：URL 优先（分享链接或浏览器后退带来的参数），
   再退到 sessionStorage —— 「编辑 → 返回列表」走的是 navigate()，
   会把 query 一起冲掉，只有 sessionStorage 接得住。 */
function restoreFilters(): SavedFilters | null {
	const sp = new URLSearchParams(window.location.search);
	if (
		sp.has("q") ||
		sp.has("status") ||
		sp.has("category") ||
		sp.has("tag") ||
		sp.has("sort")
	) {
		return normalizeFilters(Object.fromEntries(sp));
	}
	try {
		const raw = sessionStorage.getItem(FILTER_STORAGE_KEY);
		if (!raw) return null;
		const parsed: unknown = JSON.parse(raw);
		if (!parsed || typeof parsed !== "object") return null;
		return normalizeFilters(parsed as Record<string, unknown>);
	} catch {
		return null;
	}
}

const SCROLL_STORAGE_KEY = "admin_posts_scroll";

/* 后台 html/body 的 overflow 被锁死，真正滚动的是右侧内容区
   （见 AdminLayout.astro 对 .admin-content 的说明） */
function scrollContainer(): HTMLElement | null {
	return document.querySelector<HTMLElement>(".admin-content");
}

function saveScroll() {
	const el = scrollContainer();
	if (!el) return;
	try {
		sessionStorage.setItem(
			SCROLL_STORAGE_KEY,
			String(Math.round(el.scrollTop)),
		);
	} catch {
		// 写入失败不影响功能
	}
}

let scrollSaveTimer: ReturnType<typeof setTimeout> | null = null;

/* 滚动时节流落盘：等卸载再存会踩上 .admin-content 的 class 切换
   （列表 → 编辑会加 content-wide 改宽度），那时 scrollTop 可能已被回流改动 */
function handleContentScroll() {
	if (scrollSaveTimer) return;
	scrollSaveTimer = setTimeout(() => {
		scrollSaveTimer = null;
		saveScroll();
	}, 200);
}

/* 一次性的滚动归位：列表真正渲染出来后才定位。加载态渲染的是骨架，
   行高与真实列表不同，提前定位会被 clamp 到错误位置 */
let scrollRestored = false;

$effect(() => {
	if (scrollRestored || isLoading || posts.length === 0) return;
	scrollRestored = true;
	try {
		const saved = Number(sessionStorage.getItem(SCROLL_STORAGE_KEY) || 0);
		const el = scrollContainer();
		if (saved > 0 && el) el.scrollTop = saved;
	} catch {
		// 读不到就停在顶部
	}
});

onMount(() => {
	const saved = restoreFilters();
	if (saved) {
		searchTerm = saved.q;
		statusFilter = saved.status;
		categoryFilter = saved.category;
		tagFilters = saved.tags;
		sortKey = saved.sort;
	}
	filtersReady = true;

	const el = scrollContainer();
	el?.addEventListener("scroll", handleContentScroll, { passive: true });
	/* 关闭标签页或刷新不走组件卸载，得单独兜住 */
	window.addEventListener("pagehide", saveScroll);
	return () => {
		el?.removeEventListener("scroll", handleContentScroll);
		window.removeEventListener("pagehide", saveScroll);
		if (scrollSaveTimer) {
			clearTimeout(scrollSaveTimer);
			scrollSaveTimer = null;
		}
		saveScroll();
	};
});

/* 筛选一变就同时落两处：URL 用 replaceState（不产生历史记录，后退键不会
   被每次输入打乱），sessionStorage 负责 navigate() 跳转后的恢复。
   默认值不写进 URL，保证地址栏干净。 */
$effect(() => {
	if (!filtersReady) return;
	const saved: SavedFilters = {
		q: searchTerm,
		status: statusFilter,
		category: categoryFilter,
		tags: tagFilters,
		sort: sortKey,
	};
	try {
		sessionStorage.setItem(FILTER_STORAGE_KEY, JSON.stringify(saved));
	} catch {
		// 隐私模式等场景写不进去，忽略即可
	}
	const sp = new URLSearchParams();
	if (saved.q) sp.set("q", saved.q);
	if (saved.status !== "all") sp.set("status", saved.status);
	if (saved.category) sp.set("category", saved.category);
	if (saved.tags.length) sp.set("tag", saved.tags.join(","));
	if (saved.sort !== DEFAULT_SORT) sp.set("sort", saved.sort);
	const query = sp.toString();
	const next = window.location.pathname + (query ? `?${query}` : "");
	const current = window.location.pathname + window.location.search;
	if (next !== current) history.replaceState(history.state, "", next);
});

function formatDate(dateStr: string): string {
	const date = new Date(dateStr);
	return date.toLocaleDateString("zh-CN", {
		year: "numeric",
		month: "short",
		day: "numeric",
	});
}

/* 排序用的统一时间戳：优先 updated，取不到退回 published。
   Date.parse 失败返回 NaN（假值），|| 因此自然落到下一支。 */
function timeOf(post: TimeFields): number {
	return (
		Date.parse(post.updated || "") || Date.parse(post.published || "") || 0
	);
}

function actionLabel(action: string, title: string): string {
	return i18n(I18nKey.postActionLabel)
		.replace("{action}", action)
		.replace("{title}", title);
}

function openFilter() {
	filterReturnFocus = document.activeElement as HTMLElement | null;
	filterMenuOpen = true;
	tick().then(() => filterCloseEl?.focus());
}

function closeFilter() {
	filterMenuOpen = false;
	const target = filterReturnFocus ?? filterTrigger;
	tick().then(() => target?.focus());
}

function handleFilterKeydown(event: KeyboardEvent) {
	if (event.key === "Escape") {
		event.preventDefault();
		event.stopPropagation();
		closeFilter();
		return;
	}
	if (event.key !== "Tab" || !filterSheetEl) return;
	const focusable = Array.from(
		filterSheetEl.querySelectorAll<HTMLElement>(
			"button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex='-1'])",
		),
	).filter((el) => el.getClientRects().length > 0);
	const first = focusable[0];
	const last = focusable.at(-1);
	if (!first || !last) return;
	if (event.shiftKey && document.activeElement === first) {
		event.preventDefault();
		last.focus();
	} else if (!event.shiftKey && document.activeElement === last) {
		event.preventDefault();
		first.focus();
	}
}

$effect(() => {
	if (!filterMenuOpen || !isPhone || typeof document === "undefined") return;
	const previous = document.body.style.overflow;
	document.body.style.overflow = "hidden";
	return () => {
		document.body.style.overflow = previous;
	};
});

async function toggleRowMenu(
	post: AdminPostSummary,
	anchor: HTMLButtonElement,
) {
	if (rowMenuOpen && rowMenuPost?.id === post.id) {
		closeRowMenu();
		return;
	}
	rowMenuAnchor = anchor;
	rowMenuPost = post;
	rowMenuOpen = true;
	rowMenuStyle = floatingStyle(placeUnder(anchor, "end", 240));
	await tick();
	rowMenuFirst?.focus();
}

function closeRowMenu(restoreFocus = true) {
	if (!rowMenuOpen) return;
	rowMenuOpen = false;
	rowMenuPost = null;
	const anchor = rowMenuAnchor;
	rowMenuAnchor = null;
	if (restoreFocus && anchor?.isConnected) tick().then(() => anchor.focus());
}

function handleRowMenuKeydown(event: KeyboardEvent) {
	if (event.key !== "Escape") return;
	event.preventDefault();
	event.stopPropagation();
	closeRowMenu();
}

function runRowAction(action: () => void) {
	closeRowMenu(false);
	action();
}

$effect(() => {
	if (!rowMenuOpen || typeof document === "undefined") return;
	const onPointerDown = (event: PointerEvent) => {
		if (!(event.target instanceof Element)) return;
		if (!event.target.closest(".post-row-menu, .row-more")) closeRowMenu(false);
	};
	const onResize = () => closeRowMenu(false);
	document.addEventListener("pointerdown", onPointerDown, true);
	window.addEventListener("resize", onResize);
	return () => {
		document.removeEventListener("pointerdown", onPointerDown, true);
		window.removeEventListener("resize", onResize);
	};
});
</script>

{#snippet filterButton()}
	<button
		type="button"
		bind:this={filterTrigger}
		class="ui-btn ui-btn-soft header-filter"
		class:has-filter={hasExtraFilter}
		aria-label={i18n(I18nKey.postFilterTitle)}
		title={i18n(I18nKey.postFilterTitle)}
		aria-expanded={filterMenuOpen}
		onclick={() => (isPhone ? openFilter() : (filterMenuOpen = !filterMenuOpen))}
	>
		<Icon icon="material-symbols:tune" class="btn-icon" />
		<span class="header-filter-label">{i18n(I18nKey.postFilterTitle)}</span>
		{#if activeFilterCount > 0}
			<span class="filter-count">{activeFilterCount}</span>
		{/if}
	</button>
{/snippet}

{#snippet filterFields()}
	<div class="filter-menu-field">
		<span>{i18n(I18nKey.postFilterCategory)}</span>
		<div class="filter-options">
			<label class="filter-option">
				<input
					type="radio"
					name="post-category-filter"
					checked={categoryFilter === ""}
					onchange={() => (categoryFilter = "")}
				/>
				<span class="filter-option-name">{i18n(I18nKey.postAll)}</span>
				<span class="filter-option-count">{posts.length}</span>
			</label>
			{#each categories as c (c)}
				<label class="filter-option">
					<input
						type="radio"
						name="post-category-filter"
						checked={categoryFilter === c}
						onchange={() => (categoryFilter = c)}
					/>
					<span class="filter-option-name">{c}</span>
					<span class="filter-option-count">{categoryCounts.get(c) ?? 0}</span>
				</label>
			{/each}
		</div>
	</div>
	<div class="filter-menu-field">
		<span>{i18n(I18nKey.postFilterTag)}</span>
		<div class="filter-options">
			{#each tags as t (t)}
				<label class="filter-option">
					<input
						type="checkbox"
						checked={tagFilters.includes(t)}
						onchange={(e) => toggleTag(t, e.currentTarget.checked)}
					/>
					<span class="filter-option-name">#{t}</span>
					<span class="filter-option-count">{tagCounts.get(t) ?? 0}</span>
				</label>
			{/each}
		</div>
	</div>
	<label class="filter-menu-field">
		<span>{i18n(I18nKey.postSort)}</span>
		<Select
			value={sortKey}
			options={[
				{ value: "updated", label: i18n(I18nKey.postSortUpdated) },
				{ value: "newest", label: i18n(I18nKey.postSortNewest) },
				{ value: "oldest", label: i18n(I18nKey.postSortOldest) },
				{ value: "titleAsc", label: i18n(I18nKey.postSortTitleAsc) },
				{ value: "titleDesc", label: i18n(I18nKey.postSortTitleDesc) },
			]}
			onChange={(v) => (sortKey = v as typeof sortKey)}
		/>
	</label>
{/snippet}

<div class="md3-list-container">
	<!-- 页头走公共原语（docs/ADMIN_UI.md §5）：标题 + 状态轨 + 操作一条基线，
	     内距与字号由 PageHeader 统一给，本页不再自己画。 -->
	<PageHeader title={i18n(I18nKey.adminPosts)} dense>
		{#snippet rail()}
			<div class="rail-filter" role="group" aria-label={i18n(I18nKey.postStatusFilterGroup)}>
				<button
					class="rail-btn"
					class:selected={statusFilter === "all"}
					aria-pressed={statusFilter === "all"}
					onclick={() => (statusFilter = "all")}
				>
					{i18n(I18nKey.postAll)}<span class="rail-count">{posts.length}</span>
				</button>
				<button
					class="rail-btn"
					class:selected={statusFilter === "published"}
					aria-pressed={statusFilter === "published"}
					onclick={() => (statusFilter = "published")}
				>
					{i18n(I18nKey.postPublished)}<span class="rail-count"
						>{posts.filter((p) => !p.draft).length}</span
					>
				</button>
				<button
					class="rail-btn"
					class:selected={statusFilter === "draft"}
					aria-pressed={statusFilter === "draft"}
					onclick={() => (statusFilter = "draft")}
				>
					{i18n(I18nKey.postDraft)}<span class="rail-count"
						>{posts.filter((p) => p.draft).length}</span
					>
				</button>
				<!-- 未同步：涵盖「尚未提交到 GitHub」与「已提交但未部署」两种，计数取两者之和 -->
				<button
					class="rail-btn"
					class:selected={statusFilter === "unsynced"}
					class:attention={unsyncedCount > 0}
					aria-pressed={statusFilter === "unsynced"}
					onclick={() => (statusFilter = "unsynced")}
				>
					{i18n(I18nKey.postUnsynced)}<span class="rail-count">{unsyncedCount}</span>
				</button>
			</div>
		{/snippet}

		{#snippet actions()}
			<div class="post-mobile-search">
				<div class="ui-search search-bar">
					<Icon icon="material-symbols:search" class="ui-search-icon" />
					<input
						type="search"
						bind:value={searchTerm}
						placeholder={i18n(I18nKey.postSearchPlaceholder)}
						aria-label={i18n(I18nKey.postSearchLabel)}
						class="ui-search-input"
						data-post-list-search
					/>
					{#if searchTerm}
						<button
							class="ui-search-clear"
							onclick={() => (searchTerm = "")}
							aria-label={i18n(I18nKey.postSearchClear)}
						>
							<Icon icon="material-symbols:close" />
						</button>
					{/if}
				</div>
			</div>

			<div class="post-mobile-tools">
			<!-- 桌面使用原弹层；手机使用底部弹层，二者共享同一份筛选字段。 -->
			{#if isPhone}
				{@render filterButton()}
			{:else}
				<Dropdown bind:open={filterMenuOpen} title={i18n(I18nKey.postFilterTitle)}>
					{#snippet trigger()}
						{@render filterButton()}
					{/snippet}
					{#snippet content()}
						<div class="filter-menu">
							{@render filterFields()}
							{#if hasExtraFilter}
								<button type="button" class="filter-menu-reset" onclick={clearAllFilters}>
									{i18n(I18nKey.postClearFilter)}
								</button>
							{/if}
						</div>
					{/snippet}
				</Dropdown>
			{/if}

			<!-- 导出 / 导入 / 同步收进一个溢出菜单（docs/ADMIN_UI.md §5：页头一行放不下
			     的控件移进 popover，页头只留「搜索 + 新建」）。
			     这三件事都是低频动作：同步有独立面板入口，导入导出更是偶尔一次。
			     常驻三枚带文字的按钮会把页头挤成工具栏，而标题和列表才是这一页的内容。 -->
			{#if onExport || onSync}
				<Dropdown bind:open={moreMenuOpen} title={i18n(I18nKey.postMoreActions)}>
					{#snippet trigger()}
						<button
							class="ui-btn ui-btn-soft header-more"
							aria-label={i18n(I18nKey.postMoreActions)}
							title={i18n(I18nKey.postMoreActions)}
							aria-expanded={moreMenuOpen}
							onclick={() => (moreMenuOpen = !moreMenuOpen)}
						>
							<Icon icon="material-symbols:more-horiz" class="btn-icon" />
						</button>
					{/snippet}
					{#snippet content()}
						<div class="more-menu">
							{#if onExport}
								<button
									class="more-item"
									onclick={() => {
										moreMenuOpen = false;
										onExport?.();
									}}
									disabled={isLoading || importExportBusy}
								>
									<Icon icon="material-symbols:download" />
									<span>{i18n(I18nKey.postExport)}</span>
								</button>
							{/if}
							{#if onSync && !isPhone}
								<button
									class="more-item"
									onclick={() => {
										moreMenuOpen = false;
										onOpenSync?.();
									}}
									disabled={isLoading || isSyncing}
								>
									<Icon icon="material-symbols:cloud" />
									<span>{isSyncing ? i18n(I18nKey.postSyncing) : i18n(I18nKey.postSyncNow)}</span>
								</button>
							{/if}
						</div>
					{/snippet}
				</Dropdown>
			{/if}

				<button class="ui-btn ui-btn-primary header-create" onclick={onCreate}>
					<Icon icon="material-symbols:add" class="btn-icon" />
					<span class="btn-label">{i18n(I18nKey.adminNewPost)}</span>
				</button>
			</div>
		{/snippet}
	</PageHeader>

	<!-- 唯一的滚动区：错误 / 空态 / 列表 / 页脚都装在这里 -->
	<div class="list-scroll">
	<!-- 列表内容 -->
	{#if error}
		<div class="state-container" role="alert">
			<Icon icon="material-symbols:error-outline" class="state-icon error" />
			<p class="state-text" id="post-list-error">{error}</p>
			<button class="ui-btn ui-btn-soft" onclick={onRefresh} aria-describedby="post-list-error">
				{i18n(I18nKey.postRetry)}
			</button>
		</div>
	{:else if !isLoading && filteredPosts.length === 0}
		<div class="state-container">
			<Icon icon="material-symbols:folder-open" class="state-icon" />
			<p class="state-text">{hasExtraFilter ? i18n(I18nKey.postNoMatch) : i18n(I18nKey.postNoPosts)}</p>
			{#if hasExtraFilter}
				<button class="ui-btn ui-btn-ghost" onclick={clearAllFilters}>
					{i18n(I18nKey.postClearFilter)}
				</button>
			{:else}
				<!-- 一篇都没有的时候，唯一有意义的下一步是写第一篇 -->
				<button class="ui-btn ui-btn-primary" onclick={onCreate}>
					<Icon icon="material-symbols:add" class="btn-icon" />
					{i18n(I18nKey.adminNewPost)}
				</button>
			{/if}
		</div>
	{:else}
		<div
			class="md3-table"
			role="table"
			aria-label={i18n(I18nKey.postTableLabel)}
			aria-busy={isLoading}
		>
			{#if isLoading}
				<div class="md3-list skeleton-list" role="rowgroup" aria-hidden="true">
					{#each SKELETON_ROWS as row, i (i)}
						<div class="list-item" role="row">
							<div class="row-body" role="cell">
								<span class="sk sk-title" style:width={row.titleWidth}></span>
								{#if row.intro}
									<span class="sk sk-intro"></span>
								{/if}
							</div>
							<div class="row-side" role="cell">
								<span class="sk sk-line short"></span>
								<span class="sk sk-line tiny"></span>
							</div>
						</div>
					{/each}
				</div>
			{:else}
			<!-- 列表项：一列校样 + 右侧一条账目栏。日期与状态不再是列，而是页边的一行账。
			     按时间分组：默认排序下切「本周 / 更早」，换排序时 postGroups 为空，
			     退回一张连续的列表（分组在按标题排时会自相矛盾）。 -->
			{#each postGroups.length ? postGroups : [{ key: "all", label: "", posts: filteredPosts }] as group (group.key)}
				<div class="md3-list" role="rowgroup" aria-label={group.label || undefined}>
					{#if group.label}
						<div class="list-group" aria-hidden="true">{group.label}</div>
					{/if}
					{#each group.posts as post (post.id)}
					{@const rail = railState(post)}
					<!-- 手机端整行可点直接进编辑器：行内按钮已全部 stopPropagation，
					     键盘用户用 Enter / 空格等价触发。桌面不挂这个行为。 -->
					<div
						class="list-item"
						class:is-tappable={isPhone}
						role="row"
						tabindex={isPhone ? 0 : undefined}
						onclick={isPhone ? () => onEdit(post, "editor") : undefined}
						onkeydown={isPhone
							? (e) => {
									if (e.key === "Enter" || e.key === " ") {
										e.preventDefault();
										onEdit(post, "editor");
									}
								}
							: undefined}
					>
						<div class="row-body" role="cell" data-label={i18n(I18nKey.postColTitle)}>
							<span class="title-line">
								<span class="title" title={post.title}>{post.title}</span>
								{#if post.pinned}
									<Icon icon="material-symbols:push-pin" class="pin-icon" />
									<span class="sr-only">{i18n(I18nKey.postPinned)}</span>
								{/if}
								{#if post.password}
									<Icon icon="material-symbols:lock-outline" class="lock-icon" />
								{/if}
							</span>
							<!-- 一行说完：简介 + 机器数据。样张只有两行（标题 / 这一行），
							     分类与扩展名不再另起一层——它们是「这篇归在哪儿」，
							     和字数同属可扫读的规格信息，挤在同一行才有分量。 -->
							<span class="row-meta">
								<span class="intro" title={post.description || post.slug}>
									{post.description || post.slug}
								</span>
								<!-- 分类与标签：它们决定这篇落在哪个筛选结果里，
								     不显示就等于筛选栏在「盲筛」。最多列两个标签，
								     余量折成 +N，避免把简介挤没。 -->
								{#if post.category}
									<span class="belong" title={post.category}>{post.category}</span>
								{/if}
								{#each (post.tags ?? []).slice(0, 2) as tag (tag)}
									<span class="tag" title={`#${tag}`}>#{tag}</span>
								{/each}
								{#if (post.tags?.length ?? 0) > 2}
									<span class="tag">+{post.tags.length - 2}</span>
								{/if}
								<span class="spec">{specLine(post)}</span>
							</span>
						</div>

						<!-- 账目栏：状态在上、时间在下，都是等宽；悬停时整栏让给动作 -->
						<div class="col row-side" role="cell">
							<div class="ledger">
								<span class="ledger-state" data-tone={rail.tone} title={rail.hint ?? ""}>
									{rail.label}
								</span>
								<span class="ledger-time" title={absoluteTime(post)}>{timeAgo(post)}</span>
								<!-- 手机端副标题要「发布时间」，相对时间（3 天前）读不出具体哪天。
								     两个都渲染，由媒体查询决定显示哪个，不靠 JS 切。 -->
								<span class="ledger-abs">{absoluteTime(post)}</span>
							</div>
							<!-- 悬停动作带文字（样张 .acts 是「查看 / 继续写」两枚文字链）。
							     两个动作对应编辑器里的「编辑」与「预览」两个模式：
							     点在后台查看 → 进编辑器并直接切到预览面板，
							     点编辑 → 进编辑器的书写面板。
							     都留在后台内，不再跳前台文章页——后台自己有预览。 -->
							<div class="icon-actions">
								<button
									class="icon-action view"
									onclick={(e) => {
										/* 手机上行本身可点（进编辑器），动作按钮不能再冒泡 */
										e.stopPropagation();
										onEdit(post, "preview");
									}}
									aria-label={actionLabel(i18n(I18nKey.postView), post.title)}
									title={i18n(I18nKey.postView)}
								>
									<Icon icon="material-symbols:open-in-new-rounded" class="action-icon" />
									<span>{i18n(I18nKey.postView)}</span>
								</button>
								{#if onDownload}
									<button
										class="icon-action download"
										onclick={(e) => {
											/* 行本身将来若加点击行为，这里不能被带着走 */
											e.stopPropagation();
											onDownload?.(post);
										}}
										aria-label={actionLabel(i18n(I18nKey.postDownload), post.title)}
										title={i18n(I18nKey.postDownload)}
									>
										<Icon icon="material-symbols:download" class="action-icon" />
										<span>{i18n(I18nKey.postDownload)}</span>
									</button>
								{/if}
								<button
									class="icon-action edit"
									onclick={(e) => {
										e.stopPropagation();
										onEdit(post, "editor");
									}}
									aria-label={actionLabel(i18n(I18nKey.postEdit), post.title)}
									title={i18n(I18nKey.postEdit)}
								>
									<Icon icon="material-symbols:edit" class="action-icon" />
									<span>{i18n(I18nKey.postEdit)}</span>
								</button>
							</div>
						</div>
						<Icon
							icon="material-symbols:chevron-right"
							class="row-chevron"
						/>
					</div>
					{/each}
				</div>
			{/each}
			{/if}
		</div>

		{#if isLoading}
			<p class="sr-only" role="status" aria-live="polite">
				{i18n(I18nKey.postLoading)}
			</p>
		{:else}
		{/if}
	{/if}
	</div>
		<!-- 页脚按样张常驻：左边一条同步账（上次同步多久前 · 远端多少篇），
	     右边是进同步面板的入口。筛选生效时这一行改成「筛出 N 篇 + 清除」，
	     因为筛选状态下用户问的是「我看到几条」，不是「上次同步什么时候」。
	     未筛选时不再重复总篇数——状态轨已经写着。 -->
		<div class="list-footer">
			{#if hasExtraFilter}
				<div class="footer-stats">
					<span>{i18n(I18nKey.postListCount).replace("{count}", String(filteredPosts.length))}</span>
					<button type="button" class="footer-reset" onclick={clearAllFilters}>
						{i18n(I18nKey.postClearFilter)}
					</button>
				</div>
			{:else}
				<div class="footer-stats">
					<!-- 内容源：回答「这批文章是从哪读的」，与后面的同步账分开 -->
					<span class="footer-source">
						<Icon
							icon={contentSource === "github"
								? "material-symbols:cloud-outline"
								: "material-symbols:folder-outline"}
							class="footer-source-icon"
						/>
						{contentSource === "github"
							? i18n(I18nKey.postSourceGithub)
							: i18n(I18nKey.postSourceLocal)}
					</span>
					<span class="footer-dot" aria-hidden="true">·</span>
					<span class="footer-ledger-full">{footLedger}</span>
					<span class="footer-ledger-short">{footLedgerShort}</span>
				</div>
				{#if onOpenSync}
					<button type="button" class="footer-reset" onclick={() => onOpenSync?.()}>
						{i18n(I18nKey.postSyncNow)}
					</button>
				{/if}
			{/if}
		</div>
		<p class="sr-only" role="status" aria-live="polite">
			{i18n(I18nKey.postResultCount).replace("{count}", String(filteredPosts.length))}
		</p>
</div>

{#if filterMenuOpen && isPhone}
	<div
		class="post-filter-overlay"
		use:portalToBody
		onclick={(event) => {
			if (event.target === event.currentTarget) closeFilter();
		}}
		onkeydown={handleFilterKeydown}
	>
		<section
			class="post-filter-sheet"
			bind:this={filterSheetEl}
			role="dialog"
			aria-modal="true"
			aria-labelledby="post-filter-sheet-title"
		>
			<div class="post-filter-grabber" aria-hidden="true"></div>
			<header class="post-filter-header">
				<h2 id="post-filter-sheet-title">{i18n(I18nKey.postFilterTitle)}</h2>
				<button
					type="button"
					class="ui-btn ui-btn-ghost"
					bind:this={filterCloseEl}
					aria-label={i18n(I18nKey.secretsClose)}
					onclick={closeFilter}
				>
					<Icon icon="material-symbols:close" />
				</button>
			</header>
			<div class="post-filter-fields">{@render filterFields()}</div>
			<footer class="post-filter-actions">
				<button
					type="button"
					class="ui-btn ui-btn-ghost"
					disabled={!hasExtraFilter}
					onclick={clearAllFilters}
				>
					{i18n(I18nKey.postClearFilter)}
				</button>
				<button type="button" class="ui-btn ui-btn-primary" onclick={closeFilter}>
					{i18n(I18nKey.postInfoDone)}
				</button>
			</footer>
		</section>
	</div>
{/if}

{#if rowMenuOpen && rowMenuPost}
	{@const menuPost = rowMenuPost}
	<div
		class="ui-menu post-row-menu"
		role="menu"
		tabindex="-1"
		aria-label={i18n(I18nKey.postMoreActions)}
		style={rowMenuStyle}
		use:portalToBody
		onkeydown={handleRowMenuKeydown}
	>
		<button
			type="button"
			class="ui-menu-item"
			role="menuitem"
			bind:this={rowMenuFirst}
			onclick={() => runRowAction(() => onEdit(menuPost, "preview"))}
		>
			<Icon icon="material-symbols:open-in-new-rounded" />
			<span class="ui-menu-item-label">{i18n(I18nKey.postView)}</span>
		</button>
		<button
			type="button"
			class="ui-menu-item"
			role="menuitem"
			onclick={() => runRowAction(() => onEdit(menuPost, "editor"))}
		>
			<Icon icon="material-symbols:edit" />
			<span class="ui-menu-item-label">{i18n(I18nKey.postEdit)}</span>
		</button>
		{#if onDownload}
			<button
				type="button"
				class="ui-menu-item"
				role="menuitem"
				onclick={() => runRowAction(() => onDownload?.(menuPost))}
			>
				<Icon icon="material-symbols:download" />
				<span class="ui-menu-item-label">{i18n(I18nKey.postDownload)}</span>
			</button>
		{/if}
	</div>
{/if}

<!-- 冲突检查结果：显示状态；真冲突时给出两个方向的覆盖按钮，不做自动合并 -->

<!-- 同步面板：打开时先只读检查并展示差异与失败原因，用户点面板内的按钮才真正执行。
     onSynced 必须接「刷新列表」而不是 handleSync —— 后者自己就会 POST /sync，
     挂上去会导致面板同步完再拉一遍。 -->

<style>
	.md3-list-container {
		/* M3 语义角色 → 项目 token 映射。刻意不引入官方默认紫色，
		   保持品牌紫（hue 275）+ 莫奈柔彩的整体语言。 */
		--md-on-surface: var(--deep-text);
		--md-on-surface-variant: var(--content-meta);
		--md-outline: var(--line-divider);

		/* 三级墨阶，取样张 ink / ink2 / ink3 的递进比例（相邻约 2 倍）。
		   底色 rgb(26,29,36) 上的实测对比度：
		     --deep-text  14.55:1  标题（一级）
		     62%           7.18:1  二级：简介、状态字、分组头
		     50%           4.55:1  三级：字数规格、时间
		   二级直接用样张 ink2 的 62%——78% 与一级只差 1.5 倍，层级会糊。
		   三级样张用 40%(3.78:1)，低于 rules/a11y.md 的 4.5:1，
		   取 50% 是保住 AA（实测 4.55:1）前提下最接近样张的值。
		   三级同一色相只改浓度，所以层次靠深浅而不是换色。 */
		--md-ink-2: color-mix(in srgb, var(--deep-text) 62%, transparent);
		--md-ink-3: color-mix(in srgb, var(--deep-text) 50%, transparent);

		/* primary 直接当文字色只有 2.7:1（暗色 7.4:1 尚可，亮色不达标），
		   朝 deep-text 混 42% 后亮色 7.4:1、暗色 11.1:1，两端都稳过 AA。 */
		--md-primary-text: color-mix(in srgb, var(--primary) 42%, var(--deep-text));

		--md-surface-container-high: color-mix(in srgb, var(--primary) 6%, var(--card-bg));
		--md-state-layer-hover: color-mix(in srgb, var(--deep-text) 5%, transparent);
		/* 行悬停单独一档：行面积大、需要比小控件（5%）更明确的反馈，
		   8% 实测红通道偏移 15%，清晰可见但仍克制。 */
		--md-row-hover: color-mix(in srgb, var(--deep-text) 8%, transparent);

		/* 语义色当文字用时统一朝 deep-text 混一档，理由同上。
		   徽章文字底色是「语义色 15% over 行底」，比行底更饱和，
		   所以权重须低于 70%（70% 时徽章只有 4.34:1），取 55% 得 5.6:1。
		   info 同理：82% 在 surfHigh 上只剩 4.40:1，降到 72% 补齐。 */
		--md-success-text: color-mix(in srgb, var(--success) 55%, var(--deep-text));
		--md-warning-text: color-mix(in srgb, var(--warning) 55%, var(--deep-text));
		--md-info-text: color-mix(in srgb, var(--info) 72%, var(--deep-text));
		--md-destructive-text: color-mix(in srgb, var(--destructive) 88%, var(--deep-text));

		/* 统一控件规格：工具栏内所有控件共用高度、圆角、间距。
		   此前搜索框 48px / 按钮 44px / chip 40px 三种高度、28/22/20/8px 四种圆角
		   混排，视觉上参差不齐，这里收敛为一套 token。
		   圆角取 10px 方角而非胶囊：与参考项目（flare-stack-blog）后台
		   post-manager 的控件圆角一致，40px 高配 10px 圆角是方形按钮观感。 */
		--md-control-h: 44px;
		--md-control-r: 10px;
		--md-control-gap: 0.5rem;

		/* 账目栏宽度：三个 34px 图标 + 两个 12px 间隙 = 126px，
		   留 6px 余量。图标在悬停时接管这一栏，宽度必须容得下它们，
		   否则行会在悬停瞬间抖动。 */
		--post-rail-w: 8.25rem;

		/* 纵向 flex：页头与筛选固定，其余交给 .list-scroll 滚动。
	   高度由外层 .posts-shell 决定（与侧栏等高）。 */
	display: flex;
	flex-direction: column;
	height: 100%;
	min-height: 0;
	overflow: hidden;
}

	/* 固定区：不随列表滚动（页头由 PageHeader 自己处理） */
	.filter-row {
		flex-shrink: 0;
	}

	/* 页头筛选弹层（分类 / 标签 / 排序）。
	     三枚下拉原本独占一行 59px，把首行推到 224px；样张是 120px。
	     收进弹层后页头恢复一条基线，筛选生效时按钮显示计数。
	     菜单体 portal 到 body，所以内容样式必须用 :global。 */
	:global(.filter-menu) {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		min-width: 15rem;
		padding: 0.25rem;
	}

	:global(.filter-menu-field) {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
	}

	:global(.filter-menu-field > span) {
		font-size: var(--admin-fs-meta, 12px);
		/* 菜单 portal 到 body，取不到 .md3-list-container 上的 --md-ink-2，
		   一律用全局 token，否则这条 color 是空声明。 */
		color: var(--content-meta);
	}

	/* 分类 / 标签改成列表：一行 = 勾选 + 名称 + 数量。
	   标签可能很多，给一个上限并允许内部滚动，菜单不至于顶出视口。 */
	:global(.filter-options) {
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
		max-height: 14rem;
		overflow-y: auto;
	}

	:global(.filter-option) {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.375rem 0.5rem;
		border-radius: var(--radius-sm, 0.375rem);
		cursor: pointer;
	}

	:global(.filter-option:hover) {
		background: var(--btn-plain-bg-hover);
	}

	:global(.filter-option input) {
		margin: 0;
		flex-shrink: 0;
		accent-color: var(--primary);
	}

	:global(.filter-option-name) {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: var(--admin-fs-meta, 12px);
		color: var(--deep-text);
	}

	/* 数量是机器数据：等宽、贴右、弱一档 */
	:global(.filter-option-count) {
		flex-shrink: 0;
		font-size: var(--admin-fs-data, 11px);
		font-variant-numeric: tabular-nums;
		color: var(--content-meta);
	}

	:global(.filter-menu-reset) {
		align-self: flex-start;
		padding: 0.25rem 0.5rem;
		border: none;
		border-radius: var(--radius-sm, 0.375rem);
		background: transparent;
		color: var(--btn-content);
		font: inherit;
		font-size: var(--admin-fs-meta, 12px);
		cursor: pointer;
	}

	:global(.filter-menu-reset:hover) {
		background: var(--md-state-layer-hover);
	}

	/* 筛选按钮上的计数徽标：只有存在生效中的筛选器才出现，
	   点击后能一眼看出「还筛着什么」，不必逐个打开确认。 */
	.filter-count {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 1.125rem;
		height: 1.125rem;
		padding: 0 0.25rem;
		border-radius: 999px;
		background: var(--primary);
		color: var(--page-bg);
		font-size: var(--admin-fs-data, 11px);
		font-weight: 600;
		line-height: 1;
	}

	/* 页头溢出菜单（导出 / 导入 / 同步）。
	   菜单体由 Dropdown 定位并 portal 到 body，组件作用域选择器到不了那里，
	   所以这三条用 :global —— 这是 portal 的既有约定，不是绕过作用域。 */
	:global(.more-menu) {
		display: flex;
		flex-direction: column;
		min-width: 11rem;
	}

	:global(.more-menu .more-item) {
		display: flex;
		align-items: center;
		gap: 0.625rem;
		padding: 0.5rem 0.75rem;
		border: none;
		border-radius: var(--radius-sm, 0.375rem);
		background: transparent;
		color: var(--md-on-surface);
		font: inherit;
		font-size: var(--admin-fs-body, 14px);
		text-align: left;
		cursor: pointer;
		white-space: nowrap;
	}

	:global(.more-menu .more-item:hover:not(:disabled)) {
		background: var(--md-state-layer-hover);
	}

	:global(.more-menu .more-item:disabled) {
		opacity: 0.5;
		cursor: default;
	}

	/* ── 页头：标题、状态轨、搜索、操作同一条基线 ──
	   把原来「页头 / 筛选条 / 工具栏」三层压成一层；书签式下划线只留给当前筛选项。 */
	/* 状态轨：文字 + 等宽计数，选中项靠底部细线，未选中只是更暗的字 */
	.rail-filter {
		display: flex;
		align-items: center;
		gap: 1.125rem;
		min-width: 0;
		overflow-x: auto;
		scrollbar-width: none;
	}

	.rail-filter::-webkit-scrollbar {
		display: none;
	}

	.rail-btn {
		display: inline-flex;
		align-items: baseline;
		gap: 0.375rem;
		padding: 0 0 0.1875rem;
		border: none;
		border-bottom: 1.5px solid transparent;
		background: none;
		font: inherit;
		font-size: var(--admin-fs-meta, 12px);
		color: var(--md-on-surface-variant);
		white-space: nowrap;
		cursor: pointer;
		transition:
			color 0.15s,
			border-color 0.15s;
	}

	.rail-btn:hover {
		color: var(--md-on-surface);
	}

	.rail-btn:focus-visible {
		outline: 2px solid var(--md-primary-text);
		outline-offset: 2px;
	}

	.rail-btn.selected {
		color: var(--md-on-surface);
		border-bottom-color: var(--md-on-surface);
	}

	/* 「未同步」有内容时才用主色：颜色表示「需要你动手」，不是给状态发彩标 */
	.rail-btn.attention,
	.rail-btn.attention .rail-count {
		color: var(--md-primary-text);
	}

	.rail-count {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--admin-fs-data, 11px);
		font-variant-numeric: tabular-nums;
		color: var(--md-on-surface-variant);
	}

	.rail-btn.selected .rail-count {
		color: inherit;
	}

	.search-bar {
		/* 外观直接继承 ui-base 的 .ui-search（与前台 /anime 搜索框一致），
		   这里只控制页头里的占位宽度。 */
		flex: 0 1 auto;
		width: min(15rem, 100%);
	}

	.header-sync,
	.header-create,
	.header-filter,
	.header-more {
		flex-shrink: 0;
		white-space: nowrap;
	}

	/* 桌面：包装层不参与布局，搜索与筛选按钮仍直接排在页头操作行里 */
	.post-mobile-search,
	.post-mobile-tools {
		display: contents;
	}

	:global(.row-chevron) {
		display: none;
	}

	.footer-ledger-short {
		display: none;
	}

	/* 按钮内图标统一 19px、文字左侧（图标先于文字，gap 8px） */
	:global(.btn-icon) {
		font-size: 1.1875rem;
		flex-shrink: 0;
	}

	/* ── 筛选行：常驻但不抢眼，三个紧凑控件，无分隔线 ── */
	.filter-row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		flex-wrap: wrap;
		padding: 0.75rem var(--admin-gutter, 1.5rem) 0.25rem;
	}

	.filter-field {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		flex-shrink: 0;
	}

	/* Select 默认 100%，在 flex 行里会撑满剩余空间 */
	.filter-field :global(.select-root) {
		width: 8.5rem;
	}

	.filter-label {
		font-size: var(--admin-fs-meta, 12px);
		color: var(--md-on-surface-variant);
		white-space: nowrap;
	}

	.filter-reset {
		margin-left: auto;
		padding: 0.25rem 0.5rem;
		border: none;
		border-radius: var(--radius-sm, 0.375rem);
		background: none;
		color: var(--btn-content);
		font: inherit;
		font-size: var(--admin-fs-meta, 12px);
		font-weight: 500;
		cursor: pointer;
	}

	.filter-reset:hover {
		background: color-mix(in srgb, var(--primary) 8%, transparent);
	}

	.filter-reset:focus-visible {
		outline: 2px solid var(--md-primary-text);
		outline-offset: -2px;
	}

	/* ── 唯一滚动区 ── */
	.list-scroll {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		scrollbar-gutter: stable;
		padding: 0.5rem var(--admin-gutter, 1.5rem) 0.75rem;
	}

	/* ── 状态容器 ── */
	.state-container {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.75rem;
		padding: 3rem 1rem;
		text-align: center;
		/* 空态/错误态在固定高容器内占满剩余空间并居中 */
		flex: 1;
	}

	:global(.state-icon) {
		font-size: 3rem;
		color: var(--md-on-surface-variant);
	}

	:global(.state-icon.error) {
		color: var(--md-destructive-text);
	}

	.state-text {
		color: var(--md-on-surface-variant);
		font-size: var(--admin-fs-body, 14px);
	}

	/* 加载骨架：占位块与真实行共用 .list-item 的列网格与 min-height，
	   列宽行高在加载前后不变，内容到位时页脚与下方内容不位移。
	   底色用 on-surface 与透明度混色，明暗主题下分层方向自动正确。 */
	.sk {
		display: block;
		background: color-mix(in srgb, var(--md-on-surface) 12%, transparent);
		border-radius: 6px;
		animation: skPulse 1.4s ease-in-out infinite;
	}

	.sk-title {
		max-width: 100%;
		height: 20px;
	}

	.sk-intro {
		width: 55%;
		height: 12px;
		border-radius: 4px;
	}

	/* 占位行的账目栏：两行短线，右对齐，与真实行的两行账目同高 */
	.skeleton-list .row-side {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		justify-content: center;
		gap: 0.375rem;
		height: auto;
	}

	.sk-line {
		width: 100%;
		height: 10px;
	}

	.sk-line.short {
		width: 64%;
	}

	.sk-line.tiny {
		width: 44%;
	}

	/* 占位行没有可点内容，响应 hover 会让人以为它能点 */
	.skeleton-list .list-item:hover {
		background: none;
	}

	@keyframes skPulse {
		0%,
		100% {
			opacity: 1;
		}
		50% {
			opacity: 0.4;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.sk {
			animation: none;
		}
	}

	/* ── 数据表 ── */
	/* 列表形态（对齐参考项目 post-list-table）：不叠表格边框/圆角，
	   行间分隔线承担划分；表头轻量左对齐（13px/500 灰字），随滚动吸顶。 */
	.md3-table {
		/* 滚动交给 .list-scroll；这里只是普通块，表头相对它吸顶走的是
		   最近的滚动祖先，仍然是 .list-scroll。 */
	}

	/* 时间分组头：等宽小字 + 一条延伸到右边的细线，与样张的 group 一致。
	   它不是列表项，不参与行悬停，也不吃负边距——它标记的是一段区间，
	   不是其中一行。
	   横线的对比度比 --md-outline 提一档：行分隔线是 0.08 白，用作装饰可以，
	   用作分组边界就几乎看不见（实测截图上是一条空白）。 */
	.list-group {
		display: flex;
		align-items: center;
		gap: 0.875rem;
		padding: 1.25rem 0 0.5625rem;
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--admin-fs-data, 11px);
		letter-spacing: 0.04em;
		font-weight: 500;
		/* 三级墨色：分组头只是区间标记，不承担内容权重。
		   样张 .group 用的正是 ink3；此前误设为二级，和简介同重，
		   放大截图后能看出它抢了正文的注意力。 */
		color: var(--md-ink-3);
	}

	.list-group::after {
		content: "";
		flex: 1;
		height: 1px;
		/* 16% 白在深底上几乎看不见；28% 才是「看得见但仍克制」的边界线 */
		background: color-mix(in srgb, var(--deep-text) 28%, transparent);
	}

	/* 第一个分组头不需要额外上边距：页头已经给了分隔 */
	.md3-list:first-of-type .list-group {
		padding-top: 0.25rem;
	}

	/* 列表项：一列校样。负边距让标题左缘与页头同轴，
	   悬停底色却能一直铺到卡片边缘。 */
	.list-item {
		display: grid;
		grid-template-columns: minmax(0, 1fr) var(--post-rail-w);
		align-items: center;
		gap: 1.5rem;
		margin: 0 calc(var(--admin-gutter, 1.5rem) * -1);
		padding: 0.75rem var(--admin-gutter, 1.5rem);
		min-height: 72px;
		border-bottom: 1px solid var(--md-outline);
		transition: background 0.15s;
	}

	.list-item:last-child {
		border-bottom: none;
	}

	.list-item:hover {
		background: var(--md-row-hover);
	}

	/* ── 账目栏 ──
	   页边的一行账：状态在上、相对时间在下，靠右成栏。
	   等宽字体负责机器数据；中文状态词会自然回落到 CJK 正文，
	   于是「左边人写的、右边仓库记的」这个区分不需要额外装饰就成立。 */
	.row-side {
		position: relative;
		align-self: center;
		height: 2.5rem;
		padding: 0;
	}

	.ledger {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		justify-content: center;
		gap: 0.125rem;
		/* 等宽栈后面必须接中文无衬线回退：
		   JetBrains Mono / Monaco / Consolas 都没有中文字形，
		   「已发布」这类中文会落到系统默认衬线（Windows 是宋体），
		   小字号下显得又细又虚。补上 CJK 无衬线后中文不再走衬线。 */
		font-family:
			var(--font-mono, ui-monospace, monospace),
			"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif;
		font-variant-numeric: tabular-nums;
		text-align: right;
		white-space: nowrap;
		transition: opacity 0.13s ease;
	}

	.ledger-state {
		font-size: var(--admin-fs-meta, 12px);
		font-weight: 500;
		letter-spacing: 0.02em;
		color: var(--md-ink-2);
	}

	/* 只有「需要你动手」的状态升到主色，其余都是墨色深浅 */
	.ledger-state[data-tone="attention"] {
		color: var(--md-primary-text);
	}

/* 已发布是最安静的一档：它不需要你做任何事 */
	.ledger-time {
		font-size: var(--admin-fs-data, 11px);
		font-weight: 400;
		/* 与状态字同色：靠字号（11 对 12）与字重（400 对 500）区分，
		   不再压暗——透明度差 1.5 个对比度单位，人眼看不出来。
		   docs/ADMIN_UI.md §3：Weight carries hierarchy before colour does. */
		color: var(--md-ink-3);
	}

	/* 绝对日期只在手机端出现（副标题要「发布时间」），桌面用相对时间 */
	.ledger-abs {
		display: none;
		font-size: var(--admin-fs-data, 11px);
		font-weight: 400;
		color: var(--md-ink-3);
	}

	/* 悬停/聚焦时整栏让给动作：账目淡出，三枚按钮在同一个位置浮上来，
	   行不会因为出现按钮而变宽。 */
	.list-item:hover .ledger,
	.list-item:focus-within .ledger {
		opacity: 0;
	}

	/* 行正文：标题 / 摘要 / 归档信息，三层同左缘 */
	.row-body {
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
		min-width: 0;
	}

	/* 置顶图标：实心大头针（对齐参考项目 lucide Pin），
	   颜色沿用莫奈色板天空蓝（压深保证非文本对比 ≥3:1） */
	:global(.pin-icon) {
		font-size: 1.125rem;
		color: var(--monet-sky);
		flex-shrink: 0;
		line-height: 1;
	}

	/* 标题是列表的视觉锚点：加大加粗，并用 on-surface（暗色下接近纯白），
	   亮色主题下 on-surface 是深色，符合「最亮/最重」的层级意图而非硬编码纯白。 */
	.title {
		font-size: var(--admin-fs-item, 17px);
		font-weight: 600;
		letter-spacing: 0.01em;
		color: var(--md-on-surface);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		min-width: 0;
	}

	/* 标题行：标题 + 锁图标同排，锁图标紧随文字（空心、蓝色，与置顶一致） */
	.title-line {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		min-width: 0;
	}

	:global(.lock-icon) {
		font-size: 1rem;
		color: var(--monet-sky);
		flex-shrink: 0;
	}

	/* 摘要：给人读的第二行 */
	/* 简介行：文字 + 规格同一行，基线对齐。
	   样张的 .row .d 就是这个结构——简介占满剩余宽度并省略号收尾，
	   规格用等宽、不换行、不压缩，贴在行尾。
	   两者刻意不同色：简介是被读的内容，规格是被扫的编号，
	   同色会让一行读成一句话（实测两者都是 7.94:1 时完全分不开）。 */
	.row-meta {
		display: flex;
		align-items: baseline;
		gap: 0.5625rem;
		margin-top: 0.1875rem;
		min-width: 0;
	}

	.intro {
		font-size: var(--admin-fs-meta, 12px);
		font-weight: 400;
		color: var(--md-ink-2);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		min-width: 0;
	}

	/* 规格：字数与扩展名。机器数据，等宽、贴行尾、不许折行。
	   分层只靠字体与字号，不靠透明度：55% 与 60% 只差 1.5 个对比度单位，
	   人眼分辨不出；再压暗就掉到 4.5:1 以下，11px 会读不清。
	   等宽 + 更小字号 + 千分位已经足够把它和简介分开。 */
	/* 分类与标签：同属「这篇归在哪儿」，与简介同一行、比简介弱一档。
	   标签加 # 前缀，和分类在视觉上分开，不必再加分隔符。 */
	.belong,
	.tag {
		font-size: var(--admin-fs-meta, 12px);
		color: var(--md-ink-3);
		white-space: nowrap;
		flex-shrink: 0;
		max-width: 7rem;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.tag {
		color: var(--md-ink-2);
	}

	.spec {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--admin-fs-data, 11px);
		letter-spacing: 0.02em;
		color: var(--md-ink-3);
		white-space: nowrap;
		flex-shrink: 0;
	}

	/* 归档信息：独立一层，小一号、等宽。它回答的是「这篇归在哪儿」，
	   不是行文的一部分，所以不能跟摘要排在同一行里读。 */
	.meta-line {
		display: flex;
		align-items: baseline;
		gap: 0.75rem;
		/* 摘要与归档行之间再让开 2px：两行灰字靠太近就又读成一段了 */
		margin-top: 0.125rem;
		line-height: 1.3;
		min-width: 0;
	}

	.meta-cat {
		font-size: var(--admin-fs-data, 11px);
		color: var(--md-on-surface-variant);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.meta-ext {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--admin-fs-data, 11px);
		letter-spacing: 0.02em;
		color: var(--md-on-surface-variant);
		white-space: nowrap;
		flex-shrink: 0;
	}

	/* 操作列 - 图标按钮
	   文字按钮退到图标后，红色「删除」不再抢占整行视线，删除与编辑之间也有独立
	   命中区（原先两个纯文本按钮相邻，容易误点）。视觉 34px + 伪元素外扩到 44dp，
	   触控目标达标又不撑高行。 */
	/* 操作按钮：查看与编辑。删除不在行内——它在编辑器头部，
	   那里才是「这篇不要了」这个决定该发生的地方。
	   视觉 34px + 伪元素外扩到 44dp，触控目标达标又不撑高行。 */
	.icon-actions {
		/* 与 .ledger 同一个格子：平时不占视觉，悬停/聚焦时接替它 */
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: flex-end;
		/* 12px 间距 + 伪元素外扩 4px：命中区之间净留 4px 间隙。 */
		gap: 0.75rem;
		opacity: 0;
		pointer-events: none;
		transition: opacity 0.13s ease;
	}

	/* 键盘用户同样能看到动作：focus-within 由行内任一可聚焦元素触发 */
	.list-item:hover .icon-actions,
	.list-item:focus-within .icon-actions {
		opacity: 1;
		pointer-events: auto;
	}

	/* 行内动作是「图标 + 文字」的文字链，不是方形图标按钮。
	   样张 .side .acts 就是两条文字链（查看 / 继续写）：
	   方形按钮在 34px 里只能放图标，两个动作要靠猜；
	   带文字后「在后台查看」和「编辑」的差别一眼可见。
	   高度仍是 34px 保住命中区，横向内距 8px 让文字与图标成组。 */
	:global(.icon-action) {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: 0.3125rem;
		height: 34px;
		padding: 0 0.5rem;
		border: none;
		border-radius: 10px;
		background: transparent;
		color: var(--md-on-surface-variant);
		font: inherit;
		font-size: var(--admin-fs-meta, 12px);
		white-space: nowrap;
		cursor: pointer;
		text-decoration: none;
		transition:
			background-color 0.15s,
			color 0.15s;
	}

	/* 命中区外扩到 44px：34px 视觉 + 上下左右各 5px。与 12px 间距配合后
	   相邻命中区不重叠（净间隙 2px），既保住触控目标又不会让两个按钮的
	   热区串在一起 */
	:global(.icon-action::after) {
		content: "";
		position: absolute;
		inset: -5px;
		border-radius: 10px;
	}

	:global(.icon-action:hover) {
		background: var(--md-state-layer-hover);
		color: var(--md-on-surface);
	}

	:global(.icon-action:focus-visible) {
		outline: 2px solid currentcolor;
		outline-offset: 1px;
	}

	:global(.action-icon) {
		font-size: 1.25rem;
	}

	/* 悬停时才显出语义色，静止状态两枚图标同为中性灰 */
	.icon-action.view:hover {
		background: color-mix(in srgb, var(--info) 14%, transparent);
		color: var(--md-info-text);
	}

	.icon-action.edit:hover {
		background: color-mix(in srgb, var(--primary) 14%, transparent);
		color: var(--md-primary-text);
	}

	/* Footer：固定在卡片左下角（不随列表滚动），
	   与列表之间用一条细分隔线分层（对齐参考项目 post-list-footer）。 */
	/* Footer：固定在卡片底部（不随列表滚动），与列表之间用一条细分隔线分层。
	   靠 .md3-list-container 的 flex 纵向布局实现：页脚是它的直接子项，
	   flex-shrink: 0 + margin-top: auto 把它压到底，上面 .list-scroll 吃掉剩余高度。
	   不做 sticky/fixed——那两种会让它悬浮在内容之上，而这里它是卡片的一部分。 */
	.list-footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		flex-shrink: 0;
		margin-top: auto;
		/* 水平内距必须与 .list-scroll / .list-item 共用 --admin-gutter，
		   这样页脚的左右文字与上方每一行的标题线在同一条竖线上。
		   此前写死 1rem（16px）与 gutter 的 24px 差 8px，页脚比列表缩进一格。
		   竖直方向用间距封闭集里的 0.75rem（12px），与行内边距同档。 */
		padding: 0.75rem var(--admin-gutter, 1.5rem);
		border-top: 1px solid var(--md-outline);
		/* 与样张 .list-foot 一致：账目行用等宽小字，它是数据不是正文 */
		font-family: var(--font-mono, ui-monospace, monospace);
		color: var(--md-on-surface-variant);
		font-size: var(--admin-fs-data, 11px);
		letter-spacing: 0.02em;
	}

	/* 左侧统计：只在筛选时出现，因此不必再分成「总数 + 未同步」两段 */
	.footer-source {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
	}

	.footer-source-icon {
		font-size: 0.875rem;
		opacity: 0.7;
	}

	.footer-dot {
		opacity: 0.5;
	}

	.footer-stats {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		flex-wrap: wrap;
		min-width: 0;
	}

	.footer-reset {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		padding: 0.25rem 0.5rem;
		border: none;
		border-radius: var(--radius-sm, 0.375rem);
		background: transparent;
		color: var(--btn-content);
		font: inherit;
		/* 跟页脚同一档：页脚是等宽 11px，按钮不跟着缩会显得比账目还重 */
		font-size: var(--admin-fs-data, 11px);
		font-weight: 500;
		cursor: pointer;
		transition: background 0.15s;
	}

	.footer-reset:hover {
		background: color-mix(in srgb, var(--primary) 8%, transparent);
	}

	.footer-reset:focus-visible {
		outline: 2px solid var(--md-primary-text);
		outline-offset: -2px;
	}

	/* ── 自适应：按可用宽度而非设备类别切换 ── */

	/* 中等宽度：页头的搜索先让位，筛选行继续常驻 */
	@media (max-width: 1180px) {
		.search-bar {
			width: min(12rem, 100%);
		}
	}

	/* 窄屏：顶栏已经显示标题与主操作，页头只留状态轨与搜索 */
	@media (max-width: 1023px) {
		/* 窄屏：顶栏已经给了新建与同步，页头只留搜索 */
		.header-create,
		.header-sync {
			display: none;
		}

		/* 页头在手机端让位给全宽状态 tab：去掉外层内距，由 tab 与操作区各自控制 */
		:global(.md3-list-container .page-header) {
			gap: 0;
			padding: 0;
			border-bottom: none;
		}

		:global(.md3-list-container .page-header-rail) {
			display: block;
			width: 100%;
			overflow: visible;
		}

		:global(.md3-list-container .page-header-actions) {
			flex: 1 1 100%;
			flex-wrap: wrap;
			gap: 0.5rem;
			padding: 12px var(--admin-gutter, 16px) 0;
		}

		.rail-filter {
			display: grid;
			grid-template-columns: repeat(4, minmax(0, 1fr));
			gap: 0;
			width: 100%;
			overflow: visible;
			padding: 0 var(--admin-gutter, 16px);
			border-bottom: 1px solid var(--line-divider);
		}

		.rail-btn {
			position: relative;
			display: flex;
			align-items: center;
			justify-content: center;
			gap: 4px;
			height: 44px;
			padding: 0;
			border-bottom: none;
			font-size: 13px;
			font-weight: 500;
			color: var(--content-meta);
		}

		.rail-btn.selected {
			color: var(--primary);
			font-weight: 600;
		}

		.rail-btn.selected::after {
			content: "";
			position: absolute;
			left: 8px;
			right: 8px;
			bottom: -1px;
			height: 3px;
			border-radius: 3px 3px 0 0;
			background: var(--primary);
		}

		.rail-count {
			font-family: inherit;
			font-size: 12px;
			font-weight: 500;
			color: inherit;
		}

		.search-bar {
			width: 100%;
			max-width: none;
			height: 44px;
		}

		.filter-row {
			padding: 0.5rem var(--admin-gutter, 16px) 0;
		}

		.list-scroll {
			padding: 0 var(--admin-gutter, 16px)
				calc(72px + env(safe-area-inset-bottom, 0px));
		}

		/* 手机：搜索独占一行，筛选与更多收成图标按钮排在搜索右侧同一行；
		   排序并入筛选面板，不再单独占一个入口 */
		.post-mobile-search {
			display: block;
			flex: 1 1 0;
			min-width: 0;
		}

		.header-filter,
		.header-more {
			position: relative;
			display: inline-flex;
			align-items: center;
			justify-content: center;
			flex-shrink: 0;
			width: 40px;
			min-height: 40px;
			height: 40px;
			padding: 0;
			border-radius: 12px;
			gap: 0;
			white-space: nowrap;
		}

		.header-filter :global(.btn-icon) {
			font-size: 18px;
		}

		.header-filter-label {
			display: none;
		}

		.header-filter .filter-count {
			position: absolute;
			top: 2px;
			right: 2px;
			min-width: 16px;
			height: 16px;
			padding: 0 4px;
			font-size: 10px;
			line-height: 1;
		}

		.header-filter::after,
		.header-more::after {
			content: "";
			position: absolute;
			left: 0;
			right: 0;
			top: -2px;
			bottom: -2px;
		}
	}

	/* 紧凑宽度：表格降级为堆叠列表项，而不是拉出 700px 横向滚动条。 */
	@media (max-width: 860px) {
		.rail-filter {
			overflow-x: auto;
			padding-bottom: 0.125rem;
		}

		/* 分类/标签/排序：一排可横滑的胶囊，不再一人一行 */
		.filter-row {
			flex-wrap: nowrap;
			overflow-x: auto;
			padding-bottom: 0.5rem;
			scrollbar-width: none;
			-ms-overflow-style: none;
		}

		.filter-row::-webkit-scrollbar {
			display: none;
		}

		.filter-field {
			flex: 0 0 auto;
		}

		.filter-field :global(.select-root) {
			width: auto;
			flex: 0 0 auto;
		}

		/* 胶囊外观：32px 高、12px 圆角、次要面板底 */
		.filter-field :global(.select-trigger) {
			position: relative;
			width: auto;
			height: 32px;
			min-height: 32px;
			padding: 0 0.5rem;
			gap: 0.25rem;
			border-radius: 12px;
			background: var(--btn-regular-bg);
			color: var(--deep-text);
			font-size: var(--admin-fs-meta, 12px);
		}

		/* 视觉 32px 仍低于 44px 触控下限，用伪元素纵向外扩 */
		.filter-field :global(.select-trigger)::after {
			content: "";
			position: absolute;
			left: 0;
			right: 0;
			top: -6px;
			bottom: -6px;
			border-radius: 12px;
		}

		/* 窄屏：标题单独一行拿满宽度，账目栏与动作并到下方一条横排。
		   触屏没有悬停，账目和按钮必须同时可见，不能靠 hover 才显形。 */
		.list-item {
			display: flex;
			flex-direction: column;
			align-items: stretch;
			gap: 0.5rem;
			/* 桌面的负边距在这里必须复位：外壳留白只有 1rem，
			   负内距会把文字推出卡片左缘 */
			margin: 0;
			padding: 1rem 0;
		}

		.row-side {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 0.75rem;
			height: auto;
			min-height: 32px;
			/* 桌面网格里它是居中的单元格；这里父级变成列向 flex，
			   center 会让它按内容宽度水平居中，必须改回撑满 */
			align-self: stretch;
		}

		.ledger {
			position: static;
			flex-direction: row;
			align-items: baseline;
			gap: 0.5rem;
		}

		/* 悬停换栏只对指针设备有意义；窄屏下两者并存 */
		.list-item:hover .ledger,
		.list-item:focus-within .ledger {
			opacity: 1;
		}

		.icon-actions {
			position: static;
			opacity: 1;
			pointer-events: auto;
		}

		.title {
			white-space: normal;
			overflow-wrap: anywhere;
		}
	}

	/* ── 手机（≤768px）：把纵向空间还给列表 ── */
	@media (max-width: 768px) {
		.filter-row {
			padding: 0.375rem var(--admin-gutter, 16px) 0;
		}

		.list-scroll {
			padding: 0 var(--admin-gutter, 16px) 0.5rem;
		}

		.title {
			font-size: 15px;
			font-weight: 600;
			line-height: 1.4;
			letter-spacing: 0;
		}

		/* 手机列表项：标题在上、状态/日期在下，右侧箭头提示整行可点 */
		.list-item {
			display: grid;
			grid-template-columns: minmax(0, 1fr) 18px;
			grid-template-rows: auto auto;
			column-gap: 12px;
			row-gap: 6px;
			align-items: start;
			min-height: 0;
			margin: 0;
			padding: 12px 0;
			border-bottom: 1px solid var(--line-divider);
		}

		.row-body {
			grid-column: 1;
			grid-row: 1;
			gap: 0;
		}

		.row-side {
			grid-column: 1;
			grid-row: 2;
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 8px;
			height: auto;
			min-height: 0;
			align-self: start;
		}

		.ledger {
			flex-direction: row;
			align-items: center;
			justify-content: flex-start;
			gap: 8px;
			font-family: inherit;
			text-align: left;
		}

		.ledger-state {
			font-size: 12px;
			font-weight: 500;
			color: var(--content-meta);
		}

		.ledger-state[data-tone="draft"] {
			color: var(--deep-text);
		}

		.ledger-abs {
			display: inline;
			font-size: 12px;
			color: var(--content-meta);
		}

		.title-line {
			align-items: flex-start;
			gap: 6px;
		}

		:global(.pin-icon),
		:global(.lock-icon) {
			margin-top: 2px;
			color: var(--content-meta);
		}

		:global(.row-chevron) {
			display: inline-flex;
			grid-column: 2;
			grid-row: 1 / span 2;
			align-self: center;
			font-size: 18px;
			color: var(--content-meta);
		}

		.list-group {
			gap: 12px;
			padding: 16px 0 0;
			font-family: inherit;
			font-size: 12px;
			font-weight: 500;
			letter-spacing: 0;
			color: var(--content-meta);
		}

		.md3-list:first-of-type .list-group {
			padding-top: 16px;
		}

		.list-group::after {
			background: var(--line-divider);
		}

		/* 操作按钮：34px → 32px、圆角 8px、间距 4px；命中区保持 44px */
		.icon-actions {
			gap: 0.25rem;
		}

		:global(.icon-action) {
			width: 32px;
			height: 32px;
			border-radius: 8px;
		}

		/* 32px 是图标按钮的尺寸，装不下「下载」两个字——文字会溢出到卡片外。
		   手机上只留图标，名称由 aria-label / title 承担。 */
		:global(.icon-action span) {
			display: none;
		}

		:global(.icon-action::after) {
			inset: -6px;
		}

		:global(.icon-action .action-icon) {
			font-size: 1rem;
		}

		.list-footer {
			gap: 12px;
			padding: 10px var(--admin-gutter, 16px) max(10px, env(safe-area-inset-bottom));
			border-top: 1px solid var(--line-divider);
			font-family: inherit;
			font-size: 12px;
			letter-spacing: 0;
		}

		.footer-stats {
			gap: 6px;
			flex-wrap: nowrap;
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
		}

		.footer-stats > span {
			overflow: hidden;
			text-overflow: ellipsis;
		}

		.footer-source-icon {
			font-size: 16px;
			opacity: 1;
		}

		.footer-ledger-full {
			display: none;
		}

		.footer-ledger-short {
			display: inline;
		}

		.footer-reset {
			/* Touch target: raise the footer text button to 44px high to avoid
			   accidental taps at the bottom of the list. */
			min-height: 44px;
			padding: 4px 8px;
			font-size: 12px;
			color: var(--deep-text);
		}

		/* ── 手机端简化：标题 + 一行「发布时间 · 状态」 ──
		   简介、分类、标签、字数、查看/编辑按钮全部收起：
		   它们都能在编辑器里再看到（分类、标签、简介在「文章信息」，
		   正文在书写区），按「只有一处能看到的内容不得隐藏」的规范，
		   收起的都是重复信息。
		   唯一留下的是「下载」——它在别处没有入口，删掉等于手机上做不到。
		   整行改成点一下直接进编辑器，所以按钮让位给行本身。 */
		.row-meta {
			display: none;
		}

		:global(.icon-action.view),
		:global(.icon-action.edit) {
			display: none;
		}

		.ledger-time {
			display: none;
		}

		.ledger-abs {
			display: inline;
		}

		.list-item.is-tappable {
			cursor: pointer;
			/* 触屏没有 hover，用按下反馈替代 */
			-webkit-tap-highlight-color: transparent;
		}

		.list-item.is-tappable:active {
			background: var(--btn-regular-bg);
		}
	}
</style>

