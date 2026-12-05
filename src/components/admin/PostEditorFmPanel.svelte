<script lang="ts">
import { onMount } from "svelte";
import Icon from "@/components/common/Icon.svelte";
import {
	findTitleConflict,
	loadPostTitles,
	type PostTitleEntry,
} from "@/utils/admin-post-titles";
import { resolveAdminAsset } from "@/utils/admin-asset-url";
import { countWords, readingMinutes } from "@/utils/reading-stats";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import ConfirmDialog from "./ConfirmDialog.svelte";
import DatePicker from "./DatePicker.svelte";
import MediaPicker from "./MediaPicker.svelte";
import { type FormGroup, requirePostEditorContext } from "./postEditorContext";
import Select from "./Select.svelte";

let {
	mode,
	onDelete,
}: {
	mode: "edit" | "create";
	/** 删除入口现在在这页的「危险区」里，不再放顶栏 */
	onDelete?: (trigger?: HTMLElement | null) => void;
} = $props();

const { state: editorState, actions } = requirePostEditorContext();

/** 封面地址输入框：点缩略图时把焦点送进来，代替之前的「点图即删除」 */
let coverInputEl = $state<HTMLInputElement | undefined>();

/** 封面用的媒体选择器：列表与弹窗都在共享的 MediaPicker 里，
    这里只保留开合状态与选中后的写入动作。 */
let mediaPickerOpen = $state(false);
/** 危险区是否已解锁：默认锁住，删除按钮解锁后才出现 */
let dangerUnlocked = $state(false);

/** 选中一张媒体：写进封面字段的是相对路径，前台构建期才解析得动 */
function pickMedia(item: { path: string }) {
	const name = item.path.slice(item.path.lastIndexOf("/") + 1);
	editorState.image = "./images/" + name;
	mediaPickerOpen = false;
}

/**
 * 分类 / 标签候选项：来自后台聚合接口（扫描所有文章 frontmatter + registry 登记）。
 */
let taxonomy = $state<{ categories: string[]; tags: string[] }>({
	categories: [],
	tags: [],
});

/* 已存在标题：用于标题输入框下方的即时红字提示。
   只在本组件首次挂载时拉一次（内部 30s 缓存），失败就静默跳过。 */
let existingTitles = $state<PostTitleEntry[]>([]);

const titleConflict = $derived(
	findTitleConflict(existingTitles, editorState.title, editorState.slug),
);

/* 正文统计：与前台同一口径（reading-time 词数 + 200 词/分钟） */
const wordCount = $derived(countWords(editorState.content));
const minutes = $derived(readingMinutes(wordCount));

/* 标签选择器：结构照搬参考项目 features/tags/components/tag-selector.tsx ——
   单容器承载「已选 chips + 输入框」，点击容器聚焦输入并展开候选，
   候选区宽度与容器一致、最高 12.5rem。 */
let tagOpen = $state(false);
let tagBoxEl = $state<HTMLDivElement | undefined>();
let tagInputEl = $state<HTMLInputElement | undefined>();

onMount(() => {
	void loadPostTitles().then((items) => {
		existingTitles = items;
	});

	void (async () => {
		try {
			const res = await fetch("/api/admin/taxonomy/");
			const data = await res.json();
			if (!data?.success || !Array.isArray(data.entries)) return;
			const categories: string[] = [];
			const tags: string[] = [];
			for (const e of data.entries as { kind: string; name: string }[]) {
				if (e.kind === "category") categories.push(e.name);
				else if (e.kind === "tag") tags.push(e.name);
			}
			categories.sort((a, b) => a.localeCompare(b, "zh"));
			tags.sort((a, b) => a.localeCompare(b, "zh"));
			taxonomy = { categories, tags };
		} catch {
			// 接口不可用时退化为空候选，仍可手输
		}
	})();
});

/** 分类候选：首项是「未分类」空值；旧文章的分类若不在聚合结果里则补一项，避免丢值 */
function categoryOptions(): { value: string; label: string }[] {
	const opts = taxonomy.categories.map((c) => ({ value: c, label: c }));
	if (
		editorState.category &&
		!taxonomy.categories.includes(editorState.category)
	) {
		opts.unshift({ value: editorState.category, label: editorState.category });
	}
	return [{ value: "", label: i18n(I18nKey.postCategoryPlaceholder) }, ...opts];
}

/**
 * 文章语言：用下拉而不是自由输入。
 * 自由输入留下空白字段，也让拼写不一致（zh_cn / zh-CN / zhcn）混进 frontmatter；
 * 这里给常用的几个，其余语言仍可编辑——开机值不在列表里时补进去。
 */
const POST_LANGS: { value: string; label: string }[] = [
	{ value: "zh", label: "中文 (zh)" },
	{ value: "zh-TW", label: "繁體中文 (zh-TW)" },
	{ value: "en", label: "English (en)" },
	{ value: "ja", label: "日本語 (ja)" },
	{ value: "ru", label: "Русский (ru)" },
];

function langOptions(): { value: string; label: string }[] {
	const opts = [...POST_LANGS];
	if (editorState.lang && !opts.some((o) => o.value === editorState.lang)) {
		opts.unshift({ value: editorState.lang, label: editorState.lang });
	}
	return opts;
}

/** 按输入内容过滤候选标签 */
function filteredTags(): string[] {
	const q = editorState.tagInput.trim().toLowerCase();
	return q
		? taxonomy.tags.filter((t) => t.toLowerCase().includes(q))
		: taxonomy.tags;
}

