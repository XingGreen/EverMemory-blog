import type { GitHubClient } from "../github/client";
import type { GitHubUser } from "../types";

export interface TokenStore {
	get(): Promise<string | null>;
	set(token: string): Promise<void>;
	clear(): Promise<void>;
}

export class MemoryTokenStore implements TokenStore {
	private token: string | null;

	constructor(initial: string | null = null) {
		this.token = initial;
	}

	async get(): Promise<string | null> {
		return this.token;
	}

	async set(token: string): Promise<void> {
		this.token = token;
	}

	async clear(): Promise<void> {
		this.token = null;
	}
}

/** Web/PWA store; the Capacitor build swaps this for a Keystore-backed store. */
export class LocalStorageTokenStore implements TokenStore {
	private readonly key: string;

	constructor(key = "evermemory.admin.token") {
		this.key = key;
	}

	async get(): Promise<string | null> {
		if (typeof localStorage === "undefined") return null;
		return localStorage.getItem(this.key);
	}

	async set(token: string): Promise<void> {
		if (typeof localStorage === "undefined") return;
		localStorage.setItem(this.key, token);
	}

	async clear(): Promise<void> {
		if (typeof localStorage === "undefined") return;
		localStorage.removeItem(this.key);
	}
}

export function createTokenStore(key?: string): TokenStore {
	if (typeof localStorage !== "undefined")
		return new LocalStorageTokenStore(key);
	return new MemoryTokenStore();
}

type UserResponse = {
	login: string;
	name?: string | null;
	avatar_url?: string | null;
};

export async function verifyToken(client: GitHubClient): Promise<GitHubUser> {
	const user = await client.request<UserResponse>("/user");
	return {
		login: user.login,
		name: user.name ?? null,
		avatarUrl: user.avatar_url ?? null,
	};
}
