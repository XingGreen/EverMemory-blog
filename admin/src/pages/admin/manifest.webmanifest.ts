import type { APIRoute } from "astro";

/**
 * PWA manifest for the admin app. Served from /admin/ so the scope and
 * start_url stay inside the dashboard prefix; icons reuse the site favicons.
 */
export const prerender = false;

export const GET: APIRoute = () => {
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
	return new Response(JSON.stringify(manifest, null, "\t"), {
		headers: {
			"Content-Type": "application/manifest+json; charset=utf-8",
			"Cache-Control": "public, max-age=3600",
		},
	});
};
