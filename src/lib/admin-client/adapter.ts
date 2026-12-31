import { getConfigItem } from "@utils/admin-settings";
import type {
	AdminPostContentResponse,
	AdminPostsResponse,
	AdminWriteResponse,
} from "@/types/adminApi";
import { createTokenStore, type TokenStore } from "./auth/token";
import { AdminError } from "./errors";
import { GitHubClient } from "./github/client";
import { ContentsApi } from "./github/contents";
import { ConfigRepo } from "./repos/configRepo";
import { ContentRepo } from "./repos/contentRepo";
import { MediaRepo, type MediaRoot } from "./repos/mediaRepo";
import { TaxonomyRepo } from "./repos/taxonomyRepo";
import type { PostSummary, RepoRef, SavePostInput } from "./types";

export const REPO_SETTINGS_KEY = "evermemory.admin.repo";

export type RepoSettings = {
	owner: string;
	repo: string;
	branch: string;
};

export type AdapterDeps = {
	tokenStore?: TokenStore;
	settings?: RepoSettings | null;
	fetchImpl?: typeof fetch;
};

function readRepoSettings(): RepoSettings | null {
	if (typeof localStorage === "undefined") return null;
	try {
		const raw = localStorage.getItem(REPO_SETTINGS_KEY);
		if (!raw) return null;
		const parsed = JSON.parse(raw) as Partial<RepoSettings>;
		if (!parsed.owner || !parsed.repo || !parsed.branch) return null;
		return { owner: parsed.owner, repo: parsed.repo, branch: parsed.branch };
	} catch {
		return null;
	}
}

type ClientContext = { client: GitHubClient; repo: RepoRef };

async function resolveContext(
	deps?: AdapterDeps,
): Promise<ClientContext | null> {
	const tokenStore = deps?.tokenStore ?? createTokenStore();
	const token = await tokenStore.get();
	const settings =
		deps?.settings !== undefined ? deps.settings : readRepoSettings();
	if (!token || !settings) return null;
	return {
		client: new GitHubClient({ token, fetchImpl: deps?.fetchImpl }),
		repo: settings,
	};
}

async function serverFetch<T>(path: string, init?: RequestInit): Promise<T> {
	const response = await fetch(path, init);
	return (await response.json()) as T;
}

export function toAdminPostSummary(post: PostSummary): AdminPostSummary {
	return {
		id: post.slug,
		slug: post.slug,
		title: post.title,
		author: post.author,
		category: post.category,
		tags: post.tags,
		published: post.published,
		updated: post.updated,
		draft: post.draft,
		description: post.description,
		password: "",
		passwordHint: post.passwordHint,
		comment: post.comment,
		image: post.image,
		pinned: post.pinned,
		filePath: post.filePath,
		syncState: null,
		words: post.words,
		lang: post.lang,
	};
}

/** List posts. Client mode reads GitHub directly; otherwise falls back to the server API. */
export async function loadPosts(
	deps?: AdapterDeps,
): Promise<AdminPostsResponse> {
	const ctx = await resolveContext(deps);
	if (!ctx) return serverFetch<AdminPostsResponse>("/api/admin/posts/");
	const repo = new ContentRepo({ client: ctx.client, repo: ctx.repo });
	const posts = await repo.listPosts();
	return {
		success: true,
		posts: posts.map(toAdminPostSummary),
		source: "github",
	};
}

export async function loadPostContent(
	slug: string,
	deps?: AdapterDeps,
): Promise<AdminPostContentResponse> {
	const ctx = await resolveContext(deps);
	if (!ctx) {
		return serverFetch<AdminPostContentResponse>(
			`/api/admin/post-content/?slug=${encodeURIComponent(slug)}`,
		);
	}
	try {
		const repo = new ContentRepo({ client: ctx.client, repo: ctx.repo });
		const post = await repo.getPost(slug);
		return {
			success: true,
			content: post.content,
			frontmatter: {
				title: post.frontmatter.title,
				author: post.frontmatter.author,
				category: post.frontmatter.category,
				tags: post.frontmatter.tags,
				published: post.frontmatter.published,
				updated: post.frontmatter.updated,
				draft: post.frontmatter.draft,
				description: post.frontmatter.description,
				image: post.frontmatter.image,
				pinned: post.frontmatter.pinned,
			},
		};
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return { success: false, message };
	}
}

function str(value: unknown, fallback = ""): string {
	return typeof value === "string" ? value : fallback;
}

