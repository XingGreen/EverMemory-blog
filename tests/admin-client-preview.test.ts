import { afterEach, describe, expect, it, vi } from "vitest";
import {
	previewContent,
	rewriteClientAssetSrc,
} from "../src/lib/admin-client/preview";

function jsonResponse(body: unknown, status = 200) {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

function createStorage() {
	const map = new Map<string, string>();
	return {
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => void map.set(key, value),
		removeItem: (key: string) => void map.delete(key),
	};
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("rewriteClientAssetSrc", () => {
	it("maps relative image sources to raw GitHub URLs", () => {
		const html =
			'<p><img src="./images/pic.png"><img src="https://x.example/a.png"></p>';
		const out = rewriteClientAssetSrc(html, "src/content/posts/demo.md", {
			owner: "octo",
			repo: "blog",
			branch: "main",
		});
		expect(out).toContain(
			"https://raw.githubusercontent.com/octo/blog/main/src/content/posts/images/pic.png",
		);
		expect(out).toContain('src="https://x.example/a.png"');
	});
});

describe("previewContent", () => {
	it("falls back to the server preview API without a token", async () => {
		const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
			expect(String(input)).toBe("/api/admin/preview/");
			expect(init?.method).toBe("POST");
			return jsonResponse({ success: true, html: "<p>server</p>" });
		});
		vi.stubGlobal("fetch", fetchMock);
		const result = await previewContent({ content: "# Hello" });
		expect(fetchMock).toHaveBeenCalledOnce();
		expect(result).toEqual({ success: true, html: "<p>server</p>" });
	});

	it("renders markdown locally in client mode", async () => {
		const storage = createStorage();
		storage.setItem("evermemory.admin.token", "t0k3n");
		storage.setItem(
			"evermemory.admin.repo",
			JSON.stringify({ owner: "octo", repo: "blog", branch: "main" }),
		);
		vi.stubGlobal("localStorage", storage);
		const result = await previewContent({
			content: "# Hello\n\n![x](./images/pic.png)",
			filePath: "src/content/posts/demo.md",
		});
		expect(result.success).toBe(true);
		if (!result.success) return;
		expect(result.html).toContain("<h1");
		expect(result.html).toContain(
			"https://raw.githubusercontent.com/octo/blog/main/src/content/posts/images/pic.png",
		);
	});
});
