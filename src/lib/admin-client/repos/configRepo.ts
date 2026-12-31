import { getConfigItem } from "@utils/admin-settings";
import {
	collectComments,
	matchClosingBrace,
	serializeValue,
} from "@utils/config-serializer";
import { AdminError } from "../errors";
import type { GitHubClient } from "../github/client";
import { ContentsApi } from "../github/contents";
import type { CommitResult, ConfigSnapshot, RepoRef } from "../types";

export type ConfigRepoOptions = {
	client: GitHubClient;
	repo: RepoRef;
	snapshotUrl?: string;
	fetchImpl?: (input: string, init?: RequestInit) => Promise<Response>;
};

/**
 * Rewrite one exported config object while keeping imports, other exports and
 * inline comments. Mirrors the server-side buildConfigSource in config-io.ts so
 * the browser writes the same file bytes.
 */
export function buildConfigSource(
	item: { exportName: string; typeName: string },
	source: string,
	data: unknown,
): string {
	const marker = `export const ${item.exportName}`;
	const index = source.indexOf(marker);
	const prefix = index >= 0 ? source.slice(0, index) : "";
	const openIndex = index >= 0 ? source.indexOf("{", index) : -1;
	let comments: Map<string, string[]> | undefined;
	let closeIndex = -1;
	if (openIndex >= 0) {
		closeIndex = matchClosingBrace(source, openIndex);
		if (closeIndex > openIndex) {
			const literal = source.slice(openIndex, closeIndex + 1);
			comments = collectComments(literal);
		}
	}
	const body = serializeValue(data, "", comments, "");
	const suffix =
		openIndex >= 0 && closeIndex > openIndex
			? source.slice(closeIndex + 1)
			: "";
	const tail = suffix || ";\n";
	return `${prefix}export const ${item.exportName}: ${item.typeName} = ${body}${tail}`;
}

export class ConfigRepo {
	private readonly contents: ContentsApi;
	private readonly snapshotUrl: string;
	private readonly fetchImpl: (
		input: string,
		init?: RequestInit,
	) => Promise<Response>;

	constructor(options: ConfigRepoOptions) {
		this.contents = new ContentsApi(options.client, options.repo);
		this.snapshotUrl = options.snapshotUrl ?? "/admin-config.json";
		this.fetchImpl = options.fetchImpl ?? fetch;
	}

	private itemFor(key: string) {
		const item = getConfigItem(key);
		if (!item) throw new AdminError(`Unknown config key: ${key}`, "not_found");
		return item;
	}

	async getConfigSnapshot(): Promise<ConfigSnapshot> {
		let response: Response;
		try {
			response = await this.fetchImpl(this.snapshotUrl);
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			throw new AdminError(`Config snapshot failed: ${message}`, "network");
		}
		if (!response.ok) {
			throw new AdminError(
				`Config snapshot unavailable (${response.status})`,
				"not_found",
				response.status,
			);
		}
		return (await response.json()) as ConfigSnapshot;
	}

	async getConfig(key: string): Promise<unknown> {
		const snapshot = await this.getConfigSnapshot();
		if (!(key in snapshot)) {
			throw new AdminError(
				`Config key missing from snapshot: ${key}`,
				"not_found",
			);
		}
		return snapshot[key];
	}

	async getConfigSource(key: string): Promise<string> {
		const item = this.itemFor(key);
		const file = await this.contents.getFile(item.file);
		return file.content;
	}

	async saveConfig(key: string, value: unknown): Promise<CommitResult> {
		const item = this.itemFor(key);
		const file = await this.contents.getFile(item.file);
		const content =
			item.kind === "html"
				? String(value)
				: buildConfigSource(item, file.content, value);
		return this.contents.putFile({
			path: item.file,
			content,
			message: `update config (${key}) via admin`,
			sha: file.sha,
		});
	}
}

export function createConfigRepo(options: ConfigRepoOptions): ConfigRepo {
	return new ConfigRepo(options);
}
