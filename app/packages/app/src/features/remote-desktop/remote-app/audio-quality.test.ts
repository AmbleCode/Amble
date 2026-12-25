import { describe, expect, test, vi } from "vitest";
import { runInNewContext } from "node:vm";
import { nativePeerPage } from "./native-peer";
import {
  REMOTE_AUDIO_KBPS,
  applyRemoteSignal,
  nativeStatsReaderSource,
  remoteAudioKbps,
  sanitizeInboundAudioStats,
  tuneOpusAnswer,
} from "./signals";
import type { RemotePeer } from "./signals";
import { describeAudioMetrics, readStreamQuality } from "./stream-quality";

// The answer Chromium 152 (Electron 44) produced on the measuring machine, trimmed to the audio part.
const chromiumAudio = [
  "m=audio 9 UDP/TLS/RTP/SAVPF 111 63 9 0 8 13 110 126",
  "a=rtpmap:111 opus/48000/2",
  "a=rtcp-fb:111 transport-cc",
  "a=fmtp:111 minptime=10;useinbandfec=1",
  "a=rtpmap:63 red/48000/2",
  "a=fmtp:63 111/111",
  "a=rtpmap:9 G722/8000",
].join("\r\n");
const answer = [
  "v=0",
  "m=video 9 UDP/TLS/RTP/SAVPF 96",
  "a=fmtp:96 profile-level-id=42e01f",
  chromiumAudio,
  "",
].join("\r\n");

describe("tuneOpusAnswer", () => {
  test("asks for stereo and a bitrate on the Opus line only", () => {
    const tuned = tuneOpusAnswer(answer, 128);
    expect(tuned).toContain(
      "a=fmtp:111 minptime=10;useinbandfec=1;stereo=1;sprop-stereo=1;maxaveragebitrate=128000",
    );
    // Nothing else moves: video, red, G722 and the line order.
    expect(tuned.replace(/;stereo=1;sprop-stereo=1;maxaveragebitrate=128000/, "")).toBe(answer);
    expect(tuned).toContain("a=fmtp:96 profile-level-id=42e01f\r\n");
    expect(tuned).toContain("a=fmtp:63 111/111\r\n");
  });

  test("replaces earlier values instead of repeating them", () => {
    const once = tuneOpusAnswer(answer, 64);
    const twice = tuneOpusAnswer(once, 256);
    expect(twice).toContain("maxaveragebitrate=256000");
    expect(twice).not.toContain("maxaveragebitrate=64000");
    expect(twice.match(/stereo=1/g)?.length).toBe(2); // stereo and sprop-stereo, once each
    const withOld = answer.replace("minptime=10;", "stereo=0;maxaveragebitrate=8000;minptime=10;");
    const fixed = tuneOpusAnswer(withOld, 64);
    expect(fixed).toContain(
      "a=fmtp:111 minptime=10;useinbandfec=1;stereo=1;sprop-stereo=1;maxaveragebitrate=64000",
    );
    expect(fixed).not.toContain("stereo=0");
  });

  test("adds a format line when the codec has none", () => {
    const bare = "m=audio 9 RTP/AVP 111\r\na=rtpmap:111 opus/48000/2\r\na=sendrecv\r\n";
    expect(tuneOpusAnswer(bare, 64)).toBe(
      "m=audio 9 RTP/AVP 111\r\na=rtpmap:111 opus/48000/2\r\n" +
        "a=fmtp:111 stereo=1;sprop-stereo=1;maxaveragebitrate=64000\r\na=sendrecv\r\n",
    );
  });

  test("leaves answers it cannot improve exactly as they are", () => {
    expect(tuneOpusAnswer(answer, 0)).toBe(answer);
    expect(tuneOpusAnswer(answer, -5)).toBe(answer);
    expect(tuneOpusAnswer(answer, Number.NaN)).toBe(answer);
    expect(tuneOpusAnswer(answer, 600)).toBe(answer);
    const noOpus = "m=audio 9 RTP/AVP 0\r\na=rtpmap:0 PCMU/8000\r\n";
    expect(tuneOpusAnswer(noOpus, 128)).toBe(noOpus);
    // An Opus-named line in a video section is not audio.
    const odd = "m=video 9 RTP/AVP 96\r\na=rtpmap:96 opus/48000/2\r\na=fmtp:96 x=1\r\n";
    expect(tuneOpusAnswer(odd, 128)).toBe(odd);
  });

  test("tiers map to the measured ceilings and the default asks for nothing", () => {
    expect(REMOTE_AUDIO_KBPS).toEqual({ stereo: 64, high: 128, highest: 256 });
    expect(remoteAudioKbps("default")).toBe(0);
    expect(remoteAudioKbps(undefined)).toBe(0);
    expect(remoteAudioKbps("high")).toBe(128);
  });
});

