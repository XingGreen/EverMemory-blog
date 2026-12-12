/**
 * CDP 探针：实测「编辑器宽度手柄」是否真的同时约束编辑区与预览区。
 *
 * 背景（B4）：预览区曾经完全不受 --editor-max-page-width 约束——容器上有 Tailwind
 * 的 `max-w-none!`（带 !important），下层写 max-width 一律无效，表现为「拖了不动」。
 * 该 class 已改成不带 `!` 的 `max-w-none`，本探针负责证明规则真的生效了。
 *
 * 只做观察，不改代码。判据：
 *   1. .editor-field 与 .content-preview 的 computed max-width 相等且等于变量值；
 *   2. 把变量改大 / 改小之后，两者的实测宽度跟着变（说明是约束、不是巧合）；
 *   3. Tabs 栏与工具栏保持撑满（宽度手柄只约束正文，不约束外壳）。
 */
import { spawn } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PORT = 9334;
const ORIGIN = "http://localhost:4321";
const SHOT_DIR = join(tmpdir(), "blog-screenshots");
const CHROME = resolveChrome();

/** Resolve the Chrome executable; CHROME_PATH overrides the default locations. */
function resolveChrome() {
	const candidates = [
		process.env.CHROME_PATH,
		join(
			process.env.PROGRAMFILES ?? "",
			"Google/Chrome/Application/chrome.exe",
		),
		join(
			process.env["PROGRAMFILES(X86)"] ?? "",
			"Google/Chrome/Application/chrome.exe",
		),
		join(
			process.env.LOCALAPPDATA ?? "",
			"Google/Chrome/Application/chrome.exe",
		),
	].filter(Boolean);
	const found = candidates.find((candidate) => existsSync(candidate));
	if (!found) {
		console.error("Chrome not found. Set CHROME_PATH to the executable path.");
		process.exit(0);
	}
	return found;
}

