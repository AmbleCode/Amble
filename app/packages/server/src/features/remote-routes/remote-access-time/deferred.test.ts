import { afterEach, expect, test, vi } from "vitest";
import { createDeferredRemoteAccessTime } from "./deferred.js";

afterEach(() => vi.useRealTimers());

function dependencies(request = vi.fn(async () => ({ validForMs: 10_000 }))) {
  return { request, client: { request }, identity: () => "account:host" as string | null };
}

test("a backend without the metering policy leaves viewing unmetered", async () => {
  const d = dependencies();
  const meter = createDeferredRemoteAccessTime({
    probe: async () => "legacy",
    dependencies: { client: d.client, identity: d.identity },
  });
  const reservation = await meter.open(new AbortController().signal, vi.fn());
  expect(reservation.allowed()).toBe(true);
  expect(d.request).not.toHaveBeenCalled();
});

test("a probe that throws is the same as no backend", async () => {
  const d = dependencies();
  const meter = createDeferredRemoteAccessTime({
    probe: async () => {
      throw new Error("offline");
    },
    dependencies: { client: d.client, identity: d.identity },
  });
  expect((await meter.open(new AbortController().signal, vi.fn())).allowed()).toBe(true);
  expect(d.request).not.toHaveBeenCalled();
});

test("a ready backend reserves time for every relayed view and refuses at exhaustion", async () => {
  vi.useFakeTimers();
  const d = dependencies();
  const meter = createDeferredRemoteAccessTime({
    probe: async () => "ready",
    dependencies: { client: d.client, identity: d.identity, now: Date.now },
  });
  const expired = vi.fn();
  const reservation = await meter.open(new AbortController().signal, expired);
  expect(reservation.allowed()).toBe(true);
  expect(d.request).toHaveBeenCalledWith(expect.any(String), "reserve", 0, undefined);
  d.request.mockResolvedValue({ denied: "exhausted" } as never);
  await vi.advanceTimersByTimeAsync(20_000);
  expect(reservation.allowed()).toBe(false);
  expect(expired).toHaveBeenCalledOnce();
  meter.close();
});

test("an explicit policy denial refuses viewing without a reservation call", async () => {
  const d = dependencies();
  const meter = createDeferredRemoteAccessTime({
    probe: async () => "unavailable",
    dependencies: { client: d.client, identity: d.identity },
  });
  await expect(meter.open(new AbortController().signal, vi.fn())).rejects.toThrow(
    "PREVIEW_PAID_REQUIRED",
  );
  expect(d.request).not.toHaveBeenCalled();
});

test("closing before the probe resolves releases the service it creates", async () => {
  vi.useFakeTimers();
  const d = dependencies();
  let finish!: (value: "ready") => void;
  const meter = createDeferredRemoteAccessTime({
    probe: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
    dependencies: { client: d.client, identity: d.identity, now: Date.now },
  });
  meter.close();
  finish("ready");
  await expect(meter.open(new AbortController().signal, vi.fn())).rejects.toThrow(
    "PREVIEW_PAID_REQUIRED",
  );
  expect(vi.getTimerCount()).toBe(0);
});
