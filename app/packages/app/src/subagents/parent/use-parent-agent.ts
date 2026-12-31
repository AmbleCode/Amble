// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createContext, useCallback, useContext } from "react";
import { useTranslation } from "react-i18next";
import { getParentAddressFromLabels } from "@getpaseo/protocol/agent-labels";
import { hostDisplayName } from "@/hosts/host-display-name";
import { useHosts } from "@/runtime/host-runtime";
import { useAgentDescriptor } from "@/agent-presentation";
import type { PanelDescriptor } from "@/panels/panel-registry";
import { useLeaveSheet } from "@/screens/workspace/sheet-pane";
import { useSessionStore } from "@/stores/session-store";
import type { SidebarStateBucket } from "@/utils/sidebar-agent-state";
import { useOpenAgentLink } from "../opener";

export interface ParentAgent {
  /** The parent's title, or null while it has none — callers fall back to a generic name. */
  label: string | null;
  icon: PanelDescriptor["icon"];
  statusBucket: SidebarStateBucket | null;
  open: () => void;
}

/** Surfaces such as Bots own their navigation, so they show no way back to a parent agent. */
export const HideParentReturnContext = createContext(false);

/** The parent of a managed agent, or null for a root or detached agent. */
export function useParentAgentId(serverId: string, agentId: string): string | null {
  const hidden = useContext(HideParentReturnContext);
  const parentId = useSessionStore((state) => {
    const session = state.sessions[serverId];
    const agent = session?.agents.get(agentId) ?? session?.agentDetails.get(agentId);
    return agent?.parentAgentId ?? null;
  });
  return hidden ? null : parentId;
}

/**
 * Where the parent lives. A child another computer started carries that computer's server id in
 * its labels; a same-computer child carries none and shares the child's server.
 */
export function useParentAgentAddress(
  serverId: string,
  agentId: string,
): { serverId: string; agentId: string | null } {
  const parentServerId = useSessionStore((state) => {
    const session = state.sessions[serverId];
    const agent = session?.agents.get(agentId) ?? session?.agentDetails.get(agentId);
    return getParentAddressFromLabels(agent?.labels, serverId)?.serverId ?? serverId;
  });
  return { serverId: parentServerId, agentId: useParentAgentId(serverId, agentId) };
}

/** The parent as its own tab presents it, and the way back to it. */
export function useParentAgent(
  serverId: string,
  parentAgentId: string,
  /** The child's own computer; a parent on another one is named with its computer. */
  childServerId: string = serverId,
): ParentAgent {
  const { t } = useTranslation();
  const hosts = useHosts();
  const descriptor = useAgentDescriptor({ kind: "agent", agentId: parentAgentId }, { serverId });
  const leaveSheet = useLeaveSheet();
  const openAgentLink = useOpenAgentLink();
  // Going back to the parent leaves the sheet the child is shown in. When the child was chosen
  // from the parent's list, closing the sheet already uncovers the parent; otherwise the parent
  // may live anywhere, even another workspace, and navigateToAgent opens it wherever it is.
  const open = useCallback(() => {
    if (leaveSheet({ kind: "agent", agentId: parentAgentId })) return;
    openAgentLink({ serverId, agentId: parentAgentId });
  }, [leaveSheet, openAgentLink, parentAgentId, serverId]);
  // A parent on another computer reads "<title> on <computer>", with no error when that computer
  // is offline: the title is simply the generic name until it is known.
  const baseLabel = descriptor.untitled ? null : descriptor.label || null;
  const label =
    serverId === childServerId
      ? baseLabel
      : t("subagents.parent.parentOnComputer", {
          label: baseLabel ?? t("subagents.parent.parentAgent"),
          computer: hostDisplayName(
            hosts.find((host) => host.serverId === serverId) ?? { serverId },
          ),
        });
  return {
    label,
    icon: descriptor.icon,
    statusBucket: descriptor.statusBucket,
    open,
  };
}
