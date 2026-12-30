import { fileURLToPath } from "node:url";
import cloudflare from "@astrojs/cloudflare";
import node from "@astrojs/node";
import svelte from "@astrojs/svelte";
import vercel from "@astrojs/vercel";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";
import { siteConfig } from "../src/config";

// 独立后台应用：只承载 /admin、/login、/setup 与 /api/admin，
// 与前台站点分开构建、分开部署——前台重建不影响正在运行的后台。
const SRC = fileURLToPath(new URL("../src", import.meta.url));
const ADMIN_ROOT = fileURLToPath(new URL(".", import.meta.url));
const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));

// 与前台相同的适配器选择规则：CF_WORKERS > VERCEL > @astrojs/node standalone
const adapter = process.env.CF_WORKERS
	? cloudflare({
			prerenderEnvironment: "node",
		})
	: process.env.VERCEL
		? vercel()
		: node({ mode: "standalone" });

export default defineConfig({
	site: siteConfig.site_url,

	base: process.env.BASE_PATH || "/",

	// 后台预览会引用 public 下的 favicon / 示例图片，独立部署时也要能取到
	publicDir: fileURLToPath(new URL("../public", import.meta.url)),

	trailingSlash: "ignore",

	adapter,

	// 与同域反代的前台站点共存时，静态资源放到独立目录，避免与 /_astro 冲突
	build: {
		assets: "_admin",
	},

	// 后台不注册内容集合与 MDX 构建集成：文章一律在运行时从磁盘或存储提供方读取，
	// 后台构建不再依赖站点的内容集合 / 图标表。
	integrations: [svelte()],

	vite: {
		// 与前台共用仓库根目录的 .env / .env.local
		envDir: REPO_ROOT,
		plugins: [tailwindcss()],
		optimizeDeps: {
			include: ["pinyin-pro"],
		},
		resolve: {
			alias: {
				"@rehype-callouts-theme": `rehype-callouts/theme/${siteConfig.post.rehypeCallouts.theme}`,
				"@components": `${SRC}/components`,
				"@assets": `${SRC}/assets`,
				"@constants": `${SRC}/constants`,
				"@utils": `${SRC}/utils`,
				"@i18n": `${SRC}/i18n`,
				"@layouts": `${SRC}/layouts`,
				"@": SRC,
			},
		},
		server: {
			// 后台页面复用仓库根 src/ 下的组件、工具与样式
			fs: {
				allow: [ADMIN_ROOT, REPO_ROOT],
			},
		},
	},
});
