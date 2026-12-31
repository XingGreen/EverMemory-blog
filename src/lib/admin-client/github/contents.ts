import { AdminError } from "../errors";
import type { CommitResult, RepoRef } from "../types";
import type { GitHubClient } from "./client";

export type ContentsFile = {
	path: string;
	sha: string;
	content: string;
	size: number;
};

export type ContentsEntry = {
	name: string;
	path: string;
	type: "file" | "dir";
	sha: string;
	size: number;
};

type ContentsFileResponse = {
	path: string;
	sha: string;
	size: number;
	content?: string;
	encoding?: string;
	git_url?: string;
};

type ContentsDirResponse = Array<{
	name: string;
	path: string;
	sha: string;
	size: number;
	type: "file" | "dir";
}>;

type PutFileResponse = {
	commit: { sha: string };
};

export type PutFileInput = {
	path: string;
	content: string;
	message: string;
	branch?: string;
	sha?: string;
};

function encodePath(path: string): string {
	return path
		.split("/")
		.filter(Boolean)
		.map((segment) => encodeURIComponent(segment))
		.join("/");
}

function encodeBase64(text: string): string {
	const bytes = new TextEncoder().encode(text);
	let binary = "";
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary);
}

function decodeBase64(encoded: string): string {
	const binary = atob(encoded.replace(/\s/g, ""));
	const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
	return new TextDecoder().decode(bytes);
}

export class ContentsApi {
	private readonly client: GitHubClient;
	private readonly repo: RepoRef;

	constructor(client: GitHubClient, repo: RepoRef) {
		this.client = client;
		this.repo = repo;
	}

	private basePath(): string {
		return `/repos/${this.repo.owner}/${this.repo.repo}/contents`;
	}

	async getFile(path: string, ref = this.repo.branch): Promise<ContentsFile> {
		const result = await this.client.request<
			ContentsFileResponse | ContentsDirResponse
		>(`${this.basePath()}/${encodePath(path)}?ref=${encodeURIComponent(ref)}`);
		if (Array.isArray(result)) {
			throw new AdminError(`Path is a directory: ${path}`, "validation");
		}
		if (typeof result.content !== "string") {
			throw new AdminError(`File has no inline content: ${path}`, "unknown");
		}
		const content =
			result.encoding === "base64"
				? decodeBase64(result.content)
				: result.content;
		return {
			path: result.path,
			sha: result.sha,
			content,
			size: result.size,
		};
	}

	async getMeta(
		path: string,
		ref = this.repo.branch,
	): Promise<{ path: string; sha: string; size: number }> {
		const result = await this.client.request<ContentsFileResponse>(
			`${this.basePath()}/${encodePath(path)}?ref=${encodeURIComponent(ref)}`,
		);
		if (Array.isArray(result)) {
			throw new AdminError(`Path is a directory: ${path}`, "validation");
		}
		return { path: result.path, sha: result.sha, size: result.size };
	}

	/**
	 * Raw base64 bytes of a file, without UTF-8 decoding — use for binaries.
	 * Falls back to the git blob endpoint for files above the Contents API's
	 * inline size limit.
	 */
	async getEncoded(
		path: string,
		ref = this.repo.branch,
	): Promise<{ path: string; sha: string; base64: string; size: number }> {
		const result = await this.client.request<ContentsFileResponse>(
			`${this.basePath()}/${encodePath(path)}?ref=${encodeURIComponent(ref)}`,
		);
		if (Array.isArray(result)) {
			throw new AdminError(`Path is a directory: ${path}`, "validation");
		}
		if (result.encoding === "base64" && typeof result.content === "string") {
			return {
				path: result.path,
				sha: result.sha,
				base64: result.content,
				size: result.size,
			};
		}
		if (result.git_url) {
			const blob = await this.client.request<{ sha: string; content: string }>(
				result.git_url.replace("https://api.github.com", ""),
			);
			return {
				path: result.path,
				sha: result.sha,
				base64: blob.content,
				size: result.size,
			};
		}
		throw new AdminError(`File has no inline content: ${path}`, "unknown");
	}

	async listDir(
		path: string,
		ref = this.repo.branch,
	): Promise<ContentsEntry[]> {
		const result = await this.client.request<ContentsDirResponse>(
			`${this.basePath()}/${encodePath(path)}?ref=${encodeURIComponent(ref)}`,
		);
		if (!Array.isArray(result)) {
			throw new AdminError(`Path is not a directory: ${path}`, "validation");
		}
		return result.map((entry) => ({
			name: entry.name,
			path: entry.path,
			type: entry.type,
			sha: entry.sha,
			size: entry.size,
		}));
	}

	async putFile(input: PutFileInput): Promise<CommitResult> {
		const body: Record<string, unknown> = {
			message: input.message,
			content: encodeBase64(input.content),
			branch: input.branch ?? this.repo.branch,
		};
		if (input.sha) body.sha = input.sha;
		const result = await this.client.requestJson<PutFileResponse>(
			"PUT",
			`${this.basePath()}/${encodePath(input.path)}`,
			body,
		);
		return {
			sha: result.commit.sha,
			path: input.path,
			message: input.message,
		};
	}

	async deleteFile(
		path: string,
		message: string,
		sha: string,
		branch = this.repo.branch,
	): Promise<CommitResult> {
		const result = await this.client.requestJson<PutFileResponse>(
			"DELETE",
			`${this.basePath()}/${encodePath(path)}`,
			{ message, sha, branch },
		);
		return { sha: result.commit.sha, path, message };
	}
}
