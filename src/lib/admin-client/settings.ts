import { createTokenStore, type TokenStore, verifyToken } from "./auth/token";
import { GitHubClient } from "./github/client";
import type { GitHubUser, RepoRef } from "./types";

export const REPO_SETTINGS_KEY = "evermemory.admin.repo";

export type AdminSettings = RepoRef;

/** Read the configured repository coordinates from localStorage. */
export function readSettings(): AdminSettings | null {
	if (typeof localStorage === "undefined") return null;
	try {
		const raw = localStorage.getItem(REPO_SETTINGS_KEY);
		if (!raw) return null;
		const parsed = JSON.parse(raw) as Partial<AdminSettings>;
		if (!parsed.owner || !parsed.repo || !parsed.branch) return null;
		return { owner: parsed.owner, repo: parsed.repo, branch: parsed.branch };
	} catch {
		return null;
	}
}

export function writeSettings(settings: AdminSettings): void {
	if (typeof localStorage === "undefined") return;
	localStorage.setItem(
		REPO_SETTINGS_KEY,
		JSON.stringify({
			owner: settings.owner,
			repo: settings.repo,
			branch: settings.branch,
		}),
	);
}

export function clearSettings(): void {
	if (typeof localStorage === "undefined") return;
	localStorage.removeItem(REPO_SETTINGS_KEY);
}

/** Client mode is active once both a token and repository settings exist. */
export async function isClientMode(
	tokenStore: TokenStore = createTokenStore(),
): Promise<boolean> {
	const token = await tokenStore.get();
	return Boolean(token && readSettings());
}

export type ConfigureClientInput = {
	token: string;
	owner: string;
	repo: string;
	branch: string;
};

export type ConfigureClientDeps = {
	tokenStore?: TokenStore;
	fetchImpl?: typeof fetch;
};

/**
 * Validate the token against GitHub and persist token + repository settings.
 * Nothing is saved unless the token verifies.
 */
export async function configureClient(
	input: ConfigureClientInput,
	deps: ConfigureClientDeps = {},
): Promise<
	{ success: true; user: GitHubUser } | { success: false; message: string }
> {
	const token = input.token.trim();
	const owner = input.owner.trim();
	const repo = input.repo.trim();
	const branch = input.branch.trim() || "main";
	if (!token) return { success: false, message: "缺少 GitHub 令牌" };
	if (!owner || !repo)
		return { success: false, message: "缺少仓库 owner / repo" };
	const client = new GitHubClient({ token, fetchImpl: deps.fetchImpl });
	try {
		const user = await verifyToken(client);
		const tokenStore = deps.tokenStore ?? createTokenStore();
		await tokenStore.set(token);
		writeSettings({ owner, repo, branch });
		return { success: true, user };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return { success: false, message };
	}
}
