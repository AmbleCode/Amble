import { z } from "zod";
import { NATIVE_CONTROL_INPUT_SCRIPT } from "./native-input-script";
import {
  nativeAudioSyncSource,
  nativeOpusAnswerSource,
  nativeStatsReaderSource,
  nativeTrackJoinSource,
  SEPARATE_AUDIO_DECLARATION,
} from "./signals";
import { nativeFreshnessMonitorSource } from "./playback-freshness";
import { NATIVE_VIEW_FRAME_SOURCE } from "./native-page-helpers.generated";
import {
  DIRECT_INPUT_CHANNEL,
  DIRECT_INPUT_MAX_MESSAGE_LENGTH,
  StreamIceServerSchema,
  StreamInputEventSchema,
  StreamSignalSchema,
  type StreamIceServer,
  type StreamInputEvent,
  type StreamSignal,
} from "@getpaseo/protocol/remote-desktop";

/**
 * Native viewer peer page and its bounded message protocol.
 *
 * The mobile viewer renders the host's WebRTC track in the platform WebView
 * (ADR-0030). The page owns the `RTCPeerConnection`; the React Native side
 * relays signaling and input over `postMessage`. Only the shapes below cross
 * the boundary, so the page cannot hand the app arbitrary data.
 */

/** Page -> app messages are small; anything larger is dropped. */
export const NATIVE_PEER_MAX_MESSAGE_BYTES = 64 * 1024;

const NativeVideoStatsSchema = z
  .object({
    type: z.literal("inbound-rtp"),
    kind: z.literal("video"),
    streamKey: z.number().int().min(0).max(0xffffffff),
    bytesReceived: z.number().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
    framesDecoded: z
      .number()
      .min(0)
      .max(2 ** 40)
      .optional(),
    framesReceived: z
      .number()
      .min(0)
      .max(2 ** 40)
      .optional(),
    framesRendered: z
      .number()
      .min(0)
      .max(2 ** 40)
      .optional(),
    packetsReceived: z.number().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
    packetsLost: z.number().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
    frameWidth: z.number().min(0).max(16384).optional(),
    frameHeight: z.number().min(0).max(16384).optional(),
    framesPerSecond: z.number().min(0).max(240).optional(),
    jitter: z
      .number()
      .min(0)
      .max(2 ** 31)
      .optional(),
    jitterBufferDelay: z
      .number()
      .min(0)
      .max(2 ** 31)
      .optional(),
    jitterBufferEmittedCount: z
      .number()
      .min(0)
      .max(2 ** 40)
      .optional(),
    totalDecodeTime: z
      .number()
      .min(0)
      .max(2 ** 31)
      .optional(),
    roundTripTimeMs: z.number().min(0).max(60000).optional(),
    route: z.enum(["direct", "relay"]).optional(),
    codec: z.enum(["vp8", "vp9", "av1", "h264", "h265"]).optional(),
    decoder: z.enum(["hardware", "software"]).optional(),
    encoder: z.enum(["hardware", "software"]).optional(),
  })
  .strict();

export const NativePeerMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("answer"), signal: StreamSignalSchema }).strict(),
  z.object({ type: z.literal("candidate"), signal: StreamSignalSchema }).strict(),
  z.object({ type: z.literal("input"), event: StreamInputEventSchema }).strict(),
  z.object({ type: z.literal("input-channel"), open: z.boolean() }).strict(),
  z.object({ type: z.literal("input-unsent"), event: StreamInputEventSchema }).strict(),
  z.object({ type: z.literal("input-protected"), protected: z.boolean() }).strict(),
  // An elevated input message from the host, passed on unread; the app parses it.
  z
    .object({ type: z.literal("elevated"), data: z.string().max(DIRECT_INPUT_MAX_MESSAGE_LENGTH) })
    .strict(),
  z.object({ type: z.literal("ready") }).strict(),
  z.object({ type: z.literal("audio"), available: z.boolean() }).strict(),
  z.object({ type: z.literal("zoom"), scale: z.number().min(1).max(4) }).strict(),
  z
    .object({
      type: z.literal("view-focus"),
      requestId: z.string().min(1).max(200),
      scale: z.number().min(1).max(4).nullable(),
    })
    .strict(),
  z.object({ type: z.literal("stats"), report: z.array(NativeVideoStatsSchema).max(4) }).strict(),
  z
    .object({
      type: z.literal("playback"),
      status: z.enum(["fresh", "stalled", "recovering", "exhausted"]),
      attempts: z.number().int().min(0).max(4),
    })
    .strict(),
  z
    .object({ type: z.literal("state"), state: z.enum(["connected", "disconnected", "failed"]) })
    .strict(),
  z.object({ type: z.literal("error"), code: z.string().min(1).max(64) }).strict(),
]);
export type NativePeerMessage = z.infer<typeof NativePeerMessageSchema>;