export async function savePost(
	payload: Record<string, unknown>,
	deps?: AdapterDeps,
): Promise<AdminWriteResponse> {
	const ctx = await resolveContext(deps);
	if (!ctx) {
		return serverFetch<AdminWriteResponse>("/api/admin/save/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(payload),
		});
	}
	const slug = str(payload.slug);
	if (!slug) {
		return { success: false, message: "Missing post slug" };
	}
	const repo = new ContentRepo({ client: ctx.client, repo: ctx.repo });
	const originalSlug = str(payload.originalSlug);
	let filePath: string | undefined;
	if (originalSlug) {
		try {
			const existing = await repo.getPost(originalSlug);
			filePath = existing.filePath;
		} catch {
			filePath = undefined;
		}
	}
	const input: SavePostInput = {
		slug,
		filePath,
		frontmatter: {
			title: str(payload.title, slug),
			author: str(payload.author),
			category: str(payload.category),
			tags: Array.isArray(payload.tags) ? (payload.tags as string[]) : [],
			published: str(payload.published),
			updated: str(payload.updated),
			description: str(payload.description),
			image: str(payload.image),
			lang: str(payload.lang),
			licenseName: str(payload.licenseName),
			licenseUrl: str(payload.licenseUrl),
			sourceLink: str(payload.sourceLink),
			comment: payload.comment !== false,
			password: str(payload.password),
			passwordHint: str(payload.passwordHint),
			draft: payload.draft === true,
			pinned: payload.pinned === true,
		},
		content: str(payload.content),
		message: `update post ${slug} via admin`,
	};
	try {
		const result = await repo.savePost(input);
		return {
			success: true,
			local: false,
			remote: true,
			message: `已提交到 GitHub（${result.sha.slice(0, 7)}）`,
			filePath: result.path ?? `${slug}.md`,
		};
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return { success: false, remote: true, message };
	}
}

/* ── 配置（可视化表单 / html 文本） ── */

export type ConfigLoadResult =
	| {
			success: true;
			data: unknown;
			file: string;
			remote: boolean;
			hints?: Record<string, string>;
	  }
	| { success: false; message: string };

export type ConfigSaveResult = {
	success: boolean;
	message?: string;
	remote?: boolean;
	local?: boolean;
	file?: string;
};

export async function loadConfig(
	key: string,
	deps?: AdapterDeps,
): Promise<ConfigLoadResult> {
	const ctx = await resolveContext(deps);
	if (!ctx) {
		const path = `/api/admin/configs/${encodeURIComponent(key)}/`;
		return serverFetch<ConfigLoadResult>(path);
	}
	try {
		const repo = new ConfigRepo({
			client: ctx.client,
			repo: ctx.repo,
			fetchImpl: deps?.fetchImpl,
		});
		const item = getConfigItem(key);
		if (!item) {
			return { success: false, message: `未知配置项: ${key}` };
		}
		const data =
			item.kind === "html"
				? await repo.getConfigSource(key)
				: await repo.getConfig(key);
		return {
			success: true,
			data,
			file: item.file,
			remote: true,
			// 字段描述来自服务端注释解析；客户端模式暂不提供
			hints: {},
		};
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return { success: false, message };
	}
}

export async function saveConfig(
	key: string,
	value: unknown,
	deps?: AdapterDeps,
): Promise<ConfigSaveResult> {
	const ctx = await resolveContext(deps);
	if (!ctx) {
		const path = `/api/admin/configs/${encodeURIComponent(key)}/`;
		return serverFetch<ConfigSaveResult>(path, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ data: value }),
		});
	}
	try {
		const repo = new ConfigRepo({ client: ctx.client, repo: ctx.repo });
		const result = await repo.saveConfig(key, value);
		return {
			success: true,
			remote: true,
			message: `已提交到 GitHub（${result.sha.slice(0, 7)}）`,
			file: result.path,
		};
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return { success: false, remote: true, message };
	}
}

/* ── 友链（src/data/friends.json） ── */

const LINKS_PATH = "src/data/friends.json";

export type LinksLoadResult =
	| { success: true; links: Record<string, unknown>[]; writable: boolean }
	| { success: false; message: string };

export type LinksSaveResult = {
	success: boolean;
	message?: string;
	remote?: boolean;
	local?: boolean;
};

function validateLinks(
	links: unknown[],
): { ok: true } | { ok: false; message: string } {
	for (let i = 0; i < links.length; i++) {
		const raw = links[i];
		const at = `第 ${i + 1} 项`;
		if (typeof raw !== "object" || raw === null) {
			return { ok: false, message: `${at}不是对象` };
		}
		const record = raw as Record<string, unknown>;
		const title = typeof record.title === "string" ? record.title.trim() : "";
		if (!title) return { ok: false, message: `${at}缺少名称` };
		const siteurl =
			typeof record.siteurl === "string" ? record.siteurl.trim() : "";
		if (!/^https?:\/\/\S+$/.test(siteurl)) {
			return {
				ok: false,
				message: `${at}的站点地址不合法（需以 http(s):// 开头）`,
			};
		}
	}
	return { ok: true };
}

