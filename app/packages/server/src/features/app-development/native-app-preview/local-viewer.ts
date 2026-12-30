import type { Server } from "node:http";
import { randomUUID } from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";
import {
  NATIVE_PREVIEW_VIDEO_VERSION,
  NativePreviewOpenAnySchema,
} from "@getpaseo/protocol/native-preview";
import {
  createNativeStreamDelivery,
  nativeStreamRequest,
  type NativeStreamDelivery,
} from "./stream-delivery.js";
import type {
  NativePreviewChannelAdapter,
  NativePreviewLease,
} from "../../mobile-viewer/client-preview/index.js";
import { readEitherHeader } from "../../../utils/lyre-wire-headers.js";
import { isOwnerSocket } from "../../../server/owner-ipc.js";

function createLocalStream(
  ws: WebSocket,
  adapter: NativePreviewChannelAdapter,
  lease: NativePreviewLease,
  signal: AbortSignal,
  send: (data: string | Uint8Array) => Promise<void>,
): NativeStreamDelivery {
  return createNativeStreamDelivery({
    binding: {
      sessionId: lease.sessionId,
      grantId: lease.grantId,
      generation: lease.generation,
    },
    route: "local",
    start: async (input) => (await adapter.startEncodedVideo?.({ lease, ...input })) ?? null,
    authorized: () => {
      if (signal.aborted || lease.signal.aborted) return false;
      try {
        lease.assertAuthorized("frame");
        return true;
      } catch {
        return false;
      }
    },
    send,
    denied: () => ws.close(4003, "PREVIEW_ACCESS_DENIED"),
  });
}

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
    let stream: NativeStreamDelivery | undefined;
    let pending = 0;
    let queue = Promise.resolve();
    const timer = setTimeout(() => ws.close(4003, "PREVIEW_ACCESS_DENIED"), 5000);
    const retire = () => {
      clearTimeout(timer);
      controller.abort();
      stream?.close();
      lease?.close();
    };
    ws.once("close", retire);
    ws.once("error", retire);
    const send = (data: string | Uint8Array | ArrayBuffer) =>
      new Promise<void>((resolve, reject) => {
        if (
          ws.readyState !== WebSocket.OPEN ||
          controller.signal.aborted ||
          // A screenshot chunk and a video record may be queued together.
          ws.bufferedAmount > 4 * 1024 * 1024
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
      if (request.remote || request.credential !== "local-owner")
        throw new Error("PREVIEW_ACCESS_DENIED");
      const opened = await adapter.open({
        principalId,
        target: request.target,
        targetId: request.targetId,
        grant: request.grant,
        transport: "local",
        signal: controller.signal,
        // A video open on this computer keeps the v4 records and idle notice.
        version: request.version === NATIVE_PREVIEW_VIDEO_VERSION ? 4 : request.version,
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
      if (request.version === NATIVE_PREVIEW_VIDEO_VERSION)
        stream = createLocalStream(ws, adapter, opened, controller.signal, send);
      await send(
        JSON.stringify({
          type: "lyre.native.opened",
          version: request.version,
          ...(request.version >= 3 ? { frameChunkRecordBytes: opened.frameChunkRecordBytes } : {}),
          ...(request.version >= 4 && opened.idleDeadlineAt
            ? { idleDeadlineAt: opened.idleDeadlineAt }
            : {}),
          ...(request.version === NATIVE_PREVIEW_VIDEO_VERSION
            ? { video: Boolean(opened.video && adapter.startEncodedVideo) }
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
      // Stream control never waits behind a capture, so it is not counted as a queued request.
      if (!binary && stream && lease) {
        const request = nativeStreamRequest(bytes.toString());
        if (request) {
          try {
            lease.assertAuthorized("frame");
            stream.request(request);
          } catch {
            ws.close(4003, "PREVIEW_ACCESS_DENIED");
            retire();
          }
          return;
        }
        stream.interacted();
      }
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
