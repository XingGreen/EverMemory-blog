import { describe, expect, it, vi } from "vitest";
import { loadTaxonomy } from "../src/lib/admin-client/adapter";
import { MemoryTokenStore } from "../src/lib/admin-client/auth/token";
import { TaxonomyRepo } from "../src/lib/admin-client/repos/taxonomyRepo";

const SETTINGS = { owner: "octo", repo: "blog", branch: "main" };

const P1 = `---
title: "One"
category: "CatA"
tags: [t1]
draft: false
---

One`;
const P2 = `---
title: "Two"
category: ""
tags: [t1, t2]
draft: false
---

Two`;
const REGISTRY = { categories: ["EmptyCat"], tags: [] };

function jsonResponse(body: unknown, status = 200) {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

function b64(text: string): string {
	const bytes = new TextEncoder().encode(text);
	let binary = "";
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary);
}

type FileMap = Map<string, string>;

function createRepoFetch(files: FileMap) {
	const recorded: {
		message?: string;
		changes?: { path: string; content?: string; sha?: null }[];
	} = {};
	const fetchImpl = vi.fn(async (input: string | URL, init?: RequestInit) => {
		const url = String(input).replace("https://api.github.com", "");
		const method = (init?.method ?? "GET").toUpperCase();
		const contentsMatch = url.match(
			/^\/repos\/octo\/blog\/contents\/(.+?)(?:\?ref=[\w%.-]+)?$/,
		);
		if (contentsMatch && method === "GET") {
			const path = decodeURIComponent(contentsMatch[1]);
			if (path === "src/content/posts") {
				return jsonResponse(
					[...files.keys()]
						.filter((p) => p.startsWith("src/content/posts/"))
						.map((p) => ({
							name: p.split("/").pop(),
							path: p,
							type: "file",
							sha: `sha-${p}`,
							size: (files.get(p) ?? "").length,
						})),
				);
			}
			const content = files.get(path);
			if (content === undefined)
				return jsonResponse({ message: "No commit found for the path" }, 404);
			return jsonResponse({
				path,
				sha: `sha-${path}`,
				size: content.length,
				content: b64(content),
				encoding: "base64",
			});
		}
		if (url === "/repos/octo/blog/git/ref/heads/main") {
			return jsonResponse({ object: { sha: "head0" } });
		}
		if (url === "/repos/octo/blog/git/commits/head0") {
			return jsonResponse({ tree: { sha: "tree0" } });
		}
		if (url === "/repos/octo/blog/git/trees" && method === "POST") {
			const body = JSON.parse(String(init?.body)) as {
				tree: { path: string; content?: string; sha?: null }[];
			};
			recorded.changes = body.tree;
			return jsonResponse({ sha: "tree1" });
		}
		if (url === "/repos/octo/blog/git/commits" && method === "POST") {
			const body = JSON.parse(String(init?.body)) as { message: string };
			recorded.message = body.message;
			return jsonResponse({ sha: "head1" });
		}
		if (url.startsWith("/repos/octo/blog/git/refs/heads/")) {
			return jsonResponse({ ok: true });
		}
		return jsonResponse({ message: "unexpected" }, 500);
	});
	return { fetchImpl, recorded };
}

function baseFiles(): FileMap {
	return new Map<string, string>([
		["src/content/posts/one.md", P1],
		["src/content/posts/two.md", P2],
		["src/content/taxonomy.json", `${JSON.stringify(REGISTRY, null, "\t")}\n`],
	]);
}