export async function loadLinks(deps?: AdapterDeps): Promise<LinksLoadResult> {
	const ctx = await resolveContext(deps);
	if (!ctx) return serverFetch<LinksLoadResult>("/api/admin/links/");
	try {
		const contents = new ContentsApi(ctx.client, ctx.repo);
		const links: Record<string, unknown>[] = [];
		try {
			const file = await contents.getFile(LINKS_PATH);
			const parsed = JSON.parse(file.content) as unknown;
			if (Array.isArray(parsed)) {
				links.push(...(parsed as Record<string, unknown>[]));
			}
		} catch (error) {
			if (!(error instanceof AdminError && error.code === "not_found")) {
				throw error;
			}
		}
		return { success: true, links, writable: true };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return { success: false, message };
	}
}

export async function saveLinks(
	links: unknown[],
	deps?: AdapterDeps,
): Promise<LinksSaveResult> {
	const ctx = await resolveContext(deps);
	if (!ctx) {
		return serverFetch<LinksSaveResult>("/api/admin/links/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ links }),
		});
	}
	const check = validateLinks(links);
	if (!check.ok)
		return { success: false, remote: true, message: check.message };
	try {
		const contents = new ContentsApi(ctx.client, ctx.repo);
		let sha: string | undefined;
		try {
			sha = (await contents.getFile(LINKS_PATH)).sha;
		} catch (error) {
			if (!(error instanceof AdminError && error.code === "not_found")) {
				throw error;
			}
		}
		const result = await contents.putFile({
			path: LINKS_PATH,
			content: `${JSON.stringify(links, null, "\t")}\n`,
			message: "update friend links via admin",
			sha,
		});
		return {
			success: true,
			remote: true,
			message: `已提交到 GitHub（${result.sha.slice(0, 7)}）`,
		};
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return { success: false, remote: true, message };
	}
}

/* ── 分类 / 标签 ── */

export type TaxonomyLoadResponse =
	| {
			success: true;
			entries: {
				name: string;
				kind: "category" | "tag";
				count: number;
				publishedCount: number;
				uncategorized?: boolean;
			}[];
			uncategorizedCount: number;
			uncategorizedPublishedCount: number;
	  }
	| { success: false; message: string };

export type TaxonomyMutationResponse = {
	success: boolean;
	message?: string;
	updated?: number;
	failed?: string[];
	code?: string;
};

export async function loadTaxonomy(
	deps?: AdapterDeps,
): Promise<TaxonomyLoadResponse> {
	const ctx = await resolveContext(deps);
	if (!ctx) return serverFetch<TaxonomyLoadResponse>("/api/admin/taxonomy/");
	try {
		const repo = new TaxonomyRepo({ client: ctx.client, repo: ctx.repo });
		const result = await repo.collect();
		return { success: true, ...result };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return { success: false, message };
	}
}

