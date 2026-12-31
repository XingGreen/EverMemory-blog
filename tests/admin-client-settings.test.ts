import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryTokenStore } from "../src/lib/admin-client/auth/token";
import {
	clearSettings,
	configureClient,
	isClientMode,
	readSettings,
	writeSettings,
} from "../src/lib/admin-client/settings";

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

beforeEach(() => {
	vi.stubGlobal("localStorage", createStorage());
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("client settings", () => {
	it("round-trips repository settings", () => {
		expect(readSettings()).toBeNull();
		writeSettings({ owner: "octo", repo: "blog", branch: "main" });
		expect(readSettings()).toEqual({
			owner: "octo",
			repo: "blog",
			branch: "main",
		});
		clearSettings();
		expect(readSettings()).toBeNull();
	});

	it("isClientMode requires both token and settings", async () => {
		const store = new MemoryTokenStore();
		expect(await isClientMode(store)).toBe(false);
		await store.set("t");
		expect(await isClientMode(store)).toBe(false);
		writeSettings({ owner: "octo", repo: "blog", branch: "main" });
		expect(await isClientMode(store)).toBe(true);
	});

	it("configureClient verifies the token before persisting", async () => {
		const store = new MemoryTokenStore();
		const fetchImpl = vi.fn(async (input: string | URL) => {
			expect(String(input)).toContain("/user");
			return jsonResponse({ login: "octo", name: "Octo", avatar_url: null });
		});
		const result = await configureClient(
			{ token: " t0k3n ", owner: "octo", repo: "blog", branch: "" },
			{ tokenStore: store, fetchImpl },
		);
		expect(result).toMatchObject({
			success: true,
			user: { login: "octo", name: "Octo" },
		});
		expect(await store.get()).toBe("t0k3n");
		expect(readSettings()).toEqual({
			owner: "octo",
			repo: "blog",
			branch: "main",
		});
	});

	it("does not persist anything when verification fails", async () => {
		const store = new MemoryTokenStore();
		const fetchImpl = vi.fn(async () =>
			jsonResponse({ message: "Bad credentials" }, 401),
		);
		const result = await configureClient(
			{ token: "bad", owner: "octo", repo: "blog", branch: "main" },
			{ tokenStore: store, fetchImpl },
		);
		expect(result).toMatchObject({
			success: false,
			message: "Bad credentials",
		});
		expect(await store.get()).toBeNull();
		expect(readSettings()).toBeNull();
	});

	it("sets the non-secret client marker cookie on connect and clears it on reset", async () => {
		const fakeDocument = { cookie: "" };
		vi.stubGlobal("document", fakeDocument);
		const fetchImpl = vi.fn(async () =>
			jsonResponse({ login: "octo", name: null, avatar_url: null }),
		);
		await configureClient(
			{ token: "t", owner: "octo", repo: "blog", branch: "main" },
			{ tokenStore: new MemoryTokenStore(), fetchImpl },
		);
		expect(fakeDocument.cookie).toContain("evermemory_admin_client=1");
		expect(fakeDocument.cookie).not.toContain("t0k3n");
		clearSettings();
		expect(fakeDocument.cookie).toContain("evermemory_admin_client=;");
	});

	it("sets the non-secret client marker cookie on connect and clears it on reset", async () => {
		const fakeDocument = { cookie: "" };
		vi.stubGlobal("document", fakeDocument);
		const fetchImpl = vi.fn(async () =>
			jsonResponse({ login: "octo", name: null, avatar_url: null }),
		);
		await configureClient(
			{ token: "t", owner: "octo", repo: "blog", branch: "main" },
			{ tokenStore: new MemoryTokenStore(), fetchImpl },
		);
		expect(fakeDocument.cookie).toContain("evermemory_admin_client=1");
		expect(fakeDocument.cookie).not.toContain("t0k3n");
		clearSettings();
		expect(fakeDocument.cookie).toContain("evermemory_admin_client=;");
	});

	it("rejects missing fields before calling GitHub", async () => {
		const fetchImpl = vi.fn();
		const result = await configureClient(
			{ token: "", owner: "octo", repo: "blog", branch: "main" },
			{ tokenStore: new MemoryTokenStore(), fetchImpl },
		);
		expect(result.success).toBe(false);
		expect(fetchImpl).not.toHaveBeenCalled();
	});
});
