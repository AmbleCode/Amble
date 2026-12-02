import {
  registerRemotePreviewCleanup,
  resolveNativeRemotePreview,
} from "@/features/remote-routes/remote-access/client";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { exchange } from "@/utils/native-encrypted-relay";
import { openWebPreviewChannel } from "@/utils/preview-channel.web";
import { createHostedPreviewTransport, type HostedPreviewSession } from "./hosted-transport";
import { openHostedRtcViewer, type HostedRtcViewer } from "./hosted-rtc-viewer";
import { mayUseHostedRendered, mayUseHostedRtc } from "./hosted-rtc-capability";
import type { RemoteStudioBridge } from "./remote-studio";
import type { RenderedPreviewInput } from "@getpaseo/protocol/rendered-preview";

interface Viewer {
  serverId: string;
  session: HostedPreviewSession;
  renderId: string;
  videoReady: boolean;
  persistentFrames: boolean;
  rtcViewer?: HostedRtcViewer;
  controller: AbortController;
  controlTimer: ReturnType<typeof setInterval>;
  closing?: Promise<void>;
}
type StudioClient = NonNullable<ReturnType<ReturnType<typeof getHostRuntimeStore>["getClient"]>>;
function requireViewerClient(serverId: string, initialPath?: string): StudioClient {
  const client = getHostRuntimeStore().getClient(serverId);
  if (!client?.isConnected) throw new Error("PREVIEW_DISCONNECTED");
  if (!mayUseHostedRendered(client)) throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
  if (
    initialPath &&
    client.getLastServerInfoMessage()?.features?.previewRenderedNavigation !== true
  )
    throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
  return client;
}
function supportedRtcRoutes(client: StudioClient): Array<"lan" | "relay"> {
  const features = client.getLastServerInfoMessage()?.features;
  return [
    ...(features?.previewRtcLan === true ? ["lan" as const] : []),
    ...(features && "previewRtcRelay" in features && features.previewRtcRelay === true
      ? ["relay" as const]
      : []),
  ];
}
function supportsViewerVideo(
  client: StudioClient,
  route: "rtc" | "web" | undefined,
  rtcViewer: HostedRtcViewer | undefined,
): rtcViewer is HostedRtcViewer {
  const features = client.getLastServerInfoMessage()?.features;
  return (
    route === "rtc" &&
    rtcViewer !== undefined &&
    features !== undefined &&
    "previewRenderedVideo" in features &&
    features.previewRenderedVideo === true
  );
}

