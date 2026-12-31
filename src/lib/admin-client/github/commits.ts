import type { CommitResult, RepoRef } from "../types";
import type { GitHubClient } from "./client";

export type FileChange =
	| { path: string; content: string; delete?: false }
	/** Re-use an existing blob (e.g. moving a binary file without re-uploading). */
	| { path: string; blobSha: string; delete?: false }
	| { path: string; delete: true };

type RefResponse = { object: { sha: string } };
type CommitResponse = { tree: { sha: string } };
type TreeResponse = { sha: string };
type NewCommitResponse = { sha: string };

/**
 * Commit several file changes atomically through the Git Data API.
 * Uses the current branch head as the parent so concurrent edits surface as a
 * non-fast-forward error instead of silently overwriting them.
 */
export async function commitFiles(
	client: GitHubClient,
	repo: RepoRef,
	message: string,
	files: FileChange[],
	branch = repo.branch,
): Promise<CommitResult> {
	if (files.length === 0) {
		throw new Error("commitFiles requires at least one file change");
	}
	const repoPath = `/repos/${repo.owner}/${repo.repo}`;
	const encodedBranch = branch
		.split("/")
		.map((segment) => encodeURIComponent(segment))
		.join("/");

	const ref = await client.request<RefResponse>(
		`${repoPath}/git/ref/heads/${encodedBranch}`,
	);
	const parentSha = ref.object.sha;
	const parent = await client.request<CommitResponse>(
		`${repoPath}/git/commits/${parentSha}`,
	);

	const tree = files.map((file) => {
		if (file.delete) {
			return { path: file.path, mode: "100644", type: "blob", sha: null };
		}
		if ("blobSha" in file) {
			return {
				path: file.path,
				mode: "100644",
				type: "blob",
				sha: file.blobSha,
			};
		}
		return {
			path: file.path,
			mode: "100644",
			type: "blob",
			content: file.content,
		};
	});
	const newTree = await client.requestJson<TreeResponse>(
		"POST",
		`${repoPath}/git/trees`,
		{ base_tree: parent.tree.sha, tree },
	);
	const newCommit = await client.requestJson<NewCommitResponse>(
		"POST",
		`${repoPath}/git/commits`,
		{ message, tree: newTree.sha, parents: [parentSha] },
	);
	await client.requestJson(
		"PATCH",
		`${repoPath}/git/refs/heads/${encodedBranch}`,
		{
			sha: newCommit.sha,
			force: false,
		},
	);
	return { sha: newCommit.sha, message };
}
