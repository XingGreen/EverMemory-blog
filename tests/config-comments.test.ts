import { describe, expect, it } from "vitest";
import {
	cleanConfigCommentLines,
	extractConfigHints,
	isRedundantHint,
	normalizeConfigPath,
} from "@/utils/config-comments";

describe("config-comments", () => {
	it("只删除开关式前缀文字，保留剩余描述", () => {
		expect(cleanConfigCommentLines(["// 是否显示底部自定义内容"])).toBe(
			"底部自定义内容",
		);
		expect(cleanConfigCommentLines(["// 是否启用评论系统，需要先配置"])).toBe(
			"评论系统，需要先配置",
		);
		expect(cleanConfigCommentLines(["// 是否开启随机排序"])).toBe("随机排序");
		expect(cleanConfigCommentLines(["// 是否允许游客评论"])).toBe("游客评论");
	});

	it("过滤示例代码与无意义行", () => {
		expect(cleanConfigCommentLines(["// https://example.com"])).toBe("");
		expect(cleanConfigCommentLines(["// name: 'demo'"])).toBe("");
		expect(cleanConfigCommentLines(["/**", " * 字段说明", " */"])).toBe(
			"字段说明",
		);
	});

	it("提取嵌套字段、数组字段并生成无 [] 别名", () => {
		const source = `
export const demoConfig = {
	// 站点标题
	title: "demo",
	// 主题配置
	theme: {
		// 主色相
		hue: 200,
	},
	// 图标列表
	icons: [
		{
			// 图标文件路径
			src: "/a.png",
		},
	],
};
`;
		const hints = extractConfigHints(source, "demoConfig");
		expect(hints.title).toBe("站点标题");
		expect(hints["theme.hue"]).toBe("主色相");
		expect(hints["icons[].src"]).toBe("图标文件路径");
		// ConfigEditor 渲染数组元素时路径不带 []
		expect(hints["icons.src"]).toBe("图标文件路径");
	});

	it("行内注释与块注释均可提取", () => {
		const source = `
export const demoConfig = {
	// 层级
	zIndex: 1000, // 层级说明
	/* 块注释说明 */
	enable: false,
};
`;
		const hints = extractConfigHints(source, "demoConfig");
		expect(hints.zIndex).toBe("层级");
		expect(hints.enable).toBe("块注释说明");
	});

	it("normalizeConfigPath 把数组下标归一化为 []", () => {
		expect(normalizeConfigPath("leftComponents.0.enable")).toBe(
			"leftComponents[].enable",
		);
		expect(normalizeConfigPath("favicon.2.src")).toBe("favicon[].src");
		expect(normalizeConfigPath("title")).toBe("title");
	});

	it("主副文本重复时判定为冗余描述", () => {
		expect(isRedundantHint("站点标题", "站点标题")).toBe(true);
		expect(isRedundantHint("导航栏", "导航栏配置")).toBe(true);
		expect(isRedundantHint("副标题", "站点副标题")).toBe(true);
		expect(isRedundantHint("导航栏 Logo", "导航栏Logo")).toBe(true);
		expect(isRedundantHint("订阅（RSS / Atom）", "订阅 (RSS / Atom) 配置")).toBe(
			true,
		);
		// 有额外信息的描述应保留
		expect(isRedundantHint("主题色", "主题色的默认色相，范围 0-360")).toBe(false);
		expect(isRedundantHint("模式", "数据模式：static=构建时获取")).toBe(false);
		expect(isRedundantHint("显示最近编辑", "文章页底部的上次编辑时间卡片")).toBe(
			false,
		);
	});
});
