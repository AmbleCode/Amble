import { fromAmbleWire } from "@getpaseo/protocol/amble-wire-names";
import { app, BrowserWindow, desktopCapturer, ipcMain, screen } from "electron";
import log from "electron-log/main";
import { randomUUID } from "node:crypto";
import { unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  DIRECT_INPUT_CHANNEL,
  DIRECT_INPUT_MAX_MESSAGE_LENGTH,
  StreamInputEventSchema,
  type StreamInputEvent,
  StreamSignalSchema,
  StreamBitrateKbpsSchema,
  StreamBitrateResultSchema,
  type StreamBitrateResult,
  type StreamIceServer,
  type StreamSignal,
} from "@getpaseo/protocol/remote-desktop";
import {
  isElevatedMessageText,
  parseElevatedViewerMessage,
  type ElevatedViewerMessage,
} from "@getpaseo/protocol/desktop-elevated-channel";
import {
  isGamepadMessageText,
  parseGamepadViewerMessage,
  type GamepadViewerMessage,
} from "@getpaseo/protocol/desktop-gamepad-channel";
import type {
  CaptureWindowChannel,
  CaptureWindowFactory,
  CaptureWindowHandle,
  CaptureWindowLimits,
  PortalCaptureFrames,
} from "./capture-window.js";
import { createSystemAudioCapture, type SystemAudioCapture } from "./system-audio.js";
import { SYSTEM_AUDIO_WORKLET } from "./system-audio-worklet.js";
import { captureBitrateScript } from "./capture-bitrate.js";
import { hostStatsScript } from "./host-stats-script.js";
import {
  desktopCursorOverlay,
  readWindowsCursorImage,
  windowsNeedsCursorOverlay,
  type WindowsCursorImage,
} from "./windows-cursor.js";
import {
  openWindowsSecureDesktop,
  type WindowsSecureDesktopSession,
  type SecureDesktopSelection,
} from "./windows-secure-desktop/index.js";

/**
 * Electron capture window (owner-approved pipeline: `desktopCapturer` +
 * Chromium WebRTC). A hidden window runs `getUserMedia` against the selected
 * host source and negotiates `RTCPeerConnection` with the viewer; the main
 * process supplies the media source and owns the window lifecycle.
 *
 * The capture page is a local document we author; it auto-starts capture on
 * load and reports ready/failed/ended over IPC. No remote content ever loads
 * in this window.
 */

const CAPTURE_CHANNELS: readonly CaptureWindowChannel[] = [
  "capture.ready",
  "capture.failed",
  "capture.ended",
];
const CAPTURE_DIAGNOSTIC_STAGES = new Set([
  "display-request",
  "display-acquired",
  "offer-sent",
  "answer-applied",
  "ice-connected",
  "ice-disconnected",
  "ice-failed",
  "peer-state",
  "track-ended",
  "start-failed",
  "answer-failed",
  "candidate-failed",
  "outbound-sample",
  "portal-frame-request",
  "audio-ready",
  "audio-unavailable",
  "input-channel-open",
]);

/** Far above what a person produces; a faster peer is dropped, not queued. */
const MAX_DIRECT_INPUT_PER_SECOND = 1_000;

