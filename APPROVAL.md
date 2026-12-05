# 人工最终审批表

> 本文件与 `todo.md` **严格独立**：`todo.md` 记录待办与失败项（工作台账），本文件只记录
> **已完成、等待人工验收**的交付项。两者不互相引用、不合并。
>
> ## 使用方式
>
> 1. 每完成一项任务，由助手立即追加到本文件对应轮次下，**不由用户补录**。
> 2. 用户验收后，把该项的 `[ ]` 改为 `[x]`。
> 3. 内容以「每轮对话」为单位分组，新轮次追加在末尾，不覆盖历史。
> 4. 「证据」列写可复核的东西（提交哈希 / 验证方式），不写主观描述。

---

## 第 170 轮 · 2026-11-23 19:33

主题：五项界面缺陷修复。

- [x] **1. 编辑器行号栏向上滚动时数字悬空**
      原因：外层裁剪框没有确定高度，`overflow:hidden` 无作用范围。
      证据：外层改为与正文等高（实测 673px），行号 38–64 与正文逐行对齐。

- [x] **2. MDX 复制图标出现多个重叠**
      原因：expressive-code 的 `::after` 已在画图标，额外注入的 SVG 造成双图层。
      证据：删除全部 SVG 注入，实测 `childCount: 1`、`hasSvg: false`、`afterMask: has-mask`。

- [x] **3. 预览分隔线缺失，且不得擅自改透明度**
      原因：上一版擅自把 `--line-divider` 换成 `content-meta 55%`，属于改透明度。
      证据：恢复为前台原值，实测 `border-color: var(--line-divider)`。

- [x] **4. 脏列表颜色用错（savebar-notice）**
      原因：上一版改成 primary 打底 + warning hover，紫黄混搭。
      证据：还原为 Git 历史 `bfc3bedc` 的成对值：`warning 12%` / hover `warning 20%`。

- [x] **5. 焦点框违规——撤销全项目重构**
      原因：助手擅自加了 `.admin-shell` 全局 `:focus-visible` 规则，超出授权范围。
      证据：该 22 行规则已完全删除，`git diff` 确认净变化为纯删除。

---

## 第 171 轮 · 2026-11-23 19:47

主题：四项后续缺陷（转场、分隔线、复制反馈、行号末位）。

- [ ] **1. 行号栏最后四个数字显示不出来**
      原因：行号按换行符计数，正文高度按折行计算，二者相差 68px。
      证据：滚动时同步内层高度为 `scrollHeight`（1521px），滚到底可见 38–64 连续无缺。

- [ ] **2. 转场动画"被阉割"，改时长无效**
      原因：动画类挂上后从不移除，且由 `$effect` 驱动，时序不可控（770ms 才挂上）。
      证据：改为 `applyRoute` 显式触发；实测 t+120 透明度 0.25、t+370 0.92、事件 start+end 均触发。

- [] **3. 正文与标题之间的分隔线**
      **状态：未修好，已记录待重做**（当时误判为"工具栏与正文之间"）。
      证据：改动已回退，详见 `todo.md` 对应条目。（本项不计入验收）
- [x] **4. 复制按钮点击无反应（能复制但无视觉反馈）**
      原因：`navigator.clipboard.writeText()` 抛错时只有 `.then()`、无 `.catch()`，静默失败。
      证据：补 `.catch` + `execCommand` 回退，反馈与写入结果绑定，失败不显示"已复制"。

---

## 第 172 轮 · 2026-11-23 20:13

主题：B4 编辑器宽度、B5 路由转场。

- [x] **1. B4 编辑器宽度：Tabs 与工具栏不参与宽度调整**
      原因：宽度上限设在 `.editor-layout`，整块面板一起被收窄。
      证据：变量移到正文容器；实测 Tabs/工具栏恒为 1210px，正文 1160→696→464px。

- [ ] **2. B5 路由转场：仅前后台互切播放，后台刷新不播**
      证据：`applyRoute(animate)` 参数；实测刷新 `hasAnim: false`、内部导航 t+150 播放、t+600 自动摘除。

---

## 第 174 轮 · 2026-11-23 21:40

主题：三项理解纠正，分隔线按正确对照物重做。

- [x] **1. 预览界面「标题与正文」之间的分隔线（重做，本次位置正确）**
      对照物：前台文章展示页 `src/pages/posts/[...slug].astro:320-324`，非编辑器。
      证据：在 `PostMetaBar` 与正文之间补 `1px dashed var(--line-divider)` + `mt-3 mb-5`；
      实测与前台逐项一致：border `dashed rgba(255,255,255,0.08)`、margin `12px/20px`、同为无封面图时显示。

- [x] **2. 转场动画代码回退到基线**
      要求：直接回退，不再手写修补。
      证据：`AdminEntryVeil` / `AdminDashboard` / `adminConfig` 全部还原至 `10b6950d`；
      唯一保留差异为 `sidebarFlush`（他人改动，非本助手所改）。

---

## 第 175 轮 · 2026-11-23 22:12

主题：数据异常取证、拖拽手柄定位。

- [x] **1. 数据灾难取证（配置与图片疑似被强制回退）**
      结论：助手操作范围仅限 3 个 svelte 文件，未触碰 `src/content/`、`public/`、`src/data/`。
      证据：11 个提交的文件清单可逐条复核；图片时间戳均为项目初始 `2026/10/13`，无恢复痕迹。

- [x] **2. 拖拽手柄贴边**
      原因：手柄挂在 `.editor-layout`，而宽度上限已移到正文容器，手柄随之落到面板边缘。
      证据：手柄 inset 由 `--editor-max-page-width` 纯 CSS 推导；实测正文 1160px 时手柄位于 519/1421。

