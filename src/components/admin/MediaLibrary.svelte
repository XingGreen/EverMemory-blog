<script lang="ts">
import { onMount } from "svelte";
import AdminPage from "./AdminPage.svelte";
import ConfirmDialog from "./ConfirmDialog.svelte";
import Icon from "@/components/common/Icon.svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import { formatDateToYYYYMMDD } from "@/utils/date-utils";

/**
 * 媒体库。
 *
 * 版式逐条对照 flare-stack-blog 的真实界面（localhost:3000/admin/media）：
 *   - 页头：标题 + 「N 张 · 共 X MB」小字，右侧只有上传按钮，没有搜索框
 *   - 工具行：左侧「全部 N / 未引用 M」tab，右侧「网格 / 清单」视图切换
 *   - 缩略图：正方形、圆角，正常态无描边，未引用不描边也不加角标，
 *     只在文件名下的元信息里写「未引用 · 68.82 KB」
 *   - 底部：「已加载全部」或「加载更多」
 *   - 点图：右侧滑出详情面板
 */

/**
 * 操作结果的轻提示由外壳注入：toast 是 AdminDashboard 里的一份单例状态，
 * 媒体库作为子组件拿不到它；再造一套会让同一页面出现两种提示样式。
 */
let {
	onToast,
}: {
	onToast?: (message: string, type: "success" | "error") => void;
} = $props();

interface MediaItem {
	path: string;
	name: string;
	size: number;
	mtime: number;
	root: "posts" | "public";
	usedBy: string[];
	/** 图片像素尺寸，解析失败为 null（非图片或格式不支持） */
	width: number | null;
	height: number | null;
}

let items = $state<MediaItem[]>([]);
let loading = $state(true);
let error = $state("");
let writable = $state(false);

let totalCount = $state(0);
let unusedCount = $state(0);
let totalBytes = $state(0);

let unusedOnly = $state(false);
let view = $state<"grid" | "list">("grid");

let selected = $state<MediaItem | null>(null);
let uploadInput = $state<HTMLInputElement | undefined>();
let busy = $state(false);

/** 删除确认 */
let pendingDelete = $state<MediaItem | null>(null);
/** 重命名 */
let renaming = $state<MediaItem | null>(null);
let renameValue = $state("");
/** 拖拽 */
let dragging = $state(false);
let dragDepth = 0;
/** 分页 */
let visibleCount = $state(60);

const visibleItems = $derived(items.slice(0, visibleCount));
const hasMore = $derived(items.length > visibleCount);

function previewUrl(item: MediaItem): string {
	return `/api/admin/post-asset/?path=${encodeURIComponent(item.path)}`;
}

function formatBytes(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
	return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function insertPath(item: MediaItem): string {
	return item.root === "public" ? `/${item.name}` : `./images/${item.name}`;
}

async function load() {
	loading = true;
	error = "";
	try {
		const params = new URLSearchParams({ root: "posts", sort: "mtime" });
		if (unusedOnly) params.set("unused", "1");
		const res = await fetch(`/api/admin/media/?${params}`, {
			cache: "no-store",
		});
		const data = await res.json();
		if (!res.ok || !data.success) {
			error = data?.message ?? `加载失败（HTTP ${res.status}）`;
			return;
		}
		items = data.items ?? [];
		totalCount = data.total ?? items.length;
		unusedCount = data.unusedCount ?? 0;
		totalBytes = data.totalBytes ?? 0;
		writable = data.writable === true;
	} catch (err) {
		error = err instanceof Error ? err.message : String(err);
	} finally {
		loading = false;
	}
}

async function uploadFile(file: File) {
	if (!writable) return;
	busy = true;
	try {
		const buffer = await file.arrayBuffer();
		const bytes = new Uint8Array(buffer);
		let binary = "";
		for (let i = 0; i < bytes.length; i++)
			binary += String.fromCharCode(bytes[i]);
		const res = await fetch("/api/admin/media/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				action: "upload",
				root: "posts",
				name: file.name,
				data: btoa(binary),
			}),
		});
		if (!res.ok) {
			const body = await res.json().catch(() => ({}));
			onToast?.(body.message || i18n(I18nKey.adminMediaUploadFailed), "error");
			return;
		}
		onToast?.(
			i18n(I18nKey.adminMediaUploaded).replace("{name}", file.name),
			"success",
		);
		await load();
	} finally {
		busy = false;
	}
}

async function doRename() {
	const item = renaming;
	const next = renameValue.trim();
	if (!item || !next || next === item.name) {
		renaming = null;
		return;
	}
	busy = true;
	try {
		const res = await fetch("/api/admin/media/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				action: "rename",
				root: item.root,
				from: item.name,
				to: next,
			}),
		});
		if (!res.ok) {
			const body = await res.json().catch(() => ({}));
			onToast?.(body.message || i18n(I18nKey.adminMediaRenameFailed), "error");
			return;
		}
		onToast?.(i18n(I18nKey.adminMediaRenamed), "success");
		renaming = null;
		selected = null;
		await load();
	} finally {
		busy = false;
	}
}

