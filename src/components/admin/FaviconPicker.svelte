<script lang="ts">
import Icon from "@/components/common/Icon.svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import {
	FAVICON_ACCEPT,
	FAVICON_UPLOAD_MAX_BYTES,
	faviconExt,
	inferFaviconSizes,
	isAllowedFaviconFile,
	publicPathToUrl,
	sanitizeFaviconFileName,
} from "./favicon-utils";

/**
 * 站点图标选择器：从 public/favicon/ 选已有图片，或上传本地文件。
 * 只负责选出一张图并回调 { src, sizes }；写入哪个分组由 FaviconEditor 决定。
 * 站点图标必须随仓库落在 public/favicon/（构建产物与 manifest 都指向站内路径），
 * 因此不提供「使用外部链接」——外链 favicon 无法保证可访问性与离线构建。
 */
type MediaItem = {
	path: string;
	name: string;
	size: number;
	width: number | null;
	height: number | null;
	root: string;
};

let {
	open = false,
	title,
	onClose,
	onPick,
}: {
	open: boolean;
	title: string;
	onClose: () => void;
	onPick: (payload: { src: string; sizes?: string }) => void;
} = $props();

let items = $state<MediaItem[]>([]);
let loading = $state(false);
let loadError = $state<string | null>(null);
let writable = $state(true);

let pending = $state<{
	dataUrl: string;
	name: string;
	width: number | null;
	height: number | null;
} | null>(null);
let uploading = $state(false);
let uploadError = $state<string | null>(null);
let fileInput = $state<HTMLInputElement | undefined>(undefined);

async function load() {
	loading = true;
	loadError = null;
	try {
		const res = await fetch(
			"/api/admin/media/?root=public&dir=favicon&sort=name",
			{ cache: "no-store" },
		);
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
	void load();
	resetUpload();
});

function pickExisting(item: MediaItem) {
	const src = publicPathToUrl(item.path);
	const sizes = inferFaviconSizes(src, item.width, item.height);
	onPick({ src, sizes });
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

function readImageDims(
	dataUrl: string,
): Promise<{ width: number; height: number } | null> {
	return new Promise((resolve) => {
		const img = new Image();
		img.onload = () =>
			resolve({
				width: img.naturalWidth,
				height: img.naturalHeight,
			});
		img.onerror = () => resolve(null);
		img.src = dataUrl;
	});
}

async function onFileChange(event: Event) {
	const input = event.currentTarget as HTMLInputElement;
	const file = input.files?.[0];
	uploadError = null;
	if (!file) return;
	if (!isAllowedFaviconFile(file.name)) {
		uploadError = i18n(I18nKey.cfgEdFavUnsupported);
		input.value = "";
		return;
	}
	if (file.size > FAVICON_UPLOAD_MAX_BYTES) {
		uploadError = i18n(I18nKey.cfgEdFavTooLarge);
		input.value = "";
		return;
	}
	try {
		const dataUrl = await readAsDataUrl(file);
		const name = sanitizeFaviconFileName(file.name);
		const ext = faviconExt(name);
		let width: number | null = null;
		let height: number | null = null;
		if (ext !== "svg" && ext !== "ico") {
			const dims = await readImageDims(dataUrl);
			if (dims) {
				width = dims.width;
				height = dims.height;
			}
		}
		pending = { dataUrl, name, width, height };
	} catch (err) {
		uploadError = err instanceof Error ? err.message : String(err);
		input.value = "";
	}
}

async function confirmUpload() {
	if (!pending || uploading) return;
	const name = sanitizeFaviconFileName(pending.name);
	if (!isAllowedFaviconFile(name)) {
		uploadError = i18n(I18nKey.cfgEdFavBadExt);
		return;
	}
	uploading = true;
	uploadError = null;
	try {
		const res = await fetch("/api/admin/media/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				action: "upload",
				root: "public",
				name: `favicon/${name}`,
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
		const src = publicPathToUrl(data.item?.path ?? `public/favicon/${name}`);
		const sizes = inferFaviconSizes(src, pending.width, pending.height);
		onPick({ src, sizes });
		onClose();
	} catch (err) {
		uploadError = err instanceof Error ? err.message : String(err);
	} finally {
		uploading = false;
	}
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
				<section class="picker-section">
					<div class="picker-section-head">
						<h3>{i18n(I18nKey.cfgEdUploadNewImage)}</h3>
						<span class="picker-section-hint">
							{i18n(I18nKey.cfgEdFavSaveHint)}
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
									{#if faviconExt(pending.name) === "svg"}
										{i18n(I18nKey.cfgEdAutoSizeAny)}
									{:else if faviconExt(pending.name) === "ico"}
										{i18n(I18nKey.cfgEdAutoSizeIco)}
									{:else if pending.width && pending.height}
										{i18n(I18nKey.cfgEdAutoSizeDims)
											.replace("{w}", String(pending.width))
											.replace("{h}", String(pending.height))}
									{:else}
										{i18n(I18nKey.cfgEdAutoSizeUnknown)}
									{/if}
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
						accept={FAVICON_ACCEPT}
						onchange={onFileChange}
					/>
					{#if uploadError}
						<p class="picker-error" role="alert">{uploadError}</p>
					{/if}
				</section>

				<section class="picker-section">
					<div class="picker-section-head">
						<h3>{i18n(I18nKey.cfgEdPickExistingIcon)}</h3>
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
					{#if loading}
						<p class="picker-hint">{i18n(I18nKey.cfgEdLoading)}</p>
					{:else if loadError}
						<p class="picker-error" role="alert">{loadError}</p>
					{:else if items.length === 0}
						<p class="picker-hint">
							{i18n(I18nKey.cfgEdNoIconsIn).replace("{dir}", "public/favicon/")}
						</p>
					{:else}
						<div class="library-grid">
							{#each items as item (item.path)}
								<button
									type="button"
									class="library-item"
									title={item.name}
									onclick={() => pickExisting(item)}
								>
									<span class="library-thumb">
										<img src={publicPathToUrl(item.path)} alt="" loading="lazy" />
									</span>
									<span class="library-name">{item.name}</span>
									<span class="library-meta">
										{#if item.width && item.height}
											{item.width}×{item.height}
										{:else}
											{faviconExt(item.name).toUpperCase() || "IMG"}
										{/if}
									</span>
								</button>
							{/each}
						</div>
					{/if}
				</section>

			</div>
		</div>
	</div>
{/if}

<style>
	/* 遮罩走 ui-modal-overlay 基座；卡片表面/宽度按选择器自身规格保留 */
	.picker-modal {
		display: flex;
		flex-direction: column;
		width: min(44rem, 100%);
		max-height: 82dvh;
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

	@media (max-width: 640px) {
		.picker-section-head {
			flex-direction: column;
			align-items: flex-start;
			gap: 0.125rem;
		}

		.picker-section-hint {
			text-align: left;
		}

		.upload-actions {
			width: 100%;
			justify-content: flex-end;
		}
	}
</style>
