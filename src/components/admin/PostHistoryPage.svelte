<script lang="ts">
/**
 * 文章历史版本页
 *
 * 结构、类名、样式数值全部来自参考项目：
 *   src/features/posts/components/post-editor/post-history-page.tsx
 *   src/features/posts/components/post-editor/post-editor.css（post-editor-* / post-history-*）
 *
 * 布局沿用参考项目；顶栏高度、内距、字号与分隔线按 docs/ADMIN_UI.md 对齐后台其它页
 * （顶栏 72px，与编辑器顶栏同高；标题 14/600；恢复按钮与编辑器保存按钮同尺寸）。
 * 不再有自创的 .history-page / .history-body 那套命名与布局。
 *
 * 参考布局要点：
 *   1. header 三段：返回 ← ｜ 只读标识（居中，margin-inline:auto）｜ 恢复此版本（margin-left:auto）
 *   2. 主区 flex：左 .post-history-content（内含 .post-editor-document 负责滚动与 66rem 限宽）
 *      右 .post-history-sidebar（20rem 固定宽）
 *   3. 列表项是带描边的卡片块，::before 画左侧时间轴
 */

import AdminPostStats from "@/components/admin/AdminPostStats.svelte";
import PostMetaBar from "@/components/admin/PostMetaBar.svelte";
import Icon from "@/components/common/Icon.svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import { resolveAdminAsset } from "@/utils/admin-asset-url";
import { notifyAuthExpired } from "@/utils/auth-expired";
import { countWords, readingMinutes } from "@/utils/reading-stats";

let {
	slug,
	revisionId = "",
	filePath = "",
	immersive = false,
	onLeave,
}: {
	slug: string;
	revisionId?: string;
	/** 文章真实路径，用于让预览按扩展名选择 Markdown / MDX 管线 */
	filePath?: string;
	/** 沉浸工作区：占满视口、去掉外层卡片外观（由 AdminDashboard 在无侧栏模式下传入） */
	immersive?: boolean;
	/** 回编辑器：由 AdminDashboard 注入 SPA 导航，避免整页重载 */
	onLeave: () => void;
} = $props();

type Revision = {
	id: string;
	reason: string;
	savedAt: number;
	title: string;
	category: string;
	tags: string[];
	image: string;
	draft: boolean;
};

let revisions = $state<Revision[]>([]);
let listLoading = $state(true);
let detailHtml = $state("");
/* 当前版本正文字数与预估阅读时长：口径与前台一致（reading-time + 200 词/分钟） */
let detailWords = $state(0);
const detailMinutes = $derived(readingMinutes(detailWords));
let detailLoading = $state(false);
let currentId = $state(revisionId);
let confirmOpen = $state(false);
let deleteConfirmOpen = $state(false);
let busy = $state(false);
let deleting = $state(false);
/** 错误态：按参考分成三种，前端据 message 映射 */
let errorKind = $state<
	"" | "post-not-found" | "revision-not-found" | "generic"
>("");

const errorText = $derived(
	errorKind === "post-not-found"
		? i18n(I18nKey.postHistoryErrorPostNotFound)
		: errorKind === "revision-not-found"
			? i18n(I18nKey.postHistoryErrorRevisionNotFound)
			: errorKind === "generic"
				? i18n(I18nKey.taxonomyLoadFailed)
				: "",
);

const historyUrl = `/admin/posts/edit/${encodeURIComponent(slug)}/history/`;

/** 详情请求可取消：切版本或离开页面时中断，避免旧请求占着连接拖慢下一次导航 */
let detailAbort: AbortController | null = null;

/* 正文限宽可拖拽，与编辑页共用同一个 localStorage 键，宽度偏好两处一致 */
const WIDTH_KEY = "admin-editor-max-width";
/* 正文最小宽度：与编辑页一致，到达该值后拖拽不再继续缩小 */
const WIDTH_MIN = 400;

function readWidth(): number | null {
	try {
		const raw = Number(localStorage.getItem(WIDTH_KEY));
		return Number.isFinite(raw) && raw >= WIDTH_MIN ? raw : null;
	} catch {
		return null;
	}
}

let contentWidth = $state<number | null>(readWidth());
let resizing = $state(false);

