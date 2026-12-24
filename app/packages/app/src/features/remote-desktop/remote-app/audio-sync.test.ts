import { afterEach, describe, expect, test, vi } from "vitest";
import { runInNewContext } from "node:vm";
import { nativePeerPage } from "./native-peer";
import { applyRemoteSignal, createWebRtcPeer, separateAudioSyncGroup } from "./signals";
import type { RemotePeer } from "./signals";

const section = (kind: string, stream: string) =>
  [
    `m=${kind} 9 UDP/TLS/RTP/SAVPF 96`,
    `a=msid:${stream} ${kind}-track`,
    `a=ssrc:1 msid:${stream} ${kind}-track`,
    "",
  ].join("\r\n");
const offer = `v=0\r\n${section("video", "screen")}${section("audio", "screen")}`;

interface FakeTrack {
  kind: string;
}
function fakeStream() {
  const tracks = new Set<FakeTrack>();
  return {
    tracks,
    addTrack: (track: FakeTrack) => void tracks.add(track),
    getAudioTracks: () => Array.from(tracks).filter((track) => track.kind === "audio"),
  };
}

describe("separate audio sync group", () => {
  afterEach(() => vi.unstubAllGlobals());

  test("gives only the audio section its own stream id", () => {
    expect(separateAudioSyncGroup(offer)).toBe(
      `v=0\r\n${section("video", "screen")}${section("audio", "screen").replaceAll(
        "msid:screen ",
        "msid:screen-audio ",
      )}`,
    );
    const long = "s".repeat(64);
    const rewritten = separateAudioSyncGroup(
      `v=0\r\n${section("video", long)}${section("audio", long)}`,
    );
    expect(rewritten).toContain(`msid:${"s".repeat(58)}-audio `);
  });

  test("leaves offers without shared audio untouched", () => {
    for (const sdp of [
      "offer",
      `v=0\r\n${section("video", "screen")}`,
      `v=0\r\n${section("video", "screen")}${section("audio", "voice")}`,
      `v=0\r\n${section("video", "-")}${section("audio", "-")}`,
    ])
      expect(separateAudioSyncGroup(sdp)).toBe(sdp);
  });

  test.each([
    ["video", "audio"],
    ["audio", "video"],
  ])("the browser peer still plays one stream when %s arrives first", async (first, second) => {
    const picture = fakeStream();
    const sound = fakeStream();
    const events = {
      video: { track: { kind: "video" }, streams: [picture] },
      audio: { track: { kind: "audio" }, streams: [sound] },
    } as const;
    const applied = vi.fn(async (_description: { sdp: string }) => {});
    const browserPeer = {
      ontrack: null as ((event: unknown) => void) | null,
      setRemoteDescription: applied,
      getReceivers: () => [{ track: events.video.track }, { track: events.audio.track }],
    };
    vi.stubGlobal("RTCPeerConnection", function FakeRTCPeerConnection() {
      return browserPeer;
    });
    const peer = createWebRtcPeer()!;
    const handler = vi.fn();
    peer.setTrackHandler(handler);
    await peer.setRemoteDescription({ type: "offer", sdp: offer });
    expect(applied.mock.calls[0]![0].sdp).toContain("msid:screen-audio ");
    for (const kind of [first, second]) browserPeer.ontrack?.(events[kind as "video" | "audio"]);
    for (const [event] of handler.mock.calls) expect(event.streams).toEqual([picture]);
    // The viewer still hears about each track once.
    expect(handler).toHaveBeenCalledTimes(2);
    expect(picture.getAudioTracks()).toEqual([events.audio.track]);
  });

  test("only an answer to a shared audio offer declares separate audio", async () => {
    const peer = {
      setRemoteDescription: async () => {},
      createAnswer: async () => ({ sdp: "answer\r\n" }),
      setLocalDescription: vi.fn(async () => {}),
      localDescription: null,
    } as unknown as RemotePeer;
    await expect(applyRemoteSignal(peer, { kind: "offer", sdp: offer })).resolves.toEqual({
      kind: "answer",
      sdp: "answer\r\na=x-amble-separate-audio\r\n",
    });
    // The local description stays exactly what the browser produced.
    expect(peer.setLocalDescription).toHaveBeenCalledWith({ type: "answer", sdp: "answer\r\n" });
    await expect(applyRemoteSignal(peer, { kind: "offer", sdp: "offer" })).resolves.toEqual({
      kind: "answer",
      sdp: "answer\r\n",
    });
  });

  test("the native page applies the same offer rewrite and joins both tracks", () => {
    const video = { muted: true, srcObject: null as unknown, play: () => Promise.resolve() };
    const picture = fakeStream();
    const videoTrack = { kind: "video" };
    const audioTrack = { kind: "audio", readyState: "live" };
    let applied = "";
    let peer!: { ontrack?: (event: unknown) => void };
    const window = { ReactNativeWebView: { postMessage: () => {} } } as {
      ReactNativeWebView: { postMessage(): void };
      __ambleRemoteAppSignal(signal: { kind: string; sdp: string }): void;
    };
    const script = nativePeerPage({ control: false, audio: true }).match(
      /<script>([\s\S]*?)<\/script>/,
    )![1]!;
    runInNewContext(script, {
      document: { hidden: false, getElementById: () => video, addEventListener: () => {} },
      window,
      setTimeout: () => 1,
      clearTimeout: () => undefined,
      RTCPeerConnection: function () {
        peer = {
          setRemoteDescription: (description: { sdp: string }) => {
            applied = description.sdp;
            return new Promise(() => {});
          },
          getReceivers: () => [{ track: videoTrack }, { track: audioTrack }],
        } as typeof peer;
        return peer;
      },
    });
    window.__ambleRemoteAppSignal({ kind: "offer", sdp: offer });
    expect(applied).toBe(separateAudioSyncGroup(offer));
    peer.ontrack?.({ track: videoTrack, streams: [picture] });
    peer.ontrack?.({ track: audioTrack, streams: [fakeStream()] });
    expect(video.srcObject).toBe(picture);
    expect(picture.getAudioTracks()).toEqual([audioTrack]);
  });
});
