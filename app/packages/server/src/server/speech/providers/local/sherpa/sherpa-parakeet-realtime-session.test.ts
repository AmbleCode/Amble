import { describe, expect, it } from "vitest";

import { SherpaParakeetRealtimeTranscriptionSession } from "./sherpa-parakeet-realtime-session.js";
import type { SherpaOfflineRecognizerEngine } from "./sherpa-offline-recognizer.js";

function createEngine(textFor: (sampleCount: number) => string) {
  const decodedLengths: number[] = [];
  let pending = 0;
  const engine = {
    sampleRate: 16000,
    createStream: () => ({ free: () => {} }),
    acceptWaveform: (_stream: unknown, _rate: number, samples: Float32Array) => {
      pending = samples.length;
    },
    recognizer: {
      decode: () => {
        decodedLengths.push(pending);
      },
      getResult: () => ({ text: textFor(pending) }),
    },
  } as unknown as SherpaOfflineRecognizerEngine;
  return { engine, decodedLengths };
}

const pcm = (samples: number) => Buffer.alloc(samples * 2, 1);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("SherpaParakeetRealtimeTranscriptionSession", () => {
  async function open(textFor: (n: number) => string, minDecodeIntervalMs = 0) {
    const { engine, decodedLengths } = createEngine(textFor);
    const session = new SherpaParakeetRealtimeTranscriptionSession({
      engine,
      minDecodeIntervalMs,
    });
    const events: Array<Record<string, unknown>> = [];
    session.on("committed", (e) => events.push({ type: "committed", ...e }));
    session.on("transcript", (e) => events.push({ type: "transcript", ...e }));
    session.on("error", (e) => events.push({ type: "error", message: String(e) }));
    await session.connect();
    return { session, events, decodedLengths };
  }

  it("emits a non-final partial for the open segment", async () => {
    const { session, events } = await open((n) => `partial ${n}`);
    session.appendPcm16(pcm(1000));
    await settle();
    expect(events).toEqual([
      expect.objectContaining({
        type: "transcript",
        transcript: "partial 1000",
        isFinal: false,
      }),
    ]);
  });

  it("decodes the full segment for the final, after an in-flight partial", async () => {
    const { session, events, decodedLengths } = await open((n) => `text ${n}`);
    session.appendPcm16(pcm(1000));
    session.appendPcm16(pcm(500));
    session.commit();
    await settle();

    const final = events.find((e) => e.type === "transcript" && e.isFinal);
    expect(final).toMatchObject({ transcript: "text 1500", isFinal: true });
    expect(decodedLengths.at(-1)).toBe(1500);
  });

  it("never lets a late partial land on the next segment", async () => {
    const { session, events } = await open((n) => `text ${n}`);
    session.appendPcm16(pcm(1000));
    session.commit();
    session.appendPcm16(pcm(200));
    await settle();

    const committed = events.find((e) => e.type === "committed");
    const finals = events.filter((e) => e.type === "transcript" && e.isFinal);
    expect(finals).toHaveLength(1);
    expect(finals[0]).toMatchObject({
      segmentId: committed?.segmentId,
      transcript: "text 1000",
    });
    for (const e of events.filter((e) => e.type === "transcript" && !e.isFinal)) {
      expect(e.segmentId).not.toBe(committed?.segmentId);
    }
  });

  it("backs off partial decodes by the minimum interval", async () => {
    const { session, decodedLengths } = await open((n) => `t${n}`, 10_000);
    session.appendPcm16(pcm(100));
    await settle();
    session.appendPcm16(pcm(100));
    await settle();
    expect(decodedLengths).toHaveLength(1);
  });
});
