import { tick } from "svelte";
import { adminConfig } from "@/config/adminConfig";

let transitionSeq = 0;

/**
 * 手机端 Cover Transition：新页面从右侧滑入盖住旧页面。
 * 反向（返回）时旧页面向右滑出、露出上一页，对应 Predictive Back 的返回手势。
 *
 * 用 View Transitions API 保留旧页面快照；不支持的浏览器、关闭动画、
 * 用户偏好减少动态效果或时长为 0 时返回 false，由调用方走自己的回退。
 * 动画由 commit（路由或页面状态切换）触发，与骨架屏加载动画无关。
 */
export function playMobileCoverTransition(
	commit: () => void,
	direction: "forward" | "back" = "forward",
): boolean {
	if (typeof document === "undefined") return false;
	if (!window.matchMedia("(max-width: 1023px)").matches) return false;
	if (window.matchMedia("(prefers-reduced-motion: reduce)").matches)
		return false;
	if (adminConfig.pageTransition?.enable === false) return false;
	const duration = Math.max(0, adminConfig.pageTransition?.duration ?? 220);
	if (duration === 0) return false;
	const doc = document as Document & {
		startViewTransition?: (callback: () => Promise<void>) => {
			finished: Promise<void>;
		};
	};
	if (typeof doc.startViewTransition !== "function") return false;
	const root = document.documentElement;
	const seq = ++transitionSeq;
	root.classList.add("admin-page-cover");
	root.classList.toggle("admin-page-cover-back", direction === "back");
	root.style.setProperty("--admin-cover-duration", `${duration}ms`);
	const cleanup = () => {
		if (seq !== transitionSeq) return;
		root.classList.remove("admin-page-cover", "admin-page-cover-back");
		root.style.removeProperty("--admin-cover-duration");
	};
	try {
		const transition = doc.startViewTransition(async () => {
			commit();
			await tick();
		});
		transition.finished.then(cleanup, cleanup);
		return true;
	} catch {
		cleanup();
		return false;
	}
}
