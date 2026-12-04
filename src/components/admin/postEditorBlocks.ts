/** 文章编辑器的块模型：把 Markdown 拆成可独立编辑的块，再无损拼回。
 *
 * 设计约束：块只按「空行分段」切分，不在段内二次拆分。这样每个块的源文本
 * 是原文的一个连续切片，序列化时按顺序 join 即可还原原文——不做任何
 * 富文本到 Markdown 的逆向转换，也就不会因为渲染丢掉 MDX 组件或行内格式。 */

export type BlockKind =
	| "heading"
	| "paragraph"
	| "quote"
	| "list"
	| "code"
	| "rule";

export interface EditorBlock {
	id: string;
	kind: BlockKind;
	/** 块的 Markdown 源，可能含多行；末尾不含换行 */
	source: string;
	/** 在原文章节中的起始行（0 基），用于目录跳转与调试 */
	startLine: number;
	/** 块后紧跟的空行数。保留它才能让「段落之间空两行」这类排版往返无损 */
	trailingBlankLines: number;
}

/** 按空行切块，保留代码块内部的空行。 */
export function parseBlocks(content: string): EditorBlock[] {
	const lines = content.split("\n");
	const blocks: EditorBlock[] = [];
	let i = 0;

	while (i < lines.length) {
		const line = lines[i];

		// 空行跳过（空行归属到前一个块的 trailingBlankLines）
		if (!line.trim()) {
			i += 1;
			continue;
		}

		const startLine = i;
		let kind: BlockKind;
		let raw: string;

		// 围栏代码块：吃到匹配的围栏或文末（内部空行属于块本身）
		const fence = /^\s*(```+|~~~+)/.exec(line);
		if (fence) {
			const marker = fence[1][0];
			const body: string[] = [line];
			i += 1;
			while (i < lines.length) {
				body.push(lines[i]);
				const close = new RegExp(
					`^\\s*${marker}{${fence[1].length},}\\s*$`,
				).test(lines[i]);
				i += 1;
				if (close) break;
			}
			kind = "code";
			raw = body.join("\n");
		} else {
			// 连续非空行构成一个块（空行是唯一分隔符）
			const body: string[] = [line];
			i += 1;
			while (i < lines.length && lines[i].trim()) {
				body.push(lines[i]);
				i += 1;
			}
			raw = body.join("\n");
			kind = kindOf(raw);
		}

		// 块后紧跟的空行数：序列化时原样还原，避免多空行排版被压扁
		let trailing = 0;
		while (i < lines.length && !lines[i].trim()) {
			trailing += 1;
			i += 1;
		}

		blocks.push(makeBlock(kind, raw, startLine, trailing));
	}

	return blocks;
}

function makeBlock(
	kind: BlockKind,
	source: string,
	startLine: number,
	trailingBlankLines: number,
): EditorBlock {
	return {
		id: `b${startLine}-${source.length}`,
		kind,
		source,
		startLine,
		trailingBlankLines,
	};
}

function kindOf(raw: string): BlockKind {
	const first = raw.split("\n")[0];
	if (/^\s*#{1,6}\s+/.test(first)) return "heading";
	if (/^\s*>/.test(first)) return "quote";
	if (/^\s*([-*+]|\d+[.)])\s+/.test(first)) return "list";
	if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(first)) return "rule";
	return "paragraph";
}

/** 把块序列拼回 Markdown，空行分段。 */
export function serializeBlocks(blocks: EditorBlock[]): string {
	return blocks
		.map((b, i) => {
			if (i === blocks.length - 1) {
				// 末块：没有后续段落，空行按原数量补回，不额外加分段换行
				return b.source + "\n".repeat(b.trailingBlankLines);
			}
			// 非末块：trailing 个空行 + 1 个分段换行
			return b.source + "\n".repeat(b.trailingBlankLines + 1);
		})
		.join("");
}

/** 行内 Markdown 的最小渲染：只处理标题前缀、粗体、行内代码与链接。
 * 返回纯文本与样式片段的交错数组，由组件按片段渲染——不用 innerHTML，
 * 避免用户内容里的 HTML 注入。 */
export interface InlinePart {
	text: string;
	style?: "strong" | "code" | "link";
	href?: string;
}

export function renderInline(source: string): InlinePart[] {
	// 去掉标题的 # 前缀与引用符号，只留可读文本
	const text = source
		.replace(/^\s*#{1,6}\s+/, "")
		.replace(/^\s*>\s?/, "")
		.replace(/^\s*[-*+]\s+/, "")
		.replace(/^\s*\d+[.)]\s+/, "");

	const parts: InlinePart[] = [];
	const token = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
	let last = 0;
	let match: RegExpExecArray | null;

	while ((match = token.exec(text))) {
		if (match.index > last) parts.push({ text: text.slice(last, match.index) });
		const raw = match[0];
		if (raw.startsWith("**")) {
			parts.push({ text: raw.slice(2, -2), style: "strong" });
		} else if (raw.startsWith("`")) {
			parts.push({ text: raw.slice(1, -1), style: "code" });
		} else {
			const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(raw);
			if (link) parts.push({ text: link[1], style: "link", href: link[2] });
			else parts.push({ text: raw });
		}
		last = match.index + raw.length;
	}
	if (last < text.length) parts.push({ text: text.slice(last) });
	return parts.length ? parts : [{ text: "" }];
}

/** 块的显示标签：用于左侧结构列表。 */
export function blockLabel(block: EditorBlock): string {
	const first = renderInline(block.source.split("\n")[0]).map((p) => p.text).join("");
	return first.length > 48 ? `${first.slice(0, 48)}…` : first;
}