- [x] **3. 宽度锁死、拖了没反应**
      原因：拖动起点兜底取 `window.innerWidth`（1920），远大于正文实际宽度，首下拖动被 clamp 夹回。
      证据：起点改测 `.editor-field` 真实宽度；实测拖动后变量 100%→860px、正文 1160→903px。

---

## 第 178 轮 · 2026-11-24 18:36

主题：写入「失败即回退」规范、修复预览宽度冲突。

- [x] **1. 新增规范：失败的修改必须回退，禁止手写修补**
      证据：写入 `AGENTS.md` Workflow 第 2 条（后续条目已重编号为 11 条）与 `rules/project-rules.md`。

- [x] **2. 预览界面可拖手柄但预览区不跟随（宽度冲突）**
      原因：预览容器带 Tailwind `max-w-none!`（`!important`），任何 `max-width` 都被压制。
      另：拖动起点只测量 `.editor-field`，预览模式下该元素不存在。
      证据：去掉 `!` 让层叠正常生效 + 起点改测 `.editor-field, .content-preview`；
      实测双向同步：预览拖窄 1160→966 后切编辑为 966，编辑拖宽 966→1160 后切预览为 1160。

---

## 第 179 轮 · 2026-11-24 19:06

主题：工具栏点击导致编辑器滚到底。

- [x] **1. 点击 Markdown 工具栏按钮，编辑器自动滚动到底部**
      原因：插入后先 `focus()` 再 `setSelectionRange()`，浏览器按旧选区执行"滚动到光标可见"。
      证据：新增 `restoreCaret()`（先设选区 → `preventScroll` 聚焦 → 写回 scrollTop）；
      实测 scrollTop 5000→5000（修复前为 5000→21496），光标位置正确；8 个按钮逐个验证未跳动。

---

## 第 180 轮 · 2026-11-24 19:26

主题：恢复并推送前台个人配置。

- [x] **1. profile 配置精简（删除 Gitee、Atom、注释掉的 QQ / RSS）**
      证据：`profileConfig.ts` 只保留 GitHub / Email / Bilibili / NetEase。

- [x] **2. 同步构建产物，避免旧配置回流**
      原因：`admin-config-snapshot.ts` 与 `icons.ts` 是自动生成文件，仍带 Gitee / Atom / RSS。
      证据：运行 `pnpm snapshot` 与 `pnpm icons` 重新生成；确认全库无残留引用。

- [x] **3. squash 合并并推送到 master**
      证据：16 个提交 squash 为 `831fc9ad`，推送 `060f26f8..831fc9ad`；
      远端已同步，源分支内容经 `git diff` 确认差异为零后删除。

---

## 第 182 轮 · 2026-11-24 19:58

主题：建立审批表规范、继续 todo 模块 C。

- [x] **1. 建立独立人工审批表**
      要求：与 `todo.md` 严格隔开、完成即入表、由用户打勾、按对话轮次分组。
      证据：新增 `APPROVAL.md`；规则写入 `AGENTS.md` 第 5 条与 `rules/project-rules.md`。
      提交 `556f08f6`。

- [x] **2. C3 OOBE：卡片居中、站名旁加 Logo、内边距引用组件库**
      原因：Logo 入参此前被 `void` 丢弃（完全不渲染）；卡片靠 `margin: auto 0 4px` 偏移；
      内边距是硬编码 `28px` / `24px 20px 0`。
      证据：提交 `7d04191a`。实测（1600×1000）：
      Logo 已渲染为 `<img>`；卡片 top 244 / bottom 256，垂直居中成立；
      `.oobe` 与 `.sheet` 的 padding 均为 `24px`（= `--admin-gutter` 1.5rem）；
      Logo 与站名间距 `10px`。截图确认 Logo 与「EverMemory's Blog」并排居中。

---

## 第 184 轮 · 2026-11-24 20:21

主题：C1 连续曲线圆角（squircle）落地。

- [x] **1. C1 后台全站 squircle 圆角**
      方案：原生 `corner-shape: squircle`（Chrome/Edge 139+），一条通配规则替代 293 处
      `border-radius` 改写。不支持的浏览器忽略该属性、退回普通圆弧，无需降级代码。
      证据：提交 `645ba9c9`。实测 `.admin-shell *` 的 `corner-shape` 计算值为
      `superellipse(2)`（=squircle），范围限定后台，前台不受影响。
      排除项：17 个正圆元素（`.sidebar-collapse` / `.menu-toggle` / `.user-avatar` /
      `.post-status-dot` / `.tour-icon` / `.stage-seg`）退回 `round`
      （= `superellipse(1)`），实测保持正圆。截图确认头像与状态圆点未变形。

- [ ] **2. C2 通知栏：进度条左右留白**
      原因：`.toast-progress` 原为 `left: 0; right: 0`，填充条顶到卡片圆角边缘、与圆角互相切割。
      证据：提交 `47fce982`。实测 toast 宽 400px，进度条宽 352px，
      左右各内缩 **24px**（= `--admin-gutter`）。截图确认两端不再顶边。

- [ ] **3. C2 通知栏：撤回能力（基础设施 + 按需启用）**
      说明：按确认结果，**只为可逆操作提供撤回**，删除文章是真删（本地 + GitHub 均删），
      不提供假撤回。当前后台经排查**没有可逆的破坏性操作**，因此只落地基础设施：
      `showToast(message, type, duration, undo?)` 支持传入撤回动作，通知渲染撤回按钮，
      带撤回时停留时间自动拉长到 ≥8 秒，撤回失败会提示原因。
      证据：提交 `47fce982`。`toastUndo` 状态、`runToastUndo()`、`.toast-undo` 样式均已就位，
      实测当前页面无撤回按钮（`hasUndoButton: false`），因尚无调用点传入 undo。

