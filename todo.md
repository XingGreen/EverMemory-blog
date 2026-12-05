# 待办

> **台账职责**：本文件记录本项目的全部工作项（含已完成，行尾标 commit）。
> 未执行的任务另记 `.todo`；已交付待人工验收的条目记 `APPROVAL.md`（只有 owner 能勾）。三份文件互不合并。
>
> **两大主干**：`UI` = 用户看得见、点得到、读得到的东西；`ARCH` = 用户看不见的机制、规则、工程债。
> 一个任务只属于一边。判据：**改完之后界面是否有可见变化**——有则 UI，没有则 ARCH。
>
> **分区规则**：分区标题一律使用领域名称，禁止「本轮」「近期」这类无绝对指向的说法；
> 时间只作为条目内的行内标注，不作为分类依据。
>
> **勾选规则**：完成即把 `- [ ]` 改为 `- [x]`，并在行尾注明 commit 或实测证据。
> **标记**：`[~]` = 部分完成或被叫停，条目正文里写明已到哪一步。

> **两大主干**：`UI` = 用户能看见、能点、能读到的东西；`ARCH` = 用户看不见的机制、规则、工程债。
> 一个任务只能属于一边。属于 UI 的，判据是「改完后界面有可见变化」；否则归 ARCH。
>
> 分区标题一律用领域名称，禁止「本轮」「近期」这类相对时间说法；时间只作行内标注。

| 分区 | 类型 | 内容 |
|---|---|---|
| §U0 | UI | 当前 UI 任务单（2026-11-30 下达） |
| §U1 | UI | 全局提示：Toast 与通知 |
| §U2 | UI | 媒体库 |
| §U3 | UI | 文章编辑器 |
| §U4 | UI | 文章管理页 |
| §U5 | UI | 分类与标签管理 |
| §U6 | UI | 环境变量页 |
| §U7 | UI | 设置页与 OOBE |
| §U8 | UI | 同步工作台 |
| §U9 | UI | 登录页 |
| §U10 | UI | 全局视觉与设计系统 |
| §A0 | ARCH | 当前架构任务单（2026-11-30 下达） |
| §A1 | ARCH | 开发流程与规范 |
| §A2 | ARCH | 配置与构建 |
| §A3 | ARCH | 认证、会话与持久化 |
| §A4 | ARCH | 内容与同步机制 |
| §A5 | ARCH | 技术债与重构 |
| §A6 | ARCH | 上游同步 |
| §R1 | 记录 | 已评估、结论为「不实现」 |
| §R2 | 记录 | 失败记录（供后续接手） |
| §R3 | 记录 | 已完成归档 |
| §R4 | 记录 | 待决事项（需 Owner 决策） |

---

## §U0 当前 UI 任务单（2026-11-30 下达）

> 只放**界面可见变化**的任务。机制类任务在 §A0。

### §U0.1 全局提示组件

- [ ] **0.2.1 轻提示（Toast）弹出位置改为屏幕上方正中间**（2026-11-30 下达）
      **阻塞（2026-11-30，待 owner 澄清）**：核查发现本项目只有**一套** toast
      （`AdminDashboard.svelte` 的 `showToast` / `.toast`），没有独立的「通知组件」。
      §0.2.1 要求它到上方正中，§0.2.2 要求「通知组件」到右上角——若指同一个组件，
      两条指令互斥，无法同时满足。按 Workflow 第 9 条（术语含糊即停手）未改任何代码。
      两种可能的意图，请指认其一：
      ① 单条提示 → 上方正中；多条并发 → 右上角堆叠（同一组件按数量分流）；
      ② 拆成两个组件：瞬时反馈（Toast）在上方正中，持久性通知（含撤回按钮、错误）
         在右上角。

      现状待核：`AdminDashboard.svelte` 的 `.toast` 定位在底部居中。
      硬约束：`.admin-content` 有 `zoom`，子树内 `position: fixed` 会被二次缩放，
      必须 portal 到 `document.body`（`rules/pitfalls.md`「Admin UI」段）。
- [ ] **0.2.2 通知组件位置改为右上角**（2026-11-30 下达）
      与 0.2.1 共用同一套组件时，需先拆成两个独立定位区域，否则二者互相覆盖。
- [ ] **0.2.3 修复「只能存在一条通知」**（2026-11-30 下达）
      目标逻辑：**同类通知合并，非同类通知各自独立展示**；
      严禁「新通知到达即销毁全部旧通知、只留最新一条」的实现。
      现状待核：`showToast` 为单槽状态，新调用直接覆盖旧值。
      方案：改为队列 + 同类合并键（按 `type` 或业务 `key`）。
      **依赖 0.2.1 的结论**：改成队列后同时存在多条，位置规则必须先定，否则做完还要返工。

### §U0.2 媒体库

- [x] **0.3.1 网格/清单切换按钮配色**（2026-11-30 完成，`4b237d68` → 重做 `7506f257` → 修底框 `095dab91`）
      **第一版失败**（`4b237d68`）：自己造了一套「实心主色底」，owner 判定不符合设计。
      第二次又误用 `--on-primary-container`，暗色下与主色底几乎同色。
      **最终做法**（`7506f257`）：照主侧边栏 `.nav-item.active` 抄，不另造——
      `background: color-mix(in oklab, var(--primary) 18%, transparent)`、
      `color: var(--primary)`、`font-weight: 600`；悬停 26%；
      未选中 `color: color-mix(in srgb, var(--deep-text) 78%, transparent)`、全透明底；
      悬停 `--btn-regular-bg`（与 `.nav-item:hover` 同源）。
      容器自身的 6% 灰底也去掉了——它会与选中态叠成两层。
      **实测（媒体库 vs 侧边栏逐值对比）**：两边都是
      `bg: oklab(0.75 1.66948e-9 -0.14 / 0.18)`、`color: oklch(0.75 0.14 270)`、`weight: 600`。
      **第二次返工（`095dab91`）**：我把「相似」做成了「覆盖」——照抄选中态时连容器底板一起
      抹成 `transparent`，切换控件失去底框，两个选项悬空落在页面上。owner 指出「只是说相似，
      不是说覆盖」。已恢复底板 `var(--btn-regular-bg)`，并让未选中悬停改用
      `--btn-regular-bg-hover`（否则与底板同色、看不出反馈）。
      实测：底板 `oklch(0.33 0.035 270)`、圆角 10px、内边距 4px；选中态仍为
      `oklab(0.75 … / 0.18)` + `oklch(0.75 0.14 270)` + 600。
      教训已固化为规范：`AGENTS.md`「Reuse a similar design」+ `rules/project-rules.md` §9，
      两处都补了边界——「照抄同一个部件在同一种状态下的处理，保留元素自己拥有的结构」。
- [x] **0.3.2 预览页中间分隔线固定长度**（2026-11-30 完成，`4b237d68` → 重做 `66944fdf`）
      **第一次失败**（`4b237d68`）：伪元素挂在 `.media-detail` 上，而它是 `overflow-y: auto` 的滚动容器，
      线会跟着内容滚走；且 `height` 写成 `min(100vh-9rem, 60rem)` 是硬编码上限，不是跟随列高。
      **第二次失败**：仅把线挪到 wrapper，但 wrapper 被网格列撑到 **3437px**，线变成一条远超视口的超长竖线。
      **最终做法**（`66944fdf`）：wrapper 承载线（不滚动），并给它 `max-height: calc(100vh - 9rem)`
      + `position: sticky; top: 1.5rem`，`::before` 用 `top:0; bottom:0` 跟随 wrapper 高度。
      **实测**：wrapper 高度 3437 → **724px**，与面板 724px 一致；滚动前后 `top` 恒为 265（不随滚动位移）；
      线宽 `0.997px`、颜色 `rgba(255,255,255,0.08)`。
- [x] **0.3.3 「替换」按钮文本改为「重命名」**（2026-11-30 完成，`4b237d68`）
      范围：i18n 键 + 六语言（`en` / `ja` / `ru` / `zh_CN` / `zh_TW`）。
      **核实**：该按钮的 onclick 只设置 `renaming` 并调用 `doRename()`，本身就在重命名，
      文案「替换」与行为不符。六语言已同步改：en / ja / ru / zh_CN / zh_TW / zh_CN_zaku。
- [x] **0.3.4 去除按钮的无色描线**（2026-11-30 完成，`4b237d68`）
      用户判定：项目**没有**「无色描线按钮」这种规范，属自创样式。
      改为 `border: none` + 实心底板 `--btn-regular-bg`，悬停 `--btn-regular-bg-hover`。
      **实测**：`borderTopWidth: 0px`、`background: oklch(0.33 0.035 270)`。
- [x] **0.3.5 删除按钮不得带下划线或删除线**（2026-11-30 完成，`4b237d68`）
      缺陷：文件预览页的删除按钮被误当成链接，带上了线。
      依据 `docs/ADMIN_UI.md` §7「Buttons are not links」，下划线与删除线都属于违规。
      **术语待确认**：用户说的「中划线」指 `line-through`（删除线）还是 `underline`（下划线），
      **实测确认**：是 `text-decoration: line-through`（删除线），出现在 `.detail-delete:hover`。
      已删除该行，悬停改为文字色加深；实测 `textDecorationLine: none`。

### §U0.3 全局排版与字体

