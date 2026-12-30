import type { Server } from "node:http";
import { randomUUID } from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";
import { NativePreviewOpenAnySchema } from "@getpaseo/protocol/native-preview";
import type {
  NativePreviewChannelAdapter,
  NativePreviewLease,
} from "../../mobile-viewer/client-preview/index.js";
import { readEitherHeader } from "../../../utils/lyre-wire-headers.js";
import { isOwnerSocket } from "../../../server/owner-ipc.js";

export const LOCAL_NATIVE_PREVIEW_PATH = "/api/native-preview/local-owner";

/** Same local-owner boundary as owner HTTP: actual OS IPC, no browser Origin,
 * pinned live daemon identity. This mount accepts only the native app family. */
export function mountLocalNativePreview(
  server: Server,
  adapter: NativePreviewChannelAdapter,
  identity: { serverId: string; daemonPublicKeyB64: string },
) {
  const sockets = new WebSocketServer({
    noServer: true,
    maxPayload: 16 * 1024,
    perMessageDeflate: false,
  });
  const onUpgrade = (
    req: import("node:http").IncomingMessage,
    socket: import("node:stream").Duplex,
    head: Buffer,
  ) => {
    if (req.url !== LOCAL_NATIVE_PREVIEW_PATH) return;
    if (
      req.socket.remoteAddress !== undefined ||
      // The owner pipe opens without a credential and this upgrade asks for none.
      isOwnerSocket(req.socket) ||
      req.headers.origin !== undefined ||
      readEitherHeader(req.headers, "x-amble-server-id") !== identity.serverId ||
      readEitherHeader(req.headers, "x-amble-host-key") !== identity.daemonPublicKeyB64 ||
      sockets.clients.size >= 8
    ) {
      socket.destroy();
      return;
    }
    sockets.handleUpgrade(req, socket, head, (ws) => attach(ws));
  };
  function attach(ws: WebSocket) {
    const controller = new AbortController();
    const principalId = `local-native-owner:${randomUUID()}`;
    let lease: NativePreviewLease | undefined;
    let pending = 0;
    let queue = Promise.resolve();
    const timer = setTimeout(() => ws.close(4003, "PREVIEW_ACCESS_DENIED"), 5000);
    const retire = () => {
      clearTimeout(timer);
      controller.abort();
      lease?.close();
    };
    ws.once("close", retire);
    ws.once("error", retire);
    const send = (data: string | Uint8Array | ArrayBuffer) =>
      new Promise<void>((resolve, reject) => {
        if (
          ws.readyState !== WebSocket.OPEN ||
          controller.signal.aborted ||
          ws.bufferedAmount > 1024 * 1024
        ) {
          reject(new Error("PREVIEW_ACCESS_DENIED"));
          return;
        }
        ws.send(data, (error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      });
    const handle = async (raw: string) => {
      if (controller.signal.aborted) throw new Error("PREVIEW_ACCESS_DENIED");
      if (lease) {
        lease.assertAuthorized("frame");
        const replies = await adapter.message({ lease, raw });
        for (const reply of replies ?? []) await send(reply);
        return;
      }
      const request = NativePreviewOpenAnySchema.parse(JSON.parse(raw));
      // The same computer keeps screenshots, so a video open is refused here as an old host would.
      if (request.version === 5 || request.remote || request.credential !== "local-owner")
        throw new Error("PREVIEW_ACCESS_DENIED");
      const opened = await adapter.open({
        principalId,
        target: request.target,
        targetId: request.targetId,
        grant: request.grant,
        transport: "local",
        signal: controller.signal,
        version: request.version,
      });
      lease = opened;
      if (controller.signal.aborted || opened.signal.aborted) {
        opened.close();
        throw new Error("PREVIEW_ACCESS_DENIED");
      }
      opened.signal.addEventListener("abort", () => ws.close(4003, "PREVIEW_ACCESS_DENIED"), {
        once: true,
      });
      opened.assertAuthorized("frame");
      clearTimeout(timer);
      await send(
        JSON.stringify({
          type: "lyre.native.opened",
          version: request.version,
          ...(request.version >= 3 ? { frameChunkRecordBytes: opened.frameChunkRecordBytes } : {}),
          ...(request.version === 4 && opened.idleDeadlineAt
            ? { idleDeadlineAt: opened.idleDeadlineAt }
            : {}),
          viewport: opened.viewport,
          binding: {
            projectId: opened.projectId,
            workspaceId: opened.workspaceId,
            targetId: opened.targetId,
            deviceId: opened.deviceId,
            sessionId: opened.sessionId,
            grantId: opened.grantId,
            generation: opened.generation,
            grant: opened.grant,
          },
        }),
      );
    };
    ws.on("message", (bytes, binary) => {
      if (binary || pending >= 4) {
        ws.close(4003, "PREVIEW_ACCESS_DENIED");
        return;
      }
      pending++;
      queue = queue
        .then(() => handle(bytes.toString()))
        .catch(() => {
          ws.close(4003, "PREVIEW_ACCESS_DENIED");
          retire();
        })
        .finally(() => {
          pending--;
        });
    });
  }
  server.on("upgrade", onUpgrade);
  return () => {
    server.off("upgrade", onUpgrade);
    for (const ws of sockets.clients) ws.terminate();
    sockets.close();
  };
}
