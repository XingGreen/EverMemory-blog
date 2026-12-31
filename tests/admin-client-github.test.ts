import { describe, expect, it } from "vitest";
import { MemoryTokenStore, verifyToken } from "../src/lib/admin-client/auth/token";
import { AdminError } from "../src/lib/admin-client/errors";
import { GitHubClient } from "../src/lib/admin-client/github/client";
import { commitFiles } from "../src/lib/admin-client/github/commits";
import { ContentsApi } from "../src/lib/admin-client/github/contents";

const REPO = { owner: "octo", repo: "blog", branch: "main" };

function jsonResponse(body: unknown, status = 200, headers?: HeadersInit) {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json", ...headers },
	});
}

describe("GitHubClient", () => {
	it("sends auth and API version headers", async () => {
		const calls: RequestInit[] = [];
		const client = new GitHubClient({
			token: "t0k3n",
			fetchImpl: async (_input, init) => {
				calls.push(init ?? {});
				return jsonResponse({ ok: true });
			},
		});
		const result = await client.requestJson<{ ok: boolean }>("POST", "/test", {
			a: 1,
		});
		expect(result).toEqual({ ok: true });
		const headers = new Headers(calls[0].headers);
		expect(headers.get("Authorization")).toBe("Bearer t0k3n");
		expect(headers.get("X-GitHub-Api-Version")).toBe("2022-11-28");
		expect(calls[0].body).toBe(JSON.stringify({ a: 1 }));
	});

	it("maps 401 to unauthorized with the API message", async () => {
		const client = new GitHubClient({
			token: "bad",
			fetchImpl: async () => jsonResponse({ message: "Bad credentials" }, 401),
		});
		await expect(client.request("/user")).rejects.toMatchObject({
			code: "unauthorized",
			message: "Bad credentials",
		});
	});

	it("maps 403 with exhausted rate limit to rate_limited", async () => {
		const client = new GitHubClient({
			token: "t",
			fetchImpl: async () =>
				jsonResponse({ message: "API rate limit exceeded" }, 403, {
					"x-ratelimit-remaining": "0",
				}),
		});
		await expect(client.request("/user")).rejects.toMatchObject({
			code: "rate_limited",
		});
	});

	it("wraps network failures", async () => {
		const client = new GitHubClient({
			token: "t",
			fetchImpl: async () => {
				throw new TypeError("fetch failed");
			},
		});
		await expect(client.request("/user")).rejects.toBeInstanceOf(AdminError);
	});
});

describe("ContentsApi", () => {
	it("decodes base64 file content and exposes the blob sha", async () => {
		const raw = "---\ntitle: hello\n---\n\nbody";
		const encoded = btoa(raw);
		const client = new GitHubClient({
			token: "t",
			fetchImpl: async (input) => {
				expect(String(input)).toContain(
					"/repos/octo/blog/contents/src/content/posts/demo.md?ref=main",
				);
				return jsonResponse({
					path: "src/content/posts/demo.md",
					sha: "blob1",
					size: raw.length,
					content: encoded,
					encoding: "base64",
				});
			},
		});
		const contents = new ContentsApi(client, REPO);
		const file = await contents.getFile("src/content/posts/demo.md");
		expect(file.content).toBe(raw);
		expect(file.sha).toBe("blob1");
	});

	it("rejects a directory path with a validation error", async () => {
		const client = new GitHubClient({
			token: "t",
			fetchImpl: async () => jsonResponse([{ name: "demo.md" }]),
		});
		const contents = new ContentsApi(client, REPO);
		await expect(contents.getFile("src/content/posts")).rejects.toMatchObject({
			code: "validation",
		});
	});

	it("sends base64 content, branch and sha on putFile", async () => {
		const bodies: unknown[] = [];
		const client = new GitHubClient({
			token: "t",
			fetchImpl: async (_input, init) => {
				bodies.push(JSON.parse(String(init?.body)));
				return jsonResponse({ commit: { sha: "c1" } });
			},
		});
		const contents = new ContentsApi(client, REPO);
		const result = await contents.putFile({
			path: "src/content/posts/demo.md",
			content: "hello",
			message: "update demo",
			sha: "blob1",
		});
		expect(result.sha).toBe("c1");
		const body = bodies[0] as Record<string, unknown>;
		expect(body.branch).toBe("main");
		expect(body.sha).toBe("blob1");
		expect(body.message).toBe("update demo");
		expect(atob(String(body.content))).toBe("hello");
	});
});

describe("commitFiles", () => {
	it("creates a tree and commit then fast-forwards the branch", async () => {
		const calls: { method: string; path: string; body?: unknown }[] = [];
		const client = new GitHubClient({
			token: "t",
			fetchImpl: async (input, init) => {
				const url = String(input).replace("https://api.github.com", "");
				const method = (init?.method ?? "GET").toUpperCase();
				const body = init?.body ? JSON.parse(String(init.body)) : undefined;
				calls.push({ method, path: url, body });
				if (url.startsWith("/repos/octo/blog/git/ref/heads/"))
					return jsonResponse({ object: { sha: "head1" } });
				if (url.startsWith("/repos/octo/blog/git/commits/head1"))
					return jsonResponse({ tree: { sha: "tree1" } });
				if (url.endsWith("/git/trees")) return jsonResponse({ sha: "tree2" });
				if (url.endsWith("/git/commits") && method === "POST")
					return jsonResponse({ sha: "head2" });
				return jsonResponse({ ok: true });
			},
		});
		const result = await commitFiles(
			client,
			REPO,
			"update two files",
			[
				{ path: "a.md", content: "A" },
				{ path: "b.md", delete: true },
			],
			"feature/x",
		);
		expect(result.sha).toBe("head2");
		const treeCall = calls.find((c) => c.path.endsWith("/git/trees"));
		expect(treeCall?.body).toMatchObject({
			base_tree: "tree1",
			tree: [
				{ path: "a.md", mode: "100644", type: "blob", content: "A" },
				{ path: "b.md", mode: "100644", type: "blob", sha: null },
			],
		});
		const patch = calls.find((c) => c.method === "PATCH");
		expect(patch?.path).toBe("/repos/octo/blog/git/refs/heads/feature/x");
		expect(patch?.body).toEqual({ sha: "head2", force: false });
	});
});

describe("TokenStore", () => {
	it("stores and clears the token in memory", async () => {
		const store = new MemoryTokenStore();
		expect(await store.get()).toBeNull();
		await store.set("t");
		expect(await store.get()).toBe("t");
		await store.clear();
		expect(await store.get()).toBeNull();
	});

	it("verifies a token against /user", async () => {
		const client = new GitHubClient({
			token: "t",
			fetchImpl: async () =>
				jsonResponse({
					login: "octo",
					name: "Octo Cat",
					avatar_url: "https://example.com/a.png",
				}),
		});
		const user = await verifyToken(client);
		expect(user).toEqual({
			login: "octo",
			name: "Octo Cat",
			avatarUrl: "https://example.com/a.png",
		});
	});
});