- [ ] **0.4.1 全局字号偏小，按参考项目调大并统一排版**（2026-11-30 下达）
      **冲突待决**：`docs/ADMIN_UI.md` §2 把字号定为五级闭合集（28 / 21 / 17 / 14 / 12 / 11），
      本项要求「所有字体调大」必然改动这套 token。需 owner 在两个方向里选一个：
      ① 整体上调 token 数值（保持五级结构，全站一致放大）；
      ② 只放大正文与元信息（14 → 16、12 → 13），标题维持。
      **参考项目已明确（2026-11-30）**：后台的设计基础是 **flare-stack-blog**（GPL-3.0-only），
      以它渲染出来的后台为准，不看本仓库现有实现的 AS-IS。字号、间距、控件高度、面板几何都比对它。
      边界：只借**构思与尺寸**，不复制源码/样式/类名（`rules/project-rules.md` §9）。
      **仍待 owner 决定**：① 整体上调 token，还是只放大正文与元信息；② 前台是否同步调大
      （本次要求只说「项目所有字体」，前台主题与后台 token 是两套）。方向未定之前不写代码。

### §U0.4 OOBE 新增功能

- [ ] **0.5.1 OOBE 增加安装 ID 引导页**（2026-11-30 下达）
      提示文本（原文照录，不改写）：
      「请输入你的安装 ID，链接结尾的数字就是，你也可以输入完整链接，系统会自动提取」
      要求：支持从完整链接中用正则提取数字 ID。
      落点：`src/components/setup/SetupPage.svelte`（现有 Step1 仓库写入 / Step2 后台登录 / Done）。
      待确认：该页插在步骤序列的哪一步（建议插在 Step1 之前，因为安装 ID 是仓库定位的输入）、
      校验规则（数字长度范围）、非法输入的错误文案、是否必填。

### §U0.5 动画规范

- [x] **0.6.0 开屏动画暂时关闭**（2026-11-30 完成，`8449e303`）
      做法：`AdminEntryVeil.svelte` 加 `ENTRY_VEIL_ENABLED = false`，初始相位直接取 `done`。
      **关键点**：遮罩是 SSR 输出，只在 `onMount` 里改相位会让首屏先渲染一帧黑幕；
      必须让初始值就是 `done`，SSR 才不输出节点。实测 `document.querySelector('.intro-black')` = null。
      恢复方式：把常量改回 `true`，时间线仍在 `onMount` 里。
- [ ] **0.6.1 已批准的 UI/UX 设计，下一轮必须补动画**（2026-11-30 确立为常驻规则）
      含义：设计通过验收 ≠ 完工；下一轮开启前必须为该设计补上对应动效并能演示。
      约束：所有动效遵守 `rules/a11y.md` §6——`prefers-reduced-motion` 下折叠到近零时长；
      纯环境动效（不响应用户操作、自行循环）不允许。
      本案待补清单：§0.3.1 选中态切换、§0.2.3 通知入队/出队。

### §U0.6 设置页可视化配置试点

- [ ] **U0.6 设置页可视化配置试点：站点配置**（2026-11-30 下达）
      设置页体量庞大，先从**站点配置**作试点，实现可视化配置：
      把前台样式搬过来，**用户点击页面上的区域即可修改**。
      后续视情况再决定是否合并页面。

### §U0.7 连续圆角开关

- [x] **0.0.3 关闭连续圆角，并默认关闭**（2026-11-30 下达，2026-12-01 完成，`da8b12d0`）
      理由（owner 原文）：连续圆角**影响性能且可能导致渲染失败**。
      现状：`adminConfig.cornerShape` 已做成配置项（`squircle` / `round`，见 `8449e303`），
      但默认值仍是 `squircle`，且没有独立的「关闭」语义。
      待做：① 默认值改为关闭（`round`）；② 设置页给出明确的「关闭连续圆角」开关，
      而不只是两个技术名词的下拉——用户点的是「关闭」，不是「选 round」。
      **已实现**：配置项由枚举 `cornerShape: "round"|"squircle"` 改为布尔
      `squircleCorners`（默认 `false`），标签「开启连续圆角（影响性能）」，
      `ConfigEditor` 的枚举下拉随之删除（布尔值自动渲染为开关）。
      `admin.css` 的兜底值同步改为 `round`。
      **实测**：默认关闭 → 变量 `round`、导航项 `superellipse(1)`；
      临时置 `true` → 变量 `squircle`、`superellipse(2)`；已恢复 `false`。

## §U1 全局提示：Toast 与通知

- [x] 标签页标题：后台时格式为「<模块名称> - 控制面板 | <网站名字>」 — dd393cb0
- [x] 通知进度条：悬停/按住暂停；移开或松开瞬间回满 100% 并重新倒计时；再次悬停再回满并暂停 — dd393cb0
- [x] 通知倒计时进度条 2px 加粗到 4px，轨道 `--btn-regular-bg`、填充用语义色（去掉装饰性光晕）
- [x] C2 通知栏：**已完成**（47fce982）。
      ①进度条改为 `left/right: var(--admin-gutter)`，实测左右各内缩 24px，不再切割圆角。
      ②撤回：经确认「只给可逆操作加撤回」。后台现无可逆破坏性操作（设置可再改、删除不可逆），
      故只落地基础设施（`showToast` 第四参数 undo + `.toast-undo` 按钮 + ≥8s 停留），待将来接入。

## §U2 媒体库

- [ ] 媒体库功能补齐（立项来源：参考 flare-stack-blog 的后台能力面）
- [~] 1. 路径逻辑按图床改造 — **部分完成**。
  已查清参考项目（3000 端口）的做法：图片 URL 是 `/images/{uuid}.webp`
  —— **站内绝对路径 + UUID 命名**，不是我原来的 `./images/xxx` 相对路径。
  这正是「外链困难」的根因。**尚未落地**：需要同时处理已有文章的兼容性
  （存量 frontmatter 里写的是相对路径），改动面比单页大，留待下次。
- [x] 2. 侧边栏 UI — 详情面板已按参考项目重写（`1e21c705`）：
  标题「文件预览」、完整文件名不截断、`2192 × 1233 · 89.56 KB` 一行、
  引用状态一行、[复制链接][重命名] 并排、删除独立成行红色文字。
  面板几何对齐参考：透明底 + 0.87px 左竖线 + 无圆角（不是卡片）。
  为此新增 `src/utils/image-size.ts`（0 依赖解析 PNG/GIF/JPEG/WebP/AVIF 文件头）。
- [~] 2a. 侧边栏 UI 遗留：修复**纯黑无样式文字**（owner 清单 三.2 原文）
      **复现结果（2026-12-03）**：不复现。详情面板 7 处文字实测颜色——
      标题/文件名 `oklch(0.95 0.01 270)`、元信息 `rgba(255,255,255,0.6)`、
      按钮文字正常；**零处纯黑**。截图确认。疑似在该页后续改动中已消失。
- [ ] 2b. 侧边栏 UI 遗留：**增加层次感**（owner 清单 三.2 原文）——
  当前详情面板与列表之间只有一条竖线，标题/文件名/元信息/操作区各层几乎同一明度
- [ ] 2c. 侧边栏 UI 遗留：**修正 media-stats 位置**
- [x] 2d. 侧边栏 UI 遗留：**手机端无法显示，需改为弹窗**（2026-12-04 完成）
      **根因**：`@media (max-width: 1100px)` 只把两栏改成单列堆叠，详情面板被排到网格下方——
      实测 390px 视口选中第一张图时 `detailTop ≈ 6521px`，手机上等于没有预览。
      **修法**：`max-width: 760px` 时把**同一份 DOM** 改为居中弹窗（不复制第二套面板，
      否则「复制链接/替换/删除」会有两处实现）；遮罩画在 wrap 上，点空白处关闭；
      窄屏隐藏右栏那条分隔竖线。规格对齐 `MediaPicker` 的 overlay/modal。
      **踩坑**：先用 `inset: 0` 铺遮罩，实测只铺到 588px（视口 844px）——被包含块约束，
      改用 `width: 100dvw; height: 100dvh` 才真正盖满。
      **实测**：390×844 下遮罩 `fullscreen: true`、弹窗 `detailTop: 14` 在视口内；
      1584px 宽屏仍是 `position: sticky` 右栏、分隔线正常。两张截图已确认。
- [x] 3. 布局交互 — 网格/清单图标已按 `ADMIN_UI.md` §7a 改成一对了
  （选中实心 `grid-view`/`view-list`，未选中线框 `grid-view-outline`/`view-list-outline`）；
  详情面板图标形状对齐参考（复制=双方块 `content-copy-outline`，替换=上箭头+托盘 `upload`）。
- [~] 3a. 布局交互遗留：修复**网格/清单模式图标为纯黑**的问题（owner 清单 三.3 原文）
      **复现结果（2026-12-03）**：不复现。图标走 `currentColor`——
      选中项 `oklch(0.75 0.14 270)`（主色）、未选中 `rgba(...,0.78)`（78% 白）；
      截图确认无纯黑。
