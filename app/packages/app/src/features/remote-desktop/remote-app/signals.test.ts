import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyRemoteSignal,
  createWebRtcPeer,
  nativeStatsSanitizerSource,
  sanitizeInboundVideoStats,
  toStreamCandidate,
} from "./signals";
import type { RemotePeer } from "./signals";

function fakePeer() {
  const remoteDescriptions: unknown[] = [];
  const localDescriptions: unknown[] = [];
  const candidates: unknown[] = [];
  const peer: RemotePeer = {
    setRemoteDescription: vi.fn(async (description) => {
      remoteDescriptions.push(description);
    }),
    createAnswer: vi.fn(async () => ({ type: "answer" as const, sdp: "answer-sdp" })),
    setLocalDescription: vi.fn(async (description) => {
      localDescriptions.push(description);
    }),
    addIceCandidate: vi.fn(async (candidate) => {
      candidates.push(candidate);
    }),
    localDescription: null,
    setIceCandidateHandler: vi.fn(),
    setTrackHandler: vi.fn(),
    close: vi.fn(),
  };
  return { peer, remoteDescriptions, localDescriptions, candidates };
}

const videoInbound = (overrides: Record<string, unknown> = {}) => ({
  id: "inbound-video",
  type: "inbound-rtp",
  kind: "video",
  bytesReceived: 123,
  framesDecoded: 2,
  framesRendered: 2,
  packetsReceived: 10,
  packetsLost: 1,
  frameWidth: 800,
  frameHeight: 450,
  framesPerSecond: 30,
  jitter: 0.02,
  jitterBufferDelay: 0.6,
  jitterBufferEmittedCount: 60,
  totalDecodeTime: 0.12,
  codecId: "codec-1",
  ...overrides,
});

function unsupported(): never {
  throw new Error("unsupported");
}

