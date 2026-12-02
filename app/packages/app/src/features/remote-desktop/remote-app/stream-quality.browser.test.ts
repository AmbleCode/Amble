import { expect, test } from "vitest";
import { createWebRtcPeer, nativeStatsSanitizerSource, sanitizeInboundVideoStats } from "./signals";
import {
  nextFreshnessState,
  readFreshnessSample,
  resolveFreshnessLimits,
} from "./playback-freshness";
import { readStreamQuality, startStreamQualityMonitor } from "./stream-quality";

/**
 * Browser coverage for the sanitized stats boundary. A real `RTCPeerConnection`
 * exists here, so the reducer is driven through the same code path the web
 * viewer uses rather than a hand-built report object.
 */
const inbound = (overrides: Record<string, unknown> = {}) => ({
  id: "RTCInboundRTPAudioStreamId_9",
  type: "inbound-rtp",
  kind: "video",
  bytesReceived: 250_000,
  framesDecoded: 150,
  framesRendered: 148,
  packetsReceived: 400,
  packetsLost: 2,
  frameWidth: 1920,
  frameHeight: 1080,
  framesPerSecond: 30,
  jitter: 0.03,
  jitterBufferDelay: 0.9,
  jitterBufferEmittedCount: 150,
  totalDecodeTime: 1.2,
  codecId: "codec-vp8",
  ...overrides,
});

test("a real peer connection reports no invented stats before media arrives", async () => {
  const peer = createWebRtcPeer([]);
  expect(peer).not.toBeNull();
  expect(await peer!.getStats!()).toEqual([]);
  peer!.close();
});

test("the reducer keeps addresses, ids and implementation strings out of the payload", () => {
  const sanitized = sanitizeInboundVideoStats(
    new Map<string, unknown>([
      [
        "local",
        { id: "local", type: "local-candidate", candidateType: "host", ip: "192.168.1.20" },
      ],
      [
        "remote",
        {
          id: "remote",
          type: "remote-candidate",
          candidateType: "relay",
          address: "203.0.113.7",
          url: "turn:turn.example.com:3478",
        },
      ],
      [
        "pair",
        {
          id: "pair",
          type: "candidate-pair",
          state: "succeeded",
          nominated: true,
          localCandidateId: "local",
          remoteCandidateId: "remote",
          currentRoundTripTime: 0.061,
        },
      ],
      [
        "codec",
        {
          id: "codec-vp8",
          type: "codec",
          mimeType: "video/VP8",
          sdpFmtpLine: "profile-level-id=0",
        },
      ],
      [inbound().id as string, inbound({ decoderImplementation: "libvpx" })],
    ]),
  );
  const serialized = JSON.stringify(sanitized);
  for (const secret of [
    "192.168.1.20",
    "203.0.113.7",
    "turn:",
    "libvpx",
    "RTCInboundRTPAudioStreamId_9",
    "profile-level-id",
  ])
    expect(serialized).not.toContain(secret);
  expect(sanitized[0]).toMatchObject({
    roundTripTimeMs: 61,
    route: "relay",
    codec: "vp8",
    decoder: "software",
  });
  expect(typeof sanitized[0]!.streamKey).toBe("number");
  expect(serialized).not.toContain("undefined");
  expect(sanitized[0]!.encoder).toBeUndefined();
});

test("the native page source and the module sanitizer agree", () => {
  const pageSanitize = new Function(`return ${nativeStatsSanitizerSource()}`)();
  const entries: Array<[string, unknown]> = [
    [
      "codec",
      { id: "codec-vp8", type: "codec", mimeType: "video/VP9", decoderImplementation: "libvpx" },
    ],
    [inbound().id as string, inbound()],
  ];
  expect(pageSanitize(entries)).toEqual(sanitizeInboundVideoStats(new Map(entries)));
});

test("quality means come from the interval and freshness only trusts real counters", () => {
  const first = readStreamQuality([inbound()], 1_000, null);
  expect(first?.metrics).toMatchObject({
    decodedFrames: 150,
    displayedFrames: 148,
    meanDecodeMs: 8,
    jitterBufferDelayMs: 6,
  });
  const next = readStreamQuality(
    [
      inbound({
        bytesReceived: 350_000,
        framesDecoded: 210,
        framesRendered: 208,
        totalDecodeTime: 1.4,
      }),
    ],
    3_000,
    first!.counters,
  );
  expect(next?.metrics).toMatchObject({ bitrateKbps: 400, decodedFps: 30, displayedFps: 30 });

  const limits = resolveFreshnessLimits({ staleMs: 4_000, cooldownMs: 6_000, maxAttempts: 1 });
  const sample = (atMs: number, frames: number, bytes: number) =>
    readFreshnessSample([inbound({ framesDecoded: frames, bytesReceived: bytes })], atMs)!;
  // A still screen is not a stall: nothing new is decoded and nothing arrives.
  let state = nextFreshnessState(null, sample(0, 210, 350_000), { limits, canRecover: true }).state;
  state = nextFreshnessState(state, sample(2_000, 210, 350_000), {
    limits,
    canRecover: true,
  }).state;
  expect(
    nextFreshnessState(state, sample(20_000, 210, 350_000), { limits, canRecover: true }),
  ).toMatchObject({ recover: false, reason: "no-media" });
  // Bytes arriving with no new frames past the threshold is a real stall.
  state = nextFreshnessState(state, sample(22_000, 210, 400_000), {
    limits,
    canRecover: true,
  }).state;
  expect(
    nextFreshnessState(state, sample(30_000, 210, 450_000), { limits, canRecover: true }),
  ).toMatchObject({ status: "recovering", recover: true });
});

test("the quality monitor runs on the browser clock and disposes cleanly", async () => {
  const updates: { availability: string }[] = [];
  const stop = startStreamQualityMonitor({
    readStats: async () => [inbound()],
    onUpdate: (update) => updates.push(update as { availability: string }),
    intervalMs: 1_000,
  });
  await new Promise((resolve) => setTimeout(resolve, 50));
  stop();
  expect(updates.length).toBeGreaterThan(0);
  expect(updates.every((update) => update.availability === "measured")).toBe(true);
});