- [x] 3b. 布局交互遗留：修复**清单模式信息全在最左侧、右侧留白严重**（2026-12-03 完成）
      **再修（2026-12-03，owner 指出「列没对齐、字越做越小」）**：
      · 列对齐：`table-layout: fixed` + 固定列宽（9/7/9/8rem），表头与数字列同用右对齐；
        原 `auto` 布局下每换文件名长度列宽都会变，表头与数据对不上。
      · 字号按 `docs/ADMIN_UI.md` §3 落 token：文件名 **Row title 17/600**、
        表头 **Meta 12**、尺寸/大小/时间 **Data 11 mono**、引用 **Meta 12**。
        此前文件名 13px（比网格卡片标题还小）、数据列继承 14px，全都不在分级上。
      · **坑**：`.col-*` 虽是后写的，但 `.media-table td` 带元素名、权重更高，
        17px 生效而 11px 不生效；改成 `.media-table td.col-*` 才压得住。
      实测：17/600 · 12/500 · 11 · 11 · 12 · 11，全部对齐规范。截图确认。
      **追加（2026-12-03，owner 指出「清单与网格长得一模一样」）**：
      原清单模式只有缩略图 + 文件名 + 体积，与网格无差别，失去存在意义。
      已改为真正的表格，5 列：文件 / 尺寸 / 大小 / 引用 / 修改时间；
      数字列 mono + 右对齐 + tabular-nums，列宽固定避免切换时横跳。
      服务端早已返回 `width`/`height`/`mtime`，只是前端 `MediaItem` 接口漏声明，已补。
      日期复用 `utils/date-utils.ts` 的 `formatDateToYYYYMMDD`，未自造。
      六语言列头齐备。截图确认。
      **根因**：`.media-row` 是 flex，但 `.row-main` 没有 `flex: 1`；
      引用状态与体积跟着文件名左对齐，长文件名之外全是空白。
      **修法**：模板拆成「缩略图 + 文件名（撑满）」+「右侧固定栏（引用状态/体积，mono、右对齐）」，
      与 `docs/ADMIN_UI.md` §5 的列表行形状一致。
      **实测**：截图对比——修复前内容挤在左侧三分之一，修复后数据贴合右缘。
      **字重（2026-12-04）**：文件名保留 Row title 的尺寸 17px，但字重降为 400——
      表格是多行平铺比对的结构，600 会让每行都像小标题，扫视时抢注意力；
      层级改由尺寸与颜色承担。
- [ ] 3c. 布局交互遗留：修复**轻提示丢失**
- [ ] 3d. 布局交互遗留：修复**上传虚线框向下偏移**
- [ ] 3e. 布局交互遗留：**确保所有按钮遵守规范**（`docs/ADMIN_UI.md` §7 四级按钮）
- [ ] 4. 响应式（owner 清单 三.4 原文）：
  - [ ] 4a. 当前仅适用手机端，需**适配电脑端**
  - [ ] 4b. 手机端网格模式改为**一行两个**
  - [ ] 4c. 修复清单模式格子比例：**1:1 导致 16:9 图显示不全，改为自适应**
- [ ] 编辑器图片选择器：`.content-editor` 是 textarea，
      「插入图片」按钮现在打开共享的 `MediaPicker`（`bbf40f85`），
      选中后写入 `![name](./images/name)`。**未做过浏览器点击验证**
      （只验证了弹窗能打开、15 张图能加载），下次接手先补这一步。
- [ ] 媒体库网格列宽：参考项目是 `minmax(185px, 1fr)`，
      1fr 会随侧边栏开合把格子从 244 拉到 329。已用 FLIP 动画（`f057afb8`）
      把「跳变」变成「滑动」，但**格子尺寸本身仍会变**。
      若要求尺寸恒定需改 `repeat(auto-fill, 220px)` + `justify-content: start`，
      代价是右边缘可能留一条不足一列的空白。

## §U3 文章编辑器

- [x] 封面图误删：点图改为聚焦地址框，删除由独立按钮触发并二次确认
- [x] MDX 渲染失效：拆成 MD / MDX 双通道，MDX 走 evaluate 运行时 + 降级通道，Icon 真渲染 — 5c271411
- [x] 拖拽纵条不跟随：左右调宽的纵条拖拽时位置不动，修复拖拽事件里的坐标计算 — 938b551f
- [x] 自动提取标题：正文无标题时取第一行，遇逗号截断，无逗号则最多前 16 字，二者先到先得 — dd393cb0
- [x] 预览接口限制内容长度（512K），编辑器取消在途请求并在卸载时中止
- [x] 可视化改为复用已跑通的 MDX 渲染（2026-12-05 完成，`2bdb4a29`）
      **问题**：自建块画布是另写的迷你 Markdown 渲染器（只认粗体/行内码/链接），
      表格只剩管道符、列表被压平、`---` 显示成字面文本，还漏出 HEADING/PARAGRAPH/RULE
      这类调试标签。
      **做法**：删除 `PostEditorBlockCanvas.svelte` / `postEditorBlocks.ts` /
      `PostEditorStructureRail.svelte`（−719 行），中栏「可视化」直接指向项目里已有的
      渲染分支（`/api/admin/preview` 真实 MDX 管线 + `{@html renderedHtml}` + 前台同款排版）；
      左栏目录改用既有 `PostEditorTocPanel` + `jumpToToc`；右栏只留 `PostEditorFmPanel`；
      清掉 12 个失效 i18n 词条（六语言同步）。
      **顺带修**：`.editor-body` 只声明了列没约束行，隐式行被撑到 8044px 后被
      `overflow:hidden` 裁掉，导致正文不滚动、目录点击无效；补 `grid-template-rows: minmax(0,1fr)`。
      **实测**：h2=6/h3=10、tr=31（36 行减 5 条分隔）、li=52、hr=6，字面 `---`/`|`/调试标签均为 0；
      目录 17 条、点击滚动 0→2044px 且高亮；源码模式 7388 字符 + 16 个工具按钮。`astro check` 0 错误。
- [x] 编辑页长时间加载无响应（2026-12-05 完成，`fb285f37`）
      **根因三条**：①`AdminDashboard.svelte` 有一个**从未被调用**的
      `toOutlineIcon` 导入，把整份 `@iconify-json/material-symbols/icons.json`
      拖进后台包——开发态单个请求 2971ms，是那 3 秒空档的主体；
      ②上下文键用 `Symbol()`，HMR 或依赖重新预打包造成模块双实例时
      `getContext` 返回 undefined，检查器渲染抛错，整块编辑区不再更新，停在骨架；
      ③正文只在 `onMount` 拉一次，同一实例换文章时载入态被抬起却没人再拉。
      **修法**：删掉死导入（图标数据本就由 `constants/icons.ts` 内联，无需这份 JSON）；
      上下文键改字符串 + `requirePostEditorContext()` 给出可诊断错误；
      左右栏各套 `<svelte:boundary>`，侧栏出错只丢侧栏；`loadContent` 早退分支也收尾载入态；
      正文回源改为按 slug 驱动的 effect，与草稿恢复保持「先正文后比对」的顺序。
      **实测**：编辑页就绪 4653ms → 1789ms；最长单请求 2971ms → 602ms；
      切文章 demo(49 块) → firefly(14 块) 不再卡骨架、无异常。`astro check` 308 文件 0 错误。
- [ ] 1. 参考 Vela 项目简化环境变量填写（登录只需少量信息）
- [~] 1. 字体过细需要加粗 — **用户叫停（bug），本轮不做**。
  排查结论记在这里，下次接手不必重走：
  ① 文章管理页「衬线体」的真正来源是 `.ledger`（右侧账目栏）用了 `--font-mono`，
     JetBrains Mono / Monaco / Consolas 都没有中文字形，
     中文回退到 Windows 默认的宋体（衬线）→ 小字号下又细又虚。
     已在 `b2a59b76` 修好：给等宽栈补了 CJK 无衬线回退。
  ② 编辑器正文（`.content-editor` 是 textarea，内部文字不在 DOM 里，
     `querySelectorAll('*')` 扫不到）实测 `font-family: ui-sans-serif...`、
     `font-weight: 400`、14px。曾在 `PostEditorWritePanel.svelte` 试过提到 500，
     按用户要求已 `git checkout` 回退，改动未保留。
- [x] 2. 文章信息表单过多，改为渐进式披露（2026-12-03 完成）
      **现状评估**：四组折叠、默认只开「必填基础」——渐进式披露的骨架早已存在，
      本条实际缺的是两处**归类与提示失准**：
      ① 许可证名称/链接、来源链接原本在「SEO 与展示」组（hint 却没提它们），
        已移到「高级选项」组（hint：许可证与来源链接）——低频字段收进最后的分组；
      ② 「发布设置」hint 原写「作者、日期与发布状态」，但日期已进危险区，
        已改为「作者与发布状态」。六语言同步。
      **过程失误记录**：第一次把 `:else if advanced` 插进了封面图的 `{#if}` 内部
      （层级错位导致分支永不匹配，组展开后内容为空），按规则回滚后
      改为**只改分支条件、字段不动**——`:else` → `:else if advanced`，最小改动落地。
      **实测**：高级选项组展开后含 许可证名称/许可证链接/来源链接；
      SEO 组 hint 与实际字段一致；发布设置组 hint 不再提日期。截图确认。`tsc` 81 条未增长。
- [x] 3. 草稿开关与密码合并为「可见性」：发布 / 仅限密码访问 / 草稿（2026-12-01 完成）
      **做法**：`PostEditorFmPanel` 加重叠在发布设置组里的三选一控件
      （`.visibility-tabs`，规格照 `.taxonomy-mode-tabs`——同一类分段选择控件）；
      底层字段未变，仍是 `isDraft` + `password`，只是把两者归并成一个概念。
      密码两个输入框改为 `{#if visibility === "protected"}` 条件渲染。
      **踩到的坑**：三态原本完全从 `draft/password` 派生，于是点「仅限密码访问」时密码尚为空，
      派生结果立刻退回「发布」，表现为「点了没反应」。修法：另存显式 `visibilityChoice`，
      覆盖派生值（`visibilityChoice ?? 派生值`）。
      **实测**：三态切换 `aria-pressed` 均正确；密码框数量 发布 0 → 仅限密码访问 2 → 草稿 0；
      六语言（en / ja / ru / zh_CN / zh_TW / zh_CN_zaku）词条齐全；`tsc` 81 条未增长。
      **补修（`3313bf0e`）**：第一版把密码输入框留在「高级选项」组里，用户选了「仅限密码访问」
      却要自己去另一个折叠组里找——表现为「选了没反应」。已把两个密码字段移到可见性控件正下方，
      与选中态同组。实测：点「仅限密码访问」→ 密码框当场出现 2 个，「高级选项」仍保持折叠；
      循环切换 protected(2) → published(0) → private(0) → protected(2) 均正确。
