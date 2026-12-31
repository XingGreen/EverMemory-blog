<script lang="ts">
import { onMount, tick } from "svelte";
import Icon from "@/components/common/Icon.svelte";
import { adminConfig } from "@/config/adminConfig";
import { configFieldLabel } from "@/config/configFieldLabels";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import {
	loadConfig as loadConfigViaAdapter,
	loadExportBundle as loadExportBundleViaAdapter,
	loadPosts as loadPostsViaAdapter,
	saveConfig as saveConfigViaAdapter,
	savePost as savePostViaAdapter,
} from "@/lib/admin-client/adapter";
import { createTokenStore, verifyToken } from "@/lib/admin-client/auth/token";
import { GitHubClient } from "@/lib/admin-client/github/client";
import { clearSettings, isClientMode } from "@/lib/admin-client/settings";
import type { AdminPostsResponse } from "@/types/adminApi";
import type { AppearanceOption } from "@/types/adminConfig";
import type { BackgroundWallpaperConfig } from "@/types/backgroundWallpaper";
import type { FontSelectionConfig } from "@/types/fontConfig";
import type { SiteConfig } from "@/types/siteConfig";
import { probeAdminService, runProbeWithStages } from "@/utils/admin-probe";
import {
	CONFIG_GROUPS,
	CONFIG_ITEMS,
	getConfigDescKey,
	getConfigGroup,
	getConfigItem,
	getConfigLabelKey,
} from "@/utils/admin-settings";
import {
	clearLoggedOut,
	installAuthGuard,
	isLoggedOut,
	logout,
	onAuthExpired,
	relogin,
} from "@/utils/auth-expired";
import { playMobileCoverTransition } from "@/utils/cover-transition";
import { fetchWithTimeout } from "@/utils/fetch-timeout";
import { portalToBody } from "@/utils/floating";
import { isTourDone } from "@/utils/onboarding";
import { normalizeSiteTitleConfig } from "@/utils/site-title";
import {
	releaseAllLocks,
	releaseCurrentLock,
	tryLockRoute,
} from "@/utils/tab-lock";
import { createZip, readZip, readZipText, textBytes } from "@/utils/zip";
import AdminPage from "./AdminPage.svelte";
import ConfigSaveBar from "./ConfigSaveBar.svelte";
import ConfirmDialog from "./ConfirmDialog.svelte";
import DeleteConfirmModal from "./DeleteConfirmModal.svelte";
import type { DirtyDiffRow } from "./DirtyDiffList.svelte";
import LinksPage from "./LinksPage.svelte";
import MediaLibrary from "./MediaLibrary.svelte";
import OnboardingTour from "./OnboardingTour.svelte";
import PostEditor from "./PostEditor.svelte";
import PostHistoryPage from "./PostHistoryPage.svelte";
import PostList from "./PostList.svelte";
import { createPageIntroStore } from "./page-intro.svelte";
import SecretManager from "./SecretManager.svelte";
import SessionManager from "./SessionManager.svelte";
import SettingsWorkspace from "./SettingsWorkspace.svelte";
import SyncPage from "./SyncPage.svelte";
import TaxonomyManager from "./TaxonomyManager.svelte";

/**
 * 已从设置页提到主侧边栏的配置项。
 * 旧地址 /admin/settings/gallery/ 之类的书签必须仍能落地，
 * 否则用户保存的链接会变成 404。键是旧 section，值是新的页面标识。
 * friends 整项并入 /admin/links/（页面设置 + 友链列表两个标签），
 * 设置页不再保留重复入口。
 */
const MOVED_SETTINGS: Record<string, { page: Page }> = {
	gallery: { page: "gallery" },
	media: { page: "media" },
	app: { page: "apps" },
	announcement: { page: "announcement" },
	friends: { page: "links" },
};

type Post = {
	id: string;
	slug: string;
	title: string;
	author: string;
	category: string;
	tags: string[];
	published: string;
	updated: string | null;
	draft: boolean;
	description: string;
	image: string;
	pinned: boolean;
	filePath: string;
};

type ViewMode = "list" | "edit" | "create";
type Page =
	| "dashboard"
	| "posts"
	/** 文章历史版本（独立 URL，见 Route.page === "history"） */
	| "history"
	/** 同步工作台（/admin/sync/，左列表右详情） */
	| "sync"
	/** 友链管理（/admin/links/） */
	| "links"
	/** 以下四项原在设置页里，本质是条目管理，提到主侧边栏 */
	| "gallery"
	| "apps"
	| "announcement"
	/** 媒体库（/admin/media/）：文章配图与站点资源的统一管理 */
	| "media"
	| "categories-and-tags"
	| "settings"
	| "env"
	| "sessions"
	| "404";

// 基于 URL 路径的真实路由（History API）：
//   /admin/                      → 首页
//   /admin/posts/                → 文章列表
//   /admin/posts/new/            → 新建文章
//   /admin/posts/edit/:slug/     → 编辑文章
//   /admin/categories/           → 分类管理
//   /admin/tags/                 → 标签管理
//   /admin/settings/             → 网站配置（概览）
//   /admin/settings/:key/        → 网站配置（具体配置文件子页）
//   /admin/env/                  → 环境变量（密钥配置等）
//   /admin/user/、/admin/secrets/ → 旧地址，归一化到 /admin/env/
//   /admin/articles/*            → 旧地址，归一化到 /admin/posts/*
type Route =
	| { page: "login" }
	| { page: "dashboard" }
	| { page: "posts" }
	| { page: "create" }
	| { page: "edit"; slug: string }
	/** 历史版本：/admin/posts/edit/:slug/history/[:revisionId]/ */
	| { page: "history"; slug: string; revisionId: string }
	/** 同步工作台：/admin/sync/ 与 /admin/sync/:slug/ */
	| { page: "sync"; slug: string }
	/** 友链管理：/admin/links/ */
	| { page: "links" }
	| { page: "categories-and-tags" }
	| { page: "settings"; section?: string }
	| { page: "env" }
	/* 会话管理：从设置页独立出来，入口挂在侧栏 */
	| { page: "sessions" }
	/* 无效路径：不在后台内渲染任何页面，直接交给项目原有的 /404 */
	| { page: "404" };

let {
	avatarUrl = "",
	siteName = "",
	logoType = "icon",
	logoValue = "",
	logoUrl = null,
	logoAlt = "",
	logoFollowTheme = false,
	wallpaperDesktop = "",
	wallpaperMobile = "",
	siteConfig = {},
	backgroundWallpaper = {},
	fontConfig = {},
	editorMaxPageWidth = "100%",
}: {
	avatarUrl?: string;
	siteName?: string;
	logoType?: "icon" | "image" | "url";
	logoValue?: string;
	logoUrl?: string | null;
	logoAlt?: string;
	logoFollowTheme?: boolean;
	/** 前台壁纸首张（桌面）。src 目录图片由 resolveAdminWallpaper 在服务端解析成运行时 URL */
	wallpaperDesktop?: string;
	/** 前台壁纸首张（移动）。为空时复用桌面图 */
	wallpaperMobile?: string;
	/** 跟随前台时使用的运行时配置（服务端实时读取后下发） */
	siteConfig?: Partial<SiteConfig>;
	backgroundWallpaper?: Partial<BackgroundWallpaperConfig>;
	fontConfig?: Partial<FontSelectionConfig>;
	editorMaxPageWidth?: string;
} = $props();

/** 客户端模式（PWA / 本地令牌）：不依赖服务端会话，隐藏服务端专属入口 */
let clientMode = $state(false);
// 直接读取会话状态，避免后台页在未登录时先闪现登录表单
let isVerified = $state(
	typeof sessionStorage !== "undefined"
		? sessionStorage.getItem("admin_verified") === "true"
		: false,
);
let adminUsername = $state("");
/** 刚登录：等外壳通过验证后再弹「登录成功」，否则计时会在渲染前走完。
    必须在组件初始化时就读地址栏——SPA 启动会把地址栏规范化成 /admin/，
    到 onMount 时 ?login=ok 已经被抹掉了。 */
let loginToastPending = $state(
	typeof window !== "undefined" &&
		new URL(window.location.href).searchParams.get("login") === "ok",
);
/** 服务端配置错误（如缺签名密钥）：显示原因，不跳转 */
let configError = $state("");
// 存储降级：KV 熔断时后台仍可用（仅 JWT 鉴权），但会话表能力受限
let storageDegraded = $state(false);

/* ── 后台外观（src/config/adminConfig.ts 下发）─────────────────────────
   每个选项独立取「跟随前台 / 后台单独设置」：source = follow 时读前台的
   siteConfig / backgroundWallpaper / fontConfig 的对应字段，custom 时读该选项的 value。
   页面切换动画与对话框模糊是后台自身的交互，不参与外观策略，仍按各开关执行。 */
const appearance = adminConfig.appearance ?? {};

function isCustomOption<T>(option: AppearanceOption<T> | undefined): boolean {
	return option?.source === "custom";
}

/** 选项取值：custom 用自己的 value，follow 用前台对应字段 */
function optionValue<T>(
	option: AppearanceOption<T> | undefined,
	followValue: T,
	fallback: T,
): T {
	return isCustomOption(option) ? (option?.value ?? fallback) : followValue;
}

const clampUnit = (value: number): number =>
	Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));

/** 侧边栏紧贴模式：贴左缘、全高、四角直角；内容区保持画布式空隙 */
const sidebarFlush = adminConfig.sidebarFlush !== false;

const adminViewDuration = Math.max(
	0,
	adminConfig.pageTransition?.duration ?? 220,
);

const adminDialogBlur = (() => {
	if (adminConfig.dialogBlur?.enable === false) return "0px";
	return `${Math.max(0, adminConfig.dialogBlur?.radius ?? 4)}px`;
})();

/** 连续圆角：默认关闭。下发为 CSS 变量，由 admin.css 的通配规则消费。 */
const adminCornerShape = adminConfig.squircleCorners ? "squircle" : "round";

