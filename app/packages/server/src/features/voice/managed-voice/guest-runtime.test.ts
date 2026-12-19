import { afterEach, expect, test, vi } from "vitest";
import type { Logger } from "pino";
import { createGuestVoiceRuntime, type GuestVoiceInput } from "./guest-runtime.js";
import {
  ManagedVoiceCapabilitySchema,
  ManagedVoiceInstallSchema,
} from "@getpaseo/protocol/managed-voice";

const instant = Date.parse("2026-09-14T12:00:00Z");
const cleanup: Array<() => void> = [];
afterEach(() => {
  for (const close of cleanup.splice(0).toReversed()) close();
  vi.useRealTimers();
});
function wav(seconds = 1) {
  const bytes = Buffer.alloc(44 + seconds * 48_000);
  bytes.write("RIFF");
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(24_000, 24);
  bytes.writeUInt32LE(48_000, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write("data", 36);
  bytes.writeUInt32LE(bytes.length - 44, 40);
  return bytes;
}
function setup() {
  let now = instant;
  const input = {
    available: vi.fn(() => true),
    transcribe: vi.fn<GuestVoiceInput["transcribe"]>(async () => "spoken fixture"),
  };
  const runtime = createGuestVoiceRuntime({ input, now: () => now });
  cleanup.push(() => runtime.close());
  return {
    input,
    runtime,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

test("speech on this computer has no daily limit", async () => {
  const { runtime, input, advance } = setup();
  // Twenty minutes of audio in one UTC day, four times the old allowance.
  for (let index = 0; index < 10; index++) {
    const result = await runtime.transcribe(wav(120), {}, new AbortController().signal);
    result.publishUsage();
    advance(1_000);
  }
  expect(input.transcribe).toHaveBeenCalledTimes(10);
  expect(input.transcribe.mock.calls[0]?.[0]).toHaveLength(120 * 48_000);
  expect(runtime.status()).toMatchObject({
    code: "ready",
    usage: { tier: "guest", allowed: true, remainingMs: 300_000 },
  });
});
test("status stays current and parseable by older apps across the UTC day boundary", () => {
  const { runtime, advance } = setup();
  for (const step of [0, 12 * 3_600_000 - 1_000, 1_000, 86_400_000]) {
    advance(step);
    const status = runtime.status();
    expect(ManagedVoiceCapabilitySchema.safeParse(status).success).toBe(true);
    expect(status.code).toBe("ready");
  }
});
test("malformed/oversized audio, missing models and pre-aborted requests never reach the model", async () => {
  const { runtime, input } = setup();
  for (const bytes of [Buffer.alloc(3), wav(121), Buffer.from(wav()).fill(0, 24, 28)])
    await expect(runtime.transcribe(bytes, {}, new AbortController().signal)).rejects.toThrow(
      "VOICE_REQUEST_INVALID",
    );
  const abort = new AbortController();
  abort.abort();
  await expect(runtime.transcribe(wav(), {}, abort.signal)).rejects.toThrow("VOICE_CANCELLED");
  input.available.mockReturnValue(false);
  runtime.refresh();
  expect(runtime.status().usage).toBeNull();
  await expect(runtime.transcribe(wav(), {}, new AbortController().signal)).rejects.toThrow(
    "VOICE_UNAVAILABLE",
  );
  input.available.mockReturnValue(true);
  runtime.refresh();
  expect(runtime.status().usage?.remainingMs).toBe(300_000);
  expect(input.transcribe).not.toHaveBeenCalled();
});
test("only one local job is admitted; cancellation/retirement suppress late text", async () => {
  const { runtime, input } = setup();
  let finish!: (text: string) => void;
  input.transcribe.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = runtime.transcribe(wav(), {}, new AbortController().signal);
  await expect(runtime.transcribe(wav(), {}, new AbortController().signal)).rejects.toThrow(
    "VOICE_BUSY",
  );
  runtime.retire();
  finish("late");
  await expect(pending).rejects.toThrow("VOICE_CANCELLED");
  expect(runtime.status().code).toBe("ready");
});
test("guest public status contains no credential and cannot be installed as a cloud lease", () => {
  const { runtime } = setup();
  const status = runtime.status();
  expect(ManagedVoiceCapabilitySchema.safeParse(status).success).toBe(true);
  expect(status.usage?.tier).toBe("guest");
  expect(JSON.stringify(status)).not.toMatch(/token|hostId|ownerId/);
  expect(
    ManagedVoiceInstallSchema.safeParse({
      ownerId: "20000000-0000-4000-8000-000000000001",
      lease: {
        ...status.usage,
        hostId: "10000000-0000-4000-8000-000000000001",
        leaseId: "30000000-0000-4000-8000-000000000001",
        token: `lv1_${"a".repeat(64)}`,
      },
    }).success,
  ).toBe(false);
});

test("tiny requests share a host-wide burst limit", async () => {
  const { runtime, input } = setup();
  for (let index = 0; index < 20; index++) {
    const result = await runtime.transcribe(wav(0.001), {}, new AbortController().signal);
    result.publishUsage();
  }
  await expect(runtime.transcribe(wav(0.001), {}, new AbortController().signal)).rejects.toThrow(
    "VOICE_BUSY",
  );
  expect(input.transcribe).toHaveBeenCalledTimes(20);
});
test("a host without a ready speech model logs a typed reason once and stays unavailable", () => {
  const logger = { warn: vi.fn() } as unknown as Logger;
  const runtime = createGuestVoiceRuntime({
    input: { available: () => false, transcribe: vi.fn(async () => "local") },
    logger,
  });
  cleanup.push(() => runtime.close());
  expect(logger.warn).not.toHaveBeenCalled();
  runtime.refresh();
  runtime.refresh();
  expect(runtime.status().usage).toBeNull();
  expect(logger.warn).toHaveBeenCalledExactlyOnceWith(
    { code: "VOICE_LOCAL_INPUT_UNAVAILABLE" },
    "Signed-out voice unavailable; guest input stays disabled",
  );
});
test("becomes ready as soon as the local model is available without waiting for the timer", () => {
  let available = false;
  const runtime = createGuestVoiceRuntime({
    input: { available: () => available, transcribe: vi.fn(async () => "local") },
  });
  cleanup.push(() => runtime.close());
  const changed = vi.fn();
  runtime.onChange(() => {
    changed();
    runtime.status();
  });
  expect(runtime.status().usage).toBeNull();
  expect(changed).not.toHaveBeenCalled();
  available = true;
  expect(runtime.status()).toMatchObject({
    code: "ready",
    usage: { tier: "guest", allowed: true },
  });
  expect(changed).toHaveBeenCalledTimes(1);
  runtime.status();
  expect(changed).toHaveBeenCalledTimes(1);
});
