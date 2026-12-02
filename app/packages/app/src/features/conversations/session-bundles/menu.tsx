import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { withUnistyles } from "react-native-unistyles";
import { ArrowLeftRight } from "lucide-react-native";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useHostRuntimeSnapshot } from "@/runtime/host-runtime";
import type { Theme } from "@/styles/theme";
import { SessionBundleSheet } from "./sheet";
import { createSessionLinkDependencies } from "@/features/conversations/hosted-conversation-shares";
import {
  getAccountSessionGeneration,
  subscribeAccountSession,
  getAccountBridge,
} from "@/features/account-billing/account";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import type { BundleKnowledgeDependencies } from "./knowledge";

const ThemedHandoff = withUnistyles(ArrowLeftRight);
const mutedColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
// Matches the 16px muted leading icons of the neighbouring workspace actions.
const MENU_HANDOFF_ICON = <ThemedHandoff size={16} uniProps={mutedColor} />;

export function useSessionBundleMenu(serverId: string, workspaceId: string) {
  const [open, setOpen] = useState(false);
  const runtime = useHostRuntimeSnapshot(serverId);
  const workspace = useSessionStore((state) =>
    state.sessions[serverId]?.workspaces.get(workspaceId),
  );
  const knowledge = useMemo<BundleKnowledgeDependencies | null>(() => {
    const client = runtime?.client;
    if (!client || !workspace) return null;
    return {
      computerId: serverId,
      projectId: workspace.projectId,
      workspaceId,
      cwd: workspace.workspaceDirectory,
      client,
      isCurrent() {
        const current = getHostRuntimeStore().getSnapshot(serverId);
        const latest = useSessionStore.getState().sessions[serverId]?.workspaces.get(workspaceId);
        return (
          current?.client === client &&
          current.connectionStatus === "online" &&
          latest?.projectId === workspace.projectId &&
          latest.workspaceDirectory === workspace.workspaceDirectory
        );
      },
    };
  }, [runtime?.client, workspace, workspaceId, serverId]);
  const accountGeneration = useSyncExternalStore(
    subscribeAccountSession,
    getAccountSessionGeneration,
    getAccountSessionGeneration,
  );
  const sharing = useMemo(
    () =>
      runtime?.client
        ? createSessionLinkDependencies(runtime.client, workspaceId, () => {
            const current = getHostRuntimeStore().getSnapshot(serverId);
            return (
              getAccountSessionGeneration() === accountGeneration &&
              current?.client === runtime.client &&
              current.connectionStatus === "online"
            );
          })
        : null,
    [runtime?.client, workspaceId, serverId, accountGeneration],
  );
  const openSheet = useCallback(() => {
    setOpen(true);
    // Account readiness must never block the existing local export/import surface.
    void getAccountBridge()
      ?.request({ action: "status" })
      .catch(() => undefined);
  }, []);
  const closeSheet = useCallback(() => setOpen(false), []);
  return {
    item: (
      <DropdownMenuItem
        testID="workspace-session-bundle"
        leading={MENU_HANDOFF_ICON}
        onSelect={openSheet}
      >
        Session handoff...
      </DropdownMenuItem>
    ),
    sheet: open ? (
      <SessionBundleSheet
        key={`${serverId}:${workspaceId}:${runtime?.clientGeneration ?? 0}`}
        client={runtime?.client ?? null}
        workspaceId={workspaceId}
        onClose={closeSheet}
        sharing={sharing}
        knowledge={knowledge}
      />
    ) : null,
  };
}
