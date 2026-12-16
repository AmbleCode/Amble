// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { AgentProvider } from "@getpaseo/protocol/agent-types";
import type { JsonValue } from "@getpaseo/protocol/agent-types";
import type { WorkspaceFileLocation, WorkspaceFileTabTarget } from "@/workspace/file-open";

export interface WorkspaceDraftSideChatSetup {
  sourceAgentId: string;
}

export interface WorkspaceDraftTabSetup {
  provider: AgentProvider;
  cwd: string;
  modeId: string | null;
  model: string | null;
  thinkingOptionId: string | null;
  providerOptions: Record<string, unknown>;
  systemPrompt?: string | null;
  sideChat?: WorkspaceDraftSideChatSetup;
}

/** The single embedded VSCodium page for this workspace. */
export interface WorkspaceVscodiumTabTarget {
  kind: "vscodium";
  /** Only used when the page starts; an already-running editor is not reloaded. */
  initialFile?: WorkspaceFileLocation;
}

export interface WorkspaceWorkingDiffTabTarget {
  kind: "working_diff";
  focusPath?: string;
  focusRequestId?: number;
}

export type PluginWorkspaceTabTarget =
  | {
      kind: "plugin";
      pluginId: string;
      panelId: string;
      context: "workspace";
      params?: Record<string, string | number>;
      identityKey?: string;
    }
  | {
      kind: "plugin";
      pluginId: string;
      panelId: string;
      context: "agent";
      agentId: string;
      params?: Record<string, string | number>;
      identityKey?: string;
    };

/** Where a chat history attachment's saved snapshot lives. */
export type ChatHistorySnapshotLocator =
  | { kind: "message"; agentId: string; messageId: string }
  | { kind: "draft"; attachmentId: string };

/**
 * A read-only view of the conversation a chat history attachment was forked from. The target
 * names where the snapshot lives and never carries its text, so persisted layouts stay small.
 */
export interface ChatHistoryTabTarget {
  kind: "chat_history";
  snapshot: ChatHistorySnapshotLocator;
  /** The forked conversation and the timeline position the fork stopped at, when known. */
  source?: {
    agentId: string;
    boundaryCursor: { epoch: string; seq: number } | null;
  };
}

export type WorkspaceTabTarget =
  | { kind: "new_tab" }
  | { kind: "draft"; draftId: string; setup?: WorkspaceDraftTabSetup }
  | { kind: "agent"; agentId: string }
  | { kind: "provider_subagent"; parentAgentId: string; subagentId: string }
  | ChatHistoryTabTarget
  | { kind: "terminal"; terminalId: string }
  | { kind: "script_execution"; executionId: string; scriptName: string }
  | { kind: "browser"; browserId: string }
  | { kind: "native_preview"; previewId: string }
  | { kind: "remote_desktop"; instanceId?: string }
  | { kind: "changes_tree" }
  | { kind: "files" }
  | WorkspaceVscodiumTabTarget
  | { kind: "pull_request" }
  | { kind: "publish" }
  | { kind: "repository" }
  | { kind: "git_history" }
  | { kind: "workspace_attention" }
  | WorkspaceFileTabTarget
  | WorkspaceWorkingDiffTabTarget
  | PluginWorkspaceTabTarget
  | { kind: "setup"; workspaceId: string }
  | { kind: "commit_diff"; sha: string };

export interface WorkspaceTab {
  tabId: string;
  target: WorkspaceTabTarget;
  createdAt: number;
  state?: JsonValue;
}

export function buildWorkspaceTabPersistenceKey(input: {
  serverId: string;
  workspaceId: string;
}): string | null {
  const serverId = input.serverId.trim();
  const workspaceId = input.workspaceId.trim();
  if (!serverId || !workspaceId) {
    return null;
  }
  return `${serverId}:${workspaceId}`;
}

/** The inverse of {@link buildWorkspaceTabPersistenceKey}. Server ids contain no colon. */
export function parseWorkspaceTabPersistenceKey(
  workspaceKey: string,
): { serverId: string; workspaceId: string } | null {
  const separator = workspaceKey.indexOf(":");
  if (separator <= 0 || separator === workspaceKey.length - 1) {
    return null;
  }
  return {
    serverId: workspaceKey.slice(0, separator),
    workspaceId: workspaceKey.slice(separator + 1),
  };
}
