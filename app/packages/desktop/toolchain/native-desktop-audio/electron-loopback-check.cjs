// Isolated native acceptance: actual authored capture page, helper and WebRTC.
// Run with Electron after desktop TypeScript build + native helper build.
// No daemon, saved user profile, remote service, OS input or PCM persistence.
const { app, BrowserWindow, desktopCapturer, ipcMain } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  createElectronCaptureWindowFactory,
} = require("../../dist/features/remote-desktop/stream-relay/electron-capture-window.js");
const {
  createSystemAudioCapture,
} = require("../../dist/features/remote-desktop/stream-relay/system-audio.js");
const { StreamSignalSchema } = require("@amble/protocol/remote-desktop");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "amble-audio-loopback-"));
app.setPath("userData", path.join(temp, "profile"));
app.commandLine.appendSwitch("no-proxy-server");
let capture, viewer, helper;
let received = null;
let pcmPackets = 0;
let pcmAcknowledgements = 0;
let ended = false;
let stopped = false;
let timedOut;
function finish(code, token) {
  if (stopped) return;
  stopped = true;
  clearTimeout(timedOut);
  capture?.close();
  if (viewer && !viewer.isDestroyed()) viewer.destroy();
  process.stdout.write(JSON.stringify({ result: token, ...received }) + "\n");
  // Allow the owned helper's EOF/SIGTERM cleanup before quitting Electron.
  setTimeout(() => app.exit(code), 1100);
}
app.on("will-quit", () => {
  capture?.close();
  helper?.kill();
});
process.on("exit", () => {
  fs.rmSync(temp, { recursive: true, force: true });
});
app
  .whenReady()
  .then(async () => {
    if (process.platform !== "darwin") throw new Error("TEST_MACOS_REQUIRED");
    const displayId = process.env.AMBLE_AUDIO_TEST_DISPLAY_ID;
    if (!displayId || !/^[1-9]\d{0,9}$/.test(displayId)) throw new Error("TEST_DISPLAY_REQUIRED");
    const sources = await desktopCapturer.getSources({ types: ["screen"] });
    const matches = sources.filter((source) => source.display_id === displayId);
    if (matches.length !== 1) throw new Error("TEST_DISPLAY_UNAVAILABLE");
    viewer = new BrowserWindow({
      show: false,
      webPreferences: {
        nodeIntegration: true,
        contextIsolation: false,
        backgroundThrottling: false,
        autoplayPolicy: "no-user-gesture-required",
        partition: "amble-audio-loopback-viewer",
      },
    });
    const viewerPage = path.join(temp, "viewer.html");
    fs.writeFileSync(
      viewerPage,
      `<!doctype html><video autoplay muted playsinline></video><script>
const { ipcRenderer } = require("electron");
const video = document.querySelector("video");
const pc = new RTCPeerConnection({ iceServers: [] });
let answered = false;
const candidates = [];
pc.ontrack = ({ streams }) => { if (streams[0]) { video.srcObject = streams[0]; video.play().catch(() => {}); } };
pc.onicecandidate = ({ candidate }) => { if (candidate?.candidate) { const c = candidate.toJSON(); ipcRenderer.send("amble:audio-test.signal", { kind: "candidate", candidate: c.candidate, ...(c.sdpMid != null ? { sdpMid: c.sdpMid } : {}), ...(c.sdpMLineIndex != null ? { sdpMLineIndex: c.sdpMLineIndex } : {}) }); } };
ipcRenderer.on("amble:audio-test.signal", async (_event, signal) => {
  try {
    if (signal.kind === "offer") {
      await pc.setRemoteDescription({ type: "offer", sdp: signal.sdp });
      for (const candidate of candidates.splice(0)) await pc.addIceCandidate(candidate);
      answered = true;
      await pc.setLocalDescription(await pc.createAnswer());
      ipcRenderer.send("amble:audio-test.signal", { kind: "answer", sdp: pc.localDescription.sdp });
    } else if (signal.kind === "candidate") {
      const candidate = { ...signal }; delete candidate.kind;
      if (answered) await pc.addIceCandidate(candidate); else if (candidates.length < 32) candidates.push(candidate);
    }
  } catch { ipcRenderer.send("amble:audio-test.failed"); }
});
const timer = setInterval(async () => {
  const stats = await pc.getStats();
  let audioBytes = 0, videoFrames = 0;
  for (const item of stats.values()) {
    if (item.type !== "inbound-rtp") continue;
    if (item.kind === "audio") audioBytes += item.bytesReceived || 0;
    if (item.kind === "video") videoFrames += item.framesDecoded || 0;
  }
  const stream = video.srcObject;
  if (audioBytes > 0 && videoFrames > 0 && stream?.getAudioTracks().length === 1) {
    ipcRenderer.send("amble:audio-test.received", { audioBytes, videoFrames, audioTracks: stream.getAudioTracks().length, videoTracks: stream.getVideoTracks().length });
  }
}, 100);
window.addEventListener("beforeunload", () => { clearInterval(timer); pc.close(); });
</script>`,
    );
    await viewer.loadFile(viewerPage);
    capture = await createElectronCaptureWindowFactory({
      createAudio: (options) => {
        const audio = createSystemAudioCapture({
          ...options,
          send: (packet) => {
            pcmPackets++;
            options.send(packet);
          },
          spawnHelper: (_ignored, selected) => {
            helper = spawn(path.join(__dirname, "runtime", "amble-audio"), [selected], {
              stdio: ["pipe", "pipe", "pipe"],
            });
            return helper;
          },
        });
        return {
          start: () => audio.start(),
          close: () => audio.close(),
          ack: (sequence) => {
            pcmAcknowledgements++;
            audio.ack(sequence);
          },
        };
      },
    }).create();
    ipcMain.on("amble:audio-test.signal", (event, raw) => {
      if (event.sender !== viewer.webContents || stopped) return;
      const signal = StreamSignalSchema.safeParse(raw);
      if (signal.success) capture.sendSignal(signal.data);
    });
    ipcMain.on("amble:audio-test.failed", (event) => {
      if (event.sender === viewer.webContents) finish(1, "TEST_PEER_FAILED");
    });
    ipcMain.on("amble:audio-test.received", (event, raw) => {
      if (
        event.sender !== viewer.webContents ||
        received ||
        stopped ||
        pcmPackets === 0 ||
        pcmAcknowledgements === 0
      )
        return;
      if (
        !raw ||
        !Number.isSafeInteger(raw.audioBytes) ||
        !Number.isSafeInteger(raw.videoFrames) ||
        raw.audioTracks !== 1 ||
        raw.videoTracks !== 1
      )
        return finish(1, "TEST_TRACKS_INVALID");
      received = {
        pcmPackets,
        pcmAcknowledgements,
        audioBytes: raw.audioBytes,
        videoFrames: raw.videoFrames,
        audioTracks: raw.audioTracks,
        videoTracks: raw.videoTracks,
      };
      // Losing the real helper must retire the existing capture session.
      helper.kill("SIGTERM");
    });
    capture.onSignal((signal) => {
      if (!stopped) viewer.webContents.send("amble:audio-test.signal", signal);
    });
    capture.on("capture.failed", () => finish(1, "TEST_CAPTURE_FAILED"));
    capture.on("capture.ended", () => {
      ended = true;
      finish(
        received ? 0 : 1,
        received ? "passed-helper-loss-retires-capture" : "TEST_CAPTURE_ENDED",
      );
    });
    capture.selectSource(matches[0].id, displayId);
    capture.setLimits({ maxWidth: 1280, maxHeight: 720, maxFrameRate: 15, maxBitrateKbps: 2000 });
    timedOut = setTimeout(
      () => finish(1, ended ? "TEST_ENDED_TIMEOUT" : "TEST_MEDIA_TIMEOUT"),
      20000,
    );
    return capture.load();
  })
  .catch(() => finish(1, "TEST_SETUP_FAILED"));