/** One bounded, schema-checked event from the direct channel, or null. */
export function directInputEvent(value: unknown): StreamInputEvent | null {
  if (typeof value !== "string" || value.length > DIRECT_INPUT_MAX_MESSAGE_LENGTH) return null;
  try {
    const parsed = StreamInputEventSchema.safeParse(fromAmbleWire(JSON.parse(value)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Peer connection states the capture page may report. This is the whole
 * allowlist: anything else is dropped rather than forwarded, so no renderer can
 * put an arbitrary string into host state.
 */
export const CAPTURE_PEER_STATES = [
  "connecting",
  "connected",
  "disconnected",
  "failed",
  "closed",
] as const;

export type CapturePeerState = (typeof CAPTURE_PEER_STATES)[number];

export function capturePeerState(value: unknown): CapturePeerState | null {
  if (typeof value !== "string") return null;
  return (CAPTURE_PEER_STATES as readonly string[]).includes(value)
    ? (value as CapturePeerState)
    : null;
}

/**
 * The optional peer-state seam the pipeline subscribes to so it can release
 * held input while the transport is down. Declared here as an intersection
 * rather than on `CaptureWindowHandle` so this owner does not edit the shared
 * interface; the pipeline owner adds the same member.
 */
export type ElectronCaptureWindowHandle = CaptureWindowHandle & {
  onPeerState?(listener: (state: CapturePeerState) => void): () => void;
};

/** Re-resolve screen capture by verified OS display identity: Electron's source index can reorder. */
export function selectCaptureMediaSource<T extends { id: string; display_id?: string }>(
  sources: readonly T[],
  rawSourceId: string,
  displayId?: string,
  singleDisplayViewId?: string,
): T | null {
  if (displayId !== undefined) {
    if (!rawSourceId.startsWith("screen:")) return null;
    const matches = sources.filter(
      (source) => source.id.startsWith("screen:") && source.display_id === displayId,
    );
    if (matches.length === 1) return matches[0]!;
    // macOS may omit/change display_id on its secure screen. Only a view-only
    // or host-consented locked-desktop session bound to the sole current OS
    // display may use its sole screen source.
    // Never guess among multiple displays or capture sources.
    if (matches.length === 0 && singleDisplayViewId === displayId) {
      const screens = sources.filter((source) => source.id.startsWith("screen:"));
      if (screens.length === 1) return screens[0]!;
    }
    return null;
  }
  if (rawSourceId.startsWith("screen:")) {
    const screens = sources.filter((source) => source.id.startsWith("screen:"));
    return screens.length === 1 && screens[0]!.id === rawSourceId ? screens[0]! : null;
  }
  return sources.find((source) => source.id === rawSourceId) ?? null;
}

export function canCaptureSystemAudio(platform: string, rawSourceId: string | null): boolean {
  return platform === "win32" && rawSourceId?.startsWith("screen:") === true;
}

export function macAudioDisplayId(
  platform: string,
  portal: boolean,
  rawSourceId: string | null,
  displayId?: string,
): string | null {
  return platform === "darwin" &&
    !portal &&
    rawSourceId?.startsWith("screen:") &&
    displayId &&
    /^\d{1,10}$/.test(displayId)
    ? displayId
    : null;
}

function captureDiagnosticChoices(fields: Record<string, unknown>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [name, allowed] of [
    ["codec", ["H264", "VP8", "VP9", "AV1"]],
    ["encoderImplementation", ["external", "libvpx", "libaom", "openh264", "unknown"]],
    ["qualityLimitationReason", ["none", "cpu", "bandwidth", "other"]],
  ] as const) {
    const metric = fields[name];
    if (typeof metric === "string" && (allowed as readonly string[]).includes(metric))
      result[name] = metric;
  }
  return result;
}

/** The capture page is local, but still never forward its raw errors into logs. */
export function captureDiagnostic(
  value: unknown,
): Record<string, string | number | boolean> | null {
  const raw = typeof value === "string" ? { stage: value } : value;
  if (!raw || typeof raw !== "object" || !("stage" in raw)) return null;
  const stage = raw.stage;
  if (typeof stage !== "string" || !CAPTURE_DIAGNOSTIC_STAGES.has(stage)) return null;
  const fields = raw as Record<string, unknown>;
  const result: Record<string, string | number | boolean> = {
    stage,
    ...captureDiagnosticChoices(fields),
  };
  for (const name of ["peerState", "encoder"] as const) {
    const metric = fields[name];
    if (name === "peerState") {
      const state = capturePeerState(metric);
      if (state) result[name] = state;
      continue;
    }
    if (metric === "hardware" || metric === "software") result[name] = metric;
  }
  for (const [name, max] of [
    ["width", 16_384],
    ["height", 16_384],
    ["framesEncoded", 1_000_000_000],
    ["framesPerSecond", 240],
    ["encodeMs", 60_000],
  ] as const) {
    const metric = fields[name];
    if (typeof metric === "number" && Number.isFinite(metric) && metric >= 0 && metric <= max)
      result[name] = metric;
  }
  for (const name of ["muted", "live", "powerEfficientEncoder"] as const) {
    const metric = fields[name];
    if (typeof metric === "boolean") result[name] = metric;
  }
  return result;
}

interface PendingCaptureBitrate {
  requestId: string;
  maxBitrateKbps: number | null;
  promise: Promise<StreamBitrateResult>;
  settle(result: StreamBitrateResult): void;
}

/** Completion, cancellation and dispatch errors share one exact request and timer. */
function createPendingCaptureBitrate(
  requestId: string,
  maxBitrateKbps: number | null,
  onSettled: () => void,
): PendingCaptureBitrate {
  let complete!: (result: StreamBitrateResult) => void;
  const promise = new Promise<StreamBitrateResult>((resolve) => {
    complete = resolve;
  });
  let settled = false;
  const settle = (result: StreamBitrateResult) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    onSettled();
    complete(result);
  };
  const timer = setTimeout(
    () => settle({ status: "denied", code: "STREAM_UNAVAILABLE", reason: "unknown" }),
    5_000,
  );
  timer.unref?.();
  return { requestId, maxBitrateKbps, promise, settle };
}

export function capturePageHtml(
  limits: CaptureWindowLimits,
  iceServers: readonly StreamIceServer[],
  portal = false,
  systemAudio = false,
  loopbackAudio = false,
  cursorOverlay = false,
  ownerCapture = false,
  cursorImage: WindowsCursorImage | null = null,
  liveBitrateUpdate = false,
  directInput = false,
): string {
  const motion = limits.videoPreference === "motion";
  const automaticFrameRate = motion ? 60 : 30;
  const video = {
    // Preserve the source's physical pixels, including HiDPI app windows. An
    // explicit resolution cap opts into the browser's aspect-preserving scale.
    resizeMode:
      limits.maxWidth === undefined && limits.maxHeight === undefined ? "none" : "crop-and-scale",
    // Electron otherwise defaults app-window capture to 720p even with
    // resizeMode "none". Ideals request all available pixels without upscaling
    // a smaller source; explicit caps still bound the delivered dimensions.
    width:
      limits.maxWidth !== undefined
        ? { ideal: limits.maxWidth, max: limits.maxWidth }
        : { ideal: 7680 },
    height:
      limits.maxHeight !== undefined
        ? { ideal: limits.maxHeight, max: limits.maxHeight }
        : { ideal: 4320 },
    frameRate:
      limits.maxFrameRate !== undefined
        ? { ideal: limits.maxFrameRate, max: limits.maxFrameRate }
        : { ideal: automaticFrameRate, max: automaticFrameRate },
  };
  const videoConstraint = Object.keys(video).length > 0 ? video : true;
  const maxBitrate = limits.maxBitrateKbps !== undefined ? limits.maxBitrateKbps * 1000 : null;
  return `<!doctype html><html><body><script>
const { ipcRenderer } = require("electron");
let maxBitrate = ${JSON.stringify(maxBitrate)};
const liveBitrateUpdate = ${JSON.stringify(liveBitrateUpdate)};
const directInput = ${JSON.stringify(directInput)};
const motion = ${JSON.stringify(motion)};
const iceServers = ${JSON.stringify(iceServers).replace(/</g, "\\u003c")};
const limitConstraint = ${JSON.stringify(videoConstraint)};
const portalCapture = ${JSON.stringify(portal)};
const systemAudio = ${JSON.stringify(systemAudio)};
const loopbackAudio = ${JSON.stringify(loopbackAudio)};
const cursorOverlay = ${JSON.stringify(cursorOverlay)};
const cursorImage = ${JSON.stringify(cursorImage).replace(/</g, "\\u003c")};
const ownerCapture = ${JSON.stringify(ownerCapture)};
const audioWorklet = ${JSON.stringify(SYSTEM_AUDIO_WORKLET).replace(/</g, "\\u003c")};
let audioContext = null;
let audioStream = null;
let pc = null;
let videoSender = null;
let routeCheckStarted = false;
let routeTimer = null;
let outboundTimer = null;
let captureDisposed = false;
let previousEncoded = null;
let cursorVideo = null;
let cursorFrame = null;
let cursorSource = null;
let cursorOutput = null;
let repaintCursor = null;
let cursorPaintTimer = null;
let cursorRefreshTimer = null;
let cursorLastPaintTime = -Infinity;
let nativeCursor = null;
let cursorReader = null;
let cursorWriter = null;
let cursorLastFrame = null;
let remoteCursor = { visible: false };
let ownerSecure = false;
let ownerCanvas = null;
let ownerStream = null;
let ownerNormalStream = null;
let ownerDisplayTrack = null;
let ownerSwitch = Promise.resolve();
const ownerWaiters = new Set();
const ownerTimers = new Set();
function ownerFrames() {
  if (ownerStream) return Promise.resolve(ownerStream);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ownerTimers.delete(timer); ownerWaiters.delete(ready);
      reject(new Error("owner-frame-timeout"));
    }, 5000);
    ownerTimers.add(timer);
    const ready = () => { clearTimeout(timer); ownerTimers.delete(timer); resolve(ownerStream); };
    ownerWaiters.add(ready);
  });
}
function ownerTrackEnded(track) {
  if (!ownerCapture) { ipcRenderer.send("lyre:capture.ended"); return; }
  if (track !== ownerDisplayTrack && !ownerNormalStream?.getVideoTracks().includes(track)) return;
  const timer = setTimeout(() => {
    ownerTimers.delete(timer);
    if (!captureDisposed && !ownerSecure) ipcRenderer.send("lyre:capture.ended");
  }, 1000);
  ownerTimers.add(timer);
}
function switchOwnerVideo() {
  ownerSwitch = ownerSwitch.then(async () => {
    if (captureDisposed || !videoSender || !ownerCapture) return;
    if (ownerSecure) {
      const stream = await ownerFrames();
      if (!captureDisposed && ownerSecure) await videoSender.replaceTrack(stream.getVideoTracks()[0]);
      return;
    }
    let track = ownerNormalStream?.getVideoTracks()[0];
    if (!track || track.readyState === "ended") {
      const restored = await navigator.mediaDevices.getDisplayMedia({ video: limitConstraint, audio: false });
      if (captureDisposed || ownerSecure) { restored.getTracks().forEach((item) => item.stop()); return; }
      ownerDisplayTrack = restored.getVideoTracks()[0];
      const restoredTrack = ownerDisplayTrack;
      restoredTrack.addEventListener("ended", () => ownerTrackEnded(restoredTrack));
      ownerNormalStream = await withRemoteCursor(restored);
      track = ownerNormalStream.getVideoTracks()[0];
    }
    if (!captureDisposed && !ownerSecure && track) await videoSender.replaceTrack(track);
  }).catch(() => { if (!captureDisposed) ipcRenderer.send("lyre:capture.ended"); });
}
if (ownerCapture) ipcRenderer.on("lyre:owner-desktop.frame", (_event, packet) => {
  if (captureDisposed) return;
  const changed = ownerSecure !== packet.secure;
  ownerSecure = packet.secure === true;
  if (ownerSecure && packet.rgba) {
    if (!ownerCanvas) ownerCanvas = document.createElement("canvas");
    if (ownerCanvas.width !== packet.width || ownerCanvas.height !== packet.height) {
      ownerCanvas.width = packet.width; ownerCanvas.height = packet.height;
    }
    const context = ownerCanvas.getContext("2d", { alpha: false });
    if (!context) { ipcRenderer.send("lyre:capture.ended"); return; }
    context.putImageData(new ImageData(new Uint8ClampedArray(packet.rgba), packet.width, packet.height), 0, 0);
    if (!ownerStream) ownerStream = ownerCanvas.captureStream(limitConstraint.frameRate?.max ?? 30);
    ipcRenderer.send("lyre:owner-desktop.ack", packet.sequence);
    for (const ready of ownerWaiters) ready();
    ownerWaiters.clear();
  }
  if (changed || (ownerSecure && videoSender?.track !== ownerStream?.getVideoTracks()[0])) switchOwnerVideo();
});
ipcRenderer.on("lyre:capture.cursor", (_event, value) => {
  const valid = value && typeof value === "object" && value.visible === true &&
      [value.x, value.y, value.screenWidth].every(Number.isFinite) &&
      value.x >= 0 && value.x < 1 && value.y >= 0 && value.y < 1 &&
      value.screenWidth > 0 && value.screenWidth <= 65536;
  const next = valid ? value : { visible: false };
  const changed = next.visible !== remoteCursor.visible || next.x !== remoteCursor.x ||
    next.y !== remoteCursor.y || next.screenWidth !== remoteCursor.screenWidth;
  remoteCursor = next;
  if (changed && repaintCursor) repaintCursor();
});
function drawRemoteCursor(context, width, height) {
  if (!remoteCursor.visible) return;
  context.save();
  context.translate(remoteCursor.x * width, remoteCursor.y * height);
  const scale = width / remoteCursor.screenWidth;
  context.scale(scale, scale);
  if (nativeCursor) {
    context.drawImage(nativeCursor, -cursorImage.hotspotX, -cursorImage.hotspotY);
    context.restore();
    return;
  }
  context.beginPath(); context.moveTo(0, 0); context.lineTo(0, 24);
  context.lineTo(6, 18); context.lineTo(11, 28); context.lineTo(16, 25);
  context.lineTo(11, 16); context.lineTo(20, 16); context.closePath();
  context.fillStyle = "white"; context.strokeStyle = "black"; context.lineWidth = 1.5;
  context.fill(); context.stroke(); context.restore();
}
async function withCursorFrames(stream) {
  cursorSource = stream;
  const sourceTrack = stream.getVideoTracks()[0];
  const processor = new MediaStreamTrackProcessor({ track: sourceTrack, maxBufferSize: 1 });
  const generator = new MediaStreamTrackGenerator({ kind: "video" });
  generator.contentHint = sourceTrack.contentHint;
  cursorOutput = new MediaStream([generator, ...(stream.getAudioTracks?.() || [])]);
  cursorReader = processor.readable.getReader();
  cursorWriter = generator.writable.getWriter();
  const first = await cursorReader.read();
  if (captureDisposed || first.done) {
    first.value?.close();
    throw new Error("cursor-video-unavailable");
  }
  cursorLastFrame = first.value;
  const canvas = typeof OffscreenCanvas === "function"
    ? new OffscreenCanvas(first.value.displayWidth, first.value.displayHeight)
    : document.createElement("canvas");
  const context = canvas.getContext("2d", { alpha: false, desynchronized: true });
  if (!context) throw new Error("cursor-canvas-unavailable");
  let frameReadTime = performance.now();
  let lastTimestamp = -1;
  let writing = false;
  let pending = false;
  const paint = async () => {
    if (captureDisposed) return;
    if (writing) { pending = true; return; }
    writing = true;
    try {
      do {
        pending = false;
        if (captureDisposed || !cursorLastFrame) return;
        if (canvas.width !== cursorLastFrame.displayWidth || canvas.height !== cursorLastFrame.displayHeight) {
          canvas.width = cursorLastFrame.displayWidth; canvas.height = cursorLastFrame.displayHeight;
        }
        context.drawImage(cursorLastFrame, 0, 0);
        drawRemoteCursor(context, canvas.width, canvas.height);
        const timestamp = Math.max(lastTimestamp + 1,
          cursorLastFrame.timestamp + Math.round((performance.now() - frameReadTime) * 1000));
        lastTimestamp = timestamp;
        const output = new VideoFrame(canvas, { timestamp });
        cursorLastPaintTime = performance.now();
        try { await cursorWriter.write(output); } finally { output.close(); }
      } while (pending && !captureDisposed);
    } finally { writing = false; }
  };
  const fail = () => {
    if (!captureDisposed) ipcRenderer.send("lyre:capture.failed", "start-failed");
  };
  repaintCursor = () => { void paint().catch(fail); };
  // Retain the initial source frame until a sender can consume it. Awaiting a
  // generated-track write here can also block startup under backpressure.
  const pump = async () => {
    while (!captureDisposed) {
      const next = await cursorReader.read();
      if (captureDisposed || next.done) { next.value?.close(); return; }
      cursorLastFrame.close(); cursorLastFrame = next.value;
      frameReadTime = performance.now();
      await paint();
    }
  };
  void pump().catch(fail);
  return cursorOutput;
}
async function withRemoteCursor(stream) {
  if (!cursorOverlay) return stream;
  if (cursorImage && !nativeCursor) {
    try {
      const image = new Image();
      image.src = "data:image/png;base64," + cursorImage.png;
      await image.decode();
      nativeCursor = image;
    } catch {} // A native resource probe must not prevent authorized video.
  }
  if (typeof MediaStreamTrackProcessor === "function" && typeof MediaStreamTrackGenerator === "function") {
    return withCursorFrames(stream);
  }
  // Headless Windows capture can omit its cursor. Compose the host's actual
  // pointer into the video, so every viewer (including older clients) sees it.
  cursorSource = stream;
  cursorVideo = document.createElement("video");
  cursorVideo.muted = true;
  cursorVideo.srcObject = stream;
  await cursorVideo.play();
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("cursor-canvas-unavailable");
  canvas.width = cursorVideo.videoWidth;
  canvas.height = cursorVideo.videoHeight;
  if (!canvas.width || !canvas.height) throw new Error("cursor-video-unavailable");
  const composed = canvas.captureStream(0);
  cursorOutput = composed;
  const track = composed.getVideoTracks()[0];
  track.contentHint = stream.getVideoTracks()[0].contentHint;
  // Leave room for video-callback clock jitter. The sender enforces the exact
  // negotiated ceiling; rounding a 60 Hz callback into a second paint delay
  // would otherwise discard healthy source frames.
  const minimumFrameMs = 900 / (limitConstraint.frameRate?.max ?? 30);
  let lastPaint = -Infinity;
  const paint = () => {
    if (captureDisposed) return;
    const wait = minimumFrameMs - (performance.now() - lastPaint);
    if (wait > 0) {
      if (cursorPaintTimer === null) cursorPaintTimer = setTimeout(() => {
        cursorPaintTimer = null;
        paint();
      }, wait);
      return;
    }
    if (cursorPaintTimer !== null) clearTimeout(cursorPaintTimer);
    cursorPaintTimer = null;
    lastPaint = performance.now();
    cursorLastPaintTime = lastPaint;
    if (canvas.width !== cursorVideo.videoWidth || canvas.height !== cursorVideo.videoHeight) {
      canvas.width = cursorVideo.videoWidth; canvas.height = cursorVideo.videoHeight;
    }
    context.drawImage(cursorVideo, 0, 0);
    drawRemoteCursor(context, canvas.width, canvas.height);
    track.requestFrame();
  };
  // Pointer-only updates must progress even when Windows delivers no new pixels.
  repaintCursor = paint;
  const onFrame = () => {
    if (captureDisposed) return;
    paint();
    cursorFrame = cursorVideo.requestVideoFrameCallback(onFrame);
  };
  onFrame();
  for (const audio of stream.getAudioTracks?.() || []) composed.addTrack(audio);
  return composed;
}
function refreshIdleCursor() {
  cursorRefreshTimer = null;
  if (captureDisposed || pc?.connectionState !== "connected" || !repaintCursor) return;
  // Generated tracks cannot forward WebRTC's native-source refresh requests.
  // Replay the retained frame only while idle; moving capture keeps its cadence.
  if (performance.now() - cursorLastPaintTime >= 1000) repaintCursor();
  cursorRefreshTimer = setTimeout(refreshIdleCursor, 1000);
}
${captureBitrateScript()}
${hostStatsScript()}
async function updateRouteBitrate() {
  if (captureDisposed || !pc || pc.connectionState !== "connected" || !videoSender) {
    routeCheckStarted = false;
    return;
  }
  try {
    await applySenderCeiling(null, true);
  } catch {
    routeCheckStarted = false;
    return;
  }
  if (!captureDisposed) routeTimer = setTimeout(updateRouteBitrate, 5000);
}
let offerSent = false;
const earlyCandidates = [];
const remoteCandidates = [];
let remoteDescriptionReady = false;
async function sampleOutbound() {
  if (captureDisposed || !pc || pc.connectionState !== "connected") {
    outboundTimer = null;
    return;
  }
  try {
    const report = await pc.getStats();
    if (captureDisposed) return;
    for (const item of report.values()) {
      if (item.type !== "outbound-rtp" || (item.kind !== "video" && item.mediaType !== "video")) continue;
      const codec = report.get(item.codecId)?.mimeType?.split("/")[1]?.toUpperCase();
      const implementation = item.encoderImplementation;
      const encoderImplementation = implementation === "ExternalEncoder" ? "external"
        : implementation === "libvpx" ? "libvpx"
        : implementation === "libaom" ? "libaom"
        : implementation === "OpenH264" ? "openh264" : "unknown";
      const encoder = classifyEncoderImplementation(implementation, item.powerEfficientEncoder);
      const frames = previousEncoded && previousEncoded.id === item.id
        ? item.framesEncoded - previousEncoded.frames : 0;
      const encodeMs = frames > 0
        ? (item.totalEncodeTime - previousEncoded.time) * 1000 / frames : undefined;
      previousEncoded = { id: item.id, frames: item.framesEncoded, time: item.totalEncodeTime };
      ipcRenderer.send("lyre:capture.diagnostic", {
        stage: "outbound-sample", framesEncoded: item.framesEncoded,
        width: item.frameWidth, height: item.frameHeight,
        framesPerSecond: item.framesPerSecond, codec, encoderImplementation,
        powerEfficientEncoder: item.powerEfficientEncoder,
        qualityLimitationReason: item.qualityLimitationReason, encodeMs, encoder,
      });
      sendHostStats({
        implementation, powerEfficient: item.powerEfficientEncoder, codec, encodeMs,
        fps: item.framesPerSecond, width: item.frameWidth, height: item.frameHeight,
        limited: item.qualityLimitationReason,
      });
      break;
    }
  } catch {}
  if (!captureDisposed) outboundTimer = setTimeout(sampleOutbound, 5000);
}
async function startAudio(stream) {
  if (!systemAudio) return;
  try {
    audioContext = new AudioContext({ sampleRate: 48000 });
    if (audioContext.sampleRate !== 48000) throw new Error("audio-rate-unavailable");
    const url = URL.createObjectURL(new Blob([audioWorklet], { type: "text/javascript" }));
    try { await audioContext.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
    const node = new AudioWorkletNode(audioContext, "amble-system-audio", {
      numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2],
    });
    const destination = audioContext.createMediaStreamDestination();
    destination.channelCount = 2;
    node.connect(destination);
    ipcRenderer.on("lyre:capture.audio", (_event, packet) => {
      if (!packet || !Number.isSafeInteger(packet.sequence) || !packet.pcm ||
          packet.pcm.byteLength < 8 || packet.pcm.byteLength > 38400 || packet.pcm.byteLength % 8) return;
      const bytes = new Uint8Array(packet.pcm);
      const pcm = new Float32Array(bytes.buffer);
      node.port.postMessage(pcm, [pcm.buffer]);
      ipcRenderer.send("lyre:capture.audio-ack", packet.sequence);
    });
    await audioContext.resume();
    if (audioContext.state !== "running" || !(await ipcRenderer.invoke("lyre:capture.audio-start"))) {
      throw new Error("audio-unavailable");
    }
    audioStream = destination.stream;
    for (const track of audioStream.getAudioTracks()) stream.addTrack(track);
    ipcRenderer.send("lyre:capture.diagnostic", "audio-ready");
  } catch {
    ipcRenderer.send("lyre:capture.audio-stop");
    if (audioContext) await audioContext.close().catch(() => {});
    audioContext = null;
    ipcRenderer.send("lyre:capture.diagnostic", "audio-unavailable");
  }
}
function portalStream() {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return reject(new Error("canvas-unavailable"));
    let first = true;
    const timeout = setTimeout(() => reject(new Error("portal-frame-timeout")), 20000);
    ipcRenderer.on("lyre:portal.frame", (_event, payload) => {
      try {
        const { width, height, rgba, sessionId, sequence } = payload;
        if (!Number.isInteger(width) || width < 320 || width > 3840 ||
            !Number.isInteger(height) || height < 200 || height > 2160 ||
            !rgba || rgba.length !== width * height * 4) throw new Error("frame-invalid");
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width; canvas.height = height;
        }
        context.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0);
        ipcRenderer.send("lyre:portal.ack", { sessionId, sequence });
        if (first) {
          first = false;
          clearTimeout(timeout);
          resolve(canvas.captureStream(limitConstraint.frameRate?.max ?? 30));
        }
      } catch {
        clearTimeout(timeout);
        reject(new Error("portal-frame-invalid"));
      }
    });
  });
}
async function start() {
  let stage = portalCapture ? "portal-frame-request" : "display-request";
  try {
    ipcRenderer.send("lyre:capture.diagnostic", stage);
    let stream;
    if (portalCapture) stream = await portalStream();
    else {
      try {
        stream = await navigator.mediaDevices.getDisplayMedia({ video: limitConstraint, audio: loopbackAudio });
      } catch (error) {
        if (!loopbackAudio && !ownerCapture) throw error;
        // A missing loopback device must not prevent an authorized video session.
        try { stream = await navigator.mediaDevices.getDisplayMedia({ video: limitConstraint, audio: false }); }
        catch (videoError) { if (!ownerCapture) throw videoError; stream = await ownerFrames(); }
      }
    }
    const displayTrack = stream.getVideoTracks()[0];
    if (ownerCapture && stream !== ownerStream) {
      ownerDisplayTrack = displayTrack;
      displayTrack.addEventListener("ended", () => ownerTrackEnded(displayTrack));
    }
    if (!displayTrack) throw new Error("missing-video-track");
    stage = "start-failed";
    const settings = displayTrack.getSettings?.() || {};
    ipcRenderer.send("lyre:capture.diagnostic", {
      stage: "display-acquired", width: settings.width, height: settings.height,
      muted: displayTrack.muted === true, live: displayTrack.readyState === "live",
    });
    // Keep text detail by default; motion permits spatial scaling under pressure.
    displayTrack.contentHint = motion ? "motion" : "text";
    if (displayTrack && limitConstraint !== true) {
      try {
        await displayTrack.applyConstraints(limitConstraint);
      } catch {}
    }
    await startAudio(stream);
    // Source-ended ownership stays on the OS track when the fallback replaces it.
    if (cursorOverlay && !ownerCapture) displayTrack.addEventListener("ended", () => {
      ipcRenderer.send("lyre:capture.ended");
    });
    if (stream !== ownerStream) {
      stream = await withRemoteCursor(stream);
      if (ownerCapture) ownerNormalStream = stream;
    }
    pc = new RTCPeerConnection({ iceServers: iceServers });
    pc.onconnectionstatechange = () => {
      if (pc.connectionState !== "new") {
        ipcRenderer.send("lyre:capture.peer-state", pc.connectionState);
        ipcRenderer.send("lyre:capture.diagnostic", { stage: "peer-state", peerState: pc.connectionState });
      }
      if (pc.connectionState === "connected") {
        ipcRenderer.send("lyre:capture.diagnostic", "ice-connected");
        if (repaintCursor) {
          repaintCursor();
          if (cursorRefreshTimer === null) cursorRefreshTimer = setTimeout(refreshIdleCursor, 1000);
        }
        if ((maxBitrate === null || liveBitrateUpdate) && videoSender && !routeCheckStarted) {
          routeCheckStarted = true;
          void updateRouteBitrate();
        }
        if (outboundTimer === null && !captureDisposed) outboundTimer = setTimeout(sampleOutbound, 1500);
      }
      if (pc.connectionState === "disconnected") ipcRenderer.send("lyre:capture.diagnostic", "ice-disconnected");
      if (pc.connectionState === "failed") ipcRenderer.send("lyre:capture.diagnostic", "ice-failed");
    };
    for (const track of stream.getVideoTracks()) {
      pc.addTrack(track, stream);
      track.addEventListener("ended", () => {
        ipcRenderer.send("lyre:capture.diagnostic", "track-ended");
        ownerTrackEnded(track);
      });
    }
    for (const track of stream.getAudioTracks?.() || []) pc.addTrack(track, stream);
    const sender = pc.getSenders ? pc.getSenders()[0] : null;
    if (sender) {
      const parameters = sender.getParameters();
      if (!parameters.encodings || parameters.encodings.length === 0) parameters.encodings = [{}];
      parameters.encodings[0].maxBitrate = maxBitrate ?? 50_000_000;
      if (cursorOverlay) parameters.encodings[0].maxFramerate = limitConstraint.frameRate?.max ?? 30;
      parameters.degradationPreference = motion ? "maintain-framerate" : "maintain-resolution";
      try { await sender.setParameters(parameters); videoSender = sender; }
      catch {
        // An optional quality preference must not prevent applying a supported
        // bitrate cap. The track hint still asks for detail on older engines.
        const fallback = sender.getParameters();
        if (!fallback.encodings?.length) fallback.encodings = [{}];
        fallback.encodings[0].maxBitrate = maxBitrate ?? 50_000_000;
        delete fallback.degradationPreference;
        try { await sender.setParameters(fallback); videoSender = sender; }
        catch { if (maxBitrate !== null) throw new Error("sender-parameters-failed"); }
      }
    }
    if (videoSender) appliedBitrate = maxBitrate ?? 50_000_000;
    if (ownerCapture && ownerSecure) switchOwnerVideo();
    if (motion) {
      try {
        // Reorder supported codecs only; retain RTX/FEC and every fallback.
        const codecs = RTCRtpReceiver.getCapabilities("video")?.codecs;
        const transceiver = pc.getTransceivers().find((item) => item.sender.track?.kind === "video");
        if (codecs?.some((item) => item.mimeType.toLowerCase() === "video/h264") && transceiver?.setCodecPreferences) {
          transceiver.setCodecPreferences([
            ...codecs.filter((item) => item.mimeType.toLowerCase() === "video/h264"),
            ...codecs.filter((item) => item.mimeType.toLowerCase() !== "video/h264"),
          ]);
        }
      } catch {} // Unsupported codec preferences retain Chromium negotiation.
    }
    pc.onicecandidate = (event) => {
      if (!event.candidate?.candidate) return;
      const candidate = event.candidate.toJSON();
      const signal = {
        kind: "candidate",
        candidate: candidate.candidate,
        ...(candidate.sdpMid != null ? { sdpMid: candidate.sdpMid } : {}),
        ...(candidate.sdpMLineIndex != null ? { sdpMLineIndex: candidate.sdpMLineIndex } : {}),
        ...(candidate.usernameFragment != null ? { usernameFragment: candidate.usernameFragment } : {}),
      };
      if (offerSent) ipcRenderer.send("lyre:capture.signal", signal);
      else if (earlyCandidates.length < 32) earlyCandidates.push(signal);
    };
    if (directInput) {
      // Input skips the daemon on this channel; the main process admits each event.
      const input = pc.createDataChannel(${JSON.stringify(DIRECT_INPUT_CHANNEL)}, { ordered: true });
      hostStatsChannel = input;
      input.onopen = () => ipcRenderer.send("lyre:capture.diagnostic", "input-channel-open");
      ipcRenderer.on("lyre:capture.input-protected", (_event, value) => {
        if (input.readyState === "open")
          input.send(JSON.stringify({ type: "input-protected", protected: value === true }));
      });
      input.onmessage = (event) => {
        if (typeof event.data === "string" && event.data.length <= ${DIRECT_INPUT_MAX_MESSAGE_LENGTH})
          ipcRenderer.send("lyre:capture.input", event.data);
      };
      // COMPAT(elevatedChannel): elevated-input messages for the viewer, sent as they are.
      ipcRenderer.on("lyre:capture.elevated", (_event, text) => {
        if (input.readyState === "open" && typeof text === "string" && text.length <= ${DIRECT_INPUT_MAX_MESSAGE_LENGTH})
          input.send(text);
      });
    }
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    ipcRenderer.send("lyre:capture.signal", { kind: "offer", sdp: pc.localDescription.sdp });
    ipcRenderer.send("lyre:capture.diagnostic", "offer-sent");
    offerSent = true;
    for (const candidate of earlyCandidates.splice(0)) ipcRenderer.send("lyre:capture.signal", candidate);
    ipcRenderer.send("lyre:capture.ready");
  } catch {
    ipcRenderer.send("lyre:capture.failed", stage === "display-request" || stage === "portal-frame-request" ? stage : "start-failed");
  }
}
// This host asks viewers to show frames immediately. A viewer from an earlier
// release keeps system audio on the picture's sync group, where that request
// adds delay, so such a session declines it and buffers as before.
function answerForViewer(sdp) {
  const audio = (pc.getSenders ? pc.getSenders() : []).some((item) => item.track?.kind === "audio");
  if (!audio || sdp.includes("a=x-amble-separate-audio")) return sdp;
  return sdp.replace(/a=extmap:[^\\r\\n]*\\/playout-delay\\r?\\n/g, "");
}
ipcRenderer.on("lyre:capture.signal", async (_event, signal) => {
  if (!pc) return;
  try {
    if (signal.kind === "answer") {
      await pc.setRemoteDescription({ type: "answer", sdp: answerForViewer(signal.sdp) });
      ipcRenderer.send("lyre:capture.diagnostic", "answer-applied");
      remoteDescriptionReady = true;
      for (const candidate of remoteCandidates.splice(0)) await pc.addIceCandidate(candidate);
    }
    if (signal.kind === "candidate") {
      const candidate = {
        candidate: signal.candidate,
        ...(signal.sdpMid !== undefined ? { sdpMid: signal.sdpMid } : {}),
        ...(signal.sdpMLineIndex !== undefined ? { sdpMLineIndex: signal.sdpMLineIndex } : {}),
        ...(signal.usernameFragment !== undefined ? { usernameFragment: signal.usernameFragment } : {}),
      };
      if (remoteDescriptionReady) await pc.addIceCandidate(candidate);
      else if (remoteCandidates.length < 32) remoteCandidates.push(candidate);
    }
  } catch {
    ipcRenderer.send("lyre:capture.diagnostic", signal.kind === "answer" ? "answer-failed" : "candidate-failed");
    if (signal.kind === "answer") ipcRenderer.send("lyre:capture.ended");
  }
});
window.addEventListener("beforeunload", () => {
  captureDisposed = true;
  for (const timer of ownerTimers) clearTimeout(timer);
  ownerTimers.clear(); ownerWaiters.clear();
  if (ownerStream) for (const track of ownerStream.getTracks()) track.stop();
  if (ownerNormalStream) for (const track of ownerNormalStream.getTracks()) track.stop();
  if (outboundTimer !== null) clearTimeout(outboundTimer);
  if (routeTimer !== null) clearTimeout(routeTimer);
  if (cursorVideo && cursorFrame !== null) cursorVideo.cancelVideoFrameCallback(cursorFrame);
  if (cursorPaintTimer !== null) clearTimeout(cursorPaintTimer);
  if (cursorRefreshTimer !== null) clearTimeout(cursorRefreshTimer);
  if (cursorSource) for (const track of cursorSource.getTracks()) track.stop();
  if (cursorOutput) for (const track of cursorOutput.getTracks()) track.stop();
  if (cursorReader) cursorReader.cancel().catch(() => {});
  if (cursorWriter) cursorWriter.abort().catch(() => {});
  if (cursorLastFrame) { cursorLastFrame.close(); cursorLastFrame = null; }
  repaintCursor = null;
  ipcRenderer.send("lyre:capture.audio-stop");
  try { pc && pc.close(); } catch {}
  if (audioStream) for (const track of audioStream.getTracks()) track.stop();
  if (audioContext) audioContext.close().catch(() => {});
});
start();
</script></body></html>`;
}

function openSecureCapture(
  platform: NodeJS.Platform,
  selection?: SecureDesktopSelection,
  open = openWindowsSecureDesktop,
): Promise<WindowsSecureDesktopSession | null> {
  if (platform !== "win32" || !selection) return Promise.resolve(null);
  return open(selection);
}

export function createElectronCaptureWindowFactory(dependencies?: {
  platform?: NodeJS.Platform;
  createAudio?: typeof createSystemAudioCapture;
  needsCursorOverlay?: typeof windowsNeedsCursorOverlay;
  readCursorImage?: typeof readWindowsCursorImage;
  openSecureDesktop?: typeof openWindowsSecureDesktop;
  onSecureDesktopSession?: (sessionId: string, session: WindowsSecureDesktopSession | null) => void;
  /** The kind of encoder Chromium reported for a running stream, when it named one. */
  onEncoderMeasured?: (kind: "hardware" | "software") => void;
}): CaptureWindowFactory {
  const platform = dependencies?.platform ?? process.platform;
  const createAudio = dependencies?.createAudio ?? createSystemAudioCapture;
  const needsCursorOverlay = dependencies?.needsCursorOverlay ?? windowsNeedsCursorOverlay;
  const readCursorImage = dependencies?.readCursorImage ?? readWindowsCursorImage;
  return {
    liveBitrateUpdate: true,
    create: async (options?: {
      portalFrames?: PortalCaptureFrames;
      systemAudio?: boolean;
      secureDesktop?: SecureDesktopSelection;
    }): Promise<CaptureWindowHandle> => {
      const portalFrames = options?.portalFrames;
      const systemAudio = options?.systemAudio === true;
      const secureDesktop = await openSecureCapture(
        platform,
        options?.secureDesktop,
        dependencies?.openSecureDesktop,
      );
      if (options?.secureDesktop)
        dependencies?.onSecureDesktopSession?.(options.secureDesktop.sessionId, secureDesktop);
      let captureWindow: BrowserWindow;
      try {
        captureWindow = new BrowserWindow({
          show: false,
          width: 640,
          height: 360,
          webPreferences: {
            contextIsolation: false,
            nodeIntegration: true,
            backgroundThrottling: false,
            // setDisplayMediaRequestHandler is session-wide. Isolate this
            // capture's source binding from other viewer windows and the UI.
            partition: `amble-capture-${randomUUID()}`,
          },
        });
      } catch (error) {
        secureDesktop?.close();
        if (options?.secureDesktop)
          dependencies?.onSecureDesktopSession?.(options.secureDesktop.sessionId, null);
        throw error;
      }
      let selectedRawSourceId: string | null = null;
      let selectedDisplayId: string | undefined;
      let viewOnly = false;
      let allowLockedDesktop = false;
      let limits: CaptureWindowLimits = {};
      let iceServers: readonly StreamIceServer[] = [];
      let directInput = false;
      const inputListeners = new Set<(event: StreamInputEvent) => void>();
      const elevatedListeners = new Set<(message: ElevatedViewerMessage) => void>();
      const gamepadListeners = new Set<(message: GamepadViewerMessage) => void>();
      const listeners = new Map<CaptureWindowChannel, Set<() => void>>();
      const occurred = new Set<CaptureWindowChannel>();
      const signalListeners = new Set<(signal: StreamSignal) => void>();
      const peerStateListeners = new Set<(state: CapturePeerState) => void>();
      const pendingSignals: StreamSignal[] = [];
      const cleanups: Array<() => void> = [];
      cleanups.push(() => {
        secureDesktop?.close();
        if (options?.secureDesktop)
          dependencies?.onSecureDesktopSession?.(options.secureDesktop.sessionId, null);
      });
      captureWindow.once("closed", () => {
        secureDesktop?.close();
        if (options?.secureDesktop)
          dependencies?.onSecureDesktopSession?.(options.secureDesktop.sessionId, null);
      });
      let audio: SystemAudioCapture | null = null;
      let closed = false;
      let pendingBitrate: PendingCaptureBitrate | undefined;
      const cancelBitrate = () =>
        pendingBitrate?.settle({ status: "denied", code: "STREAM_REVOKED" });
      cleanups.push(cancelBitrate);
      captureWindow.once("closed", cancelBitrate);
      const cursorProbeAbort = new AbortController();
      cleanups.push(() => cursorProbeAbort.abort());
      captureWindow.once("closed", () => cursorProbeAbort.abort());
      let cursorTimer: ReturnType<typeof setInterval> | undefined;
      const stopCursor = () => {
        clearInterval(cursorTimer);
        cursorTimer = undefined;
      };
      cleanups.push(stopCursor);
      captureWindow.once("closed", stopCursor);
      const cursorDisplayId = () =>
        platform === "win32" && !portalFrames && selectedRawSourceId?.startsWith("screen:")
          ? selectedDisplayId
          : undefined;
      const startCursor = (displayId: string | undefined) => {
        if (displayId === undefined || closed) return;
        const sendCursor = () => {
          if (closed || captureWindow.isDestroyed()) return;
          try {
            const cursor =
              selectedDisplayId === displayId
                ? desktopCursorOverlay(
                    displayId,
                    screen.getAllDisplays(),
                    screen.getCursorScreenPoint(),
                  )
                : { visible: false };
            captureWindow.webContents.send("lyre:capture.cursor", cursor);
          } catch {
            stopCursor();
          }
        };
        sendCursor();
        cursorTimer = setInterval(sendCursor, 1000 / 30);
      };
      const stopAudio = () => {
        audio?.close();
        audio = null;
      };
      cleanups.push(stopAudio);
      // Only a bound whole-screen source can request system audio. App sources
      // have narrower authority and must never inherit whole-system audio.
      const audioStart = async (event: Electron.IpcMainInvokeEvent) => {
        if (
          closed ||
          !systemAudio ||
          event.sender !== captureWindow.webContents ||
          platform !== "darwin" ||
          portalFrames ||
          !selectedRawSourceId?.startsWith("screen:") ||
          !selectedDisplayId
        )
          return false;
        if (!audio) {
          audio = createAudio({
            helperPath: app.isPackaged
              ? join(process.resourcesPath, "native-desktop-audio", "amble-audio")
              : join(
                  app.getAppPath(),
                  "toolchain",
                  "native-desktop-audio",
                  "runtime",
                  "amble-audio",
                ),
            displayId: selectedDisplayId,
            send: (packet) => {
              if (!closed && !captureWindow.isDestroyed())
                captureWindow.webContents.send("lyre:capture.audio", packet);
            },
            onUnavailable: () => {
              if (!closed) {
                occurred.add("capture.ended");
                for (const listener of Array.from(listeners.get("capture.ended") ?? [])) listener();
              }
            },
          });
        }
        return audio.start();
      };
      // One handler per isolated capture window avoids a global start dispatcher.
      const audioStartChannel = `lyre:capture.audio-start:${captureWindow.webContents.id}`;
      ipcMain.handle(audioStartChannel, audioStart);
      cleanups.push(() => ipcMain.removeHandler(audioStartChannel));
      const audioAck = (event: Electron.IpcMainEvent, value: unknown) => {
        if (
          event.sender === captureWindow.webContents &&
          typeof value === "number" &&
          Number.isSafeInteger(value)
        )
          audio?.ack(value);
      };
      const audioStop = (event: Electron.IpcMainEvent) => {
        if (event.sender === captureWindow.webContents) stopAudio();
      };
      ipcMain.on("lyre:capture.audio-ack", audioAck);
      ipcMain.on("lyre:capture.audio-stop", audioStop);
      cleanups.push(() => ipcMain.removeListener("lyre:capture.audio-ack", audioAck));
      cleanups.push(() => ipcMain.removeListener("lyre:capture.audio-stop", audioStop));
      captureWindow.once("closed", stopAudio);

      if (!portalFrames)
        captureWindow.webContents.session.setDisplayMediaRequestHandler(
          async (request, callback) => {
            if (selectedRawSourceId === null) {
              callback({});
              return;
            }
            const sources = await desktopCapturer.getSources({
              types: selectedRawSourceId.startsWith("screen:") ? ["screen"] : ["window", "screen"],
            });
            const currentDisplays =
              platform === "darwin" &&
              (viewOnly || allowLockedDesktop) &&
              selectedDisplayId !== undefined
                ? screen.getAllDisplays()
                : [];
            const singleDisplayViewId =
              platform === "darwin" &&
              (viewOnly || allowLockedDesktop) &&
              currentDisplays.length === 1
                ? String(currentDisplays[0]!.id)
                : undefined;
            const source = selectCaptureMediaSource(
              sources,
              selectedRawSourceId,
              selectedDisplayId,
              singleDisplayViewId,
            );
            log.info("[stream-relay] display media request", {
              captureWindowId: captureWindow.id,
              displayBound: selectedDisplayId !== undefined,
              found: Boolean(source),
              sourceCount: sources.length,
              screenSourceCount: sources.filter((candidate) => candidate.id.startsWith("screen:"))
                .length,
              singleDisplayViewFallback:
                source !== null &&
                selectedDisplayId !== undefined &&
                source.display_id !== selectedDisplayId,
            });
            callback(
              source
                ? {
                    video: source,
                    ...(systemAudio &&
                    canCaptureSystemAudio(platform, selectedRawSourceId) &&
                    request.audioRequested
                      ? { audio: "loopback" as const }
                      : {}),
                  }
                : {},
            );
          },
        );

      if (portalFrames) {
        const ackHandler = (event: Electron.IpcMainEvent, payload: unknown) => {
          if (event.sender !== captureWindow.webContents || !payload || typeof payload !== "object")
            return;
          const response = payload as Record<string, unknown>;
          if (
            response.sessionId !== portalFrames.sessionId ||
            !Number.isInteger(response.sequence) ||
            typeof response.sequence !== "number" ||
            response.sequence < 0 ||
            response.sequence > 0xffffffff
          )
            return;
          portalFrames.ack(response.sessionId, response.sequence);
        };
        ipcMain.on("lyre:portal.ack", ackHandler);
        cleanups.push(() => ipcMain.removeListener("lyre:portal.ack", ackHandler));
      }
      if (secureDesktop) {
        const ackHandler = (event: Electron.IpcMainEvent, payload: unknown) => {
          if (
            event.sender === captureWindow.webContents &&
            typeof payload === "number" &&
            Number.isInteger(payload) &&
            payload >= 0 &&
            payload <= 0xffffffff
          )
            secureDesktop.ack(payload);
        };
        ipcMain.on("lyre:owner-desktop.ack", ackHandler);
        cleanups.push(() => ipcMain.removeListener("lyre:owner-desktop.ack", ackHandler));
      }

      for (const channel of CAPTURE_CHANNELS) {
        const ipcChannel = `lyre:${channel}`;
        const handler = (event: Electron.IpcMainEvent) => {
          if (event.sender !== captureWindow.webContents) return;
          occurred.add(channel);
          for (const listener of Array.from(listeners.get(channel) ?? [])) listener();
        };
        ipcMain.on(ipcChannel, handler);
        cleanups.push(() => ipcMain.removeListener(ipcChannel, handler));
      }

      const failedLogger = (event: Electron.IpcMainEvent, payload?: unknown) => {
        if (event.sender !== captureWindow.webContents) return;
        log.warn("[stream-relay] capture page failed", {
          captureWindowId: captureWindow.id,
          stage: captureDiagnostic(payload)?.stage ?? "unknown",
        });
      };
      ipcMain.on("lyre:capture.failed", failedLogger);
      cleanups.push(() => ipcMain.removeListener("lyre:capture.failed", failedLogger));

      const diagnosticLogger = (event: Electron.IpcMainEvent, payload?: unknown) => {
        if (event.sender !== captureWindow.webContents) return;
        const diagnostic = captureDiagnostic(payload);
        if (diagnostic)
          log.info("[stream-relay] capture stage", {
            captureWindowId: captureWindow.id,
            ...diagnostic,
          });
        if (
          diagnostic?.stage === "outbound-sample" &&
          (diagnostic.encoder === "hardware" || diagnostic.encoder === "software")
        )
          dependencies?.onEncoderMeasured?.(diagnostic.encoder);
      };
      ipcMain.on("lyre:capture.diagnostic", diagnosticLogger);
      cleanups.push(() => ipcMain.removeListener("lyre:capture.diagnostic", diagnosticLogger));

      // The capture page sends offer/candidates on the same channel it listens
      // on; only this window's webContents may inject a signal, and only
      // bounded wire shapes are forwarded.
      const signalHandler = (event: Electron.IpcMainEvent, raw: unknown) => {
        if (event.sender !== captureWindow.webContents) return;
        const parsed = StreamSignalSchema.safeParse(raw);
        if (!parsed.success) return;
        if (signalListeners.size === 0) {
          if (pendingSignals.length < 32) pendingSignals.push(parsed.data);
          return;
        }
        for (const listener of Array.from(signalListeners)) listener(parsed.data);
      };
      ipcMain.on("lyre:capture.signal", signalHandler);
      cleanups.push(() => ipcMain.removeListener("lyre:capture.signal", signalHandler));

      const bitrateHandler = (event: Electron.IpcMainEvent, raw: unknown) => {
        if (
          closed ||
          event.sender !== captureWindow.webContents ||
          !pendingBitrate ||
          !raw ||
          typeof raw !== "object"
        )
          return;
        const response = raw as { requestId?: unknown; result?: unknown };
        if (response.requestId !== pendingBitrate.requestId) return;
        const parsed = StreamBitrateResultSchema.safeParse(response.result);
        if (
          !parsed.success ||
          (parsed.data.status === "applied" &&
            (parsed.data.maxBitrateKbps !== pendingBitrate.maxBitrateKbps ||
              parsed.data.effectiveMaxBitrateKbps > (pendingBitrate.maxBitrateKbps ?? 50_000)))
        )
          pendingBitrate.settle({
            status: "denied",
            code: "STREAM_UNAVAILABLE",
            reason: "unknown",
          });
        else pendingBitrate.settle(parsed.data);
      };
      ipcMain.on("lyre:capture.bitrate-result", bitrateHandler);
      cleanups.push(() => ipcMain.removeListener("lyre:capture.bitrate-result", bitrateHandler));

      // Only this window's own page forwards direct input, and only events that
      // pass the wire schema. The engine then applies its own authority checks.
      let inputSecond = 0;
      let inputCount = 0;
      const inputHandler = (event: Electron.IpcMainEvent, payload: unknown) => {
        if (closed || !directInput || event.sender !== captureWindow.webContents) return;
        const second = Math.floor(Date.now() / 1_000);
        if (second !== inputSecond) {
          inputSecond = second;
          inputCount = 0;
        }
        if (++inputCount > MAX_DIRECT_INPUT_PER_SECOND) return;
        // COMPAT(elevatedChannel): same channel, same gate and rate limit; the
        // prefix test keeps ordinary input from paying for a second parse.
        if (isElevatedMessageText(payload)) {
          const elevated = parseElevatedViewerMessage(payload);
          if (elevated) for (const listener of Array.from(elevatedListeners)) listener(elevated);
          return;
        }
        // COMPAT(gamepadChannel): same gate and rate limit; a host with no gamepad
        // listener drops these, exactly as an older host's input schema would.
        if (isGamepadMessageText(payload)) {
          const gamepad = parseGamepadViewerMessage(payload);
          if (gamepad) for (const listener of Array.from(gamepadListeners)) listener(gamepad);
          return;
        }
        const parsed = directInputEvent(payload);
        if (!parsed) return;
        for (const listener of Array.from(inputListeners)) listener(parsed);
      };
      ipcMain.on("lyre:capture.input", inputHandler);
      cleanups.push(() => ipcMain.removeListener("lyre:capture.input", inputHandler));

      // Only this window's own renderer may report its peer state, and only a
      // value from the fixed allowlist reaches the pipeline. The subscriber uses
      // it to release held input while the transport cannot carry input.
      const peerStateHandler = (event: Electron.IpcMainEvent, payload: unknown) => {
        if (event.sender !== captureWindow.webContents) return;
        const state = capturePeerState(payload);
        if (!state) return;
        for (const listener of Array.from(peerStateListeners)) listener(state);
      };
      ipcMain.on("lyre:capture.peer-state", peerStateHandler);
      cleanups.push(() => ipcMain.removeListener("lyre:capture.peer-state", peerStateHandler));

      const handle: ElectronCaptureWindowHandle = {
        updateBitrate: (maxBitrateKbps) => {
          if (closed || captureWindow.isDestroyed())
            return Promise.resolve({ status: "denied", code: "STREAM_REVOKED" });
          if (!StreamBitrateKbpsSchema.safeParse(maxBitrateKbps).success)
            return Promise.resolve({
              status: "denied",
              code: "STREAM_UNAVAILABLE",
              reason: "invalid",
            });
          if (!portalFrames && !selectedRawSourceId?.startsWith("screen:"))
            return Promise.resolve({
              status: "denied",
              code: "STREAM_UNAVAILABLE",
              reason: "unsupported",
            });
          if (pendingBitrate)
            return Promise.resolve({
              status: "denied",
              code: "STREAM_UNAVAILABLE",
              reason: "busy",
            });
          const requestId = randomUUID();
          const request = createPendingCaptureBitrate(requestId, maxBitrateKbps, () => {
            if (pendingBitrate?.requestId === requestId) pendingBitrate = undefined;
          });
          pendingBitrate = request;
          try {
            captureWindow.webContents.send("lyre:capture.bitrate", { requestId, maxBitrateKbps });
          } catch {
            request.settle({ status: "denied", code: "STREAM_UNAVAILABLE", reason: "unknown" });
          }
          return request.promise;
        },
        load: async () => {
          const overlayDisplayId = cursorDisplayId();
          const useCursorOverlay =
            overlayDisplayId !== undefined &&
            (await needsCursorOverlay(cursorProbeAbort.signal)) &&
            cursorDisplayId() === overlayDisplayId;
          if (closed) return;
          const cursorImage = useCursorOverlay
            ? await readCursorImage(cursorProbeAbort.signal)
            : null;
          if (closed || (useCursorOverlay && cursorDisplayId() !== overlayDisplayId)) return;
          // `getUserMedia` only exists in a secure context, and a `data:` URL is
          // not one, so the authored page is written to a temp file and loaded
          // from `file://` (a secure origin). The file is removed with the window.
          const pagePath = join(
            app.getPath("temp"),
            `amble-capture-${process.pid}-${Date.now()}.html`,
          );
          writeFileSync(
            pagePath,
            capturePageHtml(
              limits,
              iceServers,
              Boolean(portalFrames),
              systemAudio &&
                platform === "darwin" &&
                selectedRawSourceId?.startsWith("screen:") === true &&
                selectedDisplayId !== undefined,
              systemAudio && !portalFrames && canCaptureSystemAudio(platform, selectedRawSourceId),
              useCursorOverlay,
              secureDesktop !== null,
              cursorImage,
              Boolean(portalFrames) || selectedRawSourceId?.startsWith("screen:") === true,
              directInput,
            ).replace('"lyre:capture.audio-start"', JSON.stringify(audioStartChannel)),
            "utf8",
          );
          const removePage = () => {
            try {
              unlinkSync(pagePath);
            } catch {
              // Already removed.
            }
          };
          cleanups.push(removePage);
          captureWindow.once("closed", removePage);
          try {
            await captureWindow.loadFile(pagePath);
            if (useCursorOverlay) startCursor(overlayDisplayId);
            if (portalFrames) {
              const detach = portalFrames.attach((frame) => {
                if (!captureWindow.isDestroyed())
                  captureWindow.webContents.send("lyre:portal.frame", {
                    sessionId: portalFrames.sessionId,
                    sequence: frame.sequence,
                    width: frame.width,
                    height: frame.height,
                    rgba: frame.rgba,
                  });
              });
              cleanups.push(detach);
            }
            if (secureDesktop) {
              const detach = secureDesktop.attach(
                (packet) => {
                  if (!closed && !captureWindow.isDestroyed())
                    captureWindow.webContents.send("lyre:owner-desktop.frame", packet);
                },
                () => {
                  if (closed) return;
                  occurred.add("capture.ended");
                  for (const listener of Array.from(listeners.get("capture.ended") ?? []))
                    listener();
                },
              );
              cleanups.push(detach);
            }
            log.info("[stream-relay] capture page loaded", { captureWindowId: captureWindow.id });
          } catch {
            log.error("[stream-relay] capture page load failed", {
              captureWindowId: captureWindow.id,
              stage: "page-load",
            });
            throw new Error("STREAM_UNAVAILABLE");
          }
        },
        selectSource: (
          rawSourceId: string,
          displayId?: string,
          nextViewOnly = false,
          nextAllowLockedDesktop = false,
        ) => {
          if (rawSourceId !== selectedRawSourceId || displayId !== selectedDisplayId) stopCursor();
          if (rawSourceId !== selectedRawSourceId || displayId !== selectedDisplayId) stopAudio();
          if (rawSourceId !== selectedRawSourceId || displayId !== selectedDisplayId)
            cancelBitrate();
          selectedRawSourceId = rawSourceId;
          selectedDisplayId = displayId;
          viewOnly = nextViewOnly;
          allowLockedDesktop = nextAllowLockedDesktop;
        },
        setLimits: (next: CaptureWindowLimits) => {
          limits = { ...next };
        },
        setDirectInput: (enabled: boolean) => {
          directInput = enabled;
        },
        setInputProtected: (value: boolean) => {
          if (!captureWindow.isDestroyed())
            captureWindow.webContents.send("lyre:capture.input-protected", value);
        },
        onInput: (listener: (event: StreamInputEvent) => void) => {
          inputListeners.add(listener);
          return () => inputListeners.delete(listener);
        },
        onElevated: (listener: (message: ElevatedViewerMessage) => void) => {
          elevatedListeners.add(listener);
          return () => elevatedListeners.delete(listener);
        },
        onGamepad: (listener: (message: GamepadViewerMessage) => void) => {
          gamepadListeners.add(listener);
          return () => gamepadListeners.delete(listener);
        },
        // Same page-side relay as the elevated messages: it sends the text as it is.
        sendGamepad: (text: string) => {
          if (!captureWindow.isDestroyed() && text.length <= DIRECT_INPUT_MAX_MESSAGE_LENGTH)
            captureWindow.webContents.send("lyre:capture.elevated", text);
        },
        sendElevated: (text: string) => {
          if (!captureWindow.isDestroyed() && text.length <= DIRECT_INPUT_MAX_MESSAGE_LENGTH)
            captureWindow.webContents.send("lyre:capture.elevated", text);
        },
        setIceServers: (next: readonly StreamIceServer[]) => {
          iceServers = next.map((server) => ({
            ...(Array.isArray(server.urls) ? { urls: [...server.urls] } : { urls: server.urls }),
            ...(server.username !== undefined ? { username: server.username } : {}),
            ...(server.credential !== undefined ? { credential: server.credential } : {}),
          }));
        },
        on: (channel: CaptureWindowChannel, listener: () => void) => {
          const set = listeners.get(channel) ?? new Set<() => void>();
          set.add(listener);
          listeners.set(channel, set);
          if (occurred.has(channel))
            queueMicrotask(() => {
              if (set.has(listener)) listener();
            });
          return () => set.delete(listener);
        },
        onSignal: (listener: (signal: StreamSignal) => void) => {
          signalListeners.add(listener);
          for (const signal of pendingSignals.splice(0)) listener(signal);
          return () => signalListeners.delete(listener);
        },
        onPeerState: (listener: (state: CapturePeerState) => void) => {
          peerStateListeners.add(listener);
          return () => peerStateListeners.delete(listener);
        },
        sendSignal: (signal: StreamSignal) => {
          if (!captureWindow.isDestroyed()) {
            captureWindow.webContents.send("lyre:capture.signal", signal);
          }
        },
        close: () => {
          closed = true;
          for (const cleanup of cleanups.splice(0)) cleanup();
          listeners.clear();
          signalListeners.clear();
          peerStateListeners.clear();
          inputListeners.clear();
          pendingSignals.length = 0;
          if (!captureWindow.isDestroyed()) captureWindow.destroy();
        },
      };
      return handle;
    },
  };
}
