import { useCallback } from "react";
import { Platform } from "react-native";
import { useRouter } from "expo-router";
import type { StreamSource } from "@getpaseo/protocol/remote-desktop";
import { useIsCompactFormFactor } from "@/constants/layout";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { openStudioPreview } from "../open-preview";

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
