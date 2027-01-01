import { z } from "zod";
import { createNativeSimulatorChannel, type NativeSimulatorChannel } from "./simulator-channel";
import type { ClientPreviewOffer, ClientPreviewBridge } from "./contracts";
import { openRefusal } from "./open-refusal";
import type { NativePreviewShare } from "@getpaseo/protocol/native-preview";
import { NativePreviewShareSchema } from "@getpaseo/protocol/native-preview";
import {
  diagnoseNativePreview,
  diagnoseNativePreviewAsync,
  type NativePreviewDiagnosticObserver,
} from "@getpaseo/client/native-preview";

function openedChannelState(channel: NativeSimulatorChannel) {
  return {
    binding: channel.binding,
    ...(channel.inactivityRoute ? { inactivityRoute: channel.inactivityRoute } : {}),
    viewport: channel.viewport,
    ...(channel.idleDeadlineAt ? { idleDeadlineAt: channel.idleDeadlineAt } : {}),
    ...(channel.idleSettings ? { idleSettings: channel.idleSettings } : {}),
    ...(channel.stream ? { video: true as const } : {}),
    ...(channel.route ? { route: channel.route } : {}),
  };
}

interface Saved {
  connectionId: string;
  offer: ClientPreviewOffer;
  credential: string;
  nativePreview?: NativePreviewShare;
  previewIdleSettings?: true;
}
const SavedOpen = z
  .object({ viewerId: z.string().uuid(), connectionId: z.string().min(1).max(200) })
  .strict();
const Open = z.union([
  SavedOpen,
  z
    .object({
      viewerId: z.string().uuid(),
      serverId: z.string().min(1).max(200),
      target: NativePreviewShareSchema,
      includeIdleSettings: z.literal(true).optional(),
    })
    .strict(),
]);

