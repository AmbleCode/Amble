/*
 * Adapted from ZFhuang/paseo-git-tree (MIT), Copyright (c) 2025 Zifeng Huang. Modified by Amble
 * Contributors; see THIRD_PARTY_NOTICES.md.
 */
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { GitTreePanel } from "./client/git-tree-panel";

export default function contribute(client: PluginClientContext) {
  client.addWorkspacePanel({
    id: "git-history",
    title: "Git History",
    icon: "GitBranch",
    context: "workspace",
    locations: ["workspace", "explorer"],
    Component: GitTreePanel,
  });
  return () => {};
}
