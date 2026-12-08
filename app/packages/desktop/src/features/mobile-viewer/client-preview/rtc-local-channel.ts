import { connect } from "node:net";
import { WebSocket } from "ws";
import { PREVIEW_RTC_LOCAL_PATH } from "@getpaseo/protocol/preview-rtc";
import { matchingRtcLocalSocket } from "./local-channel.js";

export interface RtcLocalPreviewChannel {
  send(data: string | ArrayBuffer): Promise<void>;
  onMessage(listener: (data: string | ArrayBuffer) => void): () => void;
  onClose(listener: () => void): () => void;
  close(): void;
}

/** Opens only the pinned local daemon's OS IPC socket, never a LAN/TCP route. */
export async function openRtcLocalPreviewChannel(input: {
  sessionId: string;
  bindingSecret: string;
  hostIdentity: { serverId: string; daemonPublicKeyB64: string };
  signal?: AbortSignal;
}): Promise<RtcLocalPreviewChannel> {
  const socketPath = await matchingRtcLocalSocket(input.hostIdentity, input.signal);
  if (!socketPath) throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
  input.signal?.throwIfAborted();
  const ws = new WebSocket(`ws://localhost${PREVIEW_RTC_LOCAL_PATH}`, {
    createConnection: () => connect({ path: socketPath }),
    perMessageDeflate: false,
    maxPayload: 65536,
    handshakeTimeout: 5000,
    headers: {
      "x-amble-server-id": input.hostIdentity.serverId,
      "x-amble-host-key": input.hostIdentity.daemonPublicKeyB64,
      "x-amble-rtc-session": input.sessionId,
      "x-amble-rtc-secret": input.bindingSecret,
      // COMPAT(lyreWireNames): a pre-rename daemon reads the old spellings; remove after 2027-05-16.
      "x-lyre-server-id": input.hostIdentity.serverId,
      "x-lyre-host-key": input.hostIdentity.daemonPublicKeyB64,
      "x-lyre-rtc-session": input.sessionId,
      "x-lyre-rtc-secret": input.bindingSecret,
    },
  });
  const abort = () => ws.terminate();
  input.signal?.addEventListener("abort", abort, { once: true });
  ws.once("close", () => input.signal?.removeEventListener("abort", abort));
  await new Promise<void>((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
    ws.once("close", () => reject(new Error("PREVIEW_DISCONNECTED")));
  });
  const messages = new Set<(data: string | ArrayBuffer) => void>();
  const closes = new Set<() => void>();
  ws.on("message", (data, binary) => {
    const value = binary ? Uint8Array.from(data as Buffer).buffer : data.toString();
    for (const listener of messages) listener(value);
  });
  ws.on("close", () => {
    for (const listener of closes) listener();
    messages.clear();
    closes.clear();
  });
  return {
    send: (data) =>
      new Promise<void>((resolve, reject) => {
        if (ws.readyState !== WebSocket.OPEN || ws.bufferedAmount > 1048576) {
          ws.terminate();
          reject(new Error("PREVIEW_BUFFER_LIMIT"));
          return;
        }
        ws.send(data, (error) => {
          if (error) reject(error);
          else resolve();
        });
      }),
    onMessage: (listener) => {
      messages.add(listener);
      return () => messages.delete(listener);
    },
    onClose: (listener) => {
      closes.add(listener);
      return () => closes.delete(listener);
    },
    close: () => ws.close(),
  };
}