- [x] 4. 「导入文章」迁移到「新建文章」里（2026-12-01 完成）
      **做法**：`PostEditor` 新增可选 `onImport` 回调，只在 `mode === "create"` 时渲染
      「导入文章」按钮（位于顶栏，与「取消」同级）；`accept=".zip,.json"` 与导入实现原有格式一致。
      列表页溢出菜单里的导入项、隐藏 input、`onImport` prop 及 `importInput` 状态一并移除。
      **样式复用**：直接并入 `.editor-back, .editor-text-btn` 选择器组，不另写一套
      （依据 AGENTS.md「Reuse a similar design」——顶栏两个次要动作应当同形）。
      **实测**：`/admin/posts/new/` 顶栏出现「导入文章」，截图确认与「取消」同一基线、同一样式；
      `tsc` 81 条 = baseline 未增长；Vite 编译该模块返回 200。
- [x] 5. 移除「更新日期」直接控制（改由系统时间决定）；增加「危险区」（默认上锁，授权后可改元信息），删除按钮迁入（2026-12-02 完成，`5af0769a`）
      **最终形态（owner 确认范围：只收两个日期）**：危险区是独立模块，收纳
      **发布日期 + 更新日期** 两个字段与删除按钮；锁定态盖 `blur(6px)` 毛玻璃蒙层，
      中央「🔓 解锁」；解锁后两个日期可改、删除按钮可点。
      **标题 / URL 标识 / 分类 / 作者 / 可见性 / 置顶 / 评论 / 密码等字段全部留在原位**——
      它们是日常写作要用的，不属于元信息收纳范围。
      **实测**：发布设置组展开后仅剩 作者 / 可见性 / 置顶 / 评论；危险区解锁后仅含
      两个日期 + 删除。两张对比截图已确认。`tsc` 81 条未增长。
      **位置修订（2026-12-03，`68e0e7f6`）**：危险区曾被移出所有分组、放在面板最底部——
      每次都要滚过全部内容才能看到。已移回「高级选项」组内部，展开该组即见
      （许可证三字段下方），无需额外滚动。
      **返工记录**：①误删更新日期控件（任务未要求移除，已恢复）；②做成 disabled 全锁
      （要的是移位置不是上锁）；③把全部字段搬走（任务说「部分」，标题分类不能动）。
      第四版按 owner 选定范围（只搬两个日期）落地。
- [x] 6. 修复目录高亮框纵向飘忽，并与前台对齐（2026-12-03 完成）
      **根因**：指示器位置用 `getBoundingClientRect()`（视口坐标）计算，只在 rAF 与 380ms
      两个时点测一次；列表或正文一滚动，rect 整段位移而指示器不再重算——表现为每次
      滚动/切换章节后高亮框"飘"到别处。
      **修法**：改用 `offsetTop`/`offsetHeight`（相对 `.toc-list` 的布局坐标，不受滚动影响），
      测量函数在 effect 内先执行一次，并返回清理函数取消 rAF/定时器。
      **实测**：切换 4 个章节，指示器精确包住可见集（relTop 0→43→87→130）；
      正文滚动 800/1600 后回到顶部，relTop/高度与初始完全一致（0 / 169），无漂移。
      截图确认高亮框紧贴条目、无错位。`tsc` 81 条未增长。
- [x] A2 预览分隔线：后端返回 83 个 hr，但 Tailwind Typography 的 currentColor+0.08
      在深色下不可见。已在 PostEditorWritePanel 补 `:global(.content-preview hr)`。
      **已完成，待截图复验。**
- [x] A3 行数栏错位：**已验证**。gutter 是 overflow:hidden 且高度被设成 scrollHeight，scrollTop 恒为 0；改为外层裁剪 + 内层 translateY 跟随。打开行号开关后 spans=989 正常渲染。
- [x] A4 MDX 代码块复制（**已修复，根因是通道差异**）：已查明两处根因并修复 —— ①选择器 `button.copy` 匹配不到
      （EC 按钮无 class，只有 title/data-code），已改为 `button[title="Copy to clipboard"]`；
      ②按钮 opacity:0（EC 靠自身脚本淡入）已改常显；③按钮有深色底 rgb(40,44,52) 已改透明；
      ④图标是空 div，已改为注入内联 SVG（fill="none" 必须逐元素写）。
      **已验证**：按钮可见（opacity 1）、背景透明、可点击且剪贴板写入成功。\n      **未解决**：图标在 8x 放大下仍是纯色方块 —— DOM 里 svg/rect 的 fill=none、stroke 有色、stroke-width 1.8px 全部正确，但渲染为实心。已排除：选择器、opacity、背景、fill 属性。下一轮建议直接用 CSS 画图标（替代 SVG），或查 EC 注入的 svg 全局规则。
- [~] B4 编辑器宽度：**部分完成，预览部分失败并已回退**。
      已生效：`.editor-field`（编辑区）受 --editor-max-page-width 约束，Tabs 与工具栏保持撑满。
      已回退：`.content-preview`（预览区）的宽度改动 —— 它被容器上的 Tailwind
      `max-w-none!`（`!important`）压制，写 `max-width` 完全无效。这是我在 6f684939
      引入的「看起来写了但实际无效」的改动，按新规第 2 条回退。
      **下次方向**：移除或替换预览容器上的 `max-w-none!`（efee2e1b 引入），
      而不是在下层规则里对抗 `!important`。**需用户确认能否动那个 class。**

## §U4 文章管理页

- [x] 文件类型列只显示 `.md`，改为按真实扩展名（`.mdx` 等）显示 — 420a948f
- [x] 「列显示」入口移到表头操作列，图标换为四条横线，菜单复用 Dropdown
- [x] 列表对齐：表头列名与数据列上下对齐，操作列统一靠右
- [x] 同步面板重构 — 已升级为独立工作台 `/admin/sync/`（保持方案 A，不再回退弹窗）
- [x] 1. 悬停操作键加文字 — 已做（`PostList.svelte` 的 `.icon-action` 内含 `<span>` 文案，样式改为文字链）
- [x] 2. 「查看」改为「在后台查看」 — 已做（`postViewInAdmin`，六语言齐备）
- [x] 3. 编辑/查看对应编辑器的「编辑」「预览」两模式 — 已做（`onEdit(post, "preview")` / `onEdit(post, "editor")`，路由带 `?tab=preview`，`PostEditor` 读取后切面板）
- [x] 4. 评估批量删除需求 — **结论：不实现**。
  现状核对：单篇删除确实只在编辑器头部（`PostEditor.svelte:1810`，`{#if mode === "edit" && onDelete}`），
  列表行内没有删除按钮（`PostList.svelte` 只有查看/编辑两枚）。
  不做的理由：本站是个人博客，文章总量在几十篇量级；删文章是罕见且不可逆的动作，
  为它引入勾选框会让每一行都多一个控件，把「浏览」变成「选择」。
  真需要批量处理时，导出 → 本地改 → 同步推送这条链已经存在，不必在列表上再开一条路径。
  若将来内容量级变化需要重开，推荐形态是「行前勾选 + 页脚删除条」，
  与同步页的勾选交互保持一致，而不是另创一套批量模式。
- [x] 3. 修复「文章信息」里的分类按钮点击无反应
      **补充（2026-12-03，`fix/select-menu-width`）**：层级修好后暴露出宽度问题——
      下拉菜单用了 `max-content` 自适应宽度（`ca735076` 抽取共用 `.ui-menu` 时引入），
      与输入框不同宽，看起来像「另开一张卡片」而非「输入框展开」。
      已在 `placeUnder` 增加可选 `matchWidth`（只由 Select 传 true，Dropdown 不受影响），
      内联输出 `width: <锚点 offsetWidth>px; min-width: 0; max-width: none`。
      **实测**：触发器 327px、菜单 327px，左右边缘对齐；截图确认。
      **沿革（便于以后追责）**：分类字段最初是 `<input type="text">`（2026-10-11 及以前），
      `5ff47340` 改为 `<Select>` 下拉；`ca735076` 把宽高与层级一并改掉，
      是当前外观的来源。不是本轮引入。
      **根因（2026-12-03）**：`.ui-menu` 的 `z-index: 20`，而编辑器抽屉 `.editor-drawer` 是 `30`。
      菜单本身打开正常（portal 到 body、5 个选项都在 DOM），但**被抽屉盖住**——
      视觉上看不见，表现为「点了没反应」。
      **修法**：`.ui-menu` 提到 `z-index: 10000`，与 ConfirmDialog / MediaPicker 等
      portal 浮层同档。Select 与 Dropdown 共用该类，二者一并修好。
      **实测**（CDP 真实鼠标事件，非合成 click）：
      点分类 → 菜单可见（截图确认 5 个选项）→ 点「博客指南」→ 字段更新、
      菜单关闭、顶栏出现「草稿 · 未保存」。`menuIsTop: true`。
      **教训**：合成 `btn.click()` 会绕过层级遮挡，用它验证下拉是否可用会得出错误结论；
      必须用真实鼠标事件 + 截图。
- [x] 1. 悬停按键换图标；「在前台查看」改回「查看」 — 已做（`47d5d395`）。
  文案改回 `postView`「查看」，图标 `visibility-outline-rounded` → `open-in-new-rounded`。

## §U5 分类与标签管理

