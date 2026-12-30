import { app, ipcMain, type WebContents } from "electron";
import {
  createNativeSimulatorChannel,
  type NativeSimulatorChannel,
  type NativePreviewStreamUnit,
} from "@getpaseo/client/native-preview";
import {
  NativePreviewInputSchema,
  NativePreviewShareSchema,
} from "@getpaseo/protocol/native-preview";
import { z } from "zod";
import { openPreviewChannel, previewRouteName, probePreviewRoute } from "./transport.js";
import { connections, type Connection } from "./credentials.js";

const Request = z.union([
  z.object({ viewerId: z.string().uuid(), connectionId: z.string().min(1).max(200) }).strict(),
  z
    .object({
      viewerId: z.string().uuid(),
      serverId: z.string().min(1).max(200),
      target: NativePreviewShareSchema,
      includeIdleSettings: z.literal(true).optional(),
    })
    .strict(),
]);
const Capture = z
  .object({
    viewerId: z.string().uuid(),
    width: z.number().int().min(1).max(7680),
    height: z.number().int().min(1).max(4320),
  })
  .strict();
const Viewer = z.object({ viewerId: z.string().uuid() }).strict();
const StreamStart = z
  .object({ viewerId: z.string().uuid(), maxDimension: z.number().int().positive().optional() })
  .strict();
const StreamAck = z.object({ viewerId: z.string().uuid(), batch: z.number().int() }).strict();

/** What the window hears about its own viewer's live video. */
export type SimulatorStreamEvent =
  | { viewerId: string; batch: number; units: NativePreviewStreamUnit[] }
  | { viewerId: string; ended: "unavailable" | "ended" };

export interface SimulatorBridgeDependencies {
  connections: () => Connection[];
  createChannel?: typeof createNativeSimulatorChannel;
  openChannel?: typeof openPreviewChannel;
  isSenderAuthorized?: (senderId: number) => boolean;
  remoteConnection?: (
    serverId: string,
  ) => Promise<
    { credential: string; offer: Connection["offer"]; isCurrent(): boolean } | undefined
  >;
  localConnection?: (serverId: string) => Promise<
    | {
        credential: string;
        offer: Connection["offer"];
        isCurrent(): boolean;
        openChannel: typeof openPreviewChannel;
      }
    | undefined
  >;
}

interface OwnedViewer {
  senderId: number;
  controller: AbortController;
  channel?: NativeSimulatorChannel;
  remoteCurrent?: () => boolean;
  /** Whether a route better than the one in use answers now. */
  probe?(): Promise<boolean>;
  stream?: { stop(): void; batch: number; consumed?: () => void };
}

function denied(): Error {
  return new Error("PREVIEW_ACCESS_DENIED");
}

