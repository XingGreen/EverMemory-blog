/**
 * 密钥的读取 / 状态检测 / 写回（仅服务端使用，含 fs/crypto，勿在前端组件中 import）
 *
 * 状态检测策略：
 *  - 优先读取项目根 .env.local 磁盘文件（实时反映 WebUI 的改动，进程无需重启也能看到新状态）
 *  - .env.local 中没有的键回退到平台/运行时环境变量（Vercel 等：process.env，本地 dev：import.meta.env）
 *
 * 注意：.env.local 写入后，当前进程的 import.meta.env 仍是启动时的旧快照；
 * 真正的生效（如 GitHub 同步）需要重启服务，API 会对此作出提示。
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { ENV_KEYS, getEnv, IS_PROD_BUILD } from "./env";

const ENV_FILE_NAME = ".env.local";

function envFilePath(): string {
	return path.resolve(process.cwd(), ENV_FILE_NAME);
}

/** 生产构建（Vercel 等）文件系统只读 */
export function isEnvFileWritable(): boolean {
	return !IS_PROD_BUILD;
}

/** 解析 .env 文件内容为键值映射（自动处理引号与转义，忽略注释） */
function parseEnvFile(content: string): Record<string, string> {
	const result: Record<string, string> = {};
	for (const rawLine of content.split(/\r?\n/)) {
		const line = rawLine.trim();
		if (!line || line.startsWith("#")) continue;
		const eq = line.indexOf("=");
		if (eq <= 0) continue;
		const key = line.slice(0, eq).trim();
		if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
		let value = line.slice(eq + 1).trim();
		// dotenv 双引号值与 JSON 字符串转义规则一致，直接用 JSON.parse 反转义
		if (value.startsWith('"') && value.endsWith('"')) {
			try {
				value = JSON.parse(value);
			} catch {
				value = value.slice(1, -1);
			}
		} else if (value.startsWith("'") && value.endsWith("'")) {
			value = value.slice(1, -1);
		}
		result[key] = value;
	}
	return result;
}

/**
 * 查询单个环境变量的当前值：
 * 优先 .env.local 文件（实时反映 WebUI 改动），其次平台/运行时环境变量（process.env），
 * 最后 import.meta.env 快照（本地 dev 由 Vite 注入）。
 */
function readEnvValue(key: string): string {
	try {
		if (fs.existsSync(envFilePath())) {
			const fileValues = parseEnvFile(fs.readFileSync(envFilePath(), "utf8"));
			if (key in fileValues) return fileValues[key];
		}
	} catch {
		// 文件读取失败时回退到平台环境变量
	}
	return getEnv(key);
}

/** 返回所有密钥的配置状态（敏感值绝不返回真实内容） */
export function readSecretStates(): Record<string, boolean> {
	const states: Record<string, boolean> = {};
	for (const key of ENV_KEYS) {
		states[key] = readEnvValue(key) !== "";
	}
	return states;
}

/**
 * 清单之外的变量：存在于 `.env.local` 或带本项目前缀的运行时环境里，
 * 但没有登记进 `ENV_KEYS`。
 *
 * 为什么需要它：页面按清单渲染，用户新加一个变量时它不会出现在页面上，
 * 看起来像「写进去就没了」。这里把这类变量找出来，页面只显示名称与是否已配置。
 *
 * 只认 `.env.local` 的全部键 + 运行时 `GITHUB_* / ADMIN_* / TURNSTILE_*`：
 * 直接把 `process.env` 铺开会把 `PATH`、`HOME` 这类东西端到页面上。
 * 也不返回变量值——这些键没有敏感性标注，按最保守的假设处理。
 */
export function readUnknownEnvKeys(): { key: string; configured: boolean }[] {
	const known = new Set(ENV_KEYS);
	const found = new Map<string, string>();
	try {
		if (fs.existsSync(envFilePath())) {
			const fileValues = parseEnvFile(fs.readFileSync(envFilePath(), "utf8"));
			for (const [key, value] of Object.entries(fileValues))
				found.set(key, value);
		}
	} catch {
		// 读不到文件就只看运行时环境
	}
	for (const [key, value] of Object.entries(process.env)) {
		if (!found.has(key) && /^(GITHUB_|ADMIN_|TURNSTILE_)/.test(key)) {
			found.set(key, value ?? "");
		}
	}
	return [...found.entries()]
		.filter(([key]) => !known.has(key) && /^[A-Za-z_][A-Za-z0-9_]*$/.test(key))
		.map(([key, value]) => ({ key, configured: value !== "" }))
		.sort((a, b) => a.key.localeCompare(b.key));
}

/** 读取单个非敏感密钥的真实值（用于表单回显；敏感密钥请勿调用） */
export function readSecretPreview(key: string): string {
	return readEnvValue(key);
}

/**
 * 读取单个密钥的真实值，不区分敏感性。
 *
 * 仅供服务端内部判定使用（例如 Turnstile / 应急令牌是否已配置）。调用方不得把
 * sensitive 字段的值回传给浏览器——面向前端的回显请走 readSecretPreview，
 * 它只用于非敏感项。
 */
export function readSecretValue(key: string): string {
	return readEnvValue(key);
}

