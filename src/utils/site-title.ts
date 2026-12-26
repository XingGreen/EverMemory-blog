/**
 * 站点标题与导航栏标题的单一来源约定。
 *
 * `siteConfig.title` 是全站品牌名唯一来源；`siteConfig.navbar.title` 只是
 * 「导航栏显示不同名称」的可选覆盖，默认留空表示跟随站点标题。
 * 旧配置里 navbar.title 与 title 相同的值视为未覆盖（读取归一），
 * 避免用户改了站点标题后导航栏仍停在旧名。
 */

/** 导航栏实际显示标题：覆盖值为空或与站点标题相同（旧配置）时跟随站点标题 */
export function resolveNavbarTitle(
	siteTitle: string,
	navbarTitle?: string | null,
): string {
	const custom = (navbarTitle ?? "").trim();
	if (!custom || custom === siteTitle.trim()) return siteTitle;
	return custom;
}

/**
 * 读取归一：site 配置里 navbar.title 与 title 相同时清空为跟随。
 * 返回新对象，不修改入参；未命中时原样返回。
 */
export function normalizeSiteTitleConfig<
	T extends { title?: unknown; navbar?: unknown },
>(data: T): T {
	const nav = data?.navbar;
	if (!nav || typeof nav !== "object") return data;
	const navRecord = nav as Record<string, unknown>;
	const custom =
		typeof navRecord.title === "string" ? navRecord.title.trim() : "";
	if (!custom || custom !== String(data.title ?? "").trim()) return data;
	return { ...data, navbar: { ...navRecord, title: "" } };
}