---

## 第 185 轮 · 2026-11-24 20:42

主题：模块 D（排查与评估），产出结论不写业务代码。

- [ ] **1. D1 后台目录分类审计**
      问题：`src/components/admin/` 37 个文件中 34 个平铺根目录，与
      `docs/ARCHITECTURE.md` 第 77 行「Domain-grouped components」的约定不符。
      结论：建议按职责分为 `pages/` / `ui/` / `editor/` / `secrets/` / `shell/`，
      分类依据是可验证规则（被引用次数、是否取数、文件名是否含业务词），不是审美。
      证据：`docs/ADMIN_STRUCTURE_AUDIT.md`。**纯结构重整，未改动任何代码**；
      因会动约 30 个 import 路径，建议等功能项收尾后单独提交。

- [ ] **2. D3 后台内部标签页体系可行性评估**
      结论：**不建议实现**。三个硬约束——①`AdminDashboard.svelte` 5663 行单实例巨石，
      页面靠 `{#if}` 切换；②路由锁语义是「同路由只允许一个标签页」，多开会自己锁自己；
      ③草稿按 slug 单键存储，多实例会互相覆盖导致丢数据。
      替代方案：命令面板（解决「找页面慢」）或分屏（解决「同时看两样」），成本约为标签页的 1/10。
      证据：`docs/ADMIN_TABS_EVALUATION.md`。

- [ ] **3. 模块 E 方案评估（E1 / E2 / E3）**
      产出：`docs/MODULE_E_EVALUATION.md`，三项均给出方案、代价、风险与建议顺序，**未写业务代码**。
      - **E1**（环境变量页侧边栏）：建议先做第一步（加侧边栏，复用现有 `SECRET_GROUPS`，纯 UI 低风险）；
        模块化拆分（1417 行 → 容器 + 探针组件）作为第二步。
        查证修正：`secret-io.ts` **直接读写 .env，无 provider 抽象**，「接 KV」需另立一项。
      - **E2**（设置页分流）：24 个配置项，建议按内容/展示内容/外观/行为/集成五类，
        分三步走；最后一步会改 URL，需重定向。
      - **E3**（导出升级为 zip）：现导出仅正文裸 JSON、不含图片、需逐篇串行请求。
        项目已有 `pako`，可手工生成 zip 无需新增依赖；实测文章图片 15 个共 1.14MB。
        建议先做「一次请求聚合」，再加 zip + `manifest.json`（须同时做导入，否则不构成备份）。

---

## 第 188 轮 · 2026-11-24 21:24

主题：E1 环境变量页侧边栏。

- [ ] **1. E1 环境变量页加分组侧边栏（整页展示 + 点击跳转）**
      需求修正：初版做成了「只渲染选中分组」，用户指出**三组内容不多、不需要拆页**，
      改为**整页展示全部组**，侧边栏只作目录、点击滚动定位。
      证据：提交 `c094253a`。实测（1600×1000）：
      侧边栏 3 项（仓库写入 / 后台登录 / 人机验证），宽 218px；三组内容全部渲染；
      点击第 3 组后滚动容器 `.admin-page-body` 的 `scrollTop` 由 0 变为 276，
      且折叠的「人机验证」组被自动展开。
      实现要点：滚动落在组件自己的滚动祖先上（`findScrollParent`），
      不用 `scrollIntoView`——它会连带滚动后台文档层，而 html/body 是 overflow:hidden，
      被程序化滚动后无法恢复；展开折叠组后等两帧再算位置，避免读到旧布局高度。

---

## 第 189 轮 · 2026-11-24 22:20

主题：E3 导出升级为 zip 包 + 导入还原（导入导出同时做）。

- [ ] **1. 自研 zip 读写（打包 + 解包）**
      说明：项目已有 `pako`（deflate），zip 容器格式本身简单（本地头 + 数据 + 中央目录 + 结束记录），
      自写 200 行读写器比新增 jszip 更划算，不扩大打包体积。pako 无类型声明，补了 `src/pako.d.ts`。
      证据：`tests/zip.test.ts` 7 项全绿 —— 往返读写、大文件走 deflate、二进制无损、
      空包、跳过目录条目、非 zip 数据抛错、中文路径 UTF-8。

- [ ] **2. 导出聚合接口 `/api/admin/export-bundle/`**
      原因：旧导出逐篇请求 post-content（24 篇=24 次串行），且**不含图片**，导入后断链。
      证据：实测返回 16 篇文章 + 15 个资源 + manifest v2，1.59 MB，
      `assetMap` 映射正确（`src/content/posts/images/x.avif` → `assets/posts/images/x.avif`）。

- [ ] **3. 导出改为 zip（含 manifest）**
      证据：组装 32 个文件项，1.22 MB → 压缩后 1.18 MB（AVIF 已压缩，96.3% 属正常）。
      **用 Windows 原生 `Expand-Archive` 独立验证解压成功**，32 个文件全部还原，
      图片字节数逐一吻合（77645 / 66916 / 103874）。

- [ ] **4. 导入支持 zip，并向后兼容旧 JSON**
      证据：解析 16 篇文章 + 15 个资源，路径还原正确，manifest 声明数与实际数一致。
      保留 `.json` 分支，否则用户旧备份作废。