/** 值转义：私钥原文自动转 Base64（与 github-app.ts 读取逻辑兼容），含特殊字符时加引号 */
function quoteEnvValue(raw: string): string {
	let value = raw;
	if (value.includes("-----BEGIN")) {
		value = Buffer.from(value, "utf8").toString("base64");
	}
	if (/[\s#"'\\]/.test(value)) {
		return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
	}
	return value;
}

/**
 * 将一批密钥更新（新增/覆写/删除）应用到 .env.local：
 * 保留原有注释、顺序与无关行；删除键时移除对应赋值行；文件不存在则创建。
 */
export function applyEnvFileUpdates(
	entries: { key: string; value?: string; delete?: boolean }[],
): { updated: string[]; removed: string[] } {
	const filePath = envFilePath();
	const raw = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : "";
	const lines = raw.split(/\r?\n/);
	const entryByKey = new Map(entries.map((e) => [e.key, e]));
	const updated: string[] = [];
	const removed: string[] = [];
	const handled = new Set<string>();
	const out: string[] = [];

	for (const line of lines) {
		const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/);
		if (match) {
			const key = match[1];
			const entry = entryByKey.get(key);
			if (entry) {
				handled.add(key);
				if (entry.delete) {
					removed.push(key);
					continue;
				}
				if (entry.value !== undefined && entry.value !== "") {
					out.push(`${key}=${quoteEnvValue(entry.value)}`);
					updated.push(key);
					continue;
				}
			}
		}
		out.push(line);
	}

	// 文件中原不存在的键：新增（删除操作与空值无需追加）
	for (const entry of entries) {
		if (handled.has(entry.key)) continue;
		if (entry.delete) {
			removed.push(entry.key);
			continue;
		}
		if (entry.value === undefined || entry.value === "") continue;
		out.push(`${entry.key}=${quoteEnvValue(entry.value)}`);
		updated.push(entry.key);
	}

	let content = out.join("\n");
	if (content && !content.endsWith("\n")) content += "\n";
	fs.mkdirSync(path.dirname(filePath), { recursive: true });
	fs.writeFileSync(filePath, content, "utf8");

	return { updated, removed };
}

// ── 生成工具（与 .env.example 中的生成命令保持一致） ──

/** 生成 JWT 签名密钥：32 字节随机 hex（64 位） */
export function generateJwtSecret(): string {
	return crypto.randomBytes(32).toString("hex");
}

/**
 * 托管密钥的自动初始化：若 .env.local 中尚无该键且文件可写，则生成并写入。
 *
 * 仅用于「服务端能自主生成」的密钥（目前是 ADMIN_JWT_SECRET）。为什么不直接
 * 在内存里生成一份：那样每次进程重启都会换密钥，所有已签发会话立即失效，且多实例
 * 部署时各实例密钥不同、会话互相踢。持久化到 .env.local 后行为与手动配置完全一致。
 *
 * 返回 true 表示本次调用执行了生成写入；false 表示已存在或不可写（调用方自行降级）。
 */
export function ensureManagedSecret(key: string): boolean {
	if (!isEnvFileWritable()) return false;
	try {
		// 已配置（文件或平台环境变量）时不做任何事，避免覆盖用户已有的密钥
		if (readEnvValue(key) !== "") return false;
		if (key !== "ADMIN_JWT_SECRET") return false;
		applyEnvFileUpdates([{ key, value: generateJwtSecret() }]);
		return true;
	} catch {
		return false;
	}
}

/**
 * 轮换托管密钥：无条件生成新值并写入 .env.local。
 * 返回新值（供调用方续签会话）；不可写或写入失败返回 null。
 */
export function rotateManagedSecret(key: string): string | null {
	if (!isEnvFileWritable()) return null;
	if (key !== "ADMIN_JWT_SECRET") return null;
	try {
		const next = generateJwtSecret();
		applyEnvFileUpdates([{ key, value: next }]);
		return readEnvValue(key) === next ? next : null;
	} catch {
		return null;
	}
}

/** 读取全部密钥的真实值（仅服务端导出场景使用；敏感值请谨慎处理） */
export function readAllSecretValues(): Record<string, string> {
	const values: Record<string, string> = {};
	for (const key of ENV_KEYS) {
		values[key] = readEnvValue(key);
	}
	return values;
}

/**
 * 私钥还原：.env.local 中的私钥可能被 quoteEnvValue 自动存为 Base64，
 * 导出到生产环境时还原为 PEM 原文（平台环境变量面板更友好）。
 * 已含 PEM 头或解码结果不含 PEM 头时保持原文。
 */
export function decodePrivateKey(value: string): string {
	if (!value || value.includes("-----BEGIN")) return value;
	try {
		const decoded = Buffer.from(value, "base64").toString("utf8");
		if (decoded.includes("-----BEGIN") && decoded.includes("-----END")) {
			return decoded;
		}
	} catch {
		// 非 Base64（或解码失败）时保持原文
	}
	return value;
}

/**
 * 会话令牌版本号 +1 并写回 .env.local（ADMIN_TOKEN_VER）。
 * 用于"修改认证信息后使所有旧会话立即失效"的撤销广播。
 * 返回新版本号；无法读取/写入时返回 -1（调用方应忽略）。
 */
export function incrementTokenVersion(): number {
	try {
		const current = Number(readEnvValue("ADMIN_TOKEN_VER")) || 0;
		const next = current + 1;
		applyEnvFileUpdates([{ key: "ADMIN_TOKEN_VER", value: String(next) }]);
		return next;
	} catch {
		return -1;
	}
}