/** One app-owned simulator viewer, separate from the existing web viewer and Agent. */
export function createNativeSimulatorViewerOwner(deps: {
  connections(): Promise<Saved[]>;
  remoteConnection?(serverId: string): Promise<{ offer: ClientPreviewOffer; credential: string }>;
  /** Host feature gate; v3 is only requested when the host advertises it. */
  supportsFrameV3?(serverId: string): boolean;
  supportsIdleV4?(serverId: string): boolean | undefined;
  supportsIdleSettings?(serverId: string): boolean;
  /** Experimental admission gate; absent preserves the original PNG path. */
  supportsVideo?(serverId: string): boolean;
  supportsVideoRelay?(serverId: string): boolean;
  background(close: () => void): () => void;
  connect?: typeof createNativeSimulatorChannel;
  observe?: NativePreviewDiagnosticObserver;
}) {
  deps = {
    ...deps,
    connections: deps.connections.bind(deps),
    background: deps.background.bind(deps),
    remoteConnection: deps.remoteConnection?.bind(deps),
  };
  interface Owner {
    id: string;
    abort: AbortController;
    serverId?: string;
    connectionId?: string;
    credential?: string;
    channel?: NativeSimulatorChannel;
    unwatch(): void;
  }
  let current: Owner | undefined;
  const stop = (owner: Owner) => {
    if (current === owner) current = undefined;
    if (owner.abort.signal.aborted) return;
    owner.abort.abort();
    owner.channel?.close();
    owner.unwatch();
  };
  const active = (id: string) => {
    if (!current || current.id !== id || current.abort.signal.aborted || !current.channel)
      throw new Error("PREVIEW_ACCESS_DENIED");
    return current;
  };
  const connectRecord = async (
    record: Pick<Saved, "offer" | "credential"> & {
      connectionId?: string;
      nativePreview: NativePreviewShare;
      previewIdleSettings?: true;
    },
    request: z.infer<typeof Open>,
    owner: Owner,
  ): Promise<NativeSimulatorChannel> => {
    const { target, scope } = record.nativePreview;
    const idleSupport = deps.supportsIdleV4?.(record.offer.serverId);
    const policySupport =
      record.previewIdleSettings === true ||
      deps.supportsIdleSettings?.(record.offer.serverId) === true ||
      ("includeIdleSettings" in request && request.includeIdleSettings === true);
    const fallbackFlow = deps.supportsFrameV3?.(record.offer.serverId) === true ? "v3" : "v2";
    const connectInput = {
      offer: record.offer,
      credential: record.credential,
      observe: deps.observe,
      ...("connectionId" in request && "connectionId" in record
        ? { browserDeviceId: record.connectionId }
        : {}),
      ...("serverId" in request ? { remote: true } : {}),
      target,
      targetId: scope.targetId,
      grant: scope.grant,
      expectedProjectId: scope.projectId,
      signal: owner.abort.signal,
      enableVideo: deps.supportsVideo?.(record.offer.serverId) === true,
      enableVideoRelayRetry:
        "serverId" in request && deps.supportsVideoRelay?.(record.offer.serverId) === true,
    } as const;
    const openChannel = deps.connect ?? createNativeSimulatorChannel;
    let channel: NativeSimulatorChannel;
    try {
      channel = await openChannel({
        ...connectInput,
        frameFlow: idleSupport === false ? fallbackFlow : "v4",
        ...(policySupport ? { includeIdleSettings: true } : {}),
        liveVideo: true,
      });
    } catch (error) {
      if (
        policySupport ||
        idleSupport !== undefined ||
        owner.abort.signal.aborted ||
        current !== owner
      )
        throw error;
      // Saved app-only pairings may not have developer server_info. An old
      // host rejects v4; retry the original channel without changing grants.
      channel = await openChannel({ ...connectInput, frameFlow: fallbackFlow });
    }
    return channel;
  };
  const bridge: Required<
    Pick<
      ClientPreviewBridge,
      | "simulatorOpen"
      | "simulatorCapture"
      | "simulatorInput"
      | "simulatorKeepRunning"
      | "simulatorIdleStatus"
      | "simulatorClose"
      | "simulatorStream"
      | "simulatorProbeRoute"
    >
  > &
    Pick<ClientPreviewBridge, "simulatorVideoStream" | "simulatorOnVideoStream"> = {
    async simulatorOpen(input) {
      const request = diagnoseNativePreview(deps.observe, "viewer-request-parse", () =>
        Open.parse(input),
      );
      if (current) stop(current);
      const owner: Owner = {
        id: request.viewerId,
        abort: new AbortController(),
        ...("connectionId" in request ? { connectionId: request.connectionId } : {}),
        unwatch: () => {},
      };
      current = owner;
      try {
        owner.unwatch = deps.background(() => stop(owner));
        const record = await diagnoseNativePreviewAsync(
          deps.observe,
          "scope-resolution",
          async () => {
            const resolved =
              "connectionId" in request
                ? (await deps.connections()).find(
                    (entry) => entry.connectionId === request.connectionId,
                  )
                : {
                    ...(await deps.remoteConnection?.(request.serverId)),
                    nativePreview: request.target,
                  };
            if (
              !resolved?.nativePreview ||
              !resolved.offer ||
              !resolved.credential ||
              current !== owner ||
              owner.abort.signal.aborted
            )
              throw new Error("PREVIEW_ACCESS_DENIED");
            if ("serverId" in request && resolved.offer.serverId !== request.serverId)
              throw new Error("PREVIEW_ACCESS_DENIED");
            return {
              ...resolved,
              offer: resolved.offer,
              credential: resolved.credential,
              nativePreview: resolved.nativePreview,
            };
          },
        );
        owner.serverId = record.offer.serverId;
        owner.credential = record.credential;
        const channel = await connectRecord(record, request, owner);
        owner.channel = channel;
        if (current !== owner || owner.abort.signal.aborted) {
          channel.close();
          throw new Error("PREVIEW_DISCONNECTED");
        }
        return openedChannelState(channel);
      } catch (error) {
        stop(owner);
        throw openRefusal(error);
      }
    },
    simulatorVideoStream({ viewerId }) {
      const owner = active(viewerId);
      return (
        (owner.channel as NativeSimulatorChannel & { videoStream?: MediaStream }).videoStream ??
        null
      );
    },
    simulatorOnVideoStream({ viewerId }, listener) {
      const owner = active(viewerId);
      return (
        owner.channel!.onVideoStream?.((stream) => {
          if (current === owner && !owner.abort.signal.aborted) listener(stream);
        }) ?? (() => {})
      );
    },
    simulatorStream({ viewerId, maxDimension }, listener) {
      const owner = active(viewerId);
      if (!owner.channel!.stream) throw new Error("PREVIEW_HOST_UNAVAILABLE");
      const handle = owner.channel!.stream.start(
        {
          units: (units) => {
            if (current !== owner || owner.abort.signal.aborted) return undefined;
            return listener.units(units);
          },
          ended: (reason) => {
            if (current === owner && !owner.abort.signal.aborted) listener.ended(reason);
          },
        },
        maxDimension ? { maxDimension } : undefined,
      );
      return () => handle.stop();
    },
    async simulatorProbeRoute({ viewerId }) {
      const owner = active(viewerId);
      return (await owner.channel!.probeRoute?.()) ?? false;
    },
    async simulatorCapture({ viewerId, width, height }) {
      const owner = active(viewerId);
      try {
        const bytes = await owner.channel!.capture({ width, height });
        if (current !== owner || owner.abort.signal.aborted)
          throw new Error("PREVIEW_DISCONNECTED");
        return bytes;
      } catch {
        stop(owner);
        throw new Error("PREVIEW_DISCONNECTED");
      }
    },
    async simulatorInput({ viewerId, input }) {
      const owner = active(viewerId);
      try {
        await owner.channel!.input(input);
        if (current !== owner || owner.abort.signal.aborted)
          throw new Error("PREVIEW_DISCONNECTED");
        return owner.channel!.idleDeadlineAt
          ? { idleDeadlineAt: owner.channel!.idleDeadlineAt }
          : {};
      } catch {
        stop(owner);
        throw new Error("PREVIEW_DISCONNECTED");
      }
    },
    async simulatorIdleStatus({ viewerId }) {
      const owner = active(viewerId);
      if (!owner.channel!.idleStatus) throw new Error("PREVIEW_HOST_UNAVAILABLE");
      try {
        const policy = await owner.channel!.idleStatus();
        if (current !== owner || owner.abort.signal.aborted)
          throw new Error("PREVIEW_DISCONNECTED");
        return policy;
      } catch (error) {
        if (!(error instanceof Error && error.message === "NATIVE_CHANNEL_BUSY")) stop(owner);
        throw error;
      }
    },
    async simulatorKeepRunning({ viewerId }) {
      const owner = active(viewerId);
      if (!owner.channel!.keepRunning) throw new Error("PREVIEW_HOST_UNAVAILABLE");
      const idleDeadlineAt = await owner.channel!.keepRunning();
      if (current !== owner || owner.abort.signal.aborted) throw new Error("PREVIEW_DISCONNECTED");
      return { idleDeadlineAt };
    },
    async simulatorClose({ viewerId }) {
      if (current?.id === viewerId) stop(current);
    },
  };
  return {
    bridge,
    forgetConnection(record: Saved) {
      const owner = current;
      if (
        owner?.connectionId === record.connectionId &&
        (!owner.credential ||
          (owner.credential === record.credential && owner.serverId === record.offer.serverId))
      )
        stop(owner);
    },
    close(serverId?: string) {
      // An unresolved connection must close on identity changes too.
      if (current && (!serverId || !current.serverId || current.serverId === serverId))
        stop(current);
    },
    closeSharedConnection(connectionId: string) {
      if (current?.connectionId === connectionId) stop(current);
    },
  };
}
