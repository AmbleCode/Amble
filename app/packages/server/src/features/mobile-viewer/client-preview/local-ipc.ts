import type { Server } from "node:http";
import { WebSocketServer } from "ws";
import type { PrivatePreviewHost } from "./host.js";
import { readEitherHeader } from "../../../utils/amble-wire-headers.js";
import { isOwnerSocket } from "../../../server/owner-ipc.js";

export const LOCAL_PREVIEW_PATH = "/api/client-preview/local";

/** IPC transport changes delivery, never the existing credential/project authority. */
export function mountLocalPreview(
  server: Server,
  host: PrivatePreviewHost,
  identity: {
    serverId: string;
    daemonPublicKeyB64: string;
  },
) {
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
    if (req.url !== LOCAL_PREVIEW_PATH) return;
    if (
      req.socket.remoteAddress !== undefined ||
      // The owner pipe opens without a credential and this upgrade asks for none.
      isOwnerSocket(req.socket) ||
      req.headers.origin !== undefined ||
      readEitherHeader(req.headers, "x-amble-server-id") !== identity.serverId ||
      readEitherHeader(req.headers, "x-amble-host-key") !== identity.daemonPublicKeyB64
    ) {
      socket.destroy();
      return;
    }
    sockets.handleUpgrade(req, socket, head, (ws) => {
      host.attachLocal({
        send: (data) =>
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
        close: (code, reason) => ws.close(code, reason),
        on: (event, listener) => {
          if (event === "message")
            ws.on("message", (data, binary) => listener(binary ? data : data.toString()));
          else ws.on(event, listener);
        },
      });
    });
  };
  server.on("upgrade", onUpgrade);
  return () => {
    server.off("upgrade", onUpgrade);
    for (const socket of sockets.clients) socket.terminate();
    sockets.close();
  };
}
