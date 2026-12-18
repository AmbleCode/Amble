// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useShallow } from "zustand/shallow";
import { useTranslation } from "react-i18next";
import { i18n } from "@/i18n/i18next";
import { useProviderIcon } from "@/components/provider-icons";
import { readSideChatSourceAgentId } from "@/features/conversations/side-chat/model";
import type { PanelDescriptor } from "@/panels/panel-registry";
import { resolveAgentLabel } from "@/panels/tab-labels";
import { useSessionStore, selectAgentTurnPresentation, type Agent } from "@/stores/session-store";
import { deriveSidebarStateBucket } from "@/utils/sidebar-agent-state";

export { resolveAgentLabel };

function formatProviderLabel(provider: Agent["provider"]): string {
  if (!provider) {
    return "Agent";
  }
  return provider
    .split(/[-_\s]+/)
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function projectAgentDescriptorFields(agent: Agent | null, isTurnActive: boolean) {
  if (!agent) {
    return {
      provider: "codex" as Agent["provider"],
      title: null,
      status: null,
      backgroundWork: undefined,
      pendingPermissionCount: 0,
      requiresAttention: false,
      attentionReason: null,
      isTurnActive,
      isSideChat: false,
    };
  }
  return {
    provider: agent.provider ?? "codex",
    title: agent.title ?? null,
    status: agent.status ?? null,
    backgroundWork: agent.backgroundWork,
    pendingPermissionCount: agent.pendingPermissions.length,
    requiresAttention: agent.requiresAttention ?? false,
    attentionReason: agent.attentionReason ?? null,
    isTurnActive,
    isSideChat: Boolean(readSideChatSourceAgentId(agent.labels)),
  };
}

export function useAgentDescriptor(
  target: { kind: "agent"; agentId: string },
  context: { serverId: string },
): PanelDescriptor {
  useTranslation();
  const descriptorState = useSessionStore(
    useShallow((state) => {
      const session = state.sessions[context.serverId];
      const agent =
        session?.agents?.get(target.agentId) ?? session?.agentDetails?.get(target.agentId) ?? null;
      return projectAgentDescriptorFields(
        agent,
        selectAgentTurnPresentation(session, target.agentId).isActive,
      );
    }),
  );
  const icon = useProviderIcon(descriptorState.provider, context.serverId);
  return buildAgentDescriptor({ ...descriptorState, icon });
}

export function buildAgentDescriptor(input: {
  provider: Agent["provider"];
  title: string | null;
  status: Agent["status"] | null;
  backgroundWork?: Agent["backgroundWork"];
  pendingPermissionCount: number;
  requiresAttention: boolean;
  attentionReason: Agent["attentionReason"];
  isTurnActive: boolean;
  icon: PanelDescriptor["icon"];
  isSideChat?: boolean;
}): PanelDescriptor {
  const provider = input.provider;
  const resolvedLabel = resolveAgentLabel(input.title);
  const sideChatLabel = input.isSideChat ? i18n.t("sideChat.tabTitle") : null;
  const label = resolvedLabel ?? sideChatLabel ?? "";
  const statusBucket = input.status
    ? deriveSidebarStateBucket({
        status: input.isTurnActive ? "running" : input.status,
        backgroundWork: input.backgroundWork,
        pendingPermissionCount: input.pendingPermissionCount,
        requiresAttention: input.requiresAttention,
        attentionReason: input.attentionReason,
      })
    : null;

  return {
    label,
    subtitle:
      statusBucket === "running" && !input.isTurnActive && input.status !== "running"
        ? i18n.t("message.backgroundWork.running")
        : (sideChatLabel ?? `${formatProviderLabel(provider)} agent`),
    tooltip: resolvedLabel ?? sideChatLabel ?? `${formatProviderLabel(provider)} agent`,
    titleState: resolvedLabel || sideChatLabel ? "ready" : "loading",
    icon: input.icon,
    statusBucket,
  };
}
