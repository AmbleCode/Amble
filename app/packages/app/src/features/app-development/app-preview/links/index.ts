import { useEffect, useRef } from "react";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { Platform } from "react-native";
import type { ToastApi } from "@/components/toast-host";
import { getIsElectron } from "@/constants/platform";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { useStableEvent } from "@/hooks/use-stable-event";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import {
  PHONE_PROJECT_PREVIEW_V1_MESSAGE,
  phonePreviewV1Unavailable,
} from "@/features/mobile-viewer/client-preview";
import { openStudioPreview } from "../open-preview";
import { openLocalWebPreview } from "./open";
import { parseLocalWebUrl } from "./local-url";

const failures: Record<string, string> = {
  PREVIEW_NO_SERVICE:
    "This link does not match an app service in this workspace. Add its port in project scripts, then retry.",
  PREVIEW_APP_STOPPED:
    "This app is stopped. Start it from the workspace app controls, then retry the link.",
  PREVIEW_ACCESS_DENIED:
    "App preview access was denied. Check this workspace's access on the computer.",
  PREVIEW_URL_UNAVAILABLE:
    "This local address cannot be opened through App Preview. Check the app service address and retry.",
  PREVIEW_DISCONNECTED: "The computer is disconnected. Reconnect and retry the link.",
  PREVIEW_VIEWER_BUSY: "Another app preview is open. Close it and retry this link.",
  PREVIEW_CLIENT_FAILED:
    "App Preview could not open this page. Retry the link or check the app on the computer.",
  PREVIEW_CLIENT_UNAVAILABLE: PHONE_PROJECT_PREVIEW_V1_MESSAGE,
};

export function useLocalWebPreviewLinks(input: {
  serverId: string;
  workspaceId?: string | null;
  client: DaemonClient | null;
  isCompact: boolean;
  toast?: ToastApi | null;
}): (url: string) => boolean {
  const local = useIsLocalDaemon(input.serverId);
  const active = useRetainedPanelActive();
  const current = useRef({ ...input, active });
  current.current = { ...input, active };
  const generation = useRef(0);
  const pending = useRef<string | null>(null);
  useEffect(
    () => () => {
      generation.current++;
      pending.current = null;
    },
    [input.serverId, input.workspaceId, input.client, active],
  );

  return useStableEvent((raw: string) => {
    const url = parseLocalWebUrl(raw);
    if (!url) return false;
    if (!active || pending.current === raw) return true;
    const request = ++generation.current;
    const { serverId, workspaceId, client } = input;
    const isActive = () =>
      generation.current === request &&
      current.current.active &&
      current.current.serverId === serverId &&
      current.current.workspaceId === workspaceId &&
      current.current.client === client &&
      client?.isConnected === true;
    pending.current = raw;
    void (async () => {
      if (!client?.isConnected) throw new Error("PREVIEW_DISCONNECTED");
      if (!workspaceId) throw new Error("PREVIEW_NO_SERVICE");
      if (phonePreviewV1Unavailable(Platform.OS, "project"))
        throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
      const workspaceKey = buildWorkspaceTabPersistenceKey({ serverId, workspaceId });
      if (!workspaceKey) throw new Error("PREVIEW_NO_SERVICE");
      await openLocalWebPreview(
        {
          url,
          serverId,
          workspaceId,
          workspaceKey,
          isCompact: input.isCompact,
          isLocalHost: local && Platform.OS === "web" && getIsElectron(),
          isActive,
        },
        { listWorkspaceScripts: (id) => client.listWorkspaceScripts(id), open: openStudioPreview },
      );
    })()
      .catch((error: unknown) => {
        if (
          generation.current !== request ||
          !current.current.active ||
          current.current.serverId !== serverId ||
          current.current.workspaceId !== workspaceId ||
          current.current.client !== client
        )
          return;
        const code =
          error instanceof Error && Object.hasOwn(failures, error.message)
            ? error.message
            : "PREVIEW_CLIENT_FAILED";
        input.toast?.show(`${failures[code]} (${code})`, { variant: "error" });
      })
      .finally(() => {
        if (generation.current === request) pending.current = null;
      });
    return true;
  });
}
