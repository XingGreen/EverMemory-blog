import { fileURLToPath } from "node:url";
import svelte from "@astrojs/svelte";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";
import { siteConfig } from "../src/config";

/**
 * Static SPA build for the client-mode admin (PWA / Capacitor webDir).
 * Shares the repo-root src/ via aliases, but emits plain static files under
 * admin/dist-client/ with no server runtime — all data access goes to GitHub.
 */
const SRC = fileURLToPath(new URL("../src", import.meta.url));
const ADMIN_ROOT = fileURLToPath(new URL(".", import.meta.url));
const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));

export default defineConfig({
	root: ADMIN_ROOT,
	srcDir: "./client-src",
	// No publicDir: assets come from the site's single deployment (/favicon,
	// /admin-config.json). The default admin/public does not exist, so nothing
	// from the repo-root public/ is duplicated into the client build.
	outDir: fileURLToPath(new URL("./dist-client", import.meta.url)),
	// Served under /admin/ on the site's single deployment; assets use a
	// dedicated prefix so they never collide with the site's /_astro/.
	base: "/admin/",
	build: {
		assets: "_admin_client",
	},
	output: "static",
	integrations: [svelte()],
	vite: {
		plugins: [tailwindcss()],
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
			fs: {
				allow: [ADMIN_ROOT, REPO_ROOT],
			},
		},
	},
});