const env = readFileSync(".env.local", "utf8");
const token = env
	.split(/\r?\n/)
	.find((l) => l.startsWith("ADMIN_BREAKGLASS_TOKEN="))
	?.split("=")
	.slice(1)
	.join("=")
	.replace(/^["']|["']$/g, "");

if (!existsSync(SHOT_DIR)) mkdirSync(SHOT_DIR, { recursive: true });

const profile = mkdtempSync(join(tmpdir(), "probe-width-"));
const chrome = spawn(
	CHROME,
	[
		"--headless=new",
		`--remote-debugging-port=${PORT}`,
		`--user-data-dir=${profile}`,
		"--no-first-run",
		"--no-default-browser-check",
		"--window-size=1440,900",
		"about:blank",
	],
	{ stdio: "ignore", detached: false },
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitPort() {
	for (let i = 0; i < 40; i++) {
		try {
			const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
			if (r.ok) return r.json();
		} catch {
			/* 还没起来 */
		}
		await sleep(300);
	}
	throw new Error("Chrome 未就绪");
}

function connect(wsUrl) {
	const ws = new WebSocket(wsUrl);
	let id = 0;
	const pending = new Map();
	ws.addEventListener("message", (ev) => {
		const msg = JSON.parse(ev.data);
		if (msg.id && pending.has(msg.id)) {
			const { resolve, reject } = pending.get(msg.id);
			pending.delete(msg.id);
			msg.error
				? reject(new Error(JSON.stringify(msg.error)))
				: resolve(msg.result);
		}
	});
	const ready = new Promise((res, rej) => {
		ws.addEventListener("open", res);
		ws.addEventListener("error", rej);
	});
	const send = (method, params = {}) =>
		new Promise((resolve, reject) => {
			const mid = ++id;
			pending.set(mid, { resolve, reject });
			ws.send(JSON.stringify({ id: mid, method, params }));
		});
	return { ready, send, close: () => ws.close() };
}

async function main() {
	await waitPort();
	const target = await fetch(
		`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent("about:blank")}`,
		{ method: "PUT" },
	).then((r) => r.json());
	const cdp = connect(target.webSocketDebuggerUrl);
	await cdp.ready;
	await cdp.send("Page.enable");
	await cdp.send("Runtime.enable");

	const evalJs = async (expression) => {
		const r = await cdp.send("Runtime.evaluate", {
			expression,
			awaitPromise: true,
			returnByValue: true,
		});
		if (r.exceptionDetails)
			return { __error: r.exceptionDetails.text ?? "eval failed" };
		return r.result.value;
	};

	const shot = async (name) => {
		const png = await cdp.send("Page.captureScreenshot", { format: "png" });
		const path = join(SHOT_DIR, name);
		writeFileSync(path, Buffer.from(png.data, "base64"));
		return path;
	};

	// 1. 登录
	await cdp.send("Page.navigate", { url: `${ORIGIN}/login/` });
	await sleep(2500);
	const login = await evalJs(`(async () => {
		const res = await fetch("/api/admin/verify/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ token: ${JSON.stringify(token)} }),
		});
		return res.status;
	})()`);
	console.log("登录状态:", login);

	// 2. 打开一篇文章的编辑器
	const slug = await evalJs(`(async () => {
		const res = await fetch("/api/admin/posts/");
		if (!res.ok) return null;
		const data = await res.json();
		const list = Array.isArray(data) ? data : (data.posts ?? data.items ?? []);
		const first = list.find((p) => p.slug && !p.draft);
		return first?.slug ?? null;
	})()`);
	if (!slug) {
		console.log("!! 取不到文章 slug，退出");
		chrome.kill();
		return;
	}
	console.log("测试文章:", slug);

	await cdp.send("Page.navigate", {
		url: `${ORIGIN}/admin/posts/edit/${slug}/`,
	});
	// 首次编译 + MDX 预览请求，给足时间（历史上 4s 不够）
	await sleep(9000);

	// 关掉可能拦点击的引导蒙层
	await evalJs(`(() => {
		document.querySelectorAll("[class*=tour], [class*=onboarding], [role=dialog]")
			.forEach((n) => n.remove());
		return true;
	})()`);

	/** 读一次几何：编辑区 / 预览区 / Tabs 栏 / 工具栏 / 变量值 */
	const read = async (label) => {
		const data = await evalJs(`(() => {
			const pick = (sel) => {
				const el = document.querySelector(sel);
				if (!el) return null;
				const cs = getComputedStyle(el);
				const r = el.getBoundingClientRect();
				return {
					w: Math.round(r.width),
					maxWidth: cs.maxWidth,
					marginLeft: cs.marginLeft,
					marginRight: cs.marginRight,
				};
			};
			const body = document.querySelector(".editor-body");
			return {
				varValue: body
					? getComputedStyle(body).getPropertyValue("--editor-max-page-width").trim()
					: "(no .editor-body)",
				inlineStyle: body?.getAttribute("style") ?? "(none)",
				stage: pick(".write-panel"),
				tabs: pick(".tabs"),
				toolbar: pick(".md-toolbar"),
				field: pick(".editor-field"),
				preview: pick(".content-preview"),
				splitStage: pick(".split-stage"),
				activeTab: document.querySelector(".tabs button[aria-selected=true], .tabs button.is-active")
					?.textContent?.trim() ?? "(unknown)",
			};
		})()`);
		console.log(`\n── ${label} ──`);
		console.log(JSON.stringify(data, null, 2));
		return data;
	};

	// 3. 单栏预览模式：先切到「预览」页签
	const tabs = await evalJs(`(() => {
		const btns = [...document.querySelectorAll(".tabs button")];
		return btns.map((b) => ({ text: b.textContent.trim(), disabled: b.disabled }));
	})()`);
	console.log("页签:", JSON.stringify(tabs));

	/** 点某个页签 */
	const switchTab = async (label) => {
		const ok = await evalJs(`(() => {
			const b = [...document.querySelectorAll(".tabs button")]
				.find((x) => x.textContent.trim() === ${JSON.stringify(label)});
			if (!b || b.disabled) return false;
			b.click();
			return true;
		})()`);
		await sleep(1200);
		return ok;
	};

	/** 把宽度变量设成指定值（null = 移除，回到默认） */
	const setWidth = async (value) => {
		await evalJs(`(() => {
			const body = document.querySelector(".editor-body");
			if (!body) return false;
			if (${JSON.stringify(value)} === null) body.style.removeProperty("--editor-max-page-width");
			else body.style.setProperty("--editor-max-page-width", ${JSON.stringify(value)});
			return true;
		})()`);
		await sleep(700);
	};

	await switchTab("预览");
	const previewDefault = await read("单栏预览 · 默认宽度");
	console.log("截图:", await shot("b4-preview-default.png"));

	await setWidth("40rem");
	const preview40 = await read("单栏预览 · 变量改成 40rem");
	console.log("截图（40rem）:", await shot("b4-preview-40rem.png"));

	// 4. 单栏源码模式：.editor-field 也应受同一条变量约束
	await setWidth(null);
	await switchTab("源码");
	const sourceDefault = await read("单栏源码 · 默认宽度");
	await setWidth("40rem");
	const source40 = await read("单栏源码 · 变量改成 40rem");
	console.log("截图（源码 40rem）:", await shot("b4-source-40rem.png"));

	// 5. 分屏：约束应落在 .split-stage 上，两列自身 max-width 保持 none
	await setWidth(null);
	const splitOk = await evalJs(`(() => {
		const b = [...document.querySelectorAll(".tabs button")].find((x) => /分屏/.test(x.textContent));
		if (!b || b.disabled) return { ok: false, reason: "分屏页签不可用" };
		b.click();
		return { ok: true };
	})()`);
	console.log("\n切分屏:", JSON.stringify(splitOk));
	await sleep(1500);
	await read("分屏 · 默认宽度");
	console.log("截图:", await shot("b4-split-default.png"));
	await setWidth("40rem");
	const split40 = await read("分屏 · 变量改成 40rem");
	console.log("截图（分屏 40rem）:", await shot("b4-split-40rem.png"));

	// 6. 结论汇总：逐模式判定，不用一个全局结论
	const near = (a, b, tol = 3) =>
		a !== null && b !== null && Math.abs(a - b) <= tol;
	const checks = [
		{
			name: "单栏预览：max-width 读到变量值（不再是 none）",
			pass: preview40?.preview?.maxWidth === "640px",
			detail: `默认=${previewDefault?.preview?.maxWidth} → 40rem=${preview40?.preview?.maxWidth}`,
		},
		{
			name: "单栏预览：实测宽度跟着收到 640",
			pass: near(preview40?.preview?.w, 640),
			detail: `默认 ${previewDefault?.preview?.w}px → 40rem ${preview40?.preview?.w}px`,
		},
		{
			name: "单栏预览：收窄后居中（左右 margin 相等且 > 0）",
			pass:
				preview40?.preview?.marginLeft === preview40?.preview?.marginRight &&
				Number.parseFloat(preview40?.preview?.marginLeft ?? "0") > 0,
			detail: `left=${preview40?.preview?.marginLeft} right=${preview40?.preview?.marginRight}`,
		},
		{
			name: "Tabs 栏不受约束（宽度手柄只约束正文）",
			pass: preview40?.tabs?.maxWidth === "none",
			detail: `tabs max-width=${preview40?.tabs?.maxWidth}，宽 ${preview40?.tabs?.w}px`,
		},
		{
			name: "单栏源码：max-width 读到变量值",
			pass: source40?.field?.maxWidth === "640px",
			detail: `默认=${sourceDefault?.field?.maxWidth} → 40rem=${source40?.field?.maxWidth}`,
		},
		{
			name: "单栏源码：实测宽度跟着收到 640",
			pass: near(source40?.field?.w, 640),
			detail: `默认 ${sourceDefault?.field?.w}px → 40rem ${source40?.field?.w}px`,
		},
		{
			name: "分屏：约束落在 .split-stage（两列自身仍是 none，设计如此）",
			pass:
				split40?.splitStage?.maxWidth === "640px" &&
				split40?.field?.maxWidth === "none" &&
				split40?.preview?.maxWidth === "none",
			detail: `stage=${split40?.splitStage?.maxWidth}（宽 ${split40?.splitStage?.w}px）field=${split40?.field?.maxWidth} preview=${split40?.preview?.maxWidth}`,
		},
	];

	console.log("\n=== 结论 ===");
	let allPass = true;
	for (const c of checks) {
		if (!c.pass) allPass = false;
		console.log(`${c.pass ? "✓" : "✗"} ${c.name}\n    ${c.detail}`);
	}
	console.log(
		allPass
			? "\n全部通过：宽度手柄同时约束编辑区与预览区。"
			: "\n存在失败项，见上。",
	);

	cdp.close();
	chrome.kill();
	if (!allPass) process.exitCode = 2;
}

main().catch((e) => {
	console.error("探针失败:", e.message);
	chrome.kill();
	process.exit(1);
});
