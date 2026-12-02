import { EventEmitter } from "node:events";
import {
  openDaemonSecureChannel,
  e2eeDiagnosticReason,
  type KeyPair,
  type Transport,
} from "@getpaseo/relay/e2ee";
import type { WebSocket } from "ws";
import {
  createEncryptedRelaySocket,
  type EncryptedRelaySocket,
} from "../../../server/websocket/encrypted-relay-socket.js";
import { ownerLanMessageLimits } from "./owner-lan-limits.js";

/** Frames waiting for decryption before an unadmitted peer is closed or an owner is paused. */
const MAX_QUEUED_FRAMES = 32;

/**
 * Dedicated owner listener only. The secure channel authenticates before admission is attached.
 * It admits Noise-protected and legacy v1 clients and, per ADR-0123, previous-release Amble
 * endpoint protocol v2 clients; the daemon key is required by every variant.
 */
export async function attachOwnerLanChannel(
  socket: WebSocket,
  key: KeyPair,
  accept: (socket: EncryptedRelaySocket) => void,
) {
  const limits = ownerLanMessageLimits(socket);
  const emitter = new EventEmitter();
  emitter.on("error", () => socket.terminate());
  let receiving = Promise.resolve();
  let secured = false;
  let handshakeFrames = 0;
  let queuedBytes = 0;
  let queuedFrames = 0;
  let attached = false;
  const pending: Array<string | ArrayBuffer> = [];
  let pendingBytes = 0;
  const deadline = setTimeout(() => socket.terminate(), 5000);
  deadline.unref();
  const transport: Transport = {
    onmessage: null,
    onclose: null,
    onerror: null,
    close: (code, reason) => socket.close(code, reason),
    send: (data) =>
      new Promise<void>((resolve, reject) => {
        if (socket.bufferedAmount > limits.bufferedBytes) {
          socket.terminate();
          reject(new Error("OWNER_BUFFER_LIMIT"));
          return;
        }
        socket.send(data, (error) => {
          if (error) {
            reject(new Error("OWNER_CONNECTION_FAILED"));
            return;
          }
          resolve();
        });
      }),
  };
  socket.on("message", (raw, binary) => {
    let bytes: Buffer;
    if (Array.isArray(raw)) bytes = Buffer.concat(raw);
    else if (raw instanceof ArrayBuffer) bytes = Buffer.from(raw);
    else bytes = Buffer.from(raw);
    queuedBytes += bytes.length;
    queuedFrames++;
    if (queuedBytes > limits.queuedBytes) {
      socket.terminate();
      return;
    }
    if (queuedFrames > MAX_QUEUED_FRAMES) {
      // Before admission the peer is unauthenticated: refuse the burst. An admitted owner's
      // browser tunnel sends many small frames at once (stream opens, data, window updates),
      // so stop reading until the queue drains; the byte ceiling above still bounds memory.
      if (!limits.admitted) {
        socket.terminate();
        return;
      }
      if (!socket.isPaused) socket.pause();
    }
    receiving = receiving
      .then(async () => {
        if (socket.readyState === socket.OPEN) {
          const handled = transport.onmessage?.({
            data: binary ? Uint8Array.from(bytes).buffer : bytes.toString("utf8"),
            isBinary: binary,
          });
          // An endpoint protocol v2 handshake settles only after later frames arrive, so it
          // must not hold the queue; once secured, each frame is awaited for back-pressure.
          if (secured) await handled;
          else if (++handshakeFrames > 16) socket.terminate();
          else void Promise.resolve(handled).catch(() => socket.terminate());
        }
        return undefined;
      })
      .catch(() => socket.terminate())
      .finally(() => {
        queuedBytes -= bytes.length;
        queuedFrames--;
        if (socket.isPaused && queuedFrames <= MAX_QUEUED_FRAMES / 2) socket.resume();
      });
  });
  socket.on("close", (code) => {
    clearTimeout(deadline);
    transport.onclose?.(code, "");
  });
  socket.on("error", () => {
    transport.onerror?.(new Error("OWNER_CONNECTION_FAILED"));
    socket.terminate();
  });
  try {
    const channel = await openDaemonSecureChannel(transport, {
      daemonKeyPair: key,
      events: {
        onmessage: (data) => {
          if (attached) {
            emitter.emit("message", data);
            return;
          }
          pendingBytes += typeof data === "string" ? Buffer.byteLength(data) : data.byteLength;
          if (pending.length >= 8 || pendingBytes > 262144) {
            socket.terminate();
            return;
          }
          pending.push(data);
        },
        onclose: (code) => emitter.emit("close", code),
        onerror: (error) =>
          emitter.emit(
            "error",
            Object.assign(new Error("OWNER_CONNECTION_FAILED"), {
              e2eeReason: e2eeDiagnosticReason(error),
            }),
          ),
      },
    });
    secured = true;
    if (socket.readyState !== socket.OPEN) {
      channel.close();
      return;
    }
    const encrypted = createEncryptedRelaySocket({
      channel,
      emitter,
      getTransportBufferedAmount: () => socket.bufferedAmount,
      terminateTransport: () => socket.terminate(),
    });
    accept(Object.assign(encrypted, { acceptSessionMessages: () => limits.admitSession() }));
    attached = true;
    for (const frame of pending) emitter.emit("message", frame);
  } catch {
    socket.terminate();
  } finally {
    clearTimeout(deadline);
    pending.length = 0;
  }
}
