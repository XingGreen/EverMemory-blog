import { describe, expect, it } from "vitest";
import {
	listLocalPosts,
	parsePostFrontmatter,
	parseRuntimePost,
} from "../src/utils/runtime-posts";

describe("runtime posts", () => {
	it("解析 frontmatter 标量、引号、行内与块式 tags", () => {
		const parsed = parsePostFrontmatter(
			`---\ntitle: "示例标题"\npublished: 2026-01-02\ndraft: true\ntags: ["a", 'b']\ncategory: 教程\n---\n正文`,
		);
		expect(parsed.scalars.title).toBe('"示例标题"');
		expect(parsed.tags).toEqual(["a", "b"]);
		expect(parsed.body).toBe("正文");

		const block = parsePostFrontmatter(
			"---\ntitle: x\ntags:\n  - one\n  - two\n---\nbody",
		);
		expect(block.tags).toEqual(["one", "two"]);
	});

	it("解析成 RuntimePost 并统一 slug（index 折叠）", () => {
		const post = parseRuntimePost(
			`---\ntitle: '指南'\npublished: 2026-01-02\nupdated: 2026-01-03\ndraft: false\npinned: true\ntags: [Firefly, 博客]\ncategory: 博客指南\nauthor: 'Firefly'\n---\n# 标题\n正文`,
			"src/content/posts/guide/index.md",
		);
		expect(post.slug).toBe("guide");
		expect(post.data.title).toBe("指南");
		expect(post.data.pinned).toBe(true);
		expect(post.data.comment).toBe(true);
		expect(post.data.tags).toEqual(["Firefly", "博客"]);
		expect(post.data.published?.toISOString().slice(0, 10)).toBe("2026-01-02");
		expect(post.body).toContain("# 标题");
	});

	it("扫描本地文章目录得到全部文章", () => {
		const posts = listLocalPosts();
		expect(posts.length).toBeGreaterThan(0);
		const guide = posts.find((post) => post.slug === "guide");
		expect(guide).toBeDefined();
		expect(guide?.filePath).toBe("src/content/posts/guide/index.md");
		expect(guide?.data.title).toBeTruthy();
	});
});