/** 后台单独设置的地址可能是 public 路径、远程 URL 或相对路径，前两种原样用 */
const wallpaperUrl = (raw: string): string => {
	const value = raw.trim();
	if (!value) return "";
	if (/^https?:\/\//.test(value) || value.startsWith("/")) return value;
	return `${import.meta.env.BASE_URL ?? "/"}${value.replace(/^\//, "")}`;
};

/** 壁纸模式：跟随前台时读 backgroundWallpaper.mode */
const wallpaperMode = optionValue(
	appearance.wallpaper?.mode,
	backgroundWallpaper.mode ?? "banner",
	"banner",
);

/** 桌面壁纸：跟随前台时用服务端解析好的前台壁纸地址 */
const desktopOption = appearance.wallpaper?.desktop;
const wallpaperDesktopSrc = isCustomOption(desktopOption)
	? wallpaperUrl(desktopOption?.value ?? "")
	: wallpaperDesktop.trim();
/** 移动端缺图时复用桌面图，避免窄屏只剩纯色底 */
const mobileOption = appearance.wallpaper?.mobile;
const wallpaperMobileSrc =
	(isCustomOption(mobileOption)
		? wallpaperUrl(mobileOption?.value ?? "")
		: wallpaperMobile.trim()) || wallpaperDesktopSrc;

/* 壁纸可见度：overlay 是「遮罩不透明度」，越大背景越淡，所以图层取它的补值。
   跟随前台时读前台的壁纸遮罩暗度（backgroundWallpaper.common.dimOpacity）。 */
const wallpaperVeil = clampUnit(
	optionValue(
		appearance.wallpaper?.overlay,
		backgroundWallpaper.common?.dimOpacity ?? 0.15,
		0.82,
	),
);
const wallpaperOpacity = 1 - wallpaperVeil;

const wallpaperOn =
	wallpaperMode !== "none" &&
	Boolean(wallpaperDesktopSrc || wallpaperMobileSrc);

/* 主题色相：follow 取前台配置的 siteConfig.themeColor.hue，custom 取后台自己的值。
   后台只有管理员、没有访客，不读取访客侧的 localStorage 运行时色相。 */
const clampHue = (value: number): number =>
	Math.min(360, Math.max(0, Number.isFinite(value) ? value : 270));

const hueOption = appearance.themeColor?.hue;
const followHue = siteConfig.themeColor?.hue ?? 270;
const resolvedHue = clampHue(
	isCustomOption(hueOption) ? (hueOption?.value ?? followHue) : followHue,
);

/** 卡片描边：后台单独设置时按该项取值，否则由前台的 enable-card-border 类决定 */
const adminCardBorder = isCustomOption(appearance.card?.border)
	? appearance.card?.border?.value
		? "on"
		: "off"
	: "";

/** 卡片跟随主题色相：跟随前台时读 siteConfig.card.followTheme */
const cardFollowTheme = optionValue(
	appearance.card?.followTheme,
	Boolean(siteConfig.card?.followTheme),
	false,
);

/** 字体：跟随前台时按 fontConfig.selected 生成与前台一致的字体栈 */
const followFontFamily = (() => {
	if (!fontConfig.enable) return "";
	const selected = fontConfig.selected
		? Array.isArray(fontConfig.selected)
			? fontConfig.selected
			: [fontConfig.selected]
		: [];
	const vars = selected.filter((item) => item && item !== "system");
	return vars.length
		? [...vars.map((item) => `var(${item})`), "var(--font-sans)"].join(", ")
		: "";
})();
const fontOption = appearance.font?.family;
const adminFontFamily = isCustomOption(fontOption)
	? (fontOption?.value ?? "").trim()
	: followFontFamily;

/* 主题色相与字体写回 <html>：--primary / --page-bg / --btn-* 都在 :root 用
   `oklch(… var(--hue))` 一次性求值，覆盖在 .admin-layout 上的 --hue 不会重算这些派生
   token（实测：布局层 --hue 改成 30，卡片底色不变）；字体同理——body 的 font-family
   在根上求值。所以这两项必须挂在 documentElement 上，卸载时还原。 */
$effect(() => {
	if (typeof document === "undefined") return;
	const root = document.documentElement;
	const prevHue = root.style.getPropertyValue("--hue");
	const prevFont = root.style.getPropertyValue("--admin-font-family");
	root.style.setProperty("--hue", String(resolvedHue));
	if (adminFontFamily) {
		root.style.setProperty("--admin-font-family", adminFontFamily);
	} else {
		root.style.removeProperty("--admin-font-family");
	}
	return () => {
		if (prevHue) root.style.setProperty("--hue", prevHue);
		else root.style.removeProperty("--hue");
		if (prevFont) root.style.setProperty("--admin-font-family", prevFont);
		else root.style.removeProperty("--admin-font-family");
	};
});

/* 卡片跟随主题色相复用前台的 body.card-follow-theme-hue 规则：
   跟随前台时与 Layout 写入的类一致，后台单独设置时按该选项覆盖。 */
$effect(() => {
	if (typeof document === "undefined") return;
	const body = document.body;
	const had = body.classList.contains("card-follow-theme-hue");
	body.classList.toggle("card-follow-theme-hue", cardFollowTheme);
	return () => {
		body.classList.toggle("card-follow-theme-hue", had);
	};
});

/** 内容区宽度上限：跟随前台时读 siteConfig.pageWidth，0 表示铺满 */
const followPageWidth = Math.max(0, siteConfig.pageWidth ?? 100);
const resolvedPageWidth = Math.max(
	0,
	optionValue(appearance.layout?.pageWidth, followPageWidth, 0),
);
const adminPageWidth = resolvedPageWidth > 0 ? `${resolvedPageWidth}rem` : "";

/**
 * 页面切换动画类：**只在用户点击导航时挂上**。
 *
 * 早先是 $effect 监听 activePage，导致刷新页面、直接打开链接、
 * 浏览器前进后退都会播一遍入场动画——用户明确要求「动画只绑在入口按钮上，
 * 刷新不得播放」。所以改成由 navigate() 显式触发。
 *
 * 实现顺序必须是「摘类 → 下一帧挂类」：同一元素带着同一个 animation-name 时，
 * 改其他属性不会让动画重播。
 */
let viewAnimClass = $state("");
let viewAnimTimer: ReturnType<typeof setTimeout> | null = null;

function playViewTransition() {
	if (adminConfig.pageTransition?.enable === false) return;
	const effect = adminConfig.pageTransition?.effect ?? "slide-fade";
	const duration = Math.max(0, adminConfig.pageTransition?.duration ?? 220);
	if (duration === 0) return;

	if (viewAnimTimer) clearTimeout(viewAnimTimer);
	viewAnimClass = "";
	requestAnimationFrame(() => {
		viewAnimClass = `admin-view-enter admin-view-${effect}`;
		viewAnimTimer = setTimeout(() => {
			viewAnimClass = "";
			viewAnimTimer = null;
		}, duration + 60);
	});
}

let posts = $state<Post[]>([]);
/** 这批文章的读取来源：本地源码树 or 远端仓库（接口下发） */
let contentSource = $state<"local" | "github">("local");
let isLoading = $state(true);
let error = $state("");
/* 并发请求守卫：同一份数据被两个入口同时拉取时，只认最后一次发出的请求 */
let postsRequestSeq = 0;
/** 同步徽章只在首次进入文章管理页时拉一次远端，之后进列表复用结果 */
let syncBadgesLoaded = false;
let settingsRequestSeq = 0;
let route = $state<Route>({ page: "login" });
let editingPost = $state<Post | null>(null);
let showDeleteModal = $state(false);
let deletingPost = $state<Post | null>(null);
let deleteTrigger: HTMLElement | null = null;
/**
 * 通知的撤回动作。
 * 只有「刚做完、还能反悔」的操作才带这个参数（例如删除文章）。
 * 提供 undo 时通知停留更久，否则用户来不及看清按钮就消失了。
 */
type ToastUndo = { label: string; run: () => void | Promise<void> };

/**
 * 提示条的两种形态（docs/ADMIN_UI.md 与 owner 2026-12-05 的区分）：
 *   toast   轻提示：无倒计时、无进度条、无关闭钮，约 2.4s 自行消失。
 *           用于「做完了」这类只需一眼确认的反馈。
 *   notice  通知：有倒计时进度条、可暂停、可手动关闭。
 *           用于需要读几个字才能判断的场合（失败原因、同步进度、带撤回的删除）。
 * 判据不是颜色而是「要不要读」：带 undo 或显式时长 ≥ 5s 的都是通知。
 */
type ToastKind = "toast" | "notice";
const TOAST_MS = 2400;
/** 达到这个时长即视为「需要阅读」，走通知形态 */
const NOTICE_MIN_MS = 5000;

/**
 * 提示条队列。
 *
 * 每个条目自带定时器与暂停状态：一条被暂停不影响别的条继续倒计时，
 * 这是单槽实现做不到的。
 *
 * 合并规则（owner 2026-11-30 下达）：**同类合并、异类并列**。
 * 「同类」= 同样的 kind + type + message —— 例如连点两次复制，
 * 不该叠出两条一模一样的「链接已复制」。异类各自独立展示，互不顶替。
 */
interface ToastItem {
	id: number;
	message: string;
	type: "success" | "error";
	kind: ToastKind;
	undo: ToastUndo | null;
	duration: number;
	/** 递增即重建进度条元素，让倒计时从 100% 重播 */
	progressKey: number;
	paused: boolean;
	timer: ReturnType<typeof setTimeout> | null;
}

let toasts = $state<ToastItem[]>([]);
let toastSeq = 0;
/** 是否在某个提示条内按下过：window 级松开只在此为真时恢复 */
let toastPressedId: number | null = null;

/** 队列上限：再多就没人看，也会把屏幕铺满 */
const TOAST_QUEUE_LIMIT = 4;
// 环境变量页保存栏状态：由 SecretManager 上报，保存栏渲染在
// AdminPage 的 footer 槽位（滚动容器之外，始终可见）
let secretSaveState = $state<{
	writable: boolean;
	loading: boolean;
	saving: boolean;
	changedCount: number;
	diffRows: {
		key: string;
		label: string;
		kind: "add" | "replace" | "remove";
		from: string;
		to: string;
		masked: boolean;
	}[];
	scrollToField: (key: string) => void;
	save: () => void;
	discard: () => void;
} | null>(null);
// 保存栏改动清单是否展开
let dirtyListOpen = $state(false);

// 站内切换页面时的未保存拦截：leaveConfirmOpen 为真即弹出确认框，
// pendingPath 记录确认后要跳转的目标路径。
// 注意不要用「函数作 $state」——Svelte 对函数值不会触发重渲染。
let leaveConfirmOpen = $state(false);
/** 触发离开确认的来源：环境变量页或设置页，决定弹窗正文 */
let leaveReason = $state<"env" | "settings">("env");
/** 会话过期提示（由 auth-expired 的单例闸门保证只弹一次） */
let authExpiredOpen = $state(false);
/** 同步面板：所有「同步文章」入口统一打开它，不再直接触发拉取 */
let pendingPath = $state("");
let tourOpen = $state(false);
let isSyncing = $state(false);
// GitHub 连通性状态：idle=默认（未测试） / checking=测试中 / ok=连接正常 / fail=无法连接
let githubStatus = $state<"idle" | "checking" | "ok" | "fail">("idle");
// GitHub 状态图标映射（icon: 属性形式声明，供构建期图标扫描识别）
const githubIconProps: Record<
	"idle" | "checking" | "ok" | "fail",
	{ icon: string }
> = {
	idle: { icon: "material-symbols:cloud-done-outline" },
	checking: { icon: "material-symbols:sync" },
	ok: { icon: "material-symbols:cloud-done-outline" },
	fail: { icon: "material-symbols:cloud-off-outline" },
};
// 后台服务连通性状态：与 GitHub 同构
let adminStatus = $state<"idle" | "checking" | "ok" | "fail">("idle");
// 单次请求 + 浏览器实测的网络阶段分解。
// 结果不内联在状态行里，改由「查看详情」进入内嵌详情页展示，
// 避免探测完成后卡片被动增高、左右两栏高度失衡。
let adminProbeResults = $state<
	{ label: string; ms: number; isTotal?: boolean; detail?: string }[]
>([]);
// 当前所处测试步骤的文案：测试过程中替换掉「测试中/连接正常」，
// 使状态区高度恒定，同时让用户看到进展到哪一步
let adminProbeStage = $state("");
// 当前步骤序号：驱动步骤指示条逐段点亮
let adminProbeStageIndex = $state(0);
// 是否已完成过一次完整探测：决定按钮是「测试连通性」还是「查看详情」
let adminProbeDone = $state(false);
// 详情视图开关：在卡片内容区内部切换，不跳转路由
let adminStatusDetail = $state(false);
// 探针端点：requireAuth 会查一次 KV，选最轻的 ping 端点，
// 串行多端点会把耗时与 KV 查询次数成倍放大。
const ADMIN_PROBE_URL = "/api/admin/service-ping/";
// 探测步骤序列：文案复用既有 probe* key，保证与详情页分段行完全一致。
// 顺序对应 PerformanceResourceTiming 的四个阶段。
const ADMIN_PROBE_STAGES = [
	I18nKey.probeDns,
	I18nKey.probeConnect,
	I18nKey.probeRequest,
	I18nKey.probeDownload,
] as const;
// 每一步的最短驻留时间(ms)。本地回环请求常常几十毫秒就返回，
// 步骤文案还没来得及渲染就被结果覆盖，因此请求与推进并行、
// 并为每步保底驻留时长：再快的请求也能看清逐步推进，
// 慢请求则自然由真实耗时接续，不额外拖慢。
const ADMIN_STAGE_MIN_DWELL = 180;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const adminIconProps: Record<
	"idle" | "checking" | "ok" | "fail",
	{ icon: string }
> = {
	idle: { icon: "material-symbols:dns-outline" },
	checking: { icon: "material-symbols:sync" },
	ok: { icon: "material-symbols:check-circle-outline" },
	fail: { icon: "material-symbols:cloud-off-outline" },
};
// 网站配置详情页状态（操作按钮提升到页头，由父级统一管理）
// json 配置为对象；html 等原始文本配置为字符串
let settingsData = $state<Record<string, any> | string | null>(null);
// 配置源码注释提取出的字段描述（路径 → 中文原文，展示时走 i18n）
let settingsHints = $state<Record<string, string>>({});
let settingsError = $state("");
let settingsLoading = $state(false);
/** 设置页加载请求的客户端超时上限：超时即中断并结束 loading，避免无限等待 */
/** 当前在途的配置加载请求；切换分区/重新加载时先取消上一次，避免旧请求悬挂 */
let settingsSaving = $state(false);
// 已加载/已保存时的基准快照：用于判断设置页是否存在未保存改动
let settingsBaselineData = $state("");
/** 基准快照解析成对象，供设置字段单字段重置 */
const settingsBaselineObject = $derived.by<Record<string, unknown> | null>(
	() => {
		if (!settingsBaselineData) return null;
		try {
			const parsed: unknown = JSON.parse(settingsBaselineData);
			return parsed && typeof parsed === "object" && !Array.isArray(parsed)
				? (parsed as Record<string, unknown>)
				: null;
		} catch {
			return null;
		}
	},
);
/** 设置页未保存改动清单是否展开（对应环境变量页的 dirtyListOpen） */
let settingsDirtyListOpen = $state(false);
/** 从脏清单跳转时短暂高亮的字段路径（对应环境变量页的 flashKey） */
let settingsFlashKey = $state("");
// 线上（Serverless）环境：配置仅存于 GitHub 远程仓库，表单基于构建快照
let settingsRemote = $state(false);
// 后台页头：深浅模式切换按钮的当前状态（亮色显示月亮图标，暗色显示太阳）
let isDark = $state(false);

// 深浅模式切换：与应用全局主题保持一致（localStorage "theme" + html.dark/data-theme）
function toggleTheme() {
	const root = document.documentElement;
	const next = isDark ? "light" : "dark";
	// 换肤前先关掉全页过渡：否则几百个元素的颜色动画会同时开跑，
	// 设置页实测主线程长任务 195–285ms → 113–141ms（见 admin.css 同名规则）。
	root.classList.add("theme-switching");
	root.classList.toggle("dark", next === "dark");
	root.setAttribute("data-theme", next);
	localStorage.setItem("theme", next);
	isDark = next === "dark";
	// 两帧后再恢复：第一帧完成换肤，第二帧给浏览器留出提交机会
	requestAnimationFrame(() => {
		requestAnimationFrame(() => root.classList.remove("theme-switching"));
	});
}

// 侧边栏状态
let isSidebarOpen = $state(false); // 移动端侧边栏抽屉是否打开
let sidebarCollapsed = $state(false); // 桌面端侧边栏是否折叠（仅图标模式）

/* ── Predictive Back 历史栈 ──
   手机端把抽屉与设置字段页也放进历史：系统返回先关抽屉、再从字段页退回目录，
   最后才离开当前页面；popstate 前进/后退按历史深度决定 Cover Transition 方向。 */
let historyDepth = 0;
/** 抽屉打开时占用的历史条目：关闭时 back 掉，导航时用 replaceState 覆盖 */
let sidebarHistoryPushed = false;
/** 主动 history.back() 关抽屉时忽略随之而来的 popstate */
let ignoreNextPop = false;

function openSidebar() {
	if (isSidebarOpen) return;
	isSidebarOpen = true;
	if (!window.matchMedia("(max-width: 1023px)").matches) return;
	history.pushState({ ...(history.state ?? {}), adminLayer: "sidebar" }, "");
	sidebarHistoryPushed = true;
}

function closeSidebar() {
	if (!isSidebarOpen) return;
	isSidebarOpen = false;
	if (!sidebarHistoryPushed) return;
	sidebarHistoryPushed = false;
	ignoreNextPop = true;
	history.back();
}

/* 抽屉展开时锁住底层页面的滚动。
   手机上侧栏是 fixed 浮层，底层若仍可滚动，手指在抽屉外滑动会带着背后页面
   一起走，看起来像「抽屉飘在滚动的内容上」；抽屉内部自己有滚动区，不受影响。
   只在窄屏锁：桌面态 isSidebarOpen 恒为 false，但视口拉宽时若残留 true，
   这里用 matchMedia 兜底，避免把桌面整页锁死。 */
$effect(() => {
	if (typeof window === "undefined") return;
	const root = document.documentElement;
	const narrow = window.matchMedia("(max-width: 1023px)").matches;
	const lock = isSidebarOpen && narrow;
	const previous = root.style.overflow;
	if (lock) root.style.overflow = "hidden";
	return () => {
		root.style.overflow = previous;
	};
});

if (typeof window !== "undefined") {
	const savedCollapsed = localStorage.getItem("admin-sidebar-collapsed");
	if (savedCollapsed === "true") sidebarCollapsed = true;
}

// 折叠/展开侧边栏：折叠时仅保留图标
function toggleCollapseSidebar() {
	sidebarCollapsed = !sidebarCollapsed;
	localStorage.setItem("admin-sidebar-collapsed", String(sidebarCollapsed));
}

/**
 * 侧栏导航的点击波纹。
 *
 * 事件挂在侧栏容器上做委托（导航项有 button / a 两种标签，逐个绑定会重复十几次）。
 * 侧栏位于带 zoom 的 .admin-content 内，getBoundingClientRect 拿到的是放大后的
 * 视觉坐标，因此用 rect 与 offsetWidth 的比值换算回本地坐标，否则波纹中心会偏。
 */
function spawnNavRipple(e: PointerEvent) {
	if (
		typeof window !== "undefined" &&
		window.matchMedia("(prefers-reduced-motion: reduce)").matches
	) {
		return;
	}
	const item = (e.target as HTMLElement | null)?.closest?.(
		".nav-item",
	) as HTMLElement | null;
	if (!item || item.hasAttribute("disabled")) return;

	const rect = item.getBoundingClientRect();
	const zoom = item.offsetWidth > 0 ? rect.width / item.offsetWidth : 1;
	const size = Math.max(rect.width, rect.height) * 1.8;
	const left = (e.clientX - rect.left) / zoom - size / 2;
	const top = (e.clientY - rect.top) / zoom - size / 2;

	const ripple = document.createElement("span");
	ripple.className = "nav-ripple";
	ripple.style.width = `${size}px`;
	ripple.style.height = `${size}px`;
	ripple.style.left = `${left}px`;
	ripple.style.top = `${top}px`;
	item.appendChild(ripple);
	ripple.addEventListener("animationend", () => ripple.remove(), {
		once: true,
	});
}

const activePage = $derived<Page>(
	route.page === "404"
		? "404"
		: route.page === "dashboard"
			? "dashboard"
			: route.page === "history"
				? "history"
				: route.page === "sync"
					? "sync"
					: route.page === "links"
						? "links"
						: route.page === "media"
							? "media"
							: route.page === "gallery"
								? "gallery"
								: route.page === "apps"
									? "apps"
									: route.page === "announcement"
										? "announcement"
										: route.page === "settings"
											? "settings"
											: route.page === "env"
												? "env"
												: route.page === "categories-and-tags"
													? "categories-and-tags"
													: route.page === "sessions"
														? "sessions"
														: "posts",
);

const viewMode = $derived<ViewMode>(
	route.page === "create" ? "create" : route.page === "edit" ? "edit" : "list",
);

/**
 * 沉浸工作区：文章新建/编辑与历史版本页不渲染全局侧栏和移动顶栏，
 * 由页面自身顶栏（含左上角退出键）占满整个视口。
 * 参考 flare-stack-blog 的 admin-editor-layout 路由分流。
 */
const immersiveWorkspace = $derived(
	(activePage === "posts" && viewMode !== "list") || activePage === "history",
);

/**
 * 本机「编辑页面锁定」是否作用于当前页：设置页不锁（开关本身在那一页，
 * 锁上就再也关不掉），概览页只有状态卡与跳转、404 只有提示，都不是编辑面。
 * 它只管「锁不锁」，不管锁上之后弹窗里有哪些按钮。
 */
const editLockApplies = $derived(
	adminConfig.editLock === true &&
		activePage !== "settings" &&
		activePage !== "dashboard" &&
		activePage !== "404",
);

/** 配置草稿的快照序列化；循环引用等异常时退化为字符串比较 */
function serializeSettings(value: unknown): string {
	try {
		return JSON.stringify(value) ?? "";
	} catch {
		return String(value);
	}
}

/** 设置页是否存在未保存改动（比表单数据的快照） */
const settingsDirty = $derived.by(() => {
	if (!settingsKey || settingsLoading) return false;
	if (settingsData === null) return false;
	return serializeSettings(settingsData) !== settingsBaselineData;
});

/** 设置页保存按钮文案：保存中显示进度，其余沿用「保存配置」（与环境变量页一致，不改写为「已保存」） */
const settingsSaveLabel = $derived(
	settingsSaving ? i18n(I18nKey.configSaving) : i18n(I18nKey.configSave),
);

function clipDiffValue(value: string): string {
	if (!value) return "";
	return value.length > 40 ? `${value.slice(0, 40)}…` : value;
}

/** 把配置对象摊平成「字段路径 → 展示值」，用于生成环境变量页同款逐行 diff */
function flattenConfigValue(
	value: unknown,
	prefix: string,
	out: Map<string, string>,
) {
	if (value !== null && typeof value === "object" && !Array.isArray(value)) {
		const entries = Object.entries(value as Record<string, unknown>);
		if (!entries.length) {
			if (prefix) out.set(prefix, "{}");
			return;
		}
		for (const [key, child] of entries) {
			flattenConfigValue(child, prefix ? `${prefix}.${key}` : key, out);
		}
		return;
	}
	if (Array.isArray(value)) {
		const hasObjects = value.some(
			(item) => item !== null && typeof item === "object",
		);
		if (hasObjects) {
			if (!value.length) {
				if (prefix) out.set(prefix, "[]");
				return;
			}
			value.forEach((item, index) => {
				flattenConfigValue(
					item,
					prefix ? `${prefix}.${index}` : String(index),
					out,
				);
			});
			return;
		}
		out.set(prefix, JSON.stringify(value));
		return;
	}
	out.set(prefix, value === null ? "null" : String(value));
}

/** 文本（源码 / HTML 配置）按行比较，生成同款 diff 行 */
function buildTextDiffRows(
	beforeText: string,
	afterText: string,
): DirtyDiffRow[] {
	if (beforeText === afterText) return [];
	const beforeLines = beforeText.split(/\r?\n/);
	const afterLines = afterText.split(/\r?\n/);
	const rows: DirtyDiffRow[] = [];
	const max = Math.max(beforeLines.length, afterLines.length);
	for (let i = 0; i < max && rows.length < 30; i++) {
		const before = beforeLines[i];
		const after = afterLines[i];
		if (before === after) continue;
		rows.push({
			key: `L${i + 1}`,
			kind:
				before === undefined
					? "add"
					: after === undefined
						? "remove"
						: "replace",
			from: clipDiffValue(before ?? ""),
			to: clipDiffValue(after ?? ""),
			masked: false,
		});
	}
	return rows;
}

/** 设置页未保存改动的逐行 diff（表单按字段，html 等文本配置按行） */
const settingsDiffRows = $derived.by<DirtyDiffRow[]>(() => {
	if (!settingsKey || settingsLoading) return [];
	if (typeof settingsData === "string") {
		let baseline = "";
		try {
			baseline = settingsBaselineData
				? String(JSON.parse(settingsBaselineData))
				: "";
		} catch {
			baseline = "";
		}
		return buildTextDiffRows(baseline, settingsData);
	}
	if (!settingsData || typeof settingsData !== "object") return [];
	let baseline: unknown = {};
	try {
		baseline = settingsBaselineData ? JSON.parse(settingsBaselineData) : {};
	} catch {
		baseline = {};
	}
	const before = new Map<string, string>();
	const after = new Map<string, string>();
	flattenConfigValue(baseline, "", before);
	flattenConfigValue(settingsData, "", after);
	const rows: DirtyDiffRow[] = [];
	for (const key of new Set([...before.keys(), ...after.keys()])) {
		const hasBefore = before.has(key);
		const hasAfter = after.has(key);
		const from = before.get(key) ?? "";
		const to = after.get(key) ?? "";
		if (hasBefore && hasAfter && from === to) continue;
		// diff 主文本用字段名（用户认得的名字），路径降为副文本
		const segment = key.split(".").pop() || key;
		const groupId = getConfigGroup(settingsKey ?? "");
		const groupLabelKey =
			CONFIG_GROUPS.find((group) => group.id === groupId)?.labelKey ??
			I18nKey.configGroupFeature;
		rows.push({
			key,
			kind: !hasBefore ? "add" : !hasAfter ? "remove" : "replace",
			from: clipDiffValue(from),
			to: clipDiffValue(to),
			masked: false,
			label: configFieldLabel(segment),
			path: `${i18n(groupLabelKey)} › ${key}`,
		});
	}
	return rows;
});

/** 未保存字段路径集合：传给 ConfigEditor 做行级高亮 */
const settingsDirtyPaths = $derived(
	new Set(settingsDiffRows.map((row) => row.key)),
);

/** 放弃设置页未保存改动：表单回滚到基准快照 */
function discardSettings() {
	if (settingsBaselineData) {
		try {
			settingsData = JSON.parse(settingsBaselineData);
		} catch {
			// 基准快照异常时不回滚，避免把数据清空
		}
	}
	settingsDirtyListOpen = false;
}

/** 从脏清单跳回对应设置字段（文本配置直接定位编辑器） */
function scrollToSettingsField(key: string) {
	settingsFlashKey = key;
	setTimeout(() => {
		if (settingsFlashKey === key) settingsFlashKey = "";
	}, 1600);
	// 页签模式下目标字段可能尚未挂载，等下一帧再定位
	requestAnimationFrame(() => {
		if (typeof settingsData === "string") {
			document
				.querySelector<HTMLElement>(
					".settings-body .json-editor, .admin-page-body .json-editor",
				)
				?.scrollIntoView({ behavior: "smooth", block: "center" });
			return;
		}
		const candidates = [
			key,
			key.replace(/\.\d+(?=\.|$)/g, ""),
			// 外观单选项按行渲染：脏路径落在 .source / .value，定位到所在选项行
			key.replace(/\.(?:source|value)$/, ""),
		];
		let field: HTMLElement | null = null;
		for (const candidate of candidates) {
			field = document.querySelector<HTMLElement>(
				`[data-config-path="${CSS.escape(candidate)}"]`,
			);
			if (field) break;
		}
		if (!field) return;
		field.scrollIntoView({ behavior: "smooth", block: "center" });
		const body = document.querySelector<HTMLElement>(
			".settings-body, .admin-page-body",
		);
		if (body) {
			const bodyRect = body.getBoundingClientRect();
			const fieldRect = field.getBoundingClientRect();
			if (fieldRect.top < bodyRect.top || fieldRect.bottom > bodyRect.bottom) {
				body.scrollTop += fieldRect.top - bodyRect.top - 80;
			}
		}
	});
}

const settingsSection = $derived(
	route.page === "settings" ? route.section : undefined,
);

/**
 * 当前正在编辑的配置项：设置页取路由里的 section，三个提到侧栏的页面
 * 取各自固定的 key。保存栏、未保存判断、离开拦截都以它为准——
 * 只看 activePage === "settings" 会让那三页改了字段却没有保存入口。
 */
const settingsKey = $derived.by((): string | null => {
	if (route.page === "settings") return settingsSection ?? null;
	if (activePage === "gallery") return "gallery";
	if (activePage === "apps") return "app";
	if (activePage === "announcement") return "announcement";
	return null;
});

/** 当前配置项写运行时覆盖层：保存即生效，不需要重建 */
const settingsRuntime = $derived(
	!!(settingsKey && getConfigItem(settingsKey)?.runtime),
);

/**
 * 设置页当前 tab：直接对应具体配置项。
 *
 * 没有「配置概览」这一层——/admin/settings/ 会重定向到第一个配置项，
 * 概览页已移除（它会让 admin-content 走无 workspace 容器的分支，
 * 高度计算异常，影响整体布局）。
 */
const settingsTab = $derived.by(() => {
	if (route.page !== "settings") return null;
	return route.section ?? CONFIG_ITEMS[0]?.key ?? null;
});

/** 设置页 tab 列表：全部配置项（按 CONFIG_ITEMS 原顺序） */
/**
 * 设置页导航图标：选中态实心、其余空心，成对显式声明。
 * 集合里没有 outline 变体的图标（language/link/music-note/apps/
 * wallpaper/image-outline）两态都用实心——语义正确优先于空心规范，
 * 绝不拿近似图标顶替；photo-outline-rounded 在集合里实际是别的
 * 图形（曾被视为美元符号），一律不用。
 * 全部条目经 @iconify-json 数据校验存在。
 */
const settingsTabIcons: Record<string, { solid: string; outline: string }> = {
	profile: {
		solid: "material-symbols:person",
		outline: "material-symbols:person-outline",
	},
	navbar: {
		solid: "material-symbols:link",
		outline: "material-symbols:link",
	},
	footer: {
		solid: "material-symbols:view-list",
		outline: "material-symbols:view-list-outline",
	},
	music: {
		solid: "material-symbols:music-note",
		outline: "material-symbols:music-note",
	},
	friends: {
		solid: "material-symbols:group",
		outline: "material-symbols:group-outline",
	},
	comment: {
		solid: "material-symbols:chat",
		outline: "material-symbols:chat-outline",
	},
	font: {
		solid: "material-symbols:font-download",
		outline: "material-symbols:font-download-outline",
	},
	wallpaper: {
		solid: "material-symbols:wallpaper",
		outline: "material-symbols:wallpaper",
	},
	announcement: {
		solid: "material-symbols:campaign",
		outline: "material-symbols:campaign-outline",
	},
	analytics: {
		solid: "material-symbols:analytics",
		outline: "material-symbols:analytics-outline",
	},
	gallery: {
		solid: "material-symbols:photo-library",
		outline: "material-symbols:photo-library-outline-rounded",
	},
	app: {
		solid: "material-symbols:apps",
		outline: "material-symbols:apps",
	},
	"footer-html": {
		solid: "material-symbols:code",
		outline: "material-symbols:code",
	},
	"cover-image": {
		solid: "material-symbols:image-outline",
		outline: "material-symbols:image-outline",
	},
	"code-theme": {
		solid: "material-symbols:style-outline",
		outline: "material-symbols:style-outline",
	},
	"pio-spine": {
		solid: "material-symbols:animation",
		outline: "material-symbols:animation-outline",
	},
	"pio-live2d": {
		solid: "material-symbols:smart-toy",
		outline: "material-symbols:smart-toy-outline",
	},
	sponsor: {
		solid: "material-symbols:volunteer-activism",
		outline: "material-symbols:volunteer-activism-outline",
	},
	license: {
		solid: "material-symbols:copyright",
		outline: "material-symbols:copyright-outline",
	},
	effects: {
		solid: "material-symbols:auto-awesome",
		outline: "material-symbols:auto-awesome-outline",
	},
	plantuml: {
		solid: "material-symbols:account-tree",
		outline: "material-symbols:account-tree-outline",
	},
	sidebar: {
		solid: "material-symbols:view-quilt",
		outline: "material-symbols:view-quilt-outline",
	},
	admin: {
		solid: "material-symbols:lock",
		outline: "material-symbols:lock-outline",
	},
};

/** 设置页 rail 搜索：匹配当前语言的标签、说明、配置 key 与文件名 */
let railQuery = $state("");

const settingsTabs = $derived(
	CONFIG_ITEMS
		/* 已提到主侧边栏的条目型页面不再出现在设置页，
		   否则同一份配置有两个入口，用户会困惑「改哪个才生效」。 */
		.filter((item) => !(item.key in MOVED_SETTINGS))
		.map((item) => ({
			id: item.key,
			labelKey: getConfigLabelKey(item.key),
			descKey: getConfigDescKey(item.key),
			file: item.file,
		})),
);

/**
 * 设置页导航按组切分：24 个配置项平铺会溢出（曾有一行被裁掉 9 项），
 * 分组后左侧竖排，每组一个标题，窄屏退回下拉。
 */
const settingsGroups = $derived.by(() => {
	const q = railQuery.trim().toLowerCase();
	const matches = (tab: (typeof settingsTabs)[number]) => {
		if (!q) return true;
		return (
			i18n(tab.labelKey).toLowerCase().includes(q) ||
			i18n(tab.descKey).toLowerCase().includes(q) ||
			tab.id.toLowerCase().includes(q) ||
			tab.file.toLowerCase().includes(q)
		);
	};
	return CONFIG_GROUPS.map((group) => ({
		id: group.id,
		labelKey: group.labelKey,
		items: settingsTabs
			.filter((tab) => getConfigGroup(tab.id) === group.id)
			.filter(matches),
	})).filter((group) => group.items.length > 0);
});

/** 当前选中页所属的组：组标题跟随高亮（仅文字变色，不带背景） */
const activeGroup = $derived(settingsTab ? getConfigGroup(settingsTab) : "");

/** rail 的唯一 Tab 停靠点：选中项在筛选结果里就用它，否则用第一项（避免过滤后整列不可 Tab） */
const railTabStopId = $derived.by(() => {
	const ids = settingsGroups.flatMap((group) =>
		group.items.map((item) => item.id),
	);
	if (settingsTab && ids.includes(settingsTab)) return settingsTab;
	return ids[0] ?? "";
});

/** 切到某个 tab：直接跳对应配置项详情页，并清空筛选以免侧栏残留 */
function goSettingsTab(tabId: string) {
	railQuery = "";
	/* 标记为字段页历史条目：手机端返回时据此退回配置目录 */
	goSettings(tabId, { settingsDetail: true });
}

/**
 * rail 的 roving tabindex：整列只留一个 Tab 停靠点，方向键在项间移动并切换。
 * 21 项若各自可 Tab，键盘用户要按 21 次才能越过导航。
 */
function onRailKeydown(event: KeyboardEvent, currentId: string) {
	const ids = settingsGroups.flatMap((group) =>
		group.items.map((item) => item.id),
	);
	const index = ids.indexOf(currentId);
	if (index < 0) return;
	let next = index;
	if (event.key === "ArrowDown") next = Math.min(ids.length - 1, index + 1);
	else if (event.key === "ArrowUp") next = Math.max(0, index - 1);
	else if (event.key === "Home") next = 0;
	else if (event.key === "End") next = ids.length - 1;
	else return;
	event.preventDefault();
	const nextId = ids[next];
	if (nextId === currentId) return;
	goSettingsTab(nextId);
	// 路由更新后把焦点交给新项，键盘用户不会掉回文档开头
	void tick().then(() => {
		document
			.querySelector<HTMLElement>(`[data-rail-item="${CSS.escape(nextId)}"]`)
			?.focus();
	});
}

const stats = $derived({
	total: posts.length,
	published: posts.filter((p) => !p.draft).length,
	drafts: posts.filter((p) => p.draft).length,
	pinned: posts.filter((p) => p.pinned).length,
});

const greeting = $derived.by(() => {
	const hour = new Date().getHours();
	if (hour < 6) return i18n(I18nKey.greetingNight);
	if (hour < 12) return i18n(I18nKey.greetingMorning);
	if (hour < 18) return i18n(I18nKey.greetingAfternoon);
	return i18n(I18nKey.greetingEvening);
});

const currentDate = $derived(
	new Date().toLocaleDateString("zh-CN", {
		year: "numeric",
		month: "long",
		day: "numeric",
		weekday: "long",
	}),
);

const recentPosts = $derived(
	[...posts]
		.sort(
			(a, b) =>
				new Date(b.updated ?? b.published).getTime() -
				new Date(a.updated ?? a.published).getTime(),
		)
		.slice(0, 6),
);

// 暂不使用：内容概览已注释（见 contentOverview snippet）
// const publishRate = $derived(
// 	stats.total > 0 ? Math.round((stats.published / stats.total) * 100) : 0,
// );

// 进入编辑路由时按 slug 找到对应文章（文章列表异步加载完成后会自动再次匹配）
$effect(() => {
	// 先用局部变量承载 route，避免 $state 代理导致 TS 无法对联合类型收窄
	const current = route;
	if (current.page !== "edit") {
		editingPost = null;
		return;
	}
	editingPost = posts.find((p) => p.slug === current.slug) ?? null;
});

function parseRoute(pathname: string): Route {
	const rest = pathname.replace(/^\/admin\/?/, "");
	// 不在后台前缀下视为未知路由，回落到登录态判定
	if (rest === pathname) return { page: "login" };
	const segments = rest.split("/").filter(Boolean);
	switch (segments[0]) {
		case undefined:
			return { page: "dashboard" };
		case "links":
			return segments.length === 1 ? { page: "links" } : { page: "404" };
		case "media":
			/* 媒体库：单层路由，/admin/media/ 之外一律 404，
			   与 links 同一套判定，避免 /admin/media/xxx/ 静默落到别的页。 */
			return segments.length === 1 ? { page: "media" } : { page: "404" };
		case "sync":
			/* 同步工作台，左列表右详情：
			   /admin/sync/         右栏显示概览
			   /admin/sync/:slug/   右栏显示该文件的差异
			   旧地址 /admin/sync/diff/:slug/ 仍可访问，直接映射到新结构。 */
			if (segments[1] === "diff" && segments[2]) {
				return { page: "sync", slug: segments[2] };
			}
			if (!segments[1]) return { page: "sync", slug: "" };
			return segments.length === 2
				? { page: "sync", slug: segments[1] }
				: { page: "404" };
		case "posts":
			if (segments[1] === "new") return { page: "create" };
			if (segments[1] === "edit" && segments[2]) {
				/* 历史版本走独立 URL（与参考的路由结构一致）：
				   /admin/posts/edit/:slug/history/             ← 列表
				   /admin/posts/edit/:slug/history/:revisionId/ ← 选中某版本
				   参考的 history.tsx / history_.$revisionId.tsx 两个路由在此合并为一条
				   路径模式，revisionId 为空即列表页。 */
				if (segments[3] === "history") {
					return {
						page: "history",
						slug: segments[2],
						revisionId: segments[4] ?? "",
					};
				}
				return { page: "edit", slug: segments[2] };
			}
			// 仅 /admin/posts/ 是列表页，其余子路径无效
			return segments.length === 1 ? { page: "posts" } : { page: "404" };
		case "articles":
			// 兼容旧链接：/admin/articles/* 归一化到 /admin/posts/*
			if (segments[1] === "new") return { page: "create" };
			if (segments[1] === "edit" && segments[2])
				return { page: "edit", slug: segments[2] };
			return segments.length === 1 ? { page: "posts" } : { page: "404" };
		case "categories-and-tags":
			return segments.length === 1
				? { page: "categories-and-tags" }
				: { page: "404" };
		case "categories":
		case "tags":
			// 兼容旧链接：分类与标签已合并到一个工作台，旧入口一律渲染合并页
			return segments.length === 1
				? { page: "categories-and-tags" }
				: { page: "404" };
		case "settings": {
			// /admin/settings/ 无子段时落到第一个配置项（概览层已移除）；
			// 显式给了未知 section 视为无效地址。
			// 已提到侧边栏的五项（gallery / app / announcement / media / friends）
			// 不再走这里，但旧书签仍指向 /admin/settings/gallery/ 之类——
			// 下面统一重定向到新地址。
			if (!segments[1])
				return { page: "settings", section: CONFIG_ITEMS[0]?.key };
			const moved = MOVED_SETTINGS[segments[1]];
			if (moved) return { page: moved.page };
			return CONFIG_ITEMS.some((item) => item.key === segments[1])
				? { page: "settings", section: segments[1] }
				: { page: "404" };
		}
		case "env":
			// 环境变量页（原 /admin/user/）
			return segments.length === 1 ? { page: "env" } : { page: "404" };
		case "gallery":
		case "apps":
		case "announcement":
			/* 从设置页提到主侧边栏的三项，各自有独立地址 */
			return segments.length === 1
				? { page: segments[0] as Page }
				: { page: "404" };
		case "sessions":
			return segments.length === 1 ? { page: "sessions" } : { page: "404" };
		case "secrets":
		case "user":
			// 兼容旧链接：/admin/user/、/admin/secrets/ 归一化到 /admin/env/
			return segments.length === 1 ? { page: "env" } : { page: "404" };
		default:
			return { page: "404" };
	}
}

/** 该路由已在其他标签页打开：弹窗拦截，重新加载重试 */
/** 文章导入/导出的进行中标记：按钮锁定 + 文案切换 */
let importExportBusy = $state(false);

/**
 * 导出全部文章：一次取齐正文与配图，打包成 zip 下载。
 *
 * 与旧版的差别：旧版逐篇请求 post-content，且**不含图片**——导出的包换台机器
 * 打开后 `![](images/x.avif)` 全是断链，无法当备份用。现在由
 * /api/admin/export-bundle/ 一次返回正文 + 资源（base64），这里用 utils/zip 组装。
 */
/** 单篇下载：取仓库里那份原文存成 .md，不在前端重建 frontmatter。
 *
 * 不用 blob + a.download：程序化点击下 download 属性可能被忽略，
 * 浏览器就退回默认动作，把 blob 当成页面打开——「点下载却打开了文章」。
 * 直接指向接口，由服务端的 Content-Disposition: attachment 决定落盘，
 * 页面不跳转。前面的 fetch 只用来提前发现 401/404，避免把错误 JSON 存成文件。
 */
async function downloadPost(post: Post) {
	const url = `/api/admin/post-content/?slug=${encodeURIComponent(post.slug)}&raw=1`;
	try {
		const res = await fetch(url);
		if (!res.ok) throw new Error(String(res.status));
		const a = document.createElement("a");
		a.href = url;
		a.download = `${post.slug}.md`;
		a.style.display = "none";
		document.body.appendChild(a);
		a.click();
		/* 点完立刻移除锚点会把已开始的下载取消掉（CDP 里能看到
		   downloadWillBegin → canceled）。等它真正开始后再摘。 */
		setTimeout(() => a.remove(), 4000);
	} catch {
		showToast(i18n(I18nKey.postDownloadFailed), "error");
	}
}

async function exportPosts() {
	if (importExportBusy) return;
	importExportBusy = true;
	try {
		/* 数据层适配器：客户端模式直连仓库收集正文与资源，
		   未配置令牌时回落到 /api/admin/export-bundle/ 服务端接口。 */
		const data = await loadExportBundleViaAdapter();
		if (!data.success) {
			throw new Error(data.message);
		}

		const entries: { path: string; data: Uint8Array }[] = [];
		/* 正文：一篇文章一个文件，保留原始扩展名（.md / .mdx） */
		for (const post of data.posts as {
			slug: string;
			filePath: string;
			content: string;
		}[]) {
			const ext = post.filePath?.toLowerCase().endsWith(".mdx") ? "mdx" : "md";
			entries.push({
				path: `posts/${post.slug}.${ext}`,
				data: textBytes(post.content),
			});
		}
		/* 资源：base64 还原成字节 */
		for (const asset of data.assets as { path: string; data: string }[]) {
			entries.push({ path: asset.path, data: base64ToBytes(asset.data) });
		}
		/* manifest：导入时据此还原路径映射 */
		entries.push({
			path: "manifest.json",
			data: textBytes(JSON.stringify(data.manifest, null, 2)),
		});

		const zipped = createZip(entries, true);
		const blob = new Blob([zipped as BlobPart], { type: "application/zip" });
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = `posts-export-${new Date().toISOString().slice(0, 10)}.zip`;
		a.click();
		URL.revokeObjectURL(url);

		const postCount = (data.posts as unknown[]).length;
		const assetCount = (data.assets as unknown[]).length;
		showToast(
			`已导出 ${postCount} 篇文章、${assetCount} 个资源（zip）`,
			"success",
			8000,
		);
	} catch (err) {
		showToast(
			`导出失败: ${err instanceof Error ? err.message : String(err)}`,
			"error",
			8000,
		);
	} finally {
		importExportBusy = false;
	}
}

/** base64 → 字节，资源解码用 */
function base64ToBytes(b64: string): Uint8Array {
	const bin = atob(b64);
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
	return out;
}

/** 字节 → base64，导入上传资源用 */
function bytesToBase64(bytes: Uint8Array): string {
	let bin = "";
	/* 分段拼接：一次性 apply 超长数组会栈溢出（资源可达数 MB） */
	const chunk = 0x8000;
	for (let i = 0; i < bytes.length; i += chunk) {
		bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
	}
	return btoa(bin);
}

/**
 * 解析单个 .md / .mdx 文件。
 *
 * 只取 frontmatter 里的扁平键值（标题、分类、标签、日期等），
 * 不引入 YAML 解析器：文章 frontmatter 的字段是固定且扁平的，
 * 为一个导入入口多加一个依赖不值当。
 *
 * slug 的来源优先级：frontmatter.slug → 文件名。
 * 后端 isValidPostSlug 只接受 [A-Za-z0-9_-]，中文标题必须走拼音，
 * 所以这里调 generateSlug 同一套规则（见下）。
 */
function parseMarkdownFile(raw: string, fileName: string) {
	const m = raw.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
	if (!m) {
		/* 没有 frontmatter 也允许：整份内容即正文，标题取文件名 */
		return {
			meta: {} as Record<string, string>,
			content: raw,
			baseName: fileName.replace(/\.(md|mdx)$/i, ""),
		};
	}
	const meta: Record<string, string> = {};
	for (const line of m[1].split(/\r?\n/)) {
		const kv = line.match(/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/);
		if (!kv) continue;
		let value = kv[2].trim();
		/* 去掉成对引号；数组形如 [a, b] 保留原串，交给上层按逗号切 */
		value = value.replace(/^["'](.*)["']$/, "$1");
		meta[kv[1]] = value;
	}
	return {
		meta,
		content: m[2],
		baseName: fileName.replace(/\.(md|mdx)$/i, ""),
	};
}

/** [a, b, c] 或 a, b 形式转数组 */
function splitList(value: string | undefined): string[] {
	if (!value) return [];
	return value
		.replace(/^\[/, "")
		.replace(/\]$/, "")
		.split(",")
		.map((x) => x.trim().replace(/^["'](.*)["']$/, "$1"))
		.filter(Boolean);
}

/** 导入文章：解析导出文件，逐篇走正式保存通道 */
async function importPosts(file: File) {
	if (importExportBusy) return;
	importExportBusy = true;
	try {
		/* 两种输入格式：
		   · .zip  —— 新版导出包（正文 + manifest + 资源）
		   · .json —— 旧版导出文件（仅正文），保持向后兼容，否则用户的旧备份作废 */
		const isMarkdown = /\.(md|mdx)$/i.test(file.name);
		const isZip = /\.zip$/i.test(file.name);
		let list: unknown[] | null = null;
		let assetCount = 0;

		if (isMarkdown) {
			/* 单文件导入：一个 .md / .mdx 就是一篇，frontmatter 里的字段直接映射 */
			const parsed = parseMarkdownFile(await file.text(), file.name);
			const meta = parsed.meta;
			list = [
				{
					slug: (meta.slug || "").trim(),
					title: meta.title || parsed.baseName,
					content: parsed.content,
					author: meta.author ?? "",
					category: meta.category ?? "",
					tags: splitList(meta.tags),
					published: meta.published ?? meta.date ?? "",
					updated: meta.updated ?? "",
					description: meta.description ?? "",
					image: meta.image ?? "",
					lang: meta.lang ?? "",
					licenseName: meta.licenseName ?? "",
					licenseUrl: meta.licenseUrl ?? "",
					sourceLink: meta.sourceLink ?? "",
					comment: meta.comment !== "false",
					draft: meta.draft === "true",
					pinned: meta.pinned === "true",
					/* 文件名兜底：没有 slug 字段时用它，非法字符由下面的规范化处理 */
					__fallbackSlug: parsed.baseName,
				},
			];
		} else if (isZip) {
			const bytes = new Uint8Array(await file.arrayBuffer());
			const entries = readZip(bytes);

			/* 资源先落盘：正文里引用的路径要靠它们才不断链。
			   落盘失败不阻断正文导入——宁可少几张图，也别整包失败。 */
			for (const entry of entries) {
				if (!entry.path.startsWith("assets/")) continue;
				try {
					await fetch("/api/admin/post-asset/", {
						method: "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({
							path: entry.path,
							data: bytesToBase64(entry.data),
						}),
					});
					assetCount++;
				} catch {
					// 单个资源失败继续
				}
			}

			/* 正文：posts/ 下的 .md / .mdx，frontmatter 由保存接口重新组装 */
			list = entries
				.filter(
					(e) => e.path.startsWith("posts/") && /\.(md|mdx)$/i.test(e.path),
				)
				.map((e) => {
					const slug = e.path
						.replace(/^posts\//, "")
						.replace(/\.(md|mdx)$/i, "");
					return {
						slug,
						title: slug,
						content: readZipText(e),
					};
				});
		} else {
			const parsed = JSON.parse(await file.text());
			list = Array.isArray(parsed?.posts)
				? parsed.posts
				: Array.isArray(parsed)
					? parsed
					: null;
		}

		if (!list) {
			showToast(
				"文件格式不正确：支持单个 .md / .mdx，或包含 posts 数组的 .zip / .json 导出文件",
				"error",
				8000,
			);
			return;
		}
		let ok = 0;
		let fail = 0;
		for (const raw of list) {
			const post = raw as Record<string, unknown> & {
				content?: string;
				__fallbackSlug?: string;
			};
			if (typeof post.content !== "string") {
				fail++;
				continue;
			}
			/* slug 后端只认 [A-Za-z0-9_-]。单文件导入时文件名常是中文，
			   这里按与编辑器同一套规则转写；转不出来就用时间戳兜底，
			   宁可换个名字也不要整篇失败。 */
			let slug = typeof post.slug === "string" ? post.slug.trim() : "";
			if (!/^[A-Za-z0-9_-]+$/.test(slug)) {
				const source = slug || post.__fallbackSlug || "";
				slug = source
					.toLowerCase()
					.replace(/ü/g, "v")
					.replace(/[\s_]+/g, "-")
					.replace(/[^a-z0-9-]+/g, "")
					.replace(/-{2,}/g, "-")
					.replace(/^-+|-+$/g, "")
					.substring(0, 80);
				if (!slug) slug = `imported-${Date.now()}`;
			}
			const data = await savePostViaAdapter({
				slug,
				title: post.title || slug,
				author: post.author ?? "",
				category: post.category ?? "",
				tags: Array.isArray(post.tags) ? post.tags : [],
				published: post.published ?? "",
				updated: post.updated ?? "",
				description: post.description ?? "",
				image: post.image ?? "",
				lang: post.lang ?? "",
				licenseName: post.licenseName ?? "",
				licenseUrl: post.licenseUrl ?? "",
				sourceLink: post.sourceLink ?? "",
				comment: post.comment !== false,
				password: post.password ?? "",
				passwordHint: post.passwordHint ?? "",
				draft: post.draft === true,
				pinned: post.pinned === true,
				content: post.content,
			});
			if (data.success) ok++;
			else fail++;
		}
		await loadPosts();
		const assetNote = assetCount > 0 ? `、${assetCount} 个资源` : "";
		showToast(
			`导入完成：成功 ${ok} 篇${assetNote}${fail > 0 ? `，失败 ${fail} 篇` : ""}`,
			fail > 0 ? "warning" : "success",
			8000,
		);
	} catch (err) {
		showToast(
			`导入失败: ${err instanceof Error ? err.message : String(err)}`,
			"error",
			8000,
		);
	} finally {
		importExportBusy = false;
	}
}

let routeLocked = $state("");
let lockSeq = 0;

/**
 * 页面锁定弹窗：锁定的原因有两条（同路由已在其他标签页、本机开启了编辑页面锁定），
 * 弹窗与只读浏览是同一套，只有文案不同。开关只管「锁不锁」，弹窗里的按钮固定是
 * 「重新加载」+「坚持查看（只读模式）」。
 *
 * 确认结果按路由记住——换页（含换文章）重新询问，否则确认过一次就再也不会提醒。
 */
const lockCause = $derived<"" | "tab" | "edit">(
	routeLocked ? "tab" : editLockApplies ? "edit" : "",
);
/** 锁定态：页面内容整块 inert，可滚动浏览、改不了数据 */
const contentLocked = $derived(lockCause !== "");
let lockAcknowledgedRoute = $state("");
const lockRouteKey = $derived(
	"slug" in route
		? `${route.page}:${route.slug}`
		: `${route.page}:${activePage}`,
);
const lockAskOpen = $derived(
	contentLocked && lockAcknowledgedRoute !== lockRouteKey,
);
/** 页面级数据加载的顶部进度条：设置页/环境变量页加载时点亮 */
let navLoading = $state(false);

$effect(() => {
	navLoading = settingsLoading || Boolean(secretSaveState?.loading);
});

function applyRoute() {
	// 未登录：跳回独立登录页（/login/），不再在后台页内展示登录
	if (!isVerified) {
		releaseAllLocks();
		routeLocked = "";
		route = { page: "login" };
		window.location.replace("/login/");
		return;
	}
	const next = parseRoute(window.location.pathname);
	// 无效路径在后台内渲染 404（保留地址，不跳走）
	route = next.page === "login" ? { page: "dashboard" } : next;
	// 环境变量页：旧地址 /admin/user/、/admin/secrets/ 归一化到 /admin/env/
	if (next.page === "env") {
		const path = window.location.pathname.replace(/\/$/, "");
		if (!path.endsWith("/env")) {
			window.history.replaceState({}, "", `${DASHBOARD_PATH}env/`);
		}
	}
	// 文章管理：旧地址 /admin/articles/* 归一化到 /admin/posts/*
	if (next.page === "posts" || next.page === "create" || next.page === "edit") {
		if (/^\/admin\/articles(?:\/|$)/.test(window.location.pathname)) {
			window.history.replaceState(
				{},
				"",
				window.location.pathname.replace(
					/^\/admin\/articles(?=\/|$)/,
					"/admin/posts",
				),
			);
		}
	}
	// 设置页已无概览层：/admin/settings/ 归一化到第一个配置项的真实地址，
	// 避免地址栏与渲染内容不一致
	if (
		next.page === "settings" &&
		next.section &&
		!window.location.pathname.replace(/\/$/, "").endsWith(next.section)
	) {
		window.history.replaceState(
			window.history.state ?? {},
			"",
			`${DASHBOARD_PATH}settings/${next.section}/`,
		);
	}

	/* 进入文章管理页时才补拉同步徽章。
	   启动时的那次 loadPosts() 不带远端查询（见其注释），这里补上——
	   用户确实要看这一页了，为徽章付一次 GitHub 往返是合理的。 */
	if (next.page === "posts" && !syncBadgesLoaded) {
		syncBadgesLoaded = true;
		void loadPosts(true);
	}

	// 多标签页路由锁：同路由只允许一个标签页，不同路由互不影响。
	// 握手失败/过期锁会由 tryLockRoute 内部处理；序号丢弃过期结果。
	const seq = ++lockSeq;
	const lockPath = window.location.pathname;
	releaseCurrentLock();
	void tryLockRoute(lockPath).then((ok) => {
		if (seq !== lockSeq) return;
		// 弹窗拦截而非只读放行：用户没机会白输入一大篇才被告知无法保存
		routeLocked = ok ? "" : lockPath;
	});
}

function startAdmin() {
	loadPosts();
	applyRoute(); // 同步初始路由
	// 首次进入控制台：自动弹出新手指引
	if (!isTourDone()) {
		tourOpen = true;
	}
}

/* 浏览器前进/后退：单独一个同步 onMount，才能返回清理函数。
   放在 startAdmin 里的话监听器生命周期与组件脱钩，HMR 下会叠加。 */
onMount(() => {
	/* 登录标记已在组件初始化时读走（见 loginToastPending）；
	   这里只把 `?login=ok` 从地址栏抹掉，刷新或前进后退不会再提示一次。 */
	const url = new URL(window.location.href);
	if (url.searchParams.has("login")) {
		url.searchParams.delete("login");
		window.history.replaceState(
			window.history.state,
			"",
			`${url.pathname}${url.search}${url.hash}`,
		);
	}
	historyDepth = Number(window.history.state?.adminDepth ?? 0);
	let lastHistoryPath = window.location.pathname;
	const onPopState = () => {
		if (ignoreNextPop) {
			ignoreNextPop = false;
			return;
		}
		const nextPath = window.location.pathname;
		const pathChanged = nextPath !== lastHistoryPath;
		lastHistoryPath = nextPath;
		const nextDepth = Number(window.history.state?.adminDepth ?? 0);
		const direction: "back" | "forward" =
			nextDepth < historyDepth ? "back" : "forward";
		historyDepth = nextDepth;
		/* 抽屉打开时按返回：先关抽屉，不切页 */
		if (isSidebarOpen) {
			isSidebarOpen = false;
			sidebarHistoryPushed = false;
			return;
		}
		if (sidebarHistoryPushed) {
			sidebarHistoryPushed = false;
			if (!pathChanged) return;
		}
		if (!pathChanged) {
			/* 同地址历史条目（设置字段页 ↔ 目录）由 SettingsWorkspace 播反向 Cover */
			applyRoute();
			return;
		}
		const commit = () => applyRoute();
		if (playMobileCoverTransition(commit, direction)) return;
		commit();
	};
	window.addEventListener("popstate", onPopState);
	window.addEventListener("pagehide", releaseAllLocks);
	/* 从往返缓存（bfcache）恢复时 onMount 不会重跑，状态是退出前那一份。
	   不处理的话「退出 → 后退」会看到一个仍然登录着的后台。 */
	const onPageShow = (event: PageTransitionEvent) => {
		if (event.persisted && isLoggedOut()) {
			window.location.replace("/login/");
		}
	};
	window.addEventListener("pageshow", onPageShow);
	return () => {
		window.removeEventListener("popstate", onPopState);
		window.removeEventListener("pageshow", onPageShow);
	};
});

/* 401 全局兜底：包一层 fetch 旁路观察，任意后台接口 401 时弹一次会话过期提示。
   必须是同步 onMount —— 下面那个 onMount 是 async，返回值不会被当作清理函数。 */
onMount(() => {
	const uninstall = installAuthGuard();
	const off = onAuthExpired(() => {
		authExpiredOpen = true;
	});

	/* 「返回前台」的出站转场用 document 级捕获监听实现。
	   为什么不用 <a onclick>：实测编译产物里 <a> 上根本没有 onclick
	   （点击后 defaultPrevented 为 true，但处理函数从未执行），
	   事件被其他全局处理器先吃掉。捕获阶段能在它们之前拿到。 */
	const onExitClick = (event: MouseEvent) => {
		const target = event.target;
		if (!(target instanceof Element)) return;
		const link = target.closest<HTMLAnchorElement>("a[data-admin-exit]");
		if (!link) return;
		playExitTransition(event, link.getAttribute("href") || "/");
	};
	document.addEventListener("click", onExitClick, true);

	return () => {
		document.removeEventListener("click", onExitClick, true);
		off();
		uninstall();
	};
});

onMount(async () => {
	// 同步当前主题状态（深浅切换按钮图标）
	isDark = document.documentElement.classList.contains("dark");
	/* 客户端模式：已配置 GitHub 令牌与仓库信息时跳过服务端会话校验，
	   直接用令牌向 GitHub 校验身份并进入后台。 */
	if (await isClientMode()) {
		clientMode = true;
		isVerified = true;
		clearLoggedOut();
		sessionStorage.setItem("admin_verified", "true");
		try {
			const token = await createTokenStore().get();
			if (token) {
				const user = await verifyToken(new GitHubClient({ token }));
				if (user.login) adminUsername = user.login;
			}
		} catch {
			// 令牌失效时仍进入外壳，各页读取会给出明确错误
		}
		startAdmin();
		return;
	}
	// 侧边栏底部用户卡片展示的管理员用户名（与会话接口同一来源）；
	// 同时以服务端会话为准校正本地登录态——Cookie 失效（过期 / 被踢 / 换设备）
	// 时 sessionStorage 的 admin_verified 可能残留，若盲信会让后台照常渲染但
	// 接口全部 401（各页显示「加载失败」），或与独立登录页互相重定向形成回弹循环。
	try {
		const res = await fetchWithTimeout("/api/admin/session/", {}, 10_000);
		const data = await res.json();
		/* 服务端配置错误（缺 ADMIN_JWT_SECRET 之类）：停下来把原因写在页面上。
		   跳回登录页只会变成「登录页 ⇄ 后台」来回重载，用户看不到真正原因。 */
		if (typeof data.configError === "string" && data.configError) {
			isVerified = false;
			configError = data.configError;
			return;
		}
		if (!data.success) throw new Error("session invalid");
		// 已确认真会话（Cookie 有效），清除退出标记，避免影响后续的草稿/bfcache 判定
		clearLoggedOut();
		isVerified = true;
		sessionStorage.setItem("admin_verified", "true");
		if (typeof data.username === "string" && data.username) {
			adminUsername = data.username;
		}
		// 存储后端告警：KV 熔断时会话表暂不可用，踢下线等能力受限。
		// 不阻塞进入后台（鉴权已回落到仅 JWT 校验），只做可见提示。
		storageDegraded = Boolean(data.storage?.degraded);
	} catch {
		// 无法确认会话（未授权或网络异常）：清除残留标记，回独立登录页。
		// 必须清 admin_verified，否则登录页会立刻把用户弹回本页形成死循环。
		isVerified = false;
		sessionStorage.removeItem("admin_verified");
		sessionStorage.removeItem("admin_redirect");
		window.location.replace("/login/");
		return;
	}
	startAdmin();
	/* 登录提示放在这里而不是 onMount：外壳在 isVerified 为真之后才渲染，
	   提前调用会让 2.4 秒的计时在页面出现之前就走完。 */
	if (loginToastPending) {
		loginToastPending = false;
		await tick();
		showToast(i18n(I18nKey.loginSuccess), "success");
	}
});

// 移动端 TopBar 标题随页面联动（桌面端已无全局 header）
const headerTitle = $derived.by(() => {
	if (activePage === "404") return i18n(I18nKey.notFoundTitle);
	if (activePage === "dashboard") return i18n(I18nKey.adminDashboard);
	if (activePage === "settings") {
		const item = settingsSection ? getConfigItem(settingsSection) : undefined;
		return item
			? i18n(getConfigLabelKey(item.key))
			: i18n(I18nKey.adminSettings);
	}
	if (activePage === "env") return i18n(I18nKey.adminEnvVars);
	if (activePage === "sessions") return i18n(I18nKey.adminSessions);
	if (activePage === "categories-and-tags")
		return i18n(I18nKey.adminCategoriesAndTags);
	/* 三个独立工作台此前都落到「文章管理」，标签页与移动端顶栏显示错模块。
	   文案沿用既有 i18n 键与侧栏原文，不新造词条。 */
	if (activePage === "sync") return i18n(I18nKey.postSyncNow);
	if (activePage === "links") return "友链管理";
	if (activePage === "media") return i18n(I18nKey.adminMediaLibrary);
	if (activePage === "gallery") return i18n(I18nKey.configGallery);
	if (activePage === "apps") return i18n(I18nKey.configApp);
	if (activePage === "announcement") return i18n(I18nKey.configAnnouncement);
	if (activePage === "history") return i18n(I18nKey.postHistory);
	if (viewMode === "edit" && editingPost) return i18n(I18nKey.adminEditPost);
	if (viewMode === "create") return i18n(I18nKey.adminNewPost);
	return i18n(I18nKey.adminPosts);
});

/* 顶栏 h1 始终显示页面名：设置页路由保留具体配置项，但顶栏标题不应被
   配置项名称（如「站点配置」「页脚」）替换。 */
const topbarTitle = $derived(
	activePage === "settings" ? i18n(I18nKey.adminSettings) : headerTitle,
);

/* 浏览器标签标题跟随当前页：后台是 SPA（pushState 切页），若不主动写
   document.title，标签页会一直停在首屏进入时的标题。
   格式：<模块名称> - 控制面板 | <网站名字>；当前页本身就是控制面板时
   省去重复段，避免出现「控制面板 - 控制面板」。 */
$effect(() => {
	if (typeof document === "undefined") return;
	const panel = i18n(I18nKey.adminDashboard);
	const segments = headerTitle === panel ? [panel] : [headerTitle, panel];
	document.title = siteName
		? `${segments.join(" - ")} | ${siteName}`
		: segments.join(" - ");
});

/**
 * 取文章列表。
 *
 * `wantSync` 决定是否让服务端去 GitHub 拉远端清单（用于列表里的同步徽章）。
 * 默认 false：后台启动、保存后刷新等场景都只是要文章数据，没必要为徽章打一次
 * GitHub——那会让 dev 日志被远端请求刷屏（2026-12-01，owner 要求日志降噪）。
 * 只有用户真的切到文章管理页时才传 true。
 */
async function loadPosts(_wantSync = false) {
	/* 请求序号：刷新按钮与首屏加载可以并发，慢的那个后到会把新结果覆盖掉 */
	const seq = ++postsRequestSeq;
	isLoading = true;
	error = "";
	try {
		/* 数据层适配器：配置了 GitHub 令牌时直连仓库（客户端模式），
		   未配置时回落到 /api/admin/posts/ 服务端接口，行为不变。 */
		const data: AdminPostsResponse = await loadPostsViaAdapter();
		if (seq !== postsRequestSeq) return;
		if (data.success) {
			posts = data.posts;
			if (data.source) contentSource = data.source;
		} else {
			error = data.message || "获取文章列表失败";
		}
	} catch (err) {
		if (seq === postsRequestSeq)
			error = err instanceof Error ? err.message : "网络请求失败";
	} finally {
		if (seq === postsRequestSeq) isLoading = false;
	}
}

// 进入配置页时加载对应配置文件（含提到侧栏的相册 / 软件推荐 / 公告）
$effect(() => {
	const key = settingsKey;
	if (key && getConfigItem(key)) loadSettings(key);
});

async function loadSettings(key: string) {
	/* 快速切换配置分区时，先发的慢请求后到会用旧分区的内容盖住当前页 */
	const seq = ++settingsRequestSeq;
	// 取消上一次仍在途的加载：旧请求的 finally 因 seq 不匹配不会提前清掉 loading
	settingsLoading = true;
	settingsError = "";
	settingsHints = {};
	settingsDirtyListOpen = false;
	settingsFlashKey = "";

	try {
		/* 数据层适配器：配置了 GitHub 令牌时读仓库/快照（客户端模式），
		   未配置时回落到 /api/admin/configs/[key]/ 服务端接口。 */
		const json = await loadConfigViaAdapter(key);
		if (seq !== settingsRequestSeq) return;
		if (json.success) {
			const loaded = json.data as Record<string, any> | string | null;
			// site 配置读取归一：旧配置 navbar.title 与 title 相同则清空为跟随，
			// 基线同样用归一后的值，不会因为归一而凭空变脏
			settingsData =
				key === "site" && loaded && typeof loaded === "object"
					? normalizeSiteTitleConfig(loaded)
					: loaded;
			settingsRemote = !!json.remote;
			settingsHints = json.hints ?? {};
			// 重新加载即视为干净的基准快照
			settingsBaselineData = serializeSettings(settingsData);
		} else {
			settingsError = json.message || "读取配置失败";
		}
	} catch (err) {
		if (seq !== settingsRequestSeq) return;
		settingsError = err instanceof Error ? err.message : "网络请求失败";
	} finally {
		if (seq === settingsRequestSeq) {
			settingsLoading = false;
		}
	}
}

async function saveSettings() {
	const key = settingsKey;
	if (!key || settingsData === null) return;
	settingsSaving = true;
	try {
		const cfgItem = getConfigItem(key);
		// 运行时配置：写入 KV 覆盖层，即时生效、不触发重建。
		// 客户端模式没有 KV 覆盖层，统一写回仓库配置源（保存后由构建生效）。
		if (cfgItem?.runtime && !clientMode) {
			const res = await fetch(`/api/admin/runtime-config/${key}/`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ data: settingsData }),
			});
			const json = (await res.json().catch(() => null)) as {
				success?: boolean;
				message?: string;
			} | null;
			if (json?.success) {
				settingsBaselineData = serializeSettings(settingsData);
				showToast(json.message || i18n(I18nKey.configSavedRuntime), "success");
			} else {
				showToast(
					json?.message || i18n(I18nKey.configSaveFailed),
					"error",
					10000,
				);
			}
			return;
		}
		// 数据层适配器按配置项类型序列化：json 写回导出对象，html 直接写文件原文
		const json = await saveConfigViaAdapter(key, settingsData);
		if (json.success) {
			settingsBaselineData = serializeSettings(settingsData);
			showToast(json.message || i18n(I18nKey.configSaved), "success");
			// 后台外观配置决定外壳（侧栏、卡片描边等），保存后自动重载使其立即生效
			if (key === "admin") {
				setTimeout(() => window.location.reload(), 600);
			}
		} else {
			showToast(json.message || i18n(I18nKey.configSaveFailed), "error", 10000);
		}
	} catch (err) {
		showToast(
			i18n(I18nKey.configSaveRequestFailed).replace(
				"{error}",
				err instanceof Error ? err.message : String(err),
			),
			"error",
			10000,
		);
	} finally {
		settingsSaving = false;
	}
}

async function handleSync() {
	isSyncing = true;
	showToast("正在从 GitHub 同步文章...", "success", 5000);
	try {
		const response = await fetch("/api/admin/sync/", { method: "POST" });
		const data = await response.json();
		if (data.success) {
			// 同步成功后刷新本地文章列表
			await loadPosts();
			const stats = data.stats;
			let detail = "";
			if (stats) {
				detail = `（GitHub 共 ${stats.githubTotal} 篇，本地 ${stats.localTotal} 篇）`;
			}
			showToast(`${data.message}${detail}`, "success", 6000);
			// 如有本地独有文章，额外提示
			if (stats?.orphanedFiles?.length > 0) {
				console.log(
					"[Sync] 本地独有文章（GitHub 不存在）:",
					stats.orphanedFiles,
				);
			}
		} else {
			showToast(data.message || "同步失败", "error", 10000);
		}
	} catch (err) {
		showToast(
			`同步请求失败: ${err instanceof Error ? err.message : String(err)}`,
			"error",
			10000,
		);
	} finally {
		isSyncing = false;
	}
}

async function testConnectivity() {
	if (githubStatus === "checking") return;
	githubStatus = "checking";
	let result: { ok: boolean; message: string };
	try {
		const res = await fetch("/api/admin/github-ping/");
		const data = await res.json();
		result = data.success
			? { ok: true, message: `GitHub 连接正常（${data.latency}ms）` }
			: { ok: false, message: data.message || "GitHub 连接失败" };
	} catch (err) {
		result = {
			ok: false,
			message: `请求失败: ${err instanceof Error ? err.message : String(err)}`,
		};
	}
	githubStatus = result.ok ? "ok" : "fail";
	/* 连接正常是「做完了」→ 轻提示；连不上要读原因 → 通知。
	   原来两种情况都传 6000ms，成功也变成需要读的面板。 */
	if (result.ok) showToast(result.message, "success");
	else showToast(result.message, "error", 10000);
}

/**
 * 「后台服务」行按钮：未测过就发起探测，已测过则进入内嵌详情页。
 * 两种行为共用一个按钮位，避免卡片高度与按钮位置在测试前后发生位移。
 */
function openStatusAction() {
	if (adminProbeDone) {
		adminStatusDetail = true;
		return;
	}
	adminStatusDetail = false;
	testAdminService();
}

function closeStatusDetail() {
	adminStatusDetail = false;
}

async function testAdminService() {
	if (adminStatus === "checking") return;
	adminStatus = "checking";
	// 不在此处关闭详情：详情面板内的「重新测试」也走这里，
	// 关掉会让用户在测试过程中被踢回列表。是否进入详情由调用方决定。
	adminProbeResults = [];
	adminProbeDone = false;
	adminProbeStageIndex = 0;
	adminProbeStage = i18n(ADMIN_PROBE_STAGES[0]);

	// 单次请求。分段数据全部来自浏览器对该请求的实测（PerformanceResourceTiming），
	// 不额外发请求，测得的耗时与改动前完全一致。
	const href = new URL(ADMIN_PROBE_URL, location.href).href;

	// 请求与步骤推进并行：请求照常发，UI 侧按最短驻留时间逐步推进文案，
	// 二者互不阻塞——请求慢时由真实耗时接续，请求快时步骤仍完整可见。
	const request = probeAdminService(href, {
		badResponse: i18n(I18nKey.probeBadResponse),
		networkError: i18n(I18nKey.probeNetworkError),
	});

	const stepper = (async () => {
		for (let i = 1; i < ADMIN_PROBE_STAGES.length; i++) {
			await sleep(ADMIN_STAGE_MIN_DWELL);
			adminProbeStageIndex = i;
			adminProbeStage = i18n(ADMIN_PROBE_STAGES[i]);
		}
	})();

	// 结果取自 request 而非 stepper（后者只推进 UI，无返回值）；
	// 这一约定由 runProbeWithStages 固化，曾在此处因误按对象解构
	// 而让线上显示「无法连接: undefined」
	const probe = await runProbeWithStages(request, stepper);
	const { ok, failure, serverMs, serverMin, serverMedian, serverMax } = probe;

	// 只在失败时打印：失败时能直接看到原始 failure，
	// 比只读 toast 文案更容易判断是网络问题还是端点返回异常。
	if (!ok) {
		console.warn("[Probe] 探测失败", { failure, href });
	}

	const timing = performance.getEntriesByName(href, "resource").at(-1);
	const total = timing ? Math.round(timing.responseEnd - timing.startTime) : 0;
	// 分段耗时仅在请求结束后才可从 PerformanceResourceTiming 读到，
	// 故失败或条目缺失时不再渲染残缺列表，避免出现「只有总耗时」的孤立行。
	adminProbeResults = timing
		? [
				{
					label: i18n(I18nKey.probeDns),
					ms: Math.max(
						0,
						Math.round(timing.domainLookupEnd - timing.domainLookupStart),
					),
				},
				{
					label: i18n(I18nKey.probeConnect),
					ms: Math.max(0, Math.round(timing.connectEnd - timing.connectStart)),
				},
				{
					label: i18n(I18nKey.probeRequest),
					ms: Math.max(
						0,
						Math.round(timing.responseStart - timing.requestStart),
					),
				},
				{
					label: i18n(I18nKey.probeDownload),
					ms: Math.max(
						0,
						Math.round(timing.responseEnd - timing.responseStart),
					),
				},
				...(serverMs > 0
					? [
							{
								label: i18n(I18nKey.probeStoreRoundTrip),
								ms: serverMedian,
								// 展示 min～max 区间而非单值：KV 延迟实测在 280–800ms
								// 间波动，单个数字无法说明后端是否稳定。
								// min === max 说明无波动，无需标注。
								detail:
									serverMin < serverMax ? `${serverMin}–${serverMax}` : "",
							},
						]
					: []),
				{ label: i18n(I18nKey.probeTotal), ms: total, isTotal: true },
			]
		: [];
	adminProbeDone = true;
	adminProbeStage = "";
	adminStatus = ok ? "ok" : "fail";
	showToast(
		ok
			? `${i18n(I18nKey.statusAdminService)}${i18n(I18nKey.statusConnected)}（${total}${i18n(I18nKey.probeUnitMs)}）`
			: `${i18n(I18nKey.statusDisconnected)}: ${failure}`,
		ok ? "success" : "error",
		ok ? undefined : 10000,
	);
}

/* 登出二次确认：点侧栏「退出登录」先弹确认框，避免误触把会话清掉。
   真正的清理动作在 performLogout，两处命名别混。 */
let logoutConfirmOpen = $state(false);

function handleLogout() {
	logoutConfirmOpen = true;
}

async function performLogout() {
	logoutConfirmOpen = false;
	/* 客户端模式：清掉本机令牌、仓库设置与标记 Cookie，回到客户端配置页；
	   没有服务端会话可注销。 */
	if (clientMode) {
		await clearSettings();
		await createTokenStore().clear();
		window.location.replace("/login/?client=1");
		return;
	}
	/* 先卸掉后台树再清理：这样各页的 beforeunload / 定时请求都随卸载停掉，
	   不会在退出途中弹「确定离开」或 401 提示。真正的清理与跳转在 logout()。 */
	isVerified = false;
	await logout();
}

// ── 导航（History API 真实路径路由） ──
const DASHBOARD_PATH = "/admin/";
/**
 * 同步页需要读本地文章文件与远端比对。生产构建跑在没有本地文件的运行环境里，
 * 那边 localAvailable 恒为 false，页面只能显示只读清单——
 * 与其让用户点进去看见一个空壳，不如在入口就拦住并说明原因。
 * 判据与后端写入口径一致（IS_PROD_BUILD），不另造一套环境判断。
 */
/* 客户端模式没有服务端同步工作台、会话管理、密钥管理：直接访问这些
   路由时退回首页，避免页面请求必然失败的接口。 */
$effect(() => {
	if (
		clientMode &&
		(activePage === "sync" || activePage === "sessions" || activePage === "env")
	) {
		navigate(`${DASHBOARD_PATH}`);
	}
});

const syncBlocked = import.meta.env.PROD;
const syncBlockedTip = syncBlocked ? i18n(I18nKey.syncLocalOnly) : "";

/* 当前页说明文字：AdminPage 写入，移动顶栏标题旁的问号读取并弹出 */
const pageIntro = createPageIntroStore();
let introOpen = $state(false);
let introWrap: HTMLDivElement | null = $state(null);

function onIntroOutside(event: MouseEvent) {
	if (!introOpen) return;
	if (introWrap && !introWrap.contains(event.target as Node)) introOpen = false;
}

function onIntroKeydown(event: KeyboardEvent) {
	if (event.key === "Escape") introOpen = false;
}

function navigate(path: string, state: Record<string, unknown> = {}) {
	isSidebarOpen = false;
	/* 防护：pushState 会把相对路径基于当前 URL 解析，得到错乱地址后 applyRoute
	   解析不到页面，表现为「闪一下但没跳过去」且没有任何报错。统一补成绝对路径。 */
	const target = path.startsWith("/")
		? path
		: `${DASHBOARD_PATH}${path.replace(/^\/+/, "")}`;
	if (window.location.pathname === target) {
		if (sidebarHistoryPushed) {
			sidebarHistoryPushed = false;
			ignoreNextPop = true;
			history.back();
		}
		applyRoute();
		return;
	}
	// 站内切换页面时若存在未保存改动，先弹确认框（对应参考项目 useBlocker）。
	// 留在环境变量页内（同 path）不拦，与参考项目 shouldBlockFn 一致。
	// 配置页同理：切到别的配置项或离开配置页都会丢掉草稿，先确认。
	const hasDirty = (secretSaveState?.changedCount ?? 0) > 0;
	const leavingEnv =
		activePage === "env" && !target.startsWith(`${DASHBOARD_PATH}env`);
	const leavingSettings =
		settingsDirty && !target.startsWith(`${DASHBOARD_PATH}${settingsKey}/`);
	if ((hasDirty && leavingEnv) || leavingSettings) {
		pendingPath = target;
		leaveReason = leavingSettings ? "settings" : "env";
		leaveConfirmOpen = true;
		return;
	}
	const commit = () => {
		const nextState = { ...state, adminDepth: ++historyDepth };
		if (sidebarHistoryPushed) {
			/* 抽屉占用的是当前同地址条目：直接覆盖成新路由，历史里不留空条目 */
			sidebarHistoryPushed = false;
			history.replaceState(nextState, "", target);
		} else {
			history.pushState(nextState, "", target);
		}
		applyRoute();
	};
	/* 手机端用 Cover Transition 覆盖整页；桌面端或不支持时走原入场动画。
	   浏览器前进后退走 popstate 的反向/前进 Cover。 */
	if (playMobileCoverTransition(commit)) return;
	commit();
	playViewTransition();
}

/** 确认离开：执行挂起的跳转 */
function confirmLeave() {
	const path = pendingPath;
	leaveConfirmOpen = false;
	pendingPath = "";
	if (path) {
		const commit = () => {
			const nextState = { adminDepth: ++historyDepth };
			if (sidebarHistoryPushed) {
				sidebarHistoryPushed = false;
				history.replaceState(nextState, "", path);
			} else {
				history.pushState(nextState, "", path);
			}
			applyRoute();
		};
		/* 用户点了「离开」确认，同样属于主动导航 */
		if (playMobileCoverTransition(commit)) return;
		commit();
		playViewTransition();
	}
}

function goDashboard() {
	navigate(DASHBOARD_PATH);
}

function goSettings(section?: string, state: Record<string, unknown> = {}) {
	navigate(
		section
			? `${DASHBOARD_PATH}settings/${section}/`
			: `${DASHBOARD_PATH}settings/`,
		state,
	);
}

function goEnv() {
	navigate(`${DASHBOARD_PATH}env/`);
}

/* 从设置页提到主侧边栏的三项：各自独立的地址 */
function goMedia() {
	navigate(`${DASHBOARD_PATH}media/`);
}

function goGallery() {
	navigate(`${DASHBOARD_PATH}gallery/`);
}

function goApps() {
	navigate(`${DASHBOARD_PATH}apps/`);
}

function goAnnouncement() {
	navigate(`${DASHBOARD_PATH}announcement/`);
}

function goSessions() {
	navigate(`${DASHBOARD_PATH}sessions/`);
}

/**
 * 出站转场：后台 → 前台。
 *
 * 进入后台时前台有一层遮罩下拉盖住页面；返回时此前是直接 href 跳转，
 * 没有任何过渡，来回两个方向不对称。
 * 这里补一个反向动作：遮罩从下方升起盖住后台，再开始导航。
 *
 * 复用的是与入口同一套视觉与缓动（白天/夜色底 + 坐标格 + 上移方向相反），
 * 时长取 adminConfig.pageTransition.duration，与切页动画同一来源。
 */
function playExitTransition(event: MouseEvent, href: string) {
	/* 修饰键或中键点击：尊重浏览器的「新标签打开」，不拦截 */
	if (
		event.metaKey ||
		event.ctrlKey ||
		event.shiftKey ||
		event.altKey ||
		event.button !== 0
	) {
		return;
	}
	event.preventDefault();

	const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	const effect = adminConfig.pageTransition?.effect ?? "slide-fade";
	/* 时长不能直接取 pageTransition.duration（默认 220ms）。
	   那个值服务的是「内容位移 10px 的入场」，而这里的遮罩要位移整屏
	   （约 1000px）——位移量差两个数量级，用 220ms 的结果就是
	   「链接闪一下就已经跳走了」，用户根本看不出有动画。
	   900ms 对应约 18px/帧，升起的全过程能看清，
	   与入口开屏遮罩同一量级，来回两个方向速度才一致。 */
	const duration = 900;

	const leave = document.createElement("div");
	leave.className = "admin-exit-veil";
	leave.dataset.effect = effect;
	leave.style.setProperty("--exit-duration", `${duration}ms`);
	document.body.appendChild(leave);

	// 两帧后加类，确保初始位置先被绘制一次，过渡才会运行
	requestAnimationFrame(() => {
		requestAnimationFrame(() => {
			leave.classList.add("is-covering");
		});
	});

	const go = () => {
		window.location.href = href;
	};
	if (reduced) {
		go();
		return;
	}
	/* 等过渡走完再导航。+120 而非 +60：留出两帧延迟与首帧绘制的时间，
	   否则遮罩刚到顶就被卸载，看起来仍是「没到位就走了」。 */
	setTimeout(go, duration + 120);
}

function goCategoriesAndTags() {
	navigate(`${DASHBOARD_PATH}categories-and-tags/`);
}

function goPostList() {
	navigate(`${DASHBOARD_PATH}posts/`);
}

function goCreatePost() {
	navigate(`${DASHBOARD_PATH}posts/new/`);
}

/** tab 决定进编辑器后落在哪个面板：preview=预览，editor=书写 */
function goEditPost(post: Post, tab?: "editor" | "preview") {
	const base = `${DASHBOARD_PATH}posts/edit/${post.slug}/`;
	/* 用 query 而不是新增子路由：编辑器已有 editor/preview 两个面板，
	   tab 只是初始状态，不该多出一个 URL 层级去解析。
	   editor 是默认值，不必写进地址。 */
	navigate(tab === "preview" ? `${base}?tab=preview` : base);
}

function handleEditPost(post: Post, tab?: "editor" | "preview") {
	goEditPost(post, tab);
}

function handleSaveSuccess(message?: string) {
	loadPosts();
	showToast(message ?? "保存成功", "success");
	goPostList();
}

function handleCancelEdit() {
	goPostList();
}

function handleDeleteClick(post: Post, trigger?: HTMLElement | null) {
	deletingPost = post;
	/* 删除入口在编辑器头部，触发器就是那颗按钮；没传时退回
	   activeElement，模态关闭后焦点仍回到原处。 */
	deleteTrigger =
		trigger ??
		(typeof document !== "undefined" &&
		document.activeElement instanceof HTMLElement
			? document.activeElement
			: null);
	showDeleteModal = true;
}

/* 删除成功后触发它的按钮随行一起消失，直接归还会让焦点落回 body，
   键盘用户被丢到页面开头。此时改落到搜索框——它不在 {#each} 里，列表重载期间始终在。 */
function restoreDeleteFocus(useTrigger: boolean) {
	const target =
		useTrigger && deleteTrigger?.isConnected
			? deleteTrigger
			: document.querySelector<HTMLElement>("[data-post-list-search]");
	target?.focus();
	deleteTrigger = null;
}

async function handleConfirmDelete() {
	if (!deletingPost) return;

	/* 只有删除成功才会让触发行消失，其余路径触发元素仍在，原路归还即可 */
	let rowSurvives = true;
	try {
		const response = await fetch("/api/admin/delete/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				slug: deletingPost.slug,
				title: deletingPost.title,
			}),
		});
		const data = await response.json();
		if (data.success) {
			showToast("删除成功", "success");
			rowSurvives = false;
			loadPosts();
		} else {
			console.error("[Admin] 删除失败:", data.message);
			showToast(data.message || "删除失败", "error", 10000);
		}
	} catch (err) {
		console.error("[Admin] 删除请求异常:", err);
		showToast(
			`删除请求失败: ${err instanceof Error ? err.message : String(err)}`,
			"error",
			10000,
		);
	} finally {
		/* 归还焦点必须先于卸载：对话框销毁会清掉它内部输入框占着的焦点 */
		restoreDeleteFocus(rowSurvives);
		showDeleteModal = false;
		deletingPost = null;
	}
}

