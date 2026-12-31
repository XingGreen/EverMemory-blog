import { expressiveCodeConfig, plantumlConfig, siteConfig } from "@/config";
import {
	isAbsoluteAsset,
	joinAssetPath,
	postDirOf,
} from "@/utils/admin-asset-url";
import {
	renderMarkdown,
	setMarkdownRenderConfig,
} from "@/utils/markdown-renderer";
import { renderMdxFallback } from "@/utils/mdx-fallback";
import { renderMdxRuntime } from "@/utils/mdx-runtime";
import { createTokenStore } from "./auth/token";
import { readSettings } from "./settings";

export type PreviewInput = {
	content: string;
	filePath?: string;
	mdx?: boolean;
};

export type PreviewResult =
	| { success: true; html: string }
	| { success: false; message: string };

let renderConfigApplied = false;

function ensureRenderConfig(): void {
	if (renderConfigApplied) return;
	setMarkdownRenderConfig({
		expressiveCode: expressiveCodeConfig,
		plantuml: plantumlConfig,
		site: siteConfig,
	});
	renderConfigApplied = true;
}

/** Point relative image sources at raw GitHub files for the configured repo. */
export function rewriteClientAssetSrc(
	html: string,
	filePath: string | undefined,
	repo: { owner: string; repo: string; branch: string },
): string {
	return html.replace(
		/(\ssrc=)(["'])([^"']+)\2/gi,
		(match, prefix: string, quote: string, value: string) => {
			const trimmed = value.trim();
			if (!trimmed || isAbsoluteAsset(trimmed)) return match;
			const resolved = joinAssetPath(postDirOf(filePath), trimmed);
			const url = `https://raw.githubusercontent.com/${repo.owner}/${repo.repo}/${repo.branch}/${resolved}`;
			return `${prefix}${quote}${url}${quote}`;
		},
	);
}

/**
 * Render a post preview. Client mode renders locally with the same pipeline
 * as the site (MD via markdown-renderer, MDX via evaluate with flatten
 * fallback); without a token it falls back to /api/admin/preview/.
 */
export async function previewContent(
	input: PreviewInput,
	options: { signal?: AbortSignal } = {},
): Promise<PreviewResult> {
	const token = await createTokenStore().get();
	const settings = readSettings();
	if (!token || !settings) {
		const response = await fetch("/api/admin/preview/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(input),
			signal: options.signal,
		});
		return (await response.json()) as PreviewResult;
	}
	try {
		ensureRenderConfig();
		const isMdx =
			input.mdx === true || /\.mdx$/i.test((input.filePath ?? "").trim());
		let html: string;
		if (isMdx) {
			try {
				html = await renderMdxRuntime(input.content);
			} catch {
				html = await renderMdxFallback(input.content);
			}
		} else {
			html = await renderMarkdown(input.content);
		}
		return {
			success: true,
			html: rewriteClientAssetSrc(html, input.filePath, settings),
		};
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return { success: false, message };
	}
}
