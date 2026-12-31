import { AdminError } from "../errors";
import type { GitHubClient } from "../github/client";
import { commitFiles } from "../github/commits";
import { ContentsApi } from "../github/contents";
import type { RepoRef } from "../types";

const ROOTS = {
	posts: "src/content/posts/images",
	public: "public",
	assets: "src/assets",
} as const;

type RootKey = keyof typeof ROOTS;

const ALLOWED_EXT = new Set([
	".avif",
	".webp",
	".png",
	".jpg",
	".jpeg",
	".gif",
	".svg",
	".ico",
]);

export type MediaRoot = RootKey;

export type MediaItem = {
	path: string;
	name: string;
	size: number;
	mtime: number;
	root: MediaRoot;
	usedBy: string[];
	width: number | null;
	height: number | null;
};

export type MediaListOptions = {
	root?: "all" | MediaRoot;
	search?: string;
	sort?: "mtime" | "name" | "size";
	dir?: string;
	unusedOnly?: boolean;
};

export type MediaListResult = {
	items: MediaItem[];
	total: number;
	unusedCount: number;
	totalBytes: number;
	writable: boolean;
};

function isRootKey(value: string): value is RootKey {
	return value === "posts" || value === "public" || value === "assets";
}

function extOf(name: string): string {
	const dot = name.lastIndexOf(".");
	return dot < 0 ? "" : name.slice(dot).toLowerCase();
}

function resolveInRoot(root: RootKey, name: string): string | null {
	const clean = name
		.replace(/\\/g, "/")
		.split("/")
		.filter((s) => s && s !== "." && s !== "..")
		.join("/");
	if (!clean) return null;
	if (!ALLOWED_EXT.has(extOf(clean))) return null;
	return `${ROOTS[root]}/${clean}`;
}

/**
 * Lists images under a root. Uses the Contents API directory listing, so
 * binary files never need to be downloaded; image dimensions are not parsed
 * client-side and stay null.
 */
export class MediaRepo {
	private readonly client: GitHubClient;
	private readonly contents: ContentsApi;
	private readonly repo: RepoRef;

	constructor(options: { client: GitHubClient; repo: RepoRef }) {
		this.client = options.client;
		this.contents = new ContentsApi(options.client, options.repo);
		this.repo = options.repo;
	}

	private async walkDir(
		dirRel: string,
		recursive: boolean,
	): Promise<{ path: string; name: string; sha: string; size: number }[]> {
		const out: {
			path: string;
			name: string;
			sha: string;
			size: number;
		}[] = [];
		const walk = async (dir: string): Promise<void> => {
			let entries;
			try {
				entries = await this.contents.listDir(dir);
			} catch (error) {
				if (error instanceof AdminError && error.code === "not_found") return;
				throw error;
			}
			for (const entry of entries) {
				if (entry.type === "dir") {
					if (recursive) await walk(entry.path);
					continue;
				}
				if (!ALLOWED_EXT.has(extOf(entry.name))) continue;
				out.push({
					path: entry.path,
					name: entry.name,
					sha: entry.sha,
					size: entry.size,
				});
			}
		};
		await walk(dirRel);
		return out;
	}

