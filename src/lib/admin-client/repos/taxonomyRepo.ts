import { AdminError } from "../errors";
import type { GitHubClient } from "../github/client";
import { commitFiles } from "../github/commits";
import { ContentsApi } from "../github/contents";
import type { RepoRef } from "../types";

export type TaxonomyKind = "category" | "tag";

export type TaxonomyRegistry = { categories: string[]; tags: string[] };

export type TaxonomyEntry = {
	name: string;
	kind: TaxonomyKind;
	count: number;
	publishedCount: number;
	uncategorized?: boolean;
};

export type TaxonomyLoadResult = {
	entries: TaxonomyEntry[];
	uncategorizedCount: number;
	uncategorizedPublishedCount: number;
};

export type TaxonomyMutationInput = {
	action: "create" | "rename" | "delete";
	kind: TaxonomyKind;
	name: string;
	newName?: string;
};

export type TaxonomyMutationResult = {
	message: string;
	updated?: number;
	failed?: string[];
};

const REGISTRY_PATH = "src/content/taxonomy.json";

/** Explicit registry for empty categories/tags not yet referenced by posts. */
async function readRegistry(contents: ContentsApi): Promise<TaxonomyRegistry> {
	try {
		const file = await contents.getFile(REGISTRY_PATH);
		const data = JSON.parse(file.content) as Partial<TaxonomyRegistry>;
		return {
			categories: Array.isArray(data.categories) ? data.categories : [],
			tags: Array.isArray(data.tags) ? data.tags : [],
		};
	} catch (error) {
		if (error instanceof AdminError && error.code === "not_found") {
			return { categories: [], tags: [] };
		}
		throw error;
	}
}

function normalizeName(name: unknown): string | null {
	if (typeof name !== "string") return null;
	const trimmed = name.trim();
	if (!trimmed) return null;
	if (/[\r\n]/.test(trimmed)) return null;
	return trimmed;
}

