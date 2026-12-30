/**
 * 后台运行时文章读取。
 *
 * 独立后台不再引入 Astro 内容集合（admin/src/content.config.ts），因此后台的
 * 文章列表、详情、媒体引用、分类聚合、导出与同步都从这里取数据：
 *   - 本地/自托管：直接扫描 `src/content/posts/` 下的 .md / .mdx 文件；
 *   - 只读部署（Vercel / Workers）：通过存储提供方（GitHub）读取，带短缓存。
 *
 * 读的是磁盘/远端的最新文件，不依赖站点构建，也不依赖开发服务器的模块缓存。
 */

import fs from "node:fs";
import path from "node:path";
import { slugFromPath } from "@/utils/post-slug";
import { getStorageProvider } from "@/utils/providers/registry";

export interface RuntimePostData {
	title: string;
	author: string;
	category: string;
	tags: string[];
	published: Date | null;
	updated: Date | null;
	draft: boolean;
	description: string;
	image: string;
	pinned: boolean;
	lang: string;
	licenseName: string;
	licenseUrl: string;
	sourceLink: string;
	comment: boolean;
	password: string;
	passwordHint: string;
}

export interface RuntimePost {
	id: string;
	slug: string;
	/** 仓库相对路径，如 `src/content/posts/guide/index.md` */
	filePath: string;
	raw: string;
	body: string;
	data: RuntimePostData;
}

export type PostContentSource = "local" | "github";

const POSTS_DIR = "src/content/posts";
const REMOTE_CACHE_TTL_MS = 60_000;

function unquote(value: string): string {
	const trimmed = value.trim();
	if (trimmed.length >= 2) {
		const first = trimmed[0];
		const last = trimmed[trimmed.length - 1];
		if ((first === '"' || first === "'") && last === first) {
			const inner = trimmed.slice(1, -1);
			return first === '"'
				? inner
						.replace(/\\"/g, '"')
						.replace(/\\n/g, "\n")
						.replace(/\\\\/g, "\\")
				: inner.replace(/''/g, "'");
		}
	}
	return trimmed;
}

function parseDate(value: string | undefined): Date | null {
	if (!value) return null;
	const date = new Date(unquote(value));
	return Number.isNaN(date.getTime()) ? null : date;
}

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
	if (value === undefined) return fallback;
	const normalized = unquote(value).toLowerCase();
	if (normalized === "true" || normalized === "yes") return true;
	if (normalized === "false" || normalized === "no") return false;
	return fallback;
}

function parseTags(raw: string, lines: string[], index: number): string[] {
	const inline = raw.trim().match(/^\[(.*)\]$/);
	if (inline) {
		return inline[1]
			.split(",")
			.map((item) => unquote(item))
			.filter(Boolean);
	}
	// 块式列表：tags:\n  - a\n  - b
	const tags: string[] = [];
	for (let i = index + 1; i < lines.length; i++) {
		const item = lines[i].match(/^\s*-\s*(.+)$/);
		if (!item) break;
		const tag = unquote(item[1]);
		if (tag) tags.push(tag);
	}
	return tags;
}

/**
 * 解析文章 frontmatter。只覆盖本项目使用的 YAML 子集：
 * 标量、行内数组、块式列表、引号字符串；其余内容保持字符串原样。
 */
export function parsePostFrontmatter(raw: string): {
	scalars: Record<string, string>;
	tags: string[];
	body: string;
} {
	const normalized = raw.replace(/^\uFEFF/, "");
	const matched = normalized.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
	if (!matched) {
		return { scalars: {}, tags: [], body: normalized };
	}
	const lines = matched[1].split(/\r?\n/);
	const scalars: Record<string, string> = {};
	let tags: string[] = [];

	for (let i = 0; i < lines.length; i++) {
		const pair = lines[i].match(/^([A-Za-z_][A-Za-z0-9_]*):\s*(.*)$/);
		if (!pair) continue;
		const [, key, value] = pair;
		if (key === "tags") {
			tags = parseTags(value, lines, i);
			continue;
		}
		const trimmed = value.trim();
		// 块标量（| / >）：把后续缩进行拼成一段文本
		if (trimmed === "|" || trimmed === ">") {
			const block: string[] = [];
			let j = i + 1;
			while (j < lines.length && (/^\s+/.test(lines[j]) || !lines[j].trim())) {
				block.push(lines[j].replace(/^\s+/, ""));
				j++;
			}
			scalars[key] =
				trimmed === "|" ? block.join("\n").trimEnd() : block.join(" ").trim();
			i = j - 1;
			continue;
		}
		scalars[key] = trimmed;
	}

	return {
		scalars,
		tags,
		body: normalized.slice(matched[0].length),
	};
}

