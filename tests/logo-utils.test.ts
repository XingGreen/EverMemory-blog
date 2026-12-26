import { describe, expect, it } from "vitest";
import {
	DEFAULT_LOGO_ICON,
	isDirectImageSrc,
	resolveLogoKind,
	resolveLogoKindWithLegacy,
} from "@/utils/logo-utils";

describe("resolveLogoKind", () => {
	it("空值与纯空白回退默认", () => {
		expect(resolveLogoKind("")).toBe("default");
		expect(resolveLogoKind("   ")).toBe("default");
		expect(resolveLogoKind(null)).toBe("default");
		expect(resolveLogoKind(undefined)).toBe("default");
	});

	it("识别远程图片（http / https / 协议相对 / data URI）", () => {
		expect(resolveLogoKind("https://example.com/logo.png")).toBe("remote");
		expect(resolveLogoKind("http://example.com/logo.svg?v=1")).toBe("remote");
		expect(resolveLogoKind("//cdn.example.com/logo.webp")).toBe("remote");
		expect(resolveLogoKind("data:image/png;base64,AAAA")).toBe("remote");
	});

	it("识别 public 本地图片（单 / 开头，排除 //）", () => {
		expect(resolveLogoKind("/assets/images/logo.webp")).toBe("public");
		expect(resolveLogoKind("/favicon/favicon.ico")).toBe("public");
		expect(resolveLogoKind("/logo.png?v=2#hash")).toBe("public");
	});

	it("识别 src 相对图片", () => {
		expect(resolveLogoKind("assets/images/Forget-me-not.png")).toBe("src");
		expect(resolveLogoKind("./assets/images/logo.webp")).toBe("src");
		expect(resolveLogoKind("../images/logo.png")).toBe("src");
		expect(resolveLogoKind("logo.svg")).toBe("src");
	});

	it("识别 Iconify 图标名", () => {
		expect(resolveLogoKind(DEFAULT_LOGO_ICON)).toBe("icon");
		expect(resolveLogoKind("material-symbols:home")).toBe("icon");
		expect(resolveLogoKind("mdi:github")).toBe("icon");
	});

	it("无法识别的形态回退默认", () => {
		expect(resolveLogoKind("just-some-text")).toBe("default");
		expect(resolveLogoKind("material-symbols:")).toBe("default");
		expect(resolveLogoKind("foo:bar:baz")).toBe("default");
	});

	it("忽略前后空白", () => {
		expect(resolveLogoKind("  https://example.com/a.png  ")).toBe("remote");
		expect(resolveLogoKind("  /assets/a.png  ")).toBe("public");
	});
});

describe("resolveLogoKindWithLegacy", () => {
	it("value 可识别时优先按 value，不受旧 type 干扰", () => {
		expect(
			resolveLogoKindWithLegacy("https://example.com/a.png", "image"),
		).toBe("remote");
		expect(resolveLogoKindWithLegacy("assets/images/a.png", "url")).toBe("src");
		expect(resolveLogoKindWithLegacy("material-symbols:home", "url")).toBe(
			"icon",
		);
	});

	it("value 无法识别时旧 type=icon 兜底为 icon", () => {
		expect(resolveLogoKindWithLegacy("home", "icon")).toBe("icon");
		expect(resolveLogoKindWithLegacy("", "icon")).toBe("default");
	});

	it("旧 type=image / url 无法兜底无意义 value", () => {
		expect(resolveLogoKindWithLegacy("???", "image")).toBe("default");
		expect(resolveLogoKindWithLegacy("???", "url")).toBe("default");
	});
});

describe("isDirectImageSrc", () => {
	it("remote 与 public 可直接作为 img src", () => {
		expect(isDirectImageSrc("https://example.com/a.png")).toBe(true);
		expect(isDirectImageSrc("//cdn.example.com/a.png")).toBe(true);
		expect(isDirectImageSrc("/assets/a.png")).toBe(true);
	});

	it("icon / src / default 不可直接作为 img src", () => {
		expect(isDirectImageSrc("material-symbols:home")).toBe(false);
		expect(isDirectImageSrc("assets/images/a.png")).toBe(false);
		expect(isDirectImageSrc("./images/a.png")).toBe(false);
		expect(isDirectImageSrc("")).toBe(false);
	});
});
