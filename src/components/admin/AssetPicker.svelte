<script lang="ts">
import Icon from "@/components/common/Icon.svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";

/**
 * 通用图片选择器：列出 `src/assets/`（主图片库，递归）与 `public/` 下的图片，
 * 支持目录筛选、搜索、上传与外部链接（外部链接可由 allowExternal=false 关闭）。
 *
 * 只负责「选出一张图并回调」；写入哪个字段由调用方决定。
 * 回调给出 `{ configValue, previewUrl }`：
 * - configValue 写进配置（src/assets 用相对 `src/` 的路径，public 用 `/...`）；
 * - previewUrl 供后台缩略图直接展示（统一走 post-asset）。
 */
export type AssetRoot = "assets" | "public";

type MediaItem = {
	path: string;
	name: string;
	size: number;
	mtime: number;
	width: number | null;
	height: number | null;
	root: AssetRoot;
};

const ROOT_LABEL_KEY: Record<AssetRoot, I18nKey> = {
	assets: I18nKey.cfgEdRootAssets,
	public: I18nKey.cfgEdRootPublic,
};
const ROOT_DIR: Record<AssetRoot, string> = {
	assets: "src/assets",
	public: "public",
};
/** 配置里写的 src 相对路径基准是 src/（故 assets 根写 assets/...） */
const CONFIG_BASE: Record<AssetRoot, string> = {
	assets: "src",
	public: "public",
};
const ACCEPT = ".avif,.webp,.png,.jpg,.jpeg,.gif,.svg,.ico";
const MAX_BYTES = 5 * 1024 * 1024;

let {
	open = false,
	title = i18n(I18nKey.cfgEdPickImageTitle),
	roots = ["assets", "public"],
	allowExternal = true,
	initialDir = "",
	onClose,
	onPick,
}: {
	open: boolean;
	title?: string;
	roots?: AssetRoot[];
	/** 是否提供「使用外部链接」入口；站点自有资源（Logo / 壁纸 / 图标）传 false */
	allowExternal?: boolean;
	/** 初始目录筛选（相对根，如 images/DesktopWallpaper） */
	initialDir?: string;
	onClose: () => void;
	onPick: (payload: { configValue: string; previewUrl: string }) => void;
} = $props();

let activeRoot = $state<AssetRoot>(roots[0] ?? "assets");
let items = $state<MediaItem[]>([]);
let loading = $state(false);
let loadError = $state<string | null>(null);
let writable = $state(true);
let search = $state("");
let dirFilter = $state(initialDir);

let pending = $state<{
	dataUrl: string;
	name: string;
} | null>(null);
let uploading = $state(false);
let uploadError = $state<string | null>(null);
let fileInput = $state<HTMLInputElement | undefined>(undefined);

let externalUrl = $state("");
let externalError = $state<string | null>(null);

/** 相对根目录的子目录（不含根前缀） */
function dirOf(item: MediaItem): string {
	const prefix = `${ROOT_DIR[item.root]}/`;
	const rel = item.path.startsWith(prefix)
		? item.path.slice(prefix.length)
		: item.path;
	const idx = rel.lastIndexOf("/");
	return idx >= 0 ? rel.slice(0, idx) : "";
}

/** 配置项里写的路径：src/assets/... → assets/...（相对 src/）；public/... → /... */
function toConfigValue(item: MediaItem): string {
	const prefix = `${CONFIG_BASE[item.root]}/`;
	const rel = item.path.startsWith(prefix)
		? item.path.slice(prefix.length)
		: item.path;
	return item.root === "public" ? `/${rel}` : rel;
}

function previewUrlOf(path: string): string {
	return `/api/admin/post-asset/?path=${encodeURIComponent(path)}`;
}

const directories = $derived.by(() => {
	const set = new Set<string>();
	for (const item of items) {
		const dir = dirOf(item);
		if (dir) set.add(dir);
	}
	return Array.from(set).sort((a, b) => a.localeCompare(b));
});

const visibleItems = $derived.by(() => {
	const q = search.trim().toLowerCase();
	return items.filter((item) => {
		if (dirFilter && dirOf(item) !== dirFilter) return false;
		if (
			q &&
			!item.name.toLowerCase().includes(q) &&
			!item.path.toLowerCase().includes(q)
		) {
			return false;
		}
		return true;
	});
});