export async function mutateTaxonomy(
	body: { action: string; kind: string; name?: string; newName?: string },
	deps?: AdapterDeps,
): Promise<TaxonomyMutationResponse> {
	const ctx = await resolveContext(deps);
	if (!ctx)
		return serverFetch<TaxonomyMutationResponse>("/api/admin/taxonomy/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		});
	try {
		const repo = new TaxonomyRepo({ client: ctx.client, repo: ctx.repo });
		const result = await repo.mutate({
			action: body.action as "create" | "rename" | "delete",
			kind: body.kind as "category" | "tag",
			name: body.name ?? "",
			newName: body.newName,
		});
		return { success: true, ...result };
	} catch (error) {
		if (error instanceof AdminError) {
			return {
				success: false,
				message: error.message,
				code:
					error.code === "not_found"
						? "NOT_FOUND"
						: error.code === "conflict"
							? "CONFLICT"
							: undefined,
			};
		}
		const message = error instanceof Error ? error.message : String(error);
		return { success: false, message };
	}
}

/* ── 媒体库（图床） ── */

export type MediaItemDTO = {
	path: string;
	name: string;
	size: number;
	mtime: number;
	root: string;
	usedBy: string[];
	width: number | null;
	height: number | null;
};

export type MediaListResponse = {
	success: true;
	items: MediaItemDTO[];
	total: number;
	unusedCount: number;
	totalBytes: number;
	roots: Record<string, string>;
	writable: boolean;
};

export type MediaListParams = {
	root?: string;
	search?: string;
	sort?: string;
	dir?: string;
	unused?: boolean;
};

function mediaListParamsToQuery(params: MediaListParams): string {
	const query = new URLSearchParams();
	query.set("root", params.root ?? "all");
	if (params.search) query.set("search", params.search);
	query.set("sort", params.sort ?? "mtime");
	if (params.dir) query.set("dir", params.dir);
	if (params.unused) query.set("unused", "1");
	return query.toString();
}

export async function loadMedia(
	params: MediaListParams = {},
	deps?: AdapterDeps,
): Promise<MediaListResponse | { success: false; message: string }> {
	const ctx = await resolveContext(deps);
	if (!ctx) {
		return serverFetch<MediaListResponse>(
			`/api/admin/media/?${mediaListParamsToQuery(params)}`,
		);
	}
	try {
		const repo = new MediaRepo({ client: ctx.client, repo: ctx.repo });
		const result = await repo.list({
			root: (params.root ?? "all") as "all" | MediaRoot,
			search: params.search,
			sort: (params.sort ?? "mtime") as "mtime" | "name" | "size",
			unusedOnly: params.unused === true,
		});
		return {
			success: true,
			items: result.items,
			total: result.total,
			unusedCount: result.unusedCount,
			totalBytes: result.totalBytes,
			roots: {
				posts: "src/content/posts/images",
				public: "public",
				assets: "src/assets",
			},
			writable: result.writable,
		};
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return { success: false, message };
	}
}

export async function uploadMedia(
	input: { root?: string; name: string; data: string },
	deps?: AdapterDeps,
): Promise<
	| { success: true; item: { path: string; name: string; root: string } }
	| { success: false; message: string }
> {
	const ctx = await resolveContext(deps);
	if (!ctx) {
		return serverFetch("/api/admin/media/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ action: "upload", ...input }),
		});
	}
	try {
		const repo = new MediaRepo({ client: ctx.client, repo: ctx.repo });
		return repo.upload({
			root: (input.root ?? "posts") as MediaRoot,
			name: input.name,
			data: input.data,
		});
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return { success: false, message };
	}
}

export async function renameMedia(
	input: { root: string; from: string; to: string },
	deps?: AdapterDeps,
): Promise<
	| { success: true; item: { path: string; name: string; root: string } }
	| { success: false; message: string }
> {
	const ctx = await resolveContext(deps);
	if (!ctx) {
		return serverFetch("/api/admin/media/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ action: "rename", ...input }),
		});
	}
	try {
		const repo = new MediaRepo({ client: ctx.client, repo: ctx.repo });
		return repo.rename({
			root: input.root as MediaRoot,
			from: input.from,
			to: input.to,
		});
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return { success: false, message };
	}
}

export async function deleteMedia(
	path: string,
	deps?: AdapterDeps,
): Promise<{ success: boolean; message?: string }> {
	const ctx = await resolveContext(deps);
	if (!ctx) {
		return serverFetch<{ success: boolean; message?: string }>(
			"/api/admin/media/",
			{
				method: "DELETE",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ path }),
			},
		);
	}
	try {
		const repo = new MediaRepo({ client: ctx.client, repo: ctx.repo });
		return repo.delete(path);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return { success: false, message };
	}
}

/* ── 云端草稿（客户端模式落 localStorage，键随 slug 分槽） ── */

export type CloudDraftRecord = Record<string, unknown>;

function draftStorageKey(slug: string): string {
	return `evermemory.admin.draft:${slug}`;
}

export async function loadCloudDraft(
	slug: string,
	deps?: AdapterDeps,
): Promise<
	{ success: true; draft: unknown | null } | { success: false; message: string }
> {
	const ctx = await resolveContext(deps);
	if (!ctx) {
		return serverFetch<{ success: true; draft: unknown | null }>(
			`/api/admin/draft/?slug=${encodeURIComponent(slug)}`,
		);
	}
	try {
		if (typeof localStorage === "undefined") {
			return { success: true, draft: null };
		}
		const raw = localStorage.getItem(draftStorageKey(slug));
		return { success: true, draft: raw ? (JSON.parse(raw) as unknown) : null };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return { success: false, message };
	}
}

export async function saveCloudDraft(
	draft: CloudDraftRecord,
	deps?: AdapterDeps,
): Promise<
	{ success: true; savedAt: number } | { success: false; message: string }