/**
 * 通知的撤回动作。
 * 只有「刚做完、还能反悔」的操作才带这个参数（例如删除文章）。
 * 提供 undo 时通知停留更久，否则用户来不及看清按钮就消失了。
 */
function showToast(
	message: string,
	type: "success" | "error",
	duration?: number,
	undo?: ToastUndo,
) {
	/* 分流：失败一律是通知——「为什么没成」总要读，调用点漏传时长也不该
	   让它变成 2.4 秒就消失的轻提示。其余按是否显式给了时长判断。 */
	const needsReading =
		undo != null || type === "error" || (duration ?? 0) >= NOTICE_MIN_MS;
	const kind: ToastKind = needsReading ? "notice" : "toast";
	const ms =
		kind === "toast"
			? TOAST_MS
			: undo
				? Math.max(duration ?? 6000, 8000)
				: Math.max(duration ?? 6000, NOTICE_MIN_MS);

	if (type === "error") {
		console.error("[Toast] Error:", message);
	}

	/* 同类合并：完全相同的 kind+type+message 只保留一条，重置它的计时。
	   连续点两次同一个按钮，不该叠出两条一模一样的提示。 */
	const same = toasts.find(
		(t) => t.kind === kind && t.type === type && t.message === message,
	);
	if (same) {
		if (same.timer) clearTimeout(same.timer);
		same.duration = ms;
		same.undo = undo ?? null;
		same.paused = false;
		same.progressKey += 1;
		same.timer = setTimeout(() => removeToast(same.id), ms);
		return;
	}

	const item: ToastItem = {
		id: ++toastSeq,
		message,
		type,
		kind,
		undo: undo ?? null,
		duration: ms,
		progressKey: 0,
		paused: false,
		timer: null,
	};
	item.timer = setTimeout(() => removeToast(item.id), ms);

	/* 超出上限先淘汰最旧的一条，并清掉它的定时器 */
	toasts = [...toasts, item];
	while (toasts.length > TOAST_QUEUE_LIMIT) {
		const dropped = toasts[0];
		if (dropped.timer) clearTimeout(dropped.timer);
		dropped.timer = null;
		toasts = toasts.slice(1);
	}
}

