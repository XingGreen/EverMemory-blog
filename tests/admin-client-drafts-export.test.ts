import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	deleteCloudDraft,
	loadCloudDraft,
	loadExportBundle,
	saveCloudDraft,
} from "../src/lib/admin-client/adapter";
import { MemoryTokenStore } from "../src/lib/admin-client/auth/token";

const SETTINGS = { owner: "octo", repo: "blog", branch: "main" };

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

function createStorage() {
	const map = new Map<string, string>();
	return {
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => void map.set(key, value),
		removeItem: (key: string) => void map.delete(key),
		clear: () => map.clear(),
		key: (index: number) => [...map.keys()][index] ?? null,
		get length() {
			return map.size;
		},
	};
}

function clientDeps(fetchImpl: typeof fetch) {
	return {
		tokenStore: new MemoryTokenStore("t0k3n"),
		settings: SETTINGS,
		fetchImpl,
	};
}

beforeEach(() => {
	vi.stubGlobal("localStorage", createStorage());
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("cloud drafts in client mode", () => {
	it("round-trips a draft through localStorage and keeps the device label", async () => {
		const deps = clientDeps(vi.fn() as unknown as typeof fetch);
		const saved = await saveCloudDraft(
			{ slug: "demo", title: "T", content: "Body" },
			deps,
		);
		expect(saved.success).toBe(true);
		const loaded = await loadCloudDraft("demo", deps);
		expect(loaded).toMatchObject({
			success: true,
			draft: {
				slug: "demo",
				title: "T",
				content: "Body",
				device: "admin-client",
			},
		});
		if (saved.success) {
			expect((loaded as { draft: { savedAt: number } }).draft.savedAt).toBe(
				saved.savedAt,
			);
		}
	});

	it("deletes a draft and reports null afterwards", async () => {
		const deps = clientDeps(vi.fn() as unknown as typeof fetch);
		await saveCloudDraft({ slug: "", title: "New" }, deps);
		const removed = await deleteCloudDraft("", deps);
		expect(removed.success).toBe(true);
		const loaded = await loadCloudDraft("", deps);
		expect(loaded).toEqual({ success: true, draft: null });
	});

	it("falls back to the server API without a token", async () => {
		const fetchMock = vi.fn(async (input: string | URL) => {
			expect(String(input)).toBe("/api/admin/draft/?slug=demo");
			return jsonResponse({ success: true, draft: { title: "Server" } });
		});
		vi.stubGlobal("fetch", fetchMock);
		const loaded = await loadCloudDraft("demo", {
			tokenStore: new MemoryTokenStore(),
			settings: null,
		});
		expect(fetchMock).toHaveBeenCalledOnce();
		expect(loaded).toMatchObject({ success: true, draft: { title: "Server" } });
	});
});

describe("export bundle in client mode", () => {
	it("collects posts and referenced images with a manifest", async () => {
		const files = new Map<string, string>([
			[
				"src/content/posts/one.md",
				"---\ntitle: One\n---\n\n![](./images/pic.png)\n\n![](/images/missing.png)",
			],
			["src/content/posts/images/pic.png", "PIC"],
		]);
		const fetchImpl = vi.fn(async (input: string | URL) => {
			const url = String(input);
			if (url.includes("/contents/src/content/posts?")) {
				return jsonResponse([
					{
						name: "one.md",
						path: "src/content/posts/one.md",
						type: "file",
						sha: "s1",
						size: 10,
					},
					{
						name: "images",
						path: "src/content/posts/images",
						type: "dir",
						sha: "d1",
						size: 0,
					},
				]);
			}
			if (url.includes("/contents/src/content/posts/images?")) {
				return jsonResponse([
					{
						name: "pic.png",
						path: "src/content/posts/images/pic.png",
						type: "file",
						sha: "s2",
						size: 3,
					},
				]);
			}
			const match = url.match(/\/contents\/(.+?)(?:\?ref=.*)?$/);
			const path = decodeURIComponent(match?.[1] ?? "");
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
		});
		const result = await loadExportBundle(clientDeps(fetchImpl));
		expect(result.success).toBe(true);
		if (!result.success) return;
		expect(result.posts).toHaveLength(1);
		expect(result.posts[0]).toMatchObject({
			slug: "one",
			filePath: "src/content/posts/one.md",
		});
		expect(result.assets).toHaveLength(1);
		expect(result.assets[0].source).toBe("src/content/posts/images/pic.png");
		expect(result.assets[0].data).toBe(b64("PIC"));
		expect(result.manifest.assetMap["src/content/posts/images/pic.png"]).toBe(
			result.assets[0].path,
		);
	});

	it("falls back to the server API without a token", async () => {
		const fetchMock = vi.fn(async (input: string | URL) => {
			expect(String(input)).toBe("/api/admin/export-bundle/");
			return jsonResponse({
				success: true,
				posts: [],
				assets: [],
				manifest: {},
			});
		});
		vi.stubGlobal("fetch", fetchMock);
		const result = await loadExportBundle({
			tokenStore: new MemoryTokenStore(),
			settings: null,
		});
		expect(fetchMock).toHaveBeenCalledOnce();
		expect(result).toMatchObject({ success: true, posts: [] });
	});
});
