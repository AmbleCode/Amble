import { useCallback, useLayoutEffect, useRef, useState } from "react";
import {
  openStudioPreview,
  startProjectPreview,
  type PreviewClient,
} from "@/features/app-development/app-preview";
import {
  getClientPreviewBridge,
  openRemotePreview,
  presentWorkspacePreview,
} from "@/features/mobile-viewer/client-preview";
import { isNative } from "@/constants/platform";
import { openWorkspaceApp, type WorkspaceAppPorts } from "./open-workspace-app";
import { useMobileToolsState } from "./tools-state";

export type AppStartupStage = "resume" | "service-start" | "viewer-open";
export type AppStartupCode =
  | "PREVIEW_ACCESS_DENIED"
  | "PREVIEW_ACCESS_REVOKED"
  | "PREVIEW_CLIENT_UNAVAILABLE"
  | "PREVIEW_CONFIG_INVALID"
  | "PREVIEW_CONNECTION_TIMEOUT"
  | "PREVIEW_DISCONNECTED"
  | "PREVIEW_INSTANCE_UNSUPPORTED"
  | "PREVIEW_LIST_FAILED"
  | "PREVIEW_NO_SERVICE"
  | "PREVIEW_PAID_REQUIRED"
  | "PREVIEW_REMOTE_AUTHORITY_REPLACED"
  | "PREVIEW_START_FAILED"
  | "PREVIEW_START_TIMEOUT"
  | "PREVIEW_VIEWER_BUSY"
  | "PREVIEW_STARTUP_FAILED";

export interface AppStartupFailure {
  stage: AppStartupStage;
  code: AppStartupCode;
}

const knownStartupCodes = new Set<AppStartupCode>([
  "PREVIEW_ACCESS_DENIED",
  "PREVIEW_ACCESS_REVOKED",
  "PREVIEW_CLIENT_UNAVAILABLE",
  "PREVIEW_CONFIG_INVALID",
  "PREVIEW_CONNECTION_TIMEOUT",
  "PREVIEW_DISCONNECTED",
  "PREVIEW_INSTANCE_UNSUPPORTED",
  "PREVIEW_LIST_FAILED",
  "PREVIEW_NO_SERVICE",
  "PREVIEW_PAID_REQUIRED",
  "PREVIEW_REMOTE_AUTHORITY_REPLACED",
  "PREVIEW_START_FAILED",
  "PREVIEW_START_TIMEOUT",
  "PREVIEW_VIEWER_BUSY",
]);

/** Fixed local codes only; never forward a host error, URL, or service output. */
function startupCode(error: unknown, stage: AppStartupStage): AppStartupCode {
  if (!(error instanceof Error)) return "PREVIEW_STARTUP_FAILED";
  const prefix = /^([A-Z][A-Z0-9_]+)(?::|$)/.exec(error.message)?.[1];
  return prefix &&
    knownStartupCodes.has(prefix as AppStartupCode) &&
    (error.message === prefix || stage === "service-start")
    ? (prefix as AppStartupCode)
    : "PREVIEW_STARTUP_FAILED";
}

const appPorts: WorkspaceAppPorts = {
  resume: async (workspace) => {
    if (!isNative) return false;
    if (workspace.scriptName)
      return (
        (await getClientPreviewBridge()?.present?.(
          { ...workspace, scriptName: workspace.scriptName },
          { expanded: true },
        )) ?? false
      );
    return presentWorkspacePreview(workspace, { expanded: true });
  },
  start: (input) => startProjectPreview(input),
  open: async (target) => {
    if (isNative) await openRemotePreview(target, { expanded: true, replaceExisting: true });
    else
      await openStudioPreview({
        workspaceKey: `${target.serverId}:${target.workspaceId}`,
        url: "about:blank",
        remoteTarget: target,
        isCompact: true,
      });
  },
  configure: ({ serverId, workspaceId }) =>
    useMobileToolsState.getState().open(serverId, workspaceId),
};

export function useStudioStartup(
  input: {
    enabled: boolean;
    selectedServerId?: string | null;
    selectedServerIds?: readonly string[];
    serverId: string | undefined;
    workspaceId: string | undefined;
    scriptName: string | undefined;
    resumeScriptName?: string;
    client: PreviewClient | null;
    connected: boolean;
    onError(failure: AppStartupFailure): void;
    onPreviewTerminalAvailable?(terminalId: string): void;
  },
  ports: WorkspaceAppPorts = appPorts,
) {
  const {
    enabled,
    selectedServerId,
    selectedServerIds,
    serverId,
    workspaceId,
    scriptName,
    resumeScriptName,
    client,
    connected,
    onError,
    onPreviewTerminalAvailable,
  } = input;
  const generation = useRef(0);
  const mounted = useRef(false);
  const [pending, setPending] = useState(false);
  const cancel = useCallback(() => {
    generation.current++;
    if (mounted.current) setPending(false);
  }, []);
  useLayoutEffect(() => {
    mounted.current = true;
    cancel();
    return () => {
      mounted.current = false;
      cancel();
    };
  }, [
    enabled,
    selectedServerId,
    selectedServerIds,
    serverId,
    workspaceId,
    scriptName,
    resumeScriptName,
    client,
    connected,
    cancel,
    ports,
  ]);
  const start = useCallback(async () => {
    const request = ++generation.current;
    const isActive = () => mounted.current && generation.current === request;
    if (!enabled || !client || !connected || !serverId || !workspaceId || !isActive()) return;
    if (
      selectedServerIds
        ? !selectedServerIds.includes(serverId)
        : selectedServerId && serverId !== selectedServerId
    )
      return;
    setPending(true);
    let stage: AppStartupStage = "resume";
    try {
      await openWorkspaceApp(
        {
          client,
          serverId,
          workspaceId,
          scriptName,
          resumeScriptName,
          isActive,
          onPreviewTerminalAvailable,
        },
        {
          resume: (workspace) => {
            stage = "resume";
            return ports.resume(workspace);
          },
          start: (target) => {
            stage = "service-start";
            return ports.start(target);
          },
          open: (target) => {
            stage = "viewer-open";
            return ports.open(target);
          },
          configure: ports.configure,
        },
      );
    } catch (error) {
      if (isActive()) onError({ stage, code: startupCode(error, stage) });
    } finally {
      if (isActive()) setPending(false);
    }
  }, [
    enabled,
    selectedServerId,
    selectedServerIds,
    client,
    connected,
    serverId,
    workspaceId,
    scriptName,
    resumeScriptName,
    onError,
    onPreviewTerminalAvailable,
    ports,
  ]);
  return { start, cancel, pending };
}
