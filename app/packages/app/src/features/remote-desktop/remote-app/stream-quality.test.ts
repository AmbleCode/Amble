import { afterEach, describe, expect, it, vi } from "vitest";
import { readStreamQuality, startStreamQualityMonitor } from "./stream-quality";
import type { StreamQualityUpdate } from "./stream-quality";

const video = (overrides: Record<string, unknown> = {}) => ({
  type: "inbound-rtp",
  kind: "video",
  streamKey: 7,
  bytesReceived: 1_000,
  framesDecoded: 30,
  framesRendered: 30,
  packetsReceived: 100,
  packetsLost: 0,
  frameWidth: 1920,
  frameHeight: 1080,
  jitter: 0.02,
  jitterBufferDelay: 0.3,
  jitterBufferEmittedCount: 30,
  totalDecodeTime: 0.3,
  route: "direct",
  codec: "vp8",
  decoder: "software",
  ...overrides,
});

afterEach(() => vi.useRealTimers());

describe("host encoder report", () => {
  it("reads what the host says about its encoder, bounded", () => {
    const result = readStreamQuality(
      [video({ encoder: "hardware", hostEncodeMs: 4.26, hostFps: 59.94, hostLimited: "none" })],
      1_000,
      null,
    );
    expect(result?.metrics).toMatchObject({
      encoder: "hardware",
      hostEncodeMs: 4.3,
      hostFps: 59.9,
      hostLimited: "none",
    });
  });

  it("drops out-of-range or unknown host values", () => {
    const result = readStreamQuality(
      [video({ hostEncodeMs: 9_999, hostFps: -1, hostLimited: "secrets", encoder: "gpu" })],
      1_000,
      null,
    );
    expect(result?.metrics.hostEncodeMs).toBeUndefined();
    expect(result?.metrics.hostFps).toBeUndefined();
    expect(result?.metrics.hostLimited).toBeUndefined();
    expect(result?.metrics.encoder).toBeUndefined();
  });

  it("warns the computer is busy only after three samples saying its encoder is CPU limited", async () => {
    vi.useFakeTimers();
    let at = 0;
    const updates: StreamQualityUpdate[] = [];
    const stop = startStreamQualityMonitor({
      readStats: async () => [video({ hostLimited: "cpu" })],
      nowMs: () => (at += 2_000),
      onUpdate: (update) => updates.push(update),
    });
    await vi.waitFor(() => expect(updates).toHaveLength(1));
    for (let index = 0; index < 3; index++) await vi.advanceTimersByTimeAsync(2_000);
    expect(updates.at(-1)?.warning).toBe("host-busy");
    expect(updates[1]?.warning).toBeUndefined();
    stop();
  });
});