export function parseNativePeerMessage(raw: unknown): NativePeerMessage | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > NATIVE_PEER_MAX_MESSAGE_BYTES)
    return null;
  try {
    const parsed = NativePeerMessageSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Injected into the page; `true` keeps the WebView script result valid. */
export function encodeNativePeerSignal(signal: StreamSignal): string {
  return `window.__lyreRemoteAppSignal(${JSON.stringify(signal)}); true;`;
}

/** Hands the page one admitted input event for the direct channel. */
export function encodeNativePeerInput(event: StreamInputEvent): string {
  return `window.ambleSendDesktopInput(${JSON.stringify(event)}); true;`;
}

/** Hands the page one elevated input message for the direct channel. */
export function encodeNativePeerElevated(text: string): string {
  return `window.ambleSendElevated(${JSON.stringify(text)}); true;`;
}

/**
 * Injected before the host offer arrives. The page creates its peer lazily, so
 * the host's STUN/TURN servers apply from the first ICE gathering pass.
 */
export function encodeNativePeerIce(servers: readonly StreamIceServer[]): string {
  const parsed = servers
    .map((server) => StreamIceServerSchema.safeParse(server))
    .filter((result) => result.success)
    .map((result) => result.data);
  return `window.__lyreRemoteAppIce(${JSON.stringify(parsed)}); true;`;
}

export interface NativePeerPageOptions {
  /** Input capture is attached only when the session carries a control grant. */
  control: boolean;
  fit?: "contain" | "cover";
  /** Local magnification for the whole-desktop viewer. */
  zoom?: boolean;
  /** Whole-desktop audio only; app streams retain their existing playback policy. */
  audio?: boolean;
}

/**
 * Authored page: no remote content, no navigation, no storage. It answers the
 * host offer and reports readiness, transport state, and (with control) key
 * wheel input. Pointer events use normalized video coordinates; the host
 * maps them to the captured source. A release after leaving the image uses
 * the last valid point so the remote button cannot remain pressed.
 */

const ZOOM_SCRIPT = `
  var frameDesktopRegion = ${NATIVE_VIEW_FRAME_SOURCE};
  var videoZoomGesture = false;
  var zoom = { scale: 1, x: 0, y: 0 };
  var pinch = null;
  function clamp(value, low, high) { return Math.max(low, Math.min(high, value)); }
  function zoomAt(scale, point) {
    var next = clamp(scale, 1, 4), ratio = next / zoom.scale;
    var width = document.body.clientWidth, height = document.body.clientHeight;
    zoom.x = clamp(point.x - ratio * (point.x - zoom.x), -(next - 1) * width / 2, (next - 1) * width / 2);
    zoom.y = clamp(point.y - ratio * (point.y - zoom.y), -(next - 1) * height / 2, (next - 1) * height / 2);
    zoom.scale = next;
    video.style.transform = 'translate(' + zoom.x + 'px,' + zoom.y + 'px) scale(' + next + ')';
    post({ type: "zoom", scale: next });
  }
  window.ambleSetDesktopZoom = function (scale) { zoomAt(scale, { x: 0, y: 0 }); };
  window.ambleFocusDesktopRegion = function (requestId, region) {
    var next = mediaActive && !document.hidden && video.videoWidth > 0 && video.videoHeight > 0 && frameDesktopRegion(region,
      { width: document.body.clientWidth, height: document.body.clientHeight },
      { width: video.videoWidth, height: video.videoHeight }, video.style.objectFit === 'cover' ? 'cover' : 'contain');
    if (next) {
      pinch = null;
      zoom = next;
      video.style.transform = 'translate(' + next.x + 'px,' + next.y + 'px) scale(' + next.scale + ')';
      post({ type: 'zoom', scale: next.scale });
    }
    post({ type: 'view-focus', requestId: requestId, scale: next ? next.scale : null });
  };
  function touchDistance(t) { return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY); }
  function touchMidpoint(t) { return { x: (t[0].clientX + t[1].clientX) / 2 - innerWidth / 2, y: (t[0].clientY + t[1].clientY) / 2 - innerHeight / 2 }; }
  video.addEventListener('touchstart', function (event) {
    if (event.touches.length !== 2) return;
    videoZoomGesture = true;
    pinch = { distance: touchDistance(event.touches), scale: zoom.scale, point: touchMidpoint(event.touches) };
    event.preventDefault();
  }, { passive: false });
  video.addEventListener('touchmove', function (event) {
    if (!pinch || event.touches.length !== 2 || pinch.distance <= 0) return;
    var point = touchMidpoint(event.touches);
    zoomAt(pinch.scale * touchDistance(event.touches) / pinch.distance, pinch.point);
    zoom.x = clamp(zoom.x + point.x - pinch.point.x, -(zoom.scale - 1) * innerWidth / 2, (zoom.scale - 1) * innerWidth / 2);
    zoom.y = clamp(zoom.y + point.y - pinch.point.y, -(zoom.scale - 1) * innerHeight / 2, (zoom.scale - 1) * innerHeight / 2);
    video.style.transform = 'translate(' + zoom.x + 'px,' + zoom.y + 'px) scale(' + zoom.scale + ')';
    pinch.point = point;
    event.preventDefault();
  }, { passive: false });
  function endPinch(event) { if (event.touches.length < 2) pinch = null; if (event.touches.length === 0) videoZoomGesture = false; }
  video.addEventListener('touchend', endPinch);
  video.addEventListener('touchcancel', endPinch);`;

export function nativePeerPage(options: NativePeerPageOptions): string {
  const controlScript = options.control ? NATIVE_CONTROL_INPUT_SCRIPT : "";
  const zoomScript = options.zoom ? ZOOM_SCRIPT : "var videoZoomGesture = false;";
  const fit = options.fit === "cover" ? "cover" : "contain";
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>
html,body{width:100%;height:100%;margin:0;background:#000;overflow:hidden}
video{width:100%;height:100%;object-fit:${fit};background:#000;touch-action:none;transform-origin:center center;-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}
</style>
</head>
<body>
<video id="amble-video" style="object-fit:${fit}" autoplay muted playsinline></video>
<script>
(function () {
  var video = document.getElementById("amble-video");
  var desktopAudio = ${JSON.stringify(options.audio === true)};
  var audioActive = true;
  function updateAudio() { video.muted = !desktopAudio || !audioActive || document.hidden === true; }
  window.ambleSetDesktopAudioActive = function (active) { audioActive = active === true; updateAudio(); };
  document.addEventListener("visibilitychange", updateAudio);
  function post(message) {
    try { window.ReactNativeWebView.postMessage(JSON.stringify(message)); } catch (error) {}
  }
  if (typeof RTCPeerConnection === "undefined") {
    post({ type: "error", code: "STREAM_UNAVAILABLE" });
    return;
  }
  var iceServers = [];
  var pc = null;
  var separateAudioSyncGroup = ${nativeAudioSyncSource()};
  var tuneOpusAnswer = ${nativeOpusAnswerSource()};
  // Opus ceiling in kbps for the next answer; 0 answers the offer as given.
  var audioKbps = 0;
  window.ambleSetDesktopAudioKbps = function (value) {
    audioKbps = desktopAudio && typeof value === "number" && value > 0 && value <= 510 ? Math.round(value) : 0;
  };
  var joinSeparatedTracks = ${nativeTrackJoinSource()};
  var audioSeparated = false;
  var separateAudioDeclaration = ${JSON.stringify(`${SEPARATE_AUDIO_DECLARATION}\r\n`)};
  var picture = null;
  var inputChannel = null;
  function reportInputChannel(channel) {
    if (channel === inputChannel)
      post({ type: "input-channel", open: channel.readyState === "open" });
  }
  window.ambleSendDesktopInput = function (event) {
    if (inputChannel && inputChannel.readyState === "open") {
      try {
        inputChannel.send(JSON.stringify(event));
        return;
      } catch (error) {}
    }
    post({ type: "input-unsent", event: event });
  };
  // Never relayed another way: what cannot go on the direct channel is dropped.
  window.ambleSendElevated = function (text) {
    if (!inputChannel || inputChannel.readyState !== "open") return;
    try { inputChannel.send(text); } catch (error) {}
  };
  var mediaActive = true;
  var retired = false;
  var playback = null;
  var readStats = ${nativeStatsReaderSource()};
  var createFreshness = ${nativeFreshnessMonitorSource()};
  window.ambleSetDesktopMediaActive = function (active) { mediaActive = active === true; };
  window.addEventListener && window.addEventListener("pagehide", function () {
    retired = true;
    if (playback) playback.stop();
  });
  function ensurePeer() {
    if (pc) return pc;
    pc = new RTCPeerConnection({ iceServers: iceServers });
    var owner = pc;
    playback = createFreshness({
      readStats: async function () {
        if (retired || !mediaActive || document.hidden === true || owner.connectionState !== "connected") return [];
        var report = (await readStats(owner)).slice(0, 4);
        if (!retired && pc === owner && mediaActive) post({ type: "stats", report: report });
        return report;
      },
      canRecover: function () { return !retired && mediaActive && document.hidden !== true && pc === owner && owner.connectionState === "connected" && !!video.srcObject; },
      reattach: function () {
        var stream = video.srcObject;
        if (!stream || retired || pc !== owner || !mediaActive) return;
        video.srcObject = null;
        video.srcObject = stream;
        updateAudio();
        return video.play();
      },
      onState: function (state) { if (!retired) post({ type: "playback", status: state.status, attempts: state.attempts }); }
    });
    pc.onicecandidate = function (event) {
      if (!event.candidate || !event.candidate.candidate) return;
      var candidate = event.candidate.toJSON();
      var signal = { kind: "candidate", candidate: candidate.candidate };
      if (candidate.sdpMid !== null && candidate.sdpMid !== undefined) signal.sdpMid = candidate.sdpMid;
      if (candidate.sdpMLineIndex !== null && candidate.sdpMLineIndex !== undefined) signal.sdpMLineIndex = candidate.sdpMLineIndex;
      if (candidate.usernameFragment !== null && candidate.usernameFragment !== undefined) signal.usernameFragment = candidate.usernameFragment;
      post({ type: "candidate", signal: signal });
    };
    pc.ondatachannel = function (event) {
      var channel = event.channel;
      if (channel.label !== ${JSON.stringify(DIRECT_INPUT_CHANNEL)}) return;
      inputChannel = channel;
      channel.onopen = function () { reportInputChannel(channel); };
      channel.onclose = function () { reportInputChannel(channel); };
      channel.onmessage = function (message) {
        if (channel !== inputChannel || typeof message.data !== "string") return;
        if (message.data.indexOf('{"type":"elevated-') === 0) {
          if (message.data.length <= ${DIRECT_INPUT_MAX_MESSAGE_LENGTH}) post({ type: "elevated", data: message.data });
          return;
        }
        if (message.data.length > 128) return;
        try {
          var notice = JSON.parse(message.data);
          if (notice && notice.type === "input-protected" && typeof notice.protected === "boolean")
            post({ type: "input-protected", protected: notice.protected });
        } catch (error) {}
      };
      if (channel.readyState === "open") reportInputChannel(channel);
    };
    pc.ontrack = function (event) {
      var stream = event.streams && event.streams[0];
      if (audioSeparated) {
        picture = joinSeparatedTracks(pc.getReceivers(), event, picture);
        stream = picture;
      }
      if (stream) {
        video.srcObject = stream;
        updateAudio();
        if (desktopAudio) post({ type: "audio", available: stream.getAudioTracks().some(function (track) { return track.readyState === "live"; }) });
        var played = video.play();
        if (played && played.catch) played.catch(function () {});
      }
      post({ type: "ready" });
    };
    pc.onconnectionstatechange = function () {
      var state = pc.connectionState;
      if (typeof window.ambleSetDesktopInputActive === "function") window.ambleSetDesktopInputActive(state === "connected");
      if (state === "connected" || state === "disconnected" || state === "failed") {
        post({ type: "state", state: state });
      }
    };
    return pc;
  }
  window.__lyreRemoteAppIce = function (servers) {
    iceServers = Array.isArray(servers) ? servers : [];
  };
  window.__lyreRemoteAppSignal = function (signal) {
    try {
      var peer = ensurePeer();
      if (signal.kind === "offer") {
        var sdp = separateAudioSyncGroup(signal.sdp);
        audioSeparated = sdp !== signal.sdp;
        peer.setRemoteDescription({ type: "offer", sdp: sdp })
          .then(function () { return peer.createAnswer(); })
          .then(function (answer) {
            if (!audioKbps || !answer.sdp) return peer.setLocalDescription(answer);
            return peer.setLocalDescription({ type: "answer", sdp: tuneOpusAnswer(answer.sdp, audioKbps) });
          })
          .then(function () {
            var local = peer.localDescription;
            if (!local || !local.sdp) throw new Error("no local description");
            var reply = audioSeparated ? local.sdp + separateAudioDeclaration : local.sdp;
            post({ type: "answer", signal: { kind: "answer", sdp: reply } });
          })
          .catch(function () { post({ type: "error", code: "STREAM_UNAVAILABLE" }); });
        return;
      }
      if (signal.kind === "candidate") {
        var candidate = { candidate: signal.candidate };
        if (signal.sdpMid !== undefined) candidate.sdpMid = signal.sdpMid;
        if (signal.sdpMLineIndex !== undefined) candidate.sdpMLineIndex = signal.sdpMLineIndex;
        peer.addIceCandidate(candidate).catch(function () {});
      }
    } catch (error) {
      post({ type: "error", code: "STREAM_UNAVAILABLE" });
    }
  };${zoomScript}${controlScript}
})();
</script>
</body>
</html>`;
}