describe("answering with an audio quality", () => {
  const peerFor = () => {
    const peer = {
      setRemoteDescription: vi.fn(async () => {}),
      createAnswer: vi.fn(async () => ({ sdp: answer })),
      setLocalDescription: vi.fn(async () => {}),
      localDescription: null,
    } as unknown as RemotePeer;
    return peer;
  };

  test("the default answers exactly as before", async () => {
    const peer = peerFor();
    const reply = await applyRemoteSignal(peer, { kind: "offer", sdp: "offer" });
    expect(reply).toEqual({ kind: "answer", sdp: answer });
    expect(peer.setLocalDescription).toHaveBeenCalledWith({ type: "answer", sdp: answer });
    const named = peerFor();
    await applyRemoteSignal(named, { kind: "offer", sdp: "offer" }, { audioQuality: "default" });
    expect(named.setLocalDescription).toHaveBeenCalledWith({ type: "answer", sdp: answer });
  });

  test("a tier is applied to the local description and to the answer sent", async () => {
    const peer = peerFor();
    const reply = await applyRemoteSignal(
      peer,
      { kind: "offer", sdp: "offer" },
      { audioQuality: "high" },
    );
    const tuned = tuneOpusAnswer(answer, 128);
    expect(reply).toEqual({ kind: "answer", sdp: tuned });
    expect(peer.setLocalDescription).toHaveBeenCalledWith({ type: "answer", sdp: tuned });
  });
});

describe("the native page", () => {
  const run = () => {
    const video = { muted: true, srcObject: null as unknown, play: () => Promise.resolve() };
    const posts: Array<{ type: string; signal?: { sdp: string } }> = [];
    let local = "";
    const window = {
      ReactNativeWebView: { postMessage: (text: string) => posts.push(JSON.parse(text)) },
    } as unknown as Record<string, unknown> & {
      __ambleRemoteAppSignal(signal: { kind: string; sdp: string }): void;
      ambleSetDesktopAudioKbps(value: unknown): void;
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
        return {
          setRemoteDescription: async () => {},
          createAnswer: async () => ({ type: "answer", sdp: answer }),
          setLocalDescription: async (description: { sdp: string }) => {
            local = description.sdp;
          },
          get localDescription() {
            return { sdp: local };
          },
          getReceivers: () => [],
        };
      },
    });
    return { window, posts, sent: () => local };
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  test("answers untouched until a quality is set, then asks for stereo at that ceiling", async () => {
    const first = run();
    first.window.__ambleRemoteAppSignal({ kind: "offer", sdp: "offer" });
    await settle();
    expect(first.sent()).toBe(answer);

    const tuned = run();
    tuned.window.ambleSetDesktopAudioKbps(128);
    tuned.window.__ambleRemoteAppSignal({ kind: "offer", sdp: "offer" });
    await settle();
    expect(tuned.sent()).toBe(tuneOpusAnswer(answer, 128));
    expect(tuned.posts.find((item) => item.type === "answer")?.signal?.sdp).toBe(tuned.sent());

    const refused = run();
    for (const value of [0, -1, 511, "128", null, Number.NaN]) {
      refused.window.ambleSetDesktopAudioKbps(value);
      refused.window.__ambleRemoteAppSignal({ kind: "offer", sdp: "offer" });
      await settle();
      expect(refused.sent()).toBe(answer);
    }
  });

  test("an app stream page, which has no audio option, never changes the answer", async () => {
    const script = nativePeerPage({ control: false }).match(/<script>([\s\S]*?)<\/script>/)![1]!;
    const window = { ReactNativeWebView: { postMessage: () => {} } } as unknown as Record<
      string,
      unknown
    > & {
      ambleSetDesktopAudioKbps(value: unknown): void;
      __ambleRemoteAppSignal(signal: { kind: string; sdp: string }): void;
    };
    let local = "";
    runInNewContext(script, {
      document: {
        hidden: false,
        getElementById: () => ({ muted: true, play: () => Promise.resolve() }),
        addEventListener: () => {},
      },
      window,
      setTimeout: () => 1,
      clearTimeout: () => undefined,
      RTCPeerConnection: function () {
        return {
          setRemoteDescription: async () => {},
          createAnswer: async () => ({ type: "answer", sdp: answer }),
          setLocalDescription: async (description: { sdp: string }) => {
            local = description.sdp;
          },
          get localDescription() {
            return { sdp: local };
          },
          getReceivers: () => [],
        };
      },
    });
    window.ambleSetDesktopAudioKbps(256);
    window.__ambleRemoteAppSignal({ kind: "offer", sdp: "offer" });
    await settle();
    expect(local).toBe(answer);
  });
});