- [ ] **5. 资源写入接口（post-asset 新增 POST）**
      说明：原接口只有 GET，无法还原配图。新增 POST 限定在 `src/content/` 与 `public/`，
      生产构建下返回 403（与 save/delete 同一只读假设）。
      证据：实测写入 `src/content/posts/images/__e2e_probe__.txt` 返回 200、内容正确，测试后已删除。

---

## 第 192 轮 · 2026-11-24 23:02

主题：E2 设置页分流（管理类页面移到主侧边栏）。

- [ ] **1. 把相册 / 软件推荐 / 公告 从设置页移到主侧边栏**
      判断依据：这三项在设置页里本质是「条目列表」（相册有 albums 数组、软件推荐有 apps 数组、
      公告有正文），与「改一个开关」不同类；埋在 24 项配置里难找。
      证据：提交 `7e87c66b`。实测侧边栏 10 项，末尾为「相册 / 软件推荐 / 公告」；
      设置页 rail 由 24 项降为 21 项，三项已消失，「友链」保留（它是条目页的开关配置）。
      各自新增独立地址 `/admin/gallery/`、`/admin/apps/`、`/admin/announcement/`；
      **旧地址 `/admin/settings/gallery/` 重定向成功**，标题正确显示「相册」。

- [ ] **2. 不加分组标题**
      用户指出：「侧边栏所有选项都是管理，写『内容管理』毫无意义」。
      已移除该分组标题，并**删掉**为此新增的 `adminContentGroup` i18n 键及五种语言翻译，
      不留无用键。实测页面 `.nav-section-label` 数量为 0。

---

## 第 193 轮 · 2026-11-25 18:27

主题：B1 开屏动画与初始配置不一致（显示不完整）。

- [ ] **1. B1 开屏遮罩统一到 adminConfig 驱动**
      问题（用户指出）：开屏动画显示不完整，与初始配置的动画不一致，两页动画逻辑应复用同一套。
      根因：`AdminEntryVeil` 完全没读配置，硬编码了 `0.95s` 上移 + `1200ms` 拆除 +
      `EverMemory` 站名；而 `adminConfig.pageTransition` 是 `220ms` / `slide-fade`。
      同一个后台两套节奏，遮罩退场显得「没播完就被拆掉」。
      证据：提交 `9530e585`。做法：
      · 新增 `adminConfig.entryVeil`（enable / effect / duration），effect 与 duration
        **不填即跟随 pageTransition**，不再有第二套数值；
      · 四种效果（slide-fade / fade / slide / zoom）与后台切页同名同义；
      · 拆除定时改为 `duration + 120ms`，由时长推导，不再写死；
      · 站名改读 `siteConfig.title`，实测显示为「EverMemory's Blog」而非硬编码的「EverMemory」。
      实测（rAF 逐帧采样）：veil 661ms 出现 → 2347ms 开始退场 → 2642ms 移除，
      退场过程 opacity 1→0.88→0.65→0.28→0.04→0、top 0→-4→-42→-88→-624→-1005，**完整播完才移除**。

- [ ] **2. B2 后台页宽度限制：确认早已移除**
      核查结果：`.admin-container` 当前是 `width: 100%`，注释写明「不再设上界」；
      `.admin-content` 注释为「内容区铺满可用宽度，不再设置 max-width 限制」；
      全库搜索 `--admin-max-width` 为空。**无需改动**，此项为历史遗留条目。

- [ ] **3. B3 键盘焦点框：只排查缺失，不做全项目重构**
      实测方法修正：`outline` 只在元素**真正聚焦**时生效，未聚焦时读计算值永远是 `none`——
      我第一轮据此报出「36 类控件无焦点指示」是**误判**。改为「先 focus + 派发 Tab 事件
      进入键盘 modality，再读样式」后重新审计。
      根因：`ui-base.css` 三处 `outline: none` 只配了 `border-color` 变色，
      深色底上对比不足，且 `:focus` 把鼠标点击也算进去。
      修法：拆成两层——`:focus` 保留边框变色（即时反馈），`:focus-visible` 补 2px 主色轮廓；
      并在 `admin.css` 给后台交互元素补一条 `:focus-visible` 轮廓，输入类显式排除以免两层框。
      证据：实测 5 个页面共 **43 类控件，43/43 全部有焦点指示**，
      抽样 outline = `2px solid oklch(0.75 0.14 270)`、`focus-visible=true`。

---

## 第 196 轮 · 2026-11-25 19:00

主题：管理页动画不再独立，与 OOBE 共用同一套。

- [ ] **1. 三处动画合并为一份实现 `src/styles/splash.css`**
      此前是三份各写各的：
      · OOBE（`SetupPage`）自建 `intro-*`（后在 `786c8d69` 被整体删除，等于没有开屏）
      · 后台入口（`AdminEntryVeil`）自建 `entry-*`，硬编码 0.95s / 1200ms，不读配置
      · 后台切页（`AdminDashboard`）自建 `adminView*`，220ms、位移 10px
      · 前台→后台（`Layout.astro`）自建 `#admin-enter-veil` + `.aev-grid`，0.55s
      现在全部改为 `splash-veil` / `splash-grid` / `splash-view-*`，效果名统一为
      slide-fade / fade / slide / zoom，时长统一由 `adminConfig.entryVeil` 下发。
      证据：提交 `0beef1a9`。净减 71 行（+513 / −234），重复实现被删。

