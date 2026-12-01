// 配置文件的读取 / 序列化 / 写回（仅服务端使用，勿在前端组件中 import）
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { type AdminConfigItem, getConfigItem } from "./admin-settings";
import {
	collectComments,
	matchClosingBrace,
	serializeValue,
} from "./config-serializer";

// 注意：此处不得在模块顶层 require.resolve("tsx/cli")——tsx 是 devDependency，
// Vercel 等 Serverless 函数不会打包它，顶层解析会导致整个模块加载即崩（500）。
// 改为惰性解析，仅在本地运行时（需要 tsx 子进程）才触发。
let tsxCliPath: string | undefined;
function resolveTsxCli(): string {
	if (tsxCliPath) return tsxCliPath;
	const require = createRequire(import.meta.url);
	try {
		tsxCliPath = require.resolve("tsx/cli");
	} catch {
		throw new Error(
			"本地读取配置需要 tsx 依赖，请先执行 pnpm install（线上环境请使用源码模式）",
		);
	}
	return tsxCliPath;
}

const projectRoot = process.cwd();

/**
 * 是否为无本地文件系统的 Serverless 运行环境（Vercel / Cloudflare Workers 等）。
 * 此类环境无法运行 tsx 子进程，也无法直接读写磁盘，配置读写必须走 GitHub。
 */
export function isRemoteRuntime(): boolean {
	const env = process.env;
	return Boolean(env.VERCEL || env.CF_WORKERS || env.AWS_LAMBDA_FUNCTION_NAME);
}

/**
 * 从构建时生成的配置快照中读取指定配置项的求值结果（Serverless 使用）。
 * 快照由 scripts/generate-config-snapshot.ts 在构建阶段生成并随函数打包。
 * 返回 undefined 表示未命中（该 key 为 html 类型 / 快照缺失 / 求值失败）。
 *
 * 这是快照**唯一**的消费点（方案 A，2026-12-01）：前端曾经也读一份
 * 注入到 HTML 里的同一份快照当缓存（`#admin-config-snapshot`），
 * 于是同一条链上出现两个真相源、且两边的刷新时机不同。现在前端一律走 API，
 * 快照只在这里被读，作为「线上没有本地文件系统时」的表单数据来源。
 */
export async function readConfigSnapshot(
	key: string,
): Promise<unknown | undefined> {
	try {
		const { ADMIN_CONFIG_SNAPSHOT } = await import(
			"@/constants/admin-config-snapshot"
		);
		return (ADMIN_CONFIG_SNAPSHOT as Record<string, unknown>)[key];
	} catch {
		return undefined;
	}
}

/**
 * Serverless 环境保存 json 配置：
 * 拉取 GitHub 上当前源码 → 以它为基底序列化新值 → 提交 GitHub（触发重建生效）。
 */
export async function saveConfigJsonRemote(
	key: string,
	data: unknown,
): Promise<boolean> {
	const item = loadItem(key);
	const source = await readConfigSourceFromGitHub(key);
	if (source === null) throw new Error("从 GitHub 读取当前配置源码失败");
	const content = buildConfigSource(item, source, data);
	const { getStorageProvider } = await import("./providers/registry");
	return getStorageProvider().writeFile(
		item.file,
		content,
		`update config (${key}) via admin dashboard`,
	);
}

/**
 * 从 GitHub 仓库读取配置文件源码（Serverless 环境使用）。
 * 返回 null 表示读取失败（文件不存在或网络错误）。
 */
export async function readConfigSourceFromGitHub(
	key: string,
): Promise<string | null> {
	const item = loadItem(key);
	const { getStorageProvider } = await import("./providers/registry");
	const read = await getStorageProvider().readFile(item.file);
	return read.ok ? read.content : null;
}

function loadItem(key: string) {
	const item = getConfigItem(key);
	if (!item) throw new Error(`未知配置项: ${key}`);
	return item;
}

/**
 * 读取原始文本配置（html 等非 TS 导出文件）
 */
function readRawConfigFile(item: ReturnType<typeof loadItem>): string {
	const filePath = path.resolve(projectRoot, item.file);
	if (!fs.existsSync(filePath)) throw new Error(`配置文件不存在: ${item.file}`);
	return fs.readFileSync(filePath, "utf8");
}

/**
 * 读取配置文件的当前值（每次实时解析磁盘上的 TS 源文件；
 * html 类型直接返回文件原文）
 */
export function readConfigJson(key: string): { data: unknown; file: string } {
	const item = loadItem(key);
	if (item.kind === "html") {
		return { data: readRawConfigFile(item), file: item.file };
	}
	const script = path.resolve(projectRoot, "scripts/dump-config.ts");
	try {
		const out = execFileSync(process.execPath, [resolveTsxCli(), script, key], {
			cwd: projectRoot,
			encoding: "utf8",
			maxBuffer: 16 * 1024 * 1024,
			timeout: 60_000,
		});
		// 防止 tsx 在 stdout 混入警告信息，只取从第一个 "{" 开始的 JSON 内容
		const start = out.indexOf("{");
		if (start < 0)
			throw new Error(
				`输出中未找到 JSON 内容（原始输出: ${out.slice(0, 200)}）`,
			);
		try {
			return { data: JSON.parse(out.slice(start)), file: item.file };
		} catch (error) {
			const msg = error instanceof Error ? error.message : String(error);
			throw new Error(
				`配置 JSON 解析失败: ${msg}（输出片段: ${out.slice(0, 200)}）`,
			);
		}
	} catch (error) {
		const msg = error instanceof Error ? error.message : String(error);
		throw new Error(`读取配置失败（${key}）: ${msg}`);
	}
}