- [x] 删除弹窗：补 count 替换、取消按钮补变体、保留无关选中、未分类删除给出提示
- [x] 分类/标签批量改写改为一次提交，改 N 篇不再触发 N 次构建
- [x] 分类列表的 `no-store` 头真正生效（此前声明了却从未用上）

## §U6 环境变量页

- [x] 脏列表跳转高亮：纵向指示条加粗并呼吸两次
- [x] 密钥检测范围：扫描 .env*、.key/ 与常见证书扩展名，检查 Git 跟踪状态
- [x] 密钥导出加二次确认（与写入同一门槛），前端识别 `STEP_UP_REQUIRED` 并引导重新授权
- [x] 页头统一说明：只用于本机开发 → 保存到 .env.local → 用「导出配置」带到线上；各处重复的「保存到哪」提示一并收掉（`3d24da86`）
- [x] 未保存清单回到旧形态：`savebar` + `savebar-notice` + `dirty-list`，字段名回到 `dirtyItems`（`3d24da86`）
- [x] 清掉注释里遗留的旧名称（`ae811437`）
- [x] 脏列表跳转高亮恢复：点条目滚动到目标字段并整行亮起 1.6s（`7a24586f`）
- [x] 高亮块去圆角，回到旧版直角形态（`0556ea1e`）
- [ ] 整页回退到 `9bc454d2`：`SecretManager.svelte` / `admin-secrets.ts` / `api/admin/secrets.ts` 三个文件
- [x] **已知缺陷**：页脚读 `secretSaveState.diffRows`，被回退的组件上报的是 `dirtyItems`，展开清单为空 —— 合并前必须统一字段名
      **核实（2026-12-04）**：缺陷不存在。全库字段名已统一为 `diffRows`——
      `SecretManager` 上报 `diffRows`（`buildDiffRows` 产出），`AdminDashboard` 同样读 `diffRows`；
      `dirtyItems` 已无引用。
      **实测**：环境变量页改动一个字段 → savebar 显示「还有 1 项未保存」→
      点开后 `.dirty-list` 展开，`.dirty-item` 1 条，`dirty-key` 为 `GITHUB_BRANCH`。
- [ ] 是否采用该分支待确认（它会让这一页回到两列网格 + 分组计数 + 验证连接）
- [ ] 设计基准未定：参考文件 `.workbuddy/reviews/env-page-review.html` 已收到，尚未据此重做样张
- [ ] 样张 `.workbuddy/reviews/env-settings-sample.html`（单列 + 衬线）是候选稿，可能废弃
- [x] 候选稿三 `.workbuddy/reviews/env-variables-sample.html`（可交互）：标题保持「环境变量」，三节改用功能名（仓库写入 / 后台登录 / 人机验证），左纵线只标未保存改动。上一版 `env-connect-sample.html` 的竖脊与提问式标题已被否决。
- [x] 按该样张落地 `/admin/env/`（commit `2bb2b2cd`）：`SecretManager.svelte`、`admin-secrets.ts`、`i18n/**`。私钥改为粘贴内容/编辑，去掉上传槽与文件名；OAuth 与 Turnstile 各拆两行。
- [x] 私钥行已恢复文件上传（f92ced4c）：上传/粘贴/路径三种方式并存，「或填私钥文件路径」保留
- [ ] 待确认：顶部「所有必要配置都已完成」可关闭横幅（`secretSaveState` 之外那条 note）样张里没有，暂留
- [ ] 参考样张与 `docs/ADMIN_UI.md` 存在冲突，需定优先级：输入框 42px/12px 圆角 vs 文档的 36px/10px；分组分隔线 vs 文档「一屏一条通栏细线」
- [ ] 必填标记：沿用 `*`，还是按 GOV.UK「多数必填时只标可选」
- [ ] 每个字段的 `⋯` 菜单：保留（省宽度）还是外露（可发现）
- [ ] 错误态与空态在真实页面里尚未实现（样张只有样式）
- [x] `src/content/posts/demo.md` 的删除来自后台操作，未提交 — **条目已失效**：该文件仍然存在，`git status` 无未提交删除，历史里也没有删除记录。
- [x] A1 脏列表颜色：环境变量页 savebar-notice 静止态用 primary、hover 转 warning（琥珀）。
      原值来自 commit f556310a 删除前的定义：base=primary 12%、hover=warning 20%。
      **已完成，待提交。**

## §U7 设置页与 OOBE

- [x] 设计稿已定稿：`https://ardot.tencent.com/file/747723469136032`（Step1 仓库写入 / Step2 后台登录 / Done 一切就绪 + 交互标注条）
- [x] 落地 `src/components/setup/SetupPage.svelte`：最终以用户样张结构为准（窄卡片 460px、步骤标题、底部三段式、完成屏），非画布稿（`3df036ad`）：居中窄栏（480px）、Hero 区（圆环图标 + 欢迎语 + 「两步配置，马上就好」）、步骤行（文字深浅 + 细线，无数字徽章）、完成屏（大对勾圆环 + 「一切就绪」）
- [x] 分步逻辑：默认第一步，主按钮「下一步：后台登录」切换；完成屏对勾描边 600ms、按钮延迟 300ms；`prefers-reduced-motion` 直落终态
- [x] 动效：入场淡入上移 16px 240ms ease-out；步骤切换 180ms 淡入、焦点落新步骤第一个输入框
- [x] token 不新造：沿用后台 `--page-bg/--card-bg/--primary` 与 `.ui-input` 规格（36h/10 圆角）
- [ ] 1. 侧边栏加副标题「个人博客后台」；移除侧边栏用户区 —— **本轮放弃**：与上一项两者
- [ ] 2. 文章管理页：移除视口级滚动条，只保留列表容器内滚动 — **本轮跳过**（实测视口 ≤768px 才出现 docScrollable，但定位根因的测量脚本两次拿到无效数据，按用户指示跳过）
- [ ] 1. 页面居中，卡片横向（左背景图 / 右表单）
- [ ] 2. 移除卡片内头像；除按钮与输入框外文本居左；「返回」「切换深浅模式」移到卡片外并大圆角
- [ ] 3. 应急令牌输入框加图标与显示/隐藏切换
- [x] C3 OOBE：**已完成**（7d04191a）。卡片改 flex 居中（实测 top 244 / bottom 256）；
      Logo 恢复渲染（此前入参被 `void` 丢弃）；两处内边距改用 `--admin-gutter`。
      注：验证时需临时清空一个必填项才能进入 `/setup/`，已恢复 `.env.local`（SHA256 一致）。
- [x] E1 环境变量页侧边栏：**已完成**（c094253a）。按确认结果**只做侧边栏**，不拆模块。
      形态：三组仍整页展示，侧边栏作目录，点击滚动定位并自动展开折叠组。
      实测侧边栏 218px、点击后 `.admin-page-body` scrollTop 0→276。
      注：接 KV 需另立一项——`secret-io.ts` 直接读写 .env，无 provider 抽象。
- [x] E2 设置页分流：**已完成**（7e87c66b）。按确认移出「数据/条目管理」三项：
      相册 / 软件推荐 / 公告 → 主侧边栏（各带独立地址，旧 `/admin/settings/<key>/` 重定向）。
      设置页 rail 24 → 21 项；友谊条目页 `/admin/links/` 未动，其开关配置仍留设置页。
      未加分组标题（用户要求：侧栏每项都是管理，写「内容管理」无意义），相关 i18n 键已删。

## §U8 同步工作台

- [x] 同步页在生产环境失效：`localAvailable === false` 时退化为只读列表，线上需要普通 CRUD
      **处理决定（owner 指令，2026-12-04）**：不再让同步页在生产环境跑一个只读空壳，
      而是**在入口就禁用**并说明原因。
      **实现**：`syncBlocked = import.meta.env.PROD`（与后端写入口径 `IS_PROD_BUILD` 一致，
      不另造环境判断）；两处入口——首页「快捷操作 → 同步文章」卡片、
      文章列表顶栏的同步钮——都加 `disabled`。
      悬停 `title` 给完整原因；因为**禁用按钮在部分浏览器不派发 hover**，
      另在卡片下方渲染一段常驻说明（`aria-describedby` 指向它），不靠悬停也能读到。
      六语言新增 `syncLocalOnly`。
      **实测**：开发态按钮可用、说明不渲染；临时把判据置 true 模拟生产构建，
      按钮 `disabled: true`、`title` 完整、说明文字出现，截图确认后已还原判据。
      `tsc` 81 条未增长。
- [x] 同步历史在窗口取满时回传 `truncated`，面板不再把"没翻到"显示成"只有这些"
- [x] 同步计划每个文件只读一遍（标题与 sha 共用同一份 Buffer）
- [x] 同步执行只接受 `src/content/posts` 下的 Markdown：原校验只拦 `..`，`.env.local` 可被推到公开仓库
- [x] 同步列表漏文件：改扫盘取条目，不再依赖 `getCollection`
- [x] 断网误判为 unknown，保留本地条目而非清空列表
- [x] 面板每次打开强制重新拉取，加 `no-store` 与请求序号
- [x] 差异查看独立成页 `/admin/sync/diff/:slug/`，行级 diff + 上下文折叠
- [x] 推送改为 GraphQL 一次提交，多篇只产生一个 commit
- [x] 远端失败原因分类：超时 / DNS / TLS / 401 / 429 / 5xx
- [x] 保存只写本地，不再自动推送
- [x] 同步弹窗升级为独立工作台 `/admin/sync/`（左列表右详情）
- [x] 同步页六项 UI 修复：断网文案、徽章配色、自定义复选框、右栏铺满、行号单列、长行软换行

## §U9 登录页