async function load() {
	loading = true;
	loadError = null;
	try {
		const res = await fetch(`/api/admin/media/?root=${activeRoot}&sort=name`, {
			cache: "no-store",
		});
		const data = await res.json();
		if (!res.ok || !data.success) {
			loadError = data?.message ?? `HTTP ${res.status}`;
			items = [];
			return;
		}
		items = Array.isArray(data.items) ? data.items : [];
		writable = data.writable !== false;
	} catch (err) {
		loadError = err instanceof Error ? err.message : String(err);
		items = [];
	} finally {
		loading = false;
	}
}

function resetUpload() {
	pending = null;
	uploadError = null;
	uploading = false;
	if (fileInput) fileInput.value = "";
}

$effect(() => {
	if (!open) return;
	if (!roots.includes(activeRoot)) activeRoot = roots[0] ?? "assets";
	dirFilter = initialDir;
	search = "";
	externalUrl = "";
	externalError = null;
	resetUpload();
	void load();
});

function switchRoot(root: AssetRoot) {
	if (activeRoot === root) return;
	activeRoot = root;
	dirFilter = "";
	resetUpload();
	void load();
}

function pickExisting(item: MediaItem) {
	onPick({
		configValue: toConfigValue(item),
		previewUrl: previewUrlOf(item.path),
	});
	onClose();
}

function readAsDataUrl(file: File): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result ?? ""));
		reader.onerror = () => reject(new Error(i18n(I18nKey.cfgEdReadFileFailed)));
		reader.readAsDataURL(file);
	});
}

async function onFileChange(event: Event) {
	const input = event.currentTarget as HTMLInputElement;
	const file = input.files?.[0];
	uploadError = null;
	if (!file) return;
	if (file.size > MAX_BYTES) {
		uploadError = i18n(I18nKey.cfgEdFileTooLarge5);
		input.value = "";
		return;
	}
	try {
		const dataUrl = await readAsDataUrl(file);
		const name = file.name
			.trim()
			.replace(/[^a-zA-Z0-9._-]+/g, "-")
			.replace(/^-+|-+$/g, "");
		if (!/\.(avif|webp|png|jpe?g|gif|svg|ico)$/i.test(name)) {
			uploadError = i18n(I18nKey.cfgEdUnsupportedImage);
			input.value = "";
			return;
		}
		pending = { dataUrl, name };
	} catch (err) {
		uploadError = err instanceof Error ? err.message : String(err);
		input.value = "";
	}
}

async function confirmUpload() {
	if (!pending || uploading) return;
	uploading = true;
	uploadError = null;
	try {
		const sub = dirFilter ? `${dirFilter}/` : "";
		const name = `${sub}${pending.name}`;
		const res = await fetch("/api/admin/media/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				action: "upload",
				root: activeRoot,
				name,
				data: pending.dataUrl,
			}),
		});
		const data = await res.json().catch(() => ({}));
		if (!res.ok || !data.success) {
			uploadError =
				data?.message ??
				i18n(I18nKey.cfgEdUploadFailedHttp).replace(
					"{status}",
					String(res.status),
				);
			return;
		}
		const path =
			typeof data.item?.path === "string"
				? data.item.path
				: `${ROOT_DIR[activeRoot]}/${name}`;
		onPick({
			configValue: toConfigValue({
				...pending,
				path,
				root: activeRoot,
			} as MediaItem),
			previewUrl: previewUrlOf(path),
		});
		onClose();
	} catch (err) {
		uploadError = err instanceof Error ? err.message : String(err);
	} finally {
		uploading = false;
	}
}

function pickExternal() {
	if (!allowExternal) return;
	const url = externalUrl.trim();
	if (!/^https?:\/\//i.test(url)) {
		externalError = i18n(I18nKey.cfgEdExternalUrlInvalid);
		return;
	}
	externalError = null;
	onPick({ configValue: url, previewUrl: url });
	onClose();
}

function onKeydown(event: KeyboardEvent) {
	if (open && event.key === "Escape") onClose();
}
</script>

<svelte:window onkeydown={onKeydown} />

