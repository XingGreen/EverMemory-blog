import { describe, expect, it } from "vitest";
import {
	resolveSections,
	SECTION_TAB_THRESHOLD,
	sectionIdForPath,
	useSectionTabs,
} from "@/components/admin/settingsSchema";

describe("resolveSections", () => {
	it("单标量 section 标记为 bare，单复合 section 标记为 flatten", () => {
		const sections = resolveSections("comment", {
			type: "twikoo",
			twikoo: { envId: "x" },
			waline: { serverURL: "x" },
		});
		const basics = sections.find((section) => section.id === "basics");
		expect(basics?.bare).toBe(true);
		expect(basics?.flatten).toBe(false);
		const providers = sections.find((section) => section.id === "providers");
		expect(providers?.bare).toBe(false);
		expect(providers?.flatten).toBe(false);
	});

	it("单 key 对象 section 直接展开（flatten）", () => {
		const sections = resolveSections("site", {
			navbar: { logo: "x" },
			pages: { home: true },
		});
		const navbar = sections.find((section) => section.id === "navbar");
		expect(navbar?.flatten).toBe(true);
		expect(navbar?.bare).toBe(false);
		const pages = sections.find((section) => section.id === "pages");
		expect(pages?.flatten).toBe(true);
		expect(pages?.bare).toBe(false);
	});

	it("空对象不生成空分组，也不会落进「其他」", () => {
		const sections = resolveSections("font", {
			enable: true,
			selected: ["Inter"],
			subsetFonts: {},
		});
		expect(sections.some((section) => section.id === "advanced")).toBe(false);
		expect(sections.some((section) => section.id === "__other")).toBe(false);
	});

	it("未声明的字段兜底进「其他」", () => {
		const sections = resolveSections("comment", {
			type: "twikoo",
			twikoo: { envId: "x" },
			customField: "hello",
		});
		const other = sections.find((section) => section.id === "__other");
		expect(other?.keys).toEqual(["customField"]);
		expect(other?.bare).toBe(false);
	});

	it("没有分组声明的配置页返回单个 all 分组", () => {
		const sections = resolveSections("unknown-page", {
			title: "x",
			empty: {},
		});
		expect(sections).toHaveLength(1);
		expect(sections[0].id).toBe("all");
		expect(sections[0].keys).toEqual(["title"]);
	});
});

describe("页签切换辅助", () => {
	const sections = resolveSections("site", {
		title: "x",
		themeColor: { hue: 200 },
		postListLayout: { grid: { columnWidth: 320 } },
		pagination: { postsPerPage: 10 },
	});

	it("section 数达到阈值且都有标题时启用页签", () => {
		expect(useSectionTabs(sections)).toBe(true);
		expect(useSectionTabs(sections.slice(0, SECTION_TAB_THRESHOLD - 1))).toBe(
			false,
		);
		expect(useSectionTabs([...sections, { ...sections[0], title: "" }])).toBe(
			false,
		);
	});

	it("字段路径归属到对应 section（含深层路径）", () => {
		expect(sectionIdForPath(sections, "postListLayout.grid.columnWidth")).toBe(
			"articles",
		);
		expect(sectionIdForPath(sections, "themeColor.hue")).toBe("theme");
		expect(sectionIdForPath(sections, "pagination.postsPerPage")).toBe(
			"articles",
		);
	});

	it("带数组下标的脏路径先剥离下标再归属", () => {
		const withArray = resolveSections("navbar", {
			links: [{ name: "a", url: "b" }],
		});
		expect(sectionIdForPath(withArray, "links.0.name")).toBe("links");
	});

	it("未知路径返回 undefined", () => {
		expect(sectionIdForPath(sections, "notDeclared.foo")).toBeUndefined();
	});
});