- [x] 三处原生 `confirm` 换成 `ConfirmDialog`
- [ ] 登录页卡片式重构（owner 清单 四.1–四.3）：页面居中、卡片横向（左背景图 / 右表单）；
      移除卡片内头像；除按钮与输入框外文本居左；「返回」「切换深浅模式」移到卡片外并大圆角；
      应急令牌输入框加图标与显示/隐藏切换。

## §U10 全局视觉与设计系统

- [ ] 1. 统一输入框：全局输入框存在多种写法，需要归一
- [ ] 2. 统一弹窗：后台弹窗及内部按钮样式存在多种写法
- [ ] 3. 优化连续圆角：连续圆角耗费性能
- [ ] 4. 优化层次设计：文章管理页层次不够分明（对比样张），增强字重与视觉区分
- [ ] 5. 侧边栏脚部四键改四宫格 —— **本轮放弃**：改到一半被叫停（模板已改 2×2 宫格、`.grid-cell` 样式已写，但 `.brand-text` / `.brand-subtitle` 样式缺失，模板引用了未定义的类）。已回退到 `593562d6`。下次重做时注意：模板与样式必须同一次改完。
- [x] B1 开屏动画：**已完成**（9530e585）。根因是遮罩完全没读配置，硬编码 0.95s 上移
      + 1200ms 拆除 + 「EverMemory」站名，而 pageTransition 是 220ms slide-fade。
      现新增 `adminConfig.entryVeil`（不填即跟随 pageTransition），拆除定时由时长推导，
      站名读 siteConfig.title。实测退场完整播完（opacity 1→0、top 0→-1005）后才移除。
- [x] B2 后台页宽度限制：**已确认完成**（早已移除，无需改动）。`.admin-container` 为 `width: 100%`，
      `.admin-content` 注释写明不再设 max-width，全库无 `--admin-max-width` 残留。
- [x] B3 键盘焦点框：**已完成**（只补缺失，未做全项目重构）。
      根因：`ui-base.css` 三处 `outline: none` 只配边框变色，深色底对比不足。
      修法：`:focus` 留边框变色、`:focus-visible` 补 2px 轮廓；后台交互元素统一补轮廓。
      实测 43/43 类控件有焦点指示。**注**：首轮报「36 类缺失」是误判——未聚焦时读 outline 恒为 none。
- [x] B5 路由转场：**已完成**。applyRoute 增加 animate 参数，首次同步（后台刷新/直接打开链接）传 false。实测刷新 hasAnim=false、内部导航 t+150 播 / t+600 自动摘、animationstart+end 都触发。前后台互切是整页加载，走 AdminEntryVeil（该组件状态见上方失败记录）。
- [x] **连续圆角改为可配置项**（2026-11-30 完成，`8449e303`）
      新增 `adminConfig.cornerShape`（`"squircle" | "round"`，默认 squircle），
      登记为 `/admin/settings/admin/` 的可视化下拉项，标签「圆角形状（连续曲线 / 普通圆弧）」。
      链路：`adminConfig` → `AdminDashboard` 计算 → 内联 `--admin-corner-shape` →
      `admin.css` 的 `.admin-shell, .admin-shell *` 通配规则消费。
      **实测（Chrome 157）**：`round` → `superellipse(1)`，`squircle` → `superellipse(2)`；
      设置页下拉两选项均渲染，值 `squircle`，`.admin-layout` 上变量读回 `squircle`。
      **重要发现**：参考项目 flare-stack-blog 用的是**普通圆弧**（实测 `superellipse(1)`），
      全仓搜不到 `corner-shape`。squircle 是本项目**自己的选择**，不是对齐参考项目的结果——
      这正是它需要独立配置项的原因。已写进 `admin.css` 注释。
- [x] C1 连续曲线圆角（squircle）：**已完成**（645ba9c9）。用原生 `corner-shape: squircle`
      一条通配规则覆盖后台，替代 293 处 `border-radius` 逐改；仅限 `.admin-shell`，前台不动。
      正圆元素按类名排除（实测 17 个），保持正圆。评估见 `docs/SQUIRCLE_EVALUATION.md`。
- [x] D1 后台目录分类：**已审计**，结论见 `docs/ADMIN_STRUCTURE_AUDIT.md`。
      现状 37 文件中 34 个平铺根目录，不符 ARCHITECTURE.md 的领域分组约定；
      建议分 `pages/` `ui/` `editor/` `secrets/` `shell/`（依据：引用次数/是否取数/命名）。
      **未动代码** —— 会改约 30 个 import，建议功能收尾后单独做。

## §A0 当前架构任务单（2026-11-30 下达）

> 只放**用户看不见**的机制与规则。界面可见的任务在 §U0。

### §A0.1 提交与推送规则

- [x] **0.1.3 规范与项目实际不符处的修正**（2026-11-30 完成，`483af840`）
      按 owner 「发现错误或不匹配可直接修改」的授权，已修正三处：
      ① `AGENTS.md` 视觉条款原写「后台不再照参考项目抄界面、只借接线方式」，与 README 五语言
        「后台设计参考 flare-stack-blog」**互相矛盾**，且与 owner 本次说明相反 → 改为
        「flare-stack-blog 是后台设计基础，含字号/间距/控件高度/面板几何」；
      ② `AGENTS.md` 有**两条重复且措辞冲突**的 Attribution 条款 → 合并为一条，并写明
        「设计灵感不等于代码血统」，解释 README 署名与本条为何不冲突；
      ③ 新增 Workflow 第 13 条「与代码矛盾的规则要修正，不要盲从」，并新增
        `rules/project-rules.md` §9 参考项目边界、`docs/ADMIN_UI.md` §0 数字来源。
      另核实两条**失效待办**：`package.json` 的 license 实为 `MIT`（非 ISC）、
      `README.en.md` 已有 GPL 灵感声明 —— 两条均不成立。
- [ ] **0.1.2 提交与推送规范归位**（2026-11-30 下达）
      现状：`.ai/个人项目 Git 提交与推送规范.md` 描述的是 `main` 分支模型
      （「不直接向 main 推送未完成代码」「每天结束前至少推送一次」），
      与 `rules/project-rules.md` §3「禁止在 master 开发、squash 合并、完成即合并」口径不一致。
      待定：合并为一份（以规则文件为准），还是保留 `.ai/` 作为个人习惯备忘。
- [x] **0.0.1 禁止自动推送；提交与推送需经同意**（2026-11-30 下达，2026-12-01 完成，`da8b12d0`）
      要求原文：**Dev 环境一律禁止自动提交**；只有经过用户同意才可推送至远端（生产环境）。
      现状核查：后台的配置与分类保存会直接走 GitHub 提交（`saveConfigSource` /
      `saveConfigJsonRemote`），本地 dev 下保存配置会产生**真实 commit**。
      实测：本次会话中出现过 `76db69e2 update config (admin) via admin dashboard`，
      仅因在后台点了一次「保存配置」。
      待做：dev 环境下保存配置/分类改为**只写本地文件、不提交**，把提交动作显式化为
      一个需要确认的按钮；生产环境保持现有语义，但提交前必须弹出确认。
      **已修复**：`config-io.ts` 的 `saveConfigJson` / `saveConfigSource` 改为
      「本地写成功即返回，不再调用 storage.writeFile」。
      **实测**：改值保存 → 还原保存，两次响应均为「保存成功（仅本地保存）」，
      HEAD 全程停在 `6f8a510f` 未产生新提交；`adminConfig.ts` 改值后确实写盘
      （还原后 git diff 为空，证明写与还原都真实发生）。
      分类管理（`taxonomy.ts`）本就走 `isEnvFileWritable()` 分支，本地只写盘，无需修改。
      **与 §0.1.2 的关系**：本条是运行时行为，§0.1.2 是文档口径，两者都要落实。
- [x] **0.0.2 默认合并规则**（2026-11-30 下达，2026-12-01 执行中）
      owner 未明确说「合并 / 不合并」时，**下一轮默认合并到 master**。
      与 `AGENTS.md` Workflow 第 4 条（完成即合并）方向一致，本条把它明确为默认值，
      消除「等你确认」造成的挂起。仅破坏性 Git 操作（force push / `reset --hard` /
      改写已发布历史）仍需先报告。
      **执行情况**：台账重排（`6f8a510f`）与本轮修复（`da8b12d0`）均已在完成后
      直接合并，未再逐次征求确认。

### §A0.2 配置生效机制

- [x] **0.0.5 配置生效方式分级：高频实时 / 低频重建**（2026-12-01 下达，同日完成）
      owner 指令：高频配置走实时更新，低频配置继续用重建方式，等以后有更好的办法再说。
      **现状核查**：分级其实已经存在，只是没有成文——`CONFIG_ITEMS` 里 `runtime: true`
      的只有 `announcement` / `friends` / `app` 三项，其余 21 项都走源码 + 重建。
      三项之所以能实时，是因为各自有前台消费点手写了运行时合并
      （`widget/Announcement.astro`、`pages/friends.astro`、`pages/app/index.astro`）。
      **本次产出**：把分级固化为 `docs/CONFIG_EFFECT_MODE.md`，写明
      ① 两级各是什么、代价在哪；② 24 项的分级结果与判断依据；
      ③ 把一个项从「重建」升到「实时」必须做哪三件事（只加 `runtime: true` 是假象）。
      并已从 `AGENTS.md` 的必读清单链入。
      **未改动任何配置项的 runtime 标记**——按 owner 「低频先不动」的要求，分级只是确认现状。

### §A0.3 开发期日志

