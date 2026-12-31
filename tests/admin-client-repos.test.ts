import { beforeEach, describe, expect, it } from "vitest";
import { GitHubClient } from "../src/lib/admin-client/github/client";
import { ConfigRepo } from "../src/lib/admin-client/repos/configRepo";
import { ContentRepo } from "../src/lib/admin-client/repos/contentRepo";
import {
	composePostFile,
	parseFrontmatter,
} from "../src/lib/admin-client/repos/frontmatter";
import type { PostFrontmatter } from "../src/lib/admin-client/types";

const REPO = { owner: "octo", repo: "blog", branch: "main" };

function b64(text: string): string {
	const bytes = new TextEncoder().encode(text);
	let binary = "";
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary);
}

function unb64(encoded: string): string {
	const binary = atob(encoded);
	const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
	return new TextDecoder().decode(bytes);
}

function jsonResponse(body: unknown, status = 200) {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

const DEMO_RAW = `---
title: "Demo"
author: "Ever"
category: "Tech"
tags: ["a", "b"]
published: 2026-01-01T00:00:00Z
draft: false
pinned: false
comment: true
---

Hello world.
`;

const FRONTMATTER: PostFrontmatter = {
	title: "Demo",
	author: "Ever",
	category: "Tech",
	tags: ["a", "b"],
	published: "2026-01-01T00:00:00Z",
	updated: "",
	description: "",
	image: "",
	lang: "",
	licenseName: "",
	licenseUrl: "",
	sourceLink: "",
	comment: true,
	password: "",
	passwordHint: "",
	draft: false,
	pinned: false,
};

function createRepoFetch(options?: { entries?: unknown[]; raw?: string }) {
	const state = {
		listCalls: 0,
		entries: options?.entries ?? [
			{
				name: "demo.md",
				path: "src/content/posts/demo.md",
				type: "file",
				sha: "blob1",
				size: 10,
			},
		],
		raw: options?.raw ?? DEMO_RAW,
		putBodies: [] as Record<string, unknown>[],
	};
	const fetchImpl = async (input: string | URL, init?: RequestInit) => {
		const url = String(input);
		const method = (init?.method ?? "GET").toUpperCase();
		if (url.includes("/contents/src/content/posts?") && method === "GET") {
			state.listCalls++;
			return jsonResponse(state.entries);
		}
		if (
			url.includes("/contents/src/content/posts/demo.md?") &&
			method === "GET"
		) {
			return jsonResponse({
				path: "src/content/posts/demo.md",
				sha: "blob1",
				size: state.raw.length,
				content: b64(state.raw),
				encoding: "base64",
			});
		}
		if (
			url.includes("/contents/src/content/posts/new.md?") &&
			method === "GET"
		) {
			return jsonResponse({ message: "No commit found for the path" }, 404);
		}
		if (method === "PUT") {
			const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
			state.putBodies.push(body);
			return jsonResponse({ commit: { sha: "c9" } });
		}
		return jsonResponse({ message: "unexpected" }, 500);
	};
	return { fetchImpl, state };
}

describe("ContentRepo", () => {
	let calls: ReturnType<typeof createRepoFetch>;

	beforeEach(() => {
		calls = createRepoFetch();
	});

	it("lists posts with parsed frontmatter", async () => {
		const repo = new ContentRepo({
			client: new GitHubClient({ token: "t", fetchImpl: calls.fetchImpl }),
			repo: REPO,
		});
		const posts = await repo.listPosts();
		expect(posts).toHaveLength(1);
		expect(posts[0]).toMatchObject({
			slug: "demo",
			filePath: "src/content/posts/demo.md",
			title: "Demo",
			category: "Tech",
			tags: ["a", "b"],
			draft: false,
			sha: "blob1",
		});
	});

	it("gets a post with content and frontmatter", async () => {
		const repo = new ContentRepo({
			client: new GitHubClient({ token: "t", fetchImpl: calls.fetchImpl }),
			repo: REPO,
		});
		const post = await repo.getPost("demo");
		expect(post.content).toBe("\nHello world.\n");
		expect(post.frontmatter.title).toBe("Demo");
		expect(post.frontmatter.comment).toBe(true);
	});

	it("saves an existing post with its blob sha", async () => {
		const repo = new ContentRepo({
			client: new GitHubClient({ token: "t", fetchImpl: calls.fetchImpl }),
			repo: REPO,
		});
		const result = await repo.savePost({
			slug: "demo",
			frontmatter: FRONTMATTER,
			content: "New body.",
		});
		expect(result.sha).toBe("c9");
		expect(calls.state.putBodies).toHaveLength(1);
		const body = calls.state.putBodies[0];
		expect(body.sha).toBe("blob1");
		expect(unb64(String(body.content))).toBe(
			composePostFile(FRONTMATTER, "New body."),
		);
	});

	it("creates a new post without a blob sha", async () => {
		const repo = new ContentRepo({
			client: new GitHubClient({ token: "t", fetchImpl: calls.fetchImpl }),
			repo: REPO,
		});
		await repo.savePost({
			slug: "new",
			frontmatter: FRONTMATTER,
			content: "Fresh.",
		});
		expect(calls.state.putBodies[0].sha).toBeUndefined();
		expect(unb64(String(calls.state.putBodies[0].content))).toContain("Fresh.");
	});

	it("throws not_found for a missing slug", async () => {
		const repo = new ContentRepo({
			client: new GitHubClient({
				token: "t",
				fetchImpl: createRepoFetch({ entries: [] }).fetchImpl,
			}),
			repo: REPO,
		});
		await expect(repo.getPost("missing")).rejects.toMatchObject({
			code: "not_found",
		});
	});
});

describe("ConfigRepo", () => {
	it("rewrites the exported object while keeping comments and other content", async () => {
		const source = `import type { SiteConfig } from "@/config/types";

// 顶部注释
export const siteConfig: SiteConfig = {
\ttitle: "Old",
\t// 内部注释
\tlang: "zh_CN",
};

export const other = 1;
`;
		const putBodies: Record<string, unknown>[] = [];
		const fetchImpl = async (input: string | URL, init?: RequestInit) => {
			const url = String(input);
			const method = (init?.method ?? "GET").toUpperCase();
			if (
				url.includes("/contents/src/config/siteConfig.ts") &&
				method === "GET"
			) {
				return jsonResponse({
					path: "src/config/siteConfig.ts",
					sha: "cfg1",
					size: source.length,
					content: b64(source),
					encoding: "base64",
				});
			}
			if (method === "PUT") {
				putBodies.push(
					JSON.parse(String(init?.body)) as Record<string, unknown>,
				);
				return jsonResponse({ commit: { sha: "cfg2" } });
			}
			return jsonResponse({ message: "unexpected" }, 500);
		};
		const repo = new ConfigRepo({
			client: new GitHubClient({ token: "t", fetchImpl }),
			repo: REPO,
		});
		const result = await repo.saveConfig("site", {
			title: "New",
			lang: "zh_CN",
		});
		expect(result.sha).toBe("cfg2");
		const written = unb64(String(putBodies[0].content));
		expect(written).toContain("export const siteConfig: SiteConfig = {");
		expect(written).toContain('title: "New"');
		expect(written).toContain("// 内部注释");
		expect(written).toContain("export const other = 1;");
		expect(written).toContain("import type { SiteConfig }");
	});

	it("reads config values from the build snapshot", async () => {
		const fetchImpl = async (input: string | URL) => {
			expect(String(input)).toBe("/admin-config.json");
			return jsonResponse({ site: { title: "New" } });
		};
		const repo = new ConfigRepo({
			client: new GitHubClient({ token: "t", fetchImpl }),
			repo: REPO,
			fetchImpl,
		});
		await expect(repo.getConfig("site")).resolves.toEqual({ title: "New" });
		await expect(repo.getConfig("missing")).rejects.toMatchObject({
			code: "not_found",
		});
	});

	it("throws for unknown config keys", async () => {
		const repo = new ConfigRepo({
			client: new GitHubClient({
				token: "t",
				fetchImpl: async () => jsonResponse({}),
			}),
			repo: REPO,
		});
		await expect(repo.getConfigSource("nope")).rejects.toMatchObject({
			code: "not_found",
		});
	});
});

describe("frontmatter helpers", () => {
	it("round-trips frontmatter through compose and parse", () => {
		const file = composePostFile(FRONTMATTER, "Body text.");
		const parsed = parseFrontmatter(file);
		expect(parsed.frontmatter).toEqual(FRONTMATTER);
		expect(parsed.content).toBe("\nBody text.");
	});

	it("escapes quotes and backslashes in string scalars", () => {
		const file = composePostFile(
			{ ...FRONTMATTER, title: 'He said "hi" \\ ok' },
			"x",
		);
		expect(file).toContain('title: "He said \\"hi\\" \\\\ ok"');
	});
});
