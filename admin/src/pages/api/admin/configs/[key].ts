import { invalidateAdminRuntimeConfigCache } from "@/utils/admin-runtime-config";
import { getConfigItem } from "@/utils/admin-settings";
import { requireAuth } from "@/utils/auth";
import { canBootstrap } from "@/utils/bootstrap-mode";
import { extractConfigHints } from "@/utils/config-comments";
import {
	hashConfigSource,
	isRemoteRuntime,
	readConfigJson,
	readConfigOverlay,
	readConfigSnapshot,
	readConfigSource,
	readConfigSourceFromGitHub,
	saveConfigJson,
	saveConfigJsonRemote,
	writeConfigOverlay,
} from "@/utils/config-io";
import { getStorageProvider } from "@/utils/providers/registry";

export const prerender = false;

/**
 * 从配置源码注释提取字段描述（路径 → 中文原文，前端再接入 i18n）。
 * html 等无字段配置返回空对象。
 */
function buildConfigHints(
	item: { kind?: string; exportName?: string },
	source: string | null | undefined,
): Record<string, string> {
	if (!source || item.kind === "html") return {};
	if (!item.exportName) return {};
	return extractConfigHints(source, item.exportName);
}

const json = (body: unknown, status: number) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	});

/**
 * 快照模块的条目形如 `{ data, source }`（与前端读取 HTML 内联快照的结构一致），
 * 不是配置值本身。readConfigSnapshot 返回的是整个条目，取值必须再解一层。
 */
type SnapshotEntry = { data?: unknown; source?: string };

async function readSnapshotEntry(
	key: string,
): Promise<SnapshotEntry | undefined> {
	const entry = await readConfigSnapshot(key);
	if (!entry || typeof entry !== "object") return undefined;
	return entry as SnapshotEntry;
}

export async function GET({ request, params }) {
	const auth = await requireAuth(request);
	if (!auth.authenticated && auth.response) return auth.response;

	const item = getConfigItem(params.key);
	if (!item)
		return json({ success: false, message: `未知配置项: ${params.key}` }, 404);

	// 引导分支（OOBE）：本机 + 缺必填 + 非生产时，站点配置可未登录读取，
	// 供首次配置表单回填；必填项补齐后此分支自动关闭，回落正常鉴权路径。
	if (params.key === "site" && canBootstrap(request)) {
		const { data } = readConfigJson(params.key);
		return json({ success: true, data, file: item.file, remote: false }, 200);
	}

	try {
		// Serverless 环境无本地文件系统：
		// json 配置读取构建快照（可视化表单可用），html 配置读取 GitHub 源码
		if (isRemoteRuntime()) {
			// 表单数据来自构建快照（随产物打包，不依赖 GitHub 可达性）；
			// 源码只用于提取字段描述，不再返回给前端。
			const entry = await readSnapshotEntry(params.key);
			const source = await readConfigSourceFromGitHub(params.key);

			// html 配置的内容就是文件原文，直接作为可编辑数据返回；用构建快照
			// 顶替会让过期内容冒充当前版本，一保存就回滚线上文件。
			if (item.kind === "html") {
				if (source === null)
					return json(
						{ success: false, message: "从 GitHub 读取配置失败" },
						500,
					);
				return json(
					{ success: true, data: source, file: item.file, remote: true },
					200,
				);
			}

			// 后台保存过的覆盖值：GitHub 源码与保存时一致（或读不到源码）时优先，
			// 保证保存后无需重建后台即可看到最新配置。
			const overlay = await readConfigOverlay(params.key);
			const overlayValid =
				overlay !== null &&
				(source === null || hashConfigSource(source) === overlay.sourceHash);
			const data = overlayValid ? overlay.data : entry?.data;
			// 没有构建快照（且无有效覆盖值）就没有可编辑的配置值：如实报错，不降级成编辑源码。
			if (data === undefined)
				return json(
					{
						success: false,
						message: "配置快照缺失，无法读取当前配置，请重新构建后再试",
					},
					500,
				);
			return json(
				{
					success: true,
					data,
					hints: buildConfigHints(item, source ?? entry?.source),
					file: item.file,
					remote: true,
				},
				200,
			);
		}

		const { data } = readConfigJson(params.key);
		// 文件原文只用于提取字段描述，不参与编辑
		const source = readConfigSource(params.key);
		return json(
			{
				success: true,
				data,
				hints: buildConfigHints(item, source),
				file: item.file,
				remote: false,
			},
			200,
		);
	} catch (error) {
		console.error(
			"[Admin Config] 读取失败:",
			error instanceof Error ? error.stack : error,
		);
		const message = error instanceof Error ? error.message : "读取配置失败";
		// 配置求值超时返回 504，前端可据此展示「加载超时」而不是笼统的失败
		return json(
			{ success: false, message },
			/超时|ETIMEDOUT/.test(message) ? 504 : 500,
		);
	}
}