function startResize(e: PointerEvent, side: "left" | "right") {
	e.preventDefault();
	resizing = true;
	const startX = e.clientX;
	const startW =
		contentWidth ?? (typeof window === "undefined" ? 1056 : window.innerWidth);
	const viewport = typeof window === "undefined" ? 1920 : window.innerWidth;
	const mySide = side;
	const move = (ev: PointerEvent) => {
		const delta = (ev.clientX - startX) * (mySide === "right" ? 1 : -1);
		const next = startW + delta * 2;
		/* 先按视口收敛，再兜底最小宽度 */
		contentWidth = Math.max(WIDTH_MIN, Math.min(viewport, next));
	};
	const up = () => {
		resizing = false;
		window.removeEventListener("pointermove", move);
		window.removeEventListener("pointerup", up);
		try {
			if (contentWidth !== null)
				localStorage.setItem(WIDTH_KEY, String(contentWidth));
		} catch {
			// 忽略存储失败
		}
	};
	window.addEventListener("pointermove", move);
	window.addEventListener("pointerup", up);
}

const selected = $derived(revisions.find((r) => r.id === currentId) ?? null);

/**
 * 时间轴数据结构：按年份分组（新→旧）。
 * 归档页也是这个形状（groups → posts），年份用大节点、条目用小节点。
 */
type RevisionGroup = { year: number; items: Revision[] };

const grouped = $derived.by<RevisionGroup[]>(() => {
	const map = new Map<number, Revision[]>();
	for (const r of revisions) {
		const year = new Date(r.savedAt).getFullYear();
		const bucket = map.get(year);
		if (bucket) bucket.push(r);
		else map.set(year, [r]);
	}
	return [...map.entries()]
		.sort((a, b) => b[0] - a[0])
		.map(([year, items]) => ({ year, items }));
});

/** 已折叠的年份（默认全部展开） */
let collapsedYears = $state<Set<number>>(new Set());

function toggleYear(year: number) {
	const next = new Set(collapsedYears);
	if (next.has(year)) next.delete(year);
	else next.add(year);
	collapsedYears = next;
}

function fmtTime(ts: number): string {
	if (!ts) return "";
	const d = new Date(ts);
	return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(
		d.getDate(),
	).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(
		d.getMinutes(),
	).padStart(2, "0")}`;
}

/** 只到日的日期，对应前台 formatDateToYYYYMMDD 的展示口径 */
function fmtDate(ts: number): string {
	if (!ts) return "";
	const d = new Date(ts);
	return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(
		d.getDate(),
	).padStart(2, "0")}`;
}

/** 月-日：年份已在分组节点上，普通节点只显示月和日 */
/** 月-日 时:分：年份已在分组节点上，普通节点精确到分钟 */
function fmtMonthDay(ts: number): string {
	if (!ts) return "";
	const d = new Date(ts);
	const mm = String(d.getMonth() + 1).padStart(2, "0");
	const dd = String(d.getDate()).padStart(2, "0");
	const hh = String(d.getHours()).padStart(2, "0");
	const mi = String(d.getMinutes()).padStart(2, "0");
	return `${mm}-${dd} ${hh}:${mi}`;
}

function reasonLabel(reason: string): string {
	if (reason === "publish") return i18n(I18nKey.postHistoryReasonPublish);
	if (reason === "restore_backup")
		return i18n(I18nKey.postHistoryReasonRestore);
	return i18n(I18nKey.postHistoryReasonAuto);
}

async function loadList() {
	listLoading = true;
	try {
		const res = await fetch(
			`/api/admin/post-revisions/?slug=${encodeURIComponent(slug)}`,
		);
		if (res.status === 401) {
			revisions = [];
			errorKind = "generic";
			notifyAuthExpired();
			return;
		}
		const data = await res.json();
		revisions = data.success ? (data.revisions ?? []) : [];
		/* 直接进入分栏：自动选中最新一条，省掉「先看列表页、再点一次」的步骤。
		   URL 已带 revisionId 时则直接加载那一版（不再靠 $effect 监听）。 */
		if (!currentId && revisions.length > 0) {
			selectRevision(revisions[0].id);
		} else if (currentId) {
			void loadDetail(currentId);
		}
	} catch {
		revisions = [];
	} finally {
		listLoading = false;
	}
}

