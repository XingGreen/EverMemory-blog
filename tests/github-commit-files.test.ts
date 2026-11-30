import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * commitFiles 走 GraphQL 的 createCommitOnBranch，一次请求提交多个文件。
 * 它此前只有静态审查、没跑过真实推送（见 todo 第 97 项），这里把请求形状固定下来。
 *
 * 重点锁住 schema 的两条硬约束：
 *   - additions / deletions 都是 [X!]!，没有内容时必须传空数组，不能省略
 *   - 内容必须 base64，路径原样透传
 * 以及失败路径：读不到 HEAD、GraphQL 报错、只返回空 data，都必须 ok:false。
 *
 * 认证用一对现场生成的 RSA 密钥，让 getInstallationToken 真的走通签名流程，
 * 而不是把整个模块 mock 掉——被 mock 掉的模块测不出请求形状。
 */

const { privateKey } = crypto.generateKeyPairSync("rsa", {
	modulusLength: 2048,
	privateKeyEncoding: { type: "pkcs8", format: "pem" },
	publicKeyEncoding: { type: "spki", format: "pem" },
});

vi.mock("@utils/env", async (importOriginal) => ({
	...(await importOriginal<typeof import("@utils/env")>()),
	getEnv: (name: string) =>
		(
			{
				GITHUB_OWNER: "owner",
				GITHUB_REPO: "repo",
				GITHUB_BRANCH: "main",
				GITHUB_APP_ID: "1",
				GITHUB_INSTALLATION_ID: "2",
				GITHUB_PRIVATE_KEY: privateKey,
			} as Record<string, string>
		)[name] ?? "",
	IS_PROD_BUILD: false,
}));

const { commitFiles } = await import("@utils/github-app");

interface CapturedBody {
	query: string;
	variables: {
		input: {
			branch: { repositoryNameWithOwner: string; branchName: string };
			expectedHeadOid: string;
			message: { headline: string; body?: string };
			fileChanges: {
				additions?: Array<{ path: string; contents: string }>;
				deletions?: Array<{ path: string }>;
			};
		};
	};
}

let bodies: CapturedBody[] = [];
let refStatus = 200;
let refSha = "head-oid-123";
let graphqlStatus = 200;
let graphqlPayload: unknown = {
	data: { createCommitOnBranch: { commit: { oid: "oid-abc" } } },
};

function installFetch() {
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: string, init?: RequestInit) => {
			const href = String(url);

			// 安装令牌：签名流程走通即可，返回一个假 token
			if (href.includes("/access_tokens") || href.includes("/app/installations")) {
				return new Response(
					JSON.stringify({ token: "fake-installation-token", expires_at: "2099-01-01T00:00:00Z" }),
					{ status: 201 },
				);
			}

			if (href.includes("/git/ref/")) {
				return new Response(
					JSON.stringify({ object: refStatus === 200 ? { sha: refSha } : null }),
					{ status: refStatus },
				);
			}

			if (href.includes("graphql")) {
				bodies.push(JSON.parse(String(init?.body)) as CapturedBody);
				return new Response(JSON.stringify(graphqlPayload), {
					status: graphqlStatus,
				});
			}

			throw new Error(`unexpected fetch: ${href}`);
		}),
	);
}

beforeEach(() => {
	bodies = [];
	refStatus = 200;
	refSha = "head-oid-123";
	graphqlStatus = 200;
	graphqlPayload = {
		data: { createCommitOnBranch: { commit: { oid: "oid-abc" } } },
	};
	installFetch();
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("commitFiles", () => {
	it("returns ok immediately for an empty file list and sends nothing", async () => {
		const result = await commitFiles([], { headline: "noop" });
		expect(result).toEqual({ ok: true });
		expect(bodies).toHaveLength(0);
	});

	it("sends additions and deletions as non-empty arrays to createCommitOnBranch", async () => {
		const result = await commitFiles(
			[
				{ path: "src/content/posts/a.md", content: "# hi" },
				{ path: "src/content/posts/b.md", content: null },
			],
			{ headline: "update a", body: "two files" },
		);

		expect(result).toEqual({ ok: true, commitOid: "oid-abc" });
		expect(bodies).toHaveLength(1);

		const input = bodies[0].variables.input;
		expect(input.branch).toEqual({
			repositoryNameWithOwner: "owner/repo",
			branchName: "main",
		});
		expect(input.expectedHeadOid).toBe("head-oid-123");
		expect(input.message).toEqual({ headline: "update a", body: "two files" });

		/* schema 里这两个字段都是 [X!]!：缺一个就会被 GitHub 判为语法错误 */
		expect(Array.isArray(input.fileChanges.additions)).toBe(true);
		expect(Array.isArray(input.fileChanges.deletions)).toBe(true);

		expect(input.fileChanges.additions).toEqual([
			{
				path: "src/content/posts/a.md",
				contents: Buffer.from("# hi", "utf-8").toString("base64"),
			},
		]);
		expect(input.fileChanges.deletions).toEqual([
			{ path: "src/content/posts/b.md" },
		]);
	});

	it("still sends an empty additions array when every file is a deletion", async () => {
		await commitFiles([{ path: "gone.md", content: null }], { headline: "rm" });

		const changes = bodies[0].variables.input.fileChanges;
		/* 关键：不能因为 additions 为空就省略这个键 */
		expect(changes).toHaveProperty("additions");
		expect(changes.additions).toEqual([]);
		expect(changes.deletions).toEqual([{ path: "gone.md" }]);
	});

	it("omits the message body when none is given", async () => {
		await commitFiles([{ path: "x.md", content: "x" }], {
			headline: "only headline",
		});
		expect(bodies[0].variables.input.message).toEqual({
			headline: "only headline",
		});
	});

	it("fails when the branch head cannot be read", async () => {
		refStatus = 500;
		const result = await commitFiles([{ path: "x.md", content: "x" }], {
			headline: "x",
		});
		expect(result.ok).toBe(false);
		expect(bodies).toHaveLength(0);
	});

	it("surfaces GraphQL errors instead of claiming success", async () => {
		graphqlPayload = { errors: [{ message: "expectedHeadOid does not match" }] };
		const result = await commitFiles([{ path: "x.md", content: "x" }], {
			headline: "x",
		});
		expect(result.ok).toBe(false);
		expect(result.message).toContain("expectedHeadOid");
	});

	it("treats a response without a commit oid as a failure", async () => {
		graphqlPayload = { data: { createCommitOnBranch: { commit: {} } } };
		const result = await commitFiles([{ path: "x.md", content: "x" }], {
			headline: "x",
		});
		expect(result.ok).toBe(false);
	});
});
