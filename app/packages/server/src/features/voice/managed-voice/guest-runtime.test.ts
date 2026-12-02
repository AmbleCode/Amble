import { afterEach, expect, test, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { Logger } from "pino";
import { GuestVoiceLedger } from "./guest-ledger.js";
import { createGuestVoiceRuntime, type GuestVoiceInput } from "./guest-runtime.js";
import { createVoiceInputRuntime } from "./input-runtime.js";
import { createManagedVoiceRuntime } from "./runtime.js";
import {
  ManagedVoiceCapabilitySchema,
  ManagedVoiceInstallSchema,
} from "@getpaseo/protocol/managed-voice";

const instant = Date.parse("2026-09-14T12:00:00Z");
const cleanup: Array<() => void> = [];
function home() {
  const directory = mkdtempSync(join(tmpdir(), "amble-guest-voice-"));
  cleanup.push(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}
afterEach(() => {
  for (const close of cleanup.splice(0).toReversed()) close();
  vi.useRealTimers();
});
function ledger(directory = home()) {
  const result = new GuestVoiceLedger(directory);
  cleanup.push(() => result.close());
  return result;
}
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
  const directory = home();
  let now = instant;
  const input = {
    available: vi.fn(() => true),
    transcribe: vi.fn<GuestVoiceInput["transcribe"]>(async () => "spoken fixture"),
  };
  const runtime = createGuestVoiceRuntime({ home: directory, input, now: () => now });
  cleanup.push(() => runtime.close());
  return {
    directory,
    input,
    runtime,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

test("five-minute quota persists across restarts and is shared atomically by host clients", () => {
  const directory = home();
  const a = ledger(directory);
  expect(a.read(instant).remainingMs).toBe(300_000);
  a.charge(120 * 24_000, instant);
  a.close();
  const b = ledger(directory),
    c = ledger(directory);
  expect(b.read(instant).remainingMs).toBe(180_000);
  c.charge(120 * 24_000, instant);
  expect(() => b.charge(61 * 24_000, instant)).toThrow("VOICE_QUOTA_EXHAUSTED");
  expect(b.charge(60 * 24_000, instant).remainingMs).toBe(0);
  expect(c.read(instant).remainingMs).toBe(0);
});
test("UTC rollover replenishes once; rolling the clock backward cannot replenish usage", () => {
  const quota = ledger();
  quota.charge(24_000, instant);
  expect(quota.read(instant - 1000).remainingMs).toBe(299_000);
  expect(() => quota.read(instant - 86_400_000)).toThrow("VOICE_UNAVAILABLE");
  expect(quota.read(instant + 86_400_000).remainingMs).toBe(300_000);
  expect(() => quota.read(instant)).toThrow("VOICE_UNAVAILABLE");
});
test.each(["corrupt", "symlink"])("%s quota cannot silently create a new allowance", (mode) => {
  const directory = home(),
    path = join(directory, "guest-voice-usage.v1.sqlite");
  if (mode === "corrupt") writeFileSync(path, "invalid");
  else {
    const target = join(directory, "target");
    writeFileSync(target, "preserved");
    symlinkSync(target, path);
  }
  expect(() => new GuestVoiceLedger(directory)).toThrow("VOICE_UNAVAILABLE");
});
test("host measures actual PCM and publishes quota exhaustion only after the final transcript", async () => {
  const { runtime, directory, input } = setup();
  const quota = ledger(directory);
  quota.charge(120 * 24_000, instant);
  quota.charge(120 * 24_000, instant);
  runtime.refresh();
  const result = await runtime.transcribe(wav(60), {}, new AbortController().signal);
  expect(input.transcribe.mock.calls[0]?.[0]).toHaveLength(60 * 48_000);
  expect(result.text).toBe("spoken fixture");
  expect(runtime.status().usage?.allowed).toBe(true);
  expect(quota.read(instant).remainingMs).toBe(0);
  result.publishUsage();
  expect(runtime.status().code).toBe("VOICE_QUOTA_EXHAUSTED");
  await expect(runtime.transcribe(wav(), {}, new AbortController().signal)).rejects.toThrow(
    "VOICE_QUOTA_EXHAUSTED",
  );
  expect(input.transcribe).toHaveBeenCalledOnce();
});
test("malformed/oversized audio, missing models and pre-aborted requests do not spend allowance", async () => {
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
test("only one local job is admitted; cancellation/retirement suppress late text without refunding submitted audio", async () => {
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
  expect(runtime.status().usage?.remainingMs).toBe(299_000);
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

test("tiny requests share a host-wide burst limit without charging rejected work", async () => {
  const { runtime, input } = setup();
  for (let index = 0; index < 20; index++) {
    const result = await runtime.transcribe(wav(0.001), {}, new AbortController().signal);
    result.publishUsage();
  }
  await expect(runtime.transcribe(wav(0.001), {}, new AbortController().signal)).rejects.toThrow(
    "VOICE_BUSY",
  );
  expect(input.transcribe).toHaveBeenCalledTimes(20);
  expect(runtime.status().usage?.remainingMs).toBe(299_980);
});
test("signed-in exhausted Free stays exhausted; sign-out returns only the existing guest balance", async () => {
  const now = Date.now(),
    directory = home();
  const usage = {
    tier: "free" as const,
    remainingMs: 0,
    allowed: false,
    maxAudioMs: 120_000 as const,
    resetAt: new Date(Math.floor(now / 86_400_000) * 86_400_000 + 86_400_000).toISOString(),
    expiresAt: new Date(now + 90_000).toISOString(),
  };
  const cloud = { status: vi.fn(async () => ({ usage, daily: null })), transcribe: vi.fn() };
  const local = { available: () => true, transcribe: vi.fn(async () => "local") };
  const runtime = createVoiceInputRuntime({
    home: directory,
    local,
    managed: createManagedVoiceRuntime({ service: cloud }),
  });
  cleanup.push(() => runtime.close());
  const result = await runtime.transcribe(wav(), {}, new AbortController().signal);
  result.publishUsage();
  const leaseId = "30000000-0000-4000-8000-000000000001";
  await runtime.install(
    {
      ownerId: "20000000-0000-4000-8000-000000000001",
      lease: {
        ...usage,
        leaseId,
        hostId: "10000000-0000-4000-8000-000000000001",
        token: `lv1_${"a".repeat(64)}`,
      },
    },
    new AbortController().signal,
  );
  expect(runtime.allowed()).toBe(false);
  await expect(runtime.transcribe(wav(), {}, new AbortController().signal)).rejects.toThrow(
    "VOICE_QUOTA_EXHAUSTED",
  );
  expect(local.transcribe).toHaveBeenCalledOnce();
  runtime.clear(leaseId);
  expect(runtime.status().usage?.tier).toBe("guest");
  expect(runtime.status().usage?.remainingMs).toBe(299_000);
});
test("a host whose guest ledger cannot open logs a typed reason and stays unavailable", () => {
  const occupied = join(home(), "not-a-directory");
  writeFileSync(occupied, "occupied");
  const logger = { warn: vi.fn() } as unknown as Logger;
  const runtime = createGuestVoiceRuntime({
    home: occupied,
    input: { available: () => true, transcribe: vi.fn(async () => "local") },
    logger,
  });
  cleanup.push(() => runtime.close());
  expect(runtime.status().usage).toBeNull();
  expect(logger.warn).toHaveBeenCalledExactlyOnceWith(
    { code: "VOICE_LEDGER_UNAVAILABLE" },
    "Signed-out voice unavailable; guest input stays disabled",
  );
});