export function parseRuntimePost(raw: string, filePath: string): RuntimePost {
	const { scalars, tags, body } = parsePostFrontmatter(raw);
	const slug = slugFromPath(filePath);
	const data: RuntimePostData = {
		title: unquote(scalars.title ?? "") || slug,
		author: unquote(scalars.author ?? ""),
		category: unquote(scalars.category ?? ""),
		tags,
		published: parseDate(scalars.published),
		updated: parseDate(scalars.updated),
		draft: parseBoolean(scalars.draft, false),
		description: unquote(scalars.description ?? ""),
		image: unquote(scalars.image ?? ""),
		pinned: parseBoolean(scalars.pinned, false),
		lang: unquote(scalars.lang ?? ""),
		licenseName: unquote(scalars.licenseName ?? ""),
		licenseUrl: unquote(scalars.licenseUrl ?? ""),
		sourceLink: unquote(scalars.sourceLink ?? ""),
		comment: parseBoolean(scalars.comment, true),
		password: unquote(scalars.password ?? ""),
		passwordHint: unquote(scalars.passwordHint ?? ""),
	};
	return {
		id: slug,
		slug,
		filePath: filePath.replace(/\\/g, "/"),
		raw,
		body,
		data,
	};
}

function postsRoot(): string {
	return path.resolve(process.cwd(), POSTS_DIR);
}

/** 本地源码树是否存在：存在说明可以读盘，否则是只读部署，需要回源存储 */
export function hasLocalPostTree(): boolean {
	try {
		return fs.existsSync(postsRoot());
	} catch {
		return false;
	}
}

export function getPostContentSource(): PostContentSource {
	return hasLocalPostTree() ? "local" : "github";
}

function walkLocalPostFiles(dir: string, out: string[]): void {
	let entries: fs.Dirent[];
	try {
		entries = fs.readdirSync(dir, { withFileTypes: true });
	} catch {
		return;
	}
	for (const entry of entries) {
		const abs = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			walkLocalPostFiles(abs, out);
		} else if (/\.mdx?$/i.test(entry.name)) {
			out.push(path.relative(process.cwd(), abs).split(path.sep).join("/"));
		}
	}
}

/** 读取本地源码树中的全部文章（不走内容集合缓存，始终反映磁盘最新状态） */
export function listLocalPosts(): RuntimePost[] {
	const files: string[] = [];
	walkLocalPostFiles(postsRoot(), files);
	const posts: RuntimePost[] = [];
	for (const filePath of files.sort()) {
		try {
			const raw = fs.readFileSync(
				path.resolve(process.cwd(), filePath),
				"utf-8",
			);
			posts.push(parseRuntimePost(raw, filePath));
		} catch {
			// 单个文件读不到不影响其它文章
		}
	}
	return posts;
}

let remoteCache: { at: number; posts: RuntimePost[] } | null = null;
let remoteInflight: Promise<RuntimePost[]> | null = null;

async function fetchRemotePosts(): Promise<RuntimePost[]> {
	const storage = getStorageProvider();
	if (!storage.isConfigured() || !storage.listMarkdownPaths) return [];
	const paths = await storage.listMarkdownPaths(POSTS_DIR);
	const posts: RuntimePost[] = [];
	// 控制并发：一次拉几十篇正文时不要把 GitHub 限流打满
	const concurrency = 6;
	let cursor = 0;
	const workers = Array.from(
		{ length: Math.min(concurrency, paths.length) },
		async () => {
			while (cursor < paths.length) {
				const filePath = paths[cursor++];
				const read = await storage.readFile(filePath);
				if (!read.ok) continue;
				posts.push(parseRuntimePost(read.content, filePath));
			}
		},
	);
	await Promise.all(workers);
	return posts.sort((a, b) => a.filePath.localeCompare(b.filePath));
}

async function listRemotePosts(): Promise<RuntimePost[]> {
	if (remoteCache && Date.now() - remoteCache.at < REMOTE_CACHE_TTL_MS) {
		return remoteCache.posts;
	}
	if (!remoteInflight) {
		remoteInflight = fetchRemotePosts()
			.then((posts) => {
				remoteCache = { at: Date.now(), posts };
				return posts;
			})
			.finally(() => {
				remoteInflight = null;
			});
	}
	return remoteInflight;
}

/** 清空远端文章缓存（写入文章/同步后可调用，下一次读取立即回源） */
export function invalidateRuntimePostsCache(): void {
	remoteCache = null;
}

/** 读取全部文章：本地有源码树就读盘，否则回源存储提供方 */
export async function listRuntimePosts(): Promise<RuntimePost[]> {
	if (hasLocalPostTree()) return listLocalPosts();
	return listRemotePosts();
}

/** 按 slug 读取单篇文章；找不到返回 null */
export async function findRuntimePost(
	slug: string,
): Promise<RuntimePost | null> {
	const posts = await listRuntimePosts();
	return posts.find((post) => post.slug === slug) ?? null;
}