/** 从队列移除并清理定时器 */
function removeToast(id: number) {
	const target = toasts.find((t) => t.id === id);
	if (target?.timer) clearTimeout(target.timer);
	toasts = toasts.filter((t) => t.id !== id);
}

/** 执行撤回并关闭通知；失败时保留通知并提示原因 */
/** 执行撤回并关闭该条通知；失败时提示原因 */
async function runToastUndo(id: number) {
	const t = toasts.find((x) => x.id === id);
	const action = t?.undo;
	if (!action) return;
	removeToast(id);
	try {
		await action.run();
	} catch (e) {
		showToast(
			`撤回失败：${e instanceof Error ? e.message : String(e)}`,
			"error",
			10000,
		);
	}
}

/** 悬停/按住：清掉该条的定时器，进度条回满并静止 */
function pauseToast(id: number) {
	const t = toasts.find((x) => x.id === id);
	if (!t || t.paused) return;
	t.paused = true;
	if (t.timer) {
		clearTimeout(t.timer);
		t.timer = null;
	}
	// 重建进度条元素，去掉 running 后停在 scaleX(1)
	t.progressKey += 1;
}

/** 移开/松开：该条按原时长重新计时 */
function resumeToast(id: number) {
	const t = toasts.find((x) => x.id === id);
	if (!t || !t.paused) return;
	t.paused = false;
	if (t.timer) clearTimeout(t.timer);
	t.progressKey += 1;
	t.timer = setTimeout(() => removeToast(id), t.duration);
}

function pauseToastOnPress(id: number) {
	toastPressedId = id;
	pauseToast(id);
}

/** window 级松开：只处理「在某条内按下、在别处松开」的情况 */
function resumeToastOnRelease() {
	if (toastPressedId === null) return;
	const id = toastPressedId;
	toastPressedId = null;
	resumeToast(id);
}

function formatDate(dateStr: string | null): string {
	if (!dateStr) return "—";
	const date = new Date(dateStr);
	if (Number.isNaN(date.getTime())) return "—";
	return date.toLocaleDateString("zh-CN", {
		year: "numeric",
		month: "short",
		day: "numeric",
	});
}
</script>

<!-- 松开可能发生在提示条之外（按住后拖出去），元素级 mouseup 收不到会让
     进度条一直暂停；挂到 window 才能覆盖。切走窗口时同样解除按住态。 -->
<svelte:window
	onmouseup={resumeToastOnRelease}
	ontouchend={resumeToastOnRelease}
	ontouchcancel={resumeToastOnRelease}
	onblur={resumeToastOnRelease}
	onclick={onIntroOutside}
	onkeydown={(event) => {
		/* Esc 关抽屉：移动端抽屉盖住整屏，唯一的关闭手段是左上角按钮和点遮罩，
		   手机单手操作点左上角很别扭，退回键（Esc）是自然出口。 */
		if (event.key === "Escape") {
			if (isSidebarOpen) closeSidebar();
			onIntroKeydown(event);
		}
	}}
/>

