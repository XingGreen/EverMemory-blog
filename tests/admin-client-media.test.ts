import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadMedia, uploadMedia } from "../src/lib/admin-client/adapter";
import { MemoryTokenStore } from "../src/lib/admin-client/auth/token";
import { MediaRepo } from "../src/lib/admin-client/repos/mediaRepo";

const SETTINGS = { owner: "octo", repo: "blog", branch: "main" };

const P1 = `---
title: "One"
image: "pic.png"
---

See ./images/pic.png`;
const P2 = `---
title: "Two"
---

No image here.`;

const PIC = "binary-png-bytes";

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

function createFetch(files: FileMap) {
	const putBodies: Record<string, unknown>[] = [];
	const trees: { path: string; content?: string; sha?: null }[][] = [];
	const fetchImpl = vi.fn(async (input: string | URL, init?: RequestInit) => {
		const url = String(input).replace("https://api.github.com", "");
		const method = (init?.method ?? "GET").toUpperCase();
		const contentsMatch = url.match(
			/^\/repos\/octo\/blog\/contents\/(.+?)(?:\?ref=[\w%.-]+)?$/,
		);
		if (contentsMatch && method === "GET") {
			const path = decodeURIComponent(contentsMatch[1]);
			if (path === "src/content/posts" || path === "src/content/posts/images") {
				return jsonResponse(
					[...files.entries()]
						.filter(([p]) => p.startsWith(`${path}/`))
						.map(([p, content]) => ({
							name: p.split("/").pop(),
							path: p,
							type: "file",
							sha: `sha-${p}`,
							size: content.length,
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
		if (url.startsWith("/repos/octo/blog/contents/") && method === "DELETE") {
			return jsonResponse({ commit: { sha: "del1" } });
		}
		if (url.startsWith("/repos/octo/blog/contents/") && method === "PUT") {
			const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
			putBodies.push(body);
			return jsonResponse({ commit: { sha: "put1" } });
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
			trees.push(body.tree);
			return jsonResponse({ sha: "tree1" });
		}
		if (url === "/repos/octo/blog/git/commits" && method === "POST") {
			return jsonResponse({ sha: "head1" });
		}
		if (url.startsWith("/repos/octo/blog/git/refs/heads/")) {
			return jsonResponse({ ok: true });
		}
		return jsonResponse({ message: "unexpected" }, 500);
	});
	return { fetchImpl, putBodies, trees };
}

function baseFiles(): FileMap {
	return new Map<string, string>([
		["src/content/posts/images/pic.png", PIC],
		["src/content/posts/one.md", P1],
		["src/content/posts/two.md", P2],
	]);
}

describe("MediaRepo", () => {
	let files: FileMap;
	let mock: ReturnType<typeof createFetch>;
	let repo: MediaRepo;

	beforeEach(async () => {
		files = baseFiles();
		mock = createFetch(files);
		const { GitHubClient } = await import(
			"../src/lib/admin-client/github/client"
		);
		repo = new MediaRepo({
			client: new GitHubClient({ token: "t", fetchImpl: mock.fetchImpl }),
			repo: SETTINGS,
		});
	});

	it("lists images with usage from post bodies and covers", async () => {
		const result = await repo.list({ root: "posts" });
		expect(result.writable).toBe(true);
		expect(result.items).toHaveLength(1);
		const item = result.items[0];
		expect(item).toMatchObject({
			path: "src/content/posts/images/pic.png",
			name: "pic.png",
			root: "posts",
		});
		expect(item.usedBy).toContain("One");
		expect(result.unusedCount).toBe(0);
	});

	it("reports unused images and counts", async () => {
		files.set("src/content/posts/images/orphan.png", "orphan");
		const result = await repo.list({ root: "posts", unusedOnly: true });
		expect(result.items.map((i) => i.name)).toEqual(["orphan.png"]);
		expect(result.total).toBe(2);
		expect(result.unusedCount).toBe(1);
	});

	it("uploads base64 bytes through the contents API", async () => {
		const result = await repo.upload({
			root: "posts",
			name: "new.png",
			data: b64("new-bytes"),
		});
		expect(result).toMatchObject({
			success: true,
			item: { path: "src/content/posts/images/new.png", name: "new.png" },
		});
		expect(mock.putBodies[0].content).toBe(b64("new-bytes"));
		expect(mock.putBodies[0].message).toContain("upload media");
	});

	it("rejects duplicate names and disallowed extensions", async () => {
		const dup = await repo.upload({
			root: "posts",
			name: "pic.png",
			data: b64("x"),
		});
		expect(dup).toMatchObject({ success: false, message: "同名文件已存在" });
		const bad = await repo.upload({
			root: "posts",
			name: "evil.exe",
			data: b64("x"),
		});
		expect(bad).toMatchObject({
			success: false,
			message: "文件名或类型不允许",
		});
	});

	it("renames by re-using the existing blob sha", async () => {
		const result = await repo.rename({
			root: "posts",
			from: "pic.png",
			to: "renamed.png",
		});
		expect(result).toMatchObject({
			success: true,
			item: { path: "src/content/posts/images/renamed.png" },
		});
		const tree = mock.trees[0];
		expect(tree).toContainEqual({
			path: "src/content/posts/images/renamed.png",
			mode: "100644",
			type: "blob",
			sha: "sha-src/content/posts/images/pic.png",
		});
		expect(tree).toContainEqual({
			path: "src/content/posts/images/pic.png",
			mode: "100644",
			type: "blob",
			sha: null,
		});
	});

	it("rejects deletes outside the allowed roots", async () => {
		const result = await repo.delete("README.md");
		expect(result).toMatchObject({
			success: false,
			message: "路径不在允许的目录内",
		});
	});

	it("deletes a media file by path", async () => {
		const result = await repo.delete("src/content/posts/images/pic.png");
		expect(result.success).toBe(true);
	});
});

describe("media adapter", () => {
	it("falls back to the server API without a token", async () => {
		const fetchMock = vi.fn(async (input: string | URL) => {
			expect(String(input)).toBe("/api/admin/media/?root=posts&sort=mtime");
			return jsonResponse({
				success: true,
				items: [],
				total: 0,
				unusedCount: 0,
				totalBytes: 0,
				writable: true,
			});
		});
		vi.stubGlobal("fetch", fetchMock);
		const result = await loadMedia(
			{ root: "posts", sort: "mtime" },
			{ tokenStore: new MemoryTokenStore(), settings: null },
		);
		expect(result).toMatchObject({ success: true, total: 0 });
	});

	it("routes uploads through the client repo with a token", async () => {
		const files = baseFiles();
		const mock = createFetch(files);
		const { GitHubClient } = await import(
			"../src/lib/admin-client/github/client"
		);
		const result = await uploadMedia(
			{ root: "posts", name: "adapter.png", data: b64("abc") },
			{
				tokenStore: new MemoryTokenStore("t"),
				settings: SETTINGS,
				fetchImpl: mock.fetchImpl,
			},
		);
		expect(result).toMatchObject({
			success: true,
			item: { path: "src/content/posts/images/adapter.png" },
		});
	});
});
