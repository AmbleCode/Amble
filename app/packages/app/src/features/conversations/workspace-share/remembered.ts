import type { WorkspaceShareSummary } from "@getpaseo/protocol/workspace-share";

const lists = new Map<string, readonly WorkspaceShareSummary[]>();

export function rememberShares(serverId: string, shares: readonly WorkspaceShareSummary[]) {
  lists.set(serverId, shares);
}

export function rememberedShares(serverId: string): readonly WorkspaceShareSummary[] {
  return lists.get(serverId) ?? [];
}