- [ ] **2. 修复「动画不完整」的真正成因（两处）**
      · **时长与位移不匹配**：曾把开屏时长设为跟随 `pageTransition.duration`（220ms），
        但切页位移只有 10px、开屏遮罩要位移整屏 1010px——**位移量差 101 倍**，
        共用数值导致单帧跳过 483px，肉眼只看到闪。现改为独立 `entryVeil.duration: 900`。
      · **跳转打断了后半段**：`Layout.astro` 原先只等 320ms（约 60% 行程）就 `location.href`，
        遮罩后 40% 的运动随页面卸载消失。现改为等满 560ms。
      实测（rAF 逐帧）：退场 34 帧、**单帧最大位移 < 300px（0 次跳帧）**、
      实测时长 889ms（配置 900ms）、top 0→-1010、opacity 1→0.0006。

- [ ] **3. 恢复 OOBE 开屏动画**
      说明：OOBE 的 splash 在 `786c8d69` 被有意移除（当时为「减少与前台转场的空白叠加」），
      之后首次配置页完全没有开屏。现已恢复，并与后台入口共用同一份样式与配置；
      从前台转场进入时跳过 320ms 前置静默，避免两段空白叠加（保留当初的修复意图）。

---

## 本轮 · 2026-11-29 管理后台 UI 修复（4 个模块）

主题：文章管理页、媒体库、编辑器的规范对齐与缺陷修复。分支 `feat/posts-page-redesign`。

- [ ] **四.1 悬停按键换图标；「在前台查看」改回「查看」**（提交 `47d5d395`）
      文案由 `postViewInAdmin` 改回 `postView`；图标由 `visibility-outline-rounded`
      换成 `open-in-new-rounded`。实测行内按钮为「查看 / 编辑」。

- [ ] **一.1 文章管理页衬线体过粗——实为等宽字体缺 CJK 回退**（提交 `b2a59b76`）
      根因：`.ledger` 用 `--font-mono`，JetBrains Mono / Monaco / Consolas 都无中文字形，
      「已发布」「11个月前」回退到 Windows 默认宋体（衬线），小字号下发虚。
      修法：给等宽栈补 `"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif`。
      证据：1920×1080 截图，账目栏中文与其他中文字形一致。

- [ ] **一.1b 文章列表小字加粗**（提交 `428a6198`）
      `.intro` / `.ledger-time` / 分组头 由 400 提到 500（11–12px 在 1920 下过细）。

- [ ] **二.1 查清参考项目的图床路径设计**
      参考项目（3000 端口）图片 URL 为 `/images/{uuid}.webp` —— 站内绝对路径 + UUID，
      而非本项目的 `./images/xxx` 相对路径。这是「外链困难」的根因。**尚未落地改造**。

- [ ] **二.2 / 二.3 媒体库详情面板按参考项目重写**（提交 `1e21c705`、`bbf40f85`）
      结构：标题「文件预览」→ 大图 → 完整文件名（不截断）→ `2192 × 1233 · 89.56 KB`
      → 引用状态 → [复制链接][替换] → 删除（独立成行、红色文字）。
      几何：透明底、0.869px 左竖线、无圆角（不是卡片），与参考项目实测一致。
      图标：复制 = `content-copy-outline`（双方块），替换 = `upload`（上箭头+托盘），
      删除无图标 —— 全部按参考项目 DOM 里的 Lucide path 对齐。
      新增 `src/utils/image-size.ts`：0 依赖解析 PNG/GIF/JPEG/WebP/AVIF 文件头。
      证据：`2192 × 1233 · 89.56 KB` 实测输出；面板 `backgroundColor: transparent`、
      `borderLeft: 0.869565px`、`borderRadius: 0px`。

- [ ] **二.3 图标实心规范**（提交 `4d7ad624`、`bbf40f85`）
      按 `docs/ADMIN_UI.md` §7a：实心只编码选中状态。
      侧边栏 `image` / `image-outline-rounded`；
      视图切换 `grid-view` / `grid-view-outline`、`view-list` / `view-list-outline`。
      视图切换按钮文字色由 `--deep-text` 改 `--primary`（参考项目实测主色）。

- [ ] **一.4 / 二.3 编辑器与封面共用一个媒体选择器**（提交 `4d7ad624`、`bbf40f85`、`f0f0fbc7`）
      新增 `src/components/admin/MediaPicker.svelte`，两处复用：
      ① 封面字段「从媒体库选择」→ 写入 `./images/name`；
      ② 编辑器「插入图片」→ 打开同一弹窗 → 写入 `![name](./images/name)`
         （原先只插入占位符 `![alt](url)`，用户不知道填什么）。
      弹窗结构对照参考项目 `media-picker.tsx`：标题+关闭、4 列网格、选中即回调、`max-height: 80dvh`。
      证据：弹窗 `1030 × 994`、15 张图加载成功、`gridCols: 4`、无运行时错误。

- [ ] **二.3 媒体库列数变化动画**（提交 `f057afb8`）
      照搬参考项目 `use-media-grid-motion.ts`：侧边栏开合导致列数变化时，
      用 FLIP + Web Animations API 把瓦片的「跳变」改成 320ms 滑动。
      证据：探针捕获 `count: 14`、`dur: 320`、`translate(13px, 0px) → translate(0,0)`。
      注：第一版用 `onMount` 时动画一次未触发（`bind:this` 元素此时为 null），
      改用 `$effect` 后修复。

### 本轮遗留（交接必读）

- 字体加粗任务：用户叫停（有 bug），`PostEditorWritePanel.svelte` 的改动已 `git checkout` 回退，
  未保留。排查结论已写入 `todo.md`，下次不必重走。