describe("TaxonomyRepo", () => {
	it("collects entries from posts and the registry", async () => {
		const { fetchImpl } = createRepoFetch(baseFiles());
		const repo = new TaxonomyRepo({
			client: new (
				await import("../src/lib/admin-client/github/client")
			).GitHubClient({
				token: "t",
				fetchImpl,
			}),
			repo: SETTINGS,
		});
		const result = await repo.collect();
		expect(result.uncategorizedCount).toBe(1);
		expect(result.uncategorizedPublishedCount).toBe(1);
		const byName = new Map(
			result.entries.map((e) => [`${e.kind}:${e.name}`, e]),
		);
		expect(byName.get("category:CatA")).toMatchObject({
			count: 1,
			publishedCount: 1,
		});
		expect(byName.get("tag:t1")).toMatchObject({ count: 2, publishedCount: 2 });
		expect(byName.get("tag:t2")).toMatchObject({ count: 1, publishedCount: 1 });
		expect(byName.get("category:EmptyCat")).toMatchObject({
			count: 0,
			uncategorized: true,
		});
	});

	it("renames a category across posts and the registry in one commit", async () => {
		const files = baseFiles();
		const { fetchImpl, recorded } = createRepoFetch(files);
		const { GitHubClient } = await import(
			"../src/lib/admin-client/github/client"
		);
		const repo = new TaxonomyRepo({
			client: new GitHubClient({ token: "t", fetchImpl }),
			repo: SETTINGS,
		});
		const result = await repo.mutate({
			action: "rename",
			kind: "category",
			name: "CatA",
			newName: "CatB",
		});
		expect(result.updated).toBe(1);
		expect(recorded.message).toContain("CatA → CatB");
		const p1 = recorded.changes?.find(
			(c) => c.path === "src/content/posts/one.md",
		);
		expect(p1?.content).toContain('category: CatB');
		const registryChange = recorded.changes?.find(
			(c) => c.path === "src/content/taxonomy.json",
		);
		expect(registryChange?.content).toContain('"CatB"');
	});

	it("deletes a tag by clearing references and keeps other tags", async () => {
		const files = baseFiles();
		const { fetchImpl, recorded } = createRepoFetch(files);
		const { GitHubClient } = await import(
			"../src/lib/admin-client/github/client"
		);
		const repo = new TaxonomyRepo({
			client: new GitHubClient({ token: "t", fetchImpl }),
			repo: SETTINGS,
		});
		const result = await repo.mutate({
			action: "delete",
			kind: "tag",
			name: "t1",
		});
		expect(result.updated).toBe(2);
		const p1 = recorded.changes?.find(
			(c) => c.path === "src/content/posts/one.md",
		);
		const p2 = recorded.changes?.find(
			(c) => c.path === "src/content/posts/two.md",
		);
		expect(p1?.content).toContain("tags: []");
		expect(p2?.content).toContain("tags: [t2]");
	});

	it("creates an empty registry entry for a new tag", async () => {
		const files = baseFiles();
		const { fetchImpl, recorded } = createRepoFetch(files);
		const { GitHubClient } = await import(
			"../src/lib/admin-client/github/client"
		);
		const repo = new TaxonomyRepo({
			client: new GitHubClient({ token: "t", fetchImpl }),
			repo: SETTINGS,
		});
		const result = await repo.mutate({
			action: "create",
			kind: "tag",
			name: "t3",
		});
		expect(result.message).toBe("已创建");
		const registryChange = recorded.changes?.find(
			(c) => c.path === "src/content/taxonomy.json",
		);
		expect(registryChange?.content).toContain('"t3"');
	});

	it("rejects renaming onto an existing name", async () => {
		const { fetchImpl } = createRepoFetch(baseFiles());
		const { GitHubClient } = await import(
			"../src/lib/admin-client/github/client"
		);
		const repo = new TaxonomyRepo({
			client: new GitHubClient({ token: "t", fetchImpl }),
			repo: SETTINGS,
		});
		await expect(
			repo.mutate({ action: "rename", kind: "tag", name: "t1", newName: "t2" }),
		).rejects.toMatchObject({ code: "conflict" });
	});
});

describe("adapter.loadTaxonomy", () => {
	it("maps the client collect result onto the server response shape", async () => {
		const { fetchImpl } = createRepoFetch(baseFiles());
		const { GitHubClient } = await import(
			"../src/lib/admin-client/github/client"
		);
		const result = await loadTaxonomy({
			tokenStore: new MemoryTokenStore("t"),
			settings: SETTINGS,
			fetchImpl,
		});
		expect(result.success).toBe(true);
		if (result.success) {
			expect(result.entries.length).toBeGreaterThanOrEqual(4);
			expect(result.uncategorizedCount).toBe(1);
		}
	});
});