/** Project-scoped, image-only Studio viewer. No app DOM runs in the client. */
export function createHostedRenderedStudioBridge(): RemoteStudioBridge {
  const viewers = new Map<string, Viewer>();
  const generations = new Map<string, number>();
  let activeSelection = 0;
  let transition = Promise.resolve();
  const exclusive = async <T>(work: () => Promise<T>): Promise<T> => {
    const previous = transition;
    let release!: () => void;
    transition = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await work();
    } finally {
      release();
    }
  };
  const closeViewer = async (viewerId: string) => {
    const viewer = viewers.get(viewerId);
    if (!viewer) return;
    clearInterval(viewer.controlTimer);
    viewer.closing ??= (async () => {
      const deadline = setTimeout(() => {
        viewer.controller.abort();
        void viewer.rtcViewer?.close().catch(() => undefined);
      }, 1000);
      try {
        await viewer.session.renderClose(viewer.renderId).catch(() => undefined);
        await viewer.session.close().catch(() => undefined);
      } finally {
        clearTimeout(deadline);
        await viewer.rtcViewer?.close().catch(() => undefined);
        viewer.controller.abort();
      }
    })();
    await viewer.closing;
    viewers.delete(viewerId);
  };
  registerRemotePreviewCleanup(async (serverId) => {
    generations.set(serverId, (generations.get(serverId) ?? 0) + 1);
    await exclusive(async () => {
      await Promise.all(
        [...viewers]
          .filter(([, viewer]) => viewer.serverId === serverId)
          .map(([id]) => closeViewer(id)),
      );
    });
  });
  return {
    authentication(viewerId) {
      const viewer = viewers.get(viewerId);
      if (
        !viewer ||
        getHostRuntimeStore().getClient(viewer.serverId)?.getLastServerInfoMessage()?.features
          ?.previewAuthentication !== true
      )
        return undefined;
      return {
        async control(input, signal) {
          const current = () => {
            signal?.throwIfAborted();
            if (
              viewers.get(viewerId) !== viewer ||
              viewer.closing ||
              viewer.controller.signal.aborted
            )
              throw new Error("PREVIEW_AUTH_CHANGED");
          };
          current();
          const result = await viewer.session.authentication(input, viewer.renderId, signal);
          current();
          return result;
        },
      };
    },
    async open({ serverId, target, initialPath, viewport }) {
      // Unsupported navigation must not close an existing working root-page viewer.
      if (
        initialPath &&
        getHostRuntimeStore().getClient(serverId)?.getLastServerInfoMessage()?.features
          ?.previewRenderedNavigation !== true
      )
        throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
      const selection = ++activeSelection;
      return exclusive(async () => {
        await Promise.all([...viewers.keys()].map(closeViewer));
        // A newer open() replaced this one locally; the host did not revoke anything.
        if (selection !== activeSelection) throw new Error("PREVIEW_SUPERSEDED");
        const generation = generations.get(serverId) ?? 0;
        const client = requireViewerClient(serverId, initialPath);
        const authority = await resolveNativeRemotePreview(serverId);
        if (generation !== (generations.get(serverId) ?? 0))
          throw new Error("PREVIEW_ACCESS_REVOKED");
        if (selection !== activeSelection) throw new Error("PREVIEW_SUPERSEDED");
        const mayUseRtc = mayUseHostedRtc(client);
        const rtcRoutes = supportedRtcRoutes(client);
        const persistentFrames =
          client.getLastServerInfoMessage()?.features?.previewRenderedPersistentFrames === true;
        let rtcViewer: HostedRtcViewer | undefined;
        let route: "rtc" | "web" | undefined;
        const transport = createHostedPreviewTransport({
          async openChannel(offer, signal) {
            if (route === "rtc" && rtcViewer) return rtcViewer.openChannel(signal);
            if (route === "web" || !mayUseRtc || !client)
              return openWebPreviewChannel(offer, signal);
            for (const candidate of rtcRoutes) {
              try {
                rtcViewer = await openHostedRtcViewer(
                  client,
                  target,
                  signal,
                  candidate === "relay" ? "relay" : undefined,
                );
                const channel = await rtcViewer.openChannel(signal);
                route = "rtc";
                return channel;
              } catch {
                await rtcViewer?.close();
                rtcViewer = undefined;
              }
            }
            route = "web";
            return openWebPreviewChannel(offer, signal);
          },
          exchange,
        });
        let session: HostedPreviewSession | undefined;
        const controller = new AbortController();
        try {
          session = await transport.open(authority, target, controller.signal, {
            persistentFrames,
          });
          const opened = await session.renderOpen(
            viewport?.width ?? 1280,
            viewport?.height ?? 720,
            initialPath,
          );
          let videoReady = false;
          if (supportsViewerVideo(client, route, rtcViewer)) {
            try {
              await session.renderVideo(opened.renderId, rtcViewer.sessionId);
              videoReady = rtcViewer.videoStream() !== null;
            } catch {
              // JPEG remains the compatible view when video negotiation fails.
            }
          }
          if (generation !== (generations.get(serverId) ?? 0))
            throw new Error("PREVIEW_ACCESS_REVOKED");
          if (selection !== activeSelection) throw new Error("PREVIEW_SUPERSEDED");
          const viewerId = crypto.randomUUID().replaceAll("-", "");
          // Control withdrawal must stop local media and pending exchanges without
          // waiting for an unreachable peer's per-request connection deadline.
          const controlTimer = setInterval(() => {
            if (client.isConnected || controller.signal.aborted) return;
            controller.abort();
            void rtcViewer?.close().catch(() => undefined);
          }, 1000);
          viewers.set(viewerId, {
            serverId,
            session,
            renderId: opened.renderId,
            persistentFrames,
            rtcViewer,
            videoReady,
            controller,
            controlTimer,
          });
          return { viewerId, url: "about:blank", partition: `amble-rendered-${viewerId}` };
        } catch (error) {
          controller.abort();
          await session?.close().catch(() => undefined);
          await rtcViewer?.close().catch(() => undefined);
          throw error;
        }
      });
    },
    close: ({ viewerId }) => exclusive(() => closeViewer(viewerId)),
    state: async ({ viewerId }) => {
      const viewer = viewers.get(viewerId);
      if (!viewer || viewer.closing) throw new Error("PREVIEW_ACCESS_REVOKED");
      if (viewer.controller.signal.aborted) throw new Error("PREVIEW_DISCONNECTED");
      return viewer.session.state();
    },
    keepRunning: async ({ viewerId }) => {
      const viewer = viewers.get(viewerId);
      if (!viewer || viewer.closing) throw new Error("PREVIEW_ACCESS_REVOKED");
      return viewer.session.keepRunning();
    },
    renderedFrame: async ({ viewerId }) => {
      const viewer = viewers.get(viewerId);
      if (!viewer || viewer.closing) throw new Error("PREVIEW_ACCESS_REVOKED");
      return viewer.session.renderFrame(viewer.renderId);
    },
    renderedVideoStream: (viewerId) => {
      const viewer = viewers.get(viewerId);
      return viewer && !viewer.closing && viewer.videoReady
        ? (viewer.rtcViewer?.videoStream() ?? null)
        : null;
    },
    renderedFrameDelayMs: (viewerId) =>
      viewers.get(viewerId)?.persistentFrames === true ? 33 : 50,
    renderedInput: async ({
      viewerId,
      event,
    }: {
      viewerId: string;
      event: RenderedPreviewInput;
    }) => {
      const viewer = viewers.get(viewerId);
      if (!viewer || viewer.closing) throw new Error("PREVIEW_ACCESS_REVOKED");
      return viewer.session.renderInput(viewer.renderId, event);
    },
  };
}
