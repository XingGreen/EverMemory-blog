import { JAPANESE_LABELS } from "./configFieldLabels_ja";
import { RUSSIAN_LABELS } from "./configFieldLabels_ru";
import { ZH_TW_LABELS } from "./configFieldLabels_zh_tw";
import { siteConfig } from "./siteConfig";

/**
 * 「网站配置」在线编辑器的字段名翻译。
 *
 * 配置页面会以可视表单的形式展示各个配置文件（site/profile/navbar/footer/sidebar）
 * 中的字段，而字段键名本身是英文（如 themeColor、pageWidth）。为了让中文站点在
 * 配置页看到的是中文标签，这里维护一份「英文键名 -> 中文标签」的字典；
 * 非中文语言站点则回退为可读的英文标签（保持中性）。
 *
 * 注意：这里翻译的是*字段名*，配置项的具体*值*（如 url、title 文本）属于用户数据，不会翻译。
 */

export const ZH_LABELS: Record<string, string> = {
	// —— 后台外观（AdminConfig）——
	// 每一项都有独立策略：跟随前台 / 后台单独设置（选项自身已说明，标签不再重复）
	appearance: "外观",
	source: "策略",
	wallpaper: "壁纸",
	font: "字体",
	family: "字体族",
	layout: "布局",
	squircleCorners: "开启连续圆角（影响性能）",
	sidebarFlush: "侧边栏紧贴屏幕边缘",
	pageTransition: "页面切换动画",
	effect: "动画效果",
	duration: "动画时长（毫秒）",
	dialogBlur: "对话框模糊",
	radius: "模糊半径（px）",
	editLock: "编辑页面锁定",
	// 壁纸项
	overlay: "遮罩不透明度",
	// —— 站点（SiteConfig）——
	title: "站点标题",
	subtitle: "副标题",
	homeText: "横幅文字",
	site_url: "站点网址",
	description: "站点描述",
	keywords: "关键词",
	lang: "语言",
	themeColor: "主题色",
	hue: "色相",
	fixed: "固定色相",
	defaultMode: "默认模式",
	pageWidth: "页面宽度",
	card: "卡片样式",
	border: "卡片边框",
	followTheme: "跟随主题色",
	siteStartDate: "建站日期",
	timezone: "时区",
	favicon: "站点图标",
	src: "图片地址",
	sizes: "尺寸",
	theme: "主题",
	navbar: "导航栏",
	logo: "导航栏 Logo",
	type: "类型",
	value: "内容",
	alt: "图片描述",
	widthFull: "宽度占满",
	menuAlign: "菜单对齐",
	stickyNavbar: "固定导航栏",
	mode: "模式",
	pages: "页面开关",
	friends: "友链页面",
	sponsor: "打赏页面",
	guestbook: "留言板页面",
	bangumi: "番组计划页",
	gallery: "相册页面",
	anime: "追番页面",
	app: "应用推荐页面",
	music: "音乐页面",
	categoryBar: "分类导航栏",
	foldArticle: "折叠旧年份归档",
	postListLayout: "文章列表布局",
	mobileDefaultMode: "移动端默认模式",
	showTags: "显示标签",
	descriptionLines: "简介行数",
	allowSwitch: "允许切换布局",
	grid: "网格布局",
	masonry: "瀑布流",
	columnWidth: "卡片最小宽度",
	post: "文章配置",
	rehypeCallouts: "提醒框",
	enablePythonMarkdownAdmonitions: "启用 Python 提醒语法",
	showLastModified: "显示最近编辑",
	outdatedThreshold: "过期阈值(天)",
	sharePoster: "分享海报",
	generateOgImages: "生成 OG 图片",
	userId: "用户 ID",
	apiUrl: "API 地址",
	subjectBaseUrl: "条目详情地址",
	categoryOrder: "类型排序",
	bilibili: "Bilibili",
	uid: "UID",
	tmdb: "TMDB",
	apiKey: "API 密钥",
	listId: "列表 ID",
	pagination: "分页配置",
	postsPerPage: "每页文章数",
	imageOptimization: "图片优化",
	formats: "输出格式",
	quality: "压缩质量",
	noReferrerDomains: "防盗链域名",

	// —— 个人资料（ProfileConfig）——
	avatar: "头像",
	name: "名字",
	bio: "个人签名",
	links: "链接列表",
	url: "链接地址",
	icon: "图标",
	showName: "显示名称",

	// —— 页脚（FooterConfig）——
	enable: "启用",
	customHtml: "自定义 HTML",

	// —— 侧边栏（SidebarLayoutConfig）——
	position: "侧边栏位置",
	tabletSidebar: "平板端侧边栏",
	hideSidebarOnPostPage: "文章页隐藏侧边栏",
	showBothSidebarsOnPostPage: "文章页显示双侧栏",
	leftComponents: "左侧组件",
	rightComponents: "右侧组件",
	mobileBottomComponents: "移动端底部组件",
	showTitle: "显示标题",
	showOnPostPage: "文章页显示",
	hideOnNonPostPage: "仅文章页显示",
	specificConfig: "专属配置",
	customProps: "自定义属性",
	hidden: "隐藏设备",
	collapseThreshold: "折叠阈值",
	calendar: "日历",
	showHeatmap: "年度热力图",
	ad: "广告配置",
	content: "内容",
	link: "链接按钮",
	text: "按钮文字",
	external: "新窗口打开",
	padding: "内边距",
	displayCount: "显示次数",
	closable: "可关闭",
	expireDate: "过期时间",
	image: "广告图片",
	header: "标题",
	siteInfo: "站点信息",
	unknownBuildPlatform: "未知平台文案",

	// —— 导航栏（NavBarConfig）——
	children: "子菜单",
	pageKey: "页面标识",
	method: "搜索方式",

	// —— 站点配置（补全）——
	feed: "订阅（RSS / Atom）",
	contentMode: "内容模式",
	titleFallback: "标题兜底策略",
	maxLength: "最大长度",
	stopAtComma: "遇到逗号截断",
	encryptedTitle: "加密文章标题",
	prefix: "标题前缀",
	timeFormat: "时间格式",
	rehypeCalloutsTheme: "提醒框主题",

	// —— 评论配置 ——
	envId: "环境 ID",
	visitorCount: "访问量统计",
	jsUrl: "JS 地址",
	cssUrl: "CSS 地址",
	serverURL: "服务地址",
	emoji: "表情包",
	login: "登录方式",
	server: "服务地址",
	locale: "语言",
	repo: "仓库",
	repoId: "仓库 ID",
	category: "分类",
	categoryId: "分类 ID",
	mapping: "映射方式",
	strict: "严格模式",
	reactionsEnabled: "表情回应",
	emitMetadata: "输出元数据",
	inputPosition: "输入框位置",
	loading: "加载方式",
	shortname: "站点短名",

	// —— 音乐配置 ——
	showInNavbar: "在导航栏显示",
	volume: "音量",
	playMode: "播放模式",
	showLyrics: "显示歌词",
	meting: "Meting API",
	auth: "鉴权",
	fallbackApis: "备用 API",
	local: "本地歌单",
	playlist: "歌单",
	artist: "歌手",
	cover: "封面",
	lrc: "歌词文件",

	// —— 背景壁纸 ——
	switchable: "允许切换",
	playerEnable: "启用视频壁纸",
	common: "通用配置",
	dimOpacity: "压暗不透明度",
	playerMode: "播放顺序",
	titleSize: "标题字号",
	subtitleSize: "副标题字号",
	typewriter: "打字机效果",
	speed: "速度",
	deleteSpeed: "删除速度",
	pauseTime: "停留时间",
	transparentMode: "透明模式",
	enableBlur: "启用模糊",
	blur: "模糊半径",
	waves: "波浪效果",
	gradient: "渐变遮罩",
	height: "高度",
	carousel: "轮播",
	interval: "切换间隔",
	transitionEffect: "过渡效果",
	banner: "横幅模式",
	fullscreen: "全屏模式",
	desktop: "桌面端",
	mobile: "移动端",
	playerUrl: "视频地址",
	opacity: "不透明度",
	cardOpacity: "卡片不透明度",
	zIndex: "层级 (z-index)",

	// —— 特效配置 ——
	sakuraNum: "花瓣数量",
	limitTimes: "触发次数限制",
	size: "尺寸范围",
	min: "最小值",
	max: "最大值",
	horizontal: "水平",
	vertical: "垂直",
	rotation: "旋转速度",
	fadeSpeed: "淡出速度",

	// —— 看板娘（Spine / Live2D）——
	model: "模型",
	path: "模型路径",
	scale: "缩放",
	x: "X 偏移",
	y: "Y 偏移",
	corner: "停靠角落",
	offsetX: "水平偏移",
	offsetY: "垂直偏移",
	width: "宽度",
	interactive: "交互",
	enabled: "启用",
	clickAnimations: "点击动画",
	clickMessages: "点击台词",
	messageDisplayTime: "台词停留时间",
	idleAnimations: "待机动画",
	idleInterval: "待机间隔",
	responsive: "移动端适配",
	hideOnMobile: "移动端隐藏",
	mobileBreakpoint: "移动端断点",
	primaryColor: "主色",
	transitionDuration: "过渡时长",
	transitionType: "过渡类型",
	menus: "菜单",
	items: "菜单项",
	align: "对齐",
	tips: "提示语",
	welcomeMessage: "欢迎语",
	messages: "提示语列表",
	offset: "偏移",

	// —— 统计配置 ——
	googleAnalyticsId: "Google Analytics ID",
	microsoftClarityId: "Microsoft Clarity ID",
	umamiAnalytics: "Umami 统计",
	websiteId: "站点 ID",
	scriptUrl: "脚本地址",
	replaysScriptUrl: "录屏脚本地址",
	trackOutboundLinks: "跟踪外链点击",
	collectWebVitals: "收集 Web Vitals",
	replays: "会话录屏",
	sampleRate: "采样率",
	maskLevel: "隐私遮罩",
	maxDuration: "最长录制时长",
	blockSelector: "屏蔽选择器",
	la51Analytics: "51LA 统计",
	Id: "站点 ID",
	sdkUrl: "SDK 地址",
	ck: "CK",
	autoTrack: "自动跟踪",
	hashMode: "Hash 模式",
	screenRecord: "录屏",

	// —— 相册 / 软件推荐 ——
	albums: "相册列表",
	location: "地点",
	date: "日期",
	tags: "标签",
	id: "ID",
	apps: "软件列表",
	visitUrl: "访问地址",
	platform: "平台",
	priceType: "价格类型",

	// —— 打赏 ——
	usage: "使用说明",
	showSponsorsList: "显示打赏名单",
	showComment: "显示评论区",
	showButtonInPost: "文章页显示打赏按钮",
	methods: "打赏方式",
	qrCode: "收款码",
	sponsors: "打赏名单",
	amount: "金额",

	// —— 封面图 ——
	enableInPost: "文章页显示封面",
	randomCoverImage: "随机封面图",
	apis: "图片 API",
	fallback: "备用图片",
	showLoading: "显示加载中",

	// —— 字体 ——
	selected: "启用字体",
	bannerTitleFont: "横幅标题字体",
	bannerSubtitleFont: "横幅副标题字体",
	navbarTitleFont: "导航栏标题字体",
	codeFont: "代码字体",
	subsetFonts: "字体子集化",

	// —— 代码主题 ——
	darkTheme: "暗色主题",
	lightTheme: "亮色主题",
	pluginCollapsible: "代码块折叠",
	lineThreshold: "折叠行数阈值",
	previewLines: "预览行数",
	defaultCollapsed: "默认折叠",
	pluginLanguageBadge: "语言徽标",

	// —— 友链 / 站点图标 ——
	showCustomContent: "显示自定义内容",
	randomizeSort: "随机排序",
};

