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
	/* AdminDashboard 的路由解析以 /admin/ 为前缀；静态 SPA 可能从根路径
	   或其他子路径启动，这里先把地址栏规范化到 /admin/... 再挂载。 */
	if (!window.location.pathname.startsWith("/admin")) {
		const rest = window.location.pathname.replace(/^\/+/, "");
		window.history.replaceState(
			null,
			"",
			`/admin/${rest}${window.location.search}${window.location.hash}`,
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
