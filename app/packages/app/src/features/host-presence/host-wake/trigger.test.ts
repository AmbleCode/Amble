import { afterEach, describe, expect, it, vi } from "vitest";
import { HostWakeError, NO_WAKE, type WakeGrant, type WakeTarget } from "./contract";
import type { WakeSender } from "./sender-base";
import {
  createHostWakeTrigger,
  hostWakeDenialMessage,
  isHostWakeDenialCode,
  type HostWakeTriggerDependencies,
} from "./trigger";

const TARGET: WakeTarget = { mac: "02:11:22:33:44:55", broadcast: "192.168.1.255" };
const GRANT: WakeGrant = { allowed: true, targets: [TARGET] };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function neverSettles(signal: AbortSignal): Promise<number> {
  return new Promise<number>((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
  });
}

function setup(overrides: Partial<HostWakeTriggerDependencies> = {}) {
  let clock = 1000;
  const defaultSender: WakeSender = { send: vi.fn(async (targets) => targets.length) };
  const deps: HostWakeTriggerDependencies = {
    readGrant: () => GRANT,
    sender: overrides.sender ?? defaultSender,
    account: { signedIn: () => true },
    now: () => clock,
    cooldownMs: 2000,
    timeoutMs: 5000,
    retryDelaysMs: [0],
    reconnectWaitMs: 0,
    ...overrides,
  };
  const trigger = createHostWakeTrigger(deps);
  return {
    trigger,
    sender: deps.sender,
    advance(ms: number) {
      clock += ms;
    },
  };
}

