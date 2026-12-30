import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * 远端运行时（Vercel / Workers）下配置读取：表单数据来自构建快照，
 * 源码只用于提取字段描述。没有快照就没有可编辑的值，不降级成编辑源码。
 */
let remote = true;
let snapshot: Record<string, unknown> | undefined;
let githubSource: string | null = null;
let localSource = "export const siteConfig = {};";

vi.mock("@utils/auth", () => ({
	requireAuth: async () => ({
		authenticated: true,
		payload: { sid: "s1", username: "EM" },
	}),
}));

vi.mock("@utils/admin-settings", () => ({
	getConfigItem: (key: string) => {
		if (key === "site")
			return {
				key,
				file: "src/config/siteConfig.ts",
				exportName: "siteConfig",
				typeName: "SiteConfig",
				kind: "json",
			};
		if (key === "footer-html")
			return {
				key,
				file: "src/config/footerConfig.ts",
				exportName: "",
				typeName: "",
				kind: "html",
			};
		return undefined;
	},
}));

vi.mock("@utils/config-io", () => ({
	isRemoteRuntime: () => remote,
	// 真实实现返回的是整条快照条目 { data, source }，不是配置值本身
	readConfigSnapshot: async (key: string) => snapshot?.[key],
	readConfigSourceFromGitHub: async () => githubSource,
	readConfigJson: () => ({ data: { title: "本地" } }),
	readConfigSource: () => localSource,
	saveConfigJson: async () => ({ local: true, github: false }),
	saveConfigJsonRemote: async () => ({ ok: true, source: "new source" }),
	readConfigOverlay: async () => null,
	writeConfigOverlay: async () => {},
	hashConfigSource: (source: string) => source,
}));

vi.mock("@utils/admin-runtime-config", () => ({
	invalidateAdminRuntimeConfigCache: () => {},
}));

vi.mock("@utils/providers/registry", () => ({
	getStorageProvider: () => ({
		isConfigured: () => true,
		readFile: async () => ({ ok: false }),
		writeFile: async () => true,
	}),
}));

const loadEndpoint = () => import("../admin/src/pages/api/admin/configs/[key]");

const requestFor = (key: string) =>
	new Request(`http://localhost/api/admin/configs/${key}/`);

const readConfig = async (key: string) => {
	const { GET } = await loadEndpoint();
	const res = await GET({ request: requestFor(key), params: { key } });
	return { status: res.status, body: await res.json() };
};

describe("GET /api/admin/configs/[key] — 远端运行时降级", () => {
	afterEach(() => {
		vi.resetModules();
		remote = true;
		snapshot = undefined;
		githubSource = null;
		localSource = "export const siteConfig = {};";
	});

	it("GitHub 读不到时仍返回快照里的配置值", async () => {
		snapshot = { site: { data: { title: "快照标题" }, source: "old source" } };
		githubSource = null;

		const { status, body } = await readConfig("site");

		expect(status).toBe(200);
		expect(body.success).toBe(true);
		// 断言的是「配置值本身」，不是 { data, source } 包装：
		// 返回包装时表单会把 data/source 当成配置字段，整页渲染成空值。
		expect(body.data).toEqual({ title: "快照标题" });
		expect(body.data).not.toHaveProperty("source");
		expect(body).not.toHaveProperty("source");
	});

	it("源码不再返回给前端", async () => {
		snapshot = { site: { data: { title: "快照标题" }, source: "old source" } };
		githubSource = "export const siteConfig = { title: '新' };";

		const { status, body } = await readConfig("site");

		expect(status).toBe(200);
		expect(body.data).toEqual({ title: "快照标题" });
		expect(body).not.toHaveProperty("source");
	});

	it("快照与源码都拿不到时报失败", async () => {
		snapshot = undefined;
		githubSource = null;

		const { status, body } = await readConfig("site");

		expect(status).toBe(500);
		expect(body.success).toBe(false);
	});

	it("快照缺失但源码可读：没有可编辑的值，直接报错", async () => {
		snapshot = undefined;
		githubSource = "export const siteConfig = {};";

		const { status, body } = await readConfig("site");

		expect(status).toBe(500);
		expect(body.success).toBe(false);
	});

	it("html 配置的内容作为 data 返回，可直接编辑", async () => {
		snapshot = { "footer-html": { source: "<footer>旧</footer>" } };
		githubSource = "<footer>新</footer>";

		const { status, body } = await readConfig("footer-html");

		expect(status).toBe(200);
		expect(body.data).toBe("<footer>新</footer>");
	});

	it("html 配置读不到源码时不拿构建快照顶替", async () => {
		// 拿旧快照顶替会让过期内容冒充当前版本，保存即回滚线上文件
		snapshot = { "footer-html": { source: "<footer>旧</footer>" } };
		githubSource = null;

		const { status, body } = await readConfig("footer-html");

		expect(status).toBe(500);
		expect(body.success).toBe(false);
	});

	it("返回从源码注释提取的字段描述（本地与远端）", async () => {
		const src = [
			"export const siteConfig = {",
			"\t// 站点标题",
			'\ttitle: "x",',
			"};",
		].join("\n");
		localSource = src;
		remote = false;
		const local = await readConfig("site");
		expect(local.body.hints).toEqual({ title: "站点标题" });

		// 远端：GitHub 源码不可得时退回快照里的源码提取
		remote = true;
		githubSource = null;
		snapshot = { site: { data: { title: "x" }, source: src } };
		const fallback = await readConfig("site");
		expect(fallback.body.hints).toEqual({ title: "站点标题" });
	});

	it("本地运行时不受影响：读盘取数", async () => {
		remote = false;

		const { status, body } = await readConfig("site");

		expect(status).toBe(200);
		expect(body.data).toEqual({ title: "本地" });
		expect(body.remote).toBe(false);
	});

	it("未知配置项返回 404", async () => {
		const { status } = await readConfig("not-a-key");
		expect(status).toBe(404);
	});
});
