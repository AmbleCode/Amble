import {
  isPreviewRtcSignalAllowed,
  PreviewRtcCloseResponseSchema,
  PreviewRtcEndedMessageSchema,
  PreviewRtcOpenResponseSchema,
  PreviewRtcSignalMessageSchema,
  PreviewRtcSignalResponseSchema,
  type PreviewRtcSignal,
} from "@getpaseo/protocol/preview-rtc";
import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import type { HostedByteChannel } from "./hosted-http";
import type { HostedPreviewTarget } from "./hosted-transport";

type RtcRequest = Extract<
  SessionInboundMessage,
  { type: "preview.rtc.open.request" | "preview.rtc.signal.request" | "preview.rtc.close.request" }
>;

export interface HostedRtcControlClient {
  isConnected: boolean;
  getLastServerInfoMessage?(): {
    features?: { previewRtcRelay?: boolean; previewRtcLan?: boolean };
  } | null;
  sendPreviewRtcViewerMessage(message: RtcRequest): void;
  subscribeRawMessages(handler: (message: SessionOutboundMessage) => void): () => void;
}

export interface HostedRtcViewer {
  readonly sessionId: string;
  videoStream(): MediaStream | null;
  openChannel(signal?: AbortSignal): Promise<HostedByteChannel>;
  close(): Promise<void>;
}

const CONNECT_TIMEOUT = 15_000;
const MAX_BUFFERED_BYTES = 1024 * 1024;

