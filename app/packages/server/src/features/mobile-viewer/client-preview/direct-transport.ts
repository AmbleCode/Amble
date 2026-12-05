import { EventEmitter } from "node:events";
import { randomBytes } from "node:crypto";
import {
  PreviewDirectFrames,
  PREVIEW_DIRECT_CHALLENGE,
  PREVIEW_DIRECT_PROOF,
  PREVIEW_DIRECT_ACCEPTED,
} from "@getpaseo/protocol/preview-direct";
import {
  openDaemonSecureChannel,
  type KeyPair,
  type SecureChannel,
  type Transport,
} from "@getpaseo/relay/e2ee";
import type { WebSocket, RawData } from "ws";
import type { PreviewSocket } from "./channel.js";

/** Encryption authenticates the host; the preview owner still authenticates every grant. */
export async function attachDirectPreviewChannel(
  socket: WebSocket,
  keyPair: KeyPair,
  accept: (socket: PreviewSocket) => void,
): Promise<void> {
  const emitter = new EventEmitter();
  // An early crypto error must close the wire even before the preview owner subscribes.
  emitter.on("error", () => socket.terminate());
  let attached = false;
  let incomingBytes = 0;
  let incomingFrames = 0;
  let queuedBytes = 0;
  let queuedFrames = 0;
  let receiving = Promise.resolve();
  let secured = false;
  const nonce = randomBytes(32).toString("hex");
  const records = new PreviewDirectFrames(nonce, "server");
  const timer = setTimeout(() => socket.terminate(), 5000);
  timer.unref();
  const transport: Transport = {
    onmessage: null,
    onclose: null,
    onerror: null,
    send: (data) =>
      new Promise<void>((resolve, reject) => {
        if (socket.bufferedAmount > 1048576) {
          socket.terminate();
          reject(new Error("PREVIEW_BUFFER_LIMIT"));
          return;
        }
        socket.send(data, (error) => {
          if (error) {
            reject(new Error("PREVIEW_DISCONNECTED"));
            return;
          }
          resolve();
        });
      }),
    close: (code, reason) => socket.close(code, reason),
  };
  socket.on("message", (raw, binary) => {
    const bytes = normalizeBytes(raw);
    if (!attached && ((incomingBytes += bytes.byteLength) > 262144 || ++incomingFrames > 8)) {
      socket.terminate();
      return;
    }
    queuedBytes += bytes.length;
    queuedFrames++;
    // Ciphertext/framing overhead must fit alongside the negotiated 256 KiB payload window.
    if (queuedBytes > 1048576 || queuedFrames > 32) {
      socket.terminate();
      return;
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
          if (secured) return await handled;
          void Promise.resolve(handled).catch(() => socket.terminate());
        }
        return undefined;
      })
      .catch(() => socket.terminate())
      .finally(() => {
        queuedBytes -= bytes.length;
        queuedFrames--;
      });
  });
  socket.on("close", (code) => {
    clearTimeout(timer);
    transport.onclose?.(code, "");
  });
  socket.on("error", () => {
    clearTimeout(timer);
    transport.onerror?.(new Error("PREVIEW_DISCONNECTED"));
  });
  try {
    let encrypted: SecureChannel | undefined;
    const channel = await openDaemonSecureChannel(transport, {
      daemonKeyPair: keyPair,
      events: {
        onmessage: (data) => {
          try {
            const decoded = records.decode(data);
            if (attached) {
              emitter.emit("message", decoded);
              return;
            }
            if (decoded !== PREVIEW_DIRECT_PROOF || !encrypted)
              throw new Error("PREVIEW_ACCESS_DENIED");
            attached = true;
            accept({
              get readyState() {
                return socket.readyState;
              },
              get bufferedAmount() {
                return socket.bufferedAmount;
              },
              send: (outgoing) =>
                encrypted!.send(
                  records.encode(
                    typeof outgoing === "string" || outgoing instanceof ArrayBuffer
                      ? outgoing
                      : Uint8Array.from(outgoing).buffer,
                  ),
                ),
              close: (code, reason) => encrypted!.close(code, reason),
              on: (event, listener) => {
                emitter.on(event, listener);
              },
              once: (event, listener) => {
                emitter.once(event, listener);
              },
              off: (event, listener) => {
                emitter.off(event, listener);
              },
            });
            void encrypted
              .send(records.encode(PREVIEW_DIRECT_ACCEPTED))
              .catch(() => socket.terminate());
            clearTimeout(timer);
            emitter.emit("direct-ready");
          } catch {
            socket.terminate();
          }
        },
        onclose: (code) => emitter.emit("close", code),
        onerror: () => emitter.emit("error", new Error("PREVIEW_DISCONNECTED")),
      },
    });
    encrypted = channel;
    secured = true;
    if (socket.readyState !== socket.OPEN) {
      channel.close();
      return;
    }
    await channel.send(JSON.stringify({ type: PREVIEW_DIRECT_CHALLENGE, nonce }));
    // Keep the deadline and handshake slot until a fresh encrypted proof arrives.
    if (!attached)
      await new Promise<void>((resolve) => {
        socket.once("close", () => resolve());
        emitter.once("direct-ready", resolve);
      });
  } catch {
    socket.terminate();
  } finally {
    clearTimeout(timer);
  }
}

function normalizeBytes(raw: RawData): Buffer {
  if (Array.isArray(raw)) return Buffer.concat(raw);
  if (ArrayBuffer.isView(raw)) return Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);
  return Buffer.from(raw);
}
