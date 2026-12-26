import { describe, expect, it } from "vitest";
import {
	normalizeSiteTitleConfig,
	resolveNavbarTitle,
} from "@/utils/site-title";

describe("站点标题单一来源", () => {
	it("navbar.title 为空时跟随站点标题", () => {
		expect(resolveNavbarTitle("My Blog", "")).toBe("My Blog");
		expect(resolveNavbarTitle("My Blog", undefined)).toBe("My Blog");
		expect(resolveNavbarTitle("My Blog", "   ")).toBe("My Blog");
	});

	it("navbar.title 与站点标题相同时跟随站点标题（旧配置归一）", () => {
		expect(resolveNavbarTitle("My Blog", "My Blog")).toBe("My Blog");
		expect(resolveNavbarTitle("My Blog", " My Blog ")).toBe("My Blog");
	});

	it("navbar.title 与站点标题不同时作为覆盖值显示", () => {
		expect(resolveNavbarTitle("My Blog", "MB")).toBe("MB");
	});

	it("读取归一把与 title 相同的 navbar.title 清空，且不修改入参", () => {
		const legacy = {
			title: "My Blog",
			navbar: { title: "My Blog", widthFull: false },
		};
		const normalized = normalizeSiteTitleConfig(legacy);
		expect(normalized.navbar.title).toBe("");
		expect(normalized.navbar.widthFull).toBe(false);
		expect(legacy.navbar.title).toBe("My Blog");
	});

	it("不同名覆盖值保留，不被归一清空", () => {
		const data = { title: "My Blog", navbar: { title: "MB" } };
		expect(normalizeSiteTitleConfig(data)).toBe(data);
	});

	it("缺 navbar 或空值时不改动", () => {
		const noNav = { title: "My Blog" };
		expect(normalizeSiteTitleConfig(noNav)).toBe(noNav);
		const empty = { title: "My Blog", navbar: { title: "" } };
		expect(normalizeSiteTitleConfig(empty)).toBe(empty);
	});
});
