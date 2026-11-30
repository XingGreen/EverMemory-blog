/**
 * 新手指引（Onboarding Tour）的状态持久化（仅客户端）
 * 首次进入控制台自动弹出；关闭/完成后标记，可在控制台随时重新查看。
 */
const TOUR_STORAGE_KEY = "firefly_admin_tour_done";

/**
 * 新手引导总开关（2026-11-30 owner 要求永久关闭）。
 *
 * 关闭后 `isTourDone()` 恒为真：首次进入控制台不再自动弹出，侧边栏「重新查看指引」
 * 按钮的入口由 AdminDashboard 一并隐藏。要恢复，把这里改回 true 即可。
 *
 * 注意：这不是"每个浏览器点一次关闭"——那个是 localStorage 标记，换设备/清缓存就会
 * 重新弹。owner 要的是全局不再出现，所以开关放在代码里，不依赖任何客户端状态。
 */
const TOUR_ENABLED = false;

/** 是否已看过（或跳过）引导 */
export function isTourDone(): boolean {
	if (!TOUR_ENABLED) return true;
	try {
		return localStorage.getItem(TOUR_STORAGE_KEY) === "1";
	} catch {
		return true;
	}
}

/** 标记引导已完成 */
export function markTourDone(): void {
	try {
		localStorage.setItem(TOUR_STORAGE_KEY, "1");
	} catch {
		// localStorage 不可用时静默忽略
	}
}

/** 重置引导标记（用于"重新查看指引"） */
export function resetTour(): void {
	try {
		localStorage.removeItem(TOUR_STORAGE_KEY);
	} catch {
		// 同上
	}
}
