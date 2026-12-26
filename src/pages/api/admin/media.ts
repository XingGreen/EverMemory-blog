/**
 * 媒体库：列出、上传、重命名、删除。
 *
 * 存盘位置沿用项目既有约定，不另起一套：
 *   - 文章配图 → `src/content/posts/images/`
 *   - 站点资源 → `public/`
 * 两者都在 `post-asset` 的 ALLOWED_PREFIXES 里，所以列表出来的文件
 * 本身就能通过 `/api/admin/post-asset/` 取到，不必再开一条取图链路。
 *
 * 与 `post-asset` 的分工：那个端点按「单文件路径」取/写，供正文渲染与导入使用；
 * 这里是「目录级」操作，供媒体库页使用。职责不重叠。
 */

import { getCollection } from "astro:content";
import fs from "node:fs";
import path from "node:path";
import { requireAuth } from "@/utils/auth";
import { IS_PROD_BUILD } from "@/utils/env";
import { imageSize } from "@/utils/image-size";

export const prerender = false;

/** 媒体库管理的三个根；相对仓库根
 *  - posts：文章配图
 *  - public：站点静态资源（含 favicon）
 *  - assets：src 主图片资源库（壁纸 / 头像 / 封面 / Logo，走 Astro 构建优化）
 */
const ROOTS = {
	posts: "src/content/posts/images",
	public: "public",
	assets: "src/assets",
} as const;

type RootKey = keyof typeof ROOTS;

/** 允许上传的类型：与前台可渲染的图片格式一致（含站点图标用的 .ico） */
const ALLOWED_EXT = new Set([
	".avif",
	".webp",
	".png",
	".jpg",
	".jpeg",
	".gif",
	".svg",
	".ico",
]);

const MIME_BY_EXT: Record<string, string> = {
	".avif": "image/avif",
	".webp": "image/webp",
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".gif": "image/gif",
	".svg": "image/svg+xml",
	".ico": "image/x-icon",
};

interface MediaItem {
	/** 仓库内相对路径，可直接喂给 post-asset */
	path: string;
	/** 展示用文件名 */
	name: string;
	/** 字节数 */
	size: number;
	/** 最后修改时间（毫秒） */
	mtime: number;
	/** 所属根，前端据此决定插入正文时用哪种路径写法 */
	root: RootKey;
	/** 被哪些文章引用：正文里出现该文件名，或作为封面 */
	usedBy: string[];
	/** 原图像素尺寸；读不出时为 null（参考项目的详情面板会显示它） */
	width: number | null;
	height: number | null;
}

function isRootKey(value: string): value is RootKey {
	return value === "posts" || value === "public" || value === "assets";
}

/** 把用户给的相对名拼成仓库内路径，并拒绝任何跳出根的尝试 */
function resolveInRoot(root: RootKey, name: string): string | null {
	const clean = name
		.replace(/\\/g, "/")
		.split("/")
		.filter((s) => s && s !== "." && s !== "..")
		.join("/");
	if (!clean) return null;
	const ext = path.extname(clean).toLowerCase();
	if (!ALLOWED_EXT.has(ext)) return null;
	return `${ROOTS[root]}/${clean}`;
}

/**
 * 统计每张图被哪些文章引用。
 *
 * 参考 flare-stack-blog 的 withUsage：它用 PostMediaTable 关联表记录
 * 「图 → 文章」的关系，媒体库据此显示「被 N 篇文章使用」并支持筛出未使用的图。
 * 本项目没有数据库，改用内容集合现算——文章量在几十篇量级，一次遍历足够快，
 * 且不需要为引用关系维护一张会与正文脱节的表。
 *
 * 判据两条，任一条命中即算引用：
 *   ① 正文里出现该文件名（`./images/x.png`、`/images/x.png` 都覆盖）
 *   ② frontmatter 的 image 字段指向它（封面）
 */
async function buildUsageMap(): Promise<Map<string, string[]>> {
	const usage = new Map<string, string[]>();
	let posts: Awaited<ReturnType<typeof getCollection<"posts">>>;
	try {
		posts = await getCollection("posts");
	} catch {
		// 内容集合不可用（例如纯 API 运行环境）时退化为「全部未引用」
		return usage;
	}

	for (const post of posts) {
		const title = post.data.title ?? post.id;
		const haystack = `${post.body ?? ""}\n${post.data.image ?? ""}`;
		for (const match of haystack.matchAll(
			/[\w.-]+\.(?:avif|webp|png|jpe?g|gif|svg)/gi,
		)) {
			const name = match[0];
			const list = usage.get(name) ?? [];
			if (!list.includes(title)) list.push(title);
			usage.set(name, list);
		}
	}
	return usage;
}

