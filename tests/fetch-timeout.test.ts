import { afterEach, describe, expect, it, vi } from "vitest";
import { FetchTimeoutError, fetchWithTimeout } from "@/utils/fetch-timeout";

describe("fetchWithTimeout", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("正常返回时透传响应", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })),
		);
		const res = await fetchWithTimeout("/api/x", {}, 1000);
		expect(res.status).toBe(200);
		await expect(res.json()).resolves.toEqual({ ok: true });
	});

	it("超时后中断请求并抛出 FetchTimeoutError", async () => {
		const fetchMock = vi.fn(
			(_input: RequestInfo | URL, init?: RequestInit) =>
				new Promise<Response>((_resolve, reject) => {
					init?.signal?.addEventListener("abort", () => {
						reject(new DOMException("Aborted", "AbortError"));
					});
				}),
		);
		vi.stubGlobal("fetch", fetchMock);

		await expect(fetchWithTimeout("/api/x", {}, 20)).rejects.toBeInstanceOf(
			FetchTimeoutError,
		);
		const passedInit = fetchMock.mock.calls[0]?.[1];
		expect(passedInit?.signal?.aborted).toBe(true);
	});


	it("即使 fetch 忽略 abort 也一定在超时后 reject", async () => {
		const fetchMock = vi.fn(() => new Promise<Response>(() => {}));
		vi.stubGlobal("fetch", fetchMock);

		await expect(fetchWithTimeout("/api/hang", {}, 20)).rejects.toBeInstanceOf(
			FetchTimeoutError,
		);
	});

	it("响应头返回但正文卡住时同样超时", async () => {
		const body = new ReadableStream({
			start() {
				// 永不 close：模拟正文一直不结束
			},
		});
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response(body, { status: 200 })),
		);

		await expect(fetchWithTimeout("/api/stream", {}, 20)).rejects.toBeInstanceOf(
			FetchTimeoutError,
		);
	});

	it("外部取消不会被误报为超时", async () => {
		const controller = new AbortController();
		vi.stubGlobal(
			"fetch",
			vi.fn(
				(_input: RequestInfo | URL, init?: RequestInit) =>
					new Promise<Response>((_resolve, reject) => {
						init?.signal?.addEventListener("abort", () => {
							reject(new DOMException("Aborted", "AbortError"));
						});
					}),
			),
		);

		const pending = fetchWithTimeout("/api/x", { signal: controller.signal }, 1000);
		controller.abort();
		await expect(pending).rejects.toMatchObject({ name: "AbortError" });
	});
});
