import { afterEach, expect, test, vi } from "vitest";
import { RemoteAccessTime, RemoteTimeUnavailable } from "./service.js";

afterEach(() => vi.useRealTimers());
function fixture() {
  vi.useFakeTimers();
  let identity: string | null = "account:host";
  const request = vi.fn(
    async (_id: string, action: string, _sequence: number): Promise<unknown> =>
      action === "reserve" ? { validForMs: 10_000 } : { closed: true },
  );
  const service = new RemoteAccessTime({
    client: { request },
    identity: () => identity,
    now: Date.now,
  });
  const expired = vi.fn();
  const controller = new AbortController();
  return {
    service,
    request,
    expired,
    controller,
    identity: (value: string | null) => {
      identity = value;
    },
  };
}

test("transient renewal retries the same sequence while the original prepaid window remains usable", async () => {
  const f = fixture();
  const lease = await f.service.open(f.controller.signal, f.expired);
  f.request.mockRejectedValueOnce(new RemoteTimeUnavailable());
  await vi.advanceTimersByTimeAsync(8000);
  expect(lease.allowed()).toBe(true);
  expect(f.expired).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(500);
  expect(f.request.mock.calls.filter((c) => c[1] === "reserve").map((c) => c[2])).toEqual([
    0, 1, 1,
  ]);
  expect(lease.allowed()).toBe(true);
  f.service.close();
});