- 编辑器「插入图片」的点击链路未做浏览器验证（只验到弹窗能开、图能加载）。
- 媒体库格子尺寸仍随侧边栏开合变化（有 FLIP 动画缓解，未做到尺寸恒定）。
- 二.1 图床绝对路径改造未落地；三（登录页卡片重构）整块未开始。

---

## 本轮 · 2026-11-30 分支收尾与文档校准

主题：把挂起的 `feat/posts-page-redesign` 收进 master，清理仓库卫生，校正与代码不符的文档。

- [ ] **1. 44 个提交 squash 合并进 master**（提交 `5d6431ca`）
      25 文件，+3229 / −164。合并前验证：分支与合并结果的**树哈希完全一致**（`c5ac123e5f…`），
      `git diff feat/... master` 输出为空，25 个暂存文件与分支尖端零差异。
      分支 `feat/posts-page-redesign` 已删除（本地与远端均无残留）。
      证据：`git rev-parse <branch>^{tree}` 与 `git rev-parse master^{tree}` 同值。

- [ ] **2. 合并前全量验证**
      证据：`pnpm test:run` → 24 文件 / 293 用例全通过，退出码 0；
      `pnpm exec astro check` → 307 文件，**0 errors / 0 warnings / 7 hints**，退出码 0。

- [ ] **3. 仓库卫生：调试截图与本地 store 纳入忽略**（提交 `cb51f207`）
      36 张根目录 `.check*.png` / `.media*.png` 等 UI 验收截图 + `.pnpm-store/`（1694 文件 / 34.6MB）
      写入 `.gitignore`。忽略前后 `git status` 未跟踪项由 39 项降至 3 项。
      注：该 3 项为媒体库调试残留（frontmatter 含绝对路径 `E:\...`、引用图不存在），
      **未提交、未删除**，处置权留给 owner。

- [ ] **4. 文档校准**
      - `docs/ARCHITECTURE.md` 测试章节：原列 4 个测试文件，实际 24 个，已按领域分组补全并标注 293 用例。
      - `HANDOVER.md` 整份重写：面向新接手 AI，覆盖架构、关键模块行号、规则红线、台账体系、
        验证命令、已知问题、已失效的旧说法。
      - `.todo` 中「`admin/index.astro` 缺 `prerender`」一条经核实**不成立**（第 17 行已声明，
        且声明在 `canBootstrap` 调用之前），已勾除并附行号证据。

### 本轮遗留（交接必读）

- 3 个未跟踪文件仍在磁盘：`src/content/posts/huang-gua-bu-hao.md`、
  `images/localhost.avif`、`images/09070f24-….webp`。经核实是媒体库调试产物，**不要提交**。
- 15 个遗留分支未清理（6 个纯备份、7 个已合并但 squash 后非祖先、2 个无 merge base）。
  删除属破坏性操作，需 owner 确认后再动。
- 配置双真相源（43 处编译期 import vs KV 运行时覆盖）仍未解决，见 `todo.md:446-451`。

---

## 本轮 · 2026-12-04 文章编辑器三栏工作台

主题：把 `/admin/posts/edit/` 从「顶栏 + 裸 textarea + 按需抽屉」的表单式编辑器，改为宽屏三栏写作工作台；窄屏保留原抽屉。

- [ ] **1. 三栏布局落地**（提交 `01076aa2`）
      改动文件 `src/components/admin/PostEditor.svelte`（+96 / −5）。
      宽屏（编辑卡片 CSS 宽 ≥1100px）左栏常驻「内容结构/目录」、中栏写作画布、
      右栏常驻「文章信息/属性表单」；顶栏「基本信息/目录」按钮在三栏态隐藏。
      窄屏退回单栏 + 原左右抽屉，按钮恢复。断点按容器 CSS 像素判定，规避后台 `zoom` 分档干扰。
      面板按 `threeColumn` 条件挂载，同一时刻只有一套 FmPanel 实例，避免 taxonomy/标题列表重复请求。
      保留原有保存、草稿自动保存、云同步、删除、导入、拖拽限宽、撤销/重做逻辑。

- [ ] **2. 验证**
      `pnpm exec astro check` → 307 文件，0 errors / 0 warnings / 7 hints；
      Biome 报的 2 处格式问题经 stash 对比确认为 master 既有债务，非本次引入，未改。
      真实页面截图自查（应急令牌换会话，令牌未落盘）：
      1920 视口三栏完整、比例合理（`three-col-wide2.png`）；
      1600 视口三栏正常（`three-col-real.png`）；
      1100 视口退回单栏、点击「文章信息」抽屉正常滑出（`three-col-narrow2.png`）。
      截图位于 `.workbuddy/reviews/`（不入库）。

- [ ] **3. 流程**
      特性分支 `feature/post-editor-three-column` 已 squash 为单提交、ff 合并 master、删除本地分支，
      切回 master 并 pull。工作区两个未跟踪图片为既有媒体库调试残留，未动。

---

## 本轮 · 2026-12-04 编辑页 UI/UX 收尾与块画布

- [ ] **1. 写作区画布承载 + 顶栏文档标题**（提交 `f2625cf1`）
      编辑区与预览区增加比面板更深一档的底色、细边框与圆角，正文不再贴边；
      顶栏接入文档标题（与属性面板双向绑定，空标题不占位，≤1023px 隐藏）。
      真实页面 CDP 探针确认：画布底色 `oklab(0.2876…)`、边框生效、标题 17px。

