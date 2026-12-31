import { AdminError, type AdminErrorCode } from "../errors";

export type FetchLike = (
	input: string,
	init?: RequestInit,
) => Promise<Response>;

export type GitHubClientOptions = {
	token: string;
	fetchImpl?: FetchLike;
	apiBase?: string;
};

const API_VERSION = "2022-11-28";

function codeForStatus(status: number): AdminErrorCode {
	if (status === 401) return "unauthorized";
	if (status === 403) return "forbidden";
	if (status === 404) return "not_found";
	if (status === 409) return "conflict";
	if (status === 422) return "validation";
	if (status === 429) return "rate_limited";
	return "unknown";
}

function messageFromBody(body: unknown, fallback: string): string {
	if (body && typeof body === "object" && "message" in body) {
		const message = (body as { message?: unknown }).message;
		if (typeof message === "string" && message.trim()) return message;
	}
	return fallback;
}

/**
 * Minimal GitHub REST client for the browser/Capacitor admin.
 * Auth is a user-supplied token; there is no server-side session.
 */
export class GitHubClient {
	readonly token: string;
	readonly fetchImpl: FetchLike;
	readonly apiBase: string;

	constructor(options: GitHubClientOptions) {
		this.token = options.token;
		this.fetchImpl = options.fetchImpl ?? fetch;
		this.apiBase = (options.apiBase ?? "https://api.github.com").replace(
			/\/$/,
			"",
		);
	}

	async request<T>(path: string, init: RequestInit = {}): Promise<T> {
		const url = `${this.apiBase}${path}`;
		const headers = new Headers(init.headers);
		headers.set("Accept", "application/vnd.github+json");
		headers.set("Authorization", `Bearer ${this.token}`);
		headers.set("X-GitHub-Api-Version", API_VERSION);
		if (init.body !== undefined && !headers.has("Content-Type")) {
			headers.set("Content-Type", "application/json");
		}

		let response: Response;
		try {
			response = await this.fetchImpl(url, { ...init, headers });
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			throw new AdminError(`GitHub request failed: ${message}`, "network");
		}

		const text = await response.text();
		let parsed: unknown;
		if (text) {
			try {
				parsed = JSON.parse(text);
			} catch {
				parsed = undefined;
			}
		}

		if (!response.ok) {
			const remaining = response.headers.get("x-ratelimit-remaining");
			const code =
				response.status === 403 && remaining === "0"
					? "rate_limited"
					: codeForStatus(response.status);
			const fallback = `GitHub API error (${response.status})`;
			throw new AdminError(
				messageFromBody(parsed, fallback),
				code,
				response.status,
			);
		}

		return parsed as T;
	}

	async requestJson<T>(
		method: string,
		path: string,
		body?: unknown,
	): Promise<T> {
		return this.request<T>(path, {
			method,
			body: body === undefined ? undefined : JSON.stringify(body),
		});
	}
}