/** 输入内容是否是一个尚不存在的新标签（决定候选区顶部是否显示「创建」项） */
function canCreate(): boolean {
	const q = editorState.tagInput.trim();
	return !!q && !taxonomy.tags.some((t) => t.toLowerCase() === q.toLowerCase());
}

/** 勾选 / 取消勾选：选完清空输入并回到输入框，对应参考的选择后 setSearchTerm("") */
function toggleTag(name: string) {
	const tags = editorState.tags;
	editorState.tags = tags.includes(name)
		? tags.filter((t) => t !== name)
		: [...tags, name];
	editorState.tagInput = "";
	tagInputEl?.focus();
	/* 标签也是文章数据的一部分：立即置脏，让刷新/关闭时的 beforeunload 提示生效，
	   不必等 400ms 的草稿定时器把它带出来。 */
	actions.markDirty();
}

/** 新建标签：先登记到 taxonomy（后台接口），再选中；失败也允许本次使用 */
async function createTag() {
	// 列表里标签统一显示为「#foo」，用户手输时可能带上 #，入库前剥掉
	const name = editorState.tagInput.trim().replace(/^#+/, "");
	if (!name) return;
	try {
		await fetch("/api/admin/taxonomy/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ action: "create", kind: "tag", name }),
		});
	} catch {
		// 登记失败不影响本次编辑
	}
	if (!taxonomy.tags.includes(name)) {
		taxonomy = {
			...taxonomy,
			tags: [...taxonomy.tags, name].sort((a, b) => a.localeCompare(b, "zh")),
		};
	}
	toggleTag(name);
}

/**
 * 新建分类：与 createTag 同一条路径（POST taxonomy → 本地并入 → 选中）。
 * 分类此前只能从已有项里挑，写作时想到新分类只能先去另一页建好再回来。
 */
async function createCategory(name: string) {
	const clean = name.trim();
	if (!clean) return;
	try {
		await fetch("/api/admin/taxonomy/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ action: "create", kind: "category", name: clean }),
		});
	} catch {
		/* 登记失败不影响本次编辑，至少让这篇先归进去 */
	}
	if (!taxonomy.categories.includes(clean)) {
		taxonomy = {
			...taxonomy,
			categories: [...taxonomy.categories, clean].sort((a, b) =>
				a.localeCompare(b, "zh"),
			),
		};
	}
	editorState.category = clean;
}