- [ ] **2. 块化所见即所得画布**（提交 `a97383c1`，12 文件 +552/−5）
      新增第三 tab「画布」（五种语言 + zaku 均补 `postTabCanvas`）。
      新增 `postEditorBlocks.ts`：按空行切块，记录 `trailingBlankLines`，`serializeBlocks`
      往返无损（5 组样例含代码块内空行、连续多空行全部 PASS）。
      新增 `PostEditorBlockCanvas.svelte`：块按 heading/paragraph/quote/list/code/rule 呈现，
      行内粗体/代码/链接被解析渲染；支持选中、上移、下移、删除、内联编辑。
      编辑结果写回 `editorState.content`，复用既有草稿/历史/保存链——底层逻辑未改。
      真实页面验证：49 个块渲染、首块标题正确；点击编辑→改文本→保存后画布更新，
      顶栏转「草稿·未保存」，闭环成立。截图 `block-canvas-real.png`（不入库）。

- [ ] **3. 验证**
      `pnpm exec astro check` → 308 文件，0 errors / 0 warnings / 7 hints。
      dev server 曾僵死（PID 6348，端口只有 TIME_WAIT），`astro dev stop` 清理后重启于 127.0.0.1:4321。

---

## 本轮 · 2026-12-04 编辑页严格对齐样张

- [ ] **1. 四区按样张重做**（提交 `7702d67b`，13 文件 +726/−143）
      对照 `post-editor-cms-workspace.html` 逐项核对后修正：
      顶栏改为「预览 / 保存草稿 / 发布」，发布是唯一实心主色按钮；文档标题与路径（mono）在左，状态点+词居中偏左。
      左栏从「目录」改为「内容结构」：块数统计、＋添加内容块、正文/媒体分组、块项带 ⠿/H/¶/▣ 图标，与画布选中联动。
      中栏 tabs 改为 stage-bar「可视化 / 源码」，默认可视化；画布加封面承载区，块左侧出现 ＋/⠿ 手柄。
      右栏改为「文章 / 块」检查器 tab，文章分组标题改为「组织 / 发布设置 / 路径与检索」，历史版本入口移入检查器底部。
      新增 i18n 词条（结构/添加块/分组/检查器/块属性/视图模式/发布工作流），六种语言齐全。
      底层保存/草稿/云同步/删除/导入逻辑未改：发布与保存草稿都复用 handleSave，仅设置 isDraft。

- [ ] **2. 验证**
      `pnpm exec astro check` → 308 文件，0 errors / 0 warnings / 7 hints。
      真实页面 CDP 探针逐区读取 DOM：顶栏三按钮且发布唯一 primary、左栏 49 块、stage-bar 两项、
      封面区在、49 个块手柄、右栏两 tab、分组名「组织/发布设置/路径与检索」，全部契合。
      截图 `sample-match-final.png`（不入库）。

---

## 本轮 · 2026-12-05 编辑页加载卡顿与渲染中断

- [ ] **1. 定位**（探针：`probe-perf` / `probe-fetch-timing` / `probe-resources` / `probe-longtask` / `probe-switch-post`，均不入库）
      编辑页从导航到内容就绪 4653ms，其中 `load` 之后有 3.0 秒无任何后台请求的空档；
      主线程长任务合计仅 545ms（最长 291ms），排除「同步计算卡死」。
      资源统计（215 请求）锁定最大单项：`@iconify-json/material-symbols/icons.json` 单请求 2971ms。
      另捕获一次硬故障：`PostEditorInspector` 抛 `Cannot destructure property 'state' of 'getContext(...)'`，
      抛出后编辑区（`.block-row` 数恒为 0）不再更新，页面停在载入骨架——即「长时间加载无响应」的表象。

- [ ] **2. 修复**（提交 `fb285f37`，8 文件 +119/−93）
      ①删除 `AdminDashboard.svelte` 里从未被调用的 `toOutlineIcon` 导入——它把整份图标集 JSON
      带进后台包；后台图标本就由 `constants/icons.ts`（构建期内联 SVG）提供，无需这份数据。
      ②`POST_EDITOR_CONTEXT` 由 `Symbol()` 改为字符串键，新增 `requirePostEditorContext()`
      在缺失时给出可诊断错误（避免解构 undefined 的 TypeError）。
      ③左右两栏各套 `<svelte:boundary onerror>`，单个侧栏失败不再拖死书写区。
      ④`loadContent()` 增加无 slug 的早退分支并收尾载入态；正文回源改为按 slug 驱动的 effect，
      同一实例切换文章会重新拉正文（原先只在 `onMount` 拉一次）。
      ⑤`isLoadingContent` 初值改为 `mode === "edit"`，不再先闪一屏空编辑器。
      ⑥补 `material-symbols:publish` 图标数据（发布按钮已在用，图标集此前缺项）。

- [ ] **3. 验证**
      编辑页就绪 4653ms → 1789ms（热缓存 3.5s 内波动，余下为开发态未打包模块图与第三方脚本）；
      资源最大单项 2971ms → 602ms（`va.vercel-scripts` 调试脚本）；异常 0 条。
      SPA 切文章：demo(49 块) → firefly(14 块)，两侧栏与检查器同步重建，无骨架残留。
      `pnpm exec astro check` → 308 文件，0 errors / 0 warnings / 7 hints。
      过程中一次自动保存把 `demo.md` 写短（草稿恢复所致），已 `git checkout` 还原，未进提交。

---

## 本轮 · 2026-12-05 废弃自研块画布，改用已跑通的 MDX 渲染

