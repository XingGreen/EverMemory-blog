import {
	getAdminRuntimeConfig,
	resolveAdminConfigAsset,
} from "./admin-runtime-config";
import { readSecretValue } from "./secret-io";

/** 解析后台使用的头像 URL；相对 src 路径走运行时取图端点，不依赖构建期 glob */
export async function resolveAvatarUrl(): Promise<string> {
	const config = await getAdminRuntimeConfig();
	return resolveAdminConfigAsset(config.profile.avatar || "");
}

/**
 * 后台侧边栏头像：跟随当前登录账号（ADMIN_GITHUB_ID 白名单里的那个）。
 * GitHub 头像 CDN 支持按数字 ID 直取，无需调用 API；
 * 未配置 ID 时回退到博主头像（运行时读取 profileConfig.avatar）。
 */
export async function resolveAdminAvatarUrl(): Promise<string> {
	const adminId = readSecretValue("ADMIN_GITHUB_ID").trim();
	if (adminId && /^\d+$/.test(adminId)) {
		return `https://avatars.githubusercontent.com/u/${adminId}`;
	}
	return resolveAvatarUrl();
}