export async function POST({ request, params }) {
	const auth = await requireAuth(request);
	if (!auth.authenticated && auth.response) return auth.response;

	const item = getConfigItem(params.key);
	if (!item)
		return json({ success: false, message: `未知配置项: ${params.key}` }, 404);

	try {
		const body = await request.json();

		// 引导分支（OOBE）：本机 + 缺必填 + 非生产时，站点配置可未登录保存。
		// 数据形态与正常路径一致（整份配置对象改部分字段），写回仍走 TS 校验。
		if (params.key === "site" && canBootstrap(request)) {
			const data = body?.data;
			if (!data || typeof data !== "object" || Array.isArray(data)) {
				return json({ success: false, message: "配置数据格式错误" }, 400);
			}
			const result = await saveConfigJson(params.key, data);
			return json(
				{
					success: true,
					message: result.github
						? "保存成功（已同步到 GitHub）"
						: "保存成功（仅本地保存）",
					file: result.file,
				},
				200,
			);
		}

		// Serverless 环境：所有保存都以 GitHub 为存储（触发自动重建后生效）
		if (isRemoteRuntime()) {
			// html 配置的内容就是文件原文，整份提交
			if (item.kind === "html") {
				if (typeof body?.data !== "string" || body.data.length === 0)
					return json({ success: false, message: "配置内容格式错误" }, 400);
				const storage = getStorageProvider();
				if (!storage.isConfigured()) {
					return json(
						{ success: false, message: "请配置 GitHub App 凭证" },
						400,
					);
				}
				const ok = await storage.writeFile(
					item.file,
					body.data,
					`update config source (${params.key}) via admin dashboard`,
				);
				if (!ok)
					return json(
						{ success: false, message: "GitHub 保存失败，请稍后重试" },
						500,
					);
				return json(
					{
						success: true,
						message: "保存成功（已提交 GitHub，自动重建后生效）",
						file: item.file,
					},
					200,
				);
			}
			if (body?.data && typeof body.data === "object") {
				try {
					const result = await saveConfigJsonRemote(params.key, body.data);
					if (!result.ok)
						return json(
							{ success: false, message: "GitHub 保存失败，请稍后重试" },
							500,
						);
					await writeConfigOverlay(params.key, body.data, result.source);
					invalidateAdminRuntimeConfigCache();
					return json(
						{
							success: true,
							message: "保存成功（已提交 GitHub，自动重建后生效）",
							file: item.file,
						},
						200,
					);
				} catch (error) {
					return json(
						{
							success: false,
							message: error instanceof Error ? error.message : "保存配置失败",
						},
						500,
					);
				}
			}
			return json({ success: false, message: "配置内容格式错误" }, 400);
		}

		const data = body?.data;
		// html 等原始文本配置：内容必须是字符串；json 配置必须是普通对象
		if (item.kind === "html") {
			if (typeof data !== "string") {
				return json({ success: false, message: "配置内容格式错误" }, 400);
			}
		} else if (!data || typeof data !== "object" || Array.isArray(data)) {
			return json({ success: false, message: "配置数据格式错误" }, 400);
		}

		const result = await saveConfigJson(params.key, data);
		invalidateAdminRuntimeConfigCache();
		console.log(
			`[Admin Config] 已保存 ${item.file}（本地: ${result.local}，GitHub: ${result.github}）`,
		);
		return json(
			{
				success: true,
				message: result.github
					? "保存成功（已同步到 GitHub）"
					: "保存成功（仅本地保存）",
				file: result.file,
			},
			200,
		);
	} catch (error) {
		console.error(
			"[Admin Config] 保存失败:",
			error instanceof Error ? error.stack : error,
		);
		return json(
			{
				success: false,
				message: error instanceof Error ? error.message : "保存配置失败",
			},
			500,
		);
	}
}