function yamlQuote(value: string): string {
	if (/[:#{}[\],&*?|<>=!%@`"']/.test(value) || /^\s|\s$/.test(value)) {
		return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
	}
	return value;
}

/**
 * Rewrite category/tags in one post's frontmatter (inline `tags: [a, b]` only).
 * Mirrors the server-side rewriteFrontmatter in src/utils/taxonomy.ts.
 */
function rewriteFrontmatter(
	content: string,
	kind: TaxonomyKind,
	from: string,
	to: string | null,
): string | null {
	const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
	if (!match) return null;
	const fmRaw = match[1];
	const lines = fmRaw.split(/\r?\n/);
	let changed = false;

	if (kind === "category") {
		for (let i = 0; i < lines.length; i++) {
			const m = lines[i].match(/^(\s*category\s*:\s*)(.*)$/);
			if (!m) continue;
			const current = m[2].trim().replace(/^["']|["']$/g, "");
			if (current !== from) continue;
			lines[i] = to === null ? `${m[1]}""` : `${m[1]}${yamlQuote(to)}`;
			changed = true;
			break;
		}
	} else {
		for (let i = 0; i < lines.length; i++) {
			const m = lines[i].match(/^(\s*tags\s*:\s*)(.*)$/);
			if (!m) continue;
			const rest = m[2].trim();
			if (!rest.startsWith("[")) break;
			const inner = rest.replace(/^\[/, "").replace(/\]$/, "");
			const items = inner
				.split(",")
				.map((s) => s.trim().replace(/^["']|["']$/g, ""))
				.filter(Boolean);
			const next = items
				.map((tag) => (tag === from ? to : tag))
				.filter((tag): tag is string => tag !== null && tag !== "");
			const deduped = [...new Set(next)];
			if (
				deduped.length === items.length &&
				items.every((t, idx) => t === deduped[idx])
			) {
				break;
			}
			lines[i] = `${m[1]}[${deduped.map(yamlQuote).join(", ")}]`;
			changed = true;
			break;
		}
	}

	if (!changed) return null;
	return content.replace(
		/^---\r?\n[\s\S]*?\r?\n---/,
		`---\n${lines.join("\n")}\n---`,
	);
}

export class TaxonomyRepo {
	private readonly client: GitHubClient;
	private readonly contents: ContentsApi;
	private readonly repo: RepoRef;
	private readonly postsDir: string;

	constructor(options: {
		client: GitHubClient;
		repo: RepoRef;
		postsDir?: string;
	}) {
		this.client = options.client;
		this.contents = new ContentsApi(options.client, options.repo);
		this.repo = options.repo;
		this.postsDir = options.postsDir ?? "src/content/posts";
	}

	/** Union of post references and the explicit registry, with usage counts. */
	async collect(): Promise<TaxonomyLoadResult> {
		const [registry, files] = await Promise.all([
			readRegistry(this.contents),
			this.listPostFiles(),
		]);
		const catMap = new Map<string, { total: number; published: number }>();
		const tagMap = new Map<string, { total: number; published: number }>();
		let uncategorizedCount = 0;
		let uncategorizedPublishedCount = 0;

		for (const file of files) {
			const match = file.content.match(
				/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/,
			);
			const fm = match ? match[1] : "";
			const category =
				fm
					.match(/^category:\s*(.*)$/m)?.[1]
					?.trim()
					.replace(/^["']|["']$/g, "") ?? "";
			const tagsLine = fm.match(/^tags:\s*\[(.*)\]\s*$/m)?.[1] ?? "";
			const tags = tagsLine
				.split(",")
				.map((t) => t.trim().replace(/^["']|["']$/g, ""))
				.filter(Boolean);
			const draft = /^draft:\s*true\b/m.test(fm);
			const published = !draft;

			if (category.trim()) {
				const stat = catMap.get(category) ?? { total: 0, published: 0 };
				stat.total++;
				if (published) stat.published++;
				catMap.set(category, stat);
			} else {
				uncategorizedCount++;
				if (published) uncategorizedPublishedCount++;
			}
			for (const tag of tags) {
				const stat = tagMap.get(tag) ?? { total: 0, published: 0 };
				stat.total++;
				if (published) stat.published++;
				tagMap.set(tag, stat);
			}
		}

		const entries: TaxonomyEntry[] = [];
		for (const [name, stat] of catMap) {
			entries.push({
				name,
				kind: "category",
				count: stat.total,
				publishedCount: stat.published,
			});
		}
		for (const name of registry.categories) {
			if (!catMap.has(name)) {
				entries.push({
					name,
					kind: "category",
					count: 0,
					publishedCount: 0,
					uncategorized: true,
				});
			}
		}
		for (const [name, stat] of tagMap) {
			entries.push({
				name,
				kind: "tag",
				count: stat.total,
				publishedCount: stat.published,
			});
		}
		for (const name of registry.tags) {
			if (!tagMap.has(name)) {
				entries.push({
					name,
					kind: "tag",
					count: 0,
					publishedCount: 0,
					uncategorized: true,
				});
			}
		}
		return { entries, uncategorizedCount, uncategorizedPublishedCount };
	}

	private async listPostFiles(): Promise<
		{ path: string; sha: string; content: string }[]
	> {
		const files: { path: string; sha: string; content: string }[] = [];
		const walk = async (dir: string): Promise<void> => {
			for (const entry of await this.contents.listDir(dir)) {
				if (entry.type === "dir") await walk(entry.path);
				else if (/\.mdx?$/i.test(entry.path)) {
					const file = await this.contents.getFile(entry.path);
					files.push({ path: file.path, sha: file.sha, content: file.content });
				}
			}
		};
		await walk(this.postsDir);
		return files;
	}

	private async saveRegistry(
		registry: TaxonomyRegistry,
		changes: { path: string; content: string; sha?: string }[],
		message: string,
	): Promise<void> {
		const registryContent = `${JSON.stringify(registry, null, "\t")}\n`;
		const files = changes.map((change) => ({
			path: change.path,
			content: change.content,
		}));
		files.push({ path: REGISTRY_PATH, content: registryContent });
		await commitFiles(this.client, this.repo, message, files);
	}

	async mutate(input: TaxonomyMutationInput): Promise<TaxonomyMutationResult> {
		const { action, kind } = input;
		const registry = await readRegistry(this.contents);
		const listKey = kind === "category" ? "categories" : "tags";
		const list = registry[listKey];
		const kindLabel = kind === "category" ? "分类" : "标签";

		if (action === "create") {
			const name = normalizeName(input.name);
			if (!name) throw new AdminError("名称不能为空", "validation");
			const { entries } = await this.collect();
			if (entries.some((e) => e.kind === kind && e.name === name)) {
				throw new AdminError("同名项已存在", "conflict");
			}
			list.push(name);
			await this.saveRegistry(
				registry,
				[],
				"chore(taxonomy): 更新分类/标签登记表",
			);
			return { message: "已创建" };
		}

		const from = normalizeName(input.name);
		if (!from) throw new AdminError("名称不能为空", "validation");

		if (action === "rename") {
			const to = normalizeName(input.newName);
			if (!to) throw new AdminError("新名称不能为空", "validation");
			if (to === from) return { message: "名称未变" };
			const { entries } = await this.collect();
			if (entries.some((e) => e.kind === kind && e.name === to)) {
				throw new AdminError("目标名称已存在", "conflict");
			}
			const files = await this.listPostFiles();
			const changes: { path: string; content: string; sha?: string }[] = [];
			for (const file of files) {
				const next = rewriteFrontmatter(file.content, kind, from, to);
				if (next !== null) changes.push({ path: file.path, content: next });
			}
			const idx = list.indexOf(from);
			if (idx >= 0) list[idx] = to;
			else if (!list.includes(to)) list.push(to);
			await this.saveRegistry(
				registry,
				changes,
				`chore(taxonomy): 重命名${kindLabel} ${from} → ${to}`,
			);
			return {
				message: `已重命名，更新 ${changes.length} 篇文章`,
				updated: changes.length,
				failed: [],
			};
		}

		// delete
		const files = await this.listPostFiles();
		const changes: { path: string; content: string; sha?: string }[] = [];
		for (const file of files) {
			const next = rewriteFrontmatter(file.content, kind, from, null);
			if (next !== null) changes.push({ path: file.path, content: next });
		}
		const idx = list.indexOf(from);
		if (idx >= 0) list.splice(idx, 1);
		await this.saveRegistry(
			registry,
			changes,
			`chore(taxonomy): 删除${kindLabel} ${from}`,
		);
		return {
			message: `已删除，更新 ${changes.length} 篇文章`,
			updated: changes.length,
			failed: [],
		};
	}
}

export function createTaxonomyRepo(options: {
	client: GitHubClient;
	repo: RepoRef;
	postsDir?: string;
}): TaxonomyRepo {
	return new TaxonomyRepo(options);
}
