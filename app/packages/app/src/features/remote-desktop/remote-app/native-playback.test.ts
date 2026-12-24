import { runInNewContext } from "node:vm";
import { expect, test, vi } from "vitest";
import { nativePeerPage, parseNativePeerMessage } from "./native-peer";

test("authored native page sanitizes metrics and bounds same-stream recovery through disposal", async () => {
  let now = 0;
  let bytes = 100;
  let frames = 10;
  const timers = new Map<number, () => void>();
  let sequence = 0;
  const messages: string[] = [];
  const handlers = new Map<string, () => void>();
  const stream = { getAudioTracks: () => [] };
  const video = { srcObject: null as unknown, play: vi.fn(async () => undefined) };
  const peer = {
    connectionState: "connected",
    getStats: vi.fn(
      async () =>
        new Map([
          [
            "private-track-id",
            {
              type: "inbound-rtp",
              kind: "video",
              bytesReceived: bytes,
              framesDecoded: frames,
              frameWidth: 1920,
              frameHeight: 1080,
              address: "192.168.1.2",
              codecId: "codec-private",
            },
          ],
          ["codec-private", { type: "codec", mimeType: "video/VP8" }],
        ]),
    ),
    setRemoteDescription: () => new Promise(() => {}),
    ontrack: undefined as undefined | ((event: { streams: unknown[] }) => void),
  };
  const window = {
    ReactNativeWebView: { postMessage: (raw: string) => messages.push(raw) },
    addEventListener: (name: string, callback: () => void) => handlers.set(name, callback),
    __ambleRemoteAppSignal: (_signal: object) => {},
    ambleSetDesktopMediaActive: (_active: boolean) => {},
  };
  runInNewContext(nativePeerPage({ control: false }).match(/<script>([\s\S]*?)<\/script>/)![1], {
    window,
    document: { hidden: false, getElementById: () => video, addEventListener: () => {} },
    RTCPeerConnection: function () {
      return peer;
    },
    Date: { now: () => now },
    setTimeout: (callback: () => void) => {
      timers.set(++sequence, callback);
      return sequence;
    },
    clearTimeout: (id: number) => timers.delete(id),
  });
  const settle = async () => {
    for (let index = 0; index < 12; index++) await Promise.resolve();
  };
  window.__ambleRemoteAppSignal({ kind: "offer", sdp: "offer" });
  peer.ontrack?.({ streams: [stream] });
  await settle();
  const tick = async () => {
    now += 2000;
    bytes += 100;
    const callbacks = [...timers.values()];
    timers.clear();
    callbacks.forEach((callback) => callback());
    await settle();
  };
  for (let index = 0; index < 6; index++) await tick();
  expect(video.play).toHaveBeenCalledTimes(2);
  expect(video.srcObject).toBe(stream);
  frames++;
  await tick();
  for (let index = 0; index < 20; index++) await tick();
  expect(video.play).toHaveBeenCalledTimes(3);
  expect(messages.some((raw) => JSON.parse(raw).status === "exhausted")).toBe(true);
  expect(messages.join(" ")).not.toMatch(/192\.168\.1\.2|private-track-id|codec-private/);
  expect(messages.every((raw) => parseNativePeerMessage(raw) !== null)).toBe(true);
  window.ambleSetDesktopMediaActive(false);
  const reads = peer.getStats.mock.calls.length;
  await tick();
  expect(peer.getStats.mock.calls).toHaveLength(reads);
  handlers.get("pagehide")?.();
  expect(timers.size).toBe(0);
});

test("native metrics bridge rejects addresses, unknown fields and unbounded counters", () => {
  const report = [{ type: "inbound-rtp", kind: "video", streamKey: 1, framesDecoded: 10 }];
  expect(parseNativePeerMessage(JSON.stringify({ type: "stats", report }))).not.toBeNull();
  for (const patch of [
    { address: "192.168.1.2" },
    { framesDecoded: -1 },
    { framesDecoded: 2 ** 41 },
  ]) {
    expect(
      parseNativePeerMessage(
        JSON.stringify({ type: "stats", report: [{ ...report[0], ...patch }] }),
      ),
    ).toBeNull();
  }
});