test("an offline renewal cannot extend the prepaid cutoff or create extra monthly minutes", async () => {
  const f = fixture();
  const lease = await f.service.open(f.controller.signal, f.expired);
  f.request.mockRejectedValue(new RemoteTimeUnavailable());
  await vi.advanceTimersByTimeAsync(9999);
  expect(lease.allowed()).toBe(true);
  expect(f.expired).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(lease.allowed()).toBe(false);
  expect(f.expired).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

test("explicit reservation authorization failure closes immediately without a transient grace", async () => {
  const f = fixture();
  const lease = await f.service.open(f.controller.signal, f.expired);
  f.request.mockRejectedValue(new Error("PREVIEW_PAID_REQUIRED"));
  await vi.advanceTimersByTimeAsync(8000);
  expect(lease.allowed()).toBe(false);
  expect(f.expired).toHaveBeenCalledOnce();
});

test("reserves before admission, uses distinct server streams, and releases on abort", async () => {
  const f = fixture();
  const one = await f.service.open(f.controller.signal, f.expired);
  const other = new AbortController();
  const two = await f.service.open(other.signal, f.expired);
  expect(one.allowed()).toBe(true);
  expect(two.allowed()).toBe(true);
  expect(f.request.mock.calls[0]![0]).not.toBe(f.request.mock.calls[1]![0]);
  f.controller.abort();
  expect(one.allowed()).toBe(false);
  expect(two.allowed()).toBe(true);
  expect(f.request).toHaveBeenCalledWith(f.request.mock.calls[0]![0], "close", 1, undefined);
  f.service.close();
  expect(two.allowed()).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});

test("exhaustion uses the final prepaid window then closes without user activity", async () => {
  const f = fixture();
  const lease = await f.service.open(f.controller.signal, f.expired);
  f.request.mockResolvedValue({ denied: "exhausted" });
  await vi.advanceTimersByTimeAsync(8000);
  expect(lease.allowed()).toBe(true);
  expect(f.expired).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(2000);
  expect(lease.allowed()).toBe(false);
  expect(f.expired).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

test("a pending renewal cannot extend the hard deadline or revive capture later", async () => {
  const f = fixture();
  const lease = await f.service.open(f.controller.signal, f.expired);
  let finish!: (value: unknown) => void;
  f.request.mockImplementation(async (_id, action) =>
    action === "reserve"
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : { closed: true },
  );
  await vi.advanceTimersByTimeAsync(10_000);
  expect(lease.allowed()).toBe(false);
  expect(f.expired).toHaveBeenCalledOnce();
  finish({ validForMs: 10_000 });
  await Promise.resolve();
  await vi.advanceTimersByTimeAsync(20_000);
  expect(f.expired).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

test.each([null, {}, { denied: "auth" }, { validForMs: Infinity }, { validForMs: 30_000 }])(
  "missing, denied or malformed grants fail closed: %j",
  async (reply) => {
    const f = fixture();
    f.request.mockResolvedValue(reply);
    await expect(f.service.open(f.controller.signal, f.expired)).rejects.toThrow(
      "PREVIEW_PAID_REQUIRED",
    );
    expect(vi.getTimerCount()).toBe(0);
  },
);

test("account changes and sign-out invalidate the original grant", async () => {
  const f = fixture();
  const lease = await f.service.open(f.controller.signal, f.expired);
  f.identity("other:host");
  expect(lease.allowed()).toBe(false);
  await vi.advanceTimersByTimeAsync(8000);
  expect(f.expired).toHaveBeenCalledOnce();
});

test("a disconnected web viewer cannot spend the budget through unattended renewals", async () => {
  const f = fixture();
  let viewing = true;
  const lease = await f.service.open(f.controller.signal, f.expired, () => viewing);
  viewing = false;
  expect(lease.allowed()).toBe(false);
  await vi.advanceTimersByTimeAsync(8000);
  expect(f.request.mock.calls.filter((call) => call[1] === "reserve")).toHaveLength(1);
  expect(f.expired).toHaveBeenCalledOnce();
});

test("every relayed view reserves against the account's monthly hours, then ends when they run out", async () => {
  const f = fixture();
  const lease = await f.service.open(f.controller.signal, f.expired);
  // A paid host names no surface.
  expect(f.request.mock.calls[0]?.slice(1)).toEqual(["reserve", 0, undefined]);
  await vi.advanceTimersByTimeAsync(8000);
  expect(f.request.mock.calls.filter((call) => call[1] === "reserve").map((c) => c[2])).toEqual([
    0, 1,
  ]);
  f.request.mockResolvedValue({ denied: "exhausted" });
  await vi.advanceTimersByTimeAsync(10_000);
  expect(lease.allowed()).toBe(false);
  expect(f.expired).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

test("an account with no plan time is refused before any capture starts", async () => {
  const f = fixture();
  f.request.mockResolvedValue({ denied: "plan" });
  await expect(f.service.open(f.controller.signal, f.expired)).rejects.toThrow(
    "PREVIEW_PAID_REQUIRED",
  );
  expect(vi.getTimerCount()).toBe(0);
});

test("aborting a pending admission closes its server stream and suppresses late success", async () => {
  const f = fixture();
  let finish!: (value: unknown) => void;
  f.request.mockImplementation(async (_id, action) =>
    action === "reserve"
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : { closed: true },
  );
  const opened = f.service.open(f.controller.signal, f.expired);
  f.controller.abort();
  finish({ validForMs: 10_000 });
  await expect(opened).rejects.toThrow("PREVIEW_PAID_REQUIRED");
  expect(f.request.mock.calls.map((call) => call[1])).toEqual(["reserve", "close"]);
  expect(vi.getTimerCount()).toBe(0);
});

test("successor97 failed initial reserve closes the same stream and schedules no request after denial", async () => {
  const f = fixture();
  f.request.mockImplementation(async (_id, action) => {
    if (action === "reserve") throw new RemoteTimeUnavailable();
    return { closed: true };
  });
  try {
    await expect(f.service.open(f.controller.signal, f.expired)).rejects.toThrow(
      "PREVIEW_PAID_REQUIRED",
    );
    expect(f.request.mock.calls.map(([, action, sequence]) => [action, sequence])).toEqual([
      ["reserve", 0],
      ["close", 0],
    ]);
    const streamId = f.request.mock.calls[0]?.[0];
    expect(f.request.mock.calls[1]?.[0]).toBe(streamId);
    expect(f.expired).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(f.request.mock.calls.map(([, action, sequence]) => [action, sequence])).toEqual([
      ["reserve", 0],
      ["close", 0],
    ]);
    expect(f.request.mock.calls.every(([id]) => id === streamId)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    f.service.close();
  }
});