/**
 * 读取配置文件原文（TS 或 html 均直接返回磁盘上的源码）。
 * 与 readConfigJson 不同：不解析求值，返回值与文件一字不差。
 */
export function readConfigSource(key: string): string {
	const item = loadItem(key);
	return readRawConfigFile(item);
}

/**
 * 源码模式保存：整份文件原样写回本地 + 同步 GitHub。
 * 写盘后先让 tsx 实际解析校验（TS 类配置），解析失败立即还原旧内容并抛错，
 * 避免手误破坏配置文件的双导出结构/语法。
 */
export async function saveConfigSource(
	key: string,
	source: string,
): Promise<{ file: string; local: boolean; github: boolean }> {
	const item = loadItem(key);
	const filePath = path.resolve(projectRoot, item.file);
	const old = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : "";

	// 先写盘再校验（校验脚本读的是磁盘文件）
	fs.writeFileSync(filePath, source, "utf8");
	try {
		if (item.kind !== "html") {
			const script = path.resolve(projectRoot, "scripts/dump-config.ts");
			execFileSync(process.execPath, [resolveTsxCli(), script, key], {
				cwd: projectRoot,
				encoding: "utf8",
				maxBuffer: 16 * 1024 * 1024,
				timeout: 60_000,
			});
		}
	} catch (error) {
		fs.writeFileSync(filePath, old, "utf8");
		const msg = error instanceof Error ? error.message : String(error);
		throw new Error(`源码校验未通过（已自动还原旧内容）: ${msg}`);
	}

	const { saveFileLocally } = await import("./github-app");
	const { getStorageProvider } = await import("./providers/registry");
	const local = saveFileLocally(item.file, source);

	/* 与 saveConfigJson 同一条规则：本地写成功就不再提交远端。
	   源码模式同样会留下真实 commit，必须由人决定何时发布。 */
	if (local) {
		return { file: item.file, local: true, github: false };
	}

	const github = await getStorageProvider().writeFile(
		item.file,
		source,
		`update config source (${key}) via admin dashboard`,
	);
	if (!github) throw new Error("保存失败（本地与 GitHub 均失败）");
	return { file: item.file, local, github };
}

/**
 * 重写整个配置文件：
 * 保留目标导出声明之前的所有内容（import、工具函数、注释、其它导出），
 * 仅把目标导出变量替换为序列化后的新值。
 */
export function buildConfigFileContent(key: string, data: unknown): string {
	const item = loadItem(key);
	const filePath = path.resolve(projectRoot, item.file);
	let raw = "";
	if (fs.existsSync(filePath)) raw = fs.readFileSync(filePath, "utf8");
	return buildConfigSource(item, raw, data);
}

/**
 * 以给定的配置文件源码为基底，仅替换目标导出对象为序列化后的新值
 * （保留 import、注释、其它导出与后缀内容）。
 * Serverless 保存时以 GitHub 拉取的源码为基底，效果与本地一致。
 */
export function buildConfigSource(
	item: AdminConfigItem,
	source: string,
	data: unknown,
): string {
	const marker = `export const ${item.exportName}`;
	const idx = source.indexOf(marker);
	const prefix = idx >= 0 ? source.slice(0, idx) : "";
	// 提取当前导出的对象字面量，收集其中注释，序列化时按键路径回填，避免保存后丢失注释
	const openIdx = idx >= 0 ? source.indexOf("{", idx) : -1;
	let comments: Map<string, string[]> | undefined;
	let closeIdx = -1;
	if (openIdx >= 0) {
		closeIdx = matchClosingBrace(source, openIdx);
		if (closeIdx > openIdx) {
			const literal = source.slice(openIdx, closeIdx + 1);
			comments = collectComments(literal);
		}
	}
	const body = serializeValue(data, "", comments, "");
	// 目标导出之后的文件内容（如 pioConfig.ts 中多个导出）也需保留，否则会被丢弃
	const suffix =
		openIdx >= 0 && closeIdx > openIdx ? source.slice(closeIdx + 1) : "";
	const tail = suffix || ";\n";
	return `${prefix}export const ${item.exportName}: ${item.typeName} = ${body}${tail}`;
}

/**
 * 保存配置：先写本地文件（保证开发体验），再尝试同步到 GitHub。
 * github-app 依赖 import.meta.env（Vite 注入），因此懒加载以避免模块顶层求值。
 */
export async function saveConfigJson(
	key: string,
	data: unknown,
): Promise<{ file: string; local: boolean; github: boolean }> {
	const item = loadItem(key);
	// html 等原始文本配置：直接以传入内容作为文件内容，避免 TS 序列化
	const content =
		item.kind === "html" ? (data as string) : buildConfigFileContent(key, data);
	const { saveFileLocally } = await import("./github-app");
	const { getStorageProvider } = await import("./providers/registry");

	const local = saveFileLocally(item.file, content);

	/* 本地写成功就到此为止，不再提交远端（2026-11-30，owner 指令 §0.0.1）。
	 *
	 * 原实现无条件调用 storage.writeFile，于是 dev 下每点一次「保存配置」
	 * 都会在仓库里留下一个真实 commit（实测出现过 76db69e2
	 * "update config (admin) via admin dashboard"）。本地已经是唯一真相，
	 * 远端提交属于发布动作，必须由人决定。
	 *
	 * 生产（Serverless）没有本地文件系统，写盘必然失败，走下方远端分支——
	 * 那条路径不经本函数，见 API 路由里的 isRemoteRuntime() 分支。 */
	if (local) {
		return { file: item.file, local: true, github: false };
	}

	const github = await getStorageProvider().writeFile(
		item.file,
		content,
		`update config (${key}) via admin dashboard`,
	);
	if (!github) throw new Error("保存失败（本地与 GitHub 均失败）");
	return { file: item.file, local, github };
}
