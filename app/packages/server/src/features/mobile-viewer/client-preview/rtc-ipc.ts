import type { Server } from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import type { PrivatePreviewHost } from "./host.js";
import type { PreviewRtcSessions } from "./rtc-sessions.js";
import { PREVIEW_RTC_LOCAL_PATH } from "@getpaseo/protocol/preview-rtc";
import { readEitherHeader } from "../../../utils/lyre-wire-headers.js";
import { isOwnerSocket } from "../../../server/owner-ipc.js";

export const RTC_PREVIEW_PATH = PREVIEW_RTC_LOCAL_PATH;

/**
 * The Electron engine connects over the daemon's OS IPC socket. Its unexposed
 * binding secret selects the exact authenticated owner/project RTC session;
 * ordinary browser bytes still pass through PrivatePreviewHost admission.
 */
export function mountRtcPreview(
  server: Server,
  host: PrivatePreviewHost,
  sessions: PreviewRtcSessions,
  identity: { serverId: string; daemonPublicKeyB64: string },
): () => void {
  const sockets = new WebSocketServer({
    noServer: true,
    maxPayload: 65536,
    perMessageDeflate: false,
  });
  const onUpgrade = (
    req: import("node:http").IncomingMessage,
    socket: import("node:stream").Duplex,
    head: Buffer,
  ) => {
    if (req.url !== RTC_PREVIEW_PATH) return;
    const sessionId = readEitherHeader(req.headers, "x-amble-rtc-session");
    const secret = readEitherHeader(req.headers, "x-amble-rtc-secret");
    if (
      req.socket.remoteAddress !== undefined ||
      // The owner pipe opens without a credential and this upgrade asks for none.
      isOwnerSocket(req.socket) ||
      req.headers.origin !== undefined ||
      readEitherHeader(req.headers, "x-amble-server-id") !== identity.serverId ||
      readEitherHeader(req.headers, "x-amble-host-key") !== identity.daemonPublicKeyB64 ||
      typeof sessionId !== "string" ||
      typeof secret !== "string"
    ) {
      socket.destroy();
      return;
    }
    socket.pause();
    void sessions
      .bindChannel({ sessionId, secret, close: () => socket.destroy() })
      .then((binding) => {
        if (!binding || socket.destroyed) {
          socket.destroy();
          return undefined;
        }
        try {
          sockets.handleUpgrade(req, socket, head, (ws) => {
            ws.once("close", binding.release);
            host.attachRtcBound(previewSocket(ws), binding);
            socket.resume();
          });
        } catch {
          binding.release();
          socket.destroy();
        }
        return undefined;
      })
      .catch(() => socket.destroy());
  };
  server.on("upgrade", onUpgrade);
  return () => {
    server.off("upgrade", onUpgrade);
    for (const socket of sockets.clients) socket.terminate();
    sockets.close();
  };
}

function previewSocket(ws: WebSocket) {
  return {
    get readyState() {
      return ws.readyState;
    },
    get bufferedAmount() {
      return ws.bufferedAmount;
    },
    send: (data: string | Uint8Array | ArrayBuffer) =>
      new Promise<void>((resolve, reject) => {
        if (ws.bufferedAmount > 1048576) {
          ws.terminate();
          reject(new Error("PREVIEW_BUFFER_LIMIT"));
          return;
        }
        ws.send(data, (error) => {
          if (error) reject(error);
          else resolve();
        });
      }),
    close: (code?: number, reason?: string) => ws.close(code, reason),
    on: (event: "message" | "close" | "error", listener: (...args: unknown[]) => void) => {
      if (event === "message")
        ws.on("message", (data, binary) => listener(binary ? data : data.toString()));
      else ws.on(event, listener);
    },
  };
}
