# 后台手机触控热区整改方案（调研与选项）

> 依据 `docs/ADMIN_MOBILE_UI_AUDIT.md` 的 18 类真实缺陷（有效热区 <44px）。
> 按 `AGENTS.md`「Research before designing a control」：先查 2–3 个主流产品的官方文档，再摆出选项，**本轮不改代码**，待 owner 裁决口径后执行。

## 1. 调研：主流产品怎么做

| 来源 | 官方口径 | 原文 / 依据 |
| --- | --- | --- |
| **Apple HIG · Buttons**（iOS 人机指南） | 命中区至少 **44×44 pt**，并留足周围间距 | "As a general rule, a button needs a hit region of at least 44x44 pt — in visionOS, 60x60 pt — to ensure that people can select it easily, whether they use a fingertip, a pointer, their eyes, or a remote." / "It's essential to include enough space around a button so that people can visually distinguish it from surrounding components and content." |
| **Material Design / Android**（应用密度与 Compose 无障碍） | 最小触控目标 **48×48 dp**；视觉元素可保持更小，由 `minimumInteractiveComponentSize` 预留 48dp 命中空间并居中 | "48 x 48 dp minimum touch targets should be the default experience in your product, with the exception of iOS products."（material.io/design/layout/applying-density.html）；"reserves at least 48 dp of layout space in each dimension and centers the element in that space"（developer.android.com/develop/ui/compose/accessibility/api-defaults） |
| **WCAG 2.2** | SC 2.5.8 Target Size (Minimum) **24×24 CSS px**（AA，带间距/行内/等效等例外）；SC 2.5.5 Target Size (Enhanced) **44×44 CSS px**（AAA） | W3C WAI_ACT Rules: "2.5.8 Target Size (Minimum): The size of the target for pointer inputs is at least 24 by 24 CSS pixels, except when: [...]" (Level AA) |
| **参考项目 flare-stack-blog**（owner 指定优先） | 指针为手指时（`pointer: coarse`）命中区 ≥**44px**，视觉尺寸不动、用 token 或伪元素补命中区 | `personalize.css` 注释 "Touch targets: at least 44px high where the pointer is a finger."；`@media (pointer: coarse) { --fuwari-segment-height: 44px; }`；全项目 37 处 44px 规则 |

**共识**：视觉尺寸与命中区可以分离——主流做法都是「视觉保持紧凑，命中区补到 44–48px」，并以 `pointer: coarse`（手指指针）或窄屏断点作为触发条件。没人把整页按钮实体粗暴放大到 48px。

## 2. 选项摆上桌面

### 选项 A · 主流形态：44px 命中区，`pointer: coarse` 触发（推荐）

- **做法**：保持各控件视觉尺寸不变，在 `@media (max-width: 640px), (pointer: coarse)` 下用透明命中区外扩（`::after { inset: -Npx }`）或 `min-height: 44px` 把有效热区补到 ≥44×44px。
- **依据**：与 Apple HIG 44pt、参考项目 flare-stack-blog 44px 一致，且**与本后台已经落地的补偿写法完全一致**（`ConfigEditor.svelte` `.switch::after`、`AdminDashboard.svelte` `.topbar-help-btn::after`、`PostList.svelte` `.icon-action::after` 均为此法），满足 WCAG 2.5.5 AAA。
- **优点**：不改窄屏信息密度、不动视觉、无相邻行挤压风险；把现有零散补偿收敛成统一口径。
- **代价**：需逐组件核对相邻热区是否重叠（并排胶囊/页签/筛选尤其要小心），伪元素外扩不能侵吞相邻控件点击区。

### 选项 B · 变体：48dp 实体抬高（Material Design 口径）

- **做法**：触屏下直接把控件 `min-height: 48px` 实体抬高，视觉随命中区一起变大。
- **优点**：最宽松、最不易误触，符合 Android 48dp。
- **代价**：窄屏竖向密度明显下降（文章管理页会多滚一屏），并排筛选/胶囊可能换行；与本项目既有的「视觉 28/32px + 伪元素外扩」风格冲突，等于推翻已做补偿重来。

### 选项 C · 本地发明

- **不推荐，也无必要**：44px 命中区外扩已有 Apple HIG + flare-stack-blog + 本后台自身实践三重依据，无需自造新机制。按 `AGENTS.md`，若偏离主流需先说明并交 owner 裁决。

## 3. 推荐方案与逐类落地

采用 **选项 A**。落地分两步、按优先级推进：

**第一步：在 `src/styles/admin.css` 增加一个共享触屏命中区工具类**（仅触屏断点生效，可被各组件复用，避免 18 处各写一份 magic number）：

```css
/* 触屏命中区补齐：视觉尺寸不动，透明命中区外扩到 ≥44px。
   仅用于「视觉小、但可独立外扩而不侵入相邻热区」的控件；
   并排胶囊/页签等需配合间距单独权衡，不盲目套用。 */
@media (max-width: 640px), (pointer: coarse) {
  .ui-touch-44 {
    position: relative;
  }
  .ui-touch-44::after {
    content: "";
    position: absolute;
    inset: -8px; /* 按控件视觉高度差调整，保证有效 ≥44px */
  }
}
```

> 注意：项目已约定「组件局部 CSS 变量不得跨组件、不得进 portal 浮层」，因此该类定义在全局 `admin.css`，只引用全局值；具体 `inset` 由各组件按自身视觉高度在触屏媒体查询里覆写，或改用 `min-height: 44px`。

**第二步：按分类逐项收敛**，映射如下（详见 `ADMIN_MOBILE_UI_AUDIT.md` §3）：

| 分类 | 涉及项 | 建议做法 | 风险 |
| --- | --- | --- | --- |
| 输入框 / 搜索框（#5 #6 #7 #11 #16） | `.ui-input`、三类搜索框 | 触屏下 `min-height: 44px`；`.ui-input` 从根因抬到 44px 一并解决 `ui-input.mono` | 低（独立行，无相邻挤压） |
| 筛选 / 页签 / 胶囊（#1 #8 #9 #10 #12） | `rail-btn`、`page-tab`、`section-chip`、`secrets-nav-item`、网格/清单切换 | 优先 `min-height: 44px` 并核对并排间距；`rail-btn` 四个并排建议纵向加 padding 而非横向外扩 | 中（并排易重叠，需实测相邻热区） |
| 文字动作钮（#3 #4 #2） | `link.*`、`footer-reset` | 透明 `::after` 纵向外扩到 44px；`footer-reset` 在底栏注意别顶出边界 | 中 |
| 主按钮 / 大块可点（#13 #14 #15 #17 #18） | `welcome-btn`、`group/yr`、排序下拉、标题链接、返回钮 | 仅差 1–5px，`min-height: 44px` 即可，`topbar-sync` 差 4px 微调 `inset` | 低 |

**验证口径**：整改后复跑 `/tmp/mobile-audit-v2.js`（目标「真实缺陷 0、横向溢出 0」）+ `/tmp/mobile-clip.js`（文本截断不回退）+ `npx astro check` / `npx vitest run` / `npx biome check` + 375/390 双宽度截图。

## 4. 待 owner 裁决

1. 采用 **选项 A（44px 命中区，推荐）** 还是 **选项 B（48dp 实体抬高）**？
2. 实施范围：一次性整改全部 18 类，还是先做 **P1（10 类，20–32px 高）** 验证效果再继续？
3. 是否同意顺带把 `.ui-input` 的 `2.625rem`（36.75px）在触屏下抬到 44px——这会改变全后台输入框手感，但能从根因消除一类缺陷。
