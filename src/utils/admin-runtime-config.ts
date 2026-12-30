/**
 * 后台运行时配置读取。
 *
 * 独立后台不再依赖构建时的静态配置值：
 *   - 开发环境：直接动态 import 配置模块（Vite HMR 更新后立即可见）；
 *   - 本地/自托管 Node：调用 scripts/dump-config.ts --all 实时求值磁盘上的 TS 源码；
 *   - 只读 Serverless：以构建快照为底，叠加后台保存后写入的运行时覆盖值
 *     （覆盖值在 config-io 中维护），使后台保存配置后无需重建后台即可看到新值。
 */

import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import type { BackgroundWallpaperConfig } from "@/types/backgroundWallpaper";
import type { ExpressiveCodeConfig } from "@/types/expressiveCodeConfig";
import type { FontSelectionConfig } from "@/types/fontConfig";
import type { PlantUMLConfig } from "@/types/plantumlConfig";
import type { ProfileConfig } from "@/types/profileConfig";
import type { SiteConfig } from "@/types/siteConfig";
import {
	isRemoteRuntime,
	readConfigOverlay,
	readConfigSnapshot,
} from "./config-io";

export type AdminRuntimeConfig = {
	site: SiteConfig;
	profile: ProfileConfig;
	expressiveCode: ExpressiveCodeConfig;
	wallpaper: BackgroundWallpaperConfig;
	font: FontSelectionConfig;
	plantuml: PlantUMLConfig;
	editorMaxPageWidth: string;
};

const CACHE_TTL_MS = 3_000;
let cached: { at: number; value: AdminRuntimeConfig } | null = null;

export function invalidateAdminRuntimeConfigCache(): void {
	cached = null;
}

function resolveTsxCli(): string {
	const require = createRequire(import.meta.url);
	return require.resolve("tsx/cli");
}

function dumpAllLocal(): Record<string, unknown> {
	const projectRoot = process.cwd();
	const script = path.resolve(projectRoot, "scripts/dump-config.ts");
	const out = execFileSync(
		process.execPath,
		[resolveTsxCli(), script, "--all"],
		{
			cwd: projectRoot,
			encoding: "utf8",
			maxBuffer: 16 * 1024 * 1024,
			timeout: 15_000,
		},
	);
	const start = out.indexOf("{");
	if (start < 0) throw new Error("配置输出中未找到 JSON");
	return JSON.parse(out.slice(start)) as Record<string, unknown>;
}

async function loadDevConfig(): Promise<Record<string, unknown>> {
	const [site, profile, expressive, wallpaper, font, plantuml, editor] =
		await Promise.all([
			import("@/config/siteConfig"),
			import("@/config/profileConfig"),
			import("@/config/expressiveCodeConfig"),
			import("@/config/backgroundWallpaper"),
			import("@/config/fontConfig"),
			import("@/config/plantumlConfig"),
			import("@/config/editorConfig"),
		]);
	return {
		site: site.siteConfig,
		profile: profile.profileConfig,
		"code-theme": expressive.expressiveCodeConfig,
		wallpaper: wallpaper.backgroundWallpaper,
		font: font.fontConfig,
		plantuml: plantuml.plantumlConfig,
		editor: editor.editorConfig,
	};
}

async function loadRemoteConfig(): Promise<Record<string, unknown>> {
	const keys = [
		"site",
		"profile",
		"code-theme",
		"wallpaper",
		"font",
		"plantuml",
	];
	const values: Record<string, unknown> = {};
	await Promise.all(
		keys.map(async (key) => {
			const overlay = await readConfigOverlay(key);
			if (overlay) {
				values[key] = overlay.data;
				return;
			}
			const entry = (await readConfigSnapshot(key)) as
				| { data?: unknown }
				| undefined;
			if (entry?.data !== undefined) values[key] = entry.data;
		}),
	);
	return values;
}

function normalize(values: Record<string, unknown>): AdminRuntimeConfig {
	const site = (values.site ?? {}) as Partial<SiteConfig>;
	const profile = (values.profile ?? {}) as Partial<ProfileConfig>;
	const expressiveCode = (values["code-theme"] ??
		{}) as Partial<ExpressiveCodeConfig>;
	const wallpaper = (values.wallpaper ??
		{}) as Partial<BackgroundWallpaperConfig>;
	const font = (values.font ?? {}) as Partial<FontSelectionConfig>;
	const plantuml = (values.plantuml ?? {}) as Partial<PlantUMLConfig>;
	const editor = (values.editor ?? {}) as { maxPageWidth?: string };
	return {
		site: {
			title: "",
			subtitle: "",
			site_url: "",
			description: "",
			keywords: [],
			themeColor: { hue: 270, fixed: false, defaultMode: "system" },
			pageWidth: 100,
			favicon: [],
			lang: "en",
			navbar: { logo: { type: "icon", value: "", alt: "" } },
			post: {
				rehypeCallouts: {
					theme: "github",
					enablePythonMarkdownAdmonitions: true,
				},
				titleFallback: {},
			},
			card: { followTheme: false },
			...site,
		} as SiteConfig,
		profile: { name: "", avatar: "", ...profile } as ProfileConfig,
		expressiveCode: {
			darkTheme: "github-dark",
			lightTheme: "github-light",
			...expressiveCode,
		} as ExpressiveCodeConfig,
		wallpaper: { mode: "banner", ...wallpaper } as BackgroundWallpaperConfig,
		font: { enable: false, selected: "system", ...font } as FontSelectionConfig,
		plantuml: { enable: true, server: "", ...plantuml } as PlantUMLConfig,
		editorMaxPageWidth: editor.maxPageWidth || "100%",
	};
}

/** 读取后台运行时需要的配置（带短缓存；保存配置后调用 invalidate 立即失效） */
export async function getAdminRuntimeConfig(): Promise<AdminRuntimeConfig> {
	if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.value;
	let values: Record<string, unknown>;
	if (isRemoteRuntime()) {
		values = await loadRemoteConfig();
	} else if (import.meta.env.DEV) {
		values = await loadDevConfig();
	} else {
		values = dumpAllLocal();
	}
	const value = normalize(values);
	cached = { at: Date.now(), value };
	return value;
}

/**
 * 把配置里的图片值换算成后台可访问的地址。
 * 相对路径（`assets/images/x.avif`）走取图端点，绝对/远程地址原样返回。
 */
export function resolveAdminConfigAsset(raw: string): string {
	const value = (raw ?? "").trim();
	if (!value) return "";
	if (
		/^https?:\/\//i.test(value) ||
		value.startsWith("/") ||
		value.startsWith("//")
	) {
		return value;
	}
	return `/api/admin/post-asset/?path=${encodeURIComponent(`src/${value.replace(/^\.?\//, "")}`)}`;
}
