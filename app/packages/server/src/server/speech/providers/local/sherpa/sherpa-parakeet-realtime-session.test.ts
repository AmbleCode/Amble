import { describe, expect, it, vi } from "vitest";

import { SherpaParakeetRealtimeTranscriptionSession } from "./sherpa-parakeet-realtime-session.js";
import pino from "pino";
import { SHERPA_ONNX_MODEL_CATALOG } from "./model-catalog.js";
import { SherpaOfflineRecognizerEngine } from "./sherpa-offline-recognizer.js";

function pcm16(value: number): Buffer {
  const samples = new Int16Array([value]);
  return Buffer.from(samples.buffer);
}

function createEngine(onDecode = () => {}): SherpaOfflineRecognizerEngine {
  class OfflineRecognizer {
    createStream() {
      return {
        samples: new Float32Array(0) as Float32Array,
        acceptWaveform({ samples }: { samples: Float32Array }) {
          this.samples = samples;
        },
      };
    }
    decode = onDecode;
    getResult(stream: { samples: Float32Array }) {
      return {
        text: Math.abs(stream.samples[0] ?? 0) > 0.4 ? "second" : "first",
      };
    }
  }
  return new SherpaOfflineRecognizerEngine(
    {
      modelDir: "models",
      engine: SHERPA_ONNX_MODEL_CATALOG["parakeet-tdt-0.6b-v2-int8"].engine,
      fileExists: () => true,
      loadNative: () => ({ OfflineRecognizer }),
    },
    pino({ level: "silent" }),
  );
}

describe("SherpaParakeetRealtimeTranscriptionSession", () => {
  it("waits a full partial decode interval after a final decode", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      let decodes = 0;
      const session = new SherpaParakeetRealtimeTranscriptionSession({
        engine: createEngine(() => {
          decodes += 1;
        }),
        minDecodeIntervalMs: 350,
      });
      const partial = Promise.withResolvers<void>();
      const final = Promise.withResolvers<void>();
      session.on("transcript", ({ isFinal }) => (isFinal ? final : partial).resolve());
      await session.connect();
      session.appendPcm16(pcm16(24000));
      await partial.promise;
      vi.setSystemTime(Date.now() + 400);
      session.commit();
      await final.promise;
      // Partial decodes run on the session's serial queue, so let it drain before counting.
      const drained = () => new Promise<void>((resolve) => setImmediate(resolve));
      session.appendPcm16(pcm16(24000));
      await drained();
      expect(decodes).toBe(2);
      vi.setSystemTime(Date.now() + 349);
      session.appendPcm16(pcm16(24000));
      await drained();
      expect(decodes).toBe(2);
      vi.setSystemTime(Date.now() + 1);
      session.appendPcm16(pcm16(24000));
      await drained();
      expect(decodes).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("discards a partial decode that finishes after commit", async () => {
    const session = new SherpaParakeetRealtimeTranscriptionSession({
      engine: createEngine(),
      minDecodeIntervalMs: 0,
    });
    const finals: boolean[] = [];
    session.on("transcript", ({ isFinal }) => finals.push(isFinal));
    await session.connect();
    session.appendPcm16(pcm16(24000));
    session.commit();
    await expect.poll(() => finals.includes(true), { timeout: 10_000 }).toBe(true);
    expect(finals).toEqual([true]);
  });

  it("keeps audio appended after commit for the next segment", async () => {
    const session = new SherpaParakeetRealtimeTranscriptionSession({
      engine: createEngine(),
      minDecodeIntervalMs: Number.MAX_SAFE_INTEGER,
    });
    const transcripts: Array<{ transcript: string; isFinal: boolean }> = [];
    const isFinalTranscript = (event: { isFinal: boolean }) => event.isFinal;
    session.on("transcript", ({ transcript, isFinal }) =>
      transcripts.push({ transcript, isFinal }),
    );

    await session.connect();
    session.appendPcm16(pcm16(0));
    session.commit();
    session.appendPcm16(pcm16(24000));

    await expect
      .poll(() => transcripts.filter(isFinalTranscript).length, { timeout: 10_000 })
      .toBe(1);

    session.commit();

    await expect
      .poll(() => transcripts.filter(isFinalTranscript).length, { timeout: 10_000 })
      .toBe(2);

    expect(transcripts).toEqual([
      { transcript: "first", isFinal: true },
      { transcript: "second", isFinal: true },
    ]);
  });
});

function createCountingEngine(textFor: (sampleCount: number) => string) {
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

describe("SherpaParakeetRealtimeTranscriptionSession segment queue", () => {
  async function open(textFor: (n: number) => string, minDecodeIntervalMs = 0) {
    const { engine, decodedLengths } = createCountingEngine(textFor);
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
    for (const partial of events.filter((e) => e.type === "transcript" && !e.isFinal)) {
      expect(partial.segmentId).not.toBe(committed?.segmentId);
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