export function createSimulatorBridge(config: SimulatorBridgeDependencies) {
  const deps = Object.freeze({
    connections: config.connections,
    createChannel: config.createChannel ?? createNativeSimulatorChannel,
    openChannel: config.openChannel ?? openPreviewChannel,
    isSenderAuthorized: config.isSenderAuthorized ?? (() => true),
    remoteConnection: config.remoteConnection,
    localConnection: config.localConnection,
  });
  const byViewer = new Map<string, OwnedViewer>();
  const bySender = new Map<number, OwnedViewer>();
  const viewerIdFor = (owned: OwnedViewer): string | undefined =>
    [...byViewer.entries()].find(([, value]) => value === owned)?.[0];
  const remove = (owned: OwnedViewer): void => {
    const viewerId = viewerIdFor(owned);
    if (viewerId) byViewer.delete(viewerId);
    if (bySender.get(owned.senderId) === owned) bySender.delete(owned.senderId);
  };
  const stopStream = (owned: OwnedViewer): void => {
    const stream = owned.stream;
    owned.stream = undefined;
    stream?.consumed?.();
    stream?.stop();
  };
  const dispose = (owned: OwnedViewer): void => {
    owned.controller.abort();
    stopStream(owned);
    try {
      owned.channel?.close();
    } catch {
      /* already closed */
    }
    remove(owned);
  };
  const close = (senderId: number, viewerId: string): void => {
    const owned = byViewer.get(viewerId);
    if (!owned) return;
    if (owned.senderId !== senderId) throw denied();
    dispose(owned);
  };
  const resolveConnection = async (request: z.infer<typeof Request>) => {
    if ("serverId" in request) {
      const local = await deps.localConnection?.(request.serverId);
      if (local) {
        if (!local.isCurrent()) throw denied();
        return {
          connection: {
            credential: local.credential,
            offer: local.offer,
            nativePreview: request.target,
          },
          remoteCurrent: local.isCurrent.bind(local),
          openChannel: local.openChannel,
          remote: false,
          // Live video is verified across computers only; the same computer keeps screenshots.
          liveVideo: false,
        };
      }
      const remote = await deps.remoteConnection?.(request.serverId);
      if (!remote || !remote.isCurrent()) throw denied();
      return {
        connection: {
          credential: remote.credential,
          offer: remote.offer,
          nativePreview: request.target,
        } as Pick<Connection, "credential" | "offer"> & {
          nativePreview: NonNullable<Connection["nativePreview"]>;
        },
        remoteCurrent: remote.isCurrent.bind(remote),
        openChannel: deps.openChannel,
        remote: true,
        liveVideo: true,
      };
    }
    const local = deps.connections().find((item) => item.connectionId === request.connectionId);
    return local?.nativePreview
      ? {
          connection: local,
          remoteCurrent: undefined,
          openChannel: deps.openChannel,
          remote: false,
          liveVideo: true,
        }
      : undefined;
  };
  const ownerValid = (senderId: number, viewerId: string, owned: OwnedViewer): boolean =>
    !owned.controller.signal.aborted &&
    deps.isSenderAuthorized(senderId) &&
    (owned.remoteCurrent?.() ?? true) &&
    byViewer.get(viewerId) === owned &&
    bySender.get(senderId) === owned;
  const open = async (senderId: number, raw: unknown) => {
    if (!deps.isSenderAuthorized(senderId)) throw denied();
    const request = Request.safeParse(raw);
    if (!request.success) throw denied();
    const viewerId = request.data.viewerId;
    if (byViewer.has(viewerId)) throw denied();
    const previous = bySender.get(senderId);
    if (previous) dispose(previous);
    const controller = new AbortController();
    const owned: OwnedViewer = { senderId, controller };
    byViewer.set(viewerId, owned);
    bySender.set(senderId, owned);
    let resolved: Awaited<ReturnType<typeof resolveConnection>> | undefined;
    try {
      resolved = await resolveConnection(request.data);
    } catch {
      dispose(owned);
      throw denied();
    }
    if (!resolved?.connection.nativePreview) {
      dispose(owned);
      throw denied();
    }
    const { connection, remoteCurrent } = resolved;
    const native = connection.nativePreview;
    const policySupport =
      ("previewIdleSettings" in connection && connection.previewIdleSettings === true) ||
      ("includeIdleSettings" in request.data && request.data.includeIdleSettings === true);
    if (!native) {
      dispose(owned);
      throw denied();
    }
    owned.remoteCurrent = remoteCurrent;
    let route: ReturnType<typeof previewRouteName> | undefined;
    try {
      if (!ownerValid(senderId, viewerId, owned)) throw denied();
      const channelInput = {
        offer: connection.offer,
        credential: connection.credential,
        target: native.target,
        targetId: native.scope.targetId,
        grant: native.scope.grant,
        expectedProjectId: native.scope.projectId,
        ...(resolved.remote ? { remote: true } : {}),
        signal: controller.signal,
        openChannel: async (
          offer: Parameters<typeof openPreviewChannel>[0],
          signal: Parameters<typeof openPreviewChannel>[1],
        ) => {
          const opened = await resolved.openChannel!(offer, signal);
          if (opened.route) {
            route = previewRouteName(opened.route);
            const used = opened.route;
            owned.probe = () => probePreviewRoute(connection.offer, used, controller.signal);
          }
          return opened.channel;
        },
      } as const;
      let channel: NativeSimulatorChannel;
      try {
        channel = await deps.createChannel({
          ...channelInput,
          frameFlow: "v4",
          liveVideo: resolved.liveVideo,
          ...(policySupport ? { includeIdleSettings: true } : {}),
        });
      } catch {
        if (!ownerValid(senderId, viewerId, owned)) throw denied();
        if (policySupport) throw denied();
        // A saved pairing may target an older host. Keep its original v2 path.
        channel = await deps.createChannel({ ...channelInput, frameFlow: "v2" });
      }
      if (!ownerValid(senderId, viewerId, owned)) {
        channel.close();
        throw denied();
      }
      owned.channel = channel;
      if (!ownerValid(senderId, viewerId, owned)) {
        dispose(owned);
        throw denied();
      }
      return {
        binding: channel.binding,
        viewport: channel.viewport,
        ...(channel.idleDeadlineAt ? { idleDeadlineAt: channel.idleDeadlineAt } : {}),
        ...(channel.idleSettings ? { idleSettings: channel.idleSettings } : {}),
        ...(channel.stream ? { video: true as const } : {}),
        ...(route ? { route } : {}),
      };
    } catch {
      dispose(owned);
      throw denied();
    }
  };
  const capture = async (senderId: number, raw: unknown): Promise<Uint8Array> => {
    const request = Capture.safeParse(raw);
    const owned = request.success ? byViewer.get(request.data.viewerId) : undefined;
    if (
      !request.success ||
      !owned ||
      owned.senderId !== senderId ||
      !ownerValid(senderId, request.data.viewerId, owned) ||
      !owned.channel
    )
      throw denied();
    try {
      const result = await owned.channel.capture({
        width: request.data.width,
        height: request.data.height,
      });
      if (!ownerValid(senderId, request.data.viewerId, owned)) {
        dispose(owned);
        throw denied();
      }
      return result;
    } catch {
      dispose(owned);
      throw denied();
    }
  };
  const sendInput = async (
    senderId: number,
    raw: unknown,
  ): Promise<{ idleDeadlineAt?: number }> => {
    if (!raw || typeof raw !== "object") throw denied();
    const parsed = z
      .object({ viewerId: z.string().uuid(), input: NativePreviewInputSchema })
      .strict()
      .safeParse(raw);
    const owned = parsed.success ? byViewer.get(parsed.data.viewerId) : undefined;
    if (
      !parsed.success ||
      !owned ||
      owned.senderId !== senderId ||
      !ownerValid(senderId, parsed.data.viewerId, owned) ||
      !owned.channel
    )
      throw denied();
    try {
      await owned.channel.input(parsed.data.input);
      if (!ownerValid(senderId, parsed.data.viewerId, owned)) {
        dispose(owned);
        throw denied();
      }
      return owned.channel.idleDeadlineAt ? { idleDeadlineAt: owned.channel.idleDeadlineAt } : {};
    } catch {
      dispose(owned);
      throw denied();
    }
  };
  const keepRunning = async (
    senderId: number,
    raw: unknown,
  ): Promise<{ idleDeadlineAt: number }> => {
    const request = Viewer.safeParse(raw);
    const owned = request.success ? byViewer.get(request.data.viewerId) : undefined;
    if (
      !request.success ||
      !owned ||
      owned.senderId !== senderId ||
      !ownerValid(senderId, request.data.viewerId, owned) ||
      !owned.channel?.keepRunning
    )
      throw denied();
    const idleDeadlineAt = await owned.channel.keepRunning();
    if (!ownerValid(senderId, request.data.viewerId, owned)) {
      dispose(owned);
      throw denied();
    }
    return { idleDeadlineAt };
  };
  const viewerFor = (senderId: number, viewerId: string): OwnedViewer => {
    const value = byViewer.get(viewerId);
    if (!value || value.senderId !== senderId || !ownerValid(senderId, viewerId, value))
      throw denied();
    return value;
  };
  const streamStart = (
    senderId: number,
    raw: unknown,
    emit: (event: SimulatorStreamEvent) => void,
  ): void => {
    const request = StreamStart.safeParse(raw);
    if (!request.success) throw denied();
    const { viewerId, maxDimension } = request.data;
    const viewer = viewerFor(senderId, viewerId);
    if (!viewer.channel?.stream) throw denied();
    stopStream(viewer);
    const state: NonNullable<OwnedViewer["stream"]> = { stop: () => {}, batch: 0 };
    viewer.stream = state;
    const current = () => viewer.stream === state && ownerValid(senderId, viewerId, viewer);
    const handle = viewer.channel.stream.start(
      {
        units: (units) =>
          new Promise<void>((resolve) => {
            if (!current()) return resolve();
            state.consumed = resolve;
            emit({ viewerId, batch: ++state.batch, units });
          }),
        ended: (reason) => {
          if (current()) emit({ viewerId, ended: reason });
        },
      },
      maxDimension ? { maxDimension } : undefined,
    );
    state.stop = handle.stop;
  };
  const streamAck = (senderId: number, raw: unknown): void => {
    const request = StreamAck.safeParse(raw);
    if (!request.success) throw denied();
    const { stream } = viewerFor(senderId, request.data.viewerId);
    if (!stream || stream.batch !== request.data.batch) return;
    const consumed = stream.consumed;
    stream.consumed = undefined;
    consumed?.();
  };
  const streamStop = (senderId: number, raw: unknown): void => {
    const request = Viewer.safeParse(raw);
    const viewer = request.success ? byViewer.get(request.data.viewerId) : undefined;
    if (viewer && viewer.senderId === senderId) stopStream(viewer);
  };
  const probeRoute = async (senderId: number, raw: unknown): Promise<boolean> => {
    const request = Viewer.safeParse(raw);
    if (!request.success) throw denied();
    return (await viewerFor(senderId, request.data.viewerId).probe?.()) ?? false;
  };
  const closeSender = (senderId: number) => {
    const owned = bySender.get(senderId);
    if (!owned) return;
    const viewerId = viewerIdFor(owned);
    if (viewerId) close(senderId, viewerId);
  };
  return {
    open,
    capture,
    input: sendInput,
    keepRunning,
    streamStart,
    streamAck,
    streamStop,
    probeRoute,
    idleStatus: async (senderId: number, raw: unknown) => {
      const request = Viewer.safeParse(raw);
      const owned = request.success ? byViewer.get(request.data.viewerId) : undefined;
      if (
        !request.success ||
        !owned ||
        owned.senderId !== senderId ||
        !ownerValid(senderId, request.data.viewerId, owned) ||
        !owned.channel?.idleStatus
      )
        throw denied();
      try {
        const value = await owned.channel.idleStatus();
        if (!ownerValid(senderId, request.data.viewerId, owned)) throw denied();
        return value;
      } catch (error) {
        if (!(error instanceof Error && error.message === "NATIVE_CHANNEL_BUSY")) dispose(owned);
        throw error;
      }
    },
    close,
    closeSender,
    closeAll: () => [...bySender.keys()].forEach(closeSender),
  };
}