async function loadDetail(id: string) {
	if (!id) {
		detailAbort?.abort();
		detailHtml = "";
		detailWords = 0;
		return;
	}
	/* 连点多个版本时，先中断上一个请求——否则旧响应可能后到并覆盖新选中项，
	   同时也会在导航时继续占着连接 */
	detailAbort?.abort();
	const ac = new AbortController();
	detailAbort = ac;
	detailLoading = true;
	detailHtml = "";
	detailWords = 0;
	try {
		const res = await fetch(
			`/api/admin/post-revisions/?slug=${encodeURIComponent(slug)}&id=${encodeURIComponent(id)}`,
			{ signal: ac.signal },
		);
		/* 401 = 会话过期。此前静默 return，界面只留一片空白，看起来像「内容丢了」 */
		if (res.status === 401) {
			errorKind = "generic";
			notifyAuthExpired();
			return;
		}
		const data = await res.json();
		if (!data.success) return;
		const body = String(data.content ?? "").replace(
			/^---\r?\n[\s\S]*?\r?\n---\r?\n?/,
			"",
		);
		detailWords = countWords(body);
		const pres = await fetch("/api/admin/preview/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ content: body, filePath }),
			signal: ac.signal,
		});
		const pdata = await pres.json();
		if (!ac.signal.aborted)
			detailHtml = pdata.success ? (pdata.html ?? "") : "";
	} catch {
		if (!ac.signal.aborted) {
			detailHtml = "";
			detailWords = 0;
		}
	} finally {
		if (!ac.signal.aborted) detailLoading = false;
	}
}

/**
 * 正文内锚点：拦掉默认的改 hash 行为。
 * 点击标题锚点会让浏览器把地址改成 #xxx，进而触发 hashchange、浏览器默认跳转、
 * 焦点落到 <a> 上显示 outline（视觉上就是顶部闪过一条横线）。
 * 这里改成 preventDefault + scrollIntoView：只滚动，不改 URL、不触发全局监听。
 */
function onContentClick(e: MouseEvent) {
	const target = e.target as HTMLElement | null;
	const link = target?.closest?.('a[href^="#"]') as HTMLAnchorElement | null;
	if (!link) return;
	e.preventDefault();
	const raw = link.getAttribute("href") ?? "";
	const id = decodeURIComponent(raw.slice(1));
	if (!id) return;
	const el = document.getElementById(id);
	el?.scrollIntoView({ block: "start" });
}

function selectRevision(id: string) {
	currentId = id;
	try {
		window.history.replaceState(
			null,
			"",
			`${historyUrl}${encodeURIComponent(id)}/`,
		);
	} catch {
		// URL 同步失败不影响查看
	}
	void loadDetail(id);
}

async function doRestore() {
	confirmOpen = false;
	if (!selected) return;
	busy = true;
	errorKind = "";
	try {
		const res = await fetch("/api/admin/post-revisions/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ slug, id: selected.id }),
		});
		const data = await res.json();
		if (data.success) {
			/* 走 SPA 导航（onLeave），不要 window.location.href——
			   后者会整页重载整个后台外壳，从历史页回编辑器要重新拉一遍所有资源，
			   而列表页用的是前端路由，所以才会出现「一边极慢、一边极快」。 */
			onLeave();
			return;
		}
		// 对应参考的 getRestoreErrorMessage：404 分「文章没了」和「版本没了」
		const msg = String(data.message ?? "");
		errorKind =
			res.status === 404
				? msg.includes("版本")
					? "revision-not-found"
					: "post-not-found"
				: "generic";
	} catch {
		errorKind = "generic";
	} finally {
		busy = false;
	}
}

/** 删除版本：对应参考 deleteMutation（成功后若删的是当前项，自动切到下一条） */
async function doDelete() {
	deleteConfirmOpen = false;
	if (!selected) return;
	const targetId = selected.id;
	deleting = true;
	errorKind = "";
	try {
		const res = await fetch("/api/admin/post-revisions/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ slug, id: targetId, action: "delete" }),
		});
		const data = await res.json();
		if (!data.success) {
			errorKind =
				String(data.message ?? "") === "REVISION_NOT_FOUND"
					? "revision-not-found"
					: "generic";
			return;
		}
		const rest = revisions.filter((r) => r.id !== targetId);
		revisions = rest;
		if (rest.length > 0) selectRevision(rest[0].id);
		else {
			currentId = "";
			detailHtml = "";
		}
	} catch {
		errorKind = "generic";
	} finally {
		deleting = false;
	}
}

$effect(() => {
	void loadList();
});

