import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { getHostRuntimeStore, type HostRuntimeConnectionStatus } from "@/runtime/host-runtime";
import { buildDraftStoreKey, generateDraftId } from "@/stores/draft-keys";
import { useDraftStore } from "@/stores/draft-store";
import { useMobileHostSelection } from "@/stores/mobile-host-selection-store";
import { getLastWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import { collectAllTabs, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";

export type ClientErrorHandoffUnavailableReason =
  | "no-host"
  | "offline"
  | "not-permitted"
  | "no-target";

export interface ClientErrorAgentCandidate {
  workspaceKey: string;
  tabId: string;
  agentId: string;
}

export type ClientErrorHandoffSelection =
  | { kind: "agent"; candidate: ClientErrorAgentCandidate }
  | { kind: "draft"; workspaceKey: string }
  | { kind: "unavailable"; reason: ClientErrorHandoffUnavailableReason };

export interface ClientErrorHandoffDeps {
  getClient: (serverId: string) => DaemonClient | null;
  getConnectionStatus: (serverId: string) => HostRuntimeConnectionStatus | null;
  getHostServerIds: () => string[];
  getSelectedServerId: () => string | null;
  getLastWorkspaceSelection: () => { serverId: string; workspaceId: string } | null;
  getWorkspaceLayoutKeys: () => string[];
  getAgentsInWorkspace: (workspaceKey: string) => ClientErrorAgentCandidate[];
  openDraft: (input: { serverId: string; workspaceKey: string; prompt: string }) => void;
  focusAgentTab: (workspaceKey: string, tabId: string) => void;
}

export interface ClientErrorHandoffResult {
  outcome: "sent" | "draft" | "unavailable";
  reason?: ClientErrorHandoffUnavailableReason;
  serverId?: string;
  agentId?: string;
}

/**
 * A single agent in the preferred workspace, or one agent across every loaded
 * workspace, can receive the report directly. Otherwise a draft tab is opened so the
 * user picks the target; the target is never guessed between several agents.
 */
export function selectClientErrorHandoff(input: {
  preferredWorkspaceKey: string | null;
  agentsByWorkspace: ReadonlyArray<{ workspaceKey: string; agents: ClientErrorAgentCandidate[] }>;
}): ClientErrorHandoffSelection {
  const byKey = new Map(
    input.agentsByWorkspace.map((entry) => [entry.workspaceKey, entry.agents] as const),
  );
  if (input.preferredWorkspaceKey) {
    const preferred = byKey.get(input.preferredWorkspaceKey);
    const candidate = preferred?.[0];
    if (preferred?.length === 1 && candidate) return { kind: "agent", candidate };
  }
  const all = input.agentsByWorkspace.flatMap((entry) => entry.agents);
  const onlyCandidate = all.length === 1 ? all[0] : undefined;
  if (onlyCandidate) return { kind: "agent", candidate: onlyCandidate };
  if (input.preferredWorkspaceKey && byKey.has(input.preferredWorkspaceKey)) {
    return { kind: "draft", workspaceKey: input.preferredWorkspaceKey };
  }
  return { kind: "unavailable", reason: "no-target" };
}

function resolveServerId(
  deps: ClientErrorHandoffDeps,
  explicit: string | null | undefined,
): string | null {
  const requested = explicit?.trim();
  if (requested) return requested;
  const selected = deps.getSelectedServerId()?.trim();
  if (selected) return selected;
  const hosts = deps.getHostServerIds();
  return hosts.length === 1 ? (hosts[0] ?? null) : null;
}

function clientAllowsAgentPrompts(client: DaemonClient): boolean {
  const permissions = client.getLastServerInfoMessage()?.permissions;
  if (!permissions) return true;
  return permissions.includes("workspace.write") || permissions.includes("hub.execute");
}

export async function sendClientErrorToAgent(
  input: { report: string; serverId?: string | null; workspaceId?: string | null },
  deps: ClientErrorHandoffDeps = createDefaultClientErrorHandoffDeps(),
): Promise<ClientErrorHandoffResult> {
  const report = input.report.trim();
  if (!report) return { outcome: "unavailable", reason: "no-target" };
  const serverId = resolveServerId(deps, input.serverId);
  if (!serverId) return { outcome: "unavailable", reason: "no-host" };
  const client = deps.getClient(serverId);
  if (!client || deps.getConnectionStatus(serverId) !== "online") {
    return { outcome: "unavailable", reason: "offline" };
  }
  if (!clientAllowsAgentPrompts(client)) {
    return { outcome: "unavailable", reason: "not-permitted" };
  }
  const lastSelection = deps.getLastWorkspaceSelection();
  const preferredWorkspaceId =
    input.workspaceId?.trim() ||
    (lastSelection?.serverId === serverId ? lastSelection.workspaceId : null);
  const preferredWorkspaceKey = preferredWorkspaceId
    ? buildWorkspaceTabPersistenceKey({ serverId, workspaceId: preferredWorkspaceId })
    : null;
  const prefix = `${serverId}:`;
  const workspaceKeys = deps.getWorkspaceLayoutKeys().filter((key) => key.startsWith(prefix));
  const selection = selectClientErrorHandoff({
    preferredWorkspaceKey,
    agentsByWorkspace: workspaceKeys.map((workspaceKey) => ({
      workspaceKey,
      agents: deps.getAgentsInWorkspace(workspaceKey),
    })),
  });
  if (selection.kind === "agent") {
    await client.sendAgentMessage(selection.candidate.agentId, report, {
      confirmRemoteAgent: true,
    });
    deps.focusAgentTab(selection.candidate.workspaceKey, selection.candidate.tabId);
    return { outcome: "sent", serverId, agentId: selection.candidate.agentId };
  }
  if (selection.kind === "draft") {
    deps.openDraft({ serverId, workspaceKey: selection.workspaceKey, prompt: report });
    return { outcome: "draft", serverId };
  }
  return { outcome: "unavailable", reason: selection.reason };
}

export function createDefaultClientErrorHandoffDeps(): ClientErrorHandoffDeps {
  const runtime = getHostRuntimeStore();
  return {
    getClient: (serverId) => runtime.getSnapshot(serverId)?.client ?? null,
    getConnectionStatus: (serverId) => runtime.getSnapshot(serverId)?.connectionStatus ?? null,
    getHostServerIds: () => runtime.getHosts().map((host) => host.serverId),
    getSelectedServerId: () => useMobileHostSelection.getState().serverId,
    getLastWorkspaceSelection: () => getLastWorkspaceSelection(),
    getWorkspaceLayoutKeys: () => Object.keys(useWorkspaceLayoutStore.getState().layoutByWorkspace),
    getAgentsInWorkspace: (workspaceKey) => {
      const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey];
      if (!layout) return [];
      const agents: ClientErrorAgentCandidate[] = [];
      for (const tab of collectAllTabs(layout.root)) {
        if (tab.target.kind === "agent") {
          agents.push({ workspaceKey, tabId: tab.tabId, agentId: tab.target.agentId });
        }
      }
      return agents;
    },
    openDraft: ({ serverId, workspaceKey, prompt }) => {
      const draftId = generateDraftId();
      useDraftStore.getState().saveDraftInput({
        draftKey: buildDraftStoreKey({ serverId, agentId: "", draftId }),
        draft: { text: prompt, attachments: [] },
      });
      useWorkspaceLayoutStore.getState().openTab({
        workspaceKey,
        target: { kind: "draft", draftId },
        intent: "new",
      });
    },
    focusAgentTab: (workspaceKey, tabId) => {
      useWorkspaceLayoutStore.getState().focusTab(workspaceKey, tabId);
    },
  };
}
