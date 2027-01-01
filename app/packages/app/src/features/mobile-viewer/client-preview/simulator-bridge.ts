import * as Crypto from "expo-crypto";
import { useSessionStore } from "@/stores/session-store";
import {
  NativePreviewInputSchema,
  NativePreviewBindingSchema,
  NativePreviewViewportSchema,
} from "@getpaseo/protocol/native-preview";
import type { NativeSimulatorChannel } from "./simulator-channel";
import type { NativeSimulatorBridge } from "./contracts";
import { openRefusal } from "./open-refusal";

/** The route probe and video stream a desktop bridge adds to its channel. */
function liveControls(
  bridge: NativeSimulatorBridge,
  viewerId: string,
  video: boolean | undefined,
  isClosed: () => boolean,
): Pick<NativeSimulatorChannel, "stream" | "probeRoute"> {
  return {
    ...(bridge.simulatorProbeRoute
      ? {
          async probeRoute() {
            if (isClosed()) return false;
            return bridge.simulatorProbeRoute!({ viewerId });
          },
        }
      : {}),
    ...(video && bridge.simulatorStream
      ? {
          stream: {
            start(listener, options) {
              if (isClosed()) throw new Error("PREVIEW_DISCONNECTED");
              const stop = bridge.simulatorStream!({ viewerId, ...options }, listener);
              return { stop };
            },
          } satisfies NonNullable<NativeSimulatorChannel["stream"]>,
        }
      : {}),
  };
}

/** Public UI facade: durable credentials stay in the platform's existing secure owner. */
export async function connectSimulatorBridge(
  bridge: NativeSimulatorBridge,
  connectionId:
    | string
    | { serverId: string; target: import("@getpaseo/protocol/native-preview").NativePreviewShare },
  signal: AbortSignal,
): Promise<NativeSimulatorChannel & { relayed: boolean; videoStream?: MediaStream | null }> {
  if (
    !bridge.simulatorOpen ||
    !bridge.simulatorCapture ||
    !bridge.simulatorInput ||
    !bridge.simulatorClose
  )
    throw new Error("PREVIEW_HOST_UNAVAILABLE");
  if (signal.aborted) throw new Error("PREVIEW_DISCONNECTED");
  const viewerId = Crypto.randomUUID();
  const open = bridge.simulatorOpen.bind(bridge);
  const capture = bridge.simulatorCapture.bind(bridge);
  const input = bridge.simulatorInput.bind(bridge);
  const dispose = bridge.simulatorClose.bind(bridge);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    signal.removeEventListener("abort", close);
    void dispose({ viewerId }).catch(() => {});
  };
  signal.addEventListener("abort", close, { once: true });
  try {
    const result = await open(
      typeof connectionId === "string"
        ? { viewerId, connectionId }
        : {
            viewerId,
            ...connectionId,
            ...(useSessionStore.getState().sessions[connectionId.serverId]?.serverInfo?.features
              ?.previewIdleSettings
              ? { includeIdleSettings: true as const }
              : {}),
          },
    );
    if (closed || signal.aborted) throw new Error("PREVIEW_DISCONNECTED");
    const binding = Object.freeze(NativePreviewBindingSchema.parse(result.binding));
    const viewport = Object.freeze(NativePreviewViewportSchema.parse(result.viewport));
    let idleDeadlineAt = result.idleDeadlineAt;
    let idleSettings = result.idleSettings;
    return {
      binding,
      viewport,
      // An unknown route is treated as relayed, which only polls more slowly.
      relayed: result.route === undefined || result.route === "relay",
      inactivityRoute: result.inactivityRoute,
      route: result.route,
      ...liveControls(bridge, viewerId, result.video, () => closed),
      videoStream: bridge.simulatorVideoStream?.({ viewerId }) ?? undefined,
      onVideoStream(listener) {
        if (closed) return () => {};
        return (
          bridge.simulatorOnVideoStream?.({ viewerId }, (stream) => {
            if (!closed && !signal.aborted) listener(stream);
          }) ?? (() => {})
        );
      },
      get idleDeadlineAt() {
        return idleDeadlineAt;
      },
      get idleSettings() {
        return idleSettings;
      },
      ...(idleSettings && bridge.simulatorIdleStatus
        ? {
            async idleStatus() {
              if (closed || signal.aborted) throw new Error("PREVIEW_DISCONNECTED");
              const policy = await bridge.simulatorIdleStatus!({ viewerId });
              if (closed || signal.aborted) throw new Error("PREVIEW_DISCONNECTED");
              idleDeadlineAt = policy.idleDeadlineAt;
              idleSettings = policy.idleSettings;
              return policy;
            },
          }
        : {}),
      async keepRunning() {
        if (closed || !bridge.simulatorKeepRunning) throw new Error("PREVIEW_HOST_UNAVAILABLE");
        const next = await bridge.simulatorKeepRunning({ viewerId });
        if (closed) throw new Error("PREVIEW_DISCONNECTED");
        idleDeadlineAt = next.idleDeadlineAt;
        return idleDeadlineAt;
      },
      async capture(dimensions) {
        if (closed) throw new Error("PREVIEW_DISCONNECTED");
        try {
          const bytes = await capture({ viewerId, ...dimensions });
          if (closed) throw new Error("PREVIEW_DISCONNECTED");
          return bytes;
        } catch {
          close();
          throw new Error("PREVIEW_DISCONNECTED");
        }
      },
      async input(value) {
        if (closed) throw new Error("PREVIEW_DISCONNECTED");
        try {
          const inputResult = await input({
            viewerId,
            input: NativePreviewInputSchema.parse(value),
          });
          if (closed) throw new Error("PREVIEW_DISCONNECTED");
          if (inputResult.idleDeadlineAt) idleDeadlineAt = inputResult.idleDeadlineAt;
        } catch {
          close();
          throw new Error("PREVIEW_DISCONNECTED");
        }
      },
      close,
    };
  } catch (error) {
    close();
    throw openRefusal(error);
  }
}
