// Before a shared chat is closed or archived the Owner is warned, and Cancel keeps everything.
// A closed tab reaches the computer only while this app syncs chat lists, so the share is ended
// here first. The computer also ends it by itself on a synced close, archive or deletion.
import type { WorkspaceShareSummary } from "@getpaseo/protocol/workspace-share";
import type { SharedChatKey } from "@/i18n/resources/shared-chat";
import { isLive } from "./model";

export interface CloseTarget {
  serverId: string;
  agentIds?: readonly string[];
  workspaceIds?: readonly string[];
  action: "close" | "archive" | "workspace";
}

export interface CloseGuardPorts {
  /** Null when this computer cannot share chats or is not connected. */
  client(serverId: string): {
    listWorkspaceShares(): Promise<WorkspaceShareSummary[]>;
    revokeWorkspaceShare(shareId: string): Promise<unknown>;
  } | null;
  confirm(input: { message: SharedChatKey; count: number }): Promise<boolean>;
  reportFailure(): void;
  /** The last list this app saw, used when the computer does not answer in time. */
  remembered(serverId: string): readonly WorkspaceShareSummary[];
  timeoutMs?: number;
}

const MESSAGES: Record<CloseTarget["action"], SharedChatKey> = {
  close: "closeMessage",
  archive: "archiveMessage",
  workspace: "workspaceMessage",
};

function within<T>(task: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("WORKSPACE_SHARE_UNAVAILABLE")), ms);
    task.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

export function createSharedChatCloseGuard(ports: CloseGuardPorts) {
  /** Resolves false when the chat must stay open: Cancel, or sharing could not be ended. */
  return async function confirmClose(target: CloseTarget): Promise<boolean> {
    const client = ports.client(target.serverId);
    const agents = new Set(target.agentIds);
    const workspaces = new Set(target.workspaceIds);
    if (agents.size === 0 && workspaces.size === 0) return true;
    let shares: readonly WorkspaceShareSummary[];
    if (!client) shares = ports.remembered(target.serverId);
    else
      try {
        shares = await within(client.listWorkspaceShares(), ports.timeoutMs ?? 4000);
      } catch {
        shares = ports.remembered(target.serverId);
      }
    const affected = shares.filter(
      (share) => isLive(share) && (agents.has(share.agentId) || workspaces.has(share.workspaceId)),
    );
    if (affected.length === 0) return true;
    const message = affected.length > 1 ? "manyMessage" : MESSAGES[target.action];
    if (!(await ports.confirm({ message, count: affected.length }))) return false;
    try {
      if (!client) throw new Error("WORKSPACE_SHARE_UNAVAILABLE");
      for (const share of affected) await client.revokeWorkspaceShare(share.id);
    } catch {
      ports.reportFailure();
      return false;
    }
    return true;
  };
}
