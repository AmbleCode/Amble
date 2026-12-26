import { useCallback, useState } from "react";
import { Platform } from "react-native";
import type { SidebarWorkspacePlacement } from "@/hooks/use-sidebar-workspaces-list";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useWorkspace } from "@/stores/session-store-hooks";
import { openProjectSettings } from "@/navigation/settings-navigation";
import {
  isPerClientPreview,
  PREVIEW_INSTANCE_UNSUPPORTED_MESSAGE,
  openStudioPreview,
} from "@/features/app-development/app-preview";
import { useHostFeature } from "@/runtime/host-features";
import { useIsCompactFormFactor } from "@/constants/layout";
import { openRemotePreview } from "@/features/mobile-viewer/client-preview";
import { navigateToWorkspace } from "@/stores/navigation-active-workspace-store";
import { usePanelStore } from "@/stores/panel-store";
import { reportOrFallback } from "@/features/remote-desktop/remote-viewing-allowance";
import {
  createAppLauncher,
  describeLaunchFailure,
  SLOW_START_MESSAGE,
  type AppLaunchStatus,
} from "./launch";
import { selectLaunchService } from "./catalog";
import { LauncherTile } from "./tile";
import { useGuardedLauncherPress } from "./drag.types";

export type Launcher = ReturnType<typeof createAppLauncher>;

/** One project tile. Launch sequencing stays in launch.ts; this owns UI only. */
export function LauncherAppTile({
  placement,
  launcher,
  onClose,
  onError,
  iconDataUri,
  launching,
  setLaunching,
}: {
  placement: SidebarWorkspacePlacement;
  launcher: Launcher;
  onClose(): void;
  onError(message: string): void;
  iconDataUri: string | null;
  launching: boolean;
  setLaunching(value: boolean): void;
}) {
  const { serverId, workspaceId } = placement;
  const workspace = useWorkspace(serverId, workspaceId);
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const isCompact = useIsCompactFormFactor();
  const [status, setStatus] = useState<AppLaunchStatus | null>(null);
  const service = selectLaunchService(workspace?.scripts ?? []);
  const perClientInstancesSupported = useHostFeature(serverId, "previewPerClientInstances");
  const busy = status?.phase === "starting" || status?.phase === "opening";
  // A refused viewing channel reads as a generic disconnect. When a Free host refused remote
  // viewing (Free is local network only), the notice replaces the toast; any other failure
  // keeps its message.
  const reportFailure = useCallback(
    (message: string) => {
      const code = /^(PREVIEW_PAID_REQUIRED|PREVIEW_DISCONNECTED):/.exec(message)?.[1];
      if (!code) {
        onError(message);
        return;
      }
      void reportOrFallback({ surface: "preview", code, serverId }, () => onError(message));
    },
    [onError, serverId],
  );
  const launch = useCallback(async () => {
    if (!client || !connected || !workspace) return;
    if (!service) {
      onClose();
      if (workspace.projectId) openProjectSettings(serverId, workspace.projectId);
      return;
    }
    setLaunching(true);
    const openTarget = async (
      target: { serverId: string; workspaceId: string; scriptName: string },
      isActive: () => boolean,
    ) => {
      if (!isActive()) return;
      if (Platform.OS === "web") {
        await openStudioPreview({
          workspaceKey: placement.workspaceKey,
          url: "about:blank",
          isCompact,
          remoteTarget: target,
          onSelected: () => {
            if (isActive()) {
              navigateToWorkspace({ serverId, workspaceId, preserveFocusedTab: true });
              usePanelStore.getState().showMobileAgent();
            }
          },
          waitUntilLoaded: isActive,
          onSlowLoad: () => {
            if (isActive()) setStatus({ phase: "opening", message: SLOW_START_MESSAGE });
          },
        });
      } else {
        await openRemotePreview(target, { expanded: true });
      }
      if (isActive()) {
        navigateToWorkspace({ serverId, workspaceId, preserveFocusedTab: true });
        usePanelStore.getState().showMobileAgent();
        onClose();
      }
    };
    // A per-client project has no shared service to start: the private viewer asks
    // the host for this client's own instance, so go straight to opening it.
    if (isPerClientPreview(service)) {
      try {
        if (!perClientInstancesSupported) throw new Error(PREVIEW_INSTANCE_UNSUPPORTED_MESSAGE);
        await openTarget({ serverId, workspaceId, scriptName: service.scriptName }, () => true);
      } catch (error) {
        reportFailure(describeLaunchFailure(error));
      } finally {
        setLaunching(false);
      }
      return;
    }
    const result = await launcher.launch({
      client,
      serverId,
      workspaceId,
      scriptName: service.scriptName,
      onStatus: setStatus,
      open: openTarget,
    });
    if (result.status === "error") reportFailure(result.message);
    setLaunching(false);
  }, [
    client,
    connected,
    workspace,
    service,
    serverId,
    workspaceId,
    perClientInstancesSupported,
    launcher,
    onClose,
    reportFailure,
    setLaunching,
    isCompact,
    placement.workspaceKey,
  ]);
  const guardPress = useGuardedLauncherPress();
  const guardedLaunch = useCallback(() => guardPress(launch)(), [guardPress, launch]);
  // Workspaces that belong to no project have no tile to launch from.
  if (!placement.projectName || !placement.projectViewKey) return null;
  return (
    <LauncherTile
      name={placement.projectName}
      projectViewKey={placement.projectViewKey}
      iconDataUri={iconDataUri}
      busy={busy}
      disabled={!connected || !workspace || launching}
      onPress={guardedLaunch}
    />
  );
}