describe("host wake trigger", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("denies a signed-out client without sending", async () => {
    const { trigger, sender } = setup({ account: { signedIn: () => false } });
    await expect(trigger.wake()).resolves.toEqual({
      status: "denied",
      code: "ACCOUNT_AUTH_REQUIRED",
      message: hostWakeDenialMessage("ACCOUNT_AUTH_REQUIRED"),
    });
    expect(sender.send).not.toHaveBeenCalled();
  });

  it("denies a signed-in client with no cached grant", async () => {
    const { trigger, sender } = setup({ readGrant: () => NO_WAKE });
    await expect(trigger.wake()).resolves.toMatchObject({
      status: "denied",
      code: "WAKE_PERMISSION_DENIED",
    });
    expect(sender.send).not.toHaveBeenCalled();
  });

  it("denies a cached grant that has no valid target", async () => {
    const { trigger, sender } = setup({
      readGrant: () => ({ allowed: true, targets: [{ mac: "nope", broadcast: "8.8.8.8" }] }),
    });
    await expect(trigger.wake()).resolves.toMatchObject({
      status: "denied",
      code: "WAKE_UNAVAILABLE",
    });
    expect(sender.send).not.toHaveBeenCalled();
  });

  it("sends every cached target locally and reports a count", async () => {
    const second: WakeTarget = { mac: "02:aa:bb:cc:dd:ee", broadcast: "10.0.0.255" };
    const { trigger, sender } = setup({
      readGrant: () => ({ allowed: true, targets: [TARGET, second] }),
    });
    const seen: string[] = [];
    trigger.subscribe(() => seen.push(trigger.get().status));
    await expect(trigger.wake()).resolves.toEqual({ status: "sent", count: 2 });
    expect(sender.send).toHaveBeenCalledWith([TARGET, second], expect.any(AbortSignal));
    expect(seen).toEqual(["waking", "sent"]);
  });

  it("maps a typed sender denial through and degrades unknown errors", async () => {
    const typed = setup({
      sender: {
        send: () => Promise.reject(new HostWakeError("WAKE_UNAVAILABLE", "private detail")),
      },
    });
    await expect(typed.trigger.wake()).resolves.toMatchObject({
      status: "denied",
      code: "WAKE_UNAVAILABLE",
    });

    const unknown = setup({
      sender: {
        send: () => Promise.reject(new Error("private network internals")),
      },
    });
    const status = await unknown.trigger.wake();
    expect(status).toMatchObject({ status: "denied", code: "WAKE_SEND_FAILED" });
    if (status.status === "denied") expect(status.message).not.toMatch(/private/);
  });

  it("turns a zero-target send into a typed failure", async () => {
    const { trigger } = setup({ sender: { send: async () => 0 } });
    await expect(trigger.wake()).resolves.toMatchObject({
      status: "denied",
      code: "WAKE_SEND_FAILED",
    });
  });

  it("bounds repeats with a cooldown", async () => {
    const { trigger, sender, advance } = setup();
    await expect(trigger.wake()).resolves.toEqual({ status: "sent", count: 1 });
    await expect(trigger.wake()).resolves.toMatchObject({
      status: "denied",
      code: "WAKE_UNAVAILABLE",
    });
    expect(sender.send).toHaveBeenCalledTimes(1);

    advance(2000);
    await expect(trigger.wake()).resolves.toEqual({ status: "sent", count: 1 });
    expect(sender.send).toHaveBeenCalledTimes(2);
  });

  it("does not spend the cooldown on a signed-out denial", async () => {
    let signedIn = false;
    const { trigger, sender } = setup({ account: { signedIn: () => signedIn } });
    await trigger.wake();
    signedIn = true;
    await expect(trigger.wake()).resolves.toEqual({ status: "sent", count: 1 });
    expect(sender.send).toHaveBeenCalledTimes(1);
  });

  it("keeps a single send in flight", async () => {
    const pending = deferred<number>();
    const send = vi.fn(() => pending.promise);
    const { trigger } = setup({ sender: { send } });
    const first = trigger.wake();
    await expect(trigger.wake()).resolves.toEqual({ status: "waking" });
    expect(send).toHaveBeenCalledTimes(1);
    pending.resolve(1);
    await expect(first).resolves.toEqual({ status: "sent", count: 1 });
  });

  it("returns a typed failure instead of hanging when the send never settles", async () => {
    vi.useFakeTimers();
    const { trigger } = setup({ sender: { send: (_targets, signal) => neverSettles(signal) } });
    const pending = trigger.wake();
    await vi.advanceTimersByTimeAsync(5000);
    await expect(pending).resolves.toMatchObject({ status: "denied", code: "WAKE_SEND_FAILED" });
  });

  it("bounds restoration, suppresses duplicates and never sends after its deadline", async () => {
    vi.useFakeTimers();
    const preparation = deferred<void>();
    const prepare = vi.fn(() => preparation.promise);
    const { trigger, sender } = setup({ prepare });
    const first = trigger.wake();
    await expect(trigger.wake()).resolves.toEqual({ status: "waking" });
    expect(prepare).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(5000);
    await expect(first).resolves.toMatchObject({ code: "WAKE_SEND_FAILED" });
    preparation.resolve();
    await vi.advanceTimersByTimeAsync(1);
    expect(sender.send).not.toHaveBeenCalled();
  });

  it("retries on a bounded schedule and stops as soon as the host reconnects", async () => {
    vi.useFakeTimers();
    let connected = false;
    const send = vi.fn(async () => 1);
    const { trigger } = setup({
      sender: { send },
      isConnected: () => connected,
      retryDelaysMs: [0, 1000, 2000, 3000],
      reconnectWaitMs: 1000,
      timeoutMs: 8000,
    });
    const pending = trigger.wake();
    await vi.advanceTimersByTimeAsync(999);
    expect(send).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(send).toHaveBeenCalledTimes(2);
    connected = true;
    await vi.advanceTimersByTimeAsync(100);
    await expect(pending).resolves.toEqual({ status: "sent", count: 1 });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("reports no response after the bounded retry window when the host stays offline", async () => {
    vi.useFakeTimers();
    const send = vi.fn(async () => 1);
    const { trigger } = setup({
      sender: { send },
      isConnected: () => false,
      retryDelaysMs: [0, 500, 1000],
      reconnectWaitMs: 500,
      timeoutMs: 5000,
    });
    const pending = trigger.wake();
    await vi.advanceTimersByTimeAsync(2000);
    await expect(pending).resolves.toEqual({ status: "no-response" });
    expect(send).toHaveBeenCalledTimes(3);
    expect(trigger.get()).toEqual({ status: "no-response" });
  });

  it("keeps a successful round when a later retry fails instead of denying the attempt", async () => {
    vi.useFakeTimers();
    let calls = 0;
    const send = vi.fn(async () => {
      calls += 1;
      if (calls === 2) throw new HostWakeError("WAKE_SEND_FAILED", "");
      return 1;
    });
    const { trigger } = setup({
      sender: { send },
      isConnected: () => false,
      retryDelaysMs: [0, 250],
      reconnectWaitMs: 0,
      timeoutMs: 2000,
    });
    const pending = trigger.wake();
    await vi.advanceTimersByTimeAsync(300);
    await expect(pending).resolves.toEqual({ status: "no-response" });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("fails only when every bounded retry fails", async () => {
    vi.useFakeTimers();
    const send = vi.fn(async () => {
      throw new HostWakeError("WAKE_SEND_FAILED", "");
    });
    const { trigger } = setup({
      sender: { send },
      isConnected: () => false,
      retryDelaysMs: [0, 250],
      reconnectWaitMs: 0,
      timeoutMs: 2000,
    });
    const pending = trigger.wake();
    await vi.advanceTimersByTimeAsync(300);
    await expect(pending).resolves.toMatchObject({
      status: "denied",
      code: "WAKE_SEND_FAILED",
    });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("aborts and ignores a result after disposal", async () => {
    const pending = deferred<number>();
    let captured: AbortSignal | undefined;
    const { trigger } = setup({
      sender: {
        send: (_targets, signal) => {
          captured = signal;
          return pending.promise;
        },
      },
    });
    void trigger.wake();
    trigger.dispose();
    pending.resolve(1);
    await Promise.resolve();
    expect(captured?.aborted).toBe(true);
    expect(trigger.get()).toEqual({ status: "idle" });
  });

  it("exposes known denial codes and bounded messages", () => {
    expect(isHostWakeDenialCode("ACCOUNT_AUTH_REQUIRED")).toBe(true);
    expect(isHostWakeDenialCode("WAKE_UNAVAILABLE")).toBe(true);
    expect(isHostWakeDenialCode("WAKE_NOPE")).toBe(false);
    for (const code of [
      "ACCOUNT_AUTH_REQUIRED",
      "WAKE_PERMISSION_DENIED",
      "WAKE_UNAVAILABLE",
      "WAKE_SEND_FAILED",
    ] as const) {
      expect(hostWakeDenialMessage(code)).not.toMatch(/[A-Za-z]:\\|\/home\/|token|secret/i);
    }
  });
});
