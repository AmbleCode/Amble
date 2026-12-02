import { EventEmitter } from "node:events";
import { Buffer } from "node:buffer";
import type { TransportWebSocket } from "../../../daemon/local-transport.js";
import { exchange } from "../../../daemon/encrypted-relay.js";
import { connections } from "./credentials.js";
import { openPreviewChannel } from "./transport.js";

/** Main-process-only socket: the renderer supplies a saved connection ID, never a credential. */
export function createViewerDesktopSocket(connectionId: string): TransportWebSocket {
  const emitter = new EventEmitter();
  const controller = new AbortController();
  let state = 0;
  let stage: "saved-connection" | "encrypted-channel" | "viewer-admission" | "desktop-session" =
    "saved-connection";
  let channel: Awaited<ReturnType<typeof openPreviewChannel>>["channel"] | null = null;
  const close = () => {
    if (state === 3) return;
    state = 3;
    controller.abort();
    channel?.close();
    emitter.emit("close", 1000, "");
  };
  const socket: TransportWebSocket = {
    get readyState() {
      return state;
    },
    once: emitter.once.bind(emitter),
    on: emitter.on.bind(emitter),
    send: (data, callback) => {
      if (!channel || state !== 1) return callback(new Error("PREVIEW_DESKTOP_DISCONNECTED"));
      const payload = typeof data === "string" ? data : Uint8Array.from(data).buffer;
      void channel.send(payload).then(
        () => callback(),
        () => callback(new Error("PREVIEW_DESKTOP_DISCONNECTED")),
      );
    },
    close,
    terminate: close,
  };
  void (async () => {
    const connection = connections().find((entry) => entry.connectionId === connectionId);
    if (!connection) throw new Error("PREVIEW_ACCESS_DENIED");
    stage = "encrypted-channel";
    const opened = await openPreviewChannel(connection.offer, controller.signal);
    channel = opened.channel;
    if (state === 3) return channel.close();
    stage = "viewer-admission";
    const response = await exchange(channel, {
      type: "lyre.viewer.admit",
      credential: connection.credential,
    });
    const denialCode =
      response && typeof response === "object" && "code" in response
        ? (response as { code?: unknown }).code
        : undefined;
    if (denialCode === "DESKTOP_ACCESS_DENIED") throw new Error("DESKTOP_ACCESS_DENIED");
    if (denialCode === "PREVIEW_ACCESS_DENIED") throw new Error("PREVIEW_ACCESS_DENIED");
    if (
      !response ||
      typeof response !== "object" ||
      (response as { type?: unknown }).type !== "lyre.viewer.ready"
    )
      throw new Error("PREVIEW_ACCESS_DENIED");
    if (state === 3) return channel.close();
    stage = "desktop-session";
    channel.message((data) => {
      if (state !== 1) return;
      emitter.emit(
        "message",
        typeof data === "string" ? data : Buffer.from(data),
        typeof data !== "string",
      );
    });
    channel.closed((code) => {
      if (state === 3) return;
      state = 3;
      console.warn("VIEWER_DESKTOP_TRANSPORT", {
        stage,
        code: code === 4004 ? "E2EE_UPDATE_REQUIRED" : "PREVIEW_DESKTOP_DISCONNECTED",
      });
      emitter.emit(
        "close",
        code,
        code === 4004 ? "E2EE_UPDATE_REQUIRED" : "PREVIEW_DESKTOP_DISCONNECTED",
      );
    });
    state = 1;
    emitter.emit("open");
  })().catch((error: unknown) => {
    if (state === 3) return;
    state = 3;
    channel?.close();
    const code =
      error instanceof Error &&
      /^(PREVIEW_ACCESS_DENIED|DESKTOP_ACCESS_DENIED|E2EE_UPDATE_REQUIRED)$/.test(error.message)
        ? error.message
        : "PREVIEW_DESKTOP_DISCONNECTED";
    console.warn("VIEWER_DESKTOP_TRANSPORT", { stage, code });
    emitter.emit("error", new Error(code));
    emitter.emit("close", 4003, code);
  });
  return socket;
}
