import { afterEach, describe, expect, it, vi } from "vitest";
import {
	loadPostContent,
	loadPosts,
	savePost,
	toAdminPostSummary,
} from "../src/lib/admin-client/adapter";
import { MemoryTokenStore } from "../src/lib/admin-client/auth/token";
import type { PostSummary } from "../src/lib/admin-client/types";

const SETTINGS = { owner: "octo", repo: "blog", branch: "main" };

function jsonResponse(body: unknown, status = 200) {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

const SUMMARY: PostSummary = {
	slug: "demo",
	filePath: "src/content/posts/demo.md",
	sha: "blob1",
	title: "Demo",
	author: "Ever",
	category: "Tech",
	tags: ["a"],
	published: "2026-01-01T00:00:00Z",
	updated: null,
	draft: false,
	description: "",
	image: "",
	pinned: false,
	passwordHint: "hint",
	comment: true,
	lang: "zh_CN",
};

function clientDeps(fetchImpl: typeof fetch) {
	return {
		tokenStore: new MemoryTokenStore("t0k3n"),
		settings: SETTINGS,
		fetchImpl,
	};
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("toAdminPostSummary", () => {
	it("maps the client summary onto the legacy admin API shape", () => {
		const mapped = toAdminPostSummary(SUMMARY);
		expect(mapped).toMatchObject({
			id: "demo",
			slug: "demo",
			filePath: "src/content/posts/demo.md",
			passwordHint: "hint",
			comment: true,
			lang: "zh_CN",
			syncState: null,
		});
	});
});

describe("loadPosts", () => {
	it("reads posts from GitHub in client mode", async () => {
		const fetchImpl = vi.fn(async (input: string | URL) => {
			const url = String(input);
			if (url.includes("/contents/src/content/posts?")) {
				return jsonResponse([
					{
						name: "demo.md",
						path: "src/content/posts/demo.md",
						type: "file",
						sha: "blob1",
						size: 10,
					},
				]);
			}
			if (url.includes("/contents/src/content/posts/demo.md?")) {
				return jsonResponse({
					path: "src/content/posts/demo.md",
					sha: "blob1",
					size: 10,
					content: btoa("---\ntitle: Demo\n---\n\nHi"),
					encoding: "base64",
				});
			}
			return jsonResponse({ message: "unexpected" }, 500);
		});
		const result = await loadPosts(clientDeps(fetchImpl));
		expect(result).toMatchObject({ success: true, source: "github" });
		if (result.success) {
			expect(result.posts[0]).toMatchObject({ slug: "demo", title: "Demo" });
		}
	});

	it("falls back to the server API when no token is configured", async () => {
		const fetchMock = vi.fn(async (input: string | URL) => {
			expect(String(input)).toBe("/api/admin/posts/");
			return jsonResponse({ success: true, posts: [], source: "local" });
		});
		vi.stubGlobal("fetch", fetchMock);
		const result = await loadPosts({
			tokenStore: new MemoryTokenStore(),
			settings: null,
		});
		expect(fetchMock).toHaveBeenCalledOnce();
		expect(result).toMatchObject({ success: true, source: "local" });
	});
});

describe("loadPostContent", () => {
	it("reads content and frontmatter from GitHub in client mode", async () => {
		const raw = "---\ntitle: Demo\nauthor: Ever\n---\n\nBody";
		const fetchImpl = vi.fn(async (input: string | URL) => {
			const url = String(input);
			if (url.includes("/contents/src/content/posts?")) {
				return jsonResponse([
					{
						name: "demo.md",
						path: "src/content/posts/demo.md",
						type: "file",
						sha: "blob1",
						size: 10,
					},
				]);
			}
			return jsonResponse({
				path: "src/content/posts/demo.md",
				sha: "blob1",
				size: raw.length,
				content: btoa(raw),
				encoding: "base64",
			});
		});
		const result = await loadPostContent("demo", clientDeps(fetchImpl));
		expect(result).toMatchObject({
			success: true,
			content: "\nBody",
			frontmatter: { title: "Demo", author: "Ever" },
		});
	});
});

describe("savePost", () => {
	it("maps the flat payload onto frontmatter and commits via GitHub", async () => {
		const raw = "---\ntitle: Old\n---\n\nOld body";
		const putBodies: Record<string, unknown>[] = [];
		const fetchImpl = vi.fn(async (input: string | URL, init?: RequestInit) => {
			const url = String(input);
			const method = (init?.method ?? "GET").toUpperCase();
			if (url.includes("/contents/src/content/posts?") && method === "GET") {
				return jsonResponse([
					{
						name: "demo.md",
						path: "src/content/posts/demo.md",
						type: "file",
						sha: "blob1",
						size: 10,
					},
				]);
			}
			if (
				url.includes("/contents/src/content/posts/demo.md?") &&
				method === "GET"
			) {
				return jsonResponse({
					path: "src/content/posts/demo.md",
					sha: "blob1",
					size: raw.length,
					content: btoa(raw),
					encoding: "base64",
				});
			}
			if (method === "PUT") {
				putBodies.push(
					JSON.parse(String(init?.body)) as Record<string, unknown>,
				);
				return jsonResponse({ commit: { sha: "c7" } });
			}
			return jsonResponse({ message: "unexpected" }, 500);
		});
		const result = await savePost(
			{
				slug: "demo",
				originalSlug: "demo",
				title: "New",
				comment: false,
				passwordHint: "hint",
				draft: true,
				pinned: false,
				content: "Body",
			},
			clientDeps(fetchImpl),
		);
		expect(result).toMatchObject({
			success: true,
			local: false,
			remote: true,
			filePath: "src/content/posts/demo.md",
		});
		const written = atob(String(putBodies[0].content));
		expect(written).toContain('title: "New"');
		expect(atob(String(putBodies[0].content))).toContain("draft: true");
		expect(atob(String(putBodies[0].content))).toContain("comment: false");
		expect(atob(String(putBodies[0].content))).toContain(
			'passwordHint: "hint"',
		);
		expect(written).toBeDefined();
	});

	it("falls back to the server API when no token is configured", async () => {
		const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
			expect(String(input)).toBe("/api/admin/save/");
			expect(init?.method).toBe("POST");
			return jsonResponse({ success: true, local: true, remote: false });
		});
		vi.stubGlobal("fetch", fetchMock);
		const result = await savePost(
			{ slug: "demo" },
			{ tokenStore: new MemoryTokenStore(), settings: null },
		);
		expect(result).toMatchObject({ success: true, local: true, remote: false });
	});
});
