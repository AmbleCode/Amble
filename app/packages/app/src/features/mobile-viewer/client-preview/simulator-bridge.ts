import * as Crypto from "expo-crypto";
import { useSessionStore } from "@/stores/session-store";
import {
  NativePreviewInputSchema,
  NativePreviewBindingSchema,
  NativePreviewViewportSchema,
} from "@getpaseo/protocol/native-preview";
import type { NativeSimulatorChannel } from "./simulator-channel";
import type { NativeSimulatorBridge } from "./contracts";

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
  // The request shape does not establish the selected transport: a saved app
  // can fall back to relay too. Until this facade reports the actual route,
  // conservatively cap changed-content polling for either request shape.
  const relayed = true;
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
      relayed,
      inactivityRoute: result.inactivityRoute,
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
  } catch {
    close();
    throw new Error("PREVIEW_ACCESS_DENIED");
  }
}