const audioInbound = (overrides: Record<string, unknown> = {}) => ({
  id: "inbound-audio",
  type: "inbound-rtp",
  kind: "audio",
  ssrc: 7,
  codecId: "codec-audio",
  bytesReceived: 1000,
  packetsReceived: 50,
  packetsLost: 0,
  jitter: 0.004,
  ...overrides,
});
const opusCodec = { id: "codec-audio", type: "codec", mimeType: "audio/opus", channels: 2 };
const videoInbound = {
  id: "inbound-video",
  type: "inbound-rtp",
  kind: "video",
  bytesReceived: 5000,
  framesDecoded: 10,
  streamKey: 3,
};

describe("audio statistics", () => {
  test("keeps only bounded audio numbers and the codec family", () => {
    const report = new Map<string, unknown>([
      ["a", audioInbound({ secret: "x", remoteId: "r" })],
      ["c", opusCodec],
    ]);
    const [stat, ...rest] = sanitizeInboundAudioStats(report);
    expect(rest).toEqual([]);
    expect(stat).toEqual({
      type: "inbound-rtp",
      kind: "audio",
      streamKey: expect.any(Number),
      codec: "opus",
      bytesReceived: 1000,
      packetsReceived: 50,
      packetsLost: 0,
      jitter: 0.004,
    });
  });

  test("drops impossible values, remote reports and other kinds", () => {
    const report = [
      ["v", videoInbound],
      ["r", audioInbound({ id: "r", isRemote: true })],
      ["b", audioInbound({ id: "b", bytesReceived: -1, packetsLost: Number.NaN, jitter: "1" })],
    ] as const;
    const stats = sanitizeInboundAudioStats(report);
    expect(stats).toHaveLength(1);
    expect(stats[0]).not.toHaveProperty("bytesReceived");
    expect(stats[0]).not.toHaveProperty("packetsLost");
    expect(stats[0]).not.toHaveProperty("jitter");
    expect(sanitizeInboundAudioStats([])).toEqual([]);
  });

  test("the native reader returns video and audio from one report", async () => {
    const reader = runInNewContext(nativeStatsReaderSource()) as (peer: {
      getStats(): Promise<Map<string, unknown>>;
    }) => Promise<Array<{ kind: string; codec?: string }>>;
    const out = await reader({
      getStats: async () =>
        new Map<string, unknown>([
          ["v", videoInbound],
          ["a", audioInbound()],
          ["c", opusCodec],
        ]),
    });
    expect(out.map((item) => item.kind).sort()).toEqual(["audio", "video"]);
    expect(out.find((item) => item.kind === "audio")?.codec).toBe("opus");
  });

  const sample = (atMs: number, bytes: number, packets: number, lost: number, key = 1) =>
    readStreamQuality(
      [
        { ...videoInbound, streamKey: 9 },
        {
          type: "inbound-rtp",
          kind: "audio",
          streamKey: key,
          codec: "opus",
          bytesReceived: bytes,
          packetsReceived: packets,
          packetsLost: lost,
        },
      ],
      atMs,
      null,
    );

  test("measures audio bitrate and loss between two samples of the same stream", () => {
    const first = sample(0, 0, 0, 0)!;
    const second = readStreamQuality(
      [
        { ...videoInbound, streamKey: 9 },
        {
          type: "inbound-rtp",
          kind: "audio",
          streamKey: 1,
          codec: "opus",
          bytesReceived: 16_000,
          packetsReceived: 95,
          packetsLost: 5,
        },
      ],
      2_000,
      first.counters,
    )!;
    expect(first.metrics.audio).toEqual({ codec: "opus" });
    expect(second.metrics.audio).toEqual({ codec: "opus", bitrateKbps: 64, packetLossPercent: 5 });
  });

  test("a new audio stream restarts the rates", () => {
    const first = sample(0, 0, 0, 0, 1)!;
    const next = sample(2_000, 99_999, 500, 0, 2);
    const reused = readStreamQuality(
      [
        { ...videoInbound, streamKey: 9 },
        { type: "inbound-rtp", kind: "audio", streamKey: 2, codec: "opus", bytesReceived: 99_999 },
      ],
      2_000,
      first.counters,
    )!;
    expect(next?.metrics.audio?.bitrateKbps).toBeUndefined();
    expect(reused.metrics.audio?.bitrateKbps).toBeUndefined();
  });

  test("no audio stat means no audio metrics", () => {
    const result = readStreamQuality([{ ...videoInbound, streamKey: 9 }], 0, null)!;
    expect(result.metrics.audio).toBeUndefined();
  });

  test("describes only what was measured", () => {
    expect(describeAudioMetrics(undefined)).toBeNull();
    expect(describeAudioMetrics({})).toBeNull();
    expect(describeAudioMetrics({ codec: "opus" })).toBe("Audio Opus");
    expect(describeAudioMetrics({ codec: "opus", bitrateKbps: 64, packetLossPercent: 0 })).toBe(
      "Audio Opus 64 kbps 0% loss",
    );
    expect(describeAudioMetrics({ bitrateKbps: 31 })).toBe("Audio 31 kbps");
  });
});