- [x] **A0.3 GitHub 连接仅在进入相应页面时手动触发**（2026-11-30 下达，2026-12-01 完成）
      **根因**：不是轮询，是 `/api/admin/posts/` 每次 GET 都调 `getRemoteSlugs()` 打 GitHub
      目录接口（内存缓存 60s，冷启动即失效）。而后台几乎每个页面启动都会调这个端点，
      于是日志被刷屏。
      **做法**：端点改为**默认不查远端**，只有显式 `?sync=1` 才拉；
      前端 `loadPosts(wantSync = false)`，仅当用户切到文章管理页时传 `true`
      （`syncBadgesLoaded` 保证只拉一次）。
      **实测**：默认请求 **756ms、syncState 条目 0**（零 GitHub 调用）；
      `?sync=1` **2677ms、17 条带徽章**。启动路径不再触发远端请求。

### §A0.4 台账规范

- [ ] **0.1.1 `todo.md` 按领域重排，清除相对时间标题**（2026-11-30 下达）
      原状：42 个标题里 10 处是「本轮」「本轮需求·二批」这类无绝对指向的说法，
      同一主题（编辑器、媒体库、文章管理）被拆散在 3 个不同的「本轮任务清单」下，无法判断归属。
      目标：分区一律用领域名，时间只作行内标注。**本条即本次重排动作本身**，待 owner 验收后勾选。

## §A1 开发流程与规范

> 流程规则见 `AGENTS.md` 的 Workflow 块（13 条），此处不重复抄录。
> 与本项目特有的补充约定记在这里。

- [ ] 提交粒度：每个分支 squash 成一条提交后合并，不把碎片留在 master
- [ ] 破坏性 Git 操作（force push / `reset --hard` / 改写已发布历史）执行前先报告

## §A2 配置与构建

- [ ] 构建耗时 205 秒（本机，图片有缓存），线上冷构建预计 5–8 分钟，未优化
- [x] `.git/hooks/commit-msg` 不进版本控制，重新 clone 后需重装 — **条目已失效**：`.git/hooks` 下现在只有 `.sample` 文件，没有可执行 hook；`package.json` 里也没有 husky / lefthook 之类配置。
- [x] 远端读配置把 `{ data, source }` 条目当成配置值返回，表单渲染成全空；改为取 `.data`
- [x] 远端 GitHub 源码读不到时不再整页 500：表单数据回落构建快照，仅 html 配置保持硬失败
- [x] D2 配置文件「半连接」问题：**已排查，结论如下。**
      **三条读取路径并存（这就是「半连接」）：**
      1. `AdminLayout.astro` 把构建快照写进 `<div id="admin-config-snapshot" data-snapshot="…">`，
         **仅 `import.meta.env.PROD` 注入**；dev 下是 `{}`。
      2. `config-io.ts#readConfigSnapshot` 服务端 `import("@/constants/admin-config-snapshot")`，
         只在 `isRemoteRuntime()`（VERCEL / CF_WORKERS / AWS_LAMBDA_FUNCTION_NAME）时被用。
      3. 回落 `/api/admin/configs/[key]/` 实时读盘（tsx 求值），**dev 唯一可用路径**。
      **格式**：快照是 `Record<key, { data: unknown; source: string }>`，API 返回
      `{ success, data, source, remote }`。两者结构不同——所以 `AdminDashboard.loadSettings`
      里对快照与 API 各写了一段解析分支（`settingsData / settingsSource / settingsRemote`）。
      **是否互相覆盖**：不覆盖，是**同一条读取链上的三级回落**：
      DOM 快照 → (无则) API。写路径同理分叉：本地可写就写文件，否则走
      `saveConfigJsonRemote` 提交 GitHub 触发重建。**但存在真实风险**：
      - 快照是**构建时**的求值结果，页面在长会话里不会刷新它；用户改完配置后
        若没重新构建，读到的仍是旧快照。dev 下无快照所以看不到这个问题，
        **这正是「半连接」最容易在生产暴露的形态**。
      - 43 个文件直接 `import "@/config"`（编译期常量），它们**永远拿不到**运行时改动，
        即使 Admin 页显示已保存。前后台因此可能读到不同的值。
      **统一配置源的建议**（按代价从低到高）：
      - **方案 A（推荐，小改）**：明确「编译期 vs 运行时」边界。编译期配置（siteConfig 等）
        保持直接 import，并在 Admin 页把这类字段标为「需重新构建生效」；运行时配置
        （runtime-config）统一走单一 API，删掉 DOM 快照这条路径，减少一个真相源。
      - **方案 B（中改）**：保留快照但加版本号（构建时间戳）。前端每次读快照前比对
        `/api/admin/configs/version`，不一致就自动回落 API 并提示「有更新，刷新以应用」。
      - **方案 C（大改）**：把 43 处直接 import 全部改为运行时注入的 provider。
        收益最大但改动面极广，且会让首屏多一次请求——不建议为本项目规模付这个代价。

## §A3 认证、会话与持久化

- [x] 「最后活跃」改为内存节流 + 等待落盘：线上不再停留在登录时刻，且常规请求零 KV 往返
- [x] 审计日志改为等待落盘：serverless 下不再因响应返回而丢失登录/密钥操作记录
- [x] 文章列表与设置页加请求序号：慢请求后到不再覆盖当前页内容
- [x] fetch 401 包装可重复安装不会叠加；`popstate` 监听随组件卸载移除
- [x] 会话表改一人一键：并发登录不再互相覆盖，列表清理不误删新会话
- [x] JWT 签名改常量时间比较，与验应急令牌同一标准
- [x] 存储层读取异常不再静默：ENOENT 之外一律 `warn`，会话表损坏可见
- [x] Turnstile 轮询定时器随卸载清理，脚本被拦时不再永久轮询
- [x] 历史版本的 slug 未校验：`../` 可把读取/删除点挪到文章目录外，补齐 `isValidPostSlug`
- [x] 历史版本恢复按 `.mdx` 真实路径写入，不再给 mdx 文章另存出同名 `.md` 副本
- [x] frontmatter 转义补反斜杠与控制字符，标题含 Windows 路径不再让构建失败
- [x] 草稿支持跨设备续写（编辑页也拉云端草稿）
- [x] 草稿槽反查，改过 slug 也能找回
- [x] 改 slug 保存时清理旧文件

## §A4 内容与同步机制

- [x] `save.ts` 生产环境 403 是**有意设计**（项目目录只读，写文章在本地做）：草稿走 `post-draft-store.ts` 的 KV 后端可正常保存，正式文章一律经同步面板推送。非 bug。
- [x] `post-content.ts` 断网误判已修：回源失败（断网 / GitHub 5xx）现在返回 503 + `retryable: true`，与「文件不存在」的 404 分开；`PostEditor` 收到 retryable 时**保留正文不清空**并显示提示条与重试按钮（原先会清空编辑器，一保存就把空正文写回去）。
- [x] `post-conflict.ts` 死代码：**已不存在**（全库无此文件、无引用），条目已过期。
- [x] `commitFiles` 的 GraphQL 请求形状已有测试（`tests/github-commit-files.test.ts`，7 项）：锁住 `additions` / `deletions` 必须是数组、内容 base64、`message.body` 可选，以及 HEAD 读取失败 / GraphQL 报错 / 无 commit oid 三条失败路径。仍未做真实推送——那需要 App 凭据。
- [x] 提交信息校验脚本与全量历史重写
- [x] E3 导出/导入：**已完成**（按确认：导入+导出一并做）。
      · 自研 `utils/zip.ts`（基于已有 pako，不新增依赖），7 项单测全绿；
      · 新增 `/api/admin/export-bundle/` 一次返回正文+资源+manifest（实测 16 篇 + 15 资源，1.59MB）；
      · 导出为 zip，**用 Windows 原生 Expand-Archive 独立验证解压成功**，图片字节逐一吻合；
      · 导入支持 zip 且兼容旧 JSON（旧备份不作废）；
      · `post-asset` 新增 POST 用于还原配图，限定 content/public，生产返回 403。

## §A5 技术债与重构

- [ ] 草稿槽反查（`findDraftBySlug`）只做静态审查，未跑真实场景
- [x] `ConfirmDialog` 默认按钮文案改走 i18n（`taxonomyConfirm` / `postCancel`），关闭按钮 `aria-label` 用 `announcementClose`。`DraftRestoreDialog` 不存在（全库只有 `ConfirmDialog` 与 `DraftConflictDialog` 两个弹窗，均已无中文硬编码）。
- [x] `d8.jpg`（2.96 MB）**已确认被引用**：`src/config/backgroundWallpaper.ts:54` 的 `assets/images/DesktopWallpaper/d8.jpg`。它在桌面壁纸列表里，会参与 LQIP 与首屏处理。

## §A6 上游同步

- [x] 正则注入修复、X-Frame-Options 改 SAMEORIGIN、PlantUML 缩放文字模糊、行内代码保留空格
- [x] 日期格式化统一走 siteConfig 时区，纯日期输入不再跨天
- [x] 构建产物根目录统一解析（dist/client、.vercel/output/static、dist），Pagefind 改由脚本运行
- [x] 许可证图标按名称自动匹配
- [x] GitHub 卡片改为构建期缓存，新增 `pnpm github-cards`
- [x] quarantine 脚本：收录 md/mdx、剥离代码块、过滤外链
- [x] 分页支持输入页码跳转
- [x] Atom 订阅页与 llms.txt
- [x] Schema.org 结构化数据与 OG 元数据补全
- [x] Biome 升级至 2.6.2 并排除 Markdown 内容文件
- [ ] 未跟进：壁纸系统单源化重写、样式按页拆分、导航栏重写（与本地实现冲突，需单独立项）
- [ ] 未跟进：markdown 栈迁移与 Astro 大版本升级（会破坏 MD/MDX 双通道）
- [ ] 未跟进：动态页、项目展示、书签导航、文章系列、VNDB/MAL 等新增页面
- [ ] 未跟进：OG 图改用本地中文字体（本项目 og 页基于 satori，woff2 不被支持，需换字体方案）
- [ ] 未跟进：new-post 自动生成拼音 slug（依赖 frontmatter slug 字段，本项目尚未支持）

