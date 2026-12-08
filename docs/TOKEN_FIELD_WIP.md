# 应急令牌输入框：加图标与显示/隐藏（进行中）

> 特性分支：`feat/token-field-reveal`
> 对应本地 `todo.md` §U7 第 3 条。
> **状态：未完成。** 2026-12-06 首次尝试超时后回滚，成果丢失，本文件保存诊断结论以免重走弯路。

---

## 目标

登录页（`VerifyScreen.svelte`）的「应急登录令牌」输入框需要：

1. 前置图标（锁形，暗示这是凭证）
2. 显示/隐藏切换（令牌输错一次就得整段重打，能对比着看快得多）

## 涉及文件

| 文件 | 作用 |
| :--- | :--- |
| `src/components/admin/ui/FloatField.svelte` | 浮动标签输入框，登录页与 OOBE 共用 |
| `src/components/admin/VerifyScreen.svelte` | 登录验证屏，应急令牌字段在这里 |
| `src/constants/icons.ts` | 图标白名单（**名字必须已存在**） |

## 已经确认的事实

### 1. 图标名必须来自白名单

`src/constants/icons.ts` 是构建期生成的静态图标表（不进仓库，`predev` / `precheck` 自动生成），
**写错名字会让生成器以非零码退出、构建失败**——不会再静默渲染成空白。
实测可用的相关名字（注意后缀）：

```
material-symbols:lock-outline                       ✅
material-symbols:visibility-outline-rounded         ✅
material-symbols:visibility-off-outline-rounded     ✅
```

**不存在**：`material-symbols:key-outline`（`key` 系列只有 `keyboard-arrow-*`）。

### 2. 关键坑：FloatField 的 `<style>` 作用不到 `<Icon>` 内部

这是上次卡住 30 分钟的直接原因。

`FloatField` 里写的是：

```svelte
<Icon {icon} class="lead-icon" aria-hidden="true" />
```

`<Icon>` 渲染出来的实际 DOM 是：

```html
<span class="inline-icon inline-flex items-center justify-center text-base lead-icon svelte-ktjbt7">
```

`lead-icon` 这个 class **确实加上了**，但 `FloatField` 的 `<style>` 是 Svelte **组件作用域**的，
样式只会作用于本组件模板里的元素，**不会穿透到子组件 `<Icon>` 内部**。

实测计算值证明了这一点：

```
position: "static"     ← 期望是 absolute
top: "auto"            ← 期望是具体值
left: "auto"
transform: "none"
```

**`top` 无论怎么改都不会生效**，因为 `position` 就是 `static`。

### 3. 正确修法

两个选择，推荐第一个：

**A. 用 `:global()` 打开作用域**

```css
.field :global(.lead-icon) {
	position: absolute;
	left: 0.75rem;
	top: 1.55rem; /* 见下面的定位基准说明 */
	font-size: 18px;
	color: var(--content-meta);
	pointer-events: none;
}
```

**B. 决定权交给调用方**（更符合项目"组件只做结构"的规范）

给 `FloatField` 加一个 `leadSnippet`，位置与样式由调用方控制。改动更大，非必要不用。

### 4. 定位基准：百分比不可用

即使 `position: absolute` 生效，也**不要用 `top: 50%`**。

实测几何：

| 元素 | 高度 |
| :--- | :--- |
| `.field`（含浮动标签溢出的容器） | **73px** |
| `input` 本身 | **49px** |

百分比参照的是 `.field` 的 73px，算出 36.5px，而输入框中心在 24.5px —— 图标会跑到框外上方。

**用固定值**：输入框上内距 `1rem` + 内容高约 `1.1rem`，中心约 `1.55rem`。
显示/隐藏按钮同理（它还有个 `2rem` 的自身高度，需 `translateY(-50%)` 抵消）。

### 5. 右侧按钮要预留空间

加上眼睛按钮后，输入文字会被压到按钮下面：

```css
.field.has-reveal input {
	padding-right: 2.75rem;
}
```

## 实现要点（供下次直接照做）

### FloatField 需要新增

```ts
// props
revealable = false,

// 内部状态
let revealed = $state(false);
const inputType = $derived(revealable ? (revealed ? "text" : "password") : type);
```

模板里 `<input type={inputType}>`，并在 `<label>` 之后加一个按钮：

```svelte
{#if revealable}
	<button
		type="button"
		class="reveal"
		aria-label={revealed ? "隐藏内容" : "显示内容"}
		aria-pressed={revealed}
		onclick={() => (revealed = !revealed)}
		tabindex="-1"
	>
		<Icon
			icon={revealed
				? "material-symbols:visibility-off-outline-rounded"
				: "material-symbols:visibility-outline-rounded"}
		/>
	</button>
{/if}
```

`tabindex="-1"`：不让它进入 Tab 顺序——用户填令牌时按 Tab 应该直接到「登录」按钮，
而不是先经过一个装饰性按钮。

### VerifyScreen 需要改动一处

```svelte
<FloatField
	id="verify-token"
	label="应急登录令牌"
	type="password"
	bind:value={token}
	autocomplete="off"
	icon="material-symbols:lock-outline"
	revealable
/>
```

## 验证方法

登录页需要**未登录态**才会渲染验证屏。探测时先清 Cookie：

```js
// probe 脚本里，Page.navigate 之前
await send("Network.clearBrowserCookies");
```

断言三件事：

```js
const field = document.querySelector("#verify-token");
const btn   = field.closest(".field").querySelector(".reveal");
btn.click();                                  // password → text
btn.click();                                  // text → password
getComputedStyle(field.closest(".field").querySelector(".lead-icon")).position; // 必须是 "absolute"
```

最后一条是**上次漏掉的检查**：只量 `top` 数值而不看 `position`，就没发现样式根本没生效。

## 上次失败的教训

| 问题 | 该怎么做 |
| :--- | :--- |
| 改了 4 次 `top` 值都不生效 | **先查 `position` 计算值**，确认定位机制是否生效，而不是反复调数值 |
| 用文本脚本改巨型 Svelte 文件 | 这类改动走精确编辑工具，别用批量替换 |
| 在 master 上回滚、还删了分支 | **所有改动只在自己的特性分支上做，分支要保留** |
