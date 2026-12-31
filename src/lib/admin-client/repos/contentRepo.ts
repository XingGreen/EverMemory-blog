import { AdminError } from "../errors";
import type { GitHubClient } from "../github/client";
import { ContentsApi } from "../github/contents";
import type {
	CommitResult,
	PostDetail,
	PostSummary,
	RepoRef,
	RevisionSummary,
	SavePostInput,
} from "../types";
import {
	composePostFile,
	parseFrontmatter,
	slugFromFilePath,
} from "./frontmatter";

export type ContentRepoOptions = {
	client: GitHubClient;
	repo: RepoRef;
	postsDir?: string;
};

type CommitListItem = {
	sha: string;
	commit: {
		message: string;
		author?: { name?: string; date?: string };
	};
};

const POST_EXT_RE = /\.mdx?$/i;

export class ContentRepo {
	private readonly client: GitHubClient;
	private readonly repo: RepoRef;
	private readonly contents: ContentsApi;
	private readonly postsDir: string;

	constructor(options: ContentRepoOptions) {
		this.client = options.client;
		this.repo = options.repo;
		this.contents = new ContentsApi(options.client, options.repo);
		this.postsDir = options.postsDir ?? "src/content/posts";
	}

	private async listPostPaths(dir = this.postsDir): Promise<string[]> {
		const entries = await this.contents.listDir(dir);
		const paths: string[] = [];
		for (const entry of entries) {
			if (entry.type === "dir") {
				paths.push(...(await this.listPostPaths(entry.path)));
			} else if (POST_EXT_RE.test(entry.path)) {
				paths.push(entry.path);
			}
		}
		return paths;
	}

	private toSummary(filePath: string, sha: string, raw: string): PostSummary {
		const { frontmatter } = parseFrontmatter(raw);
		const slug = slugFromFilePath(filePath);
		return {
			slug,
			filePath,
			sha,
			title: frontmatter.title || slug,
			author: frontmatter.author,
			category: frontmatter.category,
			tags: frontmatter.tags,
			published: frontmatter.published,
			updated: frontmatter.updated || null,
			draft: frontmatter.draft,
			description: frontmatter.description,
			image: frontmatter.image,
			pinned: frontmatter.pinned,
			passwordHint: frontmatter.passwordHint,
			comment: frontmatter.comment,
		};
	}

	async listPosts(): Promise<PostSummary[]> {
		const paths = await this.listPostPaths();
		const posts: PostSummary[] = [];
		for (const path of paths) {
			const file = await this.contents.getFile(path);
			posts.push(this.toSummary(file.path, file.sha, file.content));
		}
		return posts.sort((a, b) => b.published.localeCompare(a.published));
	}

	async getPost(slug: string): Promise<PostDetail> {
		const path = await this.resolvePath(slug);
		const file = await this.contents.getFile(path);
		const { frontmatter, content } = parseFrontmatter(file.content);
		return {
			...this.toSummary(file.path, file.sha, file.content),
			content,
			frontmatter,
		};
	}

	private async resolvePath(slug: string): Promise<string> {
		const paths = await this.listPostPaths();
		const matched = paths.find((path) => slugFromFilePath(path) === slug);
		if (!matched) throw new AdminError(`Post not found: ${slug}`, "not_found");
		return matched;
	}

	async savePost(input: SavePostInput): Promise<CommitResult> {
		const path = input.filePath ?? (await this.resolvePathIfExists(input.slug));
		const fileContent = composePostFile(input.frontmatter, input.content);
		let sha = input.expectedSha;
		if (!sha) {
			try {
				const existing = await this.contents.getFile(path);
				sha = existing.sha;
			} catch (error) {
				if (!(error instanceof AdminError && error.code === "not_found")) {
					throw error;
				}
			}
		}
		return this.contents.putFile({
			path,
			content: fileContent,
			message: input.message ?? `update post ${input.slug} via admin`,
			sha,
		});
	}

	private async resolvePathIfExists(slug: string): Promise<string> {
		try {
			return await this.resolvePath(slug);
		} catch {
			return `${this.postsDir}/${slug}.md`;
		}
	}

	async deletePost(slug: string): Promise<CommitResult> {
		const path = await this.resolvePath(slug);
		const file = await this.contents.getFile(path);
		return this.contents.deleteFile(
			path,
			`delete post ${slug} via admin`,
			file.sha,
		);
	}

	async listRevisions(slug: string): Promise<RevisionSummary[]> {
		const path = await this.resolvePath(slug);
		const repoPath = `/repos/${this.repo.owner}/${this.repo.repo}/commits?path=${encodeURIComponent(path)}&sha=${encodeURIComponent(this.repo.branch)}&per_page=30`;
		const commits = await this.client.request<CommitListItem[]>(repoPath);
		return commits.map((item) => ({
			sha: item.sha,
			message: item.commit.message.split("\n")[0] ?? "",
			author: item.commit.author?.name ?? "",
			date: item.commit.author?.date ?? "",
		}));
	}

	async getRevision(slug: string, sha: string): Promise<PostDetail> {
		const path = await this.resolvePath(slug);
		const file = await this.contents.getFile(path, sha);
		const { frontmatter, content } = parseFrontmatter(file.content);
		return {
			...this.toSummary(file.path, file.sha, file.content),
			content,
			frontmatter,
		};
	}
}

export function createContentRepo(options: ContentRepoOptions): ContentRepo {
	return new ContentRepo(options);
}
