import { useCallback, useState, type ReactNode } from "react";
import { useHostFeature } from "@/runtime/host-features";
import type { WorkspaceTabTarget } from "@/workspace-tabs/model";
import { InviteSheet } from "./invite-sheet";

interface AppShare {
  canShare: boolean;
  hasApp: boolean;
  openSheet: () => void;
}

/**
 * What the workspace header's Share needs: the chat in view (the desktop popover leads with it),
 * and on a compact screen the ⋯ menu row, which opens the same panel as a bottom sheet. With
 * another kind of tab in view, Share offers apps and exports alone, as before.
 */
export function useHeaderShare(input: {
  serverId: string;
  isMobile: boolean;
  hostName?: string;
  activeTarget: WorkspaceTabTarget | null;
  appShare: AppShare;
}): { chatAgentId: string | undefined; openShare: (() => void) | undefined; sheet: ReactNode } {
  const { serverId, isMobile, hostName, activeTarget, appShare } = input;
  const supported = useHostFeature(serverId, "workspaceShare");
  const chatAgentId = activeTarget?.kind === "agent" ? activeTarget.agentId : undefined;
  const chatOffered = supported && chatAgentId !== undefined;
  const [open, setOpen] = useState(false);
  const show = useCallback(() => setOpen(true), []);
  const hide = useCallback(() => setOpen(false), []);
  const { canShare, hasApp, openSheet } = appShare;
  const appOffered = canShare && hasApp;
  const openContent = useCallback(() => {
    hide();
    openSheet();
  }, [hide, openSheet]);
  const openAppOnly = appOffered ? openSheet : undefined;
  const openShare = isMobile ? (chatOffered ? show : openAppOnly) : undefined;
  const sheet =
    isMobile && open && chatOffered ? (
      <InviteSheet
        key={`${serverId}:${chatAgentId}`}
        serverId={serverId}
        agentId={chatAgentId}
        hostName={hostName}
        onClose={hide}
        onOpenContent={appOffered ? openContent : undefined}
      />
    ) : null;
  return { chatAgentId, openShare, sheet };
}