/**
 * 从磁盘读一个目录下的图片列表。
 * - posts / public 默认单层（沿用媒体库既有约定，public 可用 subdir 指定子目录）；
 * - assets 根递归列举（壁纸按 DesktopWallpaper / MobileWallpaper 等子目录组织）。
 */
function listDir(
	rootKey: RootKey,
	usage: Map<string, string[]>,
	subdir = "",
	recursive = false,
): MediaItem[] {
	const cleanSubdir = subdir
		.replace(/\\/g, "/")
		.replace(/^\/+|\/+$/g, "")
		.split("/")
		.filter((s) => s && s !== "." && s !== "..")
		.join("/");
	const dirRel = cleanSubdir
		? `${ROOTS[rootKey]}/${cleanSubdir}`
		: ROOTS[rootKey];
	const dir = path.join(process.cwd(), dirRel);
	if (!fs.existsSync(dir)) return [];
	const items: MediaItem[] = [];
	const walk = (currentDir: string, relDir: string) => {
		let entries: fs.Dirent[];
		try {
			entries = fs.readdirSync(currentDir, { withFileTypes: true });
		} catch {
			return;
		}
		for (const entry of entries) {
			if (entry.isDirectory()) {
				if (recursive)
					walk(path.join(currentDir, entry.name), `${relDir}/${entry.name}`);
				continue;
			}
			if (!entry.isFile()) continue;
			const ext = path.extname(entry.name).toLowerCase();
			if (!ALLOWED_EXT.has(ext)) continue;
			const abs = path.join(currentDir, entry.name);
			try {
				const st = fs.statSync(abs);
				const dims = imageSize(abs);
				items.push({
					path: `${relDir}/${entry.name}`,
					name: entry.name,
					size: st.size,
					mtime: st.mtimeMs,
					root: rootKey,
					usedBy: usage.get(entry.name) ?? [],
					width: dims?.width ?? null,
					height: dims?.height ?? null,
				});
			} catch {
				// 单个文件读不到就跳过，不影响整张列表
			}
		}
	};
	walk(dir, dirRel);
	return items;
}