describe("remote app signaling", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("forwards real browser ICE candidates without sending end-of-candidates markers", () => {
    class BrowserPeer {
      onicecandidate: ((event: { candidate: { candidate: string } | null }) => void) | null = null;
    }
    const browserPeer = new BrowserPeer();
    function FakeRTCPeerConnection() {
      return browserPeer;
    }
    vi.stubGlobal("RTCPeerConnection", FakeRTCPeerConnection);
    const handler = vi.fn();
    createWebRtcPeer()?.setIceCandidateHandler(handler);
    browserPeer.onicecandidate?.({ candidate: { candidate: "candidate:1" } });
    browserPeer.onicecandidate?.({ candidate: { candidate: "" } });
    browserPeer.onicecandidate?.({ candidate: null });
    expect(handler).toHaveBeenCalledExactlyOnceWith({ candidate: { candidate: "candidate:1" } });
  });

  it("reduces a browser stats report to bounded enumerable values", () => {
    const sanitized = sanitizeInboundVideoStats(
      new Map<string, unknown>([
        [
          "candidate",
          {
            id: "candidate",
            type: "local-candidate",
            candidateType: "host",
            ip: "private-address",
          },
        ],
        [
          "remote",
          {
            id: "remote",
            type: "remote-candidate",
            candidateType: "host",
            ip: "private-address",
            address: "10.0.0.4",
          },
        ],
        ["codec", { id: "codec-1", type: "codec", mimeType: "video/VP8" }],
        [
          "pair",
          {
            id: "pair",
            type: "candidate-pair",
            state: "succeeded",
            nominated: true,
            localCandidateId: "candidate",
            remoteCandidateId: "remote",
            currentRoundTripTime: 0.0452,
          },
        ],
        ["transport", { id: "transport", type: "transport", selectedCandidatePairId: "pair" }],
        [videoInbound().id, videoInbound({ decoderImplementation: "libvpx" })],
      ]),
    );
    expect(sanitized).toEqual([
      {
        type: "inbound-rtp",
        kind: "video",
        streamKey: expect.any(Number),
        bytesReceived: 123,
        framesDecoded: 2,
        framesRendered: 2,
        packetsReceived: 10,
        packetsLost: 1,
        frameWidth: 800,
        frameHeight: 450,
        framesPerSecond: 30,
        jitter: 0.02,
        jitterBufferDelay: 0.6,
        jitterBufferEmittedCount: 60,
        totalDecodeTime: 0.12,
        roundTripTimeMs: 45.2,
        route: "direct",
        codec: "vp8",
        decoder: "software",
      },
    ]);
    const serialized = JSON.stringify(sanitized);
    expect(serialized).not.toContain("private-address");
    expect(serialized).not.toContain("10.0.0.4");
    expect(serialized).not.toContain("libvpx");
  });

  it("reports the relayed path and drops unusable or unbounded values", () => {
    const sanitized = sanitizeInboundVideoStats(
      new Map<string, unknown>([
        ["local", { id: "local", type: "local-candidate", candidateType: "relay", ip: "10.0.0.9" }],
        ["remote", { id: "remote", type: "remote-candidate", candidateType: "host" }],
        [
          "pair",
          {
            id: "pair",
            type: "candidate-pair",
            state: "succeeded",
            nominated: true,
            localCandidateId: "local",
            remoteCandidateId: "remote",
            currentRoundTripTime: "not-a-number",
          },
        ],
        ["codec", { id: "codec-1", type: "codec", mimeType: "video/x-unknown" }],
        [
          videoInbound().id,
          videoInbound({
            framesPerSecond: "30",
            jitter: -1,
            frameWidth: 999_999,
            codecId: "codec-1",
            framesDecoded: Number.POSITIVE_INFINITY,
          }),
        ],
      ]),
    );
    expect(sanitized).toEqual([
      {
        type: "inbound-rtp",
        kind: "video",
        streamKey: expect.any(Number),
        bytesReceived: 123,
        framesRendered: 2,
        packetsReceived: 10,
        packetsLost: 1,
        frameHeight: 450,
        jitterBufferDelay: 0.6,
        jitterBufferEmittedCount: 60,
        totalDecodeTime: 0.12,
        route: "relay",
      },
    ]);
    expect(JSON.stringify(sanitized)).not.toContain("10.0.0.9");
  });

  it("falls back to the nominated pair when no transport selects one", () => {
    const sanitized = sanitizeInboundVideoStats(
      new Map<string, unknown>([
        ["local", { id: "local", type: "local-candidate", candidateType: "srflx" }],
        [
          "pair",
          {
            id: "pair",
            type: "candidate-pair",
            state: "succeeded",
            nominated: true,
            localCandidateId: "local",
            remoteCandidateId: "missing",
            currentRoundTripTime: 0.12,
          },
        ],
        [videoInbound().id, videoInbound({ codecId: undefined })],
      ]),
    );
    expect(sanitized[0]).toMatchObject({ roundTripTimeMs: 120 });
    expect(sanitized[0]?.route).toBeUndefined();
    expect(sanitized[0]?.codec).toBeUndefined();
  });

  it("never presents the local decoder as the host encoder", () => {
    const sanitizeWith = (codec: Record<string, unknown>, extra: Array<[string, unknown]> = []) =>
      sanitizeInboundVideoStats(
        new Map<string, unknown>([
          ["codec", { id: "codec-1", type: "codec", mimeType: codec.mimeType }],
          [
            videoInbound().id,
            videoInbound({
              codecId: "codec-1",
              decoderImplementation: codec.decoderImplementation,
            }),
          ],
          ...extra,
        ]),
      )[0];
    // A hardware *decoder* is this client's decoder, never the host's encoder.
    expect(
      sanitizeWith({ mimeType: "video/H264", decoderImplementation: "VideoToolboxH264Decoder" }),
    ).toMatchObject({ codec: "h264", decoder: "hardware" });
    expect(
      sanitizeWith({ mimeType: "video/H264", decoderImplementation: "VideoToolboxH264Decoder" })
        ?.encoder,
    ).toBeUndefined();
    expect(sanitizeWith({ mimeType: "video/VP9", decoderImplementation: "libvpx" })).toMatchObject({
      codec: "vp9",
      decoder: "software",
    });
    // HEVC is reported as HEVC, never folded into H.264.
    expect(sanitizeWith({ mimeType: "video/hvc1.1.6.L93.B0" })?.codec).toBe("h265");
    expect(sanitizeWith({ mimeType: "video/hev1" })?.codec).toBe("h265");
    expect(sanitizeWith({ mimeType: "video/x-unknown" })?.codec).toBeUndefined();
    expect(
      sanitizeWith({ mimeType: "video/VP8", decoderImplementation: "future-engine" })?.decoder,
    ).toBeUndefined();
    // Only real outbound encoding telemetry reports an encoder.
    expect(
      sanitizeWith(
        {
          mimeType: "video/VP8",
          decoderImplementation: "libvpx",
        },
        [
          [
            "out",
            {
              id: "out",
              type: "outbound-rtp",
              kind: "video",
              codecId: "codec-1",
              encoderImplementation: "NVIDIA RTX Video Encoder",
            },
          ],
        ],
      ),
    ).toMatchObject({ decoder: "software", encoder: "hardware" });
  });

  it("serializes for the authored native page and gives the same bounded result", () => {
    // No imports and no closure: the authored page evaluates this source directly.
    const source = nativeStatsSanitizerSource();
    expect(source).not.toMatch(/\bimport\b|\brequire\(/);
    const entries: Array<[string, unknown]> = [
      ["codec", { id: "codec-1", type: "codec", mimeType: "video/VP8" }],
      ["local", { id: "local", type: "local-candidate", candidateType: "relay", ip: "10.0.0.5" }],
      [
        "pair",
        {
          id: "pair",
          type: "candidate-pair",
          state: "succeeded",
          nominated: true,
          localCandidateId: "local",
          currentRoundTripTime: 0.08,
        },
      ],
      [videoInbound().id, videoInbound({ codecId: "codec-1", decoderImplementation: "libvpx" })],
    ];
    // The page posts report entries across the bridge, so both forms are accepted.
    const pageSanitize = new Function(`return ${source}`)() as (
      entries: ReadonlyArray<readonly [string, unknown]>,
    ) => Array<Record<string, unknown>>;
    const fromEntries = pageSanitize(entries);
    expect(fromEntries).toEqual(sanitizeInboundVideoStats(new Map(entries)));
    expect(fromEntries[0]).toMatchObject({ codec: "vp8", decoder: "software", route: "relay" });
    expect(JSON.stringify(fromEntries)).not.toContain("10.0.0.5");
  });

  it("reads browser stats through the same bounded reducer", async () => {
    vi.stubGlobal(
      "RTCPeerConnection",
      class {
        getStats = async () =>
          new Map<string, unknown>([
            [
              "candidate",
              { type: "local-candidate", candidateType: "host", ip: "private-address" },
            ],
            ["codec", { id: "codec-1", type: "codec", mimeType: "video/VP9" }],
            ["remote", { id: "remote", type: "remote-candidate", candidateType: "host" }],
            [
              "pair",
              {
                id: "pair",
                type: "candidate-pair",
                state: "succeeded",
                nominated: true,
                localCandidateId: "candidate",
                remoteCandidateId: "remote",
                currentRoundTripTime: 0.03,
              },
            ],
            [videoInbound().id, videoInbound({ decoderImplementation: "libaom" })],
          ]);
      },
    );
    const stats = await createWebRtcPeer()?.getStats?.();
    expect(stats).toEqual([
      expect.objectContaining({
        codec: "vp9",
        decoder: "software",
        route: "direct",
        roundTripTimeMs: 30,
      }),
    ]);
    expect(JSON.stringify(stats)).not.toContain("private-address");
  });

  it("flattens candidates and drops null fields", () => {
    expect(
      toStreamCandidate({
        candidate: "candidate:1 1 udp 1 127.0.0.1 1 typ host",
        sdpMid: "0",
        sdpMLineIndex: 0,
        usernameFragment: null,
      }),
    ).toEqual({
      kind: "candidate",
      candidate: "candidate:1 1 udp 1 127.0.0.1 1 typ host",
      sdpMid: "0",
      sdpMLineIndex: 0,
    });
  });

  it("bounds traversal of entries-only reports and ignores codec implementation guesses", () => {
    let visited = 0;
    const report = {
      *entries(): Iterable<readonly [string, unknown]> {
        yield [
          "codec-1",
          {
            id: "codec-1",
            type: "codec",
            mimeType: "video/VP8",
            decoderImplementation: "libvpx",
            encoderImplementation: "NVENC",
          },
        ];
        yield ["inbound-video", videoInbound()];
        for (let index = 0; index < 1000; index++) {
          visited++;
          yield [
            `unused-${index}`,
            { type: "candidate-pair", state: "succeeded", nominated: true },
          ];
        }
      },
    };
    const [stat] = sanitizeInboundVideoStats(report);
    expect(visited).toBe(126);
    expect(stat).toMatchObject({ codec: "vp8" });
    expect(stat?.decoder).toBeUndefined();
    expect(stat?.encoder).toBeUndefined();
    expect(stat?.route).toBeUndefined();
  });

  it("bounds native report length and drops round trips beyond the shared wire limit", () => {
    const entries: Array<[string, unknown]> = [
      [
        "pair",
        { type: "candidate-pair", state: "succeeded", nominated: true, currentRoundTripTime: 61 },
      ],
    ];
    for (let index = 0; index < 8; index++)
      entries.push([`video-${index}`, videoInbound({ id: `video-${index}` })]);
    const stats = sanitizeInboundVideoStats(new Map(entries));
    expect(stats).toHaveLength(4);
    expect(stats.every((stat) => stat.roundTripTimeMs === undefined)).toBe(true);
  });

  it("answers an offer with the local description", async () => {
    const { peer, remoteDescriptions, localDescriptions } = fakePeer();
    const reply = await applyRemoteSignal(peer, { kind: "offer", sdp: "offer-sdp" });
    expect(remoteDescriptions).toEqual([{ type: "offer", sdp: "offer-sdp" }]);
    expect(localDescriptions).toEqual([{ type: "answer", sdp: "answer-sdp" }]);
    expect(reply).toEqual({ kind: "answer", sdp: "answer-sdp" });
  });

  it("prefers the negotiated local description over the raw answer", async () => {
    const { peer } = fakePeer();
    (peer as { localDescription: { sdp: string } | null }).localDescription = {
      sdp: "negotiated-sdp",
    };
    const reply = await applyRemoteSignal(peer, { kind: "offer", sdp: "offer-sdp" });
    expect(reply).toEqual({ kind: "answer", sdp: "negotiated-sdp" });
  });

  it("adds remote candidates and returns nothing to send", async () => {
    const { peer, candidates } = fakePeer();
    const reply = await applyRemoteSignal(peer, {
      kind: "candidate",
      candidate: "candidate:1",
      sdpMid: "0",
    });
    expect(candidates).toEqual([{ candidate: "candidate:1", sdpMid: "0" }]);
    expect(reply).toBeNull();
  });

  it("fails closed without a WebRTC stack", () => {
    expect(createWebRtcPeer()).toBeNull();
  });

  describe("codec preference and host stats", () => {
    const OFFER =
      "m=video 9 UDP/TLS/RTP/SAVPF 96 98\r\na=rtpmap:96 VP8/90000\r\na=rtpmap:98 AV1/90000\r\n";
    function stubPeer(extra: Record<string, unknown> = {}) {
      const setCodecPreferences = vi.fn();
      const created = { answer: 0 };
      const native = {
        remoteDescription: { sdp: OFFER },
        getTransceivers: () => [{ receiver: { track: { kind: "video" } }, setCodecPreferences }],
        createAnswer: async () => {
          created.answer += 1;
          return { sdp: "answer" };
        },
        ondatachannel: null as null | ((event: { channel: unknown }) => void),
        getStats: async () => new Map<string, unknown>([[videoInbound().id, videoInbound()]]),
        ...extra,
      };
      vi.stubGlobal("RTCPeerConnection", function () {
        return native;
      });
      vi.stubGlobal("RTCRtpReceiver", {
        getCapabilities: () => ({ codecs: [{ mimeType: "video/VP8" }, { mimeType: "video/AV1" }] }),
      });
      return { native, setCodecPreferences, created };
    }

    it("leaves the negotiation alone unless asked", async () => {
      const { setCodecPreferences, created } = stubPeer();
      await createWebRtcPeer()?.createAnswer();
      expect(setCodecPreferences).not.toHaveBeenCalled();
      expect(created.answer).toBe(1);
    });

    it("answers with AV1 first when asked, the host offered it and this device can decode it", async () => {
      const { setCodecPreferences } = stubPeer();
      await createWebRtcPeer([], { preferModernCodecs: true })?.createAnswer();
      expect(setCodecPreferences).toHaveBeenCalledExactlyOnceWith([
        { mimeType: "video/AV1" },
        { mimeType: "video/VP8" },
      ]);
    });

    it("still answers when codec preferences are unsupported", async () => {
      const { setCodecPreferences, created } = stubPeer();
      setCodecPreferences.mockImplementation(unsupported);
      await expect(
        createWebRtcPeer([], { preferModernCodecs: true })?.createAnswer(),
      ).resolves.toEqual({ sdp: "answer" });
      expect(created.answer).toBe(1);
    });

    it("keeps the host encoder report from the input channel and adds it to the stats", async () => {
      const { native } = stubPeer();
      const peer = createWebRtcPeer()!;
      expect(peer.hostStats).toBeNull();
      const listeners: Array<(event: { data: unknown }) => void> = [];
      native.ondatachannel?.({
        channel: {
          label: "amble-input-v1",
          addEventListener: (_: string, listener: (event: { data: unknown }) => void) =>
            listeners.push(listener),
        },
      });
      listeners[0]!({ data: JSON.stringify({ type: "input-protected", protected: true }) });
      listeners[0]!({ data: "{" });
      expect(peer.hostStats).toBeNull();
      listeners[0]!({
        data: JSON.stringify({
          type: "host-stats",
          encoder: "hardware",
          codec: "h264",
          encodeMs: 3.2,
          fps: 58,
          limited: "none",
        }),
      });
      expect(peer.hostStats).toMatchObject({ encoder: "hardware", encodeMs: 3.2 });
      expect(await peer.getStats?.()).toEqual([
        expect.objectContaining({
          encoder: "hardware",
          hostEncodeMs: 3.2,
          hostFps: 58,
          hostLimited: "none",
        }),
      ]);
    });

    it("reports a hardware decoder named by the Windows GPU decoder", () => {
      const inbound = videoInbound({
        decoderImplementation: "ExternalDecoder (D3D11VideoDecoder)",
      });
      const [stat] = sanitizeInboundVideoStats(new Map([[inbound.id, inbound]]));
      expect(stat?.decoder).toBe("hardware");
    });
  });
});