/** Signaling carries no app bytes and cannot grant a preview lease by itself. */
export async function openHostedRtcViewer(
  client: HostedRtcControlClient,
  target: HostedPreviewTarget,
  signal?: AbortSignal,
  transport?: "relay",
): Promise<HostedRtcViewer> {
  if (!client.isConnected || typeof RTCPeerConnection === "undefined")
    throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
  const features = client.getLastServerInfoMessage?.()?.features;
  if (!transport && features?.previewRtcRelay === true && features.previewRtcLan !== true)
    transport = "relay";
  const peer = new RTCPeerConnection({ iceServers: [], iceTransportPolicy: "all" });
  const waiters = new Map<string, (value: unknown) => void>();
  const channels = new Set<RTCDataChannel>();
  let video: MediaStream | null = null;
  peer.ontrack = ({ track }) => {
    if (closed || track.kind !== "video" || video) {
      track.stop();
      return;
    }
    video = new MediaStream([track]);
  };
  const remoteCandidates: RTCIceCandidateInit[] = [];
  const localCandidates: PreviewRtcSignal[] = [];
  const earlyEvents: Array<
    | { sessionId: string; kind: "signal"; signal: PreviewRtcSignal }
    | { sessionId: string; kind: "ended" }
  > = [];
  let remoteReady = false;
  let sessionId: string | undefined;
  let openingRequestId: string | undefined;
  let lateOpenTimer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  let connectionReady: (() => void) | undefined;
  let connectionFailed: ((error: Error) => void) | undefined;
  const connected = new Promise<void>((resolve, reject) => {
    connectionReady = resolve;
    connectionFailed = reject;
  });
  void connected.catch(() => undefined);
  const onAbort = () => {
    void close();
  };
  signal?.addEventListener("abort", onAbort, { once: true });

  const off = client.subscribeRawMessages((message) => {
    const open = PreviewRtcOpenResponseSchema.safeParse(message);
    const answer = PreviewRtcSignalResponseSchema.safeParse(message);
    const closing = PreviewRtcCloseResponseSchema.safeParse(message);
    const response = open.success
      ? open.data
      : answer.success
        ? answer.data
        : closing.success
          ? closing.data
          : null;
    if (response) {
      if (closed && open.success && open.data.payload.requestId === openingRequestId) {
        openingRequestId = undefined;
        if (open.data.payload.result.status === "opened" && client.isConnected) {
          try {
            client.sendPreviewRtcViewerMessage({
              type: "preview.rtc.close.request",
              requestId: crypto.randomUUID(),
              sessionId: open.data.payload.result.sessionId,
            });
          } catch {
            /* host expiry remains the final safety net */
          }
        }
        clearTimeout(lateOpenTimer);
        off();
        return;
      }
      const resolve = waiters.get(response.payload.requestId);
      if (resolve) {
        waiters.delete(response.payload.requestId);
        resolve(response);
      }
      return;
    }
    const incoming = PreviewRtcSignalMessageSchema.safeParse(message);
    if (incoming.success) {
      const event = {
        sessionId: incoming.data.payload.sessionId,
        kind: "signal" as const,
        signal: incoming.data.payload.signal,
      };
      if (!sessionId && openingRequestId && !closed) {
        if (earlyEvents.length < 32) earlyEvents.push(event);
        else void close();
      } else if (event.sessionId === sessionId && !closed) dispatchSignal(event.signal);
      return;
    }
    const ended = PreviewRtcEndedMessageSchema.safeParse(message);
    if (ended.success) {
      const event = { sessionId: ended.data.payload.sessionId, kind: "ended" as const };
      if (!sessionId && openingRequestId && !closed) {
        if (earlyEvents.length < 32) earlyEvents.push(event);
        else void close();
      } else if (event.sessionId === sessionId) void close();
    }
  });

  function dispatchSignal(value: PreviewRtcSignal) {
    void acceptSignal(value).catch(() => {
      void close();
    });
  }

  function request(message: RtcRequest): Promise<unknown> {
    if (closed || !client.isConnected) return Promise.reject(new Error("PREVIEW_DISCONNECTED"));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        waiters.delete(message.requestId);
        reject(new Error("PREVIEW_CONNECTION_TIMEOUT"));
      }, CONNECT_TIMEOUT);
      waiters.set(message.requestId, (value) => {
        clearTimeout(timer);
        resolve(value);
      });
      try {
        client.sendPreviewRtcViewerMessage(message);
      } catch (error) {
        clearTimeout(timer);
        waiters.delete(message.requestId);
        reject(error);
      }
    });
  }

  async function sendSignal(value: PreviewRtcSignal) {
    if (!sessionId || closed || !isPreviewRtcSignalAllowed(value, transport))
      throw new Error("PREVIEW_ACCESS_DENIED");
    const result = PreviewRtcSignalResponseSchema.parse(
      await request({
        type: "preview.rtc.signal.request",
        requestId: crypto.randomUUID(),
        sessionId,
        signal: value,
      }),
    );
    if (!result.payload.accepted) throw new Error("PREVIEW_ACCESS_DENIED");
  }

  async function acceptSignal(value: PreviewRtcSignal) {
    if (closed || !isPreviewRtcSignalAllowed(value, transport))
      throw new Error("PREVIEW_ACCESS_DENIED");
    if (value.kind === "offer") {
      console.info("[PreviewRtc] viewer offer received");
      if (remoteReady) throw new Error("PREVIEW_ACCESS_DENIED");
      await peer.setRemoteDescription({ type: "offer", sdp: value.sdp });
      remoteReady = true;
      for (const candidate of remoteCandidates.splice(0)) await peer.addIceCandidate(candidate);
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      if (!peer.localDescription?.sdp) throw new Error("PREVIEW_DISCONNECTED");
      await sendSignal({ kind: "answer", sdp: peer.localDescription.sdp });
      console.info("[PreviewRtc] viewer answer accepted");
      for (const candidate of localCandidates.splice(0)) await sendSignal(candidate);
    } else if (value.kind === "candidate") {
      const candidate = {
        candidate: value.candidate,
        ...(value.sdpMid !== undefined ? { sdpMid: value.sdpMid } : {}),
        ...(value.sdpMLineIndex !== undefined ? { sdpMLineIndex: value.sdpMLineIndex } : {}),
        ...(value.usernameFragment !== undefined
          ? { usernameFragment: value.usernameFragment }
          : {}),
      };
      if (remoteReady) await peer.addIceCandidate(candidate);
      else if (remoteCandidates.length < 32) remoteCandidates.push(candidate);
      else throw new Error("PREVIEW_BUFFER_LIMIT");
    } else throw new Error("PREVIEW_ACCESS_DENIED");
  }

  peer.onicecandidate = ({ candidate }) => {
    if (!candidate?.candidate || closed) return;
    const item: PreviewRtcSignal = {
      kind: "candidate",
      candidate: candidate.candidate,
      ...(typeof candidate.sdpMid === "string" ? { sdpMid: candidate.sdpMid } : {}),
      ...(Number.isInteger(candidate.sdpMLineIndex)
        ? { sdpMLineIndex: candidate.sdpMLineIndex! }
        : {}),
      ...(typeof candidate.usernameFragment === "string"
        ? { usernameFragment: candidate.usernameFragment }
        : {}),
    };
    if (!isPreviewRtcSignalAllowed(item, transport)) {
      void close();
      return;
    }
    if (remoteReady && sessionId)
      void sendSignal(item).catch(() => {
        void close();
      });
    else if (localCandidates.length < 32) localCandidates.push(item);
    else void close();
  };
  peer.onconnectionstatechange = () => {
    console.info("[PreviewRtc] viewer connection state", { state: peer.connectionState });
    if (peer.connectionState === "connected") connectionReady?.();
    if (["failed", "closed"].includes(peer.connectionState)) void close();
  };

  async function close() {
    if (closed) return;
    closed = true;
    signal?.removeEventListener("abort", onAbort);
    connectionFailed?.(new Error("PREVIEW_DISCONNECTED"));
    for (const channel of channels) channel.close();
    channels.clear();
    for (const track of video?.getTracks() ?? []) track.stop();
    video = null;
    peer.close();
    if (openingRequestId) lateOpenTimer = setTimeout(off, CONNECT_TIMEOUT);
    else off();
    for (const [requestId, resolve] of waiters) {
      waiters.delete(requestId);
      resolve(null);
    }
    if (sessionId && client.isConnected) {
      try {
        client.sendPreviewRtcViewerMessage({
          type: "preview.rtc.close.request",
          requestId: crypto.randomUUID(),
          sessionId,
        });
      } catch {
        /* the host also expires the bound session on disconnect */
      }
    }
  }

  try {
    openingRequestId = crypto.randomUUID();
    const result = PreviewRtcOpenResponseSchema.parse(
      await request({
        type: "preview.rtc.open.request",
        requestId: openingRequestId,
        target,
        ...(transport ? { transport } : {}),
      }),
    );
    openingRequestId = undefined;
    if (closed) {
      if (result.payload.result.status === "opened" && client.isConnected) {
        try {
          client.sendPreviewRtcViewerMessage({
            type: "preview.rtc.close.request",
            requestId: crypto.randomUUID(),
            sessionId: result.payload.result.sessionId,
          });
        } catch {
          /* host expiry remains the final safety net */
        }
      }
      clearTimeout(lateOpenTimer);
      off();
      throw new Error("PREVIEW_DISCONNECTED");
    }
    if (result.payload.result.status !== "opened") throw new Error(result.payload.result.code);
    if (transport) {
      if (result.payload.result.transport !== "relay" || !result.payload.result.iceServers?.length)
        throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
      peer.setConfiguration({
        iceServers: result.payload.result.iceServers,
        iceTransportPolicy: "all",
      });
    }
    sessionId = result.payload.result.sessionId;
    console.info("[PreviewRtc] viewer session opened");
    for (const event of earlyEvents.splice(0)) {
      if (closed || event.sessionId !== sessionId) continue;
      if (event.kind === "ended") void close();
      else dispatchSignal(event.signal);
    }
    const timer = setTimeout(() => {
      void close();
    }, CONNECT_TIMEOUT);
    void connected.finally(() => clearTimeout(timer)).catch(() => undefined);
    return {
      get sessionId() {
        return sessionId!;
      },
      videoStream: () => video,
      async openChannel(abortSignal) {
        if (closed) throw new Error("PREVIEW_DISCONNECTED");
        await connected;
        if (closed) throw new Error("PREVIEW_DISCONNECTED");
        const channel = peer.createDataChannel("amble-preview-v1", { ordered: true });
        channel.binaryType = "arraybuffer";
        channels.add(channel);
        const listeners = new Set<(data: string | ArrayBuffer) => void>();
        const closeListeners = new Set<(code: number) => void>();
        let channelClosed = false;
        const closeChannel = () => {
          if (channelClosed) return;
          channelClosed = true;
          channels.delete(channel);
          channel.close();
          for (const listener of closeListeners) listener(0);
        };
        channel.addEventListener("message", ({ data }) => {
          if (typeof data === "string" || data instanceof ArrayBuffer)
            for (const listener of listeners) listener(data);
          else closeChannel();
        });
        channel.addEventListener("error", closeChannel);
        const abort = () => closeChannel();
        abortSignal?.addEventListener("abort", abort, { once: true });
        try {
          await new Promise<void>((resolve, reject) => {
            const timeout = setTimeout(
              () => reject(new Error("PREVIEW_CONNECTION_TIMEOUT")),
              CONNECT_TIMEOUT,
            );
            channel.addEventListener("open", () => {
              console.info("[PreviewRtc] viewer data channel opened");
              clearTimeout(timeout);
              resolve();
            });
            channel.addEventListener("close", () => {
              clearTimeout(timeout);
              closeChannel();
              reject(new Error("PREVIEW_DISCONNECTED"));
            });
          });
        } catch (error) {
          closeChannel();
          throw error;
        }
        return {
          send(data: string | ArrayBuffer) {
            if (channel.readyState !== "open" || channel.bufferedAmount > MAX_BUFFERED_BYTES)
              return Promise.reject(new Error("PREVIEW_DISCONNECTED"));
            if (typeof data === "string") channel.send(data);
            else channel.send(data);
            return Promise.resolve();
          },
          message(listener: (data: string | ArrayBuffer) => void) {
            listeners.add(listener);
            return () => {
              listeners.delete(listener);
            };
          },
          closed(listener: (code: number) => void) {
            closeListeners.add(listener);
            return () => {
              closeListeners.delete(listener);
            };
          },
          close() {
            abortSignal?.removeEventListener("abort", abort);
            closeChannel();
          },
        };
      },
      close,
    };
  } catch (error) {
    await close();
    if (
      !transport &&
      !signal?.aborted &&
      client.isConnected &&
      client.getLastServerInfoMessage?.()?.features?.previewRtcRelay === true
    ) {
      return openHostedRtcViewer(client, target, signal, "relay");
    }
    throw error;
  }
}
