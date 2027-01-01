import fs from "node:fs";
import path from "node:path";

/**
 * Place the built client SPA where the site's single deployment serves it:
 * - public/admin/  -> https://<site>/admin/  (site build copies public/ to dist/)
 * - admin/dist-client/admin/ -> Capacitor webDir (root index redirects to /admin/)
 *
 * The SPA is built with base "/admin/" and assets prefix "_admin_client" so it
 * never collides with the site's /_astro/ assets. No backend server involved.
 */
const dist = path.resolve("admin/dist-client");
const siteAdmin = path.resolve("public/admin");
const capacitorAdmin = path.join(dist, "admin");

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

function copyDir(from, to) {
	fs.cpSync(from, to, { recursive: true, force: true });
}

function emit(target) {
	fs.mkdirSync(target, { recursive: true });
	fs.copyFileSync(
		path.join(dist, "index.html"),
		path.join(target, "index.html"),
	);
	copyDir(path.join(dist, "_admin_client"), path.join(target, "_admin_client"));
	fs.writeFileSync(
		path.join(target, "manifest.webmanifest"),
		`${JSON.stringify(manifest, null, "\t")}\n`,
		"utf8",
	);
	fs.writeFileSync(path.join(target, "sw.js"), sw, "utf8");
}

emit(siteAdmin);
emit(capacitorAdmin);

// Capacitor's webDir root loads this redirect, then /admin/ serves the SPA.
fs.writeFileSync(
	path.join(dist, "index.html"),
	'<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/admin/"></head><body></body></html>\n',
	"utf8",
);

console.log("[client-shell] public/admin/ and admin/dist-client/admin/ ready");