{#snippet placeholder(title: string, desc: string, icon: string)}
	<div class="card-base placeholder-page">
		<div class="placeholder-icon">
			<Icon icon={icon} class="text-3xl" />
		</div>
		<h2>{title}</h2>
		<p>{desc}</p>
		<span class="placeholder-badge">{i18n(I18nKey.placeholderBadge)}</span>
	</div>
{/snippet}

<!-- 后台 404：结构与 src/pages/404.astro 一致（大号 404 + 图标 + 标题 +
     描述 + 返回按钮 + 两枚角落装饰），改用后台路由（返回控制面板） -->
{#snippet adminNotFound()}
	<!-- 卡片宽高与内边距对齐参考项目 404：max-width 680、padding 48/32、
	     外层 24 留白；相对内容区水平垂直居中 -->
	<div class="flex min-h-full w-full items-center justify-center p-6">
		<div class="card-base notfound-card relative z-10 flex w-full max-w-[680px] flex-col items-center justify-center px-8 py-12 text-center max-sm:px-6 max-sm:py-9">
			<div class="mb-4 text-8xl font-bold text-(--primary) opacity-20 md:text-9xl">
				{i18n(I18nKey.notFound)}
			</div>
			<div class="mb-6">
				<Icon icon="material-symbols:error-outline" class="notfound-404-icon" />
			</div>
			<div class="mb-4 text-3xl font-bold text-90 md:text-4xl">
				{i18n(I18nKey.notFoundTitle)}
			</div>
			<p class="mb-8 max-w-md text-lg text-75">
				{i18n(I18nKey.notFoundDescription)}
			</p>
			<button
				type="button"
				class="notfound-back inline-flex items-center gap-2 rounded-(--radius-large) bg-(--primary) px-6 py-3 font-medium text-white transition-colors duration-200 hover:bg-(--btn-content)"
				onclick={goDashboard}
			>
				<Icon icon="material-symbols:home" class="text-xl" />
				{i18n(I18nKey.backToHome)}
			</button>
			<div class="absolute top-4 left-4 opacity-10">
				<Icon icon="material-symbols:sentiment-sad" class="notfound-404-deco" />
			</div>
			<div class="absolute right-4 bottom-4 opacity-10">
				<Icon icon="material-symbols:search-off" class="notfound-404-deco" />
			</div>
		</div>
	</div>
{/snippet}

{#snippet statCard(label: string, value: number, icon: string)}
	<div class="stat-card">
		<p class="stat-title">{label}</p>
		<p class="stat-subtitle">
			{i18n(I18nKey.dashboardUnit).replace("{count}", String(value))}
		</p>
		<Icon
			icon={icon}
			class="stat-deco-icon"
			style="font-size: 3rem"
			aria-hidden="true"
		/>
	</div>
{/snippet}

{#snippet welcomeBanner()}
	<div class="welcome-banner">
		<div class="welcome-content">
			<div class="welcome-greeting">
				<Icon icon="material-symbols:waving-hand-outline" class="welcome-icon" />
				<span>{i18n(I18nKey.welcomeGreeting).replace("{greeting}", greeting)}</span>
			</div>
			<h2>{i18n(I18nKey.welcomeTitle)}</h2>
			<p>{currentDate}</p>
		</div>
		<div class="welcome-actions">
			<button class="welcome-btn primary" onclick={goCreatePost}>
				<Icon icon="material-symbols:edit-square-outline" />
				<span>{i18n(I18nKey.adminNewPost)}</span>
			</button>
		</div>
	</div>
{/snippet}

{#snippet recentPostsSection()}
	<div class="card-base dashboard-section recent-posts">
		<div class="section-header">
			<h2>{i18n(I18nKey.recentPostsTitle)}</h2>
			<button class="section-link" onclick={goPostList}>{i18n(I18nKey.viewAll)}</button>
		</div>
		{#if recentPosts.length === 0}
			<div class="empty-state">
				<Icon icon="material-symbols:article-outline" class="empty-icon" />
				<p>{i18n(I18nKey.noRecentPosts)}</p>
			</div>
		{:else}
			<div class="post-list">
				{#each recentPosts as post (post.id)}
					<button class="post-item" onclick={() => handleEditPost(post)}>
						<div class="post-status-dot" data-draft={post.draft}></div>
						<div class="post-info">
							<span class="post-title">{post.title}</span>
							<span class="post-meta"
								>{i18n(I18nKey.postMetaStatus)
									.replace("{status}", post.draft ? i18n(I18nKey.postDraft) : i18n(I18nKey.postPublished))
									.replace("{date}", formatDate(post.updated ?? post.published))}</span
							>
						</div>
						<Icon icon="material-symbols:chevron-right" class="post-arrow" />
					</button>
				{/each}
			</div>
		{/if}
	</div>
{/snippet}

<!-- {#snippet contentOverview()}
<!-- 	<div class="card-base dashboard-section content-overview">
<!-- 		<div class="section-header">
<!-- 			<h2>{i18n(I18nKey.contentOverviewTitle)}</h2>
<!-- 		</div>
<!-- 		<div class="overview-chart">
<!-- 			<div class="chart-ring">
<!-- 				<svg viewBox="0 0 36 36" class="ring-svg">
<!-- 					<path
<!-- 						class="ring-bg"
<!-- 						d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
<!-- 					/>
<!-- 					<path
<!-- 						class="ring-fill published"
<!-- 						stroke-dasharray="{publishRate}, 100"
<!-- 						d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
<!-- 					/>
<!-- 				</svg>
<!-- 				<div class="ring-label">
<!-- 					<span class="ring-value">{publishRate}%</span>
<!-- 					<span class="ring-caption">{i18n(I18nKey.postPublished)}</span>
<!-- 				</div>
<!-- 			</div>
<!-- 			<div class="chart-legend">
<!-- 				<div class="legend-item">
<!-- 					<span class="legend-dot published"></span>
<!-- 					<span class="legend-label">{i18n(I18nKey.postPublished)}</span>
<!-- 					<span class="legend-count">{stats.published}</span>
<!-- 				</div>
<!-- 				<div class="legend-item">
<!-- 					<span class="legend-dot draft"></span>
<!-- 					<span class="legend-label">{i18n(I18nKey.postDraft)}</span>
<!-- 					<span class="legend-count">{stats.drafts}</span>
<!-- 				</div>
<!-- 				<div class="legend-item">
<!-- 					<span class="legend-dot pinned"></span>
<!-- 					<span class="legend-label">{i18n(I18nKey.pinned)}</span>
<!-- 					<span class="legend-count">{stats.pinned}</span>
<!-- 				</div>
<!-- 			</div>
<!-- 		</div>
<!-- 	</div>
<!-- {/snippet}
-->

{#snippet systemStatus()}
	<div class="card-base dashboard-section system-status">
		<div class="section-header">
			<h2>{i18n(I18nKey.systemStatus)}</h2>
			{#if adminStatusDetail}
				<button type="button" class="section-link" onclick={closeStatusDetail}>
					<Icon icon="material-symbols:arrow-back" />
					{i18n(I18nKey.statusDetailBack)}
				</button>
			{/if}
		</div>
		{#if adminStatusDetail}
			<!-- 内嵌详情视图：仅在用户主动点击「查看详情」后进入，
			     高度变化由用户触发，不会再有探测完成时突然增高的割裂感 -->
			<div class="status-detail">
				<div class="status-detail-head">
					<Icon
						{...adminIconProps[adminStatus]}
						class="status-icon {adminStatus === 'fail' ? 'error' : 'healthy'}"
					/>
					<div class="status-info">
						<span class="status-label">{i18n(I18nKey.statusAdminService)}</span>
<span class="status-value">
						<!-- 与下方状态列表保持一致的三分支：idle（尚未测试）与
						     checking（测试中）都不是「无法连接」。此前这里只有
						     ok/fail 两分支，会把「从未测过」误报成「服务已断」 -->
						{adminProbeStage
							? adminProbeStage
							: adminStatus === "ok"
								? i18n(I18nKey.statusConnected)
								: adminStatus === "fail"
									? i18n(I18nKey.statusDisconnected)
									: i18n(I18nKey.statusRunning)}
					</span>
					</div>
					<button
						type="button"
						class="ui-btn ui-btn-soft ui-btn-sm connectivity-btn"
						onclick={testAdminService}
						disabled={adminStatus === "checking"}
					>
						{i18n(I18nKey.statusTestConnectivity)}
					</button>
				</div>
				{#if adminProbeResults.length > 0}
					<div class="probe-list">
						{#each adminProbeResults as step, idx (idx)}
							<div class="probe-row" class:total={step.isTotal}>
								<span class="probe-label">{step.label}</span>
								<span class="probe-bar">
									<span
										class="probe-bar-fill"
										style:width={`${Math.min(100, (step.ms / Math.max(1, adminProbeResults.find((s) => s.isTotal)?.ms ?? 1)) * 100)}%`}
									></span>
								</span>
								<span class="probe-ms">
									{#if step.detail}<span class="probe-detail">{step.detail}</span>{/if}{step.ms}{i18n(I18nKey.probeUnitMs)}
								</span>
							</div>
						{/each}
					</div>
				{:else}
					<p class="status-detail-empty">{i18n(I18nKey.statusDetailNoData)}</p>
				{/if}
			</div>
		{:else}
			<div class="status-list">
				<div class="status-item">
					<Icon
						{...adminIconProps[adminStatus]}
						class="status-icon {adminStatus === 'checking' ? 'syncing' : adminStatus === 'fail' ? 'error' : 'healthy'}"
					/>
					<div class="status-info">
						<span class="status-label">{i18n(I18nKey.statusAdminService)}</span>
						<span class="status-value">
							<!-- 测试过程中显示当前步骤而非「测试中」，
							     文案长度与最终态接近，状态区高度恒定 -->
							{adminProbeStage
								? adminProbeStage
								: adminStatus === "ok"
									? i18n(I18nKey.statusConnected)
									: adminStatus === "fail"
										? i18n(I18nKey.statusDisconnected)
										: i18n(I18nKey.statusRunning)}
						</span>
						<!-- 步骤指示条：常驻占位但仅测试中可见，
						     非测试时 opacity 0，高度不变，
						     给「正在第几步」一个稳定的视觉锚点 -->
						<span
							class="stage-track"
							class:running={adminStatus === "checking"}
							aria-hidden="true"
						>
							{#each ADMIN_PROBE_STAGES as _, i (i)}
								<span class="stage-seg" class:on={i <= adminProbeStageIndex}></span>
							{/each}
						</span>
					</div>
					<button
						type="button"
						class="ui-btn ui-btn-soft ui-btn-sm connectivity-btn"
						class:is-testing={adminStatus === "checking"}
						onclick={openStatusAction}
						disabled={adminStatus === "checking"}
					>
						{#if adminStatus === "checking"}
							{i18n(I18nKey.statusTesting)}
						{:else if adminProbeDone}
							{i18n(I18nKey.statusViewDetail)}
						{:else}
							{i18n(I18nKey.statusTestConnectivity)}
						{/if}
					</button>
				</div>
				<div class="status-item">
					<Icon
						{...githubIconProps[githubStatus]}
						class="status-icon {githubStatus === 'checking' ? 'syncing' : githubStatus === 'fail' ? 'error' : 'healthy'}"
					/>
					<div class="status-info">
						<span class="status-label">{i18n(I18nKey.statusGithubSync)}</span>
						<span class="status-value">
							{isSyncing
								? i18n(I18nKey.postSyncing)
								: githubStatus === "checking"
									? i18n(I18nKey.statusTesting)
									: githubStatus === "ok"
										? i18n(I18nKey.statusConnected)
										: githubStatus === "fail"
											? i18n(I18nKey.statusDisconnected)
											: i18n(I18nKey.statusReady)}
						</span>
					</div>
					<button
						type="button"
						class="ui-btn ui-btn-soft ui-btn-sm connectivity-btn"
						class:is-testing={githubStatus === "checking"}
						onclick={testConnectivity}
						disabled={isSyncing || githubStatus === "checking"}
					>
						{githubStatus === "checking"
							? i18n(I18nKey.statusTesting)
							: i18n(I18nKey.statusTestConnectivity)}
					</button>
				</div>
				<div class="status-item">
					<Icon icon="material-symbols:article-outline" class="status-icon info" />
					<div class="status-info">
						<span class="status-label">{i18n(I18nKey.dashboardTotalPosts)}</span>
						<span class="status-value">{i18n(I18nKey.dashboardUnit).replace("{count}", String(stats.total))}</span>
					</div>
				</div>
			</div>
		{/if}
	</div>
{/snippet}

{#snippet quickActions()}
	<div class="card-base quick-actions">
		<h2>{i18n(I18nKey.quickActions)}</h2>
		<div class="actions-grid">
			<button class="action-card tinted tone-sky" onclick={goCreatePost}>
				<Icon icon="material-symbols:edit-calendar-outline-rounded" class="action-icon" />
				<span>{i18n(I18nKey.adminNewPost)}</span>
			</button>
			<button class="action-card tinted tone-lily" onclick={goPostList}>
				<Icon icon="material-symbols:format-list-bulleted" class="action-icon" />
				<span>{i18n(I18nKey.adminPostList)}</span>
			</button>
			<button class="action-card tinted tone-pond" onclick={() => goSettings()}>
				<Icon icon="material-symbols:settings" class="action-icon" />
				<span>{i18n(I18nKey.adminSettings)}</span>
			</button>
			{#if !clientMode}
				<button
					class="action-card tinted tone-wheat"
					onclick={() => navigate(`${DASHBOARD_PATH}sync/`)}
					disabled={isSyncing || syncBlocked}
					title={syncBlockedTip}
					aria-describedby={syncBlocked ? "sync-blocked-note" : undefined}
				>
					<Icon icon="material-symbols:cloud" class={isSyncing ? "action-icon syncing" : "action-icon"} />
					<span>{isSyncing ? i18n(I18nKey.postSyncing) : i18n(I18nKey.postSyncNow)}</span>
				</button>
			{/if}
		</div>
		{#if syncBlocked}
			<!-- 禁用按钮在部分浏览器不派发 hover，单靠 title 等于没有说明；
			     这里给一段常驻文字，用户不必尝试点击才知道为什么不可用。 -->
			<p class="sync-blocked-note" id="sync-blocked-note">{i18n(I18nKey.syncLocalOnly)}</p>
		{/if}
	</div>
{/snippet}

{#snippet dashboardHome()}
	<div class="dashboard-home">
		{@render welcomeBanner()}

		<div class="stats-grid">
			{@render statCard(i18n(I18nKey.dashboardTotalPosts), stats.total, "material-symbols:article-outline")}
			{@render statCard(i18n(I18nKey.postPublished), stats.published, "material-symbols:check")}
			{@render statCard(i18n(I18nKey.dashboardDraftBox), stats.drafts, "material-symbols:folder-open-rounded")}
			{@render statCard(i18n(I18nKey.pinned), stats.pinned, "material-symbols:pinboard")}
		</div>

		<div class="dashboard-grid">
			<div class="dashboard-main-col">
				{@render recentPostsSection()}
			</div>
			<div class="dashboard-side-col">
				<!-- {@render contentOverview()} -->
				{@render systemStatus()}
				{@render quickActions()}
			</div>
		</div>
	</div>
{/snippet}

{#if !isVerified}
	{#if configError}
		<div class="config-error-card card-base">
			<Icon icon="material-symbols:error-outline" class="config-error-icon" />
			<h2>后台无法启动</h2>
			<p>{configError}</p>
			<p class="config-error-hint">
				配置完成后重启服务（本地）或重新部署（线上）即可恢复，无需清理浏览器数据。
			</p>
		</div>
	{:else}
		<div class="login-loading"></div>
	{/if}
{:else}
	<div
		class="admin-layout"
		data-admin-bg={wallpaperOn ? "on" : "off"}
		data-admin-bg-mode={wallpaperOn ? wallpaperMode : "none"}
		data-admin-card-border={adminCardBorder}
		data-admin-page-width={adminPageWidth ? "on" : "off"}
		data-sidebar-flush={sidebarFlush ? "on" : "off"}
		data-workspace={immersiveWorkspace ? "immersive" : "chrome"}
		style={`--admin-bg-url: ${wallpaperDesktopSrc ? `url('${wallpaperDesktopSrc}')` : "none"}; --admin-bg-url-mobile: ${wallpaperMobileSrc ? `url('${wallpaperMobileSrc}')` : "none"}; --admin-bg-opacity: ${wallpaperOpacity}; --admin-dialog-blur: ${adminDialogBlur}; --admin-view-duration: ${adminViewDuration}ms; --admin-corner-shape: ${adminCornerShape}${adminPageWidth ? `; --admin-content-max: ${adminPageWidth}` : ""}`}
	>
		<!-- 沉浸工作区不渲染全局侧栏与移动顶栏，由页面自带顶栏和退出键接管 -->
		{#if !immersiveWorkspace}
		<!-- 移动端侧边栏遮罩 -->
		{#if isSidebarOpen}
			<button
				type="button"
				class="sidebar-backdrop"
				aria-label="关闭菜单"
				tabindex="-1"
				onclick={closeSidebar}
			></button>
		{/if}

		<!-- 左侧导航栏 -->
		<aside
			class="admin-sidebar"
			id="admin-sidebar"
			class:open={isSidebarOpen}
			class:collapsed={sidebarCollapsed}
			onpointerdown={spawnNavRipple}
		>
			<!-- 折叠/展开按钮：悬垂在侧边栏右上角外侧（参考 flare admin-sidebar-toggle） -->
			<button
				class="sidebar-collapse"
				onclick={toggleCollapseSidebar}
				aria-label={i18n(sidebarCollapsed ? I18nKey.adminExpandSidebar : I18nKey.adminCollapseSidebar)}
				title={i18n(sidebarCollapsed ? I18nKey.adminExpandSidebar : I18nKey.adminCollapseSidebar)}
			>
				{#if sidebarCollapsed}
					<Icon icon="material-symbols:menu-open-rounded" />
				{:else}
					<Icon icon="material-symbols:menu-rounded" />
				{/if}
			</button>
			<!-- 品牌区：复用前台导航栏 Logo（siteConfig.navbar.logo），
				   样式与前台一致——图片 28px、mb-1 mr-2、标题 text-md/bold/导航栏字体 -->
				<div class="sidebar-brand" class:brand-follow-theme={logoFollowTheme}>
					{#if logoType === "image"}
						<img src={logoUrl ?? logoValue} alt={logoAlt} class="brand-logo" />
					{:else if logoType === "icon"}
						<Icon icon={logoValue} class="brand-home" />
					{:else}
						<img src={logoValue} alt={logoAlt} class="brand-logo" />
					{/if}
					<span class="brand-title">{siteName}</span>
				</div>

			<nav class="sidebar-nav">
				<!-- 首页 -->
				<button
					class="nav-item"
					class:active={activePage === "dashboard"}
					onclick={goDashboard}
				>
					{#if activePage === "dashboard"}
						<Icon icon="material-symbols:home-rounded" />
					{:else}
						<Icon icon="material-symbols:home-outline-rounded" />
					{/if}
					<span>{i18n(I18nKey.adminHome)}</span>
				</button>

				<!-- 文章管理（直接进列表页；新建入口在列表页头部按钮） -->
				<button
					class="nav-item"
					class:active={activePage === "posts"}
					onclick={goPostList}
				>
					{#if activePage === "posts"}
						<Icon icon="material-symbols:article" />
					{:else}
						<Icon icon="material-symbols:article-outline" />
					{/if}
					<span>{i18n(I18nKey.adminPosts)}</span>
				</button>

				<!-- 分类管理 -->
				<!-- 分类与标签：合并为一个工作台，分类/标签在面板左栏顶部切换 -->
				<button
					class="nav-item"
					class:active={activePage === "categories-and-tags"}
					onclick={goCategoriesAndTags}
				>
					{#if activePage === "categories-and-tags"}
						<Icon icon="material-symbols:folder-rounded" />
					{:else}
						<Icon icon="material-symbols:folder-outline" />
					{/if}
					<span>{i18n(I18nKey.adminCategoriesAndTags)}</span>
				</button>

				<!-- 网站配置：单一入口，不再展开子菜单——
				     具体配置项改由设置页内的 tab + 概览卡片导航 -->
				<button
					class="nav-item"
					class:active={activePage === "settings"}
					onclick={() => goSettings()}
				>
					{#if activePage === "settings"}
						<Icon icon="material-symbols:settings" />
					{:else}
						<Icon icon="material-symbols:settings-outline" />
					{/if}
					<span>{i18n(I18nKey.adminSettings)}</span>
				</button>

				<!-- 环境变量（原用户中心）：从侧栏导航进入，不再由底部用户卡片进入。
				     客户端模式暂不支持密钥管理（需服务端/平台 API），先隐藏入口。 -->
				{#if !clientMode}
					<button
						class="nav-item"
						class:active={activePage === "env"}
						onclick={goEnv}
					>
						{#if activePage === "env"}
							<Icon icon="material-symbols:shield-lock" />
						{:else}
							<Icon icon="material-symbols:shield-lock-outline" />
						{/if}
						<span>{i18n(I18nKey.adminEnvVars)}</span>
					</button>
				{/if}

				<!-- 友链管理：数据存在 src/data/friends.json -->
				<button
					class="nav-item"
					class:active={activePage === "links"}
					onclick={() => navigate(`${DASHBOARD_PATH}links/`)}
				>
					<Icon icon="material-symbols:link" />
					<span>友链管理</span>
				</button>

				<!-- 会话管理：原本埋在设置页里，独立成侧栏入口。
				     会话依赖服务端会话存储，客户端模式没有该概念，隐藏入口。 -->
				{#if !clientMode}
					<button
						class="nav-item"
						class:active={activePage === "sessions"}
						onclick={goSessions}
					>
						{#if activePage === "sessions"}
							<Icon icon="material-symbols:devices" />
						{:else}
							<Icon icon="material-symbols:devices-outline" />
						{/if}
						<span>{i18n(I18nKey.adminSessions)}</span>
					</button>
				{/if}

				<!-- ── 条目型页面 ──
				     这四项在设置页里本质上是「条目列表」（相册有 albums 数组、软件推荐有 apps 数组、
				     公告有正文），和「改一个开关」不是同一类东西。
				     埋在 24 项配置里既难找，也不符合用户「管理内容去内容区」的预期。
				     因此提到主侧边栏，设置页只留纯配置项。
				     不加分组标题：侧栏每一项都是管理，写「内容管理」等于没写。 -->

				<button
					class="nav-item"
					class:active={activePage === "gallery"}
					onclick={goGallery}
				>
					{#if activePage === "gallery"}
						<Icon icon="material-symbols:photo-library" />
					{:else}
						<Icon icon="material-symbols:photo-library-outline-rounded" />
					{/if}
					<span>{i18n(I18nKey.configGallery)}</span>
				</button>

				<button
					class="nav-item"
					class:active={activePage === "media"}
					onclick={goMedia}
				>
					<!-- 图标实心与否只编码「是否选中」（ADMIN_UI.md §7a）：
					     选中 = image（实心），未选中 = image-outline-rounded（线框）。
					     perm-media 是「媒体播放器」的画风，与图片库语义不符；
					     参考项目这一项用 Lucide 的 image，对应这里的 image 系列。 -->
					<Icon
						icon={activePage === "media"
							? "material-symbols:image"
							: "material-symbols:image-outline-rounded"}
					/>
					<span>{i18n(I18nKey.adminMediaLibrary)}</span>
				</button>

				<button
					class="nav-item"
					class:active={activePage === "apps"}
					onclick={goApps}
				>
					<!-- 图标集里没有 apps-outline，只有实心的 apps；
					     选中态用同一枚，靠 nav-item 的 active 底色区分。 -->
					<Icon icon="material-symbols:apps" />
					<span>{i18n(I18nKey.configApp)}</span>
				</button>

				<button
					class="nav-item"
					class:active={activePage === "announcement"}
					onclick={goAnnouncement}
				>
					{#if activePage === "announcement"}
						<Icon icon="material-symbols:campaign" />
					{:else}
						<Icon icon="material-symbols:campaign-outline" />
					{/if}
					<span>{i18n(I18nKey.configAnnouncement)}</span>
				</button>

			</nav>

			<div class="sidebar-footer">
				<!-- 当前管理员信息：纯展示，不可点击、无 hover 效果 -->
				<div class="sidebar-user">
					<span class="user-avatar">
						{#if avatarUrl}
							<img src={avatarUrl} alt="" class="user-avatar-img" />
						{:else}
							<Icon icon="material-symbols:person-rounded" class="user-avatar-fallback" />
						{/if}
					</span>
					<div class="user-meta">
						<span class="user-name">{adminUsername || "admin"}</span>
						<span class="user-role">{i18n(I18nKey.adminSidebarRole)}</span>
					</div>
				</div>
				<!-- 返回前台首页：走与「进入后台」对称的转场。
				     直接 href="/" 是瞬间换页，出站没有任何过渡。
				     不用 onclick 绑定：实测该属性没有落到 DOM 上（编译后 <a> 上没有事件），
				     点击由 document 级的捕获监听处理，见 onMount 里的 data-admin-exit 委托。 -->
				<a class="nav-item" href="/" data-admin-exit>
					<Icon icon="material-symbols:home-outline-rounded" />
					<span>{i18n(I18nKey.adminBackHome)}</span>
				</a>
				<!-- 新手引导已全局关闭（utils/onboarding.ts 的 TOUR_ENABLED），
				     入口一并移除：留着一个打不开的按钮比没有更糟。 -->
				<!-- 深浅模式切换（亮色显示月亮图标，暗色显示太阳图标，点击切换） -->
				<button class="nav-item" onclick={toggleTheme}>
					<Icon
						icon={isDark
							? "material-symbols:wb-sunny-outline-rounded"
							: "material-symbols:dark-mode-outline-rounded"}
					/>
					<span>{i18n(I18nKey.adminToggleTheme)}</span>
				</button>
				<button class="nav-item is-danger" onclick={handleLogout}>
					<Icon icon="material-symbols:arrow-back" />
					<span>{i18n(I18nKey.adminLogout)}</span>
				</button>
			</div>
		</aside>
		{/if}

		<!-- 主内容区 -->
		<div class="admin-main">

			{#if !immersiveWorkspace}
			<div class="card-base mobile-topbar">
				<button
					class="menu-toggle"
					onclick={openSidebar}
					aria-label="打开菜单"
					aria-expanded={isSidebarOpen}
					aria-controls="admin-sidebar"
				>
					<Icon icon="material-symbols:menu-rounded" style="font-size: 24px" />
				</button>
				<div class="topbar-heading">
					<h1 class="topbar-title">{topbarTitle}</h1>
					{#if pageIntro.value}
						<!-- 页面说明收进问号，与标题并排（不占正文区） -->
						<div class="topbar-help" bind:this={introWrap}>
							<button
								class="topbar-help-btn"
								aria-label={i18n(I18nKey.statusViewDetail)}
								aria-expanded={introOpen}
								onclick={() => (introOpen = !introOpen)}
							>
								<Icon icon="material-symbols:help-outline" style="font-size: 20px" />
							</button>
						</div>
					{/if}
				</div>
				{#if introOpen}
					<!-- 气泡挂在顶栏上、左缘对齐：不再相对按钮定位，避免长文本
					     在窄屏上左右越界 -->
					<div class="topbar-help-bubble">{pageIntro.value}</div>
				{/if}
			</div>
			{/if}

			{#if activePage === "posts" && viewMode === "list" && !immersiveWorkspace}
				<button
					class="posts-fab"
					onclick={goCreatePost}
					aria-label={i18n(I18nKey.adminNewPost)}
					title={i18n(I18nKey.adminNewPost)}
				>
					<Icon icon="material-symbols:add" style="font-size: 24px" />
				</button>
			{/if}

			{#if storageDegraded}
				<div class="storage-degraded" role="status">
					<Icon icon="material-symbols:cloud-off" />
					<span>存储服务暂时不可用，当前为降级模式：后台仍可操作，但「踢下线」等会话管理功能会延迟生效。</span>
				</div>
			{/if}

			<div
			class="admin-content {viewAnimClass}"
			class:content-wide={activePage === "posts" && viewMode !== "list"}
			class:content-fixed={activePage === "settings" ||
				activePage === "env" ||
				activePage === "history" ||
				activePage === "sync" ||
				activePage === "links" ||
				activePage === "gallery" ||
				activePage === "apps" ||
				activePage === "announcement" ||
				activePage === "categories-and-tags"}
			style={`--editor-max-page-width: ${editorMaxPageWidth}`}
		>
				{#if contentLocked}
					<!-- 只读态需要说清「为什么点不动」，提示留在 inert 层之外 -->
					<div class="edit-lock-note" role="status">
						<Icon icon="material-symbols:lock-outline" />
						<span>{lockCause === "tab"
							? i18n(I18nKey.adminTabLockedReadonly)
							: i18n(I18nKey.adminEditLocked)}</span>
					</div>
				{/if}
				<!-- 只读锁定层：display: contents 不产生盒子，页面布局与直接放在 .admin-content
				     里一致；inert 不能挂在 .admin-content 上——它同时是滚动容器，被 inert
				     之后滚轮与焦点都拿不到它，整页就滚不动了。 -->
				<div class="content-lock" inert={contentLocked}>
				{#if activePage === "sync" && route.page === "sync"}
					<SyncPage
						slug={route.slug}
						onOpen={(s) => navigate(`${DASHBOARD_PATH}sync/${s}/`)}
						onBack={() => navigate(`${DASHBOARD_PATH}posts/`)}
					/>
				{:else if activePage === "history" && route.page === "history"}
					<!-- 注入 SPA 导航：历史页返回/恢复后跳编辑器必须走前端路由，
					     用 location.href 会整页重载外壳，比列表页进编辑器慢一个量级。
					     注意必须是绝对路径（带 DASHBOARD_PATH）——navigate() 内部直接把它
					     交给 history.pushState，相对路径会基于当前 URL 解析，得到
					     /admin/posts/edit/x/history/posts/edit/x/ 这种错乱地址，
					     applyRoute 解析不到就只剩一次「闪一下」。 -->
					<PostHistoryPage
						slug={route.slug}
						revisionId={route.revisionId}
						filePath={posts.find((p) => p.slug === route.slug)?.filePath ?? ""}
						onLeave={() => navigate(`${DASHBOARD_PATH}posts/edit/${route.slug}/`)}
					/>
				{:else if activePage === "links"}
					<LinksPage />
				{:else if activePage === "media"}
					<MediaLibrary onToast={showToast} />
				{:else if activePage === "gallery" || activePage === "apps" || activePage === "announcement"}
					<!-- 这三项从设置页提到侧栏，但编辑形态没变：仍是同一套配置表单。
					     交给设置工作区（不传 nav，即不带左侧配置项导航），
					     这样它们有独立地址、独立侧栏入口，编辑与保存体验和设置页完全一致。 -->
					{@const movedKey =
						activePage === "gallery"
							? "gallery"
							: activePage === "apps"
								? "app"
								: "announcement"}
					{@const movedItem = getConfigItem(movedKey)}
					{#if movedItem}
						<SettingsWorkspace
							title={i18n(getConfigLabelKey(movedKey))}
							intro={i18n(getConfigDescKey(movedKey))}
							editor={{
								item: movedItem,
								data: settingsData,
								error: settingsError,
								isLoading: settingsLoading,
								hints: settingsHints,
								dirtyPaths: settingsDirtyPaths,
								flashPath: settingsFlashKey,
								baseline: settingsBaselineObject,
								onUpdate: (v) => (settingsData = v),
								onRetry: () => loadSettings(movedKey),
							}}
							savebar={{
								dirty: settingsDirty,
								count: settingsDiffRows.length,
								saving: settingsSaving,
								loading: settingsLoading,
								saveLabel: settingsSaveLabel,
								runtime: settingsRuntime,
								onReload: () => loadSettings(movedKey),
								onDiscard: discardSettings,
								onSave: saveSettings,
								rows: settingsDiffRows,
								listId: "settings-dirty-list",
								open: settingsDirtyListOpen,
								onToggleList: () => (settingsDirtyListOpen = !settingsDirtyListOpen),
								onJump: scrollToSettingsField,
							}}
						/>
					{/if}
				{:else if activePage === "dashboard"}
					{@render dashboardHome()}
				{:else if activePage === "posts"}
					{#if viewMode === "list"}
						<!-- 列表页自带页头（标题 + 状态轨 + 搜索 + 操作同一条基线），
						     不再套 AdminPage 的「标题区 + 内容区」两段式外壳 -->
						<div class="card-base posts-shell">
							<PostList
								posts={posts}
								isLoading={isLoading}
								error={error}
								onEdit={handleEditPost}
								onRefresh={loadPosts}
								onCreate={goCreatePost}
								onSync={handleSync}
								onExport={exportPosts}
								contentSource={contentSource}
								onDownload={downloadPost}
									importExportBusy={importExportBusy}
								onOpenDiff={(slug) => navigate(`${DASHBOARD_PATH}sync/${slug}/`)}
								onOpenSync={() => navigate(`${DASHBOARD_PATH}sync/`)}
								lang={siteConfig.lang ?? "en"}
								{isSyncing}
							/>
						</div>
					{:else if viewMode === "edit" && editingPost}
						<PostEditor
							post={editingPost}
							mode="edit"
							editorMaxPageWidth={editorMaxPageWidth}
							titleFallback={siteConfig.post?.titleFallback ?? {}}
							onSave={handleSaveSuccess}
							onCancel={handleCancelEdit}
							onNotify={(msg, type) => showToast(msg, type)}
							onDelete={(trigger) => {
								if (editingPost) handleDeleteClick(editingPost, trigger);
							}}
							onError={(msg) => showToast(msg, "error", 10000)}
						/>
					{:else if viewMode === "create"}
						<PostEditor
							post={null}
							mode="create"
							editorMaxPageWidth={editorMaxPageWidth}
							titleFallback={siteConfig.post?.titleFallback ?? {}}
							onSave={handleSaveSuccess}
							onCancel={handleCancelEdit}
							onNotify={(msg, type) => showToast(msg, type)}
							onError={(msg) => showToast(msg, "error", 10000)}
							onImport={importPosts}
						/>
					{/if}
				{:else if activePage === "settings"}
					<!-- 设置详情页：页头 + 配置项 rail + 编辑区 + 保存栏由设置工作区统一提供，
					     与提到侧栏的三个配置页共用同一套内部结构 -->
					{#if settingsSection && getConfigItem(settingsSection)}
						<SettingsWorkspace
							title={i18n(getConfigLabelKey(settingsSection))}
							intro={i18n(getConfigDescKey(settingsSection))}
							remote={settingsRemote}
							onJumpToField={scrollToSettingsField}
							nav={{
								groups: settingsGroups,
								tabs: settingsTabs,
								active: settingsTab ?? "",
								activeGroup,
								tabStop: railTabStopId,
								icons: settingsTabIcons,
								query: railQuery,
								onQuery: (q) => (railQuery = q),
								onSelect: goSettingsTab,
								onKeydown: onRailKeydown,
							}}
							editor={{
								item: getConfigItem(settingsSection)!,
								data: settingsData,
								error: settingsError,
								isLoading: settingsLoading,
								hints: settingsHints,
								dirtyPaths: settingsDirtyPaths,
								flashPath: settingsFlashKey,
								baseline: settingsBaselineObject,
								onUpdate: (v) => (settingsData = v),
								onRetry: () => settingsKey && loadSettings(settingsKey),
							}}
							savebar={{
								dirty: settingsDirty,
								count: settingsDiffRows.length,
								saving: settingsSaving,
								loading: settingsLoading,
								saveLabel: settingsSaveLabel,
								runtime: settingsRuntime,
								onReload: () => settingsKey && loadSettings(settingsKey),
								onDiscard: discardSettings,
								onSave: saveSettings,
								rows: settingsDiffRows,
								listId: "settings-dirty-list",
								open: settingsDirtyListOpen,
								onToggleList: () => (settingsDirtyListOpen = !settingsDirtyListOpen),
								onJump: scrollToSettingsField,
							}}
						/>
					{:else}
						{@render placeholder(i18n(I18nKey.adminSettings), i18n(I18nKey.configSectionUnknown), "material-symbols:settings")}
					{/if}
				{:else if activePage === "404"}
					{@render adminNotFound()}
				{:else if activePage === "categories-and-tags"}
					<AdminPage
						title={i18n(I18nKey.adminCategoriesAndTags)}
						intro={i18n(I18nKey.adminCategoriesIntro)}
					>
						<TaxonomyManager
							kind="category"
							onNotify={(msg, type) => showToast(msg, type, type === "error" ? 10000 : undefined)}
						/>
					</AdminPage>
{:else if activePage === "sessions"}
				<AdminPage
					title={i18n(I18nKey.adminSessions)}
					intro={i18n(I18nKey.adminSessionsDesc)}
				>
					<SessionManager onNotify={(msg, type) => showToast(msg, type, type === "error" ? 10000 : undefined)} />
				</AdminPage>
			{:else if activePage === "env"}
				<AdminPage
					title={i18n(I18nKey.adminEnvVars)}
					intro={i18n(I18nKey.adminEnvVarsIntro)}
				>
				{#if import.meta.env.PROD}
					<section class="secrets-guide">
						<div class="guide-head">
							<Icon icon="material-symbols:shield-lock" class="guide-icon" />
							<div>
								<h2>{i18n(I18nKey.adminSecretsLocalOnlyTitle)}</h2>
								<p>{i18n(I18nKey.adminSecretsLocalOnlyDesc)}</p>
							</div>
						</div>
						<h3 class="guide-subtitle">{i18n(I18nKey.adminSecretsGuideTitle)}</h3>
						<div class="guide-steps">
							<div class="guide-step">
								<span class="step-num">1</span>
								<p>{i18n(I18nKey.adminSecretsGuideStep1)}</p>
							</div>
							<div class="guide-step">
								<span class="step-num">2</span>
								<p>{i18n(I18nKey.adminSecretsGuideStep2)}</p>
							</div>
							<div class="guide-step">
								<span class="step-num">3</span>
								<p>{i18n(I18nKey.adminSecretsGuideStep3)}</p>
							</div>
						</div>
						<div class="guide-tip">
							<Icon icon="material-symbols:terminal-rounded" />
							<span>{i18n(I18nKey.adminSecretsLocalOnlyTip)}</span>
						</div>
					</section>
				{:else}
					<SecretManager
						onNotify={(message, type, duration) =>
							showToast(message, type, duration)}
						onStateChange={(s) => (secretSaveState = s)}
					/>
				{/if}
				{#snippet footer()}
					{#if secretSaveState?.writable}
						{@const saveState = secretSaveState}
						<!-- 与环境变量页共用同一个保存栏：未保存计数、逐行 diff、放弃与保存
						     只有一份实现，改一处不会漏掉另一处 -->
						<ConfigSaveBar
							dirty={saveState.changedCount > 0}
							count={saveState.changedCount}
							saving={saveState.saving}
							loading={saveState.loading}
							saveLabel={saveState.saving
								? i18n(I18nKey.secretsSaving)
								: i18n(I18nKey.secretsSave)}
							onDiscard={saveState.discard}
							onSave={saveState.save}
							rows={saveState.diffRows}
							listId="dirty-list"
							open={dirtyListOpen}
							onToggleList={() => (dirtyListOpen = !dirtyListOpen)}
							onJump={saveState.scrollToField}
						/>
					{/if}
				{/snippet}
				</AdminPage>
			{/if}
			</div>
			</div>
		</div>
	</div>

	<!-- 常驻挂载、用 open 开关：整个组件卸载时，被 portal 到 body 的弹窗节点
	     不会被移除，会留下一个点不动的幽灵遮罩。 -->
	<DeleteConfirmModal
		open={showDeleteModal && deletingPost !== null}
		title={deletingPost?.title ?? ""}
		onConfirm={handleConfirmDelete}
		onCancel={() => {
			restoreDeleteFocus(true);
			showDeleteModal = false;
			deletingPost = null;
		}}
	/>

	<!-- 提示条队列：同类合并、异类并列。
	     轻提示画在上方正中、通知画在右上角，但两者共用同一个容器——
	     位置由各自的 .is-toast / .is-notice 决定，容器只负责纵向堆叠。 -->

{#snippet toastItem(item: ToastItem)}
	<div
		class={`toast ${item.type}`}
		class:is-toast={item.kind === "toast"}
		class:is-notice={item.kind === "notice"}
		role="status"
		onmouseenter={item.kind === "notice" ? () => pauseToast(item.id) : undefined}
		onmouseleave={item.kind === "notice" ? () => resumeToast(item.id) : undefined}
		onmousedown={item.kind === "notice" ? () => pauseToastOnPress(item.id) : undefined}
		ontouchstart={item.kind === "notice" ? () => pauseToastOnPress(item.id) : undefined}
	>
		<div class="toast-row">
			<div class="toast-main">
				<span class="toast-icon" aria-hidden="true">
					<Icon
						icon={item.type === "success" ? "material-symbols:check" : "material-symbols:error-outline"}
						size="md"
					/>
				</span>
				<span class="toast-message">{item.message}</span>
			</div>
			{#if item.undo}
				<button class="toast-undo" onclick={() => runToastUndo(item.id)}>
					{item.undo.label}
				</button>
			{/if}
			<!-- 轻提示不给关闭钮：它 2.4s 就走，加个按钮只会让人以为需要处理 -->
			{#if item.kind === "notice"}
				<button class="toast-close" onclick={() => removeToast(item.id)} aria-label="关闭通知">
					<Icon icon="material-symbols:close" size="sm" />
				</button>
			{/if}
		</div>
		{#if item.kind === "notice"}
			<div class="toast-progress" aria-hidden="true">
				{#key item.progressKey}
					<div
						class="toast-progress-bar"
						class:running={!item.paused}
						style:animation-duration={`${item.duration}ms`}
					></div>
				{/key}
			</div>
		{/if}
	</div>
{/snippet}

	<!-- 两组容器各占一处，互不干涉：
	     轻提示在上方正中、通知在右上角。
	     用两个容器而不是一个带 :has() 的容器——两类同时存在时，
	     单容器只能选一个位置，另一种会被挤到错误的地方。 -->
	{#if toasts.some((t) => t.kind === "toast")}
		<div class="toast-stack is-top" use:portalToBody>
			{#each toasts.filter((t) => t.kind === "toast") as item (item.id)}
				{@render toastItem(item)}
			{/each}
		</div>
	{/if}

	{#if toasts.some((t) => t.kind === "notice")}
		<div class="toast-stack is-side" use:portalToBody>
			{#each toasts.filter((t) => t.kind === "notice") as item (item.id)}
				{@render toastItem(item)}
			{/each}
		</div>
	{/if}

	<!-- 页面锁定弹窗：多标签页冲突与本机「编辑页面锁定」共用同一个弹窗，
	     只按原因换文案，按钮仍是原来的「重新加载」。只读锁这一路多一个
	     「坚持查看（只读模式）」放行口：点了弹窗关闭、页面整块只读。 -->
	<ConfirmDialog
		open={lockAskOpen}
		icon="material-symbols:lock"
		title={lockCause === "tab"
			? "正在其他标签页中编辑"
			: i18n(I18nKey.adminEditLockTitle)}
		body={lockCause === "tab"
			? "此页面正在其他标签页中编辑。关闭该标签页后，重新加载此页面即可编辑。"
			: i18n(I18nKey.adminEditLockBody)}
		confirmText={i18n(I18nKey.adminEditLockView)}
		onConfirm={() => (lockAcknowledgedRoute = lockRouteKey)}
		cancelText="重新加载"
		onCancel={() => window.location.reload()}
	/>

	{#if navLoading}
		<div class="nav-progress" role="progressbar" aria-label="加载中"></div>
	{/if}

	<OnboardingTour
		open={tourOpen}
		onClose={() => (tourOpen = false)}
		onNavigate={(page) => {
			if (page === "secrets") goEnv();
			else if (page === "posts") goPostList();
			else goSettings();
		}}
	/>
{/if}

<!-- 站内切换页面时的未保存确认（对应参考项目 useBlocker 的 resolver 弹窗） -->
<!-- 同步面板：仪表盘快捷操作与列表页的「同步文章」共用同一个面板，
     点开只做只读检查，真正执行要再点面板里的按钮 -->

{#if authExpiredOpen}
	<div
		class="modal-overlay ui-modal-overlay"
		role="dialog"
		use:portalToBody
		aria-modal="true"
		aria-label={i18n(I18nKey.authExpiredTitle)}
		tabindex="-1"
		onkeydown={(e) => {
			if (e.key === "Enter") relogin();
		}}
	>
		<div class="modal-card card-base">
			<div class="modal-head">
				<h3 class="ui-modal-title">
					<span>{i18n(I18nKey.authExpiredTitle)}</span>
				</h3>
			</div>
			<p class="modal-desc">{i18n(I18nKey.authExpiredDesc)}</p>
			<div class="modal-actions ui-modal-footer">
				<button class="ui-btn ui-btn-primary" type="button" onclick={relogin}>
					{i18n(I18nKey.authExpiredRelogin)}
				</button>
			</div>
		</div>
	</div>
{/if}

{#if leaveConfirmOpen}
	<div
		class="modal-overlay ui-modal-overlay"
		role="dialog"
		use:portalToBody
		aria-modal="true"
		aria-label={i18n(I18nKey.secretsLeaveTitle)}
		tabindex="-1"
		onclick={(e) => {
			if (e.target === e.currentTarget) leaveConfirmOpen = false;
		}}
		onkeydown={(e) => {
			if (e.key === "Escape") leaveConfirmOpen = false;
		}}
	>
		<div class="modal-card card-base">
			<div class="modal-head">
				<h3 class="ui-modal-title">
					<span>{i18n(I18nKey.secretsLeaveTitle)}</span>
				</h3>
			</div>
			<p class="modal-desc">
				{#if leaveReason === "settings"}
					{i18n(I18nKey.settingsLeaveDesc)}
				{:else}
					{i18n(I18nKey.secretsLeaveDesc).replace(
						"{count}",
						String(secretSaveState?.changedCount ?? 0),
					)}
				{/if}
			</p>
			<div class="modal-actions ui-modal-footer">
				<button
					class="ui-btn ui-btn-primary"
					type="button"
					onclick={() => (leaveConfirmOpen = false)}
				>
					{i18n(I18nKey.secretsLeaveStay)}
				</button>
				<button
					class="ui-btn ui-btn-soft"
					type="button"
					onclick={confirmLeave}
				>
					{i18n(I18nKey.secretsLeaveConfirm)}
				</button>
			</div>
		</div>
	</div>
{/if}

<!-- 退出登录二次确认：退出会清掉服务端会话 Cookie，误触代价是重新登录一次，
     所以加一层确认。复用与「未保存确认」相同的 modal 结构。 -->

<!-- 退出登录二次确认：退出会清掉服务端会话 Cookie，误触代价是重新登录一次，
     所以加一层确认。复用与「未保存确认」相同的 modal 结构。 -->
<ConfirmDialog
	open={logoutConfirmOpen}
	title={i18n(I18nKey.adminLogout)}
	body={i18n(I18nKey.adminLogoutConfirmMessage)}
	confirmText={i18n(I18nKey.taxonomyConfirm)}
	cancelText={i18n(I18nKey.taxonomyCancel)}
	tone="danger"
	onConfirm={performLogout}
	onCancel={() => (logoutConfirmOpen = false)}
/>

<style>
	/* ── 出站转场遮罩（后台 → 前台）──
	   与进入后台时的下拉遮罩对称：这一层从下方升起盖住后台，然后才开始导航。
	   视觉沿用入口遮罩的夜色底 + 坐标格，只是方向相反，让来回两个方向成为一对。
	   这是运行时创建的一次性节点，用 :global 让它脱离组件作用域。 */
	:global(.admin-exit-veil) {
		position: fixed;
		inset: 0;
		z-index: 15000;
		background: #0e0b16;
		/* 初始位置在视口下方 */
		transform: translateY(101%);
		transition: transform var(--exit-duration, 220ms) cubic-bezier(0.76, 0, 0.24, 1);
		will-change: transform;
		pointer-events: none;
	}

	:global(.admin-exit-veil[data-effect="fade"]) {
		transform: none;
		opacity: 0;
		transition: opacity var(--exit-duration, 220ms) ease-out;
	}

	:global(.admin-exit-veil[data-effect="slide"]) {
		transform: translateY(101%);
	}

	:global(.admin-exit-veil[data-effect="zoom"]) {
		transform: none;
		opacity: 0;
		transition: opacity var(--exit-duration, 220ms) ease-out;
	}

	:global(.admin-exit-veil.is-covering) {
		transform: translateY(0);
		opacity: 1;
	}

	/* 后台统一视口高度：给 zoom 容器内部的卡片用。
	   .admin-content 带 zoom，其子元素的高度会被放大，
	   所以这里预先除以 zoom，让卡片渲染后正好等于 (100vh - 3rem)。 */
	.admin-layout {
		/* 基准缩放 1：与参考项目保持一致。参考的 --taxonomy-unit 是
		   clamp(1px, 0.07vw, 1.5px)，在 1080 视口下正好取到 1px，且全程没有额外 zoom；
		   之前这里压到 0.85 会让圆角、行高、间距一并缩掉 15%，视觉上明显更"紧"。
		   只在超宽视口分档放大，且每档的放大幅度都小于视口增幅，保证缩放单调：
		   1500→1900 视口 +27% 对 zoom +9.5%；1900→2400 +26% 对 +13%。 */
		--admin-zoom: 1;
		/* 默认（悬浮卡片布局）：容器四周留 1.5rem（见 admin/*.astro 的
		   .admin-container），高度为视口减去上下内距。 */
		--admin-viewport-h: calc((100vh - 3rem) / var(--admin-zoom));
		display: flex;
		align-items: stretch;
		gap: 1.25rem;
		/* 必须同时给 height 与 min-height：只给 min-height 时子项会把它
		   继续撑高（仪表板实测比侧栏高 59px）。height 才是硬约束，
		   子项超出的部分由各自的 overflow 处理。 */
		height: calc(100vh - 3rem);
		min-height: 0;
	}

	/* 紧贴模式：容器零内距，高度取整视口；侧栏贴左缘，内容区的画布空隙
	   改由 .admin-main 自身的 margin 提供（见下方 flush 覆盖块）。 */
	.admin-layout[data-sidebar-flush="on"] {
		--admin-viewport-h: calc(100vh / var(--admin-zoom));
		gap: 1.25rem;
		height: 100vh;
	}

	/* ── 左侧导航栏 ──
	   卡片层级由「背景 + 毛玻璃」表达，不再用实线边框勾勒轮廓；
	   透明边框仅用于占位，保证盒模型与图标列坐标和此前逐像素一致。 */
	.admin-sidebar {
		/* 整页改为文档层滚动后，侧栏用 sticky 常驻视口，
		   高度取视口高（内容超出时自身内部滚动）。 */
		position: sticky;
		/* 默认（悬浮卡片布局）：与容器 1.5rem 内距对齐，四周大圆角。 */
		top: 1.5rem;
		align-self: flex-start;
		/* 展开态宽度分档：≥1280 用 20rem(320px)，对齐参考项目 .admin-sidebar 的
		   max-width: 20rem；更窄的视口保持 16rem(256px)——实测 1080 视口下 320px
		   会把文章列表的「状态/操作」列挤到换行。折叠态 5.75rem(92px) 两边一致。 */
		width: 16rem;
		flex-shrink: 0;
		/* 高度必须由 flex 容器分配，不能自己算。
		   早先写死 height: var(--admin-viewport-h) 并配 align-self: flex-start，
		   侧栏高度来自「视口高 ÷ zoom」，而右侧 .admin-main 是 flex:1 撑满容器——
		   两个基准不同，浏览器缩放后必然错位（侧栏比内容区高或矮）。
		   改回 align-self: stretch（flex 默认），两者都从同一行高的父容器取高，
		   再加 min-height:0 让内部滚动正常。 */
		align-self: stretch;
		height: auto;
		min-height: 0;
		overflow: visible;
		display: flex;
		flex-direction: column;
		/* 侧栏底色：以 card-bg 为基准混入 page-bg（两种模式下 page-bg 都比
		   card-bg 暗），得到稳定「卡片色压暗一档」的结果，明暗两态都落在
		   page-bg 与 card-bg 之间。
		   反例：曾混入 --deep-text，但它在暗色下是亮色(0.95)，会把侧栏抬得
		   比内容区还亮，整条配色梯度倒置。 */
		background: var(--admin-sidebar-bg);
		-webkit-backdrop-filter: blur(12px);
		backdrop-filter: blur(12px);
		border: 1px solid transparent;
		border-radius: var(--radius-large);
		/* 左右 0.75rem 是折叠态「图标列」的一部分，展开/折叠必须保持一致 */
		padding: 1rem 0.75rem;
		gap: 0.5rem;
		box-shadow: var(--shadow-card);
		/* 展开/收起过渡：与文字淡出共用同一条缓动曲线，避免两段动画节奏不一致 */
		transition:
			width 0.34s cubic-bezier(0.22, 1, 0.36, 1),
			padding 0.34s cubic-bezier(0.22, 1, 0.36, 1);
	}

	/* 紧贴模式：贴屏幕的左/上/下三缘，四角全部直角（左右都不要圆角）；
	   内容区一侧的视觉衔接由 1.25rem 的 layout gap + 阴影承担。 */
	.admin-layout[data-sidebar-flush="on"] .admin-sidebar {
		top: 0;
		height: 100vh;
		border-radius: 0;
	}

	/* 紧贴模式的内容区保持「画布」观感：侧栏之外的上/右/下留 1.5rem 空隙，
	   左侧与侧栏的间距由 layout gap 提供。 */
	.admin-layout[data-sidebar-flush="on"] .admin-main {
		margin: 1.5rem 1.5rem 1.5rem 0;
	}

	/* 品牌区：与前台导航栏 Logo 一致——无 flex gap（图片自带 mb-1 mr-2），
		   悬停出现 btn-plain 背景，标题 text-md/bold/导航栏字体 */
	.sidebar-brand {
		display: flex;
		align-items: center;
		/* 与 .nav-item 同构：左 1.375rem + 图标 24px + gap 1.375rem，
		   图标中心与导航图标列（46px）、文字左缘与导航文字完全水平对齐 */
		gap: 1.375rem;
		padding: 0.6875rem 0.75rem 0.6875rem 1.375rem;
		margin-bottom: 0.75rem;
		border-radius: var(--radius-xl);
		transition: background 0.15s;
		color: var(--deep-text);
	}

	.sidebar-brand:hover {
		background: color-mix(in oklab, var(--primary) 8%, transparent);
	}

	/* 前台 navbar 的 followTheme=true 时 Logo 与标题跟随主题色 */
	.sidebar-brand.brand-follow-theme {
		color: var(--primary);
	}

	/* 前台 Navbar <Picture>：h-7 w-7 mb-1 mr-2 object-contain */
	.brand-logo {
		width: 1.5rem;
		height: 1.5rem;
		object-fit: contain;
		flex-shrink: 0;
	}

	/* 图标型 Logo：24px 与 .brand-logo 一致，列位置与导航图标对齐 */
	.brand-home {
		font-size: 1.5rem;
		flex-shrink: 0;
		/* 颜色继承 brand（深色或主题色），不再是固定的主题色 */
	}

	.brand-title {
		min-width: 0;
		max-width: 100%;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		/* 后台品牌字号 0.875rem（与参考项目 admin-sidebar-brand 一致）：
		   品牌区可用宽度 162px，0.875rem 下 "EverMemory's Blog" 约 140px，
		   留有余量不会截断 */
		font-family: var(--font-navbar-title, inherit);
		font-size: var(--admin-fs-body, 14px);
		font-weight: 600;
		color: inherit;
		line-height: 1.45;
		transition:
			opacity 0.18s ease 0.05s,
			transform 0.24s cubic-bezier(0.22, 1, 0.36, 1),
			max-width 0.24s cubic-bezier(0.22, 1, 0.36, 1);
	}

	/* 折叠/展开按钮：悬垂在侧边栏右上角外侧。
	   改用卡片底色 + 毛玻璃，与侧栏同材质，避免出现一块白底补丁。 */
	.sidebar-collapse {
		position: absolute;
		top: 1rem;
		right: -0.875rem;
		z-index: 5;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 1.75rem;
		height: 1.75rem;
		padding: 0;
		border: 1px solid transparent;
		border-radius: 50%;
		background: color-mix(in oklab, var(--card-bg) 88%, transparent);
		-webkit-backdrop-filter: blur(12px);
		backdrop-filter: blur(12px);
		color: var(--content-meta);
		box-shadow: var(--shadow-sm);
		cursor: pointer;
		transition: color 0.15s, background 0.15s;
	}

	.sidebar-collapse:hover {
		background: color-mix(in oklab, var(--primary) 14%, transparent);
		color: var(--primary);
	}

	.sidebar-collapse:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}

	.sidebar-collapse :global(.inline-icon) {
		font-size: 1.125rem;
	}

	.sidebar-nav {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
		flex: 1;
		min-height: 0;
		/* 侧栏整体不再滚动（折叠按钮需悬垂出界），滚动需求下沉到导航区。
		   overflow-y:auto 会把 overflow-x 一并变成 auto，选中高亮一旦宽出 1px
		   就会被裁成「不完整」的圆角；显式关掉横向溢出并给上下留 2px，
		   滚动到首尾项时圆角也不会贴边被切。 */
		overflow-y: auto;
		overflow-x: hidden;
		padding-block: 2px;
		scrollbar-width: thin;
		scrollbar-color: color-mix(in oklab, var(--deep-text) 25%, transparent) transparent;
	}

	.sidebar-nav::-webkit-scrollbar {
		width: 6px;
	}

	.sidebar-nav::-webkit-scrollbar-thumb {
		background: color-mix(in oklab, var(--deep-text) 25%, transparent);
		border-radius: 999px;
	}

	.sidebar-nav::-webkit-scrollbar-track {
		background: transparent;
	}

	.nav-group {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}

	.nav-item {
		width: 100%;
		display: flex;
		align-items: center;
		/* 不许被压缩：.sidebar-nav 是 flex 列容器，子项默认 flex-shrink:1，
		   浏览器缩放加大（或视口变矮）时可用高度不足，浏览器会把每一项
		   压扁、行高挤在一起，选项彼此贴住。
		   设为 0 后每项保持自身高度，装不下就交给 .sidebar-nav 滚动——
		   这才是「高度不被挤压」的正解，而不是只给容器加滚动条。 */
		flex-shrink: 0;
		/* 22px：参考项目用 --sidebar-icon-column: 4.25rem(68px) 的网格列，
		   24px 图标居中后右缘到文字正好 22px。之前 10px 明显偏挤。 */
		gap: 1.375rem;
		/* 左内边距固定为页面坐标里的图标列中心：12(侧栏) + 22 + 12 = 46px，
		   与折叠态 92px 的中线一致，因此宽度动画时图标不会横向移动。
		   上下 0.6875rem：图标 24px + 22px = 46px 行高，与参考项目 2.875rem 对齐 */
		padding: 0.6875rem 0.75rem 0.6875rem 1.375rem;
		border: none;
		background: transparent;
		/* 78% 不透明度的主文字色，对齐参考项目 .admin-sidebar-item 的 --fuwari-fg-75。
		   之前直接用 --deep-text（暗色下 oklch 0.95 的近白），深底上对比过强、发刺。
		   用 color-mix 而非 rgba 字面量，明暗两种模式都跟随 --deep-text 自动换算。 */
		color: color-mix(in srgb, var(--deep-text) 78%, transparent);
		/* 保持 14px（0.875rem）不放大：一级项还要容纳展开箭头，
		   240px 侧栏内文字可用仅 160px，而俄文「Управление статьями」
		   需 150px、英文「Post Management」需 122px，提到 15px 会溢出换行 */
		font-size: var(--admin-fs-body, 14px);
		font-weight: 500;
		border-radius: var(--radius-xl);
		cursor: pointer;
		font-family: inherit;
		text-align: left;
		line-height: 1.3;
		/* 波纹要裁在圆角内：不加这两条会溢出成方块 */
		position: relative;
		overflow: hidden;
		/* 侧边栏内的链接项（返回首页）去除下划线 */
		text-decoration: none;
		/* 展开/收起过渡：padding 随侧栏宽度平滑变化，文字宽/透明度的过渡见下方 span 规则 */
		transition: background 0.15s, color 0.15s, padding 0.25s ease;
	}

	/* 点击波纹：从指针位置扩散到覆盖整行，透明度渐隐。
	   颜色取 currentColor（hover / 选中会自动变主色），不写死白或黑。 */
	:global(.nav-ripple) {
		position: absolute;
		border-radius: 50%;
		background: color-mix(in oklab, currentColor 26%, transparent);
		transform: scale(0);
		pointer-events: none;
		animation: navRipple 0.48s cubic-bezier(0.2, 0, 0, 1) forwards;
	}

	@keyframes navRipple {
		from {
			transform: scale(0);
			opacity: 1;
		}
		to {
			transform: scale(1);
			opacity: 0;
		}
	}

	/* 导航图标统一 24px（MD3 drawer leading icon 规范值）。
	   Icon 组件默认 text-base（16px）偏小，这里统一由导航项控制尺寸；
	   一二级不再区分图标大小，层级改由颜色（一级 --deep-text、二级
	   --content-meta）与缩进承担，符合 MD3 同层级图标等宽的约定。 */
	.nav-item :global(.inline-icon) {
		font-size: 1.5rem;
	}

	/* 展开/收起箭头保持 16px：它是状态指示器而非导航图标，
	   过大会与主图标争夺注意力，同时挤占文字宽度 */
	.nav-item :global(.nav-arrow) {
		font-size: 1rem;
	}

	/* 导航文字超宽时折行，不做省略号截断（截断会让用户认不出当前所在项）。
	   min-width: 0 解除 flex 子项的 min-content 锁定，文字才能收缩到容器宽度内换行。
	   :not(.nav-arrow) 排除箭头——Icon 组件渲染的也是 span。 */
	.nav-item > span:not(.nav-arrow) {
		min-width: 0;
		max-width: 100%;
		/* 收起动画期间 max-width 从 100% 过渡到 0，若允许换行，文字会在宽度不够时
		   折成两三行然后被裁一半——看起来像被"挤压"。改成单行 + 裁切后，
		   整个动画过程只会看到文字从右侧被依次截断。 */
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		transition:
			opacity 0.18s ease 0.05s,
			transform 0.24s cubic-bezier(0.22, 1, 0.36, 1),
			max-width 0.24s cubic-bezier(0.22, 1, 0.36, 1);
	}

	/* 焦点环画在内侧（offset 取负）：滚动容器必须 overflow 裁切（波纹/高亮都要），
	   外描边会被裁切线切掉左右两边，只剩上下弧，看起来像「框不完整」。
	   -2px 让整个环落在项内部，配合 border-radius 自动成圆角，任何容器都裁不到 */
	.nav-item:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: -2px;
	}

	/* 一级导航项选中：主色调高亮（底色 + 文字都取 --primary 系列） */

	.nav-item.active {
		background: color-mix(in oklab, var(--primary) 18%, transparent);
		color: var(--primary);
		font-weight: 600;
	}

	.nav-arrow {
		margin-left: auto;
		flex-shrink: 0;
	}

	/* 悬停/选中统一走 --primary 混色，只改浓度：
	   悬停 8% < 一级选中 18% < 选中悬停 26%，
	   整条梯度单调递增，不会出现「悬停比选中更重」或中性灰与主色混杂。 */
	.nav-item.active:hover {
		background: color-mix(in oklab, var(--primary) 26%, transparent);
	}

	/* 悬停反馈对齐参考 .admin-sidebar-item:hover 的 --fuwari-btn-regular-bg：
	   中性底色，退出登录项也走同一套，不再给单独的红/主色。 */
	.nav-item:hover:not(.active) {
		background: var(--btn-regular-bg);
	}

	/* 退出登录：hover 时整行泛红，和普通导航区分开。选择器带上 .nav-item 前缀压过下面的 .nav-item:hover:not(.active)，否则主题色背景会盖掉这里的红。 */
	.nav-item.is-danger:hover:not(.active) {
		background: color-mix(in srgb, var(--destructive, #d33) 18%, transparent);
		color: var(--destructive, #d33);
	}

	/* 底部管理员信息：纯展示，不可点击、无 hover 与选中态 */
	.sidebar-user {
		display: flex;
		align-items: center;
		/* 14 + 头像 40 + 14 = 68px，与导航项 22 + 图标 24 + 22 同宽，
		   user 文字左缘才能与导航文字左缘对齐 */
		gap: 0.875rem;
		width: 100%;
		/* 左 0.875rem + 头像 20px = 中心 46px，与图标列对齐 */
		padding: 0.625rem 0.75rem 0.625rem 0.875rem;
		border: none;
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: left;
		border-radius: var(--radius-xl);
		margin-bottom: 0.25rem;
	}

	.user-avatar {
		width: 2.5rem;
		height: 2.5rem;
		flex-shrink: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		overflow: hidden;
		/* 圆形裁切但无描边：直接展示头像图片 */
		border-radius: 50%;
	}

	.user-avatar-img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	.user-avatar-fallback {
		font-size: 1.375rem;
		color: var(--content-meta);
	}

	.user-meta {
		display: flex;
		flex-direction: column;
		min-width: 0;
		max-width: 100%;
		transition:
			opacity 0.18s ease 0.05s,
			transform 0.24s cubic-bezier(0.22, 1, 0.36, 1),
			max-width 0.24s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.user-name {
		font-size: var(--admin-fs-body, 14px);
		font-weight: 600;
		color: var(--deep-text);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		line-height: 1.4;
	}

	.user-role {
		font-size: var(--admin-fs-meta, 12px);
		color: var(--content-meta);
		line-height: 1.4;
	}

	.sidebar-footer {
		/* 底部结构线用低对比度内容线，不用容器轮廓色 */
		border-top: 1px solid var(--line-color);
		padding-top: 0.5rem;
		margin-top: 0.5rem;
	}

	/* 桌面端折叠模式：仅图标列 */
	@media (min-width: 1024px) {
		.admin-sidebar.collapsed {
			/* 92px = 图标列 4.25rem + 左右各 0.75rem 内边距，与参考项目一致 */
			width: 5.75rem;
			/* 折叠按钮悬垂在右上角外侧，必须关掉滚动裁切才能显示 */
			overflow: visible;
		}

		/* 注意：折叠时不要改动 nav-item / brand / user 的任何水平内边距或
		   justify-content——它们决定图标的 x 坐标。宽度收缩时保持这些值不变，
		   图标才会像参考项目那样停在原地；文字只做淡出 + 宽度收缩。 */

		/* 文字改为淡出 + 左移 + 宽度收缩，而不是 display:none 瞬切：
		   max-width 负责把占位收掉，opacity/transform 负责观感；
		   三者的过渡时长与侧栏宽度动画对齐。 */
		.admin-sidebar.collapsed .nav-item > span:not(.nav-arrow),
		.admin-sidebar.collapsed .brand-title,
		.admin-sidebar.collapsed .user-meta {
			opacity: 0;
			max-width: 0;
			overflow: hidden;
			white-space: nowrap;
			transform: translateX(-0.375rem);
			pointer-events: none;
		}

		/* 折叠态品牌区/导航项/用户卡片不再覆盖任何 padding：
		   上下留白必须与展开态一致，否则收起时每行高度突变，侧栏内容会抽动。
		   折叠只影响宽度与文字可见性。 */

		.admin-sidebar.collapsed .nav-item :global(.nav-arrow) {
			display: none;
		}

	}

	.sidebar-backdrop {
		display: none;
		/* 转成 <button> 后的浏览器默认样式重置 */
		border: none;
		padding: 0;
		margin: 0;
		font: inherit;
		background: transparent;
	}

	/* ── 主内容区 ── */
	.admin-main {
		flex: 1;
		min-width: 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	/* 移动端 TopBar（对齐参考项目 MobileTopBar：lg:hidden，仅窄屏显示） */
	.mobile-topbar {
		display: none;
		align-items: center;
		gap: 0.75rem;
		padding: 0.75rem 1rem;
		flex-shrink: 0;
		border: none;
		box-shadow: var(--shadow-card);
		/* 问号气泡要盖住下方内容，顶栏需要自成一个层叠上下文 */
		position: relative;
		z-index: 30;
		/* .card-base 默认 overflow:hidden，会把气泡裁掉；顶栏内没有需要裁切的
		   内容（只有一个按钮和图标），放开即可 */
		overflow: visible;
	}

	/* 标题与问号并排成一组：组占满剩余宽度，问号始终紧贴标题右侧，
	   右侧操作按钮另起一组靠右对齐 */
	.topbar-heading {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		flex: 1;
		min-width: 0;
	}

	.topbar-title {
		flex: 0 1 auto;
		min-width: 0;
		margin: 0;
		font-size: var(--admin-fs-item, 17px);
		font-weight: 600;
		color: var(--deep-text);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	/* 说明问号：与标题并排，视觉 28px、命中区 44px（::after 外扩 8px） */
	.topbar-help {
		position: relative;
		flex-shrink: 0;
	}

	.topbar-help-btn {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		padding: 0;
		border: none;
		border-radius: 50%;
		background: transparent;
		color: var(--content-meta);
		cursor: pointer;
		transition: background 0.15s ease, color 0.15s ease;
	}

	.topbar-help-btn::after {
		content: "";
		position: absolute;
		inset: -8px;
		border-radius: 50%;
	}

	.topbar-help-btn:hover {
		background: var(--btn-regular-bg);
		color: var(--deep-text);
	}

	.topbar-help-btn:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}

	/* 气泡：挂在顶栏下沿、左缘对齐，宽度受视口约束，不会左右越界 */
	.topbar-help-bubble {
		position: absolute;
		top: calc(100% - 0.25rem);
		/* 气泡左缘与顶栏内边距对齐：窄屏顶栏用的是 --admin-gutter */
		left: var(--admin-gutter, 16px);
		z-index: 40;
		width: max-content;
		max-width: min(calc(100vw - 4rem), 19rem);
		padding: 0.625rem 0.75rem;
		border-radius: var(--radius-md);
		background: var(--float-panel-bg);
		box-shadow: var(--shadow-lg);
		color: var(--deep-text);
		font-size: var(--admin-fs-meta, 12px);
		font-weight: 400;
		line-height: 1.6;
		white-space: normal;
	}

	/* 顶栏主操作：36px 高，与顶栏 60px 内容高度留出 12px 上下呼吸。
	   图标尺寸用内联 font-size 给（Icon 自带 text-base 字号类，父级传不下去）。 */
	/* 同步入口禁用说明：Meta 档，与说明文字同色阶 */
	.sync-blocked-note {
		margin: 0.5rem 0 0;
		font-size: var(--admin-fs-meta, 12px);
		line-height: 1.6;
		color: var(--content-meta);
		max-width: 42rem;
	}

	/* 文章列表主操作：手机端右下角 FAB（56dp 圆形，避开底部同步栏） */
	.posts-fab {
		display: none;
		position: fixed;
		right: var(--admin-gutter, 16px);
		bottom: calc(60px + env(safe-area-inset-bottom, 0px));
		z-index: 40;
		align-items: center;
		justify-content: center;
		width: 56px;
		height: 56px;
		padding: 0;
		border: none;
		border-radius: 50%;
		background: var(--primary);
		color: var(--primary-foreground, #fff);
		box-shadow: var(--shadow-md);
		cursor: pointer;
		transition: background-color 150ms ease, box-shadow 150ms ease,
			transform 150ms ease;
	}

	.posts-fab:hover {
		background: color-mix(in srgb, var(--primary) 88%, #000);
		box-shadow: var(--shadow-lg);
	}

	.posts-fab:active {
		transform: scale(0.96);
	}

	.posts-fab:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}

	:global(.dark) .posts-fab {
		color: rgb(0 0 0 / 0.75);
	}

	/* 汉堡按钮：无底色、无描边的纯图标按钮（MD3 icon button），
	   只在悬停/聚焦时给一层极淡的 state layer。
	   图标尺寸由 <Icon> 的 style 直接给（28px）——Icon 内部自带 text-base
	   字号类，父级 font-size 传不下去，只能内联覆盖。 */
	.menu-toggle {
		display: none;
		width: 2.5rem;
		height: 2.5rem;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		border: none;
		border-radius: 50%;
		background: transparent;
		color: var(--deep-text);
		line-height: 1;
		cursor: pointer;
		transition: background 0.15s;
	}

	.menu-toggle:hover {
		background: var(--btn-plain-bg-hover);
	}

	.menu-toggle:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: -2px;
	}

	/* 文章列表页外壳：卡片 + 限高，页头与滚动都由 PostList 自己管。
	   高度取父容器的 100%（.admin-main 已由 flex 撑满），不再自算视口：
	   自算视口时它和侧栏用的是两套基准，缩放后必然不齐。 */
	.posts-shell {
		display: flex;
		flex-direction: column;
		/* 与设置页同理：窄屏用视口变量，百分比在 flex 分配链路里不可靠 */
		height: var(--admin-viewport-h, calc(100vh - 3rem));
		min-height: 0;
		overflow: hidden;
		padding: 0;
	}

	.search-box {
		/* 与后台输入框共用软底 + 细描边（WCAG 1.4.11 边界 ≥3:1）；宽度固定，不做前台搜索栏的拉伸动画 */
		background: var(--admin-input-bg);
		border-color: var(--admin-input-border);
		width: 100%;
		max-width: 260px;
	}

	.search-box:hover {
		background: var(--admin-input-bg-hover);
	}

	.search-box.focused,
	.search-box:focus-within {
		background: var(--admin-input-bg-focus);
		border-color: var(--primary);
	}

	.search-box:focus-within :global(.ui-search-icon) {
		color: var(--content-meta);
	}

	/* 存储降级与只读锁提示条共用一套：半透明警告底色 + 低对比边框，不抢内容注意力 */
	.storage-degraded,
	.edit-lock-note {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		flex-shrink: 0;
		margin-bottom: 0.75rem;
		padding: 0.625rem 1rem;
		border-radius: var(--radius-large);
		background: color-mix(in oklab, var(--warning) 10%, transparent);
		color: var(--warning);
		font-size: var(--admin-fs-meta, 12px);
		line-height: 1.5;
	}

	/* ── 未保存确认弹窗 ── */
	/* 蒙层：对齐参考项目 .fuwari-modal::backdrop ——
	   rgb(0 0 0 / 0.25) 黑底 + blur(4px)。
	   此前用 color-mix(--deep-text 45%) 是错的：--deep-text 随主题翻转，
	   暗色下是白色，叠出来成了白蒙层。
	   底色固定用黑（蒙层语义就是压暗），不随主题变。 */
	/* 遮罩基座走 ui-modal-overlay；这里只压低层级，让登录过期/离开确认低于 picker（12000） */
	.modal-overlay {
		z-index: 9999;
	}

	.modal-card {
		width: 100%;
		max-width: 440px;
		padding: 1.5rem;
		background: var(--float-panel-bg);
		box-shadow: var(--shadow-card);
		border-radius: var(--radius-large);
	}

	.modal-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 0.75rem;
	}

	.modal-head h3 {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.modal-desc {
		margin: 0 0 1.25rem;
		font-size: var(--admin-fs-body, 14px);
		line-height: 1.7;
		color: var(--content-meta);
	}

	.modal-actions {
		align-items: center;
		gap: 0.625rem;
	}

	.admin-content {
		flex: 1;
		min-width: 0;
		/* 高度由受限的 .admin-layout（height 随紧贴开关取整视口或视口减内距）通过 flex 分配。
		   这里不再写死 calc，避免 zoom 容器内基准不一致。 */
		min-height: 0;
		/* 内容区铺满可用宽度，不再设置 max-width 限制 */
		width: 100%;
		display: flex;
		flex-direction: column;
		/* 与参考项目 --dashboard-unit / --settings-unit 同源的视口自适应，
		   但改为固定分档（见 .admin-layout 的 --admin-zoom）：
		   0.07vw 那种连续计算会与浏览器缩放反向耦合，缩放越小页面反而越大。
		   0.85 解决 1024~1428 窗口里固定 px 显得过大的问题；≥1800 恢复 1，
		   ≥2400 放大到 1.15，让超宽屏不至于过稀。 */
		zoom: var(--admin-zoom);
	}

	/* 分档与 .admin-layout 上的变量定义配套；放这里是因为 zoom 只作用于本元素 */
	/* 展开态宽度分档：与 .admin-sidebar 的 16rem 配套，≥1280 时对齐参考项目的 20rem */
	@media (min-width: 1280px) {
		.admin-sidebar {
			width: 20rem;
		}
	}

	@media (min-width: 1500px) {
		.admin-layout {
			--admin-zoom: 1.05;
		}
	}

	@media (min-width: 1900px) {
		.admin-layout {
			--admin-zoom: 1.15;
		}
	}

	@media (min-width: 2400px) {
		.admin-layout {
			--admin-zoom: 1.3;
		}
	}

	/* 内容区宽度上限：只有「后台单独设置」才存在上限，跟随前台 = 铺满 */
	.admin-layout[data-admin-page-width="on"] .admin-content {
		max-width: var(--admin-content-max);
		margin-inline: auto;
	}

	/* 设置详情页：页面本身不滚动，滚动交给内部 .settings-body */
	.admin-content.content-fixed {
		overflow-y: visible;
	}

	/* 编辑页面锁定的只读层：display: contents 不生成盒子，锁定前后布局完全一致，
	   inert 只作用于页面子树，滚动仍由 .admin-content 承担。 */
	.content-lock {
		display: contents;
	}

	/* ── 仪表板首页 ──
	   在限高的 .admin-content 内自己滚动（flex:1 + min-height:0 + auto），
	   而非把外层撑高。 */
	.dashboard-home {
		display: flex;
		flex-direction: column;
		gap: 1.25rem;
		flex: 1;
		min-height: 0;
		overflow-y: auto;
	}

	/* 欢迎横幅：MD3 primaryContainer 底 + onPrimaryContainer 文字。
	   不使用全色渐变与 glow 光斑——那套高饱和表达与整页的克制色调冲突，
	   且在暗色下会形成大面积高亮块。容器底 + 深色文字对比更稳定，
	   CTA 仍用实心 primary 保持唯一强调项。 */
	.welcome-banner {
		position: relative;
		overflow: hidden;
		background: color-mix(in oklab, var(--primary) 22%, var(--admin-card-surface));
		color: var(--deep-text);
		border-radius: var(--radius-large);
		padding: 1.75rem 2rem;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1.5rem;
	}

	:global(.dark) .welcome-banner {
		background: color-mix(in oklab, var(--primary) 20%, var(--admin-card-surface));
	}

	.welcome-content {
		position: relative;
		z-index: 1;
	}

	.welcome-greeting {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		font-size: var(--admin-fs-body, 14px);
		font-weight: 400;
		color: var(--content-meta);
		margin-bottom: 0.5rem;
	}

	:global(.welcome-icon) {
		font-size: 1.25rem;
	}

	.welcome-content h2 {
		font-size: var(--admin-fs-page, 28px);
		font-weight: 600;
		margin-bottom: 0.375rem;
	}

	.welcome-content p {
		font-size: var(--admin-fs-body, 14px);
		color: var(--content-meta);
	}

	.welcome-actions {
		position: relative;
		z-index: 1;
		flex-shrink: 0;
	}

	.welcome-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.75rem 1.25rem;
		border: none;
		border-radius: var(--radius-2xl);
		font-size: var(--admin-fs-body, 14px);
		font-weight: 600;
		cursor: pointer;
		font-family: inherit;
		transition: background 0.15s;
	}

	/* CTA 用「容器底 + primary 文字」而非「primary 底 + 白字」：
	   --primary 是 oklch(0.70 0.14 275)≈#8696F5，白字压它只有 2.7:1 不可读，
	   而 primary 文字压在近白底上有 3.3:1，够大字号的按钮用。 */
	.welcome-btn.primary {
		background: var(--card-bg);
		color: var(--on-primary-container);
	}

	.welcome-btn.primary:hover {
		background: color-mix(in oklab, var(--primary) 10%, var(--card-bg));
	}

	.welcome-btn.primary:active {
		background: color-mix(in oklab, var(--primary) 28%, var(--card-bg));
	}

	/* 统计卡片 */
	.stats-grid {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 1rem;
	}

	/* ── 统计卡片 ──
	   底色用 --card-bg 而非色调：前台 .card-base 同为纯 card-bg，
	   浅色下 8% 的 primary 混色几乎看不出卡片边界，且与其它栏目不同色显得突兀。
	   主题色改由 hover state layer 和装饰图标体现。 */
	.stat-card {
		position: relative;
		overflow: hidden;
		min-width: 0;
		padding: 1.25rem 1.25rem 1.75rem;
		border-radius: var(--radius-large);
		background: var(--admin-card-surface);
		transition: background 0.15s;
	}

	/* state layer：悬浮时才浮出淡色调 */
	.stat-card:hover {
		background: color-mix(in oklab, var(--primary) 8%, var(--admin-card-surface));
	}

	.stat-title {
		position: relative;
		z-index: 1;
		font-size: var(--admin-fs-item, 17px);
		font-weight: 600;
		line-height: 1.3;
		color: var(--deep-text);
	}

	.stat-subtitle {
		position: relative;
		z-index: 1;
		margin-top: 0.375rem;
		font-size: var(--admin-fs-body, 14px);
		font-weight: 400;
		line-height: 1.3;
		color: var(--content-meta);
	}

	/* 装饰图标：右下角、低透明度，悬浮时增强。
	   Icon 为子组件，其根元素需 :global 才能命中本组件 scoped 样式 */
	:global(.stat-deco-icon) {
		position: absolute;
		right: 0.75rem;
		bottom: 0.5rem;
		line-height: 1;
		color: var(--primary);
		opacity: 0.32;
		pointer-events: none;
		transition: opacity 0.15s;
	}

	.stat-card:hover :global(.stat-deco-icon) {
		opacity: 0.5;
	}

	/* Dashboard 两栏布局 */
	.dashboard-grid {
		display: grid;
		grid-template-columns: 1.4fr 0.6fr;
		gap: 1rem;
	}

	/* 不做两列等高：右侧系统状态展开分段明细后高度会变化，
	   若左列 flex 撑满就跟着一同拉长，在文章列表下方留下大片空白。
	   各栏按自身内容自然高度排布即可。 */
	.dashboard-main-col,
	.dashboard-side-col {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	/* 通用 dashboard 卡片 */
	.dashboard-section {
		padding: 1.25rem;
	}

	.section-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 1rem;
	}

	.section-header h2 {
		font-size: var(--admin-fs-item, 17px);
		font-weight: 600;
		color: var(--deep-text);
	}

	.section-link {
		font-size: var(--admin-fs-meta, 12px);
		font-weight: 500;
		/* --primary 是 oklch(0.70 0.14 275)≈#8696F5，压白底仅 2.7:1。
		   前台同类文字链接用 --btn-content（同色相深色版），此处对齐。 */
		color: var(--btn-content);
		background: transparent;
		border: none;
		cursor: pointer;
		padding: 0.25rem 0.5rem;
		border-radius: var(--radius-md);
		transition: background 0.15s;
		font-family: inherit;
	}

	.section-link:hover {
		background: color-mix(in oklab, var(--primary) 8%, transparent);
	}

	/* 快捷操作：现位于右侧窄栏，故 padding 与标题跟 dashboard-section 对齐 */
	.quick-actions {
		padding: 1.25rem;
	}

	.quick-actions h2 {
		font-size: var(--admin-fs-item, 17px);
		font-weight: 600;
		color: var(--deep-text);
		margin-bottom: 1rem;
	}

	.actions-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.75rem;
	}

	/* 快捷操作 = 放大的前台 .btn-regular：单一中性底色，颜色只留给图标和文字。
	   原先四张卡各有底色（中性 / primary 10% / 三种 tone 彩底），
	   在浅色下形成四块彩色区，抢走了整页的注意力层级。 */
	.action-card {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.625rem;
		padding: 1.125rem 0.75rem;
		border-radius: var(--radius-2xl);
		background: var(--admin-panel-surface);
		/* 前台 --btn-content(0.55) 压这个底只有 4.3:1，13px 需 4.5；
		   改用同用途且已压深的 --title-active(0.52)，4.89:1。 */
		color: var(--title-active);
		font-size: var(--admin-fs-meta, 12px);
		font-weight: 400;
		font-family: inherit;
		cursor: pointer;
		transition: background 0.15s;
	}

	/* state layer 三档直接复用前台的 btn-regular 三档 token */
	.action-card:hover:not(:disabled) {
		background: var(--admin-panel-surface-hover);
	}

	.action-card:active:not(:disabled) {
		background: var(--admin-panel-surface-active);
	}

	.action-card:disabled {
		opacity: 0.6;
		cursor: not-allowed;
	}

	/* 四个图标各取莫奈「睡莲池」色板一色，底色与文字保持中性。
	   前台没有「强调卡片」这类概念，故不做主次区分，仅以色相标识功能。 */
	.action-card.tone-sky {
		--tone: var(--monet-sky);
	}

	.action-card.tone-lily {
		--tone: var(--monet-lily);
	}

	.action-card.tone-pond {
		--tone: var(--monet-pond);
	}

	.action-card.tone-wheat {
		--tone: var(--monet-wheat);
	}

	.action-card.tinted :global(.action-icon) {
		color: var(--tone);
		opacity: 1;
	}

	:global(.action-icon) {
		font-size: 1.5rem;
		opacity: 0.8;
	}

	/* 同步进行中：图标脉冲提示 */
	:global(.action-icon.syncing) {
		animation: pulse-soft 1.5s ease-in-out infinite;
		opacity: 1;
	}

	@keyframes pulse-soft {
		0%, 100% {
			transform: scale(1);
			opacity: 1;
		}
		50% {
			transform: scale(1.05);
			opacity: 0.85;
		}
	}

	/* 最近文章 */
	.post-list {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
	}

	.post-item {
		width: 100%;
		display: flex;
		align-items: center;
		gap: 0.875rem;
		padding: 0.875rem 0.75rem;
		border: none;
		border-radius: var(--radius-lg);
		background: transparent;
		color: inherit;
		font-family: inherit;
		text-align: left;
		cursor: pointer;
		transition: background 0.15s;
	}

	.post-item:hover {
		background: var(--btn-regular-bg);
	}

	.post-item:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: -2px;
	}

	.post-status-dot {
		width: 0.5rem;
		height: 0.5rem;
		border-radius: 50%;
		flex-shrink: 0;
	}

	.post-status-dot[data-draft="false"] {
		background: var(--success);
	}

	.post-status-dot[data-draft="true"] {
		background: var(--warning);
	}

	.post-info {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}

	.post-title {
		font-size: var(--admin-fs-item, 17px);
		font-weight: 600;
		color: var(--deep-text);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.post-meta {
		font-size: var(--admin-fs-meta, 12px);
		color: var(--content-meta);
	}

	:global(.post-arrow) {
		color: var(--content-meta);
		opacity: 0.5;
		flex-shrink: 0;
		font-size: 1.125rem;
	}

	/* 空状态 */
	.empty-state {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.75rem;
		padding: 2.5rem 1rem;
		text-align: center;
	}

	:global(.empty-icon) {
		font-size: 2.5rem;
		color: var(--content-meta);
		opacity: 0.6;
	}

	.empty-state p {
		font-size: var(--admin-fs-body, 14px);
		color: var(--content-meta);
	}

/* 暂不使用：内容概览样式（随 contentOverview 一并注释） */
	/* overview-chart { */
	/* display: flex; */
	/* align-items: center; */
	/* gap: 1.25rem; */
	/* padding: 0.5rem 0; */
	/* } */
	/* .chart-ring { */
		/* position: relative; */
		/* width: 6.5rem; */
		/* height: 6.5rem; */
		/* flex-shrink: 0; */
	/* } */
	/* .ring-svg { */
		/* width: 100%; */
		/* height: 100%; */
		/* transform: rotate(-90deg); */
	/* } */
	/* .ring-bg { */
		/* fill: none; */
		/* stroke: var(--line-divider); */
		/* stroke-width: 3; */
	/* } */
	/* .ring-fill { */
		/* fill: none; */
		/* stroke-width: 3; */
		/* stroke-linecap: round; */
		/* transition: stroke-dasharray 0.6s ease; */
	/* } */
	/* .ring-fill.published { */
		/* stroke: var(--success); */
	/* } */
	/* .ring-label { */
		/* position: absolute; */
		/* inset: 0; */
		/* display: flex; */
		/* flex-direction: column; */
		/* align-items: center; */
		/* justify-content: center; */
	/* } */
	/* .ring-value { */
		/* font-size: 1.25rem; */
		/* font-weight: 600; */
		/* color: var(--deep-text); */
	/* } */
	/* .ring-caption { */
		/* font-size: var(--admin-fs-data, 11px); */
		/* color: var(--content-meta); */
	/* } */
	/* .chart-legend { */
		/* flex: 1; */
		/* display: flex; */
		/* flex-direction: column; */
		/* gap: 0.625rem; */
	/* } */
	/* .legend-item { */
		/* display: flex; */
		/* align-items: center; */
		/* gap: 0.5rem; */
		/* font-size: var(--admin-fs-body, 14px); */
	/* } */
	/* .legend-dot { */
		/* width: 0.5rem; */
		/* height: 0.5rem; */
		/* border-radius: 50%; */
		/* flex-shrink: 0; */
	/* } */
	/* .legend-dot.published { */
		/* background: var(--success); */
	/* } */
	/* .legend-dot.draft { */
		/* background: var(--warning); */
	/* } */
	/* .legend-dot.pinned { */
		/* background: var(--primary); */
	/* } */
	/* .legend-label { */
		/* color: var(--content-meta); */
	/* } */
	/* .legend-count { */
		/* margin-left: auto; */
		/* font-weight: 600; */
		/* color: var(--deep-text); */
	/* } */
/*  */

/* 系统状态 */
	.status-list {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.status-item {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.875rem;
		padding: 0.625rem 0.5rem;
		border-radius: var(--radius-lg);
		transition: background 0.15s;
	}

	.status-item:hover {
		background: var(--btn-regular-bg);
	}

	:global(.status-icon) {
		font-size: 1.5rem;
		flex-shrink: 0;
	}

	:global(.status-icon.healthy) {
		color: var(--success);
	}

	:global(.status-icon.syncing) {
		color: var(--primary);
		animation: spin 1.5s linear infinite;
	}

	:global(.status-icon.info) {
		color: var(--primary);
	}

	:global(.status-icon.error) {
		color: var(--destructive);
	}

	.status-info {
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
	}

	.status-label {
		font-size: var(--admin-fs-meta, 12px);
		color: var(--content-meta);
	}

	/* 分段探测明细：只存在于内嵌详情视图内，卡片默认视图不再撑高 */
	.probe-list {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding: 0.25rem 0 0.25rem 2.375rem;
	}

	/* 步骤指示条：常驻占位，仅测试中点亮。
	   高度固定 3px，非测试时透明，故测试开始/结束都不会改变状态行高度。 */
	.stage-track {
		display: flex;
		gap: 3px;
		height: 3px;
		margin-top: 2px;
		opacity: 0;
		transition: opacity 0.15s ease;
	}

	.stage-track.running {
		opacity: 1;
	}

	.stage-seg {
		flex: 1;
		min-width: 0;
		border-radius: 9999px;
		/* 进度条轨道：装饰/占位，用 --muted */
		background: var(--muted);
		transition: background-color 0.2s ease;
	}

	.stage-seg.on {
		background: var(--primary);
	}

	/* 详情视图容器：与默认状态列表同级切换 */
	.status-detail {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.status-detail-head {
		display: flex;
		align-items: center;
		gap: 0.875rem;
		padding: 0.625rem 0.5rem;
		border-radius: var(--radius-lg);
		background: var(--btn-regular-bg);
	}

	.status-detail-empty {
		font-size: var(--admin-fs-meta, 12px);
		color: var(--content-meta);
		text-align: center;
		padding: 1.25rem 0.5rem;
	}

	.probe-row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-size: var(--admin-fs-meta, 12px);
		animation: probe-in 0.15s ease-out;
	}

	/* 各阶段占总耗时的比例条，直观看出瓶颈在哪一段 */
	.probe-bar {
		flex: 1;
		height: 0.25rem;
		border-radius: 9999px;
		background: var(--btn-regular-bg);
		overflow: hidden;
	}

	.probe-bar-fill {
		display: block;
		height: 100%;
		border-radius: 9999px;
		background: color-mix(in oklab, var(--primary) 55%, var(--btn-regular-bg));
	}

	.probe-row.total .probe-label,
	.probe-row.total .probe-ms {
		font-weight: 600;
		color: var(--deep-text);
	}

	@keyframes probe-in {
		from {
			opacity: 0;
			transform: translateY(-2px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	.probe-label {
		color: var(--content-meta);
	}

	.probe-ms {
		margin-left: auto;
		font-variant-numeric: tabular-nums;
		color: var(--content-meta);
	}

	.probe-detail {
		margin-right: 0.375rem;
		font-size: var(--admin-fs-meta, 12px);
		color: var(--content-meta);
		opacity: 0.75;
	}

	.status-value {
		font-size: var(--admin-fs-body, 14px);
		font-weight: 600;
		color: var(--deep-text);
	}

	.connectivity-btn {
		flex-shrink: 0;
		margin-left: auto;
	}

	/* 测试中：按钮内左侧圆环旋转，让过程不只体现在文字变化上 */
	.connectivity-btn.is-testing::before {
		content: "";
		display: inline-block;
		width: 0.75rem;
		height: 0.75rem;
		margin-right: 0.375rem;
		vertical-align: -0.125rem;
		border: 2px solid color-mix(in oklab, var(--deep-text) 25%, transparent);
		border-top-color: var(--deep-text);
		border-radius: 50%;
		animation: connectivity-spin 0.7s linear infinite;
	}

	@keyframes connectivity-spin {
		to {
			transform: rotate(360deg);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.connectivity-btn.is-testing::before {
			animation-duration: 1.6s;
		}
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	/* ── 后台 404：沿用前台 404.astro 的入场动画与按钮悬停 ──
	   前台按钮阴影写的是 rgba(var(--primary-rgb), .3)，而项目未定义
	   --primary-rgb（该声明实际无效），此处改用现成的 --shadow-md。 */
	/* 404 图标尺寸：前台用 text-6xl / text-4xl，但本项目 Icon 组件内部
	   固定带 text-base，会盖掉传入的 text-*，故按既有做法用 :global()
	   显式声明字号（3.75rem = 60px / 2.25rem = 36px，与前台一致）。 */
	:global(.notfound-404-icon) {
		font-size: 3.75rem;
		color: var(--primary);
	}

	:global(.notfound-404-deco) {
		font-size: 2.25rem;
		color: var(--primary);
	}

	.notfound-card {
		animation: fadeInUp 0.6s ease-out;
	}

	@keyframes fadeInUp {
		from {
			opacity: 0;
			transform: translateY(30px);
		}

		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	.notfound-back {
		transition: background-color 0.2s ease, box-shadow 0.2s ease;
	}

	/* hover 只提亮阴影，不做位移：后台固定布局里按钮位置须稳定 */
	.notfound-back:hover {
		box-shadow: var(--shadow-md);
	}

	/* ── 占位页（首页 / 网站配置，待后续实现） ── */
	.placeholder-page {
		padding: 3.5rem 2rem;
		text-align: center;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.75rem;
		flex-shrink: 0;
	}

	.placeholder-icon {
		width: 4.5rem;
		height: 4.5rem;
		border-radius: 50%;
		background: color-mix(in oklab, var(--primary) 12%, transparent);
		color: var(--primary);
		display: flex;
		align-items: center;
		justify-content: center;
		margin-bottom: 0.25rem;
	}

	.placeholder-page h2 {
		font-size: var(--admin-fs-item, 17px);
		font-weight: 600;
		color: var(--deep-text);
	}

	.placeholder-page p {
		font-size: var(--admin-fs-body, 14px);
		color: var(--content-meta);
		max-width: 28rem;
		line-height: 1.6;
	}

	.placeholder-badge {
		margin-top: 0.5rem;
		padding: 0.25rem 0.875rem;
		border-radius: 999px;
		background: var(--btn-regular-bg);
		color: var(--content-meta);
		font-size: var(--admin-fs-meta, 12px);
	}

	/* ── Toast ──
	   版式取自设计演示：图标胶囊 + 单行文案 + 右侧关闭 + 底部倒计时条。
	   颜色按规范换算成项目 token——演示里的 #1e1e24/90 换成浮层表面
	   --float-panel-bg，rose-500 换成 --destructive / --success。
	   无描边：靠表面色差 + --shadow-lg 分层（状态只由图标胶囊和进度条承载）。
	   底部居中：底部浮条是 MD3 snackbar 的标准位，也避开顶部通知区。 */
	/* 队列容器：两种形态各占一处，容器负责堆叠
	     轻提示 → 上方正中（短反馈，不压住正在读的内容）
	     通知   → 右上角（可能需要读几秒，放边角不挡主内容）
	   容器只定位与排布，具体形态由条目的 .is-toast / .is-notice 决定。 */
	.toast-stack {
		position: fixed;
		z-index: 9999;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		pointer-events: none;
	}

	/* 轻提示：上方正中。
	   .admin-main 从 24px（= .admin-container 的 1.5rem 内距）开始，
	   提示条落在留白之下才不像压在卡片上；再叠 1.5rem 内距即 48px。 */
	.toast-stack.is-top {
		top: 3rem;
		left: 50%;
		transform: translateX(-50%);
		align-items: center;
	}

	/* 通知：右下角。与左上方的轻提示分开，互不遮挡；
	   容器锚在底部，新通知从下往上排，最近的一条贴着角落。 */
	.toast-stack.is-side {
		bottom: 1.5rem;
		right: 1.5rem;
		align-items: flex-end;
	}

	.toast {
		position: relative;
		width: min(25rem, calc(100vw - 2rem));
		display: flex;
		flex-direction: column;
		/* MD3 small 圆角写死 8px：--radius-lg 是 0.5rem，窄屏根字号 14px 时只剩 7px */
		border-radius: 8px;
		overflow: hidden;
		background: var(--float-panel-bg);
		color: var(--deep-text);
		box-shadow: var(--shadow-lg);
		pointer-events: auto;
	}

	.toast.is-toast {
		animation: toastInTop 0.24s ease-out;
	}

	.toast.is-notice {
		animation: toastInSide 0.24s ease-out;
	}

	@keyframes toastInTop {
		from {
			opacity: 0;
			transform: translate(-50%, -0.5rem);
		}
		to {
			opacity: 1;
			transform: translate(-50%, 0);
		}
	}

	@keyframes toastInSide {
		from {
			opacity: 0;
			transform: translateX(0.5rem);
		}
		to {
			opacity: 1;
			transform: translateX(0);
		}
	}

	/* 轻提示：一个短保气泡，不是需要处理的通知。
	   宽度收到内容本身，圆角取胶囊，去掉面板感——它 2.4 秒就走，
	   与通知长得一样会让人误以为要读、要关。 */
	/* 轻提示是页面之外的一层系统反馈，因此用**反色块**：
	     底色取 --deep-text、文字取 --card-bg，两者本身互为反色，
	     浅色下是深块白字、深色下是亮块深字，两种模式都不与卡片混淆。
	   之前两种模式都撞色（浅色白+白、深色 0.25+0.23），
	   只靠 1px 阴影分层，看起来像页头自己粘了一条。 */
	.toast.is-toast {
		width: auto;
		max-width: min(28rem, calc(100vw - 2rem));
		border-radius: 1rem;
		background: var(--deep-text);
		color: var(--card-bg);
		box-shadow: 0 8px 24px rgb(0 0 0 / 0.24);
	}

	.toast.is-toast .toast-icon {
		color: inherit;
	}

	.toast.is-toast .toast-row {
		padding: 0.5rem 1rem;
	}

	/* 通知也用反色面：轻提示与通知都是页面之外的一层系统反馈，
	   不该和卡片同色。语义色留在图标胶囊与计时条上，正文保持反色可读。 */
	.toast.is-notice {
		background: var(--deep-text);
		color: var(--card-bg);
		box-shadow: 0 8px 24px rgb(0 0 0 / 0.24);
	}

	.toast-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0.75rem 1rem;
	}

	.toast-main {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		min-width: 0;
	}

	/* 图标胶囊：1.5rem 圆圈 + 10% 语义色底，图标本体取语义色 */
	.toast-icon {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.5rem;
		height: 1.5rem;
		border-radius: 50%;
		flex-shrink: 0;
		font-size: 1rem;
	}

	.toast-message {
		min-width: 0;
		font-size: var(--admin-fs-body, 14px);
		font-weight: 500;
		word-break: break-word;
	}

	/* 状态只走图标胶囊与进度条，不再染描边 */
	.toast.success .toast-icon {
		background: color-mix(in oklab, var(--success) 10%, transparent);
		color: var(--success);
	}

	.toast.error .toast-icon {
		background: color-mix(in oklab, var(--destructive) 10%, transparent);
		color: var(--destructive);
	}

	/* 关闭按钮：默认只有图标（次级文字色），悬停提到主文字色。
	   视觉 24px 圆不动，用 ::after 外扩命中区到 ≥44px（MD3 触控下限），
  	   手机上 21px 的圆点基本点不中。 */
	/* 撤回按钮：文字型，用主色，与右侧关闭图标区分开。
	   不使用强调色（--warning 只表示「需要你处理」），这里是一次可选的后悔操作，
	   所以走 primary，视觉重量低于关闭按钮所在的角落。 */
	.toast-undo {
		position: relative;
		flex-shrink: 0;
		padding: 0.25rem 0.625rem;
		background: transparent;
		border: 1px solid var(--line-color);
		border-radius: var(--radius-md);
		color: var(--primary);
		font-size: var(--admin-fs-meta);
		font-weight: 500;
		cursor: pointer;
		transition:
			background 0.15s,
			border-color 0.15s;
	}

	.toast-undo:hover {
		background: color-mix(in srgb, var(--primary) 12%, transparent);
		border-color: color-mix(in srgb, var(--primary) 40%, var(--line-color));
	}

	.toast-undo:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}

	.toast-close {
		position: relative;
		background: transparent;
		border: none;
		border-radius: 50%;
		width: 1.5rem;
		height: 1.5rem;
		display: flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
		color: var(--content-meta);
		padding: 0;
		flex-shrink: 0;
		transition: color 0.15s;
	}

	.toast-close::after {
		content: "";
		position: absolute;
		inset: -12px;
		border-radius: 50%;
	}

	.toast-close:hover {
		color: var(--deep-text);
	}

	.toast-close:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}

	/* 倒计时进度条：暂停时停在满值，scaleX(1) → 0 走完即关闭提示。
	   用 #key 重建元素重播动画，比手动改 animation-play-state 更可靠。

	   3px：比原先的 4px 细一档，又不至于像 2px 那样在高 DPI 屏上被抗锯齿
	   抹成灰线。轨道与填充都取 4px 圆角，两端不会出现直角缺口。
	   填充用语义色（成功/失败各一色，兜底 --primary）——中性浮层上靠颜色
	   而非光晕拉开对比（设计规范不鼓励装饰性 glow）。 */
	/* 进度条：贴底、左右留出与通知内边距一致的空隙。
	   此前写 left: 0 / right: 0，填充条一直顶到圆角边缘，与卡片圆角互相切割，
	   看起来像「一条线从边框里穿出来」。改成 inset-inline 后两端内收，
	   与上面文字的左边界对齐，视觉上属于卡片内部而不是边框的一部分。 */
	/* 倒计时条贴在面板底边、通栏到底：它回答「还剩多久」，
	   缩进成一条短杠会被读成装饰。底色取 currentColor 的低透明度，
	   反色面上同样可见。 */
	.toast-progress {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		height: 3px;
		background: color-mix(in srgb, currentColor 18%, transparent);
	}

	.toast-progress-bar {
		height: 100%;
		border-radius: 4px;
		transform: scaleX(1);
		transform-origin: left center;
		background: var(--primary);
	}

	.toast.success .toast-progress-bar {
		background: var(--success);
	}

	.toast.error .toast-progress-bar {
		background: var(--destructive);
	}

	.toast-progress-bar.running {
		animation-name: toastCountdown;
		animation-timing-function: linear;
		animation-fill-mode: forwards;
	}

	@keyframes toastCountdown {
		from {
			transform: scaleX(1);
		}
		to {
			transform: scaleX(0);
		}
	}

	/* ── 响应式：手机与竖屏平板（≤1023px）──
	   窄屏不再是「桌面卡片缩小版」。顶端一条贴边应用栏（汉堡 + 页名 + 操作），
	   其下内容整幅铺满：外层不再有画布留白，页面卡片也不带圆角、描边与投影。
	   省下的内外两层内距与圆角全部还给内容，首屏因此多出一行。
	   画布内边距只保留一条来源：--admin-gutter（窄屏 1rem），
	   由各页面主体与页头引用，不再各写 1rem / 1.125rem / 1.5rem。 */
	@media (max-width: 1023px) {
		.admin-layout {
			/* 先给 vh 兜底，再用 dvh 覆盖：不支持的浏览器只丢后一行，
			   不会连高度一起失效。dvh 跟随地址栏收放，手机上不会底部被压住。 */
			height: 100vh;
			height: 100dvh;
			min-height: 100vh;
			min-height: 100dvh;
			/* 侧栏抽屉是 fixed 浮层，flex 里只剩内容区一个子项，gap 无意义 */
			gap: 0;
			/* 页面高度用显式减法，不再传 100%：
			   百分比高度在「display: contents + flex 分配」的链路里解析不到，
			   页面会缩成内容高度，顶栏随文档滚走。顶栏固定 56px，减法即确定值。 */
			--admin-viewport-h: calc(100vh - 56px);
			--admin-viewport-h: calc(100dvh - 56px);
			/* 用 px 而不是 rem：<md 断点根字号是 14px（Layout.astro），
			   1rem 只有 14px，既不在 4/8/12/16/24/32 的间距集内，
			   也会让「16px 内边距」缩水成 14px */
			--admin-gutter: 16px;
			--admin-block-gap: 16px;
		}

		/* 紧贴开关在窄屏不再产生差别：两种模式都是贴边画布 */
		.admin-layout[data-sidebar-flush="on"] {
			height: 100vh;
			height: 100dvh;
			min-height: 100vh;
			min-height: 100dvh;
		}

		/* 应用栏与内容之间不留画布缝隙：一条底边线就是两者唯一的分界 */
		.admin-main {
			margin: 0;
			gap: 0;
		}

		/* 设置字段页按样张使用自己的返回顶栏；目录页仍显示全局顶栏。 */
		:global(.admin-layout:has(.settings-workspace:not(.mobile-list))) {
			--admin-viewport-h: 100vh;
			--admin-viewport-h: 100dvh;
		}

		:global(.admin-layout:has(.settings-workspace:not(.mobile-list)) .mobile-topbar) {
			display: none;
		}

		/* 桌面紧贴模式给内容区留过 1.5rem 外距，窄屏贴边后必须清零 */
		.admin-layout[data-sidebar-flush="on"] .admin-main {
			margin: 0;
		}

		/* 手机端文章列表的 FAB 替代顶栏新建按钮 */
		.posts-fab {
			display: inline-flex;
		}

		/* 顶栏：全宽直角应用栏。材质取侧栏底色，让导航与抽屉看起来是同一种表面；
		   只用一条底边线分界，不再作为一张悬浮卡片。 */
		.mobile-topbar {
			display: flex;
			align-items: center;
			gap: 8px;
			/* 固定 56px：下面的内容高度按「视口 - 56px」计算，这里不能再被内容撑高 */
			height: 56px;
			min-height: 56px;
			/* 上下 10px + 36px 汉堡按钮 = 56px；用 px 抵消 14px 根字号 */
			padding: 10px var(--admin-gutter);
			border: none;
			border-bottom: 1px solid var(--line-divider);
			border-radius: 0;
			background: var(--admin-sidebar-bg);
			-webkit-backdrop-filter: blur(12px);
			backdrop-filter: blur(12px);
			box-shadow: none;
		}

		/* 页面卡片在窄屏里就是内容本身：圆角、描边与投影属于桌面画布 */
		.admin-layout .admin-content :global(.content-lock > *) {
			border: none;
			border-radius: 0;
			box-shadow: none;
		}

		/* 仪表板与媒体库的根节点不是卡片，以前靠外层画布提供留白，
		   现在由页面自己给出同一条内边距 */
		.dashboard-home {
			padding: var(--admin-block-gap) var(--admin-gutter)
				var(--admin-gutter);
		}

		/* 状态条横跨整幅内容，仍需要与屏幕边缘脱开 */
		.storage-degraded,
		.edit-lock-note {
			margin: 0.75rem var(--admin-gutter) 0.75rem;
			border-radius: var(--radius-md);
		}

		/* 抽屉贴左上缘满高，只留靠内容一侧的圆角（Material modal drawer）：
		   浮在屏幕上却与顶栏同一材质，滑动方向与出现方向一致。 */
		.admin-sidebar {
			position: fixed;
			top: 0;
			left: 0;
			bottom: auto;
			height: 100vh;
			height: 100dvh;
			/* 抽屉宽度：78vw 在 390px 屏上只有 304px，长导航项（俄文/英文）会折行；
			   放到 86vw 后与 320px 上限共同兜住大屏手机与小屏平板。
			   上限用 px：20rem 在 14px 根字号下只有 280px，比桌面栏窄一截 */
			width: min(86vw, 320px);
			max-width: 320px;
			z-index: 120;
			overflow-y: auto;
			/* 与桌面态同材质：无实线边框，靠背景/毛玻璃/阴影分层；
			   窄屏去掉占位边框，让抽屉内按钮左缘正好落在 16px gutter 上 */
			border: none;
			border-radius: 0 var(--radius-large) var(--radius-large) 0;
			/* 横向与顶栏、内容区共用同一条 --admin-gutter，按钮左缘因此对齐；
			   竖向内距避开刘海与手势条，不支持的浏览器 env() 取 0 */
			padding: max(12px, env(safe-area-inset-top)) var(--admin-gutter)
				max(12px, env(safe-area-inset-bottom));
			transform: translateX(-100%);
			transition: transform 0.34s cubic-bezier(0.22, 1, 0.36, 1);
		}

		/* 抽屉内图标列用 px 固定：根字号 14px 会让 rem 内距缩水，
		   品牌、导航、用户与底部按钮的图标中心/文字左缘才能对齐 */
		.admin-sidebar .sidebar-brand,
		.admin-sidebar .nav-item {
			gap: 22px;
			padding: 10px 12px 10px 22px;
		}

		.admin-sidebar .nav-item :global(.inline-icon) {
			font-size: 24px;
		}

		.admin-sidebar .brand-logo {
			width: 24px;
			height: 24px;
		}

		.admin-sidebar .brand-home {
			font-size: 24px;
		}

		.admin-sidebar .sidebar-user {
			gap: 14px;
			padding: 10px 12px 10px 14px;
		}

		.admin-sidebar .user-avatar {
			width: 40px;
			height: 40px;
		}

		.admin-sidebar.open {
			transform: translateX(0);
			box-shadow: var(--shadow-lg);
		}

		/* 桌面紧贴模式把侧栏改成三边直角、满视口高；窄屏它是浮层抽屉，
		   仍要保留靠内容一侧的圆角与 dvh 高度 */
		.admin-layout[data-sidebar-flush="on"] .admin-sidebar {
			height: 100dvh;
			border-radius: 0 var(--radius-large) var(--radius-large) 0;
		}

		/* 抽屉里不需要「折叠成图标条」：桌面折叠是为了给内容腾宽度，
		   抽屉本身就是浮层，再折成 92px 只会让所有文字消失、无法辨认 */
		.sidebar-collapse {
			display: none;
		}

		.sidebar-backdrop {
			display: block;
			position: fixed;
			inset: 0;
			background: color-mix(in oklab, var(--deep-text) 20%, transparent);
			-webkit-backdrop-filter: blur(4px);
			backdrop-filter: blur(4px);
			z-index: 110;
		}

		/* 汉堡按钮 36×36，左移 6px 让 24px 图标的左缘落在 16px gutter 上，
		   与内容区、设置页返回键同一条对齐线；热区由 ::after 补足 44px。 */
		.menu-toggle {
			display: inline-flex;
			position: relative;
			width: 36px;
			height: 36px;
			margin-left: -6px;
		}

		.menu-toggle::after {
			content: "";
			position: absolute;
			inset: -4px;
			border-radius: 50%;
		}
	}

	/* iOS 会在聚焦字号小于 16px 的输入框时整页放大，且退出聚焦后不一定还原。
	   后台输入框多为 0.875rem(14px)，手机上一点就缩放，等于整个后台被放大到
	   只能看见半个表单。这里统一抬到 16px；只作用于窄屏，桌面字号保持不变。 */
	@media (max-width: 1023px) {
		.admin-layout :global(input:not([type="checkbox"]):not([type="radio"]):not([type="range"])),
		.admin-layout :global(select),
		.admin-layout :global(textarea) {
			font-size: 16px;
		}
	}

	@media (max-width: 1023px) {
		.stats-grid {
			grid-template-columns: repeat(2, 1fr);
		}

		.dashboard-grid {
			grid-template-columns: 1fr;
		}
	}

	@media (max-width: 768px) {
		/* 触控目标：不再把按钮视觉高度写死为 44px（窄屏文字一长就只剩宽度变化，
		   显得臃肿）。按钮高度由内距与行高决定，文字换行时自然长高；
		   热区用伪元素上下各外扩 4px 补足 44px，视觉保持紧凑。 */
		.admin-layout :global(.ui-btn) {
			position: relative;
		}

		.admin-layout :global(.ui-btn::after) {
			content: "";
			position: absolute;
			inset: -4px 0;
			border-radius: inherit;
		}

		/* Icon-only buttons (36×36 or 40×40): also expand 4px horizontally
		   so the hit area reaches at least 44×44. */
		.admin-layout :global(.ui-btn:has(> .inline-icon:only-child)::after) {
			inset: -4px;
		}

		/* Filter button: on narrow screens the text label is hidden visually
		   but its span stays in the DOM, so :only-child does not match; expand
		   its hit area horizontally here. */
		.admin-layout :global(.header-filter::after) {
			inset: -4px;
		}

		/* 搜索框窄屏全宽（设置索引页头内自动换行） */
		.search-box {
			max-width: none;
			width: 100%;
		}

		.search-box:focus-within {
			max-width: none;
		}

		/* 窄屏：宽度占满可用宽度即可。
		   这里曾写 `bottom: 1rem`——那是 `.toast` 还是 fixed 定位时的遗留，
		   现在它是 relative，这条会把提示条整体上移 16px，故删掉。 */
		.toast {
			width: calc(100vw - 2rem);
			max-width: 22rem;
		}

		.placeholder-page {
			padding: 2.5rem var(--admin-gutter);
		}

		.welcome-banner {
			flex-direction: column;
			align-items: flex-start;
			padding: 1.5rem;
			/* 父级是一条受限高度的 flex 列（.admin-content → .dashboard-main-col），
			   默认 flex-shrink: 1 会把横幅压到只剩 padding 高（实测 42px），
			   内容被 overflow: hidden 裁掉。这里禁止压缩，让它按内容撑开。 */
			flex-shrink: 0;
		}

		.welcome-content h2 {
			font-size: var(--admin-fs-page-dense, 21px);
		}

		.welcome-actions {
			width: 100%;
		}

		.welcome-btn.primary {
			width: 100%;
			justify-content: center;
			/* The primary CTA is not a .ui-btn, so it gets no pseudo-element
			   hit area; raise it to 44px directly. */
			min-height: 44px;
		}

		/* 统计卡：单列会埋没首屏——手机上保持两列，
		   每张卡只有「标题 + 数值 + 图标」，175px 宽度放得下 */
		.stats-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.actions-grid {
			grid-template-columns: repeat(2, 1fr);
		}

		/* .overview-chart {
			flex-direction: column;
			align-items: flex-start;
		} */
	}
	/* 生产环境引导：页面本身已提供卡片容器，这里直接排布内容。 */
	.secrets-guide {
		display: flex;
		flex-direction: column;
	}

	.guide-head {
		display: flex;
		align-items: flex-start;
		gap: 0.875rem;
		margin-bottom: 1.25rem;
	}

	:global(.guide-icon) {
		flex-shrink: 0;
		margin-top: 0.25rem;
		color: var(--primary);
	}

	.guide-head h2 {
		font-size: var(--admin-fs-item, 17px);
		font-weight: 600;
		color: var(--deep-text);
		margin-bottom: 0.375rem;
	}

	.guide-head p {
		font-size: var(--admin-fs-body, 14px);
		color: var(--content-meta);
		line-height: 1.7;
	}

	.guide-subtitle {
		font-size: var(--admin-fs-body, 14px);
		font-weight: 600;
		color: var(--deep-text);
		margin-bottom: 0.875rem;
	}

	.guide-steps {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		margin-bottom: 1.25rem;
	}

	.guide-step {
		display: flex;
		align-items: flex-start;
		gap: 0.75rem;
		background: rgba(128, 128, 128, 0.06);
		border-radius: var(--radius-md);
		padding: 0.75rem 0.875rem;
	}

	.step-num {
		flex-shrink: 0;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.5rem;
		height: 1.5rem;
		border-radius: 50%;
		background: var(--btn-regular-bg);
		color: var(--deep-text);
		font-size: var(--admin-fs-meta, 12px);
		font-weight: 600;
	}

	.guide-step p {
		font-size: var(--admin-fs-body, 14px);
		color: var(--deep-text);
		line-height: 1.7;
	}

	.guide-tip {
		display: flex;
		align-items: flex-start;
		gap: 0.5rem;
		font-size: var(--admin-fs-meta, 12px);
		color: var(--content-meta);
		line-height: 1.6;
		background: var(--admin-panel-surface);
		border-radius: var(--radius-sm);
		padding: 0.75rem 1rem;
	}

	.guide-tip :global(svg) {
		flex-shrink: 0;
		margin-top: 0.125rem;
		color: var(--content-meta);
	}

	/* ────────────────────────────────────────────────────────────
	   后台外观：由 src/config/adminConfig.ts 下发
	   · 切换动画四种效果，时长走 --admin-view-duration
	   · 背景图走 --admin-bg-url，铺在最底层并压暗，保证正文可读
	   · 对话框模糊走 --admin-dialog-blur（0px 即关闭）
	   ──────────────────────────────────────────────────────────── */
	.admin-view-enter {
		animation-duration: var(--admin-view-duration, 220ms);
		animation-timing-function: cubic-bezier(0.22, 0.61, 0.36, 1);
		animation-fill-mode: both;
	}

	.admin-view-slide-fade {
		animation-name: adminViewSlideFade;
	}
	.admin-view-fade {
		animation-name: adminViewFade;
	}
	.admin-view-slide {
		animation-name: adminViewSlide;
	}
	.admin-view-zoom {
		animation-name: adminViewZoom;
	}

	@keyframes adminViewSlideFade {
		from {
			opacity: 0;
			transform: translateY(10px);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}

	@keyframes adminViewFade {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes adminViewSlide {
		from {
			transform: translateX(-16px);
		}
		to {
			transform: none;
		}
	}

	@keyframes adminViewZoom {
		from {
			opacity: 0;
			transform: scale(0.985);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}

	/* 背景图层：固定在视口，压暗后不吃点击。
	   模式与前台一致：banner 只铺顶部一段（横幅），fullscreen / overlay 铺满视口。 */
	.admin-layout[data-admin-bg-mode="banner"]::before,
	.admin-layout[data-admin-bg-mode="fullscreen"]::before,
	.admin-layout[data-admin-bg-mode="overlay"]::before {
		content: "";
		position: fixed;
		inset: 0;
		z-index: 0;
		background-image: var(--admin-bg-url);
		background-size: cover;
		background-position: center;
		opacity: var(--admin-bg-opacity, 0.18);
		pointer-events: none;
	}

	/* 横幅模式：只占顶部 40vh，向下淡出，和前台横幅的范围对齐 */
	.admin-layout[data-admin-bg-mode="banner"]::before {
		bottom: auto;
		height: 40vh;
		-webkit-mask-image: linear-gradient(to bottom, #000 55%, transparent);
		mask-image: linear-gradient(to bottom, #000 55%, transparent);
	}

	/* 窄屏换移动端壁纸（移动端缺图时变量已回退成桌面图） */
	@media (max-width: 1023px) {
		.admin-layout[data-admin-bg-mode="banner"]::before,
		.admin-layout[data-admin-bg-mode="fullscreen"]::before,
		.admin-layout[data-admin-bg-mode="overlay"]::before {
			background-image: var(--admin-bg-url-mobile);
		}
	}

	/* 全屏透明模式：卡片让出一点底并模糊壁纸，壁纸透出来但不干扰阅读。
	   透明度只取 8%——文字仍然坐在卡片表面色上，对比度变化在测量误差内。 */
	.admin-layout[data-admin-bg-mode="overlay"] {
		--admin-sidebar-bg: color-mix(
			in oklab,
			color-mix(in oklab, var(--page-bg) 22%, var(--card-bg)) 92%,
			transparent
		);
		--admin-card-surface: color-mix(in oklab, var(--card-bg) 92%, transparent);
		/* 卡内面板叠在 92% 的卡片上：自身只保留 30% 透明色调，
		   合起来约 94% 不透明，接近卡片本身而不是变成实心。 */
		--admin-panel-surface: color-mix(
			in oklab,
			var(--btn-regular-bg) 30%,
			transparent
		);
		--admin-panel-surface-hover: color-mix(
			in oklab,
			var(--btn-regular-bg-hover) 30%,
			transparent
		);
		--admin-panel-surface-active: color-mix(
			in oklab,
			var(--btn-regular-bg-active) 30%,
			transparent
		);
		--admin-inset-surface: transparent;
		--admin-inset-blur: blur(10px);
	}

	.admin-layout[data-admin-bg-mode="overlay"] :global(.card-base) {
		background: var(--admin-card-surface);
		-webkit-backdrop-filter: blur(10px);
		backdrop-filter: blur(10px);
	}

	/* 未包在 .card-base 里的顶层卡片自带模糊；嵌在 .card-base 内的面板
	   直接透出父卡片的模糊背景，无需重复声明 backdrop-filter。 */
	.admin-layout[data-admin-bg-mode="overlay"] .welcome-banner,
	.admin-layout[data-admin-bg-mode="overlay"] .stat-card {
		-webkit-backdrop-filter: blur(10px);
		backdrop-filter: blur(10px);
	}

	/* 顶层卡片带色调时，先混出不透明底色再统一取 92%，避免透明度被混色抬高 */
	.admin-layout[data-admin-bg-mode="overlay"] .welcome-banner {
		background: color-mix(
			in oklab,
			color-mix(in oklab, var(--primary) 22%, var(--card-bg)) 92%,
			transparent
		);
	}

	:global(.dark) .admin-layout[data-admin-bg-mode="overlay"] .welcome-banner {
		background: color-mix(
			in oklab,
			color-mix(in oklab, var(--primary) 20%, var(--card-bg)) 92%,
			transparent
		);
	}

	.admin-layout[data-admin-bg-mode="overlay"] .stat-card:hover {
		background: color-mix(
			in oklab,
			color-mix(in oklab, var(--primary) 8%, var(--card-bg)) 92%,
			transparent
		);
	}

	/* 壁纸层用 ::before 压在 z-index 0，侧栏与内容要抬到它上面。
	   但侧栏在 ≤1023 是 fixed 抽屉——这条选择器的特异性（0,3,0）高于
	   窄屏里的 `.admin-sidebar`（0,1,0），会把 fixed 顶成 relative，
	   抽屉于是回到 flex 流里：375 视口下 280px 的侧栏挤得内容只剩 52px，
	   整页横向溢出。所以侧栏只在桌面态抬高；抽屉态自己有 fixed + z-index 120，
	   本来就盖在壁纸上，不需要这条。 */
	.admin-layout[data-admin-bg="on"] .admin-main {
		position: relative;
		z-index: 1;
	}

	@media (min-width: 1024px) {
		/* 只抬层叠，不改定位方式：侧栏本身是 sticky（top: 1.5rem）。
		   这里若写成 relative，残留的 top 会把它整体下移 24px，下缘正好压在
		   视口底部——壁纸一开就表现为「侧栏吸底」。sticky 同样能建层叠上下文。 */
		.admin-layout[data-admin-bg="on"] .admin-sidebar {
			position: sticky;
			z-index: 1;
		}
	}

	/* 对话框遮罩模糊：各弹窗自带的 4px 由这里的变量统一接管 */
	:global(.modal-overlay),
	:global(.sidebar-backdrop) {
		-webkit-backdrop-filter: blur(var(--admin-dialog-blur, 4px)) !important;
		backdrop-filter: blur(var(--admin-dialog-blur, 4px)) !important;
	}

	.config-error-card {
		max-width: 34rem;
		margin: 12vh auto 0;
		padding: 1.5rem;
		text-align: center;
	}

	.config-error-icon {
		font-size: 2rem;
		color: var(--destructive, #c0392b);
	}

	.config-error-card h2 {
		margin: 0.5rem 0 0.75rem;
		font-size: var(--admin-fs-item, 17px);
	}

	.config-error-card p {
		margin: 0;
		font-size: var(--admin-fs-body, 14px);
		line-height: 1.6;
	}

	.config-error-hint {
		margin-top: 0.75rem;
		opacity: 0.75;
	}
	/* 导航进度条：页面级 fetch 期间的顶部细条（indeterminate 扫过） */
	.nav-progress {
		position: fixed;
		top: 0;
		left: 0;
		right: 0;
		height: 2px;
		z-index: 14000;
		overflow: hidden;
		pointer-events: none;
	}

	.nav-progress::after {
		content: "";
		position: absolute;
		inset: 0;
		width: 40%;
		background: var(--primary);
		animation: nav-sweep 0.9s ease-in-out infinite;
	}

	@keyframes nav-sweep {
		from {
			transform: translateX(-100%);
		}
		to {
			transform: translateX(350%);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.nav-progress::after {
			animation: none;
			width: 100%;
			opacity: 0.5;
		}
	}

	/* ── 沉浸工作区（文章新建 / 编辑 / 历史版本）──
	   只去掉全局侧栏与移动顶栏；内容仍是后台画布上的一张卡片，
	   与设置页、列表页保持同一套外距、圆角与阴影，不做无卡片的全屏化。
	   规则放在样式表末尾，覆盖紧贴模式（data-sidebar-flush）里
	   依赖侧栏存在的边距假设。 */
	:global(.admin-container:has(.admin-layout[data-workspace="immersive"])) {
		padding: 1.5rem;
		min-height: calc(100vh - 3rem);
		min-height: calc(100dvh - 3rem);
	}

	.admin-layout[data-workspace="immersive"] {
		--admin-viewport-h: calc((100vh - 3rem) / var(--admin-zoom));
		--admin-viewport-h: calc((100dvh - 3rem) / var(--admin-zoom));
		gap: 0;
		height: calc(100vh - 3rem);
		height: calc(100dvh - 3rem);
		min-height: 0;
	}

	.admin-layout[data-workspace="immersive"] .admin-main {
		margin: 0;
		gap: 0;
	}

	@media (max-width: 1023px) {
		/* 沉浸工作区与普通页共用同一块贴边画布：只在桌面保留卡片外距 */
		:global(.admin-container:has(.admin-layout[data-workspace="immersive"])) {
			padding: 0;
			min-height: 100dvh;
		}

		.admin-layout[data-workspace="immersive"] {
			/* 沉浸工作区没有顶栏，可用高度就是整屏 */
			--admin-viewport-h: 100vh;
			--admin-viewport-h: 100dvh;
			height: 100dvh;
			min-height: 100dvh;
		}
	}
</style>
