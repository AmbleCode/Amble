import path from "node:path";
import {
  commitCompare,
  commitCompareDiff,
  commitDetail,
  commitDiff,
  gitBranchOp,
  gitCommitOp,
  gitTree,
} from "@getpaseo/protocol/git-history/graph";
import {
  getCommitCompare,
  getCommitCompareDiff,
  getCommitDetail,
  getCommitDiff,
  getGitTree,
  runBranchOp,
  runCommitOp,
} from "./git-tree.js";

type Run = (directory: string, input: Record<string, unknown>) => Promise<unknown>;

function operation<Input extends { directory: string }>(
  schema: { parse(value: unknown): Input },
  handler: (input: Input) => Promise<unknown>,
): Run {
  // The folder always comes from the checked `cwd`, never from the operation's input.
  return (directory, input) => handler(schema.parse({ ...input, directory }));
}

const OPERATIONS: Record<"read" | "write", Record<string, Run>> = {
  read: {
    [gitTree.name]: operation(gitTree.input, getGitTree),
    [commitDetail.name]: operation(commitDetail.input, getCommitDetail),
    [commitDiff.name]: operation(commitDiff.input, getCommitDiff),
    [commitCompare.name]: operation(commitCompare.input, getCommitCompare),
    [commitCompareDiff.name]: operation(commitCompareDiff.input, getCommitCompareDiff),
  },
  write: {
    // Refreshing fetches from the remote first, which changes the repository.
    [gitTree.name]: operation(gitTree.input, getGitTree),
    [gitBranchOp.name]: operation(gitBranchOp.input, runBranchOp),
    [gitCommitOp.name]: operation(gitCommitOp.input, runCommitOp),
  },
};

export interface GitHistoryRequest {
  kind: "read" | "write";
  cwd: string;
  op: string;
  input: Record<string, unknown>;
}

/** Git runs only in a folder that is one of this computer's workspaces. */
export async function runGitHistory(
  request: GitHistoryRequest,
  workspaceDirectories: () => Promise<readonly (string | null | undefined)[]>,
): Promise<unknown> {
  const table = OPERATIONS[request.kind];
  const run = Object.hasOwn(table, request.op) ? table[request.op] : undefined;
  if (!run) throw new Error("Unknown Git history operation");
  // Fetching from a remote changes the repository, so it needs the write request.
  if (request.kind === "read" && request.input["sync"]) throw new Error("Use Fetch to sync");
  const wanted = path.resolve(request.cwd);
  const known = await workspaceDirectories();
  if (!known.some((entry) => entry && path.resolve(entry) === wanted))
    throw new Error("This folder is not an open workspace");
  return run(wanted, request.input);
}
