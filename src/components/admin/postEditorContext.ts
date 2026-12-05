/** 后台文章编辑器三栏共享的状态/动作契约（Svelte context 键与类型定义） */

import { getContext } from "svelte";

/** 左侧表单分组 */
export type FormGroup = "essential" | "publish" | "seo" | "advanced";

/** 右侧目录条目 */
export interface TocItem {
	level: number;
	text: string;
	lineIndex: number;
}

/** 文章字段：由编辑器容器以 $state 创建，三栏直接双向绑定 */
export interface PostEditorFields {
	title: string;
	author: string;
	category: string;
	description: string;
	content: string;
	slug: string;
	published: string;
	updated: string;
	isDraft: boolean;
	isPinned: boolean;
	image: string;
	/** 文章文件在仓库内的路径；换算图片地址时用来定位相对目录 */
	filePath: string;
	lang: string;
	licenseName: string;
	licenseUrl: string;
	sourceLink: string;
	enableComment: boolean;
	password: string;
	passwordHint: string;
	tagInput: string;
	tags: string[];
}

/** 跨栏共享的 UI 状态与 DOM 引用 */
export interface PostEditorUiState {
	activeTab: "editor" | "preview";
	openGroups: Record<FormGroup, boolean>;
	renderedHtml: string;
	visibleTocLines: number[];
	editorEl: HTMLTextAreaElement | undefined;
	previewEl: HTMLElement | undefined;
	/** 书写区撤销/重做是否可用（由历史栈指针派生） */
	canUndo: boolean;
	canRedo: boolean;
	/** slug 生成后经标题复核通过的一次性成功反馈（约 1.5s 后自动复位） */
	slugVerified: boolean;
	/** 由标题推导的 slug 候选，供用户点选；空数组表示还没生成过 */
	slugCandidates: string[];
	/** slug 候选下拉是否展开 */
	slugMenuOpen: boolean;
	/** 是否在正文编辑器左侧显示行号（配置项，持久化在 localStorage） */
	showLineNumbers: boolean;
}

/** 容器提供、供三栏调用的动作 */
export interface PostEditorActions {
	toggleGroup: (group: FormGroup) => void;
	/** 切换正文行号显示（写回 localStorage） */
	toggleLineNumbers: () => void;
	/** 立即置脏（供标签等不经过主编辑区的操作调用，让 beforeunload 及时生效） */
	markDirty: () => void;
	handleSlugInput: () => void;
	/** 打开 slug 候选下拉（点击输入框时触发） */
	openSlugCandidates: () => void;
	/** 选中某个候选；只在这一刻写入 slug，避免误改 */
	pickSlugCandidate: (value: string) => void;
	normalizeSlug: () => void;
	addTag: () => void;
	removeTag: (index: number) => void;
	handleTagKeydown: (e: KeyboardEvent) => void;
	setTab: (tab: "editor" | "preview") => void;
	insertBold: () => void;
	insertItalic: () => void;
	insertStrikethrough: () => void;
	insertH2: () => void;
	insertH3: () => void;
	insertInlineCode: () => void;
	insertCodeBlock: () => void;
	insertLink: () => void;
	insertImage: () => void;
	insertQuote: () => void;
	insertUl: () => void;
	insertOl: () => void;
	insertDivider: () => void;
	handleEditorScroll: () => void;
	handlePreviewScroll: () => void;
	jumpToToc: (item: TocItem) => void;
	undo: () => void;
	redo: () => void;
}

export interface PostEditorContextValue {
	state: PostEditorFields & PostEditorUiState;
	actions: PostEditorActions;
}

/* 上下文键用字符串，不用 Symbol：开发态 HMR 或依赖重新预打包时，同一个模块
   可能同时存在两个实例，Symbol 按身份比较会随之分裂，子组件 getContext 拿到
   undefined 并在渲染时抛错——整块编辑区就此不再更新，页面停在载入骨架。
   字符串只比值，实例分裂也不影响查找。 */
export const POST_EDITOR_CONTEXT = "post-editor-context";

/** 取编辑器上下文。缺失时给出可诊断的错误，而不是解构 undefined 的 TypeError。 */
export function requirePostEditorContext(): PostEditorContextValue {
	const value = getContext<PostEditorContextValue | undefined>(
		POST_EDITOR_CONTEXT,
	);
	if (!value) {
		throw new Error(
			"PostEditor context is missing: render this component inside PostEditor",
		);
	}
	return value;
}

/** 从 Markdown 源码提取目录条目（容器与目录栏共用同一实现） */
export function extractTocItems(content: string): TocItem[] {
	return content.split("\n").reduce<TocItem[]>((acc, line, i) => {
		const m = /^(#{1,6})\s+(.+)$/.exec(line);
		if (m && m[2].trim())
			acc.push({ level: m[1].length, text: m[2].trim(), lineIndex: i });
		return acc;
	}, []);
}

/** 目录层级归一化：最浅为 0，其后依次 1、2 */
export function tocDepthLevelFn(level: number, minDepth: number): number {
	return level === minDepth ? 0 : level === minDepth + 1 ? 1 : 2;
}
