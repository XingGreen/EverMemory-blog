/**
 * Capacitor wraps the static client SPA (pnpm admin:client:build) as an
 * Android app. No admin server is required: the app talks to GitHub directly.
 *
 * Local build (requires Android SDK + JDK on the machine):
 *   pnpm add -D @capacitor/cli @capacitor/core @capacitor/android
 *   pnpm admin:client:build
 *   npx cap add android
 *   npx cap sync android
 *   npx cap open android
 *
 * Intentionally untyped so repo checks stay green before the Capacitor
 * packages are installed; `npx cap` reads the default-exported object.
 */
const config = {
	appId: "org.evermemory.admin",
	appName: "EverMemory Admin",
	webDir: "admin/dist-client",
	server: {
		androidScheme: "https",
	},
	android: {
		allowMixedContent: false,
		captureConsole: true,
	},
};

export default config;