/* 不再用 $effect 监听 currentId 去加载详情：loadDetail 内部会写 detailHtml /
   detailLoading，被 effect 追踪后形成「写→重跑→再写」的死循环，
   表现为短时间内对所有版本各发一次请求，并因并发过高被拒（401/429）。
   改为在 loadList / selectRevision 里显式触发。 */

/* 组件卸载（如返回编辑器）时中断在途请求，避免旧请求拖慢下一次页面初始化 */
$effect(() => {
	return () => {
		detailAbort?.abort();
	};
});
</script>

<!-- 对应参考的 <div className="post-editor-workspace fuwari-card-base"> -->
<div class="post-editor-workspace post-history-shell" class:immersive>
	<header class="post-editor-header post-history-header">
		<button class="post-editor-back" type="button" onclick={onLeave}>
			<Icon icon="material-symbols:arrow-back" />
			{i18n(I18nKey.postHistoryBack)}
		</button>

		<div class="post-history-context">
			<Icon icon="material-symbols:lock" />
			<div>
				<h1>{i18n(I18nKey.postHistoryReadonly)}</h1>
				<p>{i18n(I18nKey.postHistoryRestoreHint)}</p>
			</div>
		</div>

		<div class="post-editor-header-actions">
			<button
				class="post-editor-restore"
				type="button"
				disabled={!selected || busy}
				onclick={() => (confirmOpen = true)}
			>
				{i18n(I18nKey.postHistoryRestoreThis)}
			</button>
		</div>
	</header>

	<div
		class="post-history-body"
		class:is-resizing={resizing}
		style={`--history-doc-width: ${contentWidth === null ? "none" : `${contentWidth}px`}`}
	>
		<!-- 左右拖拽手柄：移植自编辑页 .resize-handle，交互一致（向内拖=变窄） -->
		<button
			class="resize-handle left"
			type="button"
			aria-label={i18n(I18nKey.postResizeEditor)}
			title={i18n(I18nKey.postResizeEditor)}
			onpointerdown={(e) => startResize(e, "left")}
		></button>
		<button
			class="resize-handle right"
			type="button"
			aria-label={i18n(I18nKey.postResizeEditor)}
			title={i18n(I18nKey.postResizeEditor)}
			onpointerdown={(e) => startResize(e, "right")}
		></button>
		<section class="post-history-content">
			<!-- 滚动与限宽都交给 .post-editor-document（参考同款），
			     不再由外层 section 承担，避免滚动条挤在正文与右栏之间 -->
			<div class="post-editor-document">
				{#if detailLoading}
					<p class="post-history-note">…</p>
				{:else if !selected}
					<p class="post-history-note">{i18n(I18nKey.postHistoryEmpty)}</p>
				{:else}
					<AdminPostStats words={detailWords} minutes={detailMinutes} />
					<h2 class="post-editor-title">{selected.title || "—"}</h2>
					<p class="post-history-banner">
						{i18n(I18nKey.postHistoryBannerTitle).replace(
							"{time}",
							fmtTime(selected.savedAt),
						)}
						· {reasonLabel(selected.reason)}
					</p>
					<!-- 元数据栏：改用共用组件 PostMetaBar（内部结构与样式对应
					     前台 PostMeta.astro + main.css 的 .meta-icon），
					     编辑器预览区用的是同一个组件，两处外观天然一致 -->
					<PostMetaBar
						published={String(selected.savedAt)}
						category={selected.category}
						tags={selected.tags}
						image={resolveAdminAsset(selected.image, filePath)}
					/>
					<!-- 渲染容器与编辑页预览完全同一组 class：
					     src/components/admin/PostEditorWritePanel.svelte:201
					     "prose dark:prose-invert prose-base max-w-none! content-preview custom-md"
					     prose / prose-base 负责行高与段落间距，此前漏了它们才显得挤。 -->
					<!-- 点击委托：拦掉锚点改 hash（见 onContentClick）。
					     键盘用户走 <a> 自身的焦点与回车，故此处不需 keydown。 -->
					<!-- biome-ignore lint/a11y/noStaticElementInteractions: 事件委托，非交互元件 -->
					<div
						class="prose dark:prose-invert prose-base max-w-none post-editor-body custom-md"
						onclick={onContentClick}
					>
						{@html detailHtml}
					</div>
				{/if}
			</div>
		</section>

		<aside class="post-history-sidebar">
			<h2 class="post-editor-panel-heading">
				{i18n(I18nKey.postHistoryListTitle)}
			</h2>
			<div class="post-history-list">
				{#if listLoading}
					<p class="post-history-note">…</p>
				{:else if revisions.length === 0}
					<p class="post-history-note">{i18n(I18nKey.postHistoryEmpty)}</p>
				{:else}
					{#each grouped as group (group.year)}
						<!-- 年份节点：可折叠。字号 text-xl，纵向 py-2 给节点高亮留出上下空间；
						     折叠时在年份后显示「N 条版本记录」，展开时显示箭头 -->
						<button
							type="button"
							class="group/yr flex w-full items-center gap-2 rounded-lg py-2 transition-colors
							       hover:bg-(--btn-plain-bg-hover)"
							onclick={() => toggleYear(group.year)}
							aria-expanded={!collapsedYears.has(group.year)}
						>
							<div
								class="dash-line relative w-5 shrink-0 flex items-center justify-center py-1"
							>
								<!-- 年份圆环：尺寸与描边照抄前台 ArchivePanel 年份行
								     h-3 w-3 + outline-3 + -outline-offset-2（内缩，看着更小） -->
								<div
									class="z-10 h-3 w-3 bg-none rounded-full outline outline-3
									       -outline-offset-2 outline-(--primary)"
								></div>
							</div>
							<span
								class="text-xl font-bold text-75 transition-colors
								       group-hover/yr:text-(--primary)"
							>
								{group.year}
							</span>
							<!-- 版本数量：折叠与展开都显示，不放在条件块里 -->
							<span class="text-xs text-50">
								{i18n(I18nKey.postHistoryVersionCount).replace(
									"{count}",
									String(group.items.length),
								)}
							</span>
							<!-- 箭头紧跟计数，不再靠右（去掉 ml-auto） -->
							<span
								class="text-50 transition-transform"
								class:rotate-180={!collapsedYears.has(group.year)}
							>
								<Icon icon="material-symbols:expand-more" />
							</span>
						</button>

						{#if !collapsedYears.has(group.year)}
							{#each group.items as item (item.id)}
								<!-- 普通节点：月-日 + 标题；hover 时节点拉长成刻度并转主色，
								     选中态（is-active）常驻高亮，与 hover 区分 -->
								<button
									type="button"
									class="group block! w-full rounded-lg text-left transition-colors
									       hover:bg-(--btn-plain-bg-hover) hover:text-[initial]"
									class:is-active={item.id === currentId}
									onclick={() => selectRevision(item.id)}
								>
									<div class="flex flex-row items-stretch">
										<div
											class="dash-line relative w-5 shrink-0 flex items-center justify-center py-1"
										>
											<div
												class="node z-10 w-1 h-1 rounded transition-all
												       bg-[oklch(0.5_0.05_var(--hue))] group-hover:h-5 group-hover:bg-(--primary)
												       outline outline-4 outline-(--card-bg)
												       group-hover:outline-(--btn-plain-bg-hover)"
											></div>
										</div>
										<div class="flex min-w-0 flex-1 flex-col gap-1 py-3 pr-2">
											<span class="text-xs text-50">
												{fmtMonthDay(item.savedAt)} · {item.draft
													? i18n(I18nKey.taxonomyDraftBadge)
													: i18n(I18nKey.taxonomyScopePublished)}
											</span>
											<span
												class="truncate text-sm font-bold text-75 transition-all
												       group-hover:translate-x-1 group-hover:text-(--primary)"
											>
												{item.title || "—"}
											</span>
										</div>
									</div>
								</button>
							{/each}
						{/if}
					{/each}
				{/if}
			</div>
			<!-- 参考 deleteAction：侧栏底部整宽按钮，危险色 + 顶部分隔线 -->
			<button
				class="post-history-delete"
				type="button"
				disabled={!selected || deleting}
				onclick={() => (deleteConfirmOpen = true)}
			>
				<Icon icon="material-symbols:delete" />
				{i18n(I18nKey.postHistoryDeleteAction)}
			</button>
		</aside>
	</div>

	{#if errorText}
		<p class="post-history-error">{errorText}</p>
	{/if}
</div>

{#if deleteConfirmOpen}
	<div
		class="post-history-overlay"
		role="dialog"
		aria-modal="true"
		tabindex="-1"
		onclick={(e) => {
			if (e.target === e.currentTarget) deleteConfirmOpen = false;
		}}
		onkeydown={(e) => {
			if (e.key === "Escape") deleteConfirmOpen = false;
		}}
	>
		<div class="post-history-confirm">
			<h3>{i18n(I18nKey.postHistoryDeleteTitle)}</h3>
			<p>{i18n(I18nKey.postHistoryDeleteMessage)}</p>
			<div class="post-history-confirm-actions">
				<button type="button" onclick={() => (deleteConfirmOpen = false)}>
					{i18n(I18nKey.taxonomyCancel)}
				</button>
				<button class="is-danger" type="button" onclick={doDelete}>
					{i18n(I18nKey.postHistoryDeleteAction)}
				</button>
			</div>
		</div>
	</div>
{/if}

{#if confirmOpen}
	<div
		class="post-history-overlay"
		role="dialog"
		aria-modal="true"
		tabindex="-1"
		onclick={(e) => {
			if (e.target === e.currentTarget) confirmOpen = false;
		}}
		onkeydown={(e) => {
			if (e.key === "Escape") confirmOpen = false;
		}}
	>
		<div class="post-history-confirm">
			<h3>{i18n(I18nKey.postHistoryRestoreTitle)}</h3>
			<p>{i18n(I18nKey.postHistoryRestoreMessage)}</p>
			<div class="post-history-confirm-actions">
				<button type="button" onclick={() => (confirmOpen = false)}>
					{i18n(I18nKey.taxonomyCancel)}
				</button>
				<button class="is-primary" type="button" onclick={doRestore}>
					{i18n(I18nKey.postHistoryRestoreThis)}
				</button>
			</div>
		</div>
	</div>
{/if}

<style>
	/* ── 变量映射：把参考的 --fuwari-* 换成本项目同名变量，其余原样 ── */
	.post-history-shell {
		/* 参考 .post-editor-workspace */
		--post-editor-rule: var(--line-divider);
		--post-editor-header-height: 4.5rem;
		position: relative;
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		/* fuwari-card-base 的等价物：卡片底 + 描边 + 大圆角 + 阴影 */
		height: var(--admin-viewport-h, calc(100vh - 3rem));
		background: var(--card-bg);
		border: 1px solid var(--line-divider);
		border-radius: var(--radius-large);
		box-shadow: var(--shadow-card);
		overflow: hidden;
	}

	/* 参考 .post-editor-header */
	.post-editor-header {
		display: flex;
		align-items: center;
		flex-shrink: 0;
		gap: 1rem;
		min-height: var(--post-editor-header-height);
		padding: 0.75rem var(--admin-gutter, 1.5rem);
		border-bottom: 1px solid var(--post-editor-rule);
	}

	/* 参考 .post-editor-back */
	.post-editor-back {
		display: inline-flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.5rem;
		border: none;
		border-radius: 0.5rem;
		background: transparent;
		font-family: inherit;
		white-space: nowrap;
		font-size: var(--admin-fs-body, 0.875rem);
		color: var(--content-meta);
		text-decoration: none;
		cursor: pointer;
	}

	.post-editor-back:hover {
		background: var(--btn-regular-bg);
		color: var(--btn-content);
	}

	/* 参考 .post-history-context：margin-inline:auto 居中 */
	.post-history-context {
		display: flex;
		align-items: center;
		gap: 0.625rem;
		min-width: 0;
		margin-inline: auto;
		color: var(--content-meta);
	}

	.post-history-context :global(svg) {
		flex-shrink: 0;
	}

	.post-history-context h1 {
		margin: 0;
		font-size: var(--admin-fs-body, 0.875rem);
		font-weight: 600;
		color: var(--deep-text);
	}

	.post-history-context p {
		margin: 0.15rem 0 0;
		font-size: var(--admin-fs-meta, 0.75rem);
	}

	/* 参考 .post-editor-header-actions */
	.post-editor-header-actions {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 0.375rem;
		margin-left: auto;
	}

	/* 恢复按钮：这是全页唯一的主操作，直接用共享主按钮 */
	.post-editor-restore {
		display: inline-flex;
		align-items: center;
		/* 与编辑器顶栏的保存按钮同尺寸，主操作在两个页面里是同一颗按钮 */
		height: 2.75rem;
		padding: 0 1.25rem;
		border: none;
		border-radius: 10px;
		background: var(--primary);
		color: var(--primary-foreground);
		font-family: inherit;
		font-size: var(--admin-fs-meta, 0.75rem);
		font-weight: 500;
		cursor: pointer;
	}

	.post-editor-restore:disabled {
		opacity: 0.4;
		cursor: not-allowed;
	}

	/* 参考 .post-history-body */
	.post-history-body {
		position: relative;
		display: flex;
		flex: 1;
		min-height: 0;
	}

	/* 拖拽手柄：移植自编辑页，10px 热区 + col-resize 光标 */
	.resize-handle {
		position: absolute;
		top: 0;
		bottom: 0;
		z-index: 30;
		width: 10px;
		padding: 0;
		border: none;
		background: transparent;
		cursor: col-resize;
		touch-action: none;
	}

	.resize-handle.left {
		left: 0;
	}

	.resize-handle.right {
		right: 20rem;
	}

	.resize-handle:hover,
	.post-history-body.is-resizing .resize-handle {
		background: color-mix(in srgb, var(--primary) 22%, transparent);
	}

	/* 参考 .post-history-content */
	.post-history-content {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-height: 0;
		min-width: 0;
	}

	/* 正文内边距对齐编辑页：.write-panel 的 padding 1.25rem 1.5rem
	   与 .content-preview 的 padding 1.25rem 相加 —— 上 2.5rem、左右 2.75rem */
	.post-editor-document {
		flex: 1;
		min-height: 0;
		padding: 2.5rem 2.75rem;
		overflow-y: auto;
		border: none;
		border-radius: var(--radius-md);
		background: none;
	}

	/* 拖拽调宽：默认不限宽（与编辑页一致），拖过之后才按记忆值限宽并居中 */
	.post-history-body .post-editor-document {
		max-width: var(--history-doc-width, none);
		margin-inline: auto;
		width: 100%;
	}

	/* 文档大标题：五级字号里最高一档用 --admin-fs-page（docs/ADMIN_UI.md §3），
	   原 2.25rem 不在表内，是各页面自行放大的历史遗留。 */
	.post-editor-title {
		margin: 0 0 1rem;
		padding: 0;
		font-size: var(--admin-fs-page, 2.25rem);
		line-height: 1.4;
		font-weight: 700;
		letter-spacing: -0.025em;
		color: var(--deep-text);
	}

	.post-history-banner {
		/* 参考里紧跟标题的说明行：小字、次级色、左对齐 */
		margin: -0.5rem 0 0.75rem;
		font-size: var(--admin-fs-meta, 0.8125rem);
		color: var(--content-meta);
	}

	/* 元数据栏的样式已移入 PostMetaBar.svelte（scoped），此处不再保留副本 */
	/* 正文：行高与段落间距由 prose / prose-base 负责（与编辑页预览同一组 class），
	   这里只补颜色，避免深色主题下正文发暗。 */
	.post-editor-body {
		color: var(--deep-text);
	}

	/* 标题锚点聚焦时不显示轮廓——点击锚点会把焦点落在 <a> 上，
	   默认 outline 是一条横贯的细线，看起来像顶部闪过的伪进度条 */
	.post-editor-body :global(.anchor:focus),
	.post-editor-body :global(.anchor:focus-visible) {
		outline: none;
	}

	/* 滚动到锚点时不被上方内容压住 */
	.post-editor-body :global(h1),
	.post-editor-body :global(h2),
	.post-editor-body :global(h3),
	.post-editor-body :global(h4) {
		scroll-margin-top: 1rem;
	}

	/* 参考 .post-history-sidebar */
	.post-history-sidebar {
		display: flex;
		flex-direction: column;
		width: 20rem;
		flex-shrink: 0;
		min-height: 0;
		border-left: 1px solid var(--post-editor-rule);
		background: color-mix(in srgb, var(--page-bg) 25%, var(--card-bg));
	}

	/* 参考 .post-editor-panel-heading */
	.post-editor-panel-heading {
		flex-shrink: 0;
		margin: 0;
		padding: 1rem 1.25rem 0.75rem 2rem;
		border-bottom: 1px solid var(--post-editor-rule);
		background: var(--card-bg);
		font-size: var(--admin-fs-meta, 0.875rem);
		font-weight: 500;
		color: var(--content-meta);
	}

	/* 参考 .post-history-list；纵向排布后左内边距收窄，
	   让连接线贴近侧栏左缘，整列看起来是一条连续的轴 */
	.post-history-list {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 0.5rem 0.75rem 1.5rem 0.75rem;
	}

	/* 选中态：常驻高亮（底色 + 节点拉长 + 主色），与 hover 的临时底色区分开。
	   hover 只给背景和文字变化，鼠标移开即消失；选中项无论鼠标在哪都保持 */
	.is-active {
		background: var(--btn-regular-bg);
	}

	.is-active .node {
		height: 1.25rem;
		background: var(--primary);
		/* 与虚线交叉处仍用卡片底色挖空，避免被线穿过 */
		outline-color: var(--btn-regular-bg);
	}

	.is-active .group-hover\:translate-x-1,
	.is-active span:last-child {
		color: var(--primary);
	}

	/* 参考 .post-history-delete */
	.post-history-delete {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		flex-shrink: 0;
		width: 100%;
		padding: 1.25rem 1.5rem;
		border: none;
		border-top: 1px solid var(--post-editor-rule);
		background: transparent;
		font-family: inherit;
		font-size: var(--admin-fs-meta, 0.8125rem);
		color: var(--destructive);
		cursor: pointer;
	}

	.post-history-delete:hover {
		background: color-mix(in srgb, var(--destructive) 12%, transparent);
	}

	.post-history-delete:disabled {
		opacity: 0.4;
		cursor: not-allowed;
	}

	/* 参考 .post-history-note */
	/* 参考 .post-history-note */
	.post-history-note {
		margin: 0;
		font-size: var(--admin-fs-meta, 0.8125rem);
		color: var(--content-meta);
	}

	.post-history-error {
		margin: 0;
		padding: 0 1.75rem 1rem;
		font-size: var(--admin-fs-meta, 0.8125rem);
		color: var(--destructive);
	}

	/* 恢复确认 */
	.post-history-overlay {
		position: fixed;
		inset: 0;
		z-index: 9999;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1rem;
		background: rgb(0 0 0 / 0.3);
	}

	.post-history-confirm {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		width: min(clamp(420px, 30vw, 520px), calc(100% - 32px));
		padding: clamp(24px, 1.5vw, 32px);
		border-radius: var(--radius-large);
		background: var(--card-bg);
		box-shadow: 0 16px 40px rgb(0 0 0 / 0.3);
	}

	.post-history-confirm h3 {
		margin: 0;
		font-size: var(--admin-fs-item, 1rem);
		font-weight: 600;
		color: var(--deep-text);
	}

	.post-history-confirm p {
		margin: 0;
		font-size: var(--admin-fs-body, 0.875rem);
		color: var(--content-meta);
	}

	.post-history-confirm-actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
	}

	.post-history-confirm-actions button {
		padding: 0.5rem 1rem;
		border: 1px solid var(--line-divider);
		border-radius: 0.5rem;
		background: transparent;
		color: var(--deep-text);
		font-family: inherit;
		font-size: var(--admin-fs-body, 0.875rem);
		cursor: pointer;
	}

	.post-history-confirm-actions button.is-primary {
		border-color: transparent;
		background: var(--primary);
		color: var(--primary-foreground);
	}

	.post-history-confirm-actions button.is-danger {
		border-color: transparent;
		background: var(--destructive);
		color: var(--primary-foreground);
	}

	@media (max-width: 768px) {
		.post-editor-title {
			font-size: var(--admin-fs-page-dense, 1.75rem);
		}

		/* 历史页是「正文 + 20rem 版本栏」的横向双栏。手机上 20rem(320px)
		   侧栏会把正文挤到只剩 70px 一条缝——正文区不可读、版本栏也装不下。
		   改为纵向堆叠：正文在上，版本列表在下并限高，两块各自滚动。 */
		.post-history-body {
			flex-direction: column;
		}

		.post-history-sidebar {
			width: 100%;
			/* 版本栏不超过一半高度，保证正文至少还有一半可读 */
			flex: 0 0 auto;
			max-height: 45%;
			border-left: none;
			border-top: 1px solid var(--post-editor-rule);
		}

		/* 手机上不存在可拖的横向余量，10px 热区只会误触 */
		.resize-handle {
			display: none;
		}

		.post-editor-header {
			padding: 0.875rem 1rem;
			gap: 0.5rem;
			/* 顶栏动作按钮较多，允许换行避免溢出 */
			flex-wrap: wrap;
		}
	}

	/* ── 沉浸工作区：无全局侧栏时占满视口，去掉外层卡片描边与圆角 ── */
	.post-history-shell.immersive {
		border: none;
		border-radius: 0;
		box-shadow: none;
	}
</style>
