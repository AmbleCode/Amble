import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { VIDEO_PLAYBACK_DIAGNOSTIC_CODES as VIDEO } from "@getpaseo/protocol/errors";
import { useEffect, useState } from "react";
import { isWeb } from "@/constants/platform";
import type { HostProfile } from "@/types/host-connection";
import { buildDownloadUrl, resolveDaemonDownloadTarget } from "@/stores/download-store";
import { canOpenVideoOnRoute, isHostLocalConnection } from "./policy";
import { loadBrowserVideoSource } from "./browser-source";
import { openVideoStreamSource } from "./stream-source";
import { exposeVideoStream } from "./stream-platform";
import { loadConnectionVideoSource } from "./buffered-source";

export type LocalVideoSourceState =
  | { status: "blocked" }
  | { status: "loading" }
  | { status: "ready"; uri: string }
  | { status: "error"; message: string };

function playbackError(error: unknown): string {
  if (error instanceof Error && error.message === VIDEO.CLIENT_UPDATE_REQUIRED)
    return `Update Amble on this device to stream videos. (${VIDEO.CLIENT_UPDATE_REQUIRED})`;
  if (error instanceof Error && error.message === VIDEO.BROWSER_UNAVAILABLE)
    return `Video streaming needs a browser with service worker support on a secure connection. (${VIDEO.BROWSER_UNAVAILABLE})`;
  return `Could not open this video. Reopen it to reconnect, or download it to use another player. (${VIDEO.FAILED})`;
}

export function useLocalVideoSource(input: {
  client: DaemonClient | null;
  daemonProfile: HostProfile | undefined;
  cwd: string | null;
  path: string | null;
  uploadPath?: string;
  enabled: boolean;
}): LocalVideoSourceState {
  const { client, daemonProfile, cwd, path, uploadPath, enabled } = input;
  const route = client?.getConnectionRoute();
  const routeType = route?.type;
  const routeEndpoint = route?.endpoint;
  const isHostLocal = daemonProfile?.connections.some(isHostLocalConnection) ?? false;
  const routeAllowed = canOpenVideoOnRoute(route, isHostLocal);
  const [state, setState] = useState<LocalVideoSourceState>({ status: "blocked" });

  useEffect(() => {
    if (
      !enabled ||
      !client ||
      !client.isConnected ||
      (!cwd && !uploadPath) ||
      !path ||
      !routeAllowed
    ) {
      setState({ status: "blocked" });
      return;
    }
    const directEndpoint = routeType === "directTcp" ? routeEndpoint : undefined;
    let cancelled = false;
    let objectUrl: string | null = null;
    let closeStream: (() => void) | undefined;
    const abortController = new AbortController();
    const streamsRanges = client.supportsFileMedia?.() === true;
    const downloadsOnConnection = streamsRanges || client.supportsFileDownloads?.() === true;
    const unsubscribe = client.subscribeConnectionStatus((connection) => {
      if (connection.status === "connected") return;
      abortController.abort();
      closeStream?.();
      if (!cancelled)
        setState({
          status: "error",
          message: `The video connection closed. Reopen the video after reconnecting. (${VIDEO.DISCONNECTED})`,
        });
    });
    setState({ status: "loading" });
    void (async () => {
      try {
        const payload = uploadPath
          ? await client.requestUploadDownloadToken(uploadPath)
          : await client.requestDownloadToken(cwd!, path);
        if (payload.error || !payload.token) {
          throw new Error(payload.error ?? "Could not authorize video playback.");
        }
        const allowed = () =>
          !cancelled &&
          client.isConnected &&
          canOpenVideoOnRoute(client.getConnectionRoute(), isHostLocal) &&
          client.getConnectionRoute()?.type === routeType &&
          client.getConnectionRoute()?.endpoint === routeEndpoint;
        if (downloadsOnConnection) {
          const source = streamsRanges
            ? await openVideoStreamSource({
                request: (command) => client.fileDownload(command),
                token: payload.token,
                signal: abortController.signal,
                allowed,
              })
            : await loadConnectionVideoSource({
                client,
                token: payload.token,
                mimeType: payload.mimeType ?? "",
                signal: abortController.signal,
                allowed,
              });
          closeStream = source.close;
          const exposed = await exposeVideoStream(source, abortController.signal);
          closeStream = () => {
            exposed.close();
            source.close();
          };
          if (!allowed()) {
            closeStream();
            return;
          }
          setState({ status: "ready", uri: exposed.uri });
          return;
        }
        const target = resolveDaemonDownloadTarget(daemonProfile, directEndpoint);
        if (!target.baseUrl) {
          throw new Error("The local host address is unavailable.");
        }
        if (!allowed()) {
          if (!cancelled) setState({ status: "blocked" });
          return;
        }
        const uri = buildDownloadUrl(target.baseUrl, payload.token, target.authCredentials);
        if (isWeb) {
          const loadedUrl = await loadBrowserVideoSource(
            buildDownloadUrl(target.baseUrl, payload.token, null),
            target.authHeader,
            abortController.signal,
          );
          if (cancelled) {
            URL.revokeObjectURL(loadedUrl);
            return;
          }
          objectUrl = loadedUrl;
          if (!allowed()) {
            URL.revokeObjectURL(loadedUrl);
            objectUrl = null;
            setState({ status: "blocked" });
          } else {
            setState({ status: "ready", uri: loadedUrl });
          }
        } else if (!cancelled) {
          setState({ status: "ready", uri });
        }
      } catch (error) {
        closeStream?.();
        if (!cancelled) {
          setState({
            status: "error",
            message: playbackError(error),
          });
        }
      }
    })();
    return () => {
      cancelled = true;
      unsubscribe();
      abortController.abort();
      closeStream?.();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [
    client,
    cwd,
    daemonProfile,
    enabled,
    isHostLocal,
    path,
    routeAllowed,
    routeEndpoint,
    routeType,
    uploadPath,
  ]);

  return state;
}