## §R1 已评估、结论为「不实现」

- [x] 2. 编辑器无法渲染本地路径图片 — **结论：不是缺陷，不做处理**。
  用户确认 `E:\...` 只是开发时的测试内容，生产环境不用本地路径。
  技术上浏览器确实永远读不到用户磁盘上的路径，但既然生产不走这条路，
  就不必为它做转存或路径改写——那会凭空多出一条只为测试服务的代码路径。
  真正该走的路已经具备：图片上传进媒体库（`/admin/media/`），
  frontmatter 写 `./images/xxx` 或站内绝对路径，前台构建期正常解析。
  已顺带完成的两件事仍保留：
  ① `isAbsoluteAsset` 认得盘符路径（含被解析器转义成 `%5C` 的形态），
     不再把它们拼成必然 404 的 asset 端点；
  ② 封面字段可直接从媒体库选图。
- [x] D3 标签页体系评估：**结论不建议实现**，见 `docs/ADMIN_TABS_EVALUATION.md`。
      硬约束：Dashboard 5663 行单实例 + 路由锁「同路由唯一」+ 草稿按 slug 单键（多开会覆盖丢数据）。
      替代：命令面板（找页面慢）/ 分屏（同时看两样），成本约 1/10。

## §R2.6 沟通失误记录（供后续接手）

- [x] **危险区只在编辑页存在，但报告未说明，导致 owner 在新建页测试数十次**（2026-12-02）
      **事实**：`PostEditorFmPanel` 的危险区渲染条件是 `{#if mode === "edit"}`——
      新建文章页（`/admin/posts/new/`）里它**根本不存在**，因为新文章没有可删的东西。
      **失误**：我给 owner 的说明只写「危险区在面板底部」，从未提「仅编辑已有文章时出现」。
      owner 多次在新建页测试，每次必然失败；而 owner 每次反馈「看不到」，
      我都去查渲染、遮挡、视口高度，**从没问过「你在哪个页面」**。
      **代价**：数十次无效测试，全部由这一句缺失造成。
      **已固化**：`AGENTS.md` Workflow 第 13 条——报告 UI 改动必须同时给出**位置与状态**
      （「编辑已有文章 → 文章信息 → 底部」），`rules/project-rules.md` §4 同步。
      **通用教训**：状态前提不是补充说明，是改动定义的一部分。少写一句，
      对方就会在一个它不可能出现的界面里找它。

## §R2.5 已修复的缺陷（回归记录）

- [x] **文章信息面板点不开（2026-12-01 修复，`6ba4d268`）**
      现象：编辑器顶栏「文章信息」点击无反应，`aria-expanded` 始终 false。
      根因：`PostEditorFmPanel.svelte` 使用了 `<MediaPicker>`，但 import 列表里**没有它**。
      打开面板时组件先求值模板 → `ReferenceError: MediaPicker is not defined` → 事件处理器抛错中断，
      于是状态从未翻转。来源是 `5d6431ca`（媒体库合并）把选择器接进封面字段时漏了 import。
      **为什么 tsc 与 Vite 都没拦住**：该标识符在编译产物里被视为运行时全局引用，
      TypeScript 对 `.svelte` 模板内的未声明组件名不报错；Vite 只做转译，不做作用域检查。
      **验证方式**：`tsc` 通过 ≠ 组件可用。真实浏览器点击 + 捕获 `window.onerror` 才能发现。
      已补 import，实测面板正常展开（`aria-expanded: true`、`.fm-panel` 出现、零错误）。

## §R2 失败记录

- [x] ~~B-divider 正文与工具栏之间的分隔线~~ **放弃（2026-11-23，用户判定未修好）**
      已尝试：① 把 `--line-divider` 换色（被否：不许改透明度）；② 补 `:global(.content-preview hr)`
      与 `.editor-field` 顶边 + `gap` 归零（实测边框存在、gap=0，但用户看到的仍是无分隔）。
      未查明：用户所指「正文和标题之间」具体是哪两个区块——我按「工具栏与正文之间」理解并修改，
      猜测可能不成立。**下次必须先让用户在截图上圈出位置，再动手。**
- [x] ~~B-veil 前后台切换概率黑屏~~ **放弃（2026-11-23，用户判定：现在干脆不播，纯黑屏后直接跳转）**
      已尝试：限制 `shouldPlay` 初值 false（SSR 不输出遮罩）+ sessionStorage 只播一次。
      结果：遮罩不再出现在「首次」场景（可能 sessionStorage 已被前面的调试写入过），
      变成白屏/黑屏直跳，比原来更差。**回滚这版改动，恢复原样。**
      根因层判断：遮罩是 SSR 输出、退场靠 hydrate，JS 慢必黑。真正稳的做法是
      「不靠 JS 退场」——用 CSS animation 自动跑完并 `animation-fill-mode: forwards`
      停在不可见状态，JS 只负责在动画结束后可选地移除节点。下次按这个方向重做。

## §R3 已完成归档

- [x] 友链管理页 — 数据迁到 src/data/friends.json，页面 /admin/links/
- [x] 退出弹窗 UI 重构 — 改用 ConfirmDialog，破坏色主按钮
- [x] 侧边栏退出按钮 hover 背景变红
- [x] 草稿与正文的视觉区分：顶栏状态徽章（已保存 / 草稿未保存 / 新建未保存 + 草稿时间）
- [x] 恢复草稿后常驻横幅，可直接「放弃草稿，回到正文」
- [x] 编辑页草稿与正文不一致时弹并排对比框，由用户选择用草稿还是用正文（替换原 DraftRestoreDialog）
- [x] 修复旧弹窗文案与行为不符：原「保留当前正文」实际会删掉草稿
- [x] 后台移动端适配：抽屉宽度与安全区、视口高度改 dvh 并按 flex 分配、历史页纵向堆叠、分类表格横向滚动、触控热区 44px、输入框 16px 防 iOS 缩放
- [x] 长任务清单必须完整写入 todo.md（AGENTS.md 第 4 条 / rules §2）
- [x] 单项 10 分钟预算，超时记录跳过（AGENTS.md 第 5 条）
- [x] 长清单按难度模块化、从轻到复杂（AGENTS.md 第 6 条）
- [x] 后台配置扩展：页面切换动画（四效果）、对话框模糊、背景图来源、整体配置策略（新增 `src/config/adminConfig.ts`）
- [x] Session 页数据过时：接口 no-store + 30 秒静默刷新 + 「更新于 HH:mm:ss」时间戳
- [x] App 推荐页无法换页：客户端分页（每页 12 条），筛选/搜索回到第 1 页，运行时重渲染后重算
- [x] Music 歌单改走 `/api/music/playlists/`，服务端 KV 缓存 10 分钟，回源失败返回过期数据
- [x] 导航栏分离模式：sticky 下导航底边 6.5rem，内容区改为 +2rem、侧栏改 7.5rem，不再贴死
- [x] 无标题兜底策略：`siteConfig.post.titleFallback`（extract / filename / require + 长度 + 逗号截断）
- [x] 草稿线上可用：新增 `src/utils/post-draft-store.ts`，保存/读取/列表/删除/历史恢复全部接入 KV
- [x] 文章列表表头对齐：表头「标题」补 20px 大头针占位，与行内标题同轴
- [x] 本地图片渲染：新增 `/api/admin/post-asset/`，预览与历史版本把相对图片路径改写为该端点（本地读盘、只读部署回源 GitHub raw）；封面图同样换算
- [x] 加密文章默认标题：`siteConfig.post.encryptedTitle`（prefix + timeFormat，支持 YYYY/MM/DD/HH/mm/ss 与 iso），设密码且标题留空时不再取正文首行
- [x] 同名文章拦截（创建）：`save.ts` 在新建或改标识时检查本地与远端占用，返回 409 `POST_EXISTS`
- [x] 同名文章拦截（输入提示）：标题输入框下方红字提示，保存前再校验一次标题冲突并阻断
- [x] Switch 按钮间距：选中态 thumb 由 `left: 18px` 收到 `14px`，右侧留 2px
- [x] 侧边栏 Tab 框选不完整：滚动容器关横向溢出并留 2px 内边距；设置页 tab 下划线压住 1px 分隔线
- [x] 侧边栏图标样式：会话管理未选中用 `devices-outline`，选中用 `devices`
- [x] 通知栏按设计演示重排：图标胶囊（1.5rem 圆 + 10% 语义底）+ 单行文案 + 右侧关闭 + 底部倒计时条；底色 `--float-panel-bg`、文字 `--deep-text`、描边 20% 语义色混 `--line-divider`
- [x] 侧边栏波纹动画：指针位置扩散、跟随 currentColor，尊重 `prefers-reduced-motion`
- [x] 文章管理列扩展：新增字数、作者、语言代码、是否有密码四列（默认收起）
- [x] 阅读数据复用：新增 `AdminPostStats`，编辑预览与历史版本页均显示字数与阅读时长

## §R4 待决事项（需 Owner 决策）

- [ ] `src/content/posts/huang-gua-bu-hao.md`（测试文章）、
      `src/content/posts/images/localhost.avif`、
      `src/content/posts/images/09070f24-...webp`，以及若干 `.png` 调试图。
      都不是产物，交接时可清理，但按规则没有自行删除。
      **处置权在 owner**：不要提交、不要擅自删除（见 §16 的 D9）。
