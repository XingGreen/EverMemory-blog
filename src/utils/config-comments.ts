// 从配置文件源码的注释中提取字段描述（纯函数，无运行时依赖）。
//
// 目标：设置页的字段说明直接来源于 `src/config/*.ts` 中字段上方的注释，
// 不再维护第二份手写描述。提取结果按「字段路径」索引，路径规则与
// ConfigEditor 的 path 一致（数组项统一归一化为 `[]`）。
//
// 清洗规则：
// 1. 只取字段上方紧邻的注释块（`//` 或 `/* ... */`）以及字段行内的 `//` 注释；
// 2. 去掉注释符号与示例代码/URL 行，取第一条有意义的说明；
// 3. 删除「是否显示 / 是否启用 / 是否开启 / 是否允许 / 是否…」这类开关式前缀文字，
//    但保留其后的描述内容（不删除整条注释）。

/** 判断一行注释是否像示例代码 / URL / 纯列表项，不应作为字段描述。 */
function isNoiseCommentLine(line: string): boolean {
	if (!line) return true;
	if (/^https?:\/\//i.test(line)) return true;
	if (/^@\w+/.test(line)) return true;
	// 示例字段：`desktop: "..."`、`lrc: "..."`、`links.push(...)` 等
	if (/^[A-Za-z_$][\w$]*\s*:/.test(line)) return true;
	if (/^(?:desktop|mobile|lrc|playerUrl|links\.push)\b/.test(line)) return true;
	// 编号列表（1. 2. ...）
	if (/^\d+\./.test(line)) return true;
	// 文档指引行
	if (/请看|官方文档|文档地址/.test(line)) return true;
	return false;
}

function stripCommentMarker(raw: string): string {
	let s = raw.trim();
	if (s === "/**" || s === "*/" || /^\*+$/.test(s)) return "";
	if (s.startsWith("//")) {
		s = s.slice(2).trim();
	} else if (s.startsWith("/*")) {
		s = s.slice(2).trim();
		if (s.endsWith("*/")) s = s.slice(0, -2).trim();
	} else if (s.startsWith("*")) {
		s = s.replace(/^\*+\s?/, "").trim();
		if (s.endsWith("*/")) s = s.slice(0, -2).trim();
	}
	if (/^\*+$/.test(s) || s === "/") return "";
	return s;
}

/** 删除开关式前缀文字（保留其后的描述内容）。 */
function stripSwitchPrefix(text: string): string {
	return text
		.replace(/是否(?:显)?(?:显示|启用|开启|允许)/g, "")
		.replace(/是否/g, "")
		.replace(/^[，,。；;、：:\s]+/, "")
		.replace(/[：:。]+$/, "")
		.trim();
}

/**
 * 把一组注释行清洗成一条字段描述。
 * 返回空字符串表示这组注释没有可用的描述。
 */
export function cleanConfigCommentLines(lines: string[]): string {
	for (const raw of lines) {
		const stripped = stripCommentMarker(raw);
		if (!stripped) continue;
		if (isNoiseCommentLine(stripped)) continue;
		const cleaned = stripSwitchPrefix(stripped);
		if (!cleaned) continue;
		if (cleaned.length > 90) return `${cleaned.slice(0, 90).trimEnd()}…`;
		return cleaned;
	}
	return "";
}

/** 在字段行中寻找字符串之外的 `//` 注释（避免把 URL 的 `//` 当成注释）。 */
function findInlineComment(raw: string): string | undefined {
	let quote: string | null = null;
	for (let i = 0; i < raw.length; i++) {
		const c = raw[i];
		if (quote) {
			if (c === "\\") {
				i++;
				continue;
			}
			if (c === quote) quote = null;
			continue;
		}
		if (c === '"' || c === "'" || c === "`") {
			quote = c;
			continue;
		}
		if (c === "/" && raw[i + 1] === "/") {
			return raw.slice(i);
		}
	}
	return undefined;
}

type StackEntry = { indent: number; key: string };

function joinPath(stack: StackEntry[], key: string): string {
	const segments = [...stack.map((s) => s.key), key];
	let path = "";
	for (const seg of segments) {
		if (seg === "[]") {
			path += "[]";
		} else {
			path = path ? `${path}.${seg}` : seg;
		}
	}
	return path;
}

/**
 * 从 `source` 中定位 `export const <exportName>` 的对象字面量并提取字段注释。
 * 返回 `path -> 描述`（路径中的数组下标归一化为 `[]`）。
 */
export function extractConfigHints(
	source: string,
	exportName: string,
): Record<string, string> {
	const lines = source.split(/\r?\n/);
	let start = -1;
	for (let i = 0; i < lines.length; i++) {
		const re = new RegExp(`^export\\s+const\\s+${exportName}\\b`);
		if (!re.test(lines[i])) continue;
		let j = i;
		while (j < lines.length && !lines[j].includes("{")) j++;
		if (j < lines.length && `${lines[i]}${lines[j]}`.includes("=")) {
			start = j;
		}
		break;
	}
	if (start < 0) return {};

	const out: Record<string, string> = {};
	const stack: StackEntry[] = [];
	let pending: string[] = [];

	for (let i = start + 1; i < lines.length; i++) {
		const raw = lines[i];
		const trimmed = raw.trim();

		if (!trimmed) {
			pending = [];
			continue;
		}
		// 块注释：JSDoc 或普通说明块作为字段注释收集；
		// 被注释掉的示例代码块（含 `key:` / `{}`）整体跳过，不能当作真实字段。
		if (trimmed.startsWith("/*")) {
			const blockLines: string[] = [];
			let end = i;
			while (end < lines.length) {
				blockLines.push(lines[end].trim());
				if (lines[end].includes("*/")) break;
				end++;
			}
			const blockText = blockLines.join("\n");
			const isJSDoc = trimmed.startsWith("/**");
			const looksLikeCode =
				/^\s*[A-Za-z_$][\w$]*\s*:/m.test(blockText) ||
				/[{}]/.test(blockText.replace(/^\/\*+|\*+\/\s*$/g, ""));
			if (isJSDoc || !looksLikeCode) {
				pending.push(...blockLines);
			} else {
				pending = [];
			}
			i = end;
			continue;
		}
		if (trimmed.startsWith("//")) {
			pending.push(trimmed);
			continue;
		}
		if (trimmed.startsWith("*") || trimmed.startsWith("*/")) {
			pending.push(trimmed);
			continue;
		}

		const indent = raw.length - raw.trimStart().length;
		if (trimmed.startsWith("}")) {
			while (stack.length && stack[stack.length - 1].indent >= indent) {
				stack.pop();
			}
			if (indent === 0) break;
			pending = [];
			continue;
		}
		if (trimmed.startsWith("{")) {
			stack.push({ indent, key: "[]" });
			pending = [];
			continue;
		}

		const m = raw.match(
			/^(\s*)([A-Za-z_$][\w$]*|'[^']+'|"[^"]+")\s*\??\s*:/,
		);
		if (!m) {
			pending = [];
			continue;
		}
		const depth = m[1].length;
		const key = m[2].replace(/^['"]|['"]$/g, "");
		while (stack.length && stack[stack.length - 1].indent >= depth) {
			stack.pop();
		}
		const path = joinPath(stack, key);

		const inline = findInlineComment(raw.slice(m[0].length));
		const commentLines = inline ? [...pending, inline] : pending;
		const hint = cleanConfigCommentLines(commentLines);
		if (hint) out[path] = hint;

		const rest = raw.slice(m[0].length);
		if (/^\s*[{[[]/.test(rest)) {
			stack.push({ indent: depth, key });
		}
		pending = [];
	}

	// ConfigEditor 渲染数组元素时路径不含下标也不含 `[]`（如 `favicon.src`），
	// 为带 `[]` 的路径补一份去掉 `[]` 的别名，保证两侧路径能对上。
	for (const [path, hint] of Object.entries(out)) {
		if (!path.includes("[]")) continue;
		const alias = path.replace(/\[\]\./g, ".").replace(/\[\]$/g, "");
		if (alias && !(alias in out)) out[alias] = hint;
	}

	return out;
}

/** 把 ConfigEditor 的路径（含数组下标）归一化为提取器使用的 `[]` 形式。 */
export function normalizeConfigPath(path: string): string {
	return path.replace(/\.\d+(?=\.|$)/g, "[]");
}

/** 归一化用于比较主副文本：去掉空白、常见标点并忽略大小写。 */
function normalizeLabelForCompare(text: string): string {
	return text
		.replace(/[\s\u3000]+/g, "")
		.replace(/[：:。.，,、；;（）()\[\]【】]/g, "")
		.toLowerCase();
}

/**
 * 判断字段描述（副文本）是否只是在重复字段标签（主文本）。
 * 例：标签「站点标题」与注释「站点标题」、标签「导航栏」与注释「导航栏配置」，
 * 这类副文本不提供额外信息，设置页不应重复渲染。
 */
export function isRedundantHint(label: string, hint: string): boolean {
	if (!label || !hint) return false;
	const a = normalizeLabelForCompare(label);
	const b = normalizeLabelForCompare(hint);
	if (!a || !b) return false;
	if (a === b) return true;
	// 标签后仅追加「配置 / 开关 / 设置 / 选项 / 页面 / 功能」等泛化后缀
	if (b.startsWith(a) && /^(?:配置|开关|设置|选项|页面|功能)+$/.test(b.slice(a.length))) {
		return true;
	}
	// 标签前仅追加「站点」等限定词
	if (b.endsWith(a) && /^站点$/.test(b.slice(0, b.length - a.length))) {
		return true;
	}
	return false;
}
