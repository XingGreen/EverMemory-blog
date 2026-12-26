import { describe, expect, it } from "vitest";
import { normalizeSource } from "@/utils/layout-utils";
import { assetPreviewUrl } from "@/utils/logo-utils";

describe("normalizeSource", () => {
	it("旧写法：字符串视为单张", () => {
		expect(normalizeSource("assets/images/DesktopWallpaper/d9.webp")).toEqual([
			"assets/images/DesktopWallpaper/d9.webp",
		]);
	});

	it("旧写法：数组原样保留", () => {
		expect(normalizeSource(["a.avif", "b.avif"])).toEqual(["a.avif", "b.avif"]);
	});

	it("新写法：fixed 固定单张", () => {
		expect(
			normalizeSource({ fixed: "assets/images/DesktopWallpaper/d9.webp" }),
		).toEqual(["assets/images/DesktopWallpaper/d9.webp"]);
	});

	it("新写法：images 多张随机", () => {
		expect(normalizeSource({ images: ["a.avif", "b.avif"] })).toEqual([
			"a.avif",
			"b.avif",
		]);
	});

	it("空值与空对象归一化为 []", () => {
		expect(normalizeSource(undefined)).toEqual([]);
		expect(normalizeSource({})).toEqual([]);
		expect(normalizeSource({ fixed: "" })).toEqual([]);
		expect(normalizeSource({ images: [] })).toEqual([]);
	});
});

describe("assetPreviewUrl", () => {
	it("src 相对路径映射到 post-asset/src/...", () => {
		expect(assetPreviewUrl("assets/images/Forget-me-not.png")).toBe(
			"/api/admin/post-asset/?path=src%2Fassets%2Fimages%2FForget-me-not.png",
		);
	});

	it("public 路径映射到 post-asset/public/...", () => {
		expect(assetPreviewUrl("/assets/images/logo.webp")).toBe(
			"/api/admin/post-asset/?path=public%2Fassets%2Fimages%2Flogo.webp",
		);
	});

	it("远程地址原样返回，图标与空值返回 null", () => {
		expect(assetPreviewUrl("https://example.com/a.png")).toBe(
			"https://example.com/a.png",
		);
		expect(assetPreviewUrl("material-symbols:home")).toBeNull();
		expect(assetPreviewUrl("")).toBeNull();
	});
});
