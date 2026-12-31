import fs from "node:fs";
import path from "node:path";

/**
 * Finalize the static client SPA build:
 * - provide /admin/index.html so the PWA start_url and Capacitor entry resolve
 * - emit static manifest + service worker (no server endpoints needed)
 */
const dist = path.resolve("admin/dist-client");
const adminDir = path.join(dist, "admin");
fs.mkdirSync(adminDir, { recursive: true });

fs.copyFileSync(
	path.join(dist, "index.html"),
	path.join(adminDir, "index.html"),
);

const manifest = {
	name: "EverMemory Admin",
	short_name: "Admin",
	description: "EverMemory 博客后台（客户端模式）",
	start_url: "/admin/",
	scope: "/admin/",
	display: "standalone",
	orientation: "any",
	background_color: "#ffffff",
	theme_color: "#111827",
	icons: [
		{
			src: "/favicon/favicon-light-192.png",
			sizes: "192x192",
			type: "image/png",
			purpose: "any",
		},
		{
			src: "/favicon/favicon-dark-192.png",
			sizes: "192x192",
			type: "image/png",
			purpose: "maskable",
		},
	],
};
fs.writeFileSync(
	path.join(adminDir, "manifest.webmanifest"),
	`${JSON.stringify(manifest, null, "\t")}\n`,
	"utf8",
);

const sw = `const CACHE = "evermemory-admin-shell-v1";
const SHELL = "/admin/";

self.addEventListener("install", (event) => {
	event.waitUntil(
		caches.open(CACHE).then((cache) => cache.addAll([SHELL])).then(() => self.skipWaiting()),
	);
});

self.addEventListener("activate", (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) =>
				Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
			)
			.then(() => self.clients.claim()),
	);
});

self.addEventListener("fetch", (event) => {
	const request = event.request;
	if (request.method !== "GET") return;
	const url = new URL(request.url);
	if (url.origin !== self.location.origin) return;
	if (url.pathname.startsWith("/api/")) return;
	if (request.mode === "navigate" && url.pathname.startsWith("/admin")) {
		event.respondWith(
			fetch(request)
				.then((response) => {
					const copy = response.clone();
					caches.open(CACHE).then((cache) => cache.put(SHELL, copy));
					return response;
				})
				.catch(() => caches.match(SHELL).then((cached) => cached || Response.error())),
		);
	}
});
`;
fs.writeFileSync(path.join(adminDir, "sw.js"), sw, "utf8");

console.log(
	"[client-shell] /admin/index.html, manifest.webmanifest, sw.js ready",
);
