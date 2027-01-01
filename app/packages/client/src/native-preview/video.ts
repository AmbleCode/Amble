import { fromAmbleWire } from "@getpaseo/protocol/amble-wire-names";
import {
  NativeVideoResponseSchema,
  type NativeVideoResponse,
} from "@getpaseo/protocol/native-preview-video";
import type { NativePreviewBinding } from "@getpaseo/protocol/native-preview";
import type { PreviewRtcSignal } from "@getpaseo/protocol/preview-rtc";
import type { StreamIceServer } from "@getpaseo/protocol/remote-desktop";
import type { NativeSimulatorTransport } from "./index.js";

export interface NativeSimulatorVideoControl {
  open(options?: {
    transport?: "relay";
  }): Promise<{ sessionId: string; transport?: "relay"; iceServers?: StreamIceServer[] }>;
  signal(signal: PreviewRtcSignal): Promise<boolean>;
  onSignal(listener: (signal: PreviewRtcSignal) => void): () => void;
  onEnded(listener: () => void): () => void;
  close(): Promise<void>;
}
export function createNativeVideoControl(input: {
  transport: NativeSimulatorTransport;
  binding: NativePreviewBinding;
  deadlineMs: number;
  exclusive<T>(task: () => Promise<T>): Promise<T>;
}) {
  let sessionId: string | undefined;
  let disposed = false;
  let opening = false;
  let closeRequested = false;
  let openingDone: Promise<void> | undefined;
  let finishOpening = () => {};
  let earlySessionId: string | undefined;
  let timedOutOpenRequestId: string | undefined;
  let nextRequest = 0;
  let pending:
    | {
        requestId: string;
        resolve(response: NativeVideoResponse): void;
        reject(error: Error): void;
      }
    | undefined;
  const signals = new Set<(signal: PreviewRtcSignal) => void>();
  const ended = new Set<() => void>();
  const sameBinding = (binding: NativePreviewBinding) =>
    (
      [
        "projectId",
        "workspaceId",
        "targetId",
        "deviceId",
        "sessionId",
        "grantId",
        "generation",
        "grant",
      ] as const
    ).every((key) => binding[key] === input.binding[key]);
  const off = input.transport.message((data) => {
    if (typeof data !== "string" || data.length > 16384) return;
    let response: NativeVideoResponse;
    try {
      response = NativeVideoResponseSchema.parse(fromAmbleWire(JSON.parse(data)));
    } catch {
      return;
    }
    if ("binding" in response && response.type !== "lyre.native.video.opened") {
      if (closeRequested) return;
      if (!sameBinding(response.binding) || (sessionId && response.sessionId !== sessionId)) return;
      if (!sessionId) {
        if (!opening || (earlySessionId && earlySessionId !== response.sessionId)) return;
        earlySessionId = response.sessionId;
      }
      if (response.type === "lyre.native.video.signal") {
        for (const listener of signals) listener(response.signal);
      } else {
        sessionId = undefined;
        for (const listener of ended) listener();
      }
      return;
    }
    if (pending?.requestId === response.requestId) {
      pending.resolve(response);
    } else if (
      response.type === "lyre.native.video.opened" &&
      response.requestId === timedOutOpenRequestId
    ) {
      if (response.status === "denied") {
        timedOutOpenRequestId = undefined;
      } else if (sameBinding(response.binding)) {
        // The host can finish an open after our deadline. Keep this channel's
        // media admission uncertain until its exact late session is closed.
        void request({ type: "lyre.native.video.close", sessionId: response.sessionId })
          .then((closed) => {
            if (
              closed.type === "lyre.native.video.closed" &&
              closed.sessionId === response.sessionId
            )
              timedOutOpenRequestId = undefined;
            return undefined;
          })
          .catch(() => {
            return undefined;
          });
      }
    }
  });
  const request = (payload: Record<string, unknown>) =>
    input.exclusive(() => {
      if (disposed) throw new Error("PREVIEW_DISCONNECTED");
      const requestId = `native-video-${++nextRequest}`;
      return new Promise<NativeVideoResponse>((resolve, reject) => {
        const timer = setTimeout(() => {
          if (payload.type === "lyre.native.video.open") timedOutOpenRequestId = requestId;
          pending = undefined;
          reject(new Error("PREVIEW_CONNECTION_TIMEOUT"));
        }, input.deadlineMs);
        const finish = (response: NativeVideoResponse) => {
          clearTimeout(timer);
          pending = undefined;
          resolve(response);
        };
        const fail = (error: Error) => {
          clearTimeout(timer);
          pending = undefined;
          reject(error);
        };
        pending = { requestId, resolve: finish, reject: fail };
        void input.transport
          .send(JSON.stringify({ ...payload, requestId, binding: input.binding }))
          .catch(() => fail(new Error("PREVIEW_DISCONNECTED")));
      });
    });
  const control: NativeSimulatorVideoControl = {
    async open(options) {
      if (timedOutOpenRequestId) throw new Error("PREVIEW_CONNECTION_TIMEOUT");
      if (sessionId || opening) throw new Error("NATIVE_CHANNEL_BUSY");
      opening = true;
      closeRequested = false;
      openingDone = new Promise((resolve) => {
        finishOpening = resolve;
      });
      earlySessionId = undefined;
      try {
        const result = await request({
          type: "lyre.native.video.open",
          version: 1,
          ...(options?.transport ? { transport: options.transport } : {}),
        });
        if (
          result.type !== "lyre.native.video.opened" ||
          result.status !== "opened" ||
          !sameBinding(result.binding) ||
          (earlySessionId && earlySessionId !== result.sessionId)
        )
          throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
        const relay = options?.transport === "relay";
        if (
          result.transport !== options?.transport ||
          (relay
            ? !result.iceServers?.length ||
              !result.iceServers.every(
                (server) =>
                  server.username &&
                  server.credential &&
                  (Array.isArray(server.urls) ? server.urls : [server.urls]).every((url) =>
                    /^turns?:[^\s]+$/iu.test(url),
                  ),
              )
            : result.iceServers !== undefined)
        ) {
          await request({ type: "lyre.native.video.close", sessionId: result.sessionId });
          throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
        }
        if (closeRequested) {
          await request({ type: "lyre.native.video.close", sessionId: result.sessionId });
          throw new Error("PREVIEW_DISCONNECTED");
        }
        sessionId = result.sessionId;
        return {
          sessionId,
          ...(relay ? { transport: result.transport, iceServers: result.iceServers } : {}),
        };
      } finally {
        opening = false;
        earlySessionId = undefined;
        finishOpening();
      }
    },
    async signal(signal) {
      if (!sessionId) return false;
      const result = await request({ type: "lyre.native.video.signal", sessionId, signal });
      return result.type === "lyre.native.video.signal.ack" && result.accepted;
    },
    onSignal(listener) {
      signals.add(listener);
      return () => signals.delete(listener);
    },
    onEnded(listener) {
      ended.add(listener);
      return () => ended.delete(listener);
    },
    async close() {
      if (opening) {
        closeRequested = true;
        await openingDone;
      }
      if (!sessionId || disposed) return;
      const id = sessionId;
      sessionId = undefined;
      await request({ type: "lyre.native.video.close", sessionId: id });
    },
  };
  return {
    control,
    dispose() {
      if (disposed) return;
      disposed = true;
      off();
      pending?.reject(new Error("PREVIEW_DISCONNECTED"));
      signals.clear();
      for (const listener of ended) listener();
      ended.clear();
    },
  };
}
