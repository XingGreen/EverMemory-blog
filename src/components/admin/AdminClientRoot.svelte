<script lang="ts">
import { onMount } from "svelte";
import {
	adminConfig,
	backgroundWallpaper,
	editorConfig,
	fontConfig,
	siteConfig,
} from "@/config";
import { isClientMode } from "@/lib/admin-client/settings";
import AdminDashboard from "./AdminDashboard.svelte";
import ClientSetup from "./ClientSetup.svelte";

let mode = $state<"loading" | "setup" | "dashboard">("loading");

onMount(async () => {
	/* AdminDashboard 的路由解析以 /admin/ 为前缀。静态 SPA 可能从根路径、
	   /login/（登出回跳）或 /setup/ 启动，这些都不是后台内容路由，一律
	   规范化到 /admin/ 顶部再挂载；已经是 /admin/... 的深链保持不变。 */
	const path = window.location.pathname;
	if (/^\/(login|setup)(\/|$)/.test(path) || !path.startsWith("/admin")) {
		window.history.replaceState(
			null,
			"",
			`/admin/${window.location.search}${window.location.hash}`,
		);
	}
	mode = (await isClientMode()) ? "dashboard" : "setup";
});
</script>

{#if mode === "loading"}
	<div class="client-boot" aria-hidden="true"></div>
{:else if mode === "setup"}
	<div class="client-setup-page">
		<ClientSetup onConnected={() => (mode = "dashboard")} />
	</div>
{:else}
	<div class="admin-container" data-flush={adminConfig.sidebarFlush ? "on" : "off"}>
		<AdminDashboard
			siteName={siteConfig.title}
			siteConfig={siteConfig}
			backgroundWallpaper={backgroundWallpaper}
			fontConfig={fontConfig}
			editorMaxPageWidth={editorConfig.maxPageWidth || "100%"}
		/>
	</div>
{/if}

<style>
	.client-boot {
		min-height: 100vh;
	}

	.client-setup-page {
		padding: 1rem;
	}

	.admin-container {
		padding: 1.5rem;
		min-height: calc(100vh - 3rem);
		min-height: calc(100dvh - 3rem);
	}

	.admin-container[data-flush="on"] {
		padding: 0;
		min-height: 100vh;
		min-height: 100dvh;
	}

	@media (max-width: 1023px) {
		.admin-container {
			padding: 0;
			min-height: 100dvh;
		}
	}
</style>