> {
	const ctx = await resolveContext(deps);
	if (!ctx) {
		return serverFetch<{ success: true; savedAt: number }>(
			"/api/admin/draft/",
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(draft),
			},
		);
	}
	try {
		if (typeof localStorage === "undefined") {
			return { success: false, message: "localStorage 不可用" };
		}
		const slug = typeof draft.slug === "string" ? draft.slug : "";
		const previousRaw = localStorage.getItem(draftStorageKey(slug));
		const previous = previousRaw
			? (JSON.parse(previousRaw) as Record<string, unknown>)
			: null;
		const record = {
			...draft,
			device:
				typeof previous?.device === "string" && previous.device
					? previous.device
					: "admin-client",
			savedAt: Date.now(),
		};
		localStorage.setItem(draftStorageKey(slug), JSON.stringify(record));
		return { success: true, savedAt: record.savedAt };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return { success: false, message };
	}
}

export async function deleteCloudDraft(
	slug: string,
	deps?: AdapterDeps,
): Promise<{ success: boolean; message?: string }> {
	const ctx = await resolveContext(deps);
	if (!ctx) {
		return serverFetch<{ success: boolean; message?: string }>(
			`/api/admin/draft/?slug=${encodeURIComponent(slug)}`,
			{ method: "DELETE" },
		);
	}
	try {
		if (typeof localStorage !== "undefined") {
			localStorage.removeItem(draftStorageKey(slug));
		}
		return { success: true };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return { success: false, message };
	}
}

/* ── 导出包（正文 + 引用资源，打包在浏览器端完成） ── */

export type ExportBundleResult =
	| {
			success: true;
			manifest: {
				version: 2;
				exportedAt: string;
				postCount: number;
				assetCount: number;
				assetMap: Record<string, string>;
			};
			posts: { slug: string; filePath: string; content: string }[];
			assets: { path: string; source: string; data: string; bytes: number }[];
	  }
	| { success: false; message: string };

const ASSET_EXT_RE =
	/[\w./-]+\.(?:avif|webp|png|jpe?g|gif|svg|bmp|ico|mp4|webm|pdf)/gi;

export async function loadExportBundle(
	deps?: AdapterDeps,
): Promise<ExportBundleResult> {
	const ctx = await resolveContext(deps);
	if (!ctx) {
		return serverFetch<ExportBundleResult>("/api/admin/export-bundle/");
	}
	try {
		const contents = new ContentsApi(ctx.client, ctx.repo);
		const postFiles = await walkTextFiles(contents, "src/content/posts");
		const posts: { slug: string; filePath: string; content: string }[] = [];
		const assetSources = new Set<string>();
		for (const file of postFiles) {
			posts.push({
				slug: slugFromFilePath(file.path),
				filePath: file.path,
				content: file.content,
			});
			for (const match of file.content.matchAll(ASSET_EXT_RE)) {
				const ref = match[0];
				if (ref.startsWith("public/") || ref.startsWith("src/")) {
					assetSources.add(ref.replace(/^\//, ""));
				} else {
					assetSources.add(`src/content/posts/images/${ref.split("/").pop()}`);
				}
			}
		}
		const assets: {
			path: string;
			source: string;
			data: string;
			bytes: number;
		}[] = [];
		const assetMap: Record<string, string> = {};
		let index = 0;
		for (const source of assetSources) {
			try {
				const encoded = await contents.getEncoded(source);
				index++;
				const pkgPath = `assets/${index}-${source.split("/").pop()}`;
				assetMap[source] = pkgPath;
				assets.push({
					path: pkgPath,
					source,
					data: encoded.base64,
					bytes: encoded.size,
				});
			} catch (error) {
				if (!(error instanceof AdminError && error.code === "not_found")) {
					throw error;
				}
			}
		}
		return {
			success: true,
			manifest: {
				version: 2,
				exportedAt: new Date().toISOString(),
				postCount: posts.length,
				assetCount: assets.length,
				assetMap,
			},
			posts,
			assets,
		};
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return { success: false, message };
	}
}

async function walkTextFiles(
	contents: ContentsApi,
	dir: string,
): Promise<{ path: string; content: string }[]> {
	const out: { path: string; content: string }[] = [];
	const walk = async (current: string): Promise<void> => {
		for (const entry of await contents.listDir(current)) {
			if (entry.type === "dir") await walk(entry.path);
			else if (/\.mdx?$/i.test(entry.path)) {
				const file = await contents.getFile(entry.path);
				out.push({ path: file.path, content: file.content });
			}
		}
	};
	await walk(dir);
	return out;
}

function slugFromFilePath(filePath: string): string {
	const file = filePath.split("/").pop() ?? filePath;
	return file.replace(/\.mdx?$/i, "");
}