function json(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

/** GET：列出媒体；可选 root / search / sort */
export async function GET({ request, url }: { request: Request; url: URL }) {
	const auth = await requireAuth(request);
	if (!auth.authenticated && auth.response) return auth.response;

	const rootParam = url.searchParams.get("root") ?? "all";
	const search = (url.searchParams.get("search") ?? "").trim().toLowerCase();
	const sort = url.searchParams.get("sort") ?? "mtime";
	const dirParam = url.searchParams.get("dir") ?? "";

	const keys: RootKey[] =
		rootParam === "all"
			? (Object.keys(ROOTS) as RootKey[])
			: isRootKey(rootParam)
				? [rootParam]
				: [];

	const usage = await buildUsageMap();
	// dir 可用于 public（如 favicon）与 assets（如 images/DesktopWallpaper）子目录；
	// assets 根递归列举，其余根保持单层平铺。
	const listRoot = (k: RootKey) =>
		listDir(
			k,
			usage,
			k === "public" || k === "assets" ? dirParam : "",
			k === "assets",
		);
	let items = keys.flatMap(listRoot);

	if (search) {
		items = items.filter((i) => i.name.toLowerCase().includes(search));
	}

	/* unused=1 时只留没被任何文章引用的图，与 flare 的 unusedOnly 同一用途：
	   图床越用越多，需要定期清掉孤儿文件。 */
	if (url.searchParams.get("unused") === "1") {
		items = items.filter((i) => i.usedBy.length === 0);
	}

	if (sort === "name") items.sort((a, b) => a.name.localeCompare(b.name));
	else if (sort === "size") items.sort((a, b) => b.size - a.size);
	else items.sort((a, b) => b.mtime - a.mtime);

	/* 两个计数一次给全：tab 上要同时显示「全部 N」与「未引用 M」，
	   不能只回当前筛选后的长度，否则另一侧永远是未知。 */
	const allItems = keys.flatMap(listRoot);
	const unusedCount = allItems.filter((i) => i.usedBy.length === 0).length;
	const totalBytes = allItems.reduce((sum, i) => sum + i.size, 0);

	return json({
		success: true,
		items,
		total: allItems.length,
		unusedCount,
		totalBytes,
		roots: ROOTS,
		/** 生产环境目录只读：前端据此隐藏上传与删除 */
		writable: !IS_PROD_BUILD,
	});
}

/** POST：上传（base64）或重命名 */
export async function POST({ request }: { request: Request }) {
	const auth = await requireAuth(request);
	if (!auth.authenticated && auth.response) return auth.response;

	if (IS_PROD_BUILD) {
		return json({ success: false, message: "生产环境不可写入本地资源" }, 403);
	}

	const body = (await request.json().catch(() => null)) as {
		action?: "upload" | "rename";
		root?: string;
		name?: string;
		from?: string;
		to?: string;
		data?: string;
	} | null;

	if (!body?.action)
		return json({ success: false, message: "缺少 action" }, 400);

	const rootKey = body.root ?? "posts";
	if (!isRootKey(rootKey))
		return json({ success: false, message: "未知目录" }, 400);

	if (body.action === "upload") {
		const target = resolveInRoot(rootKey, body.name ?? "");
		if (!target)
			return json({ success: false, message: "文件名或类型不允许" }, 400);

		const abs = path.join(process.cwd(), target);
		const rel = path.relative(process.cwd(), abs);
		if (rel.startsWith("..") || path.isAbsolute(rel)) {
			return json({ success: false, message: "路径越界" }, 400);
		}
		if (fs.existsSync(abs)) {
			return json({ success: false, message: "同名文件已存在" }, 409);
		}

		const base64 = (body.data ?? "").replace(/^data:[^;]+;base64,/, "");
		if (!base64) return json({ success: false, message: "缺少文件内容" }, 400);
		const buffer = Buffer.from(base64, "base64");
		if (buffer.length > 5 * 1024 * 1024) {
			return json({ success: false, message: "文件过大（上限 5MB）" }, 413);
		}

		try {
			fs.mkdirSync(path.dirname(abs), { recursive: true });
			fs.writeFileSync(abs, buffer);
			return json({
				success: true,
				item: { path: target, name: path.basename(target), root: rootKey },
			});
		} catch (error) {
			console.error("[Media] upload failed:", error);
			return json({ success: false, message: "写入失败" }, 500);
		}
	}

	// rename
	const from = resolveInRoot(rootKey, body.from ?? "");
	const to = resolveInRoot(rootKey, body.to ?? "");
	if (!from || !to)
		return json({ success: false, message: "文件名或类型不允许" }, 400);

	const fromAbs = path.join(process.cwd(), from);
	const toAbs = path.join(process.cwd(), to);
	if (!fs.existsSync(fromAbs))
		return json({ success: false, message: "原文件不存在" }, 404);
	if (fs.existsSync(toAbs))
		return json({ success: false, message: "目标名已存在" }, 409);

	try {
		fs.renameSync(fromAbs, toAbs);
		return json({
			success: true,
			item: { path: to, name: path.basename(to), root: rootKey },
		});
	} catch (error) {
		console.error("[Media] rename failed:", error);
		return json({ success: false, message: "重命名失败" }, 500);
	}
}

/** DELETE：按 path 删除单个媒体 */
export async function DELETE({ request }: { request: Request }) {
	const auth = await requireAuth(request);
	if (!auth.authenticated && auth.response) return auth.response;

	if (IS_PROD_BUILD) {
		return json({ success: false, message: "生产环境不可删除本地资源" }, 403);
	}

	const body = (await request.json().catch(() => null)) as {
		path?: string;
	} | null;
	const raw = (body?.path ?? "").replace(/\\/g, "/");

	const match = (Object.entries(ROOTS) as Array<[RootKey, string]>).find(
		([, dir]) => raw.startsWith(`${dir}/`),
	);
	if (!match)
		return json({ success: false, message: "路径不在允许的目录内" }, 400);

	const [rootKey, dir] = match;
	const name = raw.slice(dir.length + 1);
	const target = resolveInRoot(rootKey, name);
	if (!target || target !== raw) {
		return json({ success: false, message: "路径不合法" }, 400);
	}

	const abs = path.join(process.cwd(), target);
	const rel = path.relative(process.cwd(), abs);
	if (rel.startsWith("..") || path.isAbsolute(rel)) {
		return json({ success: false, message: "路径越界" }, 400);
	}
	if (!fs.existsSync(abs))
		return json({ success: false, message: "文件不存在" }, 404);

	try {
		fs.unlinkSync(abs);
		return json({ success: true });
	} catch (error) {
		console.error("[Media] delete failed:", error);
		return json({ success: false, message: "删除失败" }, 500);
	}
}
