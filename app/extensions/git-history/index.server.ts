/*
 * Adapted from ZFhuang/paseo-git-tree (MIT), Copyright (c) 2025 Zifeng Huang. Modified by Amble
 * Contributors; see THIRD_PARTY_NOTICES.md.
 */
import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  getCommitCompare,
  getCommitCompareDiff,
  getCommitDetail,
  getCommitDiff,
  getGitTree,
  runBranchOp,
  runCommitOp,
} from "./server/git-tree";
import { inWorkspace } from "./server/workspace";
import {
  commitCompare,
  commitCompareDiff,
  commitDetail,
  commitDiff,
  gitBranchOp,
  gitCommitOp,
  gitTree,
} from "./shared/git-tree";

export default function contribute(server: PluginServerContext) {
  server.handle(gitTree, inWorkspace(getGitTree));
  server.handle(commitDetail, inWorkspace(getCommitDetail));
  server.handle(commitDiff, inWorkspace(getCommitDiff));
  server.handle(commitCompare, inWorkspace(getCommitCompare));
  server.handle(commitCompareDiff, inWorkspace(getCommitCompareDiff));
  server.handle(gitBranchOp, inWorkspace(runBranchOp));
  server.handle(gitCommitOp, inWorkspace(runCommitOp));
  return () => {};
}
