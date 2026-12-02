import { afterEach, describe, expect, it, vi } from "vitest";
import { createManagedVoiceRuntime, type ManagedVoiceRuntime } from "./runtime.js";
import type { ManagedVoiceLease, ManagedVoiceUsage } from "@getpaseo/protocol/managed-voice";
import type { ManagedVoiceDaily } from "@getpaseo/protocol/managed-voice-daily";

interface ServiceResult {
  usage: ManagedVoiceUsage;
  daily: ManagedVoiceDaily | null;
}

const instant = Date.parse("2026-09-14T12:00:00Z");
const hostId = "10000000-0000-4000-8000-000000000001";
const ownerId = "20000000-0000-4000-8000-000000000001";
function usage(remainingMs = 300000): ManagedVoiceUsage {
  return {
    tier: "free",
    remainingMs,
    resetAt: "2026-09-15T00:00:00Z",
    expiresAt: new Date(instant + 90000).toISOString(),
    maxAudioMs: 120000,
    allowed: remainingMs > 0,
  };
}
function lease(id = "30000000-0000-4000-8000-000000000001"): ManagedVoiceLease {
  return { ...usage(), hostId, leaseId: id, token: "lv1_" + "a".repeat(64) };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const runtimes: ManagedVoiceRuntime[] = [];
function setup() {
  let now = instant;
  let monotonic = 0;
  const service = {
    status: vi.fn<(token: string, signal: AbortSignal) => Promise<ServiceResult>>(),
    transcribe:
      vi.fn<
        (
          token: string,
          wav: Buffer,
          options: { language?: string; prompt?: string },
          signal: AbortSignal,
        ) => Promise<{ text: string; usage: ManagedVoiceUsage; daily: ManagedVoiceDaily | null }>
      >(),
  };
  service.status.mockResolvedValue({ usage: usage(), daily: null });
  service.transcribe.mockResolvedValue({ text: "sample", usage: usage(299000), daily: null });
  const runtime = createManagedVoiceRuntime({
    service,
    now: () => now,
    monotonic: () => monotonic,
  });
  runtimes.push(runtime);
  return {
    runtime,
    service,
    advance(wall: number, steady = wall) {
      now += wall;
      monotonic += steady;
    },
    install: (value = lease(), owner = ownerId) =>
      runtime.install({ ownerId: owner, lease: value }, new AbortController().signal),
  };
}
afterEach(() => {
  for (const runtime of runtimes.splice(0)) runtime.close();
  vi.useRealTimers();
});

it("idle readiness performs no recurring cloud status calls and expires locally", async () => {
  vi.useFakeTimers();
  const { runtime, service, install, advance } = setup();
  await install();
  advance(60_000);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(service.status).toHaveBeenCalledTimes(1);
  expect(runtime.allowed()).toBe(true);
  advance(30_001);
  await vi.advanceTimersByTimeAsync(30_001);
  expect(service.status).toHaveBeenCalledTimes(1);
  expect(runtime.allowed()).toBe(false);
});

it("first input refreshes authority and coalesces concurrent preparations", async () => {
  const { runtime, service, install } = setup();
  await install();
  const pending = deferred<ServiceResult>();
  service.status.mockReturnValueOnce(pending.promise);
  const first = runtime.prepare();
  const second = runtime.prepare();
  await Promise.resolve();
  expect(service.status).toHaveBeenCalledTimes(2);
  pending.resolve({ usage: usage(0), daily: null });
  expect(await first).toBe(false);
  expect(await second).toBe(false);
  expect(runtime.status().code).toBe("VOICE_QUOTA_EXHAUSTED");
});

it("active sources keep fifteen-second checks until the final demand is released", async () => {
  vi.useFakeTimers();
  const { runtime, service, install, advance } = setup();
  await install();
  const first = runtime.trackDemand();
  const second = runtime.trackDemand();
  advance(15_000);
  await vi.advanceTimersByTimeAsync(15_000);
  expect(service.status).toHaveBeenCalledTimes(2);
  first();
  advance(15_000);
  await vi.advanceTimersByTimeAsync(15_000);
  expect(service.status).toHaveBeenCalledTimes(3);
  second();
  second();
  advance(15_000);
  await vi.advanceTimersByTimeAsync(15_000);
  expect(service.status).toHaveBeenCalledTimes(3);
});

it("account retirement cannot be reversed by a held first-input status response", async () => {
  const { runtime, service, install } = setup();
  await install();
  const pending = deferred<ServiceResult>();
  service.status.mockReturnValueOnce(pending.promise);
  const preparing = runtime.prepare();
  await Promise.resolve();
  runtime.clear(lease().leaseId);
  pending.resolve({ usage: usage(), daily: null });
  expect(await preparing).toBe(false);
  expect(runtime.status().usage).toBeNull();
});
describe("managed voice credential owner", () => {
  it("starts unavailable and validates the scoped credential against the fixed service", async () => {
    const { runtime, service, install } = setup();
    expect(runtime.allowed()).toBe(false);
    await install();
    expect(service.status).toHaveBeenCalledWith(lease().token, expect.any(AbortSignal));
    expect(runtime.allowed()).toBe(true);
    expect(JSON.stringify(runtime.status())).not.toContain("lv1_");
    await expect(install({ ...lease(), token: "account.jwt.secret" })).rejects.toThrow(
      "VOICE_REQUEST_INVALID",
    );
  });
  it("does not extend expiry when the wall clock moves backward", async () => {
    const { runtime, install, advance } = setup();
    await install();
    advance(-60000, 90001);
    expect(runtime.allowed()).toBe(false);
  });
  it("rejects a pending install after its exact lease has been cleared", async () => {
    const { runtime, install, service } = setup();
    const pending = deferred<{ usage: ManagedVoiceUsage; daily: null }>();
    service.status.mockReturnValueOnce(pending.promise);
    const installing = install();
    runtime.clear(lease().leaseId);
    pending.resolve({ usage: usage(), daily: null });
    await expect(installing).rejects.toThrow("VOICE_UNAVAILABLE");
    expect(runtime.allowed()).toBe(false);
  });
  it("conditional clear cannot retire a successor", async () => {
    const { runtime, install } = setup();
    await install();
    await install(lease("30000000-0000-4000-8000-000000000002"));
    runtime.clear(lease().leaseId);
    expect(runtime.allowed()).toBe(true);
  });
  it("allows in-flight audio to finish across a same-owner renewal", async () => {
    const { runtime, install, service } = setup();
    await install();
    const pending = deferred<{ text: string; usage: ManagedVoiceUsage; daily: null }>();
    service.transcribe.mockReturnValueOnce(pending.promise);
    const result = runtime.transcribe(Buffer.alloc(48), {}, new AbortController().signal);
    const signal = service.transcribe.mock.calls[0]![3];
    await install(lease("30000000-0000-4000-8000-000000000002"));
    expect(signal.aborted).toBe(false);
    pending.resolve({ text: "accepted", usage: usage(299000), daily: null });
    expect((await result).text).toBe("accepted");
  });
  it("cancels and suppresses late results on account retirement", async () => {
    const { runtime, install, service } = setup();
    await install();
    const pending = deferred<{ text: string; usage: ManagedVoiceUsage; daily: null }>();
    service.transcribe.mockReturnValueOnce(pending.promise);
    const result = runtime.transcribe(Buffer.alloc(48), {}, new AbortController().signal);
    runtime.clear(lease().leaseId);
    expect(service.transcribe.mock.calls[0]![3].aborted).toBe(true);
    pending.resolve({ text: "must not apply", usage: usage(), daily: null });
    await expect(result).rejects.toThrow("VOICE_CANCELLED");
  });
  it("publishes exhaustion after the final accepted transcript, without revoking that transcript", async () => {
    const { runtime, install, service } = setup();
    await install();
    service.transcribe.mockResolvedValueOnce({ text: "last words", usage: usage(0), daily: null });
    const retired = vi.fn();
    runtime.onRetire(retired);
    const result = await runtime.transcribe(Buffer.alloc(48), {}, new AbortController().signal);
    expect(result.text).toBe("last words");
    expect(runtime.allowed()).toBe(true);
    result.publishUsage();
    expect(runtime.allowed()).toBe(false);
    expect(retired).not.toHaveBeenCalled();
    await expect(
      runtime.transcribe(Buffer.alloc(48), {}, new AbortController().signal),
    ).rejects.toThrow("VOICE_QUOTA_EXHAUSTED");
  });
  it("does not restore spent allowance from an older completion", async () => {
    const { runtime, install, service } = setup();
    await install();
    service.transcribe
      .mockResolvedValueOnce({ text: "earlier", usage: usage(299000), daily: null })
      .mockResolvedValueOnce({ text: "later", usage: usage(298000), daily: null });
    const earlier = await runtime.transcribe(Buffer.alloc(48), {}, new AbortController().signal);
    const later = await runtime.transcribe(Buffer.alloc(48), {}, new AbortController().signal);
    later.publishUsage();
    earlier.publishUsage();
    expect(runtime.status().usage?.remainingMs).toBe(298000);
  });
  it("stops capture at the finite daily allowance even when v1 reports Pro unbounded", async () => {
    const { runtime, install, service } = setup();
    const pro: ManagedVoiceUsage = { ...usage(), tier: "pro", remainingMs: null, allowed: true };
    const daily: ManagedVoiceDaily = {
      version: 1,
      tier: "pro",
      limitMs: 3600000,
      remainingMs: 0,
      resetAt: "2026-09-15T00:00:00Z",
      expiresAt: new Date(instant + 90000).toISOString(),
      allowed: false,
    };
    service.status.mockResolvedValue({ usage: pro, daily });
    await install({ ...lease(), tier: "pro", remainingMs: null });
    expect(runtime.daily()?.remainingMs).toBe(0);
    expect(runtime.allowed()).toBe(false);
  });
});
