import { isPreviewRtcSignalAllowed, type PreviewRtcSignal } from "@getpaseo/protocol/preview-rtc";
import { StreamIceServerSchema, type StreamIceServer } from "@getpaseo/protocol/remote-desktop";

/** Control belongs to an already admitted exact-native channel, not a web lease. */
export interface NativeRtcVideoControl {
  open(options?: {
    transport?: "relay";
  }): Promise<{ sessionId: string; transport?: "relay"; iceServers?: StreamIceServer[] }>;
  signal(signal: PreviewRtcSignal): Promise<boolean>;
  onSignal(listener: (signal: PreviewRtcSignal) => void): () => void;
  onEnded(listener: () => void): () => void;
  close(): Promise<void>;
}

export async function openNativeRtcVideo(
  control: NativeRtcVideoControl,
  signal?: AbortSignal,
  transport?: "relay",
): Promise<{ stream: MediaStream; close(): Promise<void> }> {
  if (signal?.aborted || typeof RTCPeerConnection === "undefined")
    throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
  const peer = new RTCPeerConnection({ iceServers: [], iceTransportPolicy: "all" });
  let closed = false;
  let closing: Promise<void> | undefined;
  let offSignal = () => {};
  let offEnded = () => {};
  let opened = false;
  let remoteReady = false;
  let video: MediaStream | undefined;
  let queue = Promise.resolve();
  const early: PreviewRtcSignal[] = [];
  const local: PreviewRtcSignal[] = [];
  const candidates: RTCIceCandidateInit[] = [];
  let resolveReady!: () => void;
  let rejectReady!: (error: Error) => void;
  const ready = new Promise<void>((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  void ready.catch(() => undefined);
  const checkReady = () => {
    if (!closed && video && peer.connectionState === "connected") resolveReady();
  };
  const timer = setTimeout(() => {
    void close();
  }, 15_000);
  const send = async (value: PreviewRtcSignal) => {
    if (
      closed ||
      !opened ||
      !isPreviewRtcSignalAllowed(value, transport) ||
      !(await control.signal(value))
    )
      throw new Error("PREVIEW_ACCESS_DENIED");
  };
  const accept = async (value: PreviewRtcSignal) => {
    if (closed || !isPreviewRtcSignalAllowed(value, transport))
      throw new Error("PREVIEW_ACCESS_DENIED");
    if (value.kind === "offer") {
      if (remoteReady) throw new Error("PREVIEW_ACCESS_DENIED");
      await peer.setRemoteDescription({ type: "offer", sdp: value.sdp });
      if (closed) return;
      remoteReady = true;
      for (const candidate of candidates.splice(0)) await peer.addIceCandidate(candidate);
      await peer.setLocalDescription(await peer.createAnswer());
      if (closed || !peer.localDescription?.sdp) return;
      await send({ kind: "answer", sdp: peer.localDescription.sdp });
      for (const candidate of local.splice(0)) await send(candidate);
    } else if (value.kind === "candidate") {
      if (remoteReady) await peer.addIceCandidate(value);
      else if (candidates.length < 32) candidates.push(value);
      else throw new Error("PREVIEW_BUFFER_LIMIT");
    } else throw new Error("PREVIEW_ACCESS_DENIED");
  };
  const dispatch = (value: PreviewRtcSignal) => {
    queue = queue
      .then(() => accept(value))
      .catch(() => {
        void close();
      });
  };
  offSignal = control.onSignal((value) => {
    if (closed) return;
    if (opened) dispatch(value);
    else if (early.length < 32) early.push(value);
    else void close();
  });
  offEnded = control.onEnded(() => {
    void close();
  });
  const onAbort = () => {
    void close();
  };
  signal?.addEventListener("abort", onAbort, { once: true });
  function close(): Promise<void> {
    if (closing) return closing;
    closed = true;
    clearTimeout(timer);
    rejectReady(new Error("PREVIEW_DISCONNECTED"));
    signal?.removeEventListener("abort", onAbort);
    offSignal();
    offEnded();
    for (const track of video?.getTracks() ?? []) {
      track.stop();
      track.dispatchEvent(new Event("ended"));
    }
    video = undefined;
    early.length = local.length = candidates.length = 0;
    peer.close();
    closing = control.close().catch(() => undefined);
    return closing;
  }
  peer.ontrack = ({ track }) => {
    if (closed || track.kind !== "video" || video) {
      track.stop();
      return;
    }
    video = new MediaStream([track]);
    checkReady();
  };
  peer.onconnectionstatechange = () => {
    if (peer.connectionState === "failed" || peer.connectionState === "closed") void close();
    else checkReady();
  };
  peer.onicecandidate = ({ candidate }) => {
    if (!candidate?.candidate || closed) return;
    const json = candidate.toJSON();
    const value: PreviewRtcSignal = {
      kind: "candidate",
      candidate: candidate.candidate,
      ...(typeof json.sdpMid === "string" ? { sdpMid: json.sdpMid } : {}),
      ...(Number.isInteger(json.sdpMLineIndex) ? { sdpMLineIndex: json.sdpMLineIndex! } : {}),
      ...(typeof json.usernameFragment === "string"
        ? { usernameFragment: json.usernameFragment }
        : {}),
    };
    if (!isPreviewRtcSignalAllowed(value, transport)) return;
    if (opened && remoteReady)
      void send(value).catch(() => {
        void close();
      });
    else if (local.length < 32) local.push(value);
    else void close();
  };
  try {
    const admission = await Promise.race([
      control.open(transport ? { transport } : undefined),
      ready.then(() => {
        throw new Error("PREVIEW_DISCONNECTED");
      }),
    ]);
    if (closed) throw new Error("PREVIEW_DISCONNECTED");
    if (admission.transport !== transport) throw new Error("PREVIEW_ACCESS_DENIED");
    if (transport === "relay") {
      const servers = admission.iceServers;
      if (!servers || servers.length === 0 || servers.length > 8)
        throw new Error("PREVIEW_ACCESS_DENIED");
      const validated = servers.map((server) => StreamIceServerSchema.parse(server));
      if (
        !validated.every((server) => {
          const urls = typeof server.urls === "string" ? [server.urls] : server.urls;
          return (
            urls.every((url) => /^turns?:/i.test(url)) && !!server.username && !!server.credential
          );
        })
      )
        throw new Error("PREVIEW_ACCESS_DENIED");
      // Paid remote admission permits direct candidates; TURN remains a fallback.
      peer.setConfiguration({ iceServers: validated, iceTransportPolicy: "all" });
    } else if (admission.iceServers !== undefined) throw new Error("PREVIEW_ACCESS_DENIED");
    opened = true;
    for (const value of early.splice(0)) dispatch(value);
    await ready;
    if (closed || !video) throw new Error("PREVIEW_DISCONNECTED");
    clearTimeout(timer);
    return { stream: video, close };
  } catch (error) {
    await close();
    throw error;
  }
}