export function registerNativeSimulatorIpc(
  isTrustedOwner: (sender: WebContents) => boolean,
  deps: SimulatorBridgeDependencies = { connections },
) {
  const senders = new Map<number, WebContents>();
  const bridge = createSimulatorBridge({
    ...deps,
    isSenderAuthorized: (senderId) => {
      const sender = senders.get(senderId);
      if (!sender || sender.isDestroyed()) return false;
      try {
        return isTrustedOwner(sender);
      } catch {
        return false;
      }
    },
  });
  const attachedSenders = new Set<number>();
  const handler = (name: string, fn: (senderId: number, input: unknown) => unknown) => {
    ipcMain.handle(`lyre:client-preview:simulator-${name}`, (event, input) => {
      if (
        event.sender.getType() !== "window" ||
        event.senderFrame !== event.sender.mainFrame ||
        !isTrustedOwner(event.sender)
      )
        throw denied();
      senders.set(event.sender.id, event.sender);
      if (!attachedSenders.has(event.sender.id)) {
        attachedSenders.add(event.sender.id);
        const onNavigation = (
          _navigationEvent: Electron.Event,
          _url: string,
          _isInPlace: boolean,
          isMainFrame: boolean,
        ) => {
          if (isMainFrame) bridge.closeSender(event.sender.id);
        };
        event.sender.on("did-start-navigation", onNavigation);
        event.sender.once("destroyed", () => {
          attachedSenders.delete(event.sender.id);
          senders.delete(event.sender.id);
          event.sender.removeListener("did-start-navigation", onNavigation);
          bridge.closeSender(event.sender.id);
        });
      }
      return fn(event.sender.id, input);
    });
  };
  handler("open", bridge.open);
  handler("capture", bridge.capture);
  handler("input", bridge.input);
  handler("keep-running", bridge.keepRunning);
  handler("stream-start", (senderId, raw) =>
    bridge.streamStart(senderId, raw, (event) => {
      const sender = senders.get(senderId);
      if (sender && !sender.isDestroyed() && isTrustedOwner(sender))
        sender.send("lyre:client-preview:simulator-stream", event);
    }),
  );
  handler("stream-ack", bridge.streamAck);
  handler("stream-stop", bridge.streamStop);
  handler("probe-route", bridge.probeRoute);
  handler("idle-status", bridge.idleStatus);
  handler("close", (senderId, raw) => {
    const parsed = Viewer.safeParse(raw);
    if (!parsed.success) throw denied();
    return bridge.close(senderId, parsed.data.viewerId);
  });
  app.on("before-quit", () => {
    bridge.closeAll();
    senders.clear();
  });
  return { bridge };
}