- [ ] **1. 问题**（提交 `2bdb4a29`，14 文件 +51/−975）
      自建的可视化画布是另写的一套 Markdown 迷你渲染器（只认粗体/行内码/链接），
      真实文章里表格、列表、分隔线、图片、MDX 组件全部漏成原文或结构错位：
      实测 `---` 显示为字面文本、36 行表格只剩管道符、嵌套列表被压平，
      界面上还漏出 HEADING/PARAGRAPH/RULE 这类调试标签。
      而这套渲染是项目**已有**的：`activeTab === "preview"` 走 `/api/admin/preview`
      的真实 MDX 管线，与前台同一实现（MDX 双通道、Icon、代码块复制都是此前做好的）。

- [ ] **2. 做法：删掉自研部分，指向既有实现**
      删除 `PostEditorBlockCanvas.svelte`（367 行）、`postEditorBlocks.ts`（168 行）、
      `PostEditorStructureRail.svelte`（184 行）三者，共 719 行；
      中栏「可视化」直接就是原来跑通的渲染分支（`{@html editorState.renderedHtml}` +
      `PostMetaBar` + `.content-preview/.prose`），标签改为可视化/源码，不再有第三种状态。
      左栏目录改用既有的 `PostEditorTocPanel`（窄屏抽屉里同一个组件），跳转走已跑通的
      `jumpToToc`；右栏去掉依赖假块 id 的「块」tab，只保留 `PostEditorFmPanel` 属性表单。
      同步清掉 12 个随之失效的 i18n 词条（六语言一致）。

- [ ] **3. 顺带修掉的真实缺陷：正文不滚动**
      `.editor-body` 是 grid 却只声明了列、没约束行，隐式行被内容撑到 8044px，
      `.editor-layout` 的 height:100% 跟着内容走并被 `overflow:hidden` 裁掉——
      表现为预览区 `scrollHeight == clientHeight`、目录点击后页面纹丝不动。
      补 `grid-template-rows: minmax(0, 1fr)` 后恢复：预览区 677px 可视、内容 7580px 可滚。

- [ ] **4. 验证（真实页面 CDP，`probe-render-fidelity` / `probe-stage-interaction` / `probe-height-chain`）**
      demo.md 结构预期：17 标题 / 36 表格行 / 52 列表项 / 6 分隔线。
      渲染实测：h2=6 h3=10（+标题栏 h1）· tr=31（36 行减去 5 条表头分隔）· li=52 · hr=6，
      字面 `---` = 0、字面 `|` = 0、调试标签 = 0；左栏目录 17 条、右栏属性表单在。
      交互：默认可视化 → 源码（7388 字符 textarea + 16 个工具按钮）→ 回可视化，
      点目录第 5 条 scrollTop 0 → 2044px 且高亮 1 条。新建页同样正常。
      `pnpm exec astro check` → 307 文件，0 errors / 0 warnings / 7 hints。

---

## 本轮 · 2026-12-05 编辑页回到原有版式（四点 + 去画布）

- [ ] **1. 四点按指令回退**（提交 `5e400649`，10 文件 +51/−92）
      ①文章信息回左栏（17rem），目录回右栏（12rem）；描边改为按位置给（`.workspace-side-start/end`），
      以后换内容不会让描边跑到中间。
      ②历史版本从属性面板移出，外露到顶栏动作区（新建态不出现）。
      ③删掉「保存草稿」按钮，只留「发布」；草稿仍由既有自动落盘（本地 + 云端）负责。
      ④舞台标签「可视化」改回「预览」，与顶栏按钮同名同义。
      同步删除 2 个失效词条（`postSaveDraft`、`postTabVisual`，六语言一致）。

- [ ] **2. 正文去掉画布**（同一次提交）
      `.content-preview` 与 `.editor-field` 原本各有一层边框 + 底色 + 圆角，正文像被装进一张卡片。
      两处一并去掉，正文直接落在面板上；源码框的边界由 `.content-editor` 自己给，不再「框里套框」。

- [ ] **3. 验证（真实页面 CDP `probe-fix4`，未重启服务）**
      栏序 `workspace-side / editor-layout / workspace-side`，左栏标题「文章信息」、右栏标题「目录」17 条；
      顶栏按钮依次「预览 / 历史版本 / 发布」，无「草稿」字样；舞台 tab「[active]预览 / 源码」；
      正文计算样式 border 0px、background 透明、radius 0px。异常 0 条。
      `pnpm exec astro check` → 307 文件，0 errors / 0 warnings / 7 hints。

- [ ] **4. 顶栏去图标 + 三栏拖拽**（提交 `8bcd640b`）
      顶栏按钮改纯文字：`历史版本` / `发布`（发布仍是唯一实心）。多余的「预览」按钮删除——
      中栏的「预览」标签就是它，顶栏不再重复。
      三栏模式手柄改为拖两侧栏：正文铺满中间列（`--editor-max-page-width: 100%`），
      网格列改成 `var(--rail-left) minmax(0,1fr) var(--rail-right)`，手柄落在两栏与正文的交界
      （实测 handleLeft 651 == 左栏右缘 651）。两栏宽度写 localStorage，跨会话记住。
      **踩到的坑**：后台 `.admin-content` 带 `zoom: 1.05`，指针位移是视口像素、栏宽是布局像素，
      不换算则「拖 48px 实际走 65px」。已改为 delta / zoom，并把单栏模式的宽度拖拽一并修正。
      验证：拖左柄 +48 → 栏宽 272→318（= 272 + 48/1.05）；拖右柄 −40 → 192→230；异常 0 条。
      说明：本轮未跑 `astro check`——它会动 `node_modules/.vite`，从而逼停正在运行的服务；
      改为看 HMR 编译输出（仅存量 unused selector 提示）与页面运行期异常（0 条）。
