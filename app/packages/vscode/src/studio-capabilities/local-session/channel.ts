import { connect } from "node:net";
import { randomBytes } from "node:crypto";
import { WebSocket } from "ws";
import type { PreviewTarget } from "@amble/protocol/preview-target";
import {
  STUDIO_LOCAL_AUTHORITY_PATH,
  STUDIO_LOCAL_CHANNEL_PATH,
  type StudioLocalIdentity,
} from "@amble/protocol/studio-local-preview";
import { encodeStudioLocalTarget, studioLocalMac } from "./proof";
import type { SelectedStudioConnection } from "../../studio-connection/index";
import { assertLocalStudioTarget } from "../../studio-connection/local-transport/index";

export interface LocalPreviewByteChannel {
  send(data: string | ArrayBuffer): Promise<void>;
  message(listener: (data: string | ArrayBuffer) => void): () => void;
  closed(listener: (code: number) => void): () => void;
  close(): void;
}
export interface LocalPreviewChannelInput {
  selected: Readonly<Extract<SelectedStudioConnection, { kind: "local" }>>;
  identity: StudioLocalIdentity;
  target: PreviewTarget;
  path: typeof STUDIO_LOCAL_AUTHORITY_PATH | typeof STUDIO_LOCAL_CHANNEL_PATH;
  proof: string;
  signal?: AbortSignal;
}
export async function openStudioLocalChannel(
  input: LocalPreviewChannelInput,
): Promise<LocalPreviewByteChannel> {
  input.signal?.throwIfAborted();
  if (input.path !== STUDIO_LOCAL_AUTHORITY_PATH && input.path !== STUDIO_LOCAL_CHANNEL_PATH)
    throw new Error("PREVIEW_ACCESS_DENIED");
  const { selected } = input;
  try {
    assertLocalStudioTarget(selected);
  } catch {
    throw new Error("PREVIEW_ACCESS_DENIED");
  }
  if (!input.proof || !input.identity.serverId || !input.identity.daemonPublicKeyB64)
    throw new Error("PREVIEW_ACCESS_DENIED");
  const target = encodeStudioLocalTarget(input.target);
  const issuedAt = String(Date.now());
  const nonce = randomBytes(32).toString("hex");
  const socket = new WebSocket(`ws+unix:/amble-local:${input.path}`, {
    createConnection: () => connect(selected.socketPath),
    perMessageDeflate: false,
    maxPayload: 65536,
    followRedirects: false,
    handshakeTimeout: 15_000,
    // COMPAT(ambleWireNames): v0.1.11 header names; the host accepts both. Remove after 2027-05-16.
    headers: {
      "x-amble-server-id": input.identity.serverId,
      "x-amble-host-key": input.identity.daemonPublicKeyB64,
      "x-amble-studio-target": target,
      "x-amble-studio-time": issuedAt,
      "x-amble-studio-nonce": nonce,
      "x-amble-studio-proof": studioLocalMac(input.proof, {
        path: input.path,
        identity: input.identity,
        target,
        issuedAt,
        nonce,
      }),
    },
  });
  const listeners = new Set<(data: string | ArrayBuffer) => void>();
  const closes = new Set<(code: number) => void>();
  const early: Array<string | ArrayBuffer> = [];
  let earlyBytes = 0;
  let closed = false;
  let closeCode = 1006;
  const terminate = () => {
    socket.terminate();
  };
  input.signal?.addEventListener("abort", terminate, { once: true });
  socket.on("error", () => {});
  socket.on("message", (raw, binary) => {
    let bytes: Buffer;
    if (Array.isArray(raw)) bytes = Buffer.concat(raw);
    else if (raw instanceof ArrayBuffer) bytes = Buffer.from(raw);
    else bytes = raw;
    const data = binary ? Uint8Array.from(bytes).buffer : bytes.toString("utf8");
    if (listeners.size) {
      for (const listener of listeners) listener(data);
      return;
    }
    earlyBytes += typeof data === "string" ? Buffer.byteLength(data) : data.byteLength;
    if (early.length >= 8 || earlyBytes > 65536) {
      socket.terminate();
      return;
    }
    early.push(data);
  });
  socket.on("close", (code) => {
    closed = true;
    closeCode = code;
    input.signal?.removeEventListener("abort", terminate);
    early.length = 0;
    for (const listener of closes) listener(code);
  });
  try {
    await new Promise<void>((resolve, reject) => {
      const opened = () => {
        remove();
        resolve();
      };
      const failed = () => {
        remove();
        reject(new Error("PREVIEW_ACCESS_UNAVAILABLE"));
      };
      const denied = (_request: unknown, response: import("node:http").IncomingMessage) => {
        remove();
        socket.terminate();
        reject(
          new Error(
            response.statusCode === 403 ? "PREVIEW_ACCESS_DENIED" : "PREVIEW_ACCESS_UNAVAILABLE",
          ),
        );
      };
      const remove = () => {
        socket.off("open", opened);
        socket.off("error", failed);
        socket.off("close", failed);
        socket.off("unexpected-response", denied);
      };
      socket.once("open", opened);
      socket.once("error", failed);
      socket.once("close", failed);
      socket.once("unexpected-response", denied);
    });
    if (input.signal?.aborted || closed) throw new Error("PREVIEW_DISCONNECTED");
  } catch (error) {
    socket.terminate();
    input.signal?.removeEventListener("abort", terminate);
    throw error;
  }
  return {
    send(data) {
      return new Promise<void>((resolve, reject) => {
        if (closed || socket.readyState !== WebSocket.OPEN || socket.bufferedAmount > 1048576) {
          reject(new Error("PREVIEW_DISCONNECTED"));
          return;
        }
        socket.send(data, (error) => {
          if (error) {
            reject(new Error("PREVIEW_DISCONNECTED"));
            return;
          }
          resolve();
        });
      });
    },
    message(listener) {
      listeners.add(listener);
      if (early.length) {
        const buffered = early.splice(0);
        earlyBytes = 0;
        queueMicrotask(() => {
          if (!closed && listeners.has(listener)) for (const data of buffered) listener(data);
        });
      }
      return () => {
        listeners.delete(listener);
      };
    },
    closed(listener) {
      closes.add(listener);
      if (closed)
        queueMicrotask(() => {
          if (closes.has(listener)) listener(closeCode);
        });
      return () => {
        closes.delete(listener);
      };
    },
    close() {
      if (!closed) socket.close(1000);
    },
  };
}

export async function readStudioLocalReply(
  channel: LocalPreviewByteChannel,
  request?: unknown,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (error: Error | null, value?: unknown) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      offMessage();
      offClose();
      if (error) reject(error);
      else resolve(value);
    };
    const offMessage = channel.message((data) => {
      try {
        if (typeof data !== "string" || Buffer.byteLength(data) > 65536) throw new Error();
        finish(null, JSON.parse(data));
      } catch {
        finish(new Error("PREVIEW_ACCESS_DENIED"));
      }
    });
    const offClose = channel.closed(() => finish(new Error("PREVIEW_DISCONNECTED")));
    const timer = setTimeout(() => finish(new Error("PREVIEW_CONNECTION_TIMEOUT")), 15_000);
    timer.unref();
    if (request !== undefined)
      void channel
        .send(JSON.stringify(request))
        .catch(() => finish(new Error("PREVIEW_DISCONNECTED")));
  });
}