async function doDelete() {
	const item = pendingDelete;
	if (!item) return;
	busy = true;
	try {
		const res = await fetch("/api/admin/media/", {
			method: "DELETE",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ path: item.path }),
		});
		if (!res.ok) {
			const body = await res.json().catch(() => ({}));
			onToast?.(body.message || i18n(I18nKey.adminMediaDeleteFailed), "error");
			return;
		}
		onToast?.(i18n(I18nKey.adminMediaDeleted), "success");
		pendingDelete = null;
		selected = null;
		await load();
	} finally {
		busy = false;
	}
}

async function copyPath(item: MediaItem) {
	try {
		await navigator.clipboard.writeText(insertPath(item));
		onToast?.(i18n(I18nKey.adminMediaLinkCopied), "success");
	} catch {
		/* 剪贴板被拒（非安全上下文或无权限）时给出可操作的提示，
		   而不是让按钮看起来点了没反应。 */
		onToast?.(i18n(I18nKey.adminMediaCopyFailed), "error");
	}
}

function onDragEnter(event: DragEvent) {
	if (!event.dataTransfer?.types.includes("Files")) return;
	event.preventDefault();
	dragDepth += 1;
	dragging = true;
}

function onDragOver(event: DragEvent) {
	if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
}

function onDragLeave(event: DragEvent) {
	event.preventDefault();
	dragDepth = Math.max(0, dragDepth - 1);
	if (dragDepth === 0) dragging = false;
}

async function onDrop(event: DragEvent) {
	event.preventDefault();
	dragDepth = 0;
	dragging = false;
	const files = Array.from(event.dataTransfer?.files ?? []).filter((f) =>
		f.type.startsWith("image/"),
	);
	if (!files.length || !writable) return;
	busy = true;
	try {
		for (const file of files) await uploadFile(file);
	} finally {
		busy = false;
	}
}

/**
 * 列数变化时的位移过渡（照搬 flare 的 useMediaGridMotion）。
 *
 * 侧边栏开合会改变容器宽度，网格列数随之变化（5 → 6），瓦片整体跳到新位置。
 * 这里用 FLIP 把「跳变」变成「滑过去」：记录旧坐标 → 让浏览器重排 →
 * 从旧位置补一段位移。
 *
 * 用 $effect 而不是 onMount：bind:this 的元素在 onMount 时还没赋值，
 * 那时 observe 会静默跳过，动画一次都不会跑（实测 count: 0）。
 */
const LAYOUT_DURATION = 320;

let gridEl = $state<HTMLDivElement | null>(null);

$effect(() => {
	const grid = gridEl;
	if (!grid) return;

	if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

	let previous: Array<{ el: HTMLElement; x: number; y: number }> = [];
	let columns = 0;
	const animations = new Map<HTMLElement, Animation>();

	const read = () =>
		Array.from(grid.querySelectorAll<HTMLElement>(".media-tile"), (el) => ({
			el,
			x: el.offsetLeft,
			y: el.offsetTop,
		}));

	const countColumns = () =>
		getComputedStyle(grid).gridTemplateColumns.split(" ").length;

	previous = read();
	columns = countColumns();

	const observer = new ResizeObserver(() => {
		const nextColumns = countColumns();
		const next = read();

		if (nextColumns !== columns) {
			const oldByEl = new Map(previous.map((p) => [p.el, p]));
			for (const item of next) {
				const old = oldByEl.get(item.el);
				if (!old) continue;
				const matrix = new DOMMatrixReadOnly(
					getComputedStyle(item.el).transform,
				);
				const dx = old.x - item.x + matrix.e;
				const dy = old.y - item.y + matrix.f;
				if (dx === 0 && dy === 0) continue;

				animations.get(item.el)?.cancel();
				animations.set(
					item.el,
					item.el.animate(
						[
							{ transform: `translate(${dx}px, ${dy}px)` },
							{ transform: "translate(0, 0)" },
						],
						{
							duration: LAYOUT_DURATION,
							easing: "cubic-bezier(0.25, 0.8, 0.25, 1)",
						},
					),
				);
			}
		}

		previous = next;
		columns = nextColumns;
	});

	observer.observe(grid);

	return () => {
		observer.disconnect();
		for (const a of animations.values()) a.cancel();
	};
});

onMount(() => {
	void load();
});
</script>

