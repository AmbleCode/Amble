import { describe, expect, it, vi } from "vitest";
import pino from "pino";
import { OpenAISTT } from "./stt.js";
import { DictationStreamManager } from "../../../dictation/dictation-stream-manager.js";

function setup() {
  const requests: Array<{
    wav: Buffer;
    signal: AbortSignal;
    resolve(value: { text: string; publishUsage(): void }): void;
  }> = [];
  const transport = {
    maximumAudioMs: () => 120000,
    transcribe: vi.fn(
      (wav: Buffer, _options: unknown, signal: AbortSignal) =>
        new Promise<{ text: string; publishUsage(): void }>((resolve) => {
          requests.push({ wav, signal, resolve });
        }),
    ),
  };
  const logger = pino({ enabled: false });
  const session = new OpenAISTT({ apiKey: "unused", managed: transport }, logger).createSession({
    logger,
  });
  const transcript = vi.fn();
  const error = vi.fn();
  session.on("transcript", transcript);
  session.on("error", error);
  return { session, requests, transcript, error };
}
describe("managed PCM adapter", () => {
  it("keeps new audio while the prior immutable segment is in flight and preserves order", async () => {
    const { session, requests, transcript } = setup();
    await session.connect();
    session.appendPcm16(Buffer.from([1, 0, 2, 0]));
    session.commit();
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    session.appendPcm16(Buffer.from([3, 0, 4, 0]));
    session.commit();
    const publish = vi.fn(() => expect(transcript).toHaveBeenCalled());
    requests[0]!.resolve({ text: "one", publishUsage: publish });
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[0]!.wav.subarray(44)).toEqual(Buffer.from([1, 0, 2, 0]));
    expect(requests[1]!.wav.subarray(44)).toEqual(Buffer.from([3, 0, 4, 0]));
    expect(requests[0]!.wav.readUInt32LE(24)).toBe(24000);
    requests[1]!.resolve({ text: "two", publishUsage: publish });
    await vi.waitFor(() => expect(transcript).toHaveBeenCalledTimes(2));
    expect(transcript.mock.calls.map(([value]) => value.transcript)).toEqual(["one", "two"]);
    session.close();
  });
  it("close aborts and suppresses a late transcript and usage update", async () => {
    const { session, requests, transcript, error } = setup();
    await session.connect();
    session.appendPcm16(Buffer.alloc(48));
    session.commit();
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    session.close();
    expect(requests[0]!.signal.aborted).toBe(true);
    const publish = vi.fn();
    requests[0]!.resolve({ text: "late", publishUsage: publish });
    await new Promise((resolve) => setTimeout(resolve, 1));
    expect(transcript).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
    session.close();
  });
  it("finishes auto-committed speech when the manager trims its silent tail", async () => {
    const { session, requests } = setup();
    const emitted: Array<{ type: string; payload: unknown }> = [];
    const manager = new DictationStreamManager({
      logger: pino({ enabled: false }),
      emit: (message) => emitted.push(message),
      sessionId: "fixture",
      stt: { id: "amble", createSession: () => session },
      autoCommitSeconds: 1,
      finalTimeoutMs: 1000,
    });
    const format = "audio/pcm;rate=24000;bits=16";
    await manager.handleStart("d1", format);
    const speech = Buffer.alloc(48000);
    for (let offset = 0; offset < speech.length; offset += 2) speech.writeInt16LE(2000, offset);
    await manager.handleChunk({
      dictationId: "d1",
      seq: 0,
      audioBase64: speech.toString("base64"),
      format,
    });
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    await manager.handleChunk({
      dictationId: "d1",
      seq: 1,
      audioBase64: Buffer.alloc(4800).toString("base64"),
      format,
    });
    await manager.handleFinish("d1", 1);
    expect(requests[0]!.signal.aborted).toBe(false);
    requests[0]!.resolve({ text: "preserved speech", publishUsage: () => {} });
    await vi.waitFor(() =>
      expect(emitted).toContainEqual(
        expect.objectContaining({
          type: "dictation_stream_final",
          payload: expect.objectContaining({ text: "preserved speech" }),
        }),
      ),
    );
    expect(emitted.some((message) => message.type === "dictation_stream_error")).toBe(false);
    session.close();
  });
});
