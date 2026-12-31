import type {
	AdminPostContentResponse,
	AdminPostsResponse,
	AdminWriteResponse,
} from "@/types/adminApi";
import { createTokenStore, type TokenStore } from "./auth/token";
import { GitHubClient } from "./github/client";
import { ContentRepo } from "./repos/contentRepo";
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