<AdminPage title={i18n(I18nKey.adminMediaLibrary)}>
	{#snippet actions()}
		{#if writable}
			<button class="media-upload" onclick={() => uploadInput?.click()} disabled={busy}>
				<Icon icon="material-symbols:upload" />
				<span>{i18n(I18nKey.adminMediaUpload)}</span>
			</button>
			<input
				type="file"
				accept="image/*"
				multiple
				hidden
				bind:this={uploadInput}
				onchange={async (e) => {
					const files = Array.from(e.currentTarget.files ?? []);
					e.currentTarget.value = "";
					for (const file of files) await uploadFile(file);
				}}
			/>
		{/if}
	{/snippet}

	<div
		class="media-workspace"
		ondragenter={onDragEnter}
		ondragover={onDragOver}
		ondragleave={onDragLeave}
		ondrop={onDrop}
		role="region"
		aria-label={i18n(I18nKey.adminMediaLibrary)}
	>
		<!-- 统计小字：与参考项目一致，标题下方一行「N 张 · 共 X MB」 -->
		<p class="media-stats">
			{i18n(I18nKey.adminMediaStats)
				.replace("{count}", String(totalCount))
				.replace("{size}", formatBytes(totalBytes))}
		</p>

		<!-- 工具行：左 tab、右视图切换 -->
		<div class="media-toolbar">
			<div class="media-tabs" role="tablist">
				<button
					role="tab"
					aria-selected={!unusedOnly}
					class:active={!unusedOnly}
					onclick={() => {
						unusedOnly = false;
						selected = null;
						void load();
					}}
				>
					{i18n(I18nKey.adminMediaFilterAll)}
					<span class="tab-n">{totalCount}</span>
				</button>
				<button
					role="tab"
					aria-selected={unusedOnly}
					class:active={unusedOnly}
					onclick={() => {
						unusedOnly = true;
						selected = null;
						void load();
					}}
				>
					{i18n(I18nKey.adminMediaUnused)}
					<span class="tab-n">{unusedCount}</span>
				</button>
			</div>

			<!-- 图标实心与否只编码选中状态（ADMIN_UI.md §7a）：
			     选中的视图用实心，未选中的用线框。
			     list 没有 outline 变体，故统一用 view-list / view-list-outline 这一对。 -->
			<div class="media-view-switch" role="group" aria-label={i18n(I18nKey.adminMediaView)}>
				<button
					aria-pressed={view === "grid"}
					class:selected={view === "grid"}
					onclick={() => (view = "grid")}
				>
					<Icon
						icon={view === "grid"
							? "material-symbols:grid-view"
							: "material-symbols:grid-view-outline"}
					/>
					<span>{i18n(I18nKey.adminMediaViewGrid)}</span>
				</button>
				<button
					aria-pressed={view === "list"}
					class:selected={view === "list"}
					onclick={() => (view = "list")}
				>
					<Icon
						icon={view === "list"
							? "material-symbols:view-list"
							: "material-symbols:view-list-outline"}
					/>
					<span>{i18n(I18nKey.adminMediaViewList)}</span>
				</button>
			</div>
		</div>

		{#if error}
			<div class="media-empty" role="alert">
				<p>{error}</p>
				<button class="media-btn" onclick={() => load()}>{i18n(I18nKey.postRetry)}</button>
			</div>
		{:else if loading}
			<div class="media-empty"><p>{i18n(I18nKey.postLoading)}</p></div>
		{:else if items.length === 0}
			<div class="media-empty">
				<p>{unusedOnly ? i18n(I18nKey.adminMediaUnusedEmpty) : i18n(I18nKey.adminMediaEmpty)}</p>
				<button
					class="media-btn"
					onclick={() => {
						if (unusedOnly) {
							unusedOnly = false;
							void load();
						} else {
							uploadInput?.click();
						}
					}}
				>
					{unusedOnly ? i18n(I18nKey.adminMediaFilterAll) : i18n(I18nKey.adminMediaUpload)}
				</button>
			</div>
		{:else}
			<div class="media-body" class:has-preview={selected !== null}>
				<div class="media-browser">
					{#if view === "grid"}
						<div class="media-grid" bind:this={gridEl}>
							{#each visibleItems as item (item.path)}
								<button class="media-tile" onclick={() => (selected = item)}>
									<span
										class="media-thumb"
										class:selected={selected?.path === item.path}
									>
										<img src={previewUrl(item)} alt={item.name} loading="lazy" />
									</span>
									<span class="media-info">
										<span class="media-name" title={item.name}>{item.name}</span>
										<span class="media-meta">
											{#if item.usedBy.length === 0}
												<span class="is-unused">{i18n(I18nKey.adminMediaUnusedBadge)}</span>
											{:else}
												<span
													>{i18n(I18nKey.adminMediaUsedBy).replace(
														"{count}",
														String(item.usedBy.length),
													)}</span
												>
											{/if}
											<span>·</span>
											<span>{formatBytes(item.size)}</span>
										</span>
									</span>
								</button>
							{/each}
						</div>
					{:else}
						<!-- 清单模式是表格，不是「更窄的网格」：它存在的意义是
						     一次比较多张图的尺寸、体积、引用情况与时间。
						     只有缩略图 + 文件名的话，它与网格模式没有区别。 -->
						<div class="media-table-scroll">
							<table class="media-table">
								<thead>
									<tr>
										<th scope="col">{i18n(I18nKey.adminMediaColFile)}</th>
										<th scope="col">{i18n(I18nKey.adminMediaColDimensions)}</th>
										<th scope="col">{i18n(I18nKey.adminMediaColSize)}</th>
										<th scope="col">{i18n(I18nKey.adminMediaColUsage)}</th>
										<th scope="col">{i18n(I18nKey.adminMediaColModified)}</th>
									</tr>
								</thead>
								<tbody>
									{#each visibleItems as item (item.path)}
										<tr
											class:selected={selected?.path === item.path}
											tabindex="0"
											role="button"
											onclick={() => (selected = item)}
											onkeydown={(e) => {
												if (e.key === "Enter" || e.key === " ") {
													e.preventDefault();
													selected = item;
												}
											}}
										>
											<td class="col-file">
												<span class="row-thumb">
													<img src={previewUrl(item)} alt="" loading="lazy" />
												</span>
												<span class="media-name" title={item.name}>{item.name}</span>
											</td>
											<td class="col-dims">
												{#if item.width && item.height}
													{item.width} × {item.height}
												{:else}
													<span class="is-empty">—</span>
												{/if}
											</td>
											<td class="col-size">{formatBytes(item.size)}</td>
											<td class="col-usage">
												{#if item.usedBy.length === 0}
													<span class="is-unused">{i18n(I18nKey.adminMediaUnusedBadge)}</span>
												{:else}
													{i18n(I18nKey.adminMediaUsedBy).replace(
														"{count}",
														String(item.usedBy.length),
													)}
												{/if}
											</td>
											<td class="col-time">{formatDateToYYYYMMDD(new Date(item.mtime))}</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					{/if}

					<footer class="media-browser-footer">
						{#if hasMore}
							<button class="media-btn" onclick={() => (visibleCount += 60)}>
								{i18n(I18nKey.adminMediaLoadMore)}
							</button>
						{:else}
							<span>{i18n(I18nKey.adminMediaAllLoaded)}</span>
						{/if}
					</footer>
				</div>

				{#if selected}
					<!-- 详情面板：结构逐条对照参考项目（localhost:3000/admin/media）：
					     标题「文件预览」+ 关闭；大图；完整文件名（可换行不截断）；
					     「尺寸 × 尺寸 · 体积」一行；引用状态一行；
					     [复制链接] [替换]；删除独立成行、红色文字。 -->
					<!-- 同一份 DOM 承担两种形态：宽屏是右栏，窄屏是弹窗。
					     复制第二套详情面板会让「预览/替换/删除」三个动作各有一处实现。
					     遮罩用 wrap 的 ::after 画，窄屏才显示。 -->
					<div
						class="media-detail-wrap"
						role="presentation"
						onclick={(e) => {
							if (e.target === e.currentTarget) selected = null;
						}}
					>
					<aside class="media-detail" aria-label={i18n(I18nKey.adminMediaPreview)}>
						<header class="detail-head">
							<h2>{i18n(I18nKey.adminMediaPreview)}</h2>
							<button
								class="detail-close"
								onclick={() => (selected = null)}
								aria-label={i18n(I18nKey.announcementClose)}
							>
								<Icon icon="material-symbols:close" />
							</button>
						</header>

						<div class="detail-preview">
							<img src={previewUrl(selected)} alt={selected.name} />
						</div>

						<!-- 完整文件名：参考项目里不截断，长名字换行显示 -->
						<p class="detail-name">{selected.name}</p>

						<!-- 尺寸 · 体积：对应参考项目的「4966 × 3500 · 633.35 KB」 -->
						<p class="detail-dims">
							{#if selected.width && selected.height}
								{selected.width} × {selected.height} ·
							{/if}
							{formatBytes(selected.size)}
						</p>

						<p class="detail-usage">
							{#if selected.usedBy.length === 0}
								{i18n(I18nKey.adminMediaUnusedBadge)}
							{:else}
								{i18n(I18nKey.adminMediaUsedBy).replace("{count}", String(selected.usedBy.length))}
							{/if}
						</p>

						<div class="detail-actions">
							<!-- 图标形状对齐参考项目：复制=双方块，替换=上箭头+托盘 -->
							<button class="media-btn" onclick={() => copyPath(selected)}>
								<Icon icon="material-symbols:content-copy-outline" />
								<span>{i18n(I18nKey.adminMediaCopyLink)}</span>
							</button>
							<button
								class="media-btn"
								onclick={() => {
									renaming = selected;
									renameValue = selected.name;
								}}
							>
								<Icon icon="material-symbols:upload" />
								<span>{i18n(I18nKey.adminMediaReplace)}</span>
							</button>
						</div>

						{#if renaming?.path === selected.path}
							<div class="detail-rename">
								<input bind:value={renameValue} class="media-input" />
								<button class="media-btn" onclick={() => doRename()}>{i18n(I18nKey.taxonomyConfirm)}</button>
								<button class="media-btn" onclick={() => (renaming = null)}>{i18n(I18nKey.postCancel)}</button>
							</div>
						{:else if writable}
							<!-- 删除独立成行、红色文字，与参考项目一致 -->
							<button class="detail-delete" onclick={() => (pendingDelete = selected)}>
								{i18n(I18nKey.adminMediaDelete)}
							</button>
						{/if}
					</aside>
					</div>
				{/if}
			</div>
		{/if}

		{#if dragging && writable}
			<!-- 虚线框贴住卡片（absolute），提示文字单独 sticky 在视口内：
			     工作区比滚动视口高得多，文字若随框居中会落到一两千像素之外。 -->
			<div class="media-drop" aria-hidden="true">
				<span class="media-drop-hint">{i18n(I18nKey.adminMediaDropHint)}</span>
			</div>
		{/if}
	</div>
</AdminPage>

<ConfirmDialog
	open={pendingDelete !== null}
	title={i18n(I18nKey.adminMediaDelete)}
	body={i18n(I18nKey.adminMediaDeleteConfirm).replace("{name}", pendingDelete?.name ?? "")}
	tone="danger"
	confirmText={i18n(I18nKey.adminMediaDelete)}
	onConfirm={() => void doDelete()}
	onCancel={() => (pendingDelete = null)}
/>

<style>
	.media-upload {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		height: 2.625rem;
		padding: 0 1.125rem;
		border: none;
		border-radius: 0.75rem;
		background: var(--primary);
		color: var(--page-bg);
		font: inherit;
		font-size: var(--admin-fs-body, 0.875rem);
		font-weight: 600;
		cursor: pointer;
	}

	.media-upload:hover:not(:disabled) {
		filter: brightness(1.06);
	}

	.media-upload:disabled {
		opacity: 0.5;
		cursor: default;
	}

	.media-workspace {
		position: relative;
	}

	/* 统计小字：标题正下方，低调的灰 */
	.media-stats {
		margin: 0.5rem 0 0;
		font-size: 1.0925rem;
		color: var(--content-meta);
	}

	/* 工具行：tab 靠左，视图切换靠右 */
	.media-toolbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1.5rem;
		margin: 1.25rem 0 1.125rem;
	}

	.media-tabs {
		display: flex;
		align-self: stretch;
		gap: 1.625rem;
		border-bottom: 1px solid var(--line-divider);
	}

	.media-tabs button {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		/* 上下留出 62px 的总高（参考项目 tabs 高度实测 62） */
		padding: 0.95rem 0.25rem 1.05rem;
		margin-bottom: -1px;
		border: none;
		border-bottom: 2px solid transparent;
		background: transparent;
		font: inherit;
		font-size: var(--admin-fs-body, 0.875rem);
		color: var(--content-meta);
		white-space: nowrap;
		cursor: pointer;
	}

	.media-tabs button.active {
		color: var(--primary);
		border-bottom-color: var(--primary);
		font-weight: 600;
	}

	.tab-n {
		font-size: var(--admin-fs-meta, 0.75rem);
	}

	.media-view-switch {
		display: flex;
		gap: 0.25rem;
		padding: 0.25rem;
		border-radius: 0.625rem;
		/* 控件底板：与 .nav-item:hover 同一个中性底（--btn-regular-bg），
		   它给出「这两个是一组」的分组感，和选项自身的高亮是两层不同的东西。
		   参照侧边栏只是借它的选中态配色，不能因此把底板一并抹掉。 */
		background: var(--btn-regular-bg);
	}

	.media-view-switch button {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		/* 参考项目视图切换实测 213px 宽、38px 高 */
		padding: 0.75rem 1.125rem;
		border: none;
		border-radius: 0.5rem;
		background: transparent;
		font: inherit;
		font-size: 0.875rem;
		color: color-mix(in srgb, var(--deep-text) 78%, transparent);
		cursor: pointer;
		transition:
			background-color 0.2s,
			color 0.2s;
	}

	/* 悬停与 .nav-item:hover 同一套：中性底板，不染主色 */
	.media-view-switch button:hover:not(.selected) {
		background: var(--btn-regular-bg-hover);
		color: var(--deep-text);
	}

	/* 选中态照主侧边栏的 .nav-item.active，不另造一套：
	   主色 18% 淡底 + 主色文字 + 600 字重。实心主色底是「主按钮」的语义，
	   用在这里会把一个视图切换器读成一个动作按钮。 */
	.media-view-switch button.selected {
		background: color-mix(in oklab, var(--primary) 18%, transparent);
		color: var(--primary);
		font-weight: 600;
	}
	.media-view-switch button.selected:hover {
		background: color-mix(in oklab, var(--primary) 26%, transparent);
	}

	/* 网格：5 / 4 / 3 / 2 列，与参考项目一致 */
	/* 自适应列宽：每列最小 185px，行间 26px、列间 18px */
	/* 参考项目实测：列宽 273px，行 gap 34.9、列 gap 24.2 */
	.media-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(248px, 1fr));
		gap: 34.9px 24.2px;
	}

	.media-tile {
		display: flex;
		flex-direction: column;
		min-width: 0;
		padding: 0;
		border: none;
		border-radius: 12px;
		background: transparent;
		text-align: left;
		cursor: pointer;
	}

	/* 比例 1.12:1（不是正方形），圆角 10px；
	   选中态是「外扩 3px 的主色 outline」，不是内描边。 */
	.media-thumb {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		aspect-ratio: 1.12;
		border-radius: 10px;
		overflow: hidden;
		flex-shrink: 0;
		background: var(--btn-regular-bg, color-mix(in srgb, var(--deep-text) 6%, transparent));
		outline: 2px solid transparent;
		outline-offset: 3px;
		transition: box-shadow 0.2s, transform 0.2s, outline-color 0.2s;
	}

	.media-tile:hover .media-thumb {
		box-shadow: 0 3px 10px color-mix(in srgb, var(--content-meta) 12%, transparent);
		transform: translateY(-2px);
	}

	.media-thumb.selected {
		outline-color: var(--primary);
	}

	.media-thumb img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}

	.media-info {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.media-name {
		display: block;
		max-width: 100%;
		margin-top: 11px;
		font-size: 13px;
		line-height: 1.5;
		color: var(--deep-text);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.media-meta {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: 4px;
		font-size: 12px;
		line-height: 1.5;
		color: var(--content-meta);
	}

	.media-meta .is-unused {
		color: var(--content-meta);
	}

	/* 清单视图：横向一行，缩略图小方 */
	/* ── 清单模式：表格 ──
	   它是「批量比对」用的视图，因此必须有列：只看缩略图与文件名，
	   和网格模式就没有区别了。列宽用固定值而非 auto——文件名长度差异
	   会让列在每次切换时左右横跳。 */
	.media-table-scroll {
		overflow-x: auto;
		border: 1px solid var(--line-divider);
		border-radius: 0.75rem;
	}

	.media-table {
		width: 100%;
		/* fixed：列宽由下面的 col-* 规则决定，不随内容长短变化。
		   用 auto 时每次切视图、换文件名长度都会让列左右横跳，
		   表头与数据也就对不齐。 */
		table-layout: fixed;
		border-collapse: collapse;
	}

	.media-table thead th {
		position: sticky;
		top: 0;
		z-index: 1;
		padding: 0.625rem 0.75rem;
		border-bottom: 1px solid var(--line-divider);
		background: var(--card-bg);
		/* Meta：列表头是标签，不是数据 */
		font-size: var(--admin-fs-meta, 0.75rem);
		font-weight: 500;
		color: var(--content-meta);
		white-space: nowrap;
		text-align: left;
	}

	/* 表头与数据必须共用同一套对齐：数字列统一右对齐，
	   否则表头左、数字右，一眼看上去就是错位的。 */
	.media-table thead th:nth-child(2),
	.media-table thead th:nth-child(3),
	.media-table thead th:nth-child(5) {
		text-align: right;
	}

	/* 固定列宽：文件列吃掉剩余空间，其余四列给足固定值，
	   尺寸/大小/时间这类等长数据不会互相挤动。 */
	.media-table th:nth-child(1) { width: auto; }
	.media-table th:nth-child(2) { width: 9rem; }
	.media-table th:nth-child(3) { width: 7rem; }
	.media-table th:nth-child(4) { width: 9rem; }
	.media-table th:nth-child(5) { width: 8rem; }

	.media-table tbody tr {
		border-bottom: 1px solid var(--line-divider);
		cursor: pointer;
	}

	.media-table tbody tr:last-child {
		border-bottom: none;
	}

	.media-table tbody tr:hover,
	.media-table tbody tr.selected {
		background: color-mix(in srgb, var(--deep-text) 4%, transparent);
	}

	.media-table td {
		padding: 0.5rem 0.75rem;
		vertical-align: middle;
		/* Body：表格单元格的默认字号。行标题与机器数据各自覆盖。 */
		font-size: var(--admin-fs-body, 0.875rem);
	}

	/* 文件列：缩略图 + 名字，名字过长省略 */
	.col-file {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		min-width: 0;
		max-width: 28rem;
	}

	.row-thumb {
		width: 2.5rem;
		height: 2rem;
		flex-shrink: 0;
		border-radius: 0.375rem;
		overflow: hidden;
		background: color-mix(in srgb, var(--deep-text) 6%, transparent);
	}

	.row-thumb img {
		width: 100%;
		height: 100%;
		object-fit: contain;
		display: block;
	}

	/* 文件名取 Row title 的**尺寸**（17px），但用 Body 的**字重**（400）。
	   表格里一行的主信息确实是文件名，17px 让它比数据列高一级；
	   但表格是多行平铺比对的结构，600 会让每行都像小标题、扫视时抢注意力。
	   层级由尺寸与颜色承担，不靠加粗。 */
	.media-name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: var(--admin-fs-item, 1.0625rem);
		font-weight: 400;
		color: var(--deep-text);
	}

	/* 机器数据列：Data 11 mono（ADMIN_UI.md §3）。
	   这里必须显式覆盖 td 的 Body 14px——尺寸/体积/日期是数据，
	   不是正文，混用会让一行的数字比标题还占体积。 */
	.media-table td.col-dims,
	.media-table td.col-size,
	.media-table td.col-time {
		font-family: var(--font-mono);
		font-size: var(--admin-fs-data, 0.6875rem);
		line-height: 1.5;
		color: var(--content-meta);
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
		text-align: right;
	}

	/* 引用状态是描述性信息，Meta 12（不是 Data：不含数字标识） */
	.media-table td.col-usage {
		white-space: nowrap;
		color: var(--content-meta);
		font-size: var(--admin-fs-meta, 0.75rem);
	}

	.col-usage .is-unused {
		color: var(--warning);
	}

	.col-dims .is-empty {
		color: color-mix(in srgb, var(--content-meta) 60%, transparent);
	}

.media-browser-footer {
		display: flex;
		justify-content: center;
		align-items: center;
		gap: 1rem;
		min-height: 5.5rem;
		margin-top: 1.875rem;
		font-size: var(--admin-fs-body, 0.875rem);
		color: var(--content-meta);
	}

	/* 详情面板的操作按钮：实心底板，不用描线。
	   项目里没有「无色描线按钮」这一级——ADMIN_UI.md §7 只有 primary / soft / ghost /
	   destructive 四种。按钮靠底板与悬停区分，不靠 1px 边框。 */
	.media-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		padding: 0.625rem 1rem;
		border: none;
		border-radius: 0.625rem;
		background: var(--btn-regular-bg);
		font: inherit;
		font-size: var(--admin-fs-body, 0.875rem);
		color: var(--deep-text);
		cursor: pointer;
	}

	.media-btn:hover:not(:disabled) {
		background: var(--btn-regular-bg-hover);
		color: var(--primary);
	}

	.media-btn.danger {
		color: var(--destructive);
	}

	.media-empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.75rem;
		padding: 4rem 1rem;
		color: var(--content-meta);
	}

	.media-input {
		width: 100%;
		height: 2.25rem;
		padding: 0 0.625rem;
		border: 1px solid var(--line-divider);
		border-radius: 0.375rem;
		background: transparent;
		font: inherit;
		font-size: var(--admin-fs-meta, 0.75rem);
		color: var(--deep-text);
	}

	/* 两栏：网格 + 右侧详情。has-preview 时右侧让出 330px */
	.media-body {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-items: start;
		gap: 0;
		transition: grid-template-columns 0.42s cubic-bezier(0.4, 0, 0.2, 1);
	}

	.media-body.has-preview {
		grid-template-columns: minmax(0, 1fr) 20.625rem;
		gap: 1.5rem;
	}

	@media (max-width: 1100px) {
		.media-body.has-preview {
			grid-template-columns: minmax(0, 1fr);
		}
	}

	.media-browser {
		min-width: 0;
	}

	/* 参考项目里详情面板不是卡片：它在右侧独立成列，
	   与网格之间用一条 1px 竖线分开，自身无底色无圆角无描边。 */
	.media-detail {
		position: sticky;
		top: 1.5rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		min-width: 0;
		/* 左内边距移到 .media-detail-wrap：那里的 padding 同时为分隔线留出了位置 */
		max-height: calc(100vh - 9rem);
		overflow-y: auto;
	}

	/* 分隔线挂在 wrapper 上，不挂在滚动容器里。
   .media-detail 自己是 overflow-y: auto：伪元素放在它内部会随内容滚走，
   面板一滚就只剩上面一截线。wrapper 本身不滚动，线才留得住。 */
	.media-detail-wrap {
		position: sticky;
		top: 1.5rem;
		align-self: start;
		padding-left: 1.5rem;
		/* 高度的上限必须和面板一致：网格列有 16 张图时，这一列会被撑到 3400px 以上，
		   分隔线跟着变成一条远超视口的超长竖线。夹在视口内，线才是「一屏那么长」。 */
		max-height: calc(100vh - 9rem);
	}

	/* ── 窄屏：详情面板变弹窗 ──
	   宽度不足时若仍按单列堆叠，面板会被排到网格下面几千像素处
	   （实测选中第一张图时 detailTop ≈ 6521px），手机上等于没有预览。
	   这一份 DOM 在窄屏改成居中弹窗，结构复用 MediaPicker 的 overlay/modal 规格。 */
	@media (max-width: 760px) {
		.media-detail-wrap {
			position: fixed;
			/* 用 100dvw/100dvh 而不是 inset: 0：inset 会继承被祖先约束的
			   包含块尺寸（实测只铺到 588px，视口 844px），遮罩盖不满。 */
			top: 0;
			left: 0;
			width: 100dvw;
			height: 100dvh;
			z-index: 12000;
			display: flex;
			align-items: center;
			justify-content: center;
			padding: 1rem;
			margin: 0;
			max-height: none;
			box-sizing: border-box;
			/* 遮罩画在 wrap 上，点击空白处关闭（见模板的 target === currentTarget） */
			background: rgb(0 0 0 / 0.35);
			-webkit-backdrop-filter: blur(4px);
			backdrop-filter: blur(4px);
		}

		/* 窄屏没有「右栏」这个东西，那条分隔竖线不该出现 */
		.media-detail-wrap::before {
			display: none;
		}

		.media-detail {
			position: static;
			width: min(28rem, 100%);
			max-height: min(80dvh, 40rem);
			padding: 1.25rem;
			border-radius: var(--radius-large, 0.75rem);
			background: var(--card-bg);
			box-shadow: 0 12px 32px rgb(0 0 0 / 0.24);
		}
	}

	.media-detail-wrap::before {
		content: "";
		position: absolute;
		left: 0;
		top: 0;
		bottom: 0;
		width: 1px;
		background: var(--line-divider);
		pointer-events: none;
	}

	.detail-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.detail-head h2 {
		margin: 0;
		font-size: var(--admin-fs-body, 0.875rem);
		font-weight: 600;
		color: var(--deep-text);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		min-width: 0;
	}

	.detail-close {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.75rem;
		height: 1.75rem;
		border: none;
		border-radius: 0.375rem;
		background: transparent;
		color: var(--content-meta);
		cursor: pointer;
		flex-shrink: 0;
	}

	.detail-close:hover {
		background: color-mix(in srgb, var(--deep-text) 8%, transparent);
		color: var(--deep-text);
	}

	.detail-preview {
		border-radius: 0.75rem;
		overflow: hidden;
		background: color-mix(in srgb, var(--deep-text) 6%, transparent);
	}

	.detail-preview img {
		display: block;
		width: 100%;
		height: auto;
	}

	.detail-head h2 {
		font-size: var(--admin-fs-body, 0.875rem);
		font-weight: 600;
	}

	/* 完整文件名：允许换行，不截断——参考项目里长 UUID 名会折成两行 */
	.detail-name {
		margin: 0;
		font-size: var(--admin-fs-body, 0.875rem);
		line-height: 1.45;
		color: var(--deep-text);
		word-break: break-all;
	}

	/* 「2192 × 1233 · 89.56 KB」 */
	.detail-dims {
		margin: 0;
		font-size: var(--admin-fs-meta, 0.75rem);
		color: var(--content-meta);
	}

	.detail-usage {
		margin: 0;
		font-size: var(--admin-fs-body, 0.875rem);
		color: var(--content-meta);
	}

	/* 删除：独立一行、红色文字、无边框 */
	.detail-delete {
		align-self: flex-start;
		padding: 0;
		border: none;
		background: transparent;
		font: inherit;
		font-size: var(--admin-fs-body, 0.875rem);
		color: var(--destructive);
		cursor: pointer;
	}

	/* 删除是操作按钮，不是链接：不能用下划线或删除线示意可点（ADMIN_UI.md §7）。
	   情绪由 --destructive 文字色承担，悬停只加深文字，不加任何线。 */
	.detail-delete:hover {
		color: color-mix(in srgb, var(--destructive) 80%, var(--deep-text));
	}

	.detail-meta {
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		font-size: var(--admin-fs-meta, 0.75rem);
	}

	.detail-meta > div {
		display: flex;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.detail-meta dt {
		color: var(--content-meta);
		flex-shrink: 0;
	}

	.detail-meta dd {
		margin: 0;
		color: var(--deep-text);
		text-align: right;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.detail-path {
		display: flex;
		gap: 0.5rem;
	}

	.detail-path code {
		flex: 1;
		min-width: 0;
		padding: 0.375rem 0.5rem;
		border-radius: 0.375rem;
		background: color-mix(in srgb, var(--deep-text) 6%, transparent);
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--admin-fs-data, 0.6875rem);
		color: var(--deep-text);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.detail-rename,
	.detail-actions {
		display: flex;
		gap: 0.5rem;
	}

	/* 拖拽覆盖层：整块虚线，无额外配色。
	   absolute + inset:0，让虚线框与卡片边界严丝合缝（fixed 会脱离容器、
	   压到侧栏与窗口边缘）。 */
	.media-drop {
		position: absolute;
		inset: 0;
		z-index: 20;
		pointer-events: none;
		border: 2px dashed var(--primary);
		border-radius: 0.75rem;
		color: var(--primary);
		background: color-mix(in srgb, var(--card-bg) 92%, transparent);
		font-size: var(--admin-fs-body, 0.875rem);
	}

	/* 提示文字：框可以很长，文字必须停在看得见的地方。
	   工作区实测 1900px+ 而滚动视口只有 924px，若让文字随框居中，
	   它会落在视口之外。sticky + 视口高度的一半把它钉在可见区中央。 */
	.media-drop-hint {
		position: sticky;
		top: 45vh;
		display: block;
		width: 100%;
		text-align: center;
		/* sticky 需要非 static 的父级有高度参照，这里用自身外边距抵掉首行偏移 */
		margin-top: 0;
	}
</style>