describe("stream quality", () => {
  it("measures only video inbound counters and never exposes candidate addresses", () => {
    const first = readStreamQuality(
      [{ type: "candidate-pair", localCandidateId: "private-address" }, video()],
      1_000,
      null,
    );
    expect(first?.metrics).toEqual({
      measuredAtMs: 1_000,
      width: 1920,
      height: 1080,
      decodedFrames: 30,
      displayedFrames: 30,
      jitterMs: 20,
      meanDecodeMs: 10,
      jitterBufferDelayMs: 10,
      route: "direct",
      codec: "vp8",
      decoder: "software",
    });
    const next = readStreamQuality(
      [
        video({
          bytesReceived: 251_000,
          framesDecoded: 90,
          framesRendered: 85,
          packetsReceived: 196,
          packetsLost: 4,
        }),
      ],
      3_000,
      first!.counters,
    );
    expect(next?.metrics).toMatchObject({
      measuredAtMs: 3_000,
      bitrateKbps: 1_000,
      decodedFps: 30,
      displayedFps: 27.5,
      packetLossPercent: 4,
      decodedFrames: 90,
      displayedFrames: 85,
    });
    expect(JSON.stringify(next)).not.toContain("private-address");
  });

  it("measures decode and jitter means over the interval, not the session lifetime", () => {
    const first = readStreamQuality([video()], 1_000, null)!;
    // A fresh interval that decodes fast is fast, even though the lifetime
    // average still carries the earlier backlog.
    const quick = readStreamQuality(
      [
        video({
          framesDecoded: 330,
          totalDecodeTime: 0.33,
          jitterBufferDelay: 0.33,
          jitterBufferEmittedCount: 330,
        }),
      ],
      3_000,
      first.counters,
    );
    expect(quick?.metrics).toMatchObject({
      decodedFps: 150,
      meanDecodeMs: 0.1,
      jitterBufferDelayMs: 0.1,
    });
    // A stalled interval is visible immediately rather than diluted away.
    const backlog = readStreamQuality(
      [
        video({
          framesDecoded: 331,
          totalDecodeTime: 1.33,
          jitterBufferDelay: 1.33,
          jitterBufferEmittedCount: 331,
        }),
      ],
      5_000,
      quick!.counters,
    );
    expect(backlog?.metrics).toMatchObject({ decodedFps: 0.5, meanDecodeMs: 1000 });
  });

  it("omits unsupported metrics and resets deltas on rollover or a stale clock", () => {
    const first = readStreamQuality([video()], 1_000, null)!;
    const rolled = readStreamQuality(
      [video({ bytesReceived: 1, framesDecoded: 1 })],
      3_000,
      first.counters,
    );
    expect(rolled?.metrics).toMatchObject({ measuredAtMs: 3_000 });
    // Counter rollover cannot produce a negative rate or a loss ratio.
    expect(rolled?.metrics.packetLossPercent).toBeUndefined();
    expect(readStreamQuality([video()], 500, first.counters)?.metrics.bitrateKbps).toBeUndefined();
    expect(readStreamQuality([], 3_000, first.counters)).toBeNull();
  });

  it("restarts every delta when the inbound stream or route changes", () => {
    const first = readStreamQuality([video()], 1_000, null)!;
    // Same codec, new track: a fresh rate, never a rate across two streams.
    const newTrack = readStreamQuality(
      [
        video({
          streamKey: 99,
          bytesReceived: 500_000,
          framesDecoded: 9_000,
          framesRendered: 9_000,
        }),
      ],
      3_000,
      first.counters,
    );
    expect(newTrack?.metrics).toMatchObject({ decodedFrames: 9_000 });
    expect(newTrack?.metrics.bitrateKbps).toBeUndefined();
    expect(newTrack?.metrics.decodedFps).toBeUndefined();

    // A LAN-to-TURN switch is a different path; counters restart with it.
    const relayed = readStreamQuality([video({ route: "relay" })], 5_000, newTrack!.counters);
    expect(relayed?.metrics).toMatchObject({ route: "relay" });
    expect(relayed?.metrics.bitrateKbps).toBeUndefined();
  });

  it("never calls a still screen poor quality, and warns only on evidence", async () => {
    vi.useFakeTimers();
    let at = 0;
    let report = video({ framesPerSecond: 2 });
    const updates: StreamQualityUpdate[] = [];
    const stop = startStreamQualityMonitor({
      readStats: async () => [report],
      nowMs: () => at,
      onUpdate: (update) => updates.push(update),
    });
    await vi.waitFor(() => expect(updates).toHaveLength(1));
    // A static screen: media still trickles in, frames barely move, and no
    // loss, jitter, latency or decode cost is evidenced.
    for (let index = 0; index < 5; index++) {
      at += 2_000;
      report = video({
        framesPerSecond: 2,
        bytesReceived: 4_000 * (index + 2),
        framesDecoded: 4 + index * 2,
        framesRendered: 4 + index * 2,
        totalDecodeTime: 0.3 + index * 0.004,
      });
      await vi.advanceTimersByTimeAsync(2_000);
    }
    expect(updates.at(-1)?.metrics).toMatchObject({ decodedFps: 1, bitrateKbps: 16 });
    expect(updates.every((update) => update.warning === undefined)).toBe(true);

    for (const [expected, evidence] of [
      [
        "packet-loss",
        (index: number) => ({ packetsReceived: 1_000 + index * 90, packetsLost: index * 15 }),
      ],
      ["high-jitter", () => ({ jitter: 0.2 })],
      ["high-latency", () => ({ roundTripTimeMs: 220 })],
      [
        "slow-decode",
        // One frame per interval, but 50 ms of decode: the decoder is the limit.
        (index: number) => ({ framesDecoded: 30 + index, totalDecodeTime: 0.3 + index * 0.05 }),
      ],
    ] as const) {
      updates.length = 0;
      // A warning is only published after three degraded samples.
      for (let index = 0; index < 4; index++) {
        at += 2_000;
        report = video(evidence(index));
        await vi.advanceTimersByTimeAsync(2_000);
      }
      expect(updates.at(-1)?.warning).toBe(expected);
    }
    stop();
  });

  it("waits for three degraded samples and two good samples before clearing a warning", async () => {
    vi.useFakeTimers();
    let at = 0;
    const updates: unknown[] = [];
    let loss = 0;
    let received = 100;
    let frames = 30;
    const stop = startStreamQualityMonitor({
      readStats: async () => [
        video({
          packetsLost: loss,
          packetsReceived: received,
          framesDecoded: frames,
          framesPerSecond: 30,
        }),
      ],
      nowMs: () => at,
      onUpdate: (update) => updates.push(update),
    });
    await vi.waitFor(() => expect(updates).toHaveLength(1));
    for (let i = 0; i < 3; i++) {
      at += 2_000;
      loss += 10;
      received += 90;
      frames += 60;
      await vi.advanceTimersByTimeAsync(2_000);
    }
    expect(updates.at(-1)).toMatchObject({ warning: "packet-loss" });
    for (let i = 0; i < 2; i++) {
      at += 2_000;
      received += 100;
      frames += 60;
      await vi.advanceTimersByTimeAsync(2_000);
    }
    expect(updates.at(-1)).toMatchObject({ availability: "measured" });
    expect((updates.at(-1) as { warning?: string }).warning).toBeUndefined();
    stop();
  });

  it("drops a late read after stop and clears its timer", async () => {
    vi.useFakeTimers();
    let resolve!: (report: readonly unknown[]) => void;
    const updates = vi.fn();
    const stop = startStreamQualityMonitor({
      readStats: () =>
        new Promise((done) => {
          resolve = done;
        }),
      onUpdate: updates,
    });
    stop();
    resolve([video()]);
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(updates).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reports unsupported and failed sampling without leaking errors", async () => {
    const updates = vi.fn();
    startStreamQualityMonitor({ onUpdate: updates })();
    expect(updates).toHaveBeenCalledWith({ availability: "unavailable" });
    vi.useFakeTimers();
    const failed = vi.fn();
    const stop = startStreamQualityMonitor({
      readStats: async () => {
        throw new Error("candidate credential secret");
      },
      onUpdate: failed,
    });
    await Promise.resolve();
    expect(failed).toHaveBeenCalledWith({ availability: "unavailable" });
    expect(JSON.stringify(failed.mock.calls)).not.toContain("secret");
    stop();
  });
});
