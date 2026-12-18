import type { RenderedBrowser, RenderedBrowserVideoFrame } from "./rendered-browser.js";
import {
  NATIVE_PREVIEW_MAX_FRAME_BYTES,
  type NativePreviewBinding,
} from "@getpaseo/protocol/native-preview";
import { app, BrowserWindow, ipcMain, nativeImage } from "electron";
import log from "electron-log/main";
import { randomUUID } from "node:crypto";
import { writeFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { isPreviewRtcSignalAllowed, type PreviewRtcSignal } from "@getpaseo/protocol/preview-rtc";
import { StreamSignalSchema } from "@getpaseo/protocol/remote-desktop";
import { openRtcLocalPreviewChannel, type RtcLocalPreviewChannel } from "./rtc-local-channel.js";
import { createAndroidVideoDecoder } from "./android-video-decoder.js";

export interface PreviewRtcEngineOpen {
  transport?: "relay";
  iceServers?: import("@getpaseo/protocol/remote-desktop").StreamIceServer[];
  sessionId: string;
  bindingSecret: string;
  hostIdentity: { serverId: string; daemonPublicKeyB64: string };
  nativeBinding?: NativePreviewBinding;
}

interface Peer {
  transport?: "relay";
  window: BrowserWindow;
  channels: Map<number, RtcLocalPreviewChannel>;
  controller: AbortController;
  cleanup(): void;
  video?: { source: RenderedBrowser; dispose(): void; acknowledge(): void };
  nativeBinding?: NativePreviewBinding;
  nativeVideo?: {
    sourceId: string;
    width: number;
    height: number;
    sequence: number;
    mode?: "png" | "h264";
    pending?: {
      sequence: number;
      resolve(ok: boolean): void;
      timer: ReturnType<typeof setTimeout>;
    };
  };
}

type NativeVideoSource = NonNullable<Peer["nativeVideo"]>;

function rtcChannelPayload(payload: unknown): string | ArrayBuffer | null {
  if (typeof payload === "string") return payload;
  if (payload instanceof Uint8Array) return Uint8Array.from(payload).buffer;
  if (payload instanceof ArrayBuffer) return payload;
  return null;
}

/** Authored peer receives only host-admitted pixels and trusted ICE credentials. */
export function rtcPeerPageHtml(
  sessionId: string,
  iceServers: import("@getpaseo/protocol/remote-desktop").StreamIceServer[] = [],
): string {
  return `<!doctype html><meta charset="utf-8"><script>
const { ipcRenderer } = require("electron");
const sessionId = ${JSON.stringify(sessionId).replace(/</g, "\\u003c")};
const pc = new RTCPeerConnection({ iceServers: ${JSON.stringify(iceServers).replace(/</g, "\\u003c")}, iceTransportPolicy: "all" });
// Put an SCTP m-line in the host's offer. The browser creates per-request
// preview channels after answering; this one carries no application bytes.
const negotiationChannel = pc.createDataChannel("amble-preview-negotiation");
negotiationChannel.onopen = () => negotiationChannel.close();
const canvas = document.createElement("canvas");
canvas.width = 1280; canvas.height = 720;
const context = canvas.getContext("2d", { alpha: false });
const media = canvas.captureStream(0);
const videoTrack = media.getVideoTracks()[0];
videoTrack.contentHint = "motion";
const videoSender = pc.addTransceiver("video", { direction: "sendonly" }).sender;
const createAndroidDecoder = (${createAndroidVideoDecoder.toString()});
let androidDecoder = null;
let androidSource = null;
let videoActive = false;
const videoHeartbeat = setInterval(() => {
  if (videoActive && videoSender.track === videoTrack) videoTrack.requestFrame();
}, 2000);
const channels = new Map();
let nextChannel = 1;
let offerSent = false;
const earlyCandidates = [];
const remoteCandidates = [];
let remoteReady = false;
function send(kind, extra) { ipcRenderer.send("lyre:preview-rtc:event", { sessionId, kind, ...extra }); }
function validBytes(data) {
  if (typeof data === "string") return data.length <= 65536 ? data : null;
  if (data instanceof ArrayBuffer && data.byteLength <= 65536) return new Uint8Array(data);
  if (ArrayBuffer.isView(data) && data.byteLength <= 65536)
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  return null;
}
pc.ondatachannel = ({ channel }) => {
  // COMPAT(lyreWireNames): a viewer from before the rename labels the channel lyre-preview-v1 and v0.2.0
  // uses amble-preview-v1; both are accepted, the viewer writes the current one. Remove the old one
  // after 2027-05-16.
  const labelOk = channel.label === "lyre-preview-v1" || channel.label === "amble-preview-v1";
  if (!labelOk || channels.size >= 64) { channel.close(); return; }
  const id = nextChannel++;
  channel.binaryType = "arraybuffer";
  const record = { channel, ready: false, queued: [], queuedBytes: 0 };
  channels.set(id, record);
  channel.onopen = () => send("channel-open", { channelId: id });
  channel.onclose = () => { channels.delete(id); send("channel-close", { channelId: id }); };
  channel.onerror = () => channel.close();
  channel.onmessage = ({ data }) => {
    const value = validBytes(data);
    if (value === null) { channel.close(); return; }
    if (!record.ready) {
      record.queuedBytes += typeof value === "string" ? value.length : value.byteLength;
      if (record.queued.length >= 8 || record.queuedBytes > 262144) { channel.close(); return; }
      record.queued.push(value);
      return;
    }
    send("channel-message", { channelId: id, data: value });
  };
};
pc.onicecandidate = ({ candidate }) => {
  if (!candidate?.candidate) return;
  const json = candidate.toJSON();
  const signal = {
    kind: "candidate",
    candidate: json.candidate,
    ...(typeof json.sdpMid === "string" ? { sdpMid: json.sdpMid } : {}),
    ...(Number.isInteger(json.sdpMLineIndex) ? { sdpMLineIndex: json.sdpMLineIndex } : {}),
    ...(typeof json.usernameFragment === "string" ? { usernameFragment: json.usernameFragment } : {}),
  };
  if (offerSent) send("signal", { signal });
  else if (earlyCandidates.length < 32) earlyCandidates.push(signal);
};
pc.onconnectionstatechange = () => {
  if (pc.connectionState === "failed" || pc.connectionState === "closed") send("ended", {});
};
let commandQueue = Promise.resolve();
ipcRenderer.on("lyre:preview-rtc:command", (_event, input) => {
  if (input.sessionId === sessionId && input.kind === "video-stop") {
    androidDecoder?.close(); androidDecoder = null; androidSource = null;
  }
  return commandQueue = commandQueue.then(async () => {
  if (input.sessionId !== sessionId) return;
  if (input.kind === "video-frame") {
    try {
      const { width, height, pixels } = input;
      if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
          width > 1920 || height > 1920 || width * height > 1920 * 1080 || !(pixels instanceof Uint8Array) ||
          pixels.byteLength !== width * height * 4) throw new Error("invalid frame");
      if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
      const rgba = new Uint8ClampedArray(pixels.length);
      for (let i = 0; i < pixels.length; i += 4) {
        rgba[i] = pixels[i + 2]; rgba[i + 1] = pixels[i + 1]; rgba[i + 2] = pixels[i]; rgba[i + 3] = 255;
      }
      context.putImageData(new ImageData(rgba, width, height), 0, 0);
      if (videoSender.track !== videoTrack) await videoSender.replaceTrack(videoTrack);
      videoActive = true;
      videoTrack.requestFrame();
      send("video-painted", { ...(input.sourceId ? { sourceId: input.sourceId, sequence: input.sequence } : {}) });
    } catch { send("ended", {}); }
  } else if (input.kind === "android-unit") {
    try {
      if (!androidDecoder) {
        if (typeof VideoDecoder === "undefined" || typeof EncodedVideoChunk === "undefined") throw new Error("unsupported decoder");
        androidSource = input.sourceId;
        androidDecoder = createAndroidDecoder({ sourceId: input.sourceId, sessionId, width: input.width, height: input.height }, {
          createDecoder: (callbacks) => new VideoDecoder(callbacks),
          createChunk: (chunk) => new EncodedVideoChunk(chunk),
          paint: async (frame, current) => {
            if (!current()) return;
            const scale = Math.min(1, 1920 / frame.displayWidth, 1920 / frame.displayHeight,
              Math.sqrt((1920 * 1080) / (frame.displayWidth * frame.displayHeight)));
            const paintWidth = Math.max(1, Math.floor(frame.displayWidth * scale));
            const paintHeight = Math.max(1, Math.floor(frame.displayHeight * scale));
            if (canvas.width !== paintWidth || canvas.height !== paintHeight) {
              canvas.width = paintWidth; canvas.height = paintHeight;
            }
            if (!current()) return;
            context.drawImage(frame, 0, 0, paintWidth, paintHeight);
            if (!current()) return;
            if (videoSender.track !== videoTrack) await videoSender.replaceTrack(videoTrack);
            if (!current()) return;
            videoActive = true;
            videoTrack.requestFrame();
          },
          failed: () => send("ended", {}),
        });
      }
      const accepted = await androidDecoder.submit(input);
      if (!accepted) { send("ended", {}); return; }
      // A pre-keyframe delta is consumed without a paint; acknowledging it by
      // sequence keeps the host paced while the PNG preview stays visible.
      send("video-painted", { sourceId: androidSource, sequence: input.sequence });
    } catch { send("ended", {}); }
  } else if (input.kind === "video-stop") {
    videoActive = false;
    await videoSender.replaceTrack(null);
    context.clearRect(0, 0, canvas.width, canvas.height);
  } else if (input.kind === "channel-ready") {
    const record = channels.get(input.channelId);
    if (!record) return;
    record.ready = true;
    for (const data of record.queued.splice(0)) send("channel-message", { channelId: input.channelId, data });
    record.queuedBytes = 0;
  } else if (input.kind === "channel-send") {
    const record = channels.get(input.channelId);
    if (!record || record.channel.readyState !== "open" || record.channel.bufferedAmount > 1048576) {
      record?.channel.close(); return;
    }
    const data = validBytes(input.data);
    if (data === null) { record.channel.close(); return; }
    record.channel.send(data);
  } else if (input.kind === "channel-close") {
    channels.get(input.channelId)?.channel.close();
  } else if (input.kind === "signal") {
    try {
      const signal = input.signal;
      if (signal.kind === "answer") {
        await pc.setRemoteDescription({ type: "answer", sdp: signal.sdp });
        remoteReady = true;
        for (const candidate of remoteCandidates.splice(0)) await pc.addIceCandidate(candidate);
      } else if (signal.kind === "candidate") {
        if (remoteReady) await pc.addIceCandidate(signal);
        else if (remoteCandidates.length < 32) remoteCandidates.push(signal);
      }
    } catch { send("ended", {}); }
  }
  });
});
window.addEventListener("beforeunload", () => { androidDecoder?.close(); clearInterval(videoHeartbeat); videoTrack.stop(); try { pc.close(); } catch {} });
(async () => {
  try {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    send("signal", { signal: { kind: "offer", sdp: pc.localDescription.sdp } });
    offerSent = true;
    for (const signal of earlyCandidates.splice(0)) send("signal", { signal });
  } catch { send("ended", {}); }
})();
</script>`;
}

/** One hidden Chromium peer per authenticated daemon RTC session. */
export class DesktopPreviewRtcEngine {
  private readonly peers = new Map<string, Peer>();
  private readonly nativeSources = new Map<string, string>();
  private closed = false;

  async open(
    input: PreviewRtcEngineOpen,
    onSignal: (signal: PreviewRtcSignal) => void,
    onEnded: () => void,
  ): Promise<boolean> {
    if (this.closed || this.peers.size >= 16 || this.peers.has(input.sessionId)) return false;
    const window = new BrowserWindow({
      show: false,
      width: 1,
      height: 1,
      webPreferences: {
        nodeIntegration: true,
        contextIsolation: false,
        backgroundThrottling: false,
        partition: `amble-preview-rtc-${randomUUID()}`,
      },
    });
    const controller = new AbortController();
    const channels = new Map<number, RtcLocalPreviewChannel>();
    const pagePath = join(
      app.getPath("temp"),
      `amble-preview-rtc-${process.pid}-${randomUUID()}.html`,
    );
    writeFileSync(pagePath, rtcPeerPageHtml(input.sessionId, input.iceServers), "utf8");
    let disposed = false;
    const peer: Peer = {
      transport: input.transport,
      window,
      channels,
      controller,
      cleanup: () => cleanup(),
      ...(input.nativeBinding ? { nativeBinding: input.nativeBinding } : {}),
    };
    const cleanup = () => {
      if (disposed) return;
      disposed = true;
      peer.video?.dispose();
      if (peer.nativeVideo) this.closeNativeVideo(peer.nativeVideo.sourceId);
      this.peers.delete(input.sessionId);
      ipcMain.removeListener("lyre:preview-rtc:event", onEvent);
      controller.abort();
      for (const channel of channels.values()) channel.close();
      channels.clear();
      try {
        unlinkSync(pagePath);
      } catch {
        /* already removed */
      }
      if (!window.isDestroyed()) window.destroy();
      onEnded();
    };
    const command = (message: Record<string, unknown>) => {
      if (!window.isDestroyed())
        window.webContents.send("lyre:preview-rtc:command", {
          sessionId: input.sessionId,
          ...message,
        });
    };
    const acceptSignal = (data: Record<string, unknown>) => {
      const signal = StreamSignalSchema.safeParse(data.signal);
      if (
        !signal.success ||
        signal.data.kind === "answer" ||
        !isPreviewRtcSignalAllowed(signal.data, input.transport)
      ) {
        cleanup();
        return;
      }
      onSignal(signal.data);
    };
    const acknowledgeVideo = (data: Record<string, unknown>) => {
      peer.video?.acknowledge();
      const native = peer.nativeVideo;
      if (
        native?.pending &&
        data.sourceId === native.sourceId &&
        data.sequence === native.pending.sequence
      ) {
        clearTimeout(native.pending.timer);
        native.pending.resolve(true);
        native.pending = undefined;
      }
    };
    const sendChannelMessage = (channelId: number, payload: unknown) => {
      const bytes = rtcChannelPayload(payload);
      if (
        bytes === null ||
        (typeof bytes === "string" ? Buffer.byteLength(bytes) : bytes.byteLength) > 65536
      ) {
        command({ kind: "channel-close", channelId });
        return;
      }
      void channels
        .get(channelId)
        ?.send(bytes)
        .catch(() => command({ kind: "channel-close", channelId }));
    };
    const onEvent = (event: Electron.IpcMainEvent, value: unknown) => {
      if (event.sender !== window.webContents || !value || typeof value !== "object") return;
      const data = value as Record<string, unknown>;
      if (data.sessionId !== input.sessionId) return;
      if (data.kind === "signal") {
        acceptSignal(data);
        return;
      }
      if (data.kind === "video-painted") {
        acknowledgeVideo(data);
        return;
      }
      if (data.kind === "ended") {
        cleanup();
        return;
      }
      const channelId = data.channelId;
      if (
        !Number.isInteger(channelId) ||
        typeof channelId !== "number" ||
        channelId < 1 ||
        channelId > 1_000_000
      )
        return;
      if (data.kind === "channel-open") {
        log.info("[PreviewRtc] data channel reached Electron");
        if (channels.has(channelId) || channels.size >= 64) {
          command({ kind: "channel-close", channelId });
          return;
        }
        void openRtcLocalPreviewChannel({ ...input, signal: controller.signal })
          .then((channel) => {
            if (disposed) {
              channel.close();
              return undefined;
            }
            log.info("[PreviewRtc] data channel bound to local daemon IPC");
            channels.set(channelId, channel);
            channel.onMessage((message) =>
              command({ kind: "channel-send", channelId, data: message }),
            );
            channel.onClose(() => {
              channels.delete(channelId);
              command({ kind: "channel-close", channelId });
            });
            command({ kind: "channel-ready", channelId });
            return undefined;
          })
          .catch(() => {
            log.warn("[PreviewRtc] local daemon IPC bind failed");
            command({ kind: "channel-close", channelId });
          });
        return;
      }
      if (data.kind === "channel-close") {
        channels.get(channelId)?.close();
        channels.delete(channelId);
        return;
      }
      if (data.kind === "channel-message") {
        sendChannelMessage(channelId, data.data);
      }
    };
    window.webContents.on("will-navigate", (event) => event.preventDefault());
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.once("closed", cleanup);
    ipcMain.on("lyre:preview-rtc:event", onEvent);
    this.peers.set(input.sessionId, peer);
    try {
      await window.loadFile(pagePath);
      log.info("[PreviewRtc] peer loadFile completed", { ready: !disposed });
      return !disposed;
    } catch {
      log.warn("[PreviewRtc] peer loadFile failed");
      cleanup();
      return false;
    }
  }

  /** Called only after the daemon admits the exact lease/session binding. */
  bindVideo(sessionId: string, source: RenderedBrowser): boolean {
    const peer = this.peers.get(sessionId);
    if (!peer || peer.nativeBinding || peer.controller.signal.aborted || peer.window.isDestroyed())
      return false;
    if (peer.video) return peer.video.source === source;
    let disposed = false;
    let pending = false;
    let latest: RenderedBrowserVideoFrame | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const send = (frame: RenderedBrowserVideoFrame) => {
      if (disposed || peer.window.isDestroyed()) return;
      if (pending) {
        latest = frame;
        return;
      }
      pending = true;
      peer.window.webContents.send("lyre:preview-rtc:command", {
        sessionId,
        kind: "video-frame",
        ...frame,
      });
      // A wedged encoder/renderer must not accumulate raw frame IPC messages.
      timeout = setTimeout(() => peer.cleanup(), 5000);
    };
    const off = source.frames(send);
    peer.video = {
      source,
      dispose() {
        disposed = true;
        clearTimeout(timeout);
        latest = undefined;
        off();
      },
      acknowledge() {
        clearTimeout(timeout);
        pending = false;
        const frame = latest;
        latest = undefined;
        if (frame) send(frame);
      },
    };
    return true;
  }

  unbindVideo(source: RenderedBrowser): void {
    for (const [sessionId, peer] of this.peers) {
      if (peer.video?.source !== source) continue;
      peer.video.dispose();
      peer.video = undefined;
      if (!peer.window.isDestroyed())
        peer.window.webContents.send("lyre:preview-rtc:command", {
          sessionId,
          kind: "video-stop",
        });
    }
  }

  /** Opaque source IDs enter only through the trusted daemon's native admission. */
  bindNativeVideo(input: {
    sourceId: string;
    sessionId: string;
    width: number;
    height: number;
  }): boolean {
    const peer = this.peers.get(input.sessionId);
    if (
      !peer?.nativeBinding ||
      peer.video ||
      peer.controller.signal.aborted ||
      peer.window.isDestroyed()
    )
      return false;
    if (
      !Number.isInteger(input.width) ||
      !Number.isInteger(input.height) ||
      input.width < 1 ||
      input.height < 1 ||
      input.width > 7680 ||
      input.height > 4320 ||
      input.width * input.height > 4_000_000
    )
      return false;
    if (peer.nativeVideo)
      return (
        peer.nativeVideo.sourceId === input.sourceId &&
        peer.nativeVideo.width === input.width &&
        peer.nativeVideo.height === input.height
      );
    if (this.nativeSources.has(input.sourceId)) return false;
    peer.nativeVideo = {
      sourceId: input.sourceId,
      width: input.width,
      height: input.height,
      sequence: -1,
    };
    this.nativeSources.set(input.sourceId, input.sessionId);
    return true;
  }

  private validNativePng(png: Buffer, source: NativeVideoSource): boolean {
    return !(
      png.length < 33 ||
      png.length > NATIVE_PREVIEW_MAX_FRAME_BYTES ||
      !png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
      png.readUInt32BE(8) !== 13 ||
      png.toString("ascii", 12, 16) !== "IHDR" ||
      png.readUInt32BE(16) !== source.width ||
      png.readUInt32BE(20) !== source.height
    );
  }

  async nativeVideoFrame(input: {
    sourceId: string;
    sequence: number;
    width: number;
    height: number;
    pngBase64: string;
  }): Promise<boolean> {
    const sessionId = this.nativeSources.get(input.sourceId);
    const peer = sessionId ? this.peers.get(sessionId) : undefined;
    const source = peer?.nativeVideo;
    if (
      !peer ||
      !source ||
      source.mode === "h264" ||
      source.pending ||
      peer.controller.signal.aborted ||
      peer.window.isDestroyed() ||
      !Number.isSafeInteger(input.sequence) ||
      input.sequence <= source.sequence ||
      input.width !== source.width ||
      input.height !== source.height ||
      input.pngBase64.length > Math.ceil(NATIVE_PREVIEW_MAX_FRAME_BYTES / 3) * 4
    )
      return false;
    const png = Buffer.from(input.pngBase64, "base64");
    if (!this.validNativePng(png, source)) return false;
    const image = nativeImage.createFromBuffer(png);
    if (image.isEmpty()) return false;
    const size = image.getSize(1);
    if (size.width !== source.width || size.height !== source.height) return false;
    const scale = Math.min(
      1,
      1920 / size.width,
      1920 / size.height,
      Math.sqrt((1920 * 1080) / (size.width * size.height)),
    );
    const scaled =
      scale < 1
        ? image.resize({
            width: Math.max(1, Math.floor(size.width * scale)),
            height: Math.max(1, Math.floor(size.height * scale)),
          })
        : image;
    const { width, height } = scaled.getSize(1);
    const pixels = new Uint8Array(scaled.toBitmap({ scaleFactor: 1 }));
    if (pixels.byteLength !== width * height * 4) return false;
    source.sequence = input.sequence;
    source.mode = "png";
    return this.sendNativeVideoCommand(peer, source, input.sequence, {
      sessionId,
      kind: "video-frame",
      sourceId: source.sourceId,
      sequence: input.sequence,
      width,
      height,
      pixels,
    });
  }

  private validNativeUnitMetadata(
    input: Parameters<DesktopPreviewRtcEngine["nativeVideoUnit"]>[0],
    source: NativeVideoSource,
  ): boolean {
    return !(
      !Number.isSafeInteger(input.sequence) ||
      input.sequence <= source.sequence ||
      !/^avc1\.[0-9a-f]{6}$/iu.test(input.codec) ||
      input.format !== "annex-b" ||
      input.timestampOrigin !== "host-arrival" ||
      !Number.isSafeInteger(input.timestampUs) ||
      input.timestampUs < 0 ||
      !Number.isSafeInteger(input.configurationGeneration) ||
      input.configurationGeneration < 1 ||
      input.bytesBase64.length > Math.ceil((4 * 1024 * 1024) / 3) * 4
    );
  }

  async nativeVideoUnit(input: {
    sourceId: string;
    sessionId: string;
    sequence: number;
    width: number;
    height: number;
    codec: string;
    format: "annex-b";
    bytesBase64: string;
    keyframe: boolean;
    timestampUs: number;
    timestampOrigin: "host-arrival";
    discontinuity: boolean;
    configurationGeneration: number;
  }): Promise<boolean> {
    const sessionId = this.nativeSources.get(input.sourceId);
    const peer = sessionId ? this.peers.get(sessionId) : undefined;
    const source = peer?.nativeVideo;
    if (
      !peer ||
      !source ||
      sessionId !== input.sessionId ||
      source.mode === "png" ||
      source.pending ||
      peer.controller.signal.aborted ||
      peer.window.isDestroyed() ||
      input.width !== source.width ||
      input.height !== source.height ||
      !this.validNativeUnitMetadata(input, source)
    )
      return false;
    const bytes = Buffer.from(input.bytesBase64, "base64");
    if (
      bytes.length < 5 ||
      bytes.length > 4 * 1024 * 1024 ||
      !(bytes[0] === 0 && bytes[1] === 0 && (bytes[2] === 1 || (bytes[2] === 0 && bytes[3] === 1)))
    )
      return false;
    source.sequence = input.sequence;
    source.mode = "h264";
    return this.sendNativeVideoCommand(peer, source, input.sequence, {
      ...input,
      sessionId,
      kind: "android-unit",
      bytes: new Uint8Array(bytes),
      bytesBase64: undefined,
    });
  }

  private sendNativeVideoCommand(
    peer: Peer,
    source: NativeVideoSource,
    sequence: number,
    command: Record<string, unknown>,
  ): Promise<boolean> {
    let finish!: (ok: boolean) => void;
    const painted = new Promise<boolean>((resolve) => {
      finish = resolve;
    });
    let settled = false;
    const settle = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (source.pending?.sequence === sequence) source.pending = undefined;
      finish(ok);
    };
    const timer = setTimeout(() => {
      if (source.pending?.sequence === sequence) settle(false);
    }, 5000);
    source.pending = { sequence, resolve: settle, timer };
    try {
      peer.window.webContents.send("lyre:preview-rtc:command", command);
    } catch {
      settle(false);
    }
    return painted;
  }

  closeNativeVideo(sourceId: string): void {
    const sessionId = this.nativeSources.get(sourceId);
    const peer = sessionId ? this.peers.get(sessionId) : undefined;
    this.nativeSources.delete(sourceId);
    if (!peer?.nativeVideo || peer.nativeVideo.sourceId !== sourceId) return;
    clearTimeout(peer.nativeVideo.pending?.timer);
    peer.nativeVideo.pending?.resolve(false);
    peer.nativeVideo = undefined;
    if (!peer.window.isDestroyed())
      peer.window.webContents.send("lyre:preview-rtc:command", { sessionId, kind: "video-stop" });
  }

  signal(sessionId: string, signal: PreviewRtcSignal): boolean {
    const peer = this.peers.get(sessionId);
    if (!peer || signal.kind === "offer" || !isPreviewRtcSignalAllowed(signal, peer.transport))
      return false;
    peer.window.webContents.send("lyre:preview-rtc:command", { sessionId, kind: "signal", signal });
    return true;
  }

  stop(sessionId: string): void {
    this.peers.get(sessionId)?.cleanup();
  }

  close(): void {
    this.closed = true;
    this.stopAll();
  }

  stopAll(): void {
    for (const id of this.peers.keys()) this.stop(id);
  }
}
