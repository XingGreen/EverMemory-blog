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
	publicDir: fileURLToPath(new URL("../public", import.meta.url)),
	outDir: fileURLToPath(new URL("./dist-client", import.meta.url)),
	base: "/",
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