	/** filename -> post titles, from post bodies and cover images. */
	private async buildUsageMap(): Promise<Map<string, string[]>> {
		const usage = new Map<string, string[]>();
		const walk = async (dir: string): Promise<void> => {
			for (const entry of await this.contents.listDir(dir)) {
				if (entry.type === "dir") {
					await walk(entry.path);
					continue;
				}
				if (!/\.mdx?$/i.test(entry.path)) continue;
				const file = await this.contents.getFile(entry.path);
				const fm = file.content.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? "";
				const image = fm.match(/^image:\s*(.*)$/m)?.[1] ?? "";
				const rawTitle = fm.match(/^title:\s*(.*)$/m)?.[1] ?? "";
				const title = rawTitle.replace(/^["']|["']$/g, "") || entry.name;
				const haystack = `${file.content.replace(fm, "")}\n${image}`;
				for (const match of haystack.matchAll(
					/[\w.-]+\.(?:avif|webp|png|jpe?g|gif|svg)/gi,
				)) {
					const name = match[0];
					const list = usage.get(name) ?? [];
					if (!list.includes(title)) list.push(title);
					usage.set(name, list);
				}
			}
		};
		try {
			await walk("src/content/posts");
		} catch {
			// No posts directory yet: every image counts as unused.
		}
		return usage;
	}

	async list(options: MediaListOptions = {}): Promise<MediaListResult> {
		const rootParam = options.root ?? "all";
		const keys: RootKey[] =
			rootParam === "all"
				? (Object.keys(ROOTS) as RootKey[])
				: isRootKey(rootParam)
					? [rootParam]
					: [];
		const usage = await this.buildUsageMap();
		const listRoot = (k: RootKey) =>
			this.walkDir(ROOTS[k], k === "assets").then((entries) =>
				entries.map((entry) => ({
					path: entry.path,
					name: entry.name,
					size: entry.size,
					mtime: 0,
					root: k,
					usedBy: usage.get(entry.name) ?? [],
					width: null,
					height: null,
				})),
			);
		let items = (await Promise.all(keys.map(listRoot))).flat();
		const allItems = [...items];

		const search = (options.search ?? "").trim().toLowerCase();
		if (search) {
			items = items.filter((i) => i.name.toLowerCase().includes(search));
		}
		if (options.unusedOnly) {
			items = items.filter((i) => i.usedBy.length === 0);
		}
		const sort = options.sort ?? "mtime";
		if (sort === "name") items.sort((a, b) => a.name.localeCompare(b.name));
		else if (sort === "size") items.sort((a, b) => b.size - a.size);
		else
			items.sort((a, b) => b.mtime - a.mtime || a.name.localeCompare(b.name));

		const unusedCount = allItems.filter((i) => i.usedBy.length === 0).length;
		const totalBytes = allItems.reduce((sum, i) => sum + i.size, 0);
		return {
			items,
			total: allItems.length,
			unusedCount,
			totalBytes,
			writable: true,
		};
	}

	async upload(input: {
		root?: MediaRoot;
		name: string;
		/** base64-encoded bytes (no data: prefix) */
		data: string;
	}): Promise<
		| { success: true; item: { path: string; name: string; root: MediaRoot } }
		| { success: false; message: string }
	> {
		const root = input.root ?? "posts";
		if (!isRootKey(root)) {
			return { success: false, message: "未知目录" };
		}
		const target = resolveInRoot(root, input.name);
		if (!target) return { success: false, message: "文件名或类型不允许" };
		const base64 = input.data.replace(/^data:[^;]+;base64,/, "");
		if (!base64) return { success: false, message: "缺少文件内容" };
		const bytes = Math.floor((base64.length * 3) / 4);
		if (bytes > 5 * 1024 * 1024) {
			return { success: false, message: "文件过大（上限 5MB）" };
		}
		try {
			await this.contents.getMeta(target);
			return { success: false, message: "同名文件已存在" };
		} catch (error) {
			if (!(error instanceof AdminError && error.code === "not_found"))
				throw error;
		}
		await this.client.requestJson(
			"PUT",
			`/repos/${this.repo.owner}/${this.repo.repo}/contents/${target.split("/").map(encodeURIComponent).join("/")}`,
			{
				message: `upload media ${input.name} via admin`,
				content: base64,
				branch: this.repo.branch,
			},
		);
		return {
			success: true,
			item: { path: target, name: input.name, root },
		};
	}

	async rename(input: {
		root: MediaRoot;
		from: string;
		to: string;
	}): Promise<
		| { success: true; item: { path: string; name: string; root: MediaRoot } }
		| { success: false; message: string }
	> {
		const from = resolveInRoot(input.root, input.from);
		const to = resolveInRoot(input.root, input.to);
		if (!from || !to) return { success: false, message: "文件名或类型不允许" };
		let fromSha: string;
		try {
			fromSha = (await this.contents.getMeta(from)).sha;
		} catch (error) {
			if (error instanceof AdminError && error.code === "not_found") {
				return { success: false, message: "原文件不存在" };
			}
			throw error;
		}
		try {
			await this.contents.getMeta(to);
			return { success: false, message: "目标名已存在" };
		} catch (error) {
			if (!(error instanceof AdminError && error.code === "not_found"))
				throw error;
		}
		await commitFiles(this.client, this.repo, "rename media via admin", [
			{ path: to, blobSha: fromSha },
			{ path: from, delete: true },
		]);
		return {
			success: true,
			item: { path: to, name: input.to, root: input.root },
		};
	}

	async delete(path: string): Promise<{ success: boolean; message?: string }> {
		const raw = path.replace(/\\/g, "/");
		const match = (Object.entries(ROOTS) as Array<[RootKey, string]>).find(
			([, dir]) => raw.startsWith(`${dir}/`),
		);
		if (!match) return { success: false, message: "路径不在允许的目录内" };
		const [rootKey, dir] = match;
		const name = raw.slice(dir.length + 1);
		const target = resolveInRoot(rootKey, name);
		if (!target || target !== raw) {
			return { success: false, message: "路径不合法" };
		}
		let sha: string;
		try {
			sha = (await this.contents.getMeta(target)).sha;
		} catch (error) {
			if (error instanceof AdminError && error.code === "not_found") {
				return { success: false, message: "文件不存在" };
			}
			throw error;
		}
		await this.contents.deleteFile(target, "delete media via admin", sha);
		return { success: true };
	}
}

export function createMediaRepo(options: {
	client: GitHubClient;
	repo: RepoRef;
}): MediaRepo {
	return new MediaRepo(options);
}
