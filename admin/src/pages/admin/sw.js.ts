import type { APIRoute } from "astro";

/**
 * Minimal service worker for the admin app.
 * Caches the dashboard shell so a cold start can still show the UI offline;
 * every API/GitHub request goes straight to the network.
 */
export const prerender = false;

const SW_SOURCE = `const CACHE = "evermemory-admin-shell-v1";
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

export const GET: APIRoute = () =>
	new Response(SW_SOURCE, {
		headers: {
			"Content-Type": "application/javascript; charset=utf-8",
			"Service-Worker-Allowed": "/admin/",
			"Cache-Control": "no-cache",
		},
	});