function handleTagKey(e: KeyboardEvent) {
	if (e.key === "Enter") {
		e.preventDefault();
		const q = editorState.tagInput.trim().replace(/^#+/, "");
		if (!q) return;
		const exact = taxonomy.tags.find(
			(t) => t.toLowerCase() === q.toLowerCase(),
		);
		if (exact) toggleTag(exact);
		else void createTag();
		return;
	}
	if (
		e.key === "Backspace" &&
		!editorState.tagInput &&
		editorState.tags.length
	) {
		editorState.tags = editorState.tags.slice(0, -1);
		return;
	}
	if (e.key === "Escape") tagOpen = false;
}

/** 点击容器与候选区之外时收起 */
function handleDocClick(e: MouseEvent) {
	if (!tagOpen) return;
	if (tagBoxEl && !tagBoxEl.contains(e.target as Node)) tagOpen = false;
}

/** 参考 DatePicker 的 maxDate=serverToday 语义：发布日期/更新日期不允许选未来 */
function localDateStr(d: Date): string {
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const todayStr = localDateStr(new Date());

/**
 * 可见性三态（2026-12-01）。
 *
 * 底层字段没有变，仍是 `draft` 与 `password` 两个——这里只是把它们归并成一个
 * 用户能理解的概念。原先「草稿」开关在发布设置里、「密码」在高级选项里，
 * 两者互相独立，用户很难意识到「填了密码等于文章被锁住」。
 *
 *   published  发布：draft=false 且无密码
 *   protected  仅限密码访问：draft=false 且有密码
 *   private    草稿：draft=true（密码保留但不生效）
 */
type PostVisibility = "published" | "protected" | "private";

/**
 * 选中的可见性。三态是从 draft/password 派生的，但「仅限密码访问」在没有密码时
 * 无法从派生值上反推出来——用户点了它、密码还是空的，派生结果就退回「发布」，
 * 表现为「点了没反应」。所以另存一个显式选择，覆盖派生值。
 */
let visibilityChoice = $state<PostVisibility | null>(null);

const visibility = $derived<PostVisibility>(
	visibilityChoice ??
		(editorState.isDraft
			? "private"
			: editorState.password.trim()
				? "protected"
				: "published"),
);

/** 切到某一态。草稿态保留已有密码，切回受保护态时不必重输。 */
function setVisibility(next: PostVisibility) {
	visibilityChoice = next;
	if (next === "private") {
		editorState.isDraft = true;
		return;
	}
	editorState.isDraft = false;
	if (next === "published") editorState.password = "";
}

/** 分组元数据：key / 标题 / 收起时的字段摘要 */
const GROUPS: { key: FormGroup; title: I18nKey; hint: I18nKey }[] = [
	{
		key: "essential",
		title: I18nKey.postSectionEssential,
		hint: I18nKey.postSectionEssentialHint,
	},
	{
		key: "publish",
		title: I18nKey.postSectionPublish,
		hint: I18nKey.postSectionPublishHint,
	},
	{
		key: "seo",
		title: I18nKey.postSectionSeo,
		hint: I18nKey.postSectionSeoHint,
	},
	{
		key: "advanced",
		title: I18nKey.postSectionAdvanced,
		hint: I18nKey.postSectionAdvancedHint,
	},
];
/** 清除封面前的确认 */
let confirmState = $state<{
	title: string;
	body: string;
	confirmText: string;
	cancelText: string;
} | null>(null);
let confirmResolve: ((ok: boolean) => void) | null = null;

function askConfirm(info: NonNullable<typeof confirmState>): Promise<boolean> {
	confirmState = info;
	return new Promise<boolean>((resolve) => {
		confirmResolve = resolve;
	});
}

function answerConfirm(ok: boolean) {
	confirmState = null;
	const resolve = confirmResolve;
	confirmResolve = null;
	resolve?.(ok);
}
</script>

<svelte:window onclick={handleDocClick} />

<aside class="fm-panel">
	{#each GROUPS as group (group.key)}
		<section class="form-section">
			<button
				type="button"
				class="fm-section-head"
				class:is-open={editorState.openGroups[group.key]}
				aria-expanded={editorState.openGroups[group.key]}
				onclick={() => actions.toggleGroup(group.key)}
			>
				<span class="fm-section-title">{i18n(group.title)}</span>
				{#if !editorState.openGroups[group.key]}
					<span class="fm-section-hint">{i18n(group.hint)}</span>
				{/if}
				<Icon icon="material-symbols:expand-more" class="fm-section-caret" />
			</button>

			{#if editorState.openGroups[group.key]}
				<div class="form-grid">
					{#if group.key === "essential"}
						<div class="form-group">
							<label>
								{i18n(I18nKey.postTitle)}
								<input
									type="text"
									bind:value={editorState.title}
									placeholder={i18n(I18nKey.postTitlePlaceholder)}
									class="ui-input"
									class:ui-input-error={Boolean(titleConflict)}
									aria-invalid={Boolean(titleConflict)}
									aria-describedby={titleConflict ? "post-title-error" : undefined}
								/>
							</label>
							{#if titleConflict}
								<p class="field-error" id="post-title-error" role="alert">
									{i18n(I18nKey.postTitleDuplicate)}
								</p>
							{/if}
							<p class="field-stats">
								{i18n(I18nKey.postStatsLine)
									.replace("{words}", String(wordCount))
									.replace("{minutes}", String(minutes))}
							</p>
						</div>

						<div class="form-group">
							<label>
								{i18n(I18nKey.postSlug)}
							<div class="slug-field">
								<span class="slug-prefix">/posts/</span>
								<input
									type="text"
									bind:value={editorState.slug}
									oninput={actions.handleSlugInput}
									onblur={actions.normalizeSlug}
									onfocus={actions.openSlugCandidates}
									onclick={actions.openSlugCandidates}
									placeholder={i18n(I18nKey.postSlugPlaceholder)}
									class="ui-input"
								/>
								<button
									type="button"
									class="slug-generate"
									class:is-verified={editorState.slugVerified}
									onclick={actions.openSlugCandidates}
									disabled={!editorState.title}
									title={i18n(I18nKey.postSlugGenerate)}
									aria-label={i18n(I18nKey.postSlugGenerate)}
									aria-haspopup="listbox"
									aria-expanded={editorState.slugMenuOpen}
								>
									<Icon
										icon={editorState.slugVerified
											? "material-symbols:check"
											: "material-symbols:refresh"}
									/>
								</button>
								<!-- 候选由标题派生，但**不在点击时写入**：只有选中这一项才赋值。
								     原来的生成按钮会直接覆盖输入框，手写的标识一去不返。 -->
								{#if editorState.slugMenuOpen && editorState.slugCandidates.length > 0}
									<ul class="slug-candidates" role="listbox">
										{#each editorState.slugCandidates as cand (cand)}
											<li>
												<button
													type="button"
													class="slug-candidate"
													role="option"
													aria-selected={cand === editorState.slug}
													onmousedown={(e) => e.preventDefault()}
													onclick={() => actions.pickSlugCandidate(cand)}
												>
													<span class="slug-candidate-text">{cand}</span>
													{#if cand === editorState.slug}
														<Icon icon="material-symbols:check" class="slug-candidate-check" />
													{/if}
												</button>
											</li>
										{/each}
									</ul>
								{/if}
							</div>
						</label>
					</div>

						<div class="form-group">
							<label>
								{i18n(I18nKey.postCategory)}
								<Select
									value={editorState.category}
									options={categoryOptions()}
									placeholder={i18n(I18nKey.postCategoryPlaceholder)}
									onChange={(v) => (editorState.category = v)}
									onCreate={createCategory}
									createLabel={i18n(I18nKey.postCategoryCreate)}
									createPlaceholder={i18n(I18nKey.postCategoryCreatePlaceholder)}
								/>
							</label>
						</div>
{:else if group.key === "publish"}
					<div class="form-group">
						<label>
							{i18n(I18nKey.postAuthor)}
							<input
								type="text"
								bind:value={editorState.author}
								placeholder={i18n(I18nKey.postAuthorPlaceholder)}
								class="ui-input"
							/>
						</label>
					</div>

					<div class="form-group full-width">
						<span class="field-label">{i18n(I18nKey.postVisibility)}</span>
						<div class="visibility-tabs" role="group" aria-label={i18n(I18nKey.postVisibility)}>
							{#each [
								["published", I18nKey.postVisibilityPublic],
								["protected", I18nKey.postVisibilityProtected],
								["private", I18nKey.postVisibilityPrivate],
							] as [value, labelKey] (value)}
								<button
									type="button"
									aria-pressed={visibility === value}
									onclick={() => setVisibility(value)}
								>
									{i18n(labelKey)}
								</button>
							{/each}
						</div>
					</div>

					<!-- 密码就在这里，不放进「高级选项」：选了「仅限密码访问」却不给输入框，
					     等于让用户自己去另一个折叠组里找，那一步谁都不会想到。
					     只在这一态出现——发布或草稿下密码存着也不生效。 -->
					{#if visibility === "protected"}
						<div class="form-group">
							<label>
								{i18n(I18nKey.postPassword)}
								<input
									type="text"
									bind:value={editorState.password}
									placeholder={i18n(I18nKey.postPasswordPlaceholder)}
									class="ui-input"
								/>
							</label>
						</div>

						<div class="form-group">
							<label>
								{i18n(I18nKey.postPasswordHint)}
								<input
									type="text"
									bind:value={editorState.passwordHint}
									placeholder={i18n(I18nKey.postPasswordHintPlaceholder)}
									class="ui-input"
								/>
							</label>
						</div>
					{/if}

					<div class="form-group full-width switch-list">

						<label class="md3-switch">
							<input type="checkbox" bind:checked={editorState.isPinned} />
							<span class="switch-label">{i18n(I18nKey.postPinnedSwitch)}</span>
							<span class="switch-track">
								<span class="switch-thumb"></span>
							</span>
						</label>

						<label class="md3-switch">
							<input
								type="checkbox"
								bind:checked={editorState.enableComment}
							/>
							<span class="switch-label">{i18n(I18nKey.postCommentsSwitch)}</span>
							<span class="switch-track">
								<span class="switch-thumb"></span>
							</span>
						</label>
					</div>
					{:else if group.key === "seo"}
						<div class="form-group full-width">
							<label>
								{i18n(I18nKey.postSummary)}
<textarea
								bind:value={editorState.description}
								placeholder={i18n(I18nKey.postSummaryPlaceholder)}
								class="ui-input"
								rows={2}
							></textarea>
							</label>
						</div>

<div class="form-group full-width">
						<label>
							{i18n(I18nKey.postCover)}
							<div class="cover-block">
								{#if editorState.image}
									<div class="cover-preview">
										<!-- 点图片本身只聚焦地址输入框，不做任何删除。
										     删除只由右下角那个独立按钮触发（见 .cover-clear），
										     并弹确认——之前缩略图和删除按钮挨得太近，
										     点图就清空引用，等于误删封面。 -->
										<!-- src 必须经过 resolveAdminAsset：直接塞 editorState.image 时，
										     相对路径会以当前页面 URL 为基准解析（必然 404），
										     Windows 盘符路径更是浏览器访问不到。
										     换算后统一走 /api/admin/post-asset/，与正文预览同一条链路。 -->
										<img
											src={resolveAdminAsset(editorState.image, editorState.filePath)}
											alt={i18n(I18nKey.postCover)}
											role="presentation"
											onclick={() => coverInputEl?.focus()}
										/>
										<button
											type="button"
											class="cover-clear"
											onclick={async (e) => {
												e.stopPropagation();
												const ok = await askConfirm({
													title: i18n(I18nKey.postCoverClear),
													body: "封面图会从这篇文章移除，图片文件本身不受影响，之后可以重新填地址。",
													confirmText: "清除封面",
													cancelText: "保留",
												});
												if (ok) editorState.image = "";
											}}
											aria-label={i18n(I18nKey.postCoverClear)}
											title={i18n(I18nKey.postCoverClear)}
										>
											<Icon icon="material-symbols:close" />
										</button>
									</div>
								{:else}
									<p class="cover-empty">
										<Icon icon="material-symbols:image-outline" />
										{i18n(I18nKey.postCoverEmpty)}
									</p>
								{/if}
								<input
									type="text"
									bind:this={coverInputEl}
									bind:value={editorState.image}
									placeholder={i18n(I18nKey.postCoverPlaceholder)}
									class="ui-input"
								/>

								<!-- 从媒体库挑一张，避免手打路径。
								     选中后写入相对路径 ./images/xxx，
								     与正文里插入配图的写法一致。 -->
								<button
									type="button"
									class="cover-pick"
									onclick={() => (mediaPickerOpen = true)}
									aria-expanded={mediaPickerOpen}
									aria-haspopup="dialog"
								>
									<Icon icon="material-symbols:image" />
									<span>{i18n(I18nKey.adminMediaPickFromLibrary)}</span>
								</button>
							</div>
						</label>
					</div>

						<div class="form-group">
							<label>
								{i18n(I18nKey.postLang)}
								<Select
									value={editorState.lang}
									options={langOptions()}
									placeholder={i18n(I18nKey.postLangPlaceholder)}
									onChange={(v) => (editorState.lang = v)}
								/>
							</label>
						</div>

						<div class="form-group full-width">
							<label>
								{i18n(I18nKey.postTags)}
								<!-- 结构照搬参考项目 tag-selector.tsx：已选 chips 与输入框同处一个
								     容器，点击容器即聚焦并展开候选；候选区宽度跟随容器、最高 12.5rem。 -->
								<div class="tag-selector" bind:this={tagBoxEl}>
									<div
										class="tag-selector-box"
										role="group"
										onclick={() => {
											tagInputEl?.focus();
											tagOpen = true;
										}}
									>
										{#each editorState.tags as tag, i (tag)}
											<span class="tag-chip">
												<span class="tag-chip-name">#{tag}</span>
												<button
													class="tag-chip-x"
													type="button"
													aria-label={i18n(I18nKey.postTagRemove)}
													onmousedown={(e) => {
														e.preventDefault();
														e.stopPropagation();
														actions.removeTag(i);
													}}
												>
													<Icon
														icon="material-symbols:close"
														class="tag-chip-icon"
													/>
												</button>
											</span>
										{/each}
										<input
											bind:this={tagInputEl}
											type="text"
											class="tag-selector-input"
											bind:value={editorState.tagInput}
											placeholder={editorState.tags.length === 0
												? i18n(I18nKey.postTagPlaceholder)
												: ""}
											aria-expanded={tagOpen}
											onfocus={() => (tagOpen = true)}
											oninput={() => (tagOpen = true)}
											onkeydown={handleTagKey}
										/>
									</div>

									{#if tagOpen}
										<div class="tag-selector-panel">
											<div class="tag-selector-scroll">
												{#if canCreate()}
													<button
														class="tag-option is-create"
														type="button"
														onclick={() => void createTag()}
													>
														<Icon
															icon="material-symbols:add"
															class="tag-option-icon"
														/>
														<span>{editorState.tagInput.trim()}</span>
													</button>
												{/if}
												{#each filteredTags() as t (t)}
													<button
														class="tag-option"
														type="button"
														aria-pressed={editorState.tags.includes(t)}
														onclick={() => toggleTag(t)}
													>
														<span class="tag-option-name">#{t}</span>
														{#if editorState.tags.includes(t)}
															<Icon
																icon="material-symbols:check"
																class="tag-option-icon is-checked"
															/>
														{/if}
													</button>
												{/each}
												{#if !canCreate() && filteredTags().length === 0}
													<p class="tag-option-empty">{i18n(I18nKey.noData)}</p>
												{/if}
											</div>
										</div>
									{/if}
								</div>
							</label>
						</div>
					{:else if group.key === "advanced"}
						<!-- 许可证与来源链接：设一次就不动，收在最后的分组；
						     摘要/封面/语言/标签这些偶尔改的留在 SEO 组。 -->
						<div class="form-group">
							<label>
								{i18n(I18nKey.postLicenseName)}
								<input
									type="text"
									bind:value={editorState.licenseName}
									placeholder={i18n(I18nKey.postLicenseNamePlaceholder)}
									class="ui-input"
								/>
							</label>
						</div>

						<div class="form-group">
							<label>
								{i18n(I18nKey.postLicenseUrl)}
								<input
									type="text"
									bind:value={editorState.licenseUrl}
									placeholder={i18n(I18nKey.postLicenseUrlPlaceholder)}
									class="ui-input"
								/>
							</label>
						</div>

						<div class="form-group full-width">
							<label>
								{i18n(I18nKey.postSourceLink)}
								<input
									type="text"
									bind:value={editorState.sourceLink}
									placeholder={i18n(I18nKey.postSourceLinkPlaceholder)}
									class="ui-input"
								/>
							</label>
						</div>

					<!-- 危险区（仅已有文章）：独立模块。
					     内容平时盖着一层毛玻璃，看得见轮廓、看不清细节；
					     正中央放一个「解锁」按钮，点掉蒙层才能操作。
					     这样既没有把东西藏起来（用户知道那里有），
					     也没有让不可逆的操作随时可点。 -->
					{#if mode === "edit"}
						<section class="danger-module" class:is-unlocked={dangerUnlocked}>
							<header class="danger-module-head">
								<span class="field-label">{i18n(I18nKey.postDangerZone)}</span>
							</header>

							<div class="danger-module-body">
								<!-- 元信息（部分）：只收「发布日期」与「更新日期」。
								     它们决定文章在时间线上的位置，定下之后通常不该再动；
								     标题、标识、分类等日常写作要用的字段仍在原来的分组里。 -->
								{#if dangerUnlocked}
							<div class="form-group">
							<label>
								{i18n(I18nKey.postPubDate)}
								<DatePicker
									value={editorState.published}
									maxDate={todayStr}
									placeholder={i18n(I18nKey.postPubDate)}
									onChange={(v) => (editorState.published = v)}
								/>
							</label>
							</div>

							<div class="form-group">
							<label>
								{i18n(I18nKey.postUpdateDate)}
								<DatePicker
									value={editorState.updated}
									maxDate={todayStr}
									placeholder={i18n(I18nKey.postUpdateDate)}
									onChange={(v) => (editorState.updated = v)}
								/>
							</label>
							</div>
								{/if}
								{#if onDelete}
									<p class="danger-hint">{i18n(I18nKey.postDangerZoneHint)}</p>
									<button
										class="danger-delete"
										type="button"
										onclick={(e) => onDelete?.(e.currentTarget)}
									>
										<Icon icon="material-symbols:delete-outline" />
										{i18n(I18nKey.postDelete)}
									</button>
								{/if}
							</div>

							{#if !dangerUnlocked}
								<!-- 蒙层：毛玻璃 + 居中解锁按钮。点击整块也能解锁，按钮是它的可见入口。 -->
								<button
									class="danger-veil"
									type="button"
									onclick={() => (dangerUnlocked = true)}
									aria-label={i18n(I18nKey.postDangerZoneUnlock)}
								>
									<span class="danger-veil-btn">
										<Icon icon="material-symbols:lock-outline" />
										{i18n(I18nKey.postDangerZoneUnlock)}
									</span>
								</button>
							{/if}
						</section>
					{/if}

					{/if}
				</div>
			{/if}
		</section>
	{/each}
</aside>

<!-- 媒体选择器：与正文插图共用同一个组件，不各写一份 -->
<MediaPicker
	open={mediaPickerOpen}
	title={i18n(I18nKey.adminMediaPickFromLibrary)}
	onClose={() => (mediaPickerOpen = false)}
	onSelect={pickMedia}
/>

<style>
	/* 作为抽屉内容渲染：外壳（卡片/滚动）由抽屉提供，此处只负责分组排布 */
	.fm-panel {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	/* 分组在卡片内以分隔线区分，不再各自成卡 */
	.form-section {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.form-section + .form-section {
		padding-top: 1rem;
		border-top: 1px solid var(--line-color);
	}

	/* 分组折叠头：整行可点，收起时显示字段摘要提示 */
	.fm-section-head {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		width: 100%;
		padding: 0;
		background: none;
		border: none;
		cursor: pointer;
		font-family: inherit;
		text-align: left;
		color: var(--deep-text);
	}

	.fm-section-title {
		font-size: 0.9375rem;
		font-weight: 600;
		white-space: nowrap;
	}

	.fm-section-hint {
		flex: 1;
		min-width: 0;
		font-size: 0.75rem;
		color: var(--content-meta);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* caret 由 Icon 子组件渲染，需 :global 才能命中 scoped 样式 */
	.fm-section-head :global(.fm-section-caret) {
		flex: none;
		margin-left: auto;
		font-size: 1.25rem;
		color: var(--content-meta);
		transition: transform 0.2s ease;
	}

	.fm-section-head.is-open :global(.fm-section-caret) {
		transform: rotate(180deg);
	}

	.fm-section-head:hover .fm-section-title,
	.fm-section-head:hover :global(.fm-section-caret) {
		color: var(--primary);
	}

	.fm-section-head:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
		border-radius: var(--radius-sm);
	}

	.form-grid {
		display: grid;
		grid-template-columns: 1fr;
		gap: 1rem;
	}

	.form-group {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	/* 参考 metadata 的 label:text-xs fuwari-text-50(小号灰字);开关识别不到该规则 */
	.form-group > label:not(.md3-switch) {
		font-size: 0.75rem;
		font-weight: 400;
		color: var(--content-meta);
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
	}

	.full-width {
		grid-column: 1 / -1;
	}

	/* ── 字段外观对齐参考 EDITOR_FIELD_CLASS ──
	   h-10 rounded-xl bg-(--fuwari-btn-regular-bg) text-sm,无边框淡底;
	   只覆盖本面板,不动 ui-base 的全局 .ui-input */
	.fm-panel .ui-input {
		height: 2.5rem;
		padding: 0 0.75rem;
		background: var(--btn-regular-bg);
		border: none;
		border-radius: 0.75rem;
		font-size: 0.875rem;
	}

	.fm-panel textarea.ui-input {
		height: auto;
		min-height: 2.5rem;
		padding-block: 0.625rem;
		resize: none;
		line-height: 1.6;
	}

	.fm-panel .ui-input:hover {
		background: var(--btn-regular-bg-hover);
	}

	/* 无边框后失去聚焦提示,补一处主色 ring(与 ui-base 的 focus-within ring 同手法) */
	.fm-panel .ui-input:focus {
		outline: none;
		border: none;
		box-shadow: 0 0 0 3px color-mix(in oklab, var(--primary) 15%, transparent);
	}

	/* ── slug:前缀 + 生成按钮,参考 /post/ + RefreshCw ── */
	.slug-field {
		/* 候选列表相对它定位 */
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.375rem;
	}

	.slug-field .ui-input {
		flex: 1;
		min-width: 0;
	}

	.slug-prefix {
		flex-shrink: 0;
		font-size: 0.875rem;
		color: var(--content-meta);
	}

	/* slug 候选：贴着输入框展开，与 .ui-menu 同色阶同圆角 */
	.slug-candidates {
		position: absolute;
		top: calc(100% + 4px);
		left: 0;
		right: 0;
		z-index: 30;
		max-height: 14rem;
		margin: 0;
		padding: 0.25rem;
		overflow-y: auto;
		overscroll-behavior: contain;
		list-style: none;
		border: 1px solid var(--line-divider);
		border-radius: 0.75rem;
		background: var(--card-bg);
		box-shadow: 0 8px 24px rgb(0 0 0 / 0.18);
	}

	.slug-candidate {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		width: 100%;
		padding: 0.5rem 0.625rem;
		border: none;
		border-radius: 0.5rem;
		background: transparent;
		color: var(--content-meta);
		font-family: var(--font-mono);
		font-size: var(--admin-fs-data, 0.6875rem);
		text-align: left;
		cursor: pointer;
	}

	.slug-candidate:hover {
		background: var(--btn-plain-bg-hover);
		color: var(--deep-text);
	}

	.slug-candidate[aria-selected="true"] {
		color: var(--primary);
	}

	.slug-candidate-text {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.slug-candidate-check {
		flex-shrink: 0;
		font-size: 14px;
	}

	.slug-generate {
		flex-shrink: 0;
		display: grid;
		place-items: center;
		width: 2.5rem;
		height: 2.5rem;
		border: none;
		border-radius: 0.75rem;
		background: var(--btn-regular-bg);
		color: var(--content-meta);
		cursor: pointer;
		transition:
			background-color 0.15s,
			color 0.15s,
			opacity 0.15s;
	}

	.slug-generate:hover:not(:disabled) {
		background: var(--btn-regular-bg-hover);
		color: var(--primary);
	}

	.slug-generate.is-verified,
	.slug-generate.is-verified:hover:not(:disabled) {
		background: var(--btn-regular-bg-hover);
		color: var(--primary);
	}

	.slug-generate:disabled {
		opacity: 0.4;
		cursor: not-allowed;
	}

	/* ── 封面:有图预览 / 无图提示,下方始终保留 URL 输入(媒体库就绪前用文本) ── */
	.cover-block {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	/* 从媒体库选择的按钮：与地址输入框同一行宽度，静音样式，
	   不抢「填地址」这个主路径的注意力。 */
	.cover-pick {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		align-self: flex-start;
		padding: 0.375rem 0.625rem;
		border: 1px solid var(--line-divider);
		border-radius: var(--radius-sm, 0.375rem);
		background: transparent;
		font: inherit;
		font-size: var(--admin-fs-meta, 0.75rem);
		color: var(--content-meta);
		cursor: pointer;
	}

	.cover-pick:hover {
		color: var(--deep-text);
		background: color-mix(in srgb, var(--deep-text) 5%, transparent);
	}



	.cover-preview {
		position: relative;
		aspect-ratio: 16 / 9;
		border-radius: 0.75rem;
		overflow: hidden;
		background: var(--btn-regular-bg);
	}

	.cover-preview img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	.cover-clear {
		position: absolute;
		z-index: 1;
		right: 0.5rem;
		bottom: 0.5rem;
		display: grid;
		place-items: center;
		width: 2rem;
		height: 2rem;
		border: none;
		border-radius: 0.5rem;
		background: rgb(0 0 0 / 0.45);
		color: #fff;
		cursor: pointer;
		backdrop-filter: blur(4px);
		transition: background-color 0.15s;
	}

	.cover-clear:hover {
		background: rgb(0 0 0 / 0.55);
	}

	.cover-empty {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 2.5rem;
		padding: 0 0.75rem;
		border-radius: 0.75rem;
		background: var(--btn-regular-bg);
		font-size: 0.875rem;
		color: var(--content-meta);
	}

	/* ── 危险区：独立模块 + 毛玻璃蒙层 ──
	   它是一块有边界的面板（不是贴在表单末尾的几行），因为里面的东西
	   与日常写作不同类：删除不可逆、且不需要每次写作时都看到细节。 */
	.danger-module {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		margin-top: 1rem;
		padding: 1rem;
		border: 1px solid var(--line-divider);
		border-radius: var(--radius-large);
		overflow: hidden;
	}

	.danger-module-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.danger-module-body {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	/* 蒙层：盖住整个模块内容区，毛玻璃让下面的东西只剩轮廓。
	   用 <button> 承载整块，既满足「点任意处可解锁」，也天然可聚焦、可用键盘触发。 */
	.danger-veil {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		border: none;
		background: color-mix(in oklab, var(--card-bg) 55%, transparent);
		-webkit-backdrop-filter: blur(6px);
		backdrop-filter: blur(6px);
		cursor: pointer;
		z-index: 1;
	}

	.danger-veil:hover .danger-veil-btn {
		background: var(--btn-regular-bg-hover);
		color: var(--deep-text);
	}

	.danger-veil-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		padding: 0.5rem 1rem;
		border-radius: 0.625rem;
		background: var(--btn-regular-bg);
		font-size: 0.8125rem;
		color: var(--content-meta);
		transition:
			background 0.15s ease,
			color 0.15s ease;
	}

	.danger-hint {
		margin: 0;
		font-size: 0.75rem;
		line-height: 1.5;
		color: var(--content-meta);
	}

	.danger-delete {
		color: var(--destructive);
	}

	.danger-delete:hover {
		background: color-mix(in oklab, var(--destructive) 14%, transparent);
	}

	/* 可见性三选一：规格取自 .taxonomy-mode-tabs（同一类「分段选择」控件）。
	   容器底、圆角、按钮高度与选中态配色都照它，不另造一套。 */
	.field-label {
		font-size: 0.75rem;
		font-weight: 400;
		color: var(--content-meta);
	}

	.visibility-tabs {
		display: flex;
		gap: 3px;
		padding: 4px;
		border-radius: 11px;
		background: color-mix(in srgb, var(--btn-regular-bg) 30%, var(--card-bg));
	}

	.visibility-tabs button {
		flex: 1;
		min-height: 32px;
		padding: 0 8px;
		border: none;
		border-radius: 8px;
		background: transparent;
		color: var(--content-meta);
		font-family: inherit;
		font-size: 13px;
		cursor: pointer;
		transition:
			background 0.15s ease,
			color 0.15s ease;
	}

	.visibility-tabs button[aria-pressed="true"] {
		background: var(--btn-regular-bg);
		color: var(--primary);
		font-weight: 500;
	}

	/* ── MD3 Switch 设置列表:三行竖排,文字在左、开关在右 ── */
	.switch-list {
		padding: 0;
	}

	.md3-switch {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		width: 100%;
		min-height: 2.5rem;
		cursor: pointer;
		font-size: 0.8125rem;
		color: var(--deep-text);
		position: relative;
		user-select: none;
	}

	.md3-switch input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		opacity: 0;
		cursor: pointer;
		z-index: 2;
	}

	/* 标题重名的即时提示：跟随 MD3 错误色，字号略小于正文 */
	.field-error {
		margin: 0.375rem 0 0;
		font-size: 0.75rem;
		line-height: 1.4;
		color: var(--destructive);
	}

	/* 输入框进入错误态：边框与聚焦环都换成错误色，不只靠下方红字 */
	:global(.ui-input-error),
	:global(.ui-input-error:focus) {
		border-color: var(--destructive) !important;
		box-shadow: 0 0 0 2px color-mix(in oklab, var(--destructive) 18%, transparent);
	}

	/* 正文字数与预计阅读时长 */
	.field-stats {
		margin: 0.375rem 0 0;
		font-size: 0.75rem;
		line-height: 1.4;
		color: var(--content-meta);
	}

	.switch-track {
		width: 32px;
		height: 18px;
		border-radius: 10px;
		border: 2px solid var(--content-meta);
		background: transparent;
		position: relative;
		transition: all 0.15s cubic-bezier(0.2, 0, 0, 1);
		flex-shrink: 0;
	}

	.switch-thumb {
		position: absolute;
		top: 50%;
		left: 4px;
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--content-meta);
		transform: translateY(-50%);
		transition: all 0.15s cubic-bezier(0.2, 0, 0, 1);
	}

	.md3-switch:hover .switch-track {
		border-color: var(--primary);
	}

	.md3-switch input:checked ~ .switch-track {
		background: var(--primary);
		border-color: var(--primary);
	}

	.md3-switch input:checked ~ .switch-track .switch-thumb {
		/* 轨道内宽 28px（32 - 2×2 边框），12px 圆点右侧留 2px；
		   原来的 18px 让圆点右缘顶到 30px，视觉上贴死右边框 */
		left: 14px;
		width: 12px;
		height: 12px;
		background: white;
	}

	.switch-label {
		line-height: 1;
	}

	/* ── 标签选择器 ──
	   尺寸/层级照搬参考项目 tag-selector.tsx 的 Tailwind 值：
	   容器 min-h-10 / rounded-xl / px-2 py-1.5 / gap-1.5，底 fuwari-btn-regular-bg；
	   chip h-7 / rounded-lg / px-2，底 fuwari-card-bg；
	   候选区 absolute top-full mt-1 w-full rounded-xl，内层 max-h-50 / p-1。 */
	.tag-selector {
		position: relative;
	}

	.tag-selector-box {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.375rem;
		min-height: 2.5rem;
		width: 100%;
		padding: 0.375rem 0.5rem;
		border-radius: 0.75rem;
		background: var(--btn-regular-bg);
		cursor: text;
	}

	.tag-chip {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		height: 1.75rem;
		padding: 0 0.5rem;
		border-radius: 0.5rem;
		background: var(--card-bg);
		color: var(--btn-content);
		font-size: 0.875rem;
	}

	.tag-chip-name {
		max-width: 9.375rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.tag-chip-x {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		padding: 0.125rem;
		border: none;
		border-radius: 999px;
		background: transparent;
		color: inherit;
		cursor: pointer;
	}

	.tag-chip-x:hover {
		background: color-mix(in srgb, var(--deep-text) 8%, transparent);
	}

	.tag-chip-icon {
		font-size: 12px;
	}

	.tag-selector-input {
		flex: 1;
		min-width: 5rem;
		height: 1.5rem;
		border: none;
		outline: none;
		background: transparent;
		color: var(--deep-text);
		font-family: inherit;
		font-size: 0.875rem;
	}

	.tag-selector-input::placeholder {
		color: color-mix(in srgb, var(--content-meta) 70%, transparent);
	}

	.tag-selector-panel {
		position: absolute;
		top: 100%;
		left: 0;
		z-index: 50;
		width: 100%;
		margin-top: 0.25rem;
		border-radius: 0.75rem;
		background: var(--card-bg);
		box-shadow:
			0 0 0 1px var(--input-border),
			0 8px 24px rgb(0 0 0 / 0.18);
	}

	.tag-selector-scroll {
		max-height: 12.5rem;
		overflow-y: auto;
		overflow-x: hidden;
		padding: 0.25rem;
		overscroll-behavior: contain;
	}

	.tag-option {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		width: 100%;
		padding: 0.5rem 0.75rem;
		border: none;
		border-radius: 0.5rem;
		background: transparent;
		color: var(--content-meta);
		font-family: inherit;
		font-size: 0.875rem;
		text-align: left;
		cursor: pointer;
	}

	.tag-option:hover {
		background: color-mix(in srgb, var(--btn-regular-bg) 70%, transparent);
		color: var(--deep-text);
	}

	.tag-option[aria-pressed="true"] {
		color: var(--primary);
	}

	.tag-option.is-create {
		color: var(--primary);
	}

	.tag-option-name {
		flex: 1;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.tag-option-icon {
		font-size: 14px;
		flex-shrink: 0;
	}

	.tag-option-icon.is-checked {
		color: var(--primary);
	}

	.tag-option-empty {
		margin: 0;
		padding: 0.5rem 0.75rem;
		font-size: 0.875rem;
		color: var(--content-meta);
	}
</style>