{#if open}
	<div
		class="picker-overlay ui-modal-overlay"
		role="presentation"
		onclick={(e) => {
			if (e.target === e.currentTarget) onClose();
		}}
	>
		<div
			class="picker-modal"
			role="dialog"
			aria-modal="true"
			aria-label={title}
		>
			<header class="picker-head">
				<h2>{title}</h2>
				<button
					type="button"
					class="picker-close"
					onclick={onClose}
					aria-label={i18n(I18nKey.cfgEdClose)}
				>
					<Icon icon="material-symbols:close" />
				</button>
			</header>

			<div class="picker-body">
				{#if roots.length > 1}
					<div class="root-tabs" role="tablist">
						{#each roots as root (root)}
							<button
								type="button"
								class="root-tab"
								class:active={activeRoot === root}
								role="tab"
								aria-selected={activeRoot === root}
								onclick={() => switchRoot(root)}
							>
								{i18n(ROOT_LABEL_KEY[root])}
							</button>
						{/each}
					</div>
				{/if}

				<section class="picker-section">
					<div class="picker-section-head">
						<h3>{i18n(I18nKey.cfgEdUploadNewImage)}</h3>
						<span class="picker-section-hint">
							{i18n(I18nKey.cfgEdSaveToHint).replace(
							"{path}",
							`${ROOT_DIR[activeRoot]}${dirFilter ? `/${dirFilter}` : ""}`,
						)}
						</span>
					</div>
					{#if !writable}
						<p class="picker-hint">{i18n(I18nKey.cfgEdReadOnlyHint)}</p>
					{:else if pending}
						<div class="upload-preview">
							<span class="upload-thumb">
								<img src={pending.dataUrl} alt="" />
							</span>
							<div class="upload-meta">
								<input
									class="ui-input upload-name"
									type="text"
									bind:value={pending.name}
									aria-label={i18n(I18nKey.cfgEdFileName)}
									spellcheck="false"
								/>
								<span class="upload-size">
									{dirFilter ? `${dirFilter}/` : ""}{pending.name}
								</span>
							</div>
							<div class="upload-actions">
								<button
									type="button"
									class="ui-btn ui-btn-soft"
									onclick={resetUpload}
									disabled={uploading}
								>
									{i18n(I18nKey.cfgEdCancel)}
								</button>
								<button
									type="button"
									class="ui-btn ui-btn-primary"
									onclick={() => void confirmUpload()}
									disabled={uploading}
								>
									{uploading ? i18n(I18nKey.cfgEdUploading) : i18n(I18nKey.cfgEdUploadAndUse)}
								</button>
							</div>
						</div>
					{:else}
						<button
							type="button"
							class="upload-trigger"
							onclick={() => fileInput?.click()}
						>
							<Icon icon="material-symbols:upload-rounded" />
							<span>{i18n(I18nKey.cfgEdChooseLocalUpload)}</span>
						</button>
					{/if}
					<input
						bind:this={fileInput}
						type="file"
						class="file-input"
						accept={ACCEPT}
						onchange={onFileChange}
					/>
					{#if uploadError}
						<p class="picker-error" role="alert">{uploadError}</p>
					{/if}
				</section>

				<section class="picker-section">
					<div class="picker-section-head">
						<h3>{i18n(I18nKey.cfgEdPickExistingImage)}</h3>
						<button
							type="button"
							class="picker-refresh"
							onclick={() => void load()}
							disabled={loading}
							title={i18n(I18nKey.cfgEdRefreshList)}
							aria-label={i18n(I18nKey.cfgEdRefreshList)}
						>
							<Icon icon="material-symbols:refresh" />
						</button>
					</div>
					<div class="picker-filters">
						<input
							class="ui-input picker-search"
							type="search"
							placeholder={i18n(I18nKey.cfgEdSearchFileName)}
							aria-label={i18n(I18nKey.cfgEdSearchImage)}
							bind:value={search}
						/>
						{#if directories.length > 0}
							<select
								class="ui-select picker-dir"
								aria-label={i18n(I18nKey.cfgEdDirFilter)}
								bind:value={dirFilter}
							>
								<option value="">{i18n(I18nKey.cfgEdAllDirs)}</option>
								{#each directories as dir (dir)}
									<option value={dir}>{dir}</option>
								{/each}
							</select>
						{/if}
					</div>
					{#if loading}
						<p class="picker-hint">{i18n(I18nKey.cfgEdLoading)}</p>
					{:else if loadError}
						<p class="picker-error" role="alert">{loadError}</p>
					{:else if visibleItems.length === 0}
						<p class="picker-hint">
							{items.length === 0
								? i18n(I18nKey.cfgEdNoImagesIn).replace(
										"{dir}",
										ROOT_DIR[activeRoot],
									)
								: i18n(I18nKey.cfgEdNoMatchImages)}
						</p>
					{:else}
						<div class="library-grid">
							{#each visibleItems as item (item.path)}
								<button
									type="button"
									class="library-item"
									title={`${dirOf(item) ? `${dirOf(item)}/` : ""}${item.name}`}
									onclick={() => pickExisting(item)}
								>
									<span class="library-thumb">
										<img src={previewUrlOf(item.path)} alt="" loading="lazy" />
									</span>
									<span class="library-name">{item.name}</span>
									<span class="library-meta">
										{#if item.width && item.height}
											{item.width}×{item.height}
										{:else}
											{item.name.split(".").pop()?.toUpperCase() || "IMG"}
										{/if}
									</span>
								</button>
							{/each}
						</div>
					{/if}
				</section>

				{#if allowExternal}
					<details class="external-box">
						<summary>{i18n(I18nKey.cfgEdUseExternalLink)}</summary>
						<div class="external-row">
							<input
								class="ui-input"
								type="url"
								placeholder="https://example.com/image.webp"
								bind:value={externalUrl}
								spellcheck="false"
								aria-label={i18n(I18nKey.cfgEdExternalImageLink)}
								onkeydown={(e) => {
									if (e.key === "Enter") {
										e.preventDefault();
										pickExternal();
									}
								}}
							/>
							<button
								type="button"
								class="ui-btn ui-btn-soft"
								onclick={pickExternal}
							>
								{i18n(I18nKey.cfgEdUseLink)}
							</button>
						</div>
						{#if externalError}
							<p class="picker-error" role="alert">{externalError}</p>
						{/if}
					</details>
				{/if}
			</div>
		</div>
	</div>
{/if}

<style>
	/* 遮罩走 ui-modal-overlay 基座；卡片表面/宽度按选择器自身规格保留 */
	.picker-modal {
		display: flex;
		flex-direction: column;
		width: min(48rem, 100%);
		max-height: 84dvh;
		border-radius: var(--radius-large, 0.75rem);
		background: var(--card-bg);
		box-shadow: 0 12px 32px rgb(0 0 0 / 0.24);
		overflow: hidden;
	}

	.picker-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0.875rem 1rem;
		border-bottom: 1px solid var(--line-divider);
	}

	.picker-head h2 {
		margin: 0;
		font-size: var(--admin-fs-item, 17px);
		font-weight: 600;
		color: var(--deep-text);
	}

	.picker-close {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.75rem;
		height: 1.75rem;
		padding: 0;
		border: none;
		border-radius: 0.5rem;
		background: transparent;
		color: var(--content-meta);
		cursor: pointer;
	}

	.picker-close:hover {
		background: var(--btn-regular-bg);
		color: var(--deep-text);
	}

	.picker-body {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		padding: 1rem;
		overflow-y: auto;
	}

	.root-tabs {
		display: flex;
		gap: 0.375rem;
		padding: 0.25rem;
		border-radius: 0.625rem;
		background: var(--admin-panel-surface);
	}

	.root-tab {
		flex: 1;
		padding: 0.5rem 0.75rem;
		border: none;
		border-radius: 0.5rem;
		background: transparent;
		color: var(--content-meta);
		font: inherit;
		font-size: var(--admin-fs-meta, 12px);
		cursor: pointer;
		transition:
			background 0.15s,
			color 0.15s;
	}

	.root-tab.active {
		background: var(--card-bg);
		color: var(--deep-text);
		font-weight: 600;
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.08);
	}

	.picker-section {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.picker-section-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.picker-section-head h3 {
		margin: 0;
		font-size: var(--admin-fs-body, 14px);
		font-weight: 600;
		color: var(--deep-text);
	}

	.picker-section-hint {
		font-size: var(--admin-fs-data, 11px);
		color: var(--content-meta);
		line-height: 1.4;
		text-align: right;
	}

	.picker-refresh {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.5rem;
		height: 1.5rem;
		padding: 0;
		border: none;
		border-radius: 0.5rem;
		background: transparent;
		color: var(--content-meta);
		cursor: pointer;
	}

	.picker-refresh:hover {
		background: var(--btn-regular-bg);
		color: var(--deep-text);
	}

	.picker-filters {
		display: flex;
		gap: 0.5rem;
	}

	.picker-search {
		flex: 1;
		min-width: 0;
	}

	.picker-dir {
		flex: 0 0 11rem;
		min-width: 8rem;
	}

	.upload-trigger {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.375rem;
		width: 100%;
		min-height: 3rem;
		padding: 0.5rem 0.75rem;
		border: 1px dashed var(--line-divider);
		border-radius: 0.75rem;
		background: transparent;
		color: var(--content-meta);
		font: inherit;
		font-size: var(--admin-fs-body, 14px);
		cursor: pointer;
		transition:
			border-color 0.15s,
			color 0.15s,
			background 0.15s;
	}

	.upload-trigger:hover {
		border-color: var(--primary);
		color: var(--primary);
		background: color-mix(in oklab, var(--primary) 6%, transparent);
	}

	.file-input {
		display: none;
	}

	.upload-preview {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.625rem;
		padding: 0.625rem;
		border-radius: 0.75rem;
		background: var(--admin-panel-surface);
	}

	.upload-thumb {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: 3rem;
		height: 3rem;
		padding: 0.25rem;
		border-radius: 0.5rem;
		background: var(--card-bg);
		box-shadow: inset 0 0 0 1px var(--line-divider);
	}

	.upload-thumb img {
		max-width: 100%;
		max-height: 100%;
		object-fit: contain;
	}

	.upload-meta {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		flex: 1;
		min-width: 10rem;
	}

	.upload-name {
		width: 100%;
	}

	.upload-size {
		font-size: var(--admin-fs-data, 11px);
		color: var(--content-meta);
	}

	.upload-actions {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		flex: none;
	}

	.picker-hint {
		margin: 0;
		padding: 0.75rem;
		border-radius: 0.625rem;
		background: var(--admin-panel-surface);
		font-size: var(--admin-fs-meta, 12px);
		color: var(--content-meta);
	}

	.picker-error {
		margin: 0;
		padding: 0.5rem 0.625rem;
		border-radius: 0.5rem;
		background: color-mix(in oklab, var(--destructive) 10%, transparent);
		color: var(--destructive);
		font-size: var(--admin-fs-meta, 12px);
		line-height: 1.4;
	}

	.library-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr));
		gap: 0.5rem;
		max-height: 22rem;
		overflow-y: auto;
		padding: 0.125rem;
	}

	.library-item {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.25rem;
		min-width: 0;
		padding: 0.5rem 0.375rem;
		border: 1px solid var(--line-divider);
		border-radius: 0.625rem;
		background: var(--card-bg);
		color: var(--deep-text);
		font: inherit;
		cursor: pointer;
		transition:
			border-color 0.15s,
			background 0.15s;
	}

	.library-item:hover,
	.library-item:focus-visible {
		border-color: var(--primary);
		background: color-mix(in oklab, var(--primary) 6%, transparent);
		outline: none;
	}

	.library-thumb {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 3rem;
		height: 3rem;
		padding: 0.25rem;
		border-radius: 0.5rem;
		background: repeating-conic-gradient(var(--btn-regular-bg) 0% 25%, transparent 0% 50%) 50% / 12px 12px;
	}

	.library-thumb img {
		max-width: 100%;
		max-height: 100%;
		object-fit: contain;
	}

	.library-name {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: var(--admin-fs-data, 11px);
		font-weight: 500;
	}

	.library-meta {
		font-size: var(--admin-fs-meta, 12px);
		color: var(--content-meta);
	}

	.external-box {
		border-top: 1px solid var(--line-divider);
		padding-top: 0.75rem;
	}

	.external-box summary {
		font-size: var(--admin-fs-meta, 12px);
		color: var(--content-meta);
		cursor: pointer;
	}

	.external-row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-top: 0.5rem;
	}

	/* 补回被组件 display:flex 覆盖的原生 details 收起行为 */
	.external-box:not([open]) > .external-row {
		display: none;
	}

	.external-row .ui-input {
		flex: 1;
		min-width: 0;
	}

	@media (max-width: 640px) {
		.picker-section-head {
			flex-direction: column;
			align-items: flex-start;
			gap: 0.125rem;
		}

		.picker-section-hint {
			text-align: left;
		}

		.picker-filters {
			flex-wrap: wrap;
		}

		.picker-dir {
			flex: 1 1 100%;
		}

		.upload-actions {
			width: 100%;
			justify-content: flex-end;
		}
	}
</style>
