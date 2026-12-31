import type { PostFrontmatter } from "../types";

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

function unquote(value: string): string {
	const trimmed = value.trim();
	if (
		(trimmed.startsWith('"') && trimmed.endsWith('"')) ||
		(trimmed.startsWith("'") && trimmed.endsWith("'"))
	) {
		return trimmed.slice(1, -1);
	}
	return trimmed;
}

function parseTags(value: string, lines: string[], index: number): string[] {
	const trimmed = value.trim();
	if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
		return trimmed
			.slice(1, -1)
			.split(",")
			.map((tag) => unquote(tag))
			.filter(Boolean);
	}
	const tags: string[] = [];
	let cursor = index + 1;
	while (cursor < lines.length && /^\s*-\s+/.test(lines[cursor])) {
		tags.push(unquote(lines[cursor].replace(/^\s*-\s+/, "")));
		cursor++;
	}
	return tags;
}

export function slugFromFilePath(filePath: string): string {
	const file = filePath.split("/").pop() ?? filePath;
	return file.replace(/\.mdx?$/i, "");
}

export function parseFrontmatter(raw: string): {
	frontmatter: PostFrontmatter;
	content: string;
} {
	const normalized = raw.replace(/^\uFEFF/, "");
	const matched = normalized.match(FRONTMATTER_RE);
	const scalars: Record<string, string> = {};
	let tags: string[] = [];

	if (matched) {
		const lines = matched[1].split(/\r?\n/);
		for (let i = 0; i < lines.length; i++) {
			const pair = lines[i].match(/^([A-Za-z_][A-Za-z0-9_]*):\s*(.*)$/);
			if (!pair) continue;
			const [, key, value] = pair;
			if (key === "tags") {
				tags = parseTags(value, lines, i);
				continue;
			}
			const trimmed = value.trim();
			if (trimmed === "|" || trimmed === ">") {
				const block: string[] = [];
				let cursor = i + 1;
				while (
					cursor < lines.length &&
					(/^\s+/.test(lines[cursor]) || !lines[cursor].trim())
				) {
					block.push(lines[cursor].replace(/^\s+/, ""));
					cursor++;
				}
				scalars[key] =
					trimmed === "|" ? block.join("\n").trimEnd() : block.join(" ").trim();
				i = cursor - 1;
				continue;
			}
			scalars[key] = trimmed;
		}
	}

	const content = matched ? normalized.slice(matched[0].length) : normalized;
	const bool = (key: string, fallback: boolean): boolean => {
		const value = scalars[key];
		if (value === undefined) return fallback;
		return value !== "false";
	};

	return {
		frontmatter: {
			title: unquote(scalars.title ?? ""),
			author: unquote(scalars.author ?? ""),
			category: unquote(scalars.category ?? ""),
			tags,
			published: unquote(scalars.published ?? ""),
			updated: unquote(scalars.updated ?? ""),
			description: unquote(scalars.description ?? ""),
			image: unquote(scalars.image ?? ""),
			lang: unquote(scalars.lang ?? ""),
			licenseName: unquote(scalars.licenseName ?? ""),
			licenseUrl: unquote(scalars.licenseUrl ?? ""),
			sourceLink: unquote(scalars.sourceLink ?? ""),
			comment: bool("comment", true),
			password: unquote(scalars.password ?? ""),
			passwordHint: unquote(scalars.passwordHint ?? ""),
			draft: scalars.draft === "true",
			pinned: scalars.pinned === "true",
		},
		content,
	};
}

function escapeYaml(value: string): string {
	return value
		.replace(/\\/g, "\\\\")
		.replace(/"/g, '\\"')
		.replace(/\p{Cc}+/gu, " ");
}

function safeScalar(value: unknown): string {
	return String(value)
		.replace(/[\r\n]+/g, " ")
		.trim();
}

export function buildFrontmatter(data: PostFrontmatter): string {
	const lines: string[] = [];
	if (data.title) lines.push(`title: "${escapeYaml(data.title)}"`);
	if (data.published) lines.push(`published: ${safeScalar(data.published)}`);
	if (data.updated) lines.push(`updated: ${safeScalar(data.updated)}`);
	if (data.description)
		lines.push(`description: "${escapeYaml(data.description)}"`);
	if (data.image) lines.push(`image: "${escapeYaml(data.image)}"`);
	if (data.tags.length > 0) {
		const tags = data.tags.map((tag) => `"${escapeYaml(tag)}"`).join(", ");
		lines.push(`tags: [${tags}]`);
	}
	if (data.category) lines.push(`category: "${escapeYaml(data.category)}"`);
	if (data.lang) lines.push(`lang: "${escapeYaml(data.lang)}"`);
	if (data.author) lines.push(`author: "${escapeYaml(data.author)}"`);
	if (data.licenseName)
		lines.push(`licenseName: "${escapeYaml(data.licenseName)}"`);
	if (data.licenseUrl)
		lines.push(`licenseUrl: "${escapeYaml(data.licenseUrl)}"`);
	if (data.sourceLink)
		lines.push(`sourceLink: "${escapeYaml(data.sourceLink)}"`);
	lines.push(`draft: ${data.draft === true}`);
	lines.push(`pinned: ${data.pinned === true}`);
	lines.push(`comment: ${data.comment}`);
	if (data.password) lines.push(`password: "${escapeYaml(data.password)}"`);
	if (data.passwordHint)
		lines.push(`passwordHint: "${escapeYaml(data.passwordHint)}"`);
	return lines.join("\n");
}

export function composePostFile(
	frontmatter: PostFrontmatter,
	content: string,
): string {
	return `---\n${buildFrontmatter(frontmatter)}\n---\n\n${content}`;
}
