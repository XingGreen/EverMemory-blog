import fs from "node:fs";
import path from "node:path";
import { requireAuth } from "@/utils/auth";
import { isValidPostSlug } from "@/utils/github-app";
import { getStoredDraft } from "@/utils/post-draft-store";
import { getStorageProvider } from "@/utils/providers/registry";
import { findRuntimePost, parsePostFrontmatter } from "@/utils/runtime-posts";

export const prerender = false;

export async function GET({ request, url }) {
	const auth = await requireAuth(request);
	if (!auth.authenticated && auth.response) {
		return auth.response;
	}

	try {
		const slug = url.searchParams.get("slug");

		if (!slug) {
			return new Response(
				JSON.stringify({ success: false, message: "缺少文章标识" }),
				{ status: 400, headers: { "Content-Type": "application/json" } },
			);
		}

		if (!isValidPostSlug(slug)) {
			return new Response(
				JSON.stringify({ success: false, message: "文章标识不合法" }),
				{ status: 400, headers: { "Content-Type": "application/json" } },
			);
		}

		const post = await findRuntimePost(slug);
		/* 只在运行时文章里找不到时才查云端草稿：草稿不参与构建，线上它只能存在于 KV */
		const storedDraft = post ? null : await getStoredDraft(slug);

		if (!post && !storedDraft) {
			return new Response(
				JSON.stringify({ success: false, message: "文章不存在" }),
				{ status: 404, headers: { "Content-Type": "application/json" } },
			);
		}

		/* 先解析真实路径：可能是 .md，也可能是 .mdx（运行时扫描两种都收）。
		   云端草稿自带路径，直接沿用，避免按 slug 猜错扩展名。 */
		const storage = getStorageProvider();
		const resolved = post?.filePath ?? storedDraft?.filePath ?? null;

		/* 本地可读就读盘；只读部署（Vercel / Workers）下项目目录没有源码，回源 GitHub；
		   两边都没有时用云端草稿 —— 这正是「线上打不开草稿」的修复点。

		   readFailure 单独记「回源失败」这一种情况：断网、GitHub 5xx、token 失效
		   都会走到这里，此时文件很可能是存在的。把它和「确实没有这个文件」
		   混成一个 404「文章文件不存在」，用户会以为文章被删了，
		   而不是「网断了，再试一次」。 */
		let raw: string | null = null;
		let readFailure = false;
		if (resolved) {
			const localPath = path.resolve(process.cwd(), resolved);
			if (fs.existsSync(localPath)) {
				raw = fs.readFileSync(localPath, "utf-8");
			} else {
				const read = await storage.readFile(resolved);
				if (read.ok) raw = read.content;
				else readFailure = true;
			}
		}
		if (raw === null && storedDraft) raw = storedDraft.content;

		if (raw === null) {
			if (readFailure) {
				/* 不在这里写中文文案：后端没有语言上下文，文案由前端按当前语言给。
				   只回一个 retryable 标记，让前端区分「网络问题」与「文件不存在」。 */
				return new Response(
					JSON.stringify({ success: false, retryable: true }),
					{ status: 503, headers: { "Content-Type": "application/json" } },
				);
			}
			return new Response(
				JSON.stringify({ success: false, message: "文章文件不存在" }),
				{ status: 404, headers: { "Content-Type": "application/json" } },
			);
		}

		/* 单篇下载：原样吐回文件内容，不重建 frontmatter。
		   重建会改写引号、字段顺序和 tags 的写法，下载下来的就不再是仓库里那份。 */
		if (url.searchParams.get("raw") === "1") {
			const ext = resolved?.toLowerCase().endsWith(".mdx") ? "mdx" : "md";
			return new Response(raw, {
				status: 200,
				headers: {
					"Content-Type": "text/markdown; charset=utf-8",
					"Content-Disposition": `attachment; filename="${slug}.${ext}"`,
				},
			});
		}

		const frontmatterEnd = raw.indexOf("---", 3);
		const bodyContent =
			frontmatterEnd !== -1 ? raw.slice(frontmatterEnd + 3).trim() : raw;

		/* 集合命中时用 Astro 已解析好的元数据；云端草稿没有集合条目，
		   现场解析 frontmatter 补齐同样的字段 */
		let meta: {
			title: string;
			author: string;
			category: string;
			tags: string[];
			published: string;
			updated: string;
			draft: boolean;
			description: string;
			image: string;
			pinned: boolean;
			lang: string;
			licenseName: string;
			licenseUrl: string;
			sourceLink: string;
			comment: boolean;
			password: string;
			passwordHint: string;
		};

		if (post) {
			meta = {
				title: post.data.title,
				author: post.data.author || "",
				category: post.data.category || "",
				tags: post.data.tags || [],
				published: post.data.published?.toISOString().split("T")[0] ?? "",
				updated: post.data.updated?.toISOString().split("T")[0] ?? "",
				draft: post.data.draft || false,
				description: post.data.description || "",
				image: post.data.image || "",
				pinned: post.data.pinned || false,
				lang: post.data.lang || "",
				licenseName: post.data.licenseName || "",
				licenseUrl: post.data.licenseUrl || "",
				sourceLink: post.data.sourceLink || "",
				comment: post.data.comment !== false,
				password: post.data.password || "",
				passwordHint: post.data.passwordHint || "",
			};
		} else {
			const parsed = parsePostFrontmatter(raw);
			const asDate = (value: string): string => value.slice(0, 10);
			meta = {
				title: parsed.scalars.title ?? "",
				author: parsed.scalars.author ?? "",
				category: parsed.scalars.category ?? "",
				tags: parsed.tags,
				published: asDate(parsed.scalars.published ?? ""),
				updated: asDate(parsed.scalars.updated ?? ""),
				draft: parsed.scalars.draft === "true",
				description: parsed.scalars.description ?? "",
				image: parsed.scalars.image ?? "",
				pinned: parsed.scalars.pinned === "true",
				lang: parsed.scalars.lang ?? "",
				licenseName: parsed.scalars.licenseName ?? "",
				licenseUrl: parsed.scalars.licenseUrl ?? "",
				sourceLink: parsed.scalars.sourceLink ?? "",
				comment: parsed.scalars.comment !== "false",
				password: parsed.scalars.password ?? "",
				passwordHint: parsed.scalars.passwordHint ?? "",
			};
		}

		return new Response(
			JSON.stringify({
				success: true,
				content: bodyContent,
				frontmatter: meta,
				filePath: resolved ?? undefined,
				/* 云端草稿读出来的：前端可据此提示「当前内容来自云端」 */
				cloud: Boolean(storedDraft),
			}),
			{ status: 200, headers: { "Content-Type": "application/json" } },
		);
	} catch (error) {
		console.error(
			"[Admin PostContent] Exception:",
			error instanceof Error ? error.stack : error,
		);
		return new Response(
			JSON.stringify({
				success: false,
				message: "获取文章内容失败",
			}),
			{ status: 500, headers: { "Content-Type": "application/json" } },
		);
	}
}
