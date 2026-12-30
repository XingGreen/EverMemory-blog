/**
 * 独立后台开发服务器启动器（端口 4322）
 *
 * 与 scripts/dev.mjs 相同：强制前台运行，避免 Astro 7 在 agent 环境把 dev
 * 转交后台守护进程时按 <root>/node_modules 解析入口导致启动失败。
 */
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

const child = spawn(
	process.execPath,
	[
		"--max-old-space-size=4096",
		join(ROOT, "node_modules", "astro", "bin", "astro.mjs"),
		"dev",
		"--root",
		"admin",
		"--port",
		"4322",
		"--host",
		"127.0.0.1",
	],
	{
		// 必须保持 cwd = 仓库根：后台路由与共享工具按 process.cwd() 读写 src/、scripts/ 与 .data/。
		cwd: ROOT,
		stdio: "inherit",
		env: { ...process.env, ASTRO_DEV_BACKGROUND: "1" },
	},
);

child.on("exit", (code) => process.exit(code ?? 0));
