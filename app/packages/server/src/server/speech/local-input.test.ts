import { EventEmitter } from "node:events";
import { expect, test, vi } from "vitest";
import pino from "pino";
import { createLocalVoiceInput } from "./local-input.js";
import type { SpeechToTextProvider, StreamingTranscriptionSession } from "./speech-provider.js";

function fixture() {
  const emitter = new EventEmitter();
  const session = Object.assign(emitter, {
    requiredSampleRate: 16000,
    connect: vi.fn(async () => {}),
    appendPcm16: vi.fn<(bytes: Buffer) => void>(),
    commit: vi.fn(() => {
      emitter.emit("transcript", { segmentId: "one", transcript: "local words", isFinal: true });
    }),
    close: vi.fn(),
    clear: vi.fn(),
  }) satisfies StreamingTranscriptionSession;
  const provider: SpeechToTextProvider = { id: "local", createSession: vi.fn(() => session) };
  const input = createLocalVoiceInput(() => provider, pino({ level: "silent" }));
  return { input, session, provider };
}
test("local input resamples canonical PCM into bounded worker messages and closes after final text", async () => {
  const { input, session } = fixture();
  expect(await input.transcribe(Buffer.alloc(96_000), {}, new AbortController().signal)).toBe(
    "local words",
  );
  expect(session.appendPcm16).toHaveBeenCalledTimes(2);
  const length = session.appendPcm16.mock.calls.reduce((size, [bytes]) => size + bytes.length, 0);
  expect(length).toBeGreaterThanOrEqual(63_998);
  expect(length).toBeLessThanOrEqual(64_000);
  expect(session.close).toHaveBeenCalledOnce();
});
test("cancellation during worker startup closes both the pending and late-created session", async () => {
  const { input, session } = fixture();
  let ready!: () => void;
  session.connect.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        ready = resolve;
      }),
  );
  const abort = new AbortController();
  const pending = input.transcribe(Buffer.alloc(48_000), {}, abort.signal);
  abort.abort();
  await expect(pending).rejects.toThrow("VOICE_CANCELLED");
  ready();
  await Promise.resolve();
  expect(session.close).toHaveBeenCalledTimes(2);
  expect(session.appendPcm16).not.toHaveBeenCalled();
});
test("native errors are sanitized and a cloud provider cannot be used for guest input", async () => {
  const { input, session, provider } = fixture();
  session.connect.mockRejectedValueOnce(new Error("native path or transcript must not escape"));
  await expect(
    input.transcribe(Buffer.alloc(48000), {}, new AbortController().signal),
  ).rejects.toThrow(/^VOICE_UNAVAILABLE$/);
  provider.id = "openai";
  expect(input.available()).toBe(false);
  await expect(
    input.transcribe(Buffer.alloc(48000), {}, new AbortController().signal),
  ).rejects.toThrow(/^VOICE_UNAVAILABLE$/);
  expect(provider.createSession).toHaveBeenCalledOnce();
});