/**
 * 将英文键名格式化为可读的英文标签：themeColor -> Theme Color，site_url -> Site Url
 */
function prettifyEnglishLabel(key: string): string {
	const spaced = key
		.replace(/([a-z0-9])([A-Z])/g, "$1 $2")
		.replace(/[_-]+/g, " ")
		.trim();
	return spaced
		.split(" ")
		.map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w))
		.join(" ");
}

/**
 * 返回配置字段在「网站配置」表单中的显示标签。
 * zh_CN -> 简体中文标签；zh_TW -> 繁体中文标签；日语 -> 日语标签；俄语 -> 俄语标签；其余 -> 可读英文标签。
 */
export function configFieldLabel(key: string): string {
	const lang = (siteConfig.lang || "en").toLowerCase();

	if (lang === "ja" || lang === "ja_jp")
		return JAPANESE_LABELS[key] || prettifyEnglishLabel(key);
	if (lang === "ru" || lang === "ru_ru")
		return RUSSIAN_LABELS[key] || prettifyEnglishLabel(key);
	if (lang.startsWith("zh_tw"))
		return ZH_TW_LABELS[key] || prettifyEnglishLabel(key);
	if (lang.startsWith("zh")) return ZH_LABELS[key] || prettifyEnglishLabel(key);

	return prettifyEnglishLabel(key);
}
