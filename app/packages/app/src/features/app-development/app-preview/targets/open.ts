import { useCallback } from "react";
import { Platform } from "react-native";
import { useRouter } from "expo-router";
import type { StreamSource } from "@getpaseo/protocol/remote-desktop";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { useIsCompactFormFactor } from "@/constants/layout";
import { getIsElectron } from "@/constants/platform";
import { useHostRuntimeSnapshot } from "@/runtime/host-runtime";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { resolveWorkspaceScriptLink } from "@/utils/workspace-script-links";
import { openStudioPreview } from "../open-preview";
import { openStartingStudioPreview, type StartingStudioPreview } from "../starting-preview";
import type { PreviewTarget } from "./model";

/**
 * Opens a host remote app. Desktop/browser web reuses the Studio viewer tab;
 * native pushes the full-screen viewer route, which renders the same session
 * through the platform WebView (ADR-0030).
 */
export function useRemoteAppOpener(serverId: string, workspaceId: string) {
  const compact = useIsCompactFormFactor();
  const router = useRouter();
  return useCallback(
    (source: StreamSource, focus: boolean) => {
      if (Platform.OS !== "web") {
        router.push({
          pathname: "/viewer",
          params: {
            serverId,
            sourceId: source.sourceId,
            title: source.title,
            grant: "view",
          },
        });
        return;
      }
      const workspaceKey = buildWorkspaceTabPersistenceKey({ serverId, workspaceId });
      if (!workspaceKey) return;
      void openStudioPreview({
        workspaceKey,
        url: "about:blank",
        isCompact: compact,
        focus,
        remoteApp: {
          serverId,
          sourceId: source.sourceId,
          title: source.title,
          grant: "view",
        },
      });
    },
    [compact, router, serverId, workspaceId],
  );
}

export function usePreviewTargetOpener(serverId: string, workspaceId: string) {
  const local = useIsLocalDaemon(serverId);
  const compact = useIsCompactFormFactor();
  const connection = useHostRuntimeSnapshot(serverId)?.activeConnection ?? null;
  return useCallback(
    async (
      target: PreviewTarget,
      script: WorkspaceScriptPayload,
      focus: boolean,
      opening?: StartingStudioPreview,
    ) => {
      const workspaceKey = buildWorkspaceTabPersistenceKey({ serverId, workspaceId });
      if (!workspaceKey) return;
      // A per-client project has no shared service URL to load; open its own
      // instance through the authenticated private viewer.
      if (script.backendMode === "per-client") {
        await openStudioPreview({
          workspaceKey,
          url: "about:blank",
          isCompact: compact,
          previewTarget: target,
          focus,
          remoteTarget: { serverId, workspaceId, scriptName: script.scriptName },
        });
        return;
      }
      const url = resolveWorkspaceScriptLink({ script, activeConnection: connection }).primary?.url;
      if (!url) throw new Error("PREVIEW_URL_UNAVAILABLE: The app service has no preview address.");
      const input = {
        workspaceKey,
        url,
        serviceScriptName: script.scriptName,
        isCompact: compact,
        previewTarget: target,
        focus,
        ...(!local || Platform.OS !== "web" || !getIsElectron()
          ? { remoteTarget: { serverId, workspaceId, scriptName: script.scriptName } }
          : {}),
      };
      if (opening) opening.complete(input);
      else await openStudioPreview(input);
    },
    [serverId, workspaceId, local, compact, connection],
  );
}

export function usePreviewTargetStarter(serverId: string, workspaceId: string) {
  const compact = useIsCompactFormFactor();
  const connection = useHostRuntimeSnapshot(serverId)?.activeConnection ?? null;
  return useCallback(
    (target: PreviewTarget, script: WorkspaceScriptPayload, focus: boolean) => {
      const workspaceKey = buildWorkspaceTabPersistenceKey({ serverId, workspaceId });
      if (!workspaceKey) return null;
      return openStartingStudioPreview({
        workspaceKey,
        url:
          resolveWorkspaceScriptLink({ script, activeConnection: connection }).primary?.url ??
          "about:blank",
        serviceScriptName: script.scriptName,
        isCompact: compact,
        previewTarget: target,
        focus,
      });
    },
    [serverId, workspaceId, compact, connection],
  );
}
