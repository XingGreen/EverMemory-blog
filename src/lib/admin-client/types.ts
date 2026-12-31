/** Repository coordinates used by every client-side data source. */
export type RepoRef = {
	owner: string;
	repo: string;
	branch: string;
};

export type CommitResult = {
	sha: string;
	path?: string;
	message: string;
};

export type GitHubUser = {
	login: string;
	name: string | null;
	avatarUrl: string | null;
};

export type PostFrontmatter = {
	title: string;
	author: string;
	category: string;
	tags: string[];
	published: string;
	updated: string;
	description: string;
	image: string;
	lang: string;
	licenseName: string;
	licenseUrl: string;
	sourceLink: string;
	comment: boolean;
	password: string;
	passwordHint: string;
	draft: boolean;
	pinned: boolean;
};

export type PostSummary = {
	slug: string;
	filePath: string;
	sha: string;
	title: string;
	author: string;
	category: string;
	tags: string[];
	published: string;
	updated: string | null;
	draft: boolean;
	description: string;
	image: string;
	pinned: boolean;
	/** Secrets-panel field; kept in the summary so the editor form round-trips it */
	passwordHint: string;
	comment: boolean;
	/** Optional list columns; remote-only entries may omit them */
	words?: number;
	lang?: string;
};

export type PostDetail = PostSummary & {
	content: string;
	frontmatter: PostFrontmatter;
};

export type SavePostInput = {
	slug: string;
	filePath?: string;
	frontmatter: PostFrontmatter;
	content: string;
	message?: string;
	/** Current blob SHA; pass it to let GitHub reject concurrent edits. */
	expectedSha?: string;
};

export type RevisionSummary = {
	sha: string;
	message: string;
	author: string;
	date: string;
};

export type ConfigSnapshot = Record<string, unknown>;
