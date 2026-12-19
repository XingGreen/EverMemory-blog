/**
 * 带超时的 fetch 封装。
 *
 * 浏览器原生 fetch 没有默认超时：服务端卡住、代理挂起或连接半开时，
 * Promise 会一直 pending，调用方的 loading 状态也就永远无法结束。
 *
 * 注意：不能只依赖 AbortController 让 fetch 自己 reject——某些环境
 * （代理、polyfill、测试桩或响应头已返回但正文卡住）下 abort 不会让
 * 当前 Promise 结束。这里用 Promise.race 保证到点一定 reject，同时
 * 读取完整响应体，让「响应头已返回、正文一直不结束」也纳入超时。
 */
export class FetchTimeoutError extends Error {
	readonly timeoutMs: number;

	constructor(timeoutMs: number) {
		super(`请求超时（${Math.round(timeoutMs / 1000)} 秒）`);
		this.name = "FetchTimeoutError";
		this.timeoutMs = timeoutMs;
	}
}

export async function fetchWithTimeout(
	input: Parameters<typeof fetch>[0],
	init: Parameters<typeof fetch>[1] = {},
	timeoutMs = 15_000,
): Promise<Response> {
	const controller = new AbortController();
	const external = init?.signal;
	const onExternalAbort = () => controller.abort();
	if (external) {
		if (external.aborted) controller.abort();
		else external.addEventListener("abort", onExternalAbort, { once: true });
	}

	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeoutPromise = new Promise<never>((_, reject) => {
		timer = setTimeout(() => {
			controller.abort();
			reject(new FetchTimeoutError(timeoutMs));
		}, timeoutMs);
	});

	const requestPromise = (async () => {
		const response = await fetch(input, { ...init, signal: controller.signal });
		// 把正文也读进超时窗口内，避免 headers 已到、body 卡住时永久等待
		const body = await response.text();
		return new Response(body, {
			status: response.status,
			statusText: response.statusText,
			headers: response.headers,
		});
	})();
	// 超时先判负后，底层请求迟到的 reject 不应变成 unhandled rejection
	requestPromise.catch(() => {});

	try {
		return await Promise.race([requestPromise, timeoutPromise]);
	} finally {
		if (timer !== undefined) clearTimeout(timer);
		external?.removeEventListener("abort", onExternalAbort);
	}
}
