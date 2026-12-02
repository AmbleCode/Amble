import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { useSessionStore } from "@/stores/session-store";
import { useHostRuntimeSnapshot } from "@/runtime/host-runtime";
import { useIsCompactFormFactor } from "@/constants/layout";
import { getIsElectron } from "@/constants/platform";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { resolveWorkspaceScriptLink } from "@/utils/workspace-script-links";
import { useToast } from "@/contexts/toast-context";
import { openStartingStudioPreview } from "./starting-preview";
import { startProjectPreview } from "./startup";
import { revealPreviewTerminal } from "./terminal-placement";

interface ScriptPreviewLaunchInput {
  serverId: string;
  workspaceId: string;
  scripts: readonly WorkspaceScriptPayload[];
  active?: boolean;
  onScriptTerminalStarted?(terminalId: string, background?: boolean): void;
  onOpenUrlInBrowserTab?(url: string, scriptName: string): void;
}

function studioRemoteTarget(
  serverId: string,
  workspaceId: string,
  scriptName: string,
  local: boolean,
) {
  return !local || Platform.OS !== "web" || !getIsElectron()
    ? { serverId, workspaceId, scriptName }
    : undefined;
}

/** The workspace owns startup so splitting or resizing its toolbar cannot cancel it. */
export function useScriptPreviewLaunch({
  serverId,
  workspaceId,
  scripts,
  active = true,
  onScriptTerminalStarted,
  onOpenUrlInBrowserTab,
}: ScriptPreviewLaunchInput) {
  const compact = useIsCompactFormFactor();
  const local = useIsLocalDaemon(serverId);
  const toast = useToast();
  const client = useSessionStore((state) => state.sessions[serverId]?.client ?? null);
  const activeConnection = useHostRuntimeSnapshot(serverId)?.activeConnection ?? null;
  const [pendingApp, setPendingApp] = useState<{
    serverId: string;
    workspaceId: string;
    scriptName: string;
  } | null>(null);
  const appAttempt = useRef<{ scriptName: string } | null>(null);
  const cancelAppStart = useCallback(() => {
    appAttempt.current = null;
    setPendingApp(null);
  }, []);
  useEffect(() => {
    cancelAppStart();
    return () => {
      appAttempt.current = null;
    };
  }, [client, serverId, workspaceId, active, cancelAppStart]);

  const startApp = useCallback(
    async (scriptName: string) => {
      if (!active || !client || appAttempt.current?.scriptName === scriptName) return;
      const attempt = { scriptName };
      appAttempt.current = attempt;
      const isActive = () => appAttempt.current === attempt;
      setPendingApp({ serverId, workspaceId, scriptName });
      const script = scripts.find((candidate) => candidate.scriptName === scriptName);
      const workspaceKey = buildWorkspaceTabPersistenceKey({ serverId, workspaceId });
      const remoteTarget = studioRemoteTarget(serverId, workspaceId, scriptName, local);
      const opening =
        script && workspaceKey
          ? openStartingStudioPreview({
              workspaceKey,
              url:
                resolveWorkspaceScriptLink({ script, activeConnection }).primary?.url ??
                "about:blank",
              serviceScriptName: scriptName,
              isCompact: compact,
              remoteTarget,
            })
          : null;
      try {
        const preview = await startProjectPreview({
          client,
          workspaceId,
          scriptName,
          isActive,
          onStatus: () => undefined,
          onServiceStarted: (terminalId) => onScriptTerminalStarted?.(terminalId, true),
          onServiceTerminalAvailable: (terminalId) => {
            if (isActive())
              revealPreviewTerminal({
                workspaceKey: buildWorkspaceTabPersistenceKey({ serverId, workspaceId }),
                terminalId,
                isCompact: compact,
              });
          },
        });
        if (!preview || !isActive()) return;
        const link = resolveWorkspaceScriptLink({ script: preview, activeConnection }).primary;
        if (!link)
          throw new Error("PREVIEW_URL_UNAVAILABLE: Check the app service port and retry.");
        if (opening) opening.complete({ url: link.url, remoteTarget });
        else onOpenUrlInBrowserTab?.(link.url, preview.scriptName);
      } catch (error) {
        if (isActive())
          toast.show(
            error instanceof Error
              ? error.message
              : "PREVIEW_START_FAILED: Unable to open the app.",
            { variant: "error" },
          );
      } finally {
        opening?.dispose();
        if (isActive()) cancelAppStart();
      }
    },
    [
      client,
      active,
      compact,
      local,
      scripts,
      workspaceId,
      serverId,
      activeConnection,
      onScriptTerminalStarted,
      onOpenUrlInBrowserTab,
      toast,
      cancelAppStart,
    ],
  );

  return useMemo(
    () => ({ pendingApp, startApp, cancelAppStart }),
    [pendingApp, startApp, cancelAppStart],
  );
}

export type ScriptPreviewLaunch = ReturnType<typeof useScriptPreviewLaunch>;
