import { afterEach, expect, test, vi } from "vitest";
import { createHostDirectoryReader } from "./directory-reader.js";
import type { HostBindingAuthorization } from "./host-binding.js";
import type { HostDirectoryEntries } from "@getpaseo/protocol/host-directory";
const userA = "11111111-1111-4111-8111-111111111111",
  userB = "22222222-2222-4222-8222-222222222222";
const initialNow = Date.parse("2026-09-12T20:00:00Z");
const offer = {
  serverId: "host",
  daemonPublicKeyB64: "A".repeat(43) + "=",
  relayEndpoint: "relay.example.test:443",
  relayUseTls: true,
};
const data: HostDirectoryEntries = {
  entries: [
    { offer, leaseId: "f".repeat(64), expiresAt: new Date(initialNow + 90000).toISOString() },
  ],
};
const closes: Array<() => void> = [];
afterEach(() => {
  for (const close of closes.splice(0)) close();
  vi.useRealTimers();
});
function fixture() {
  let wall = initialNow,
    mono = 0,
    epoch = 1,
    lifetime = new AbortController();
  let auth: HostBindingAuthorization | null = {
    userId: userA,
    generation: epoch,
    accessToken: "private-token-A",
    expiresAt: initialNow + 3600000,
    signal: lifetime.signal,
  };
  const authorization = vi.fn(() => auth);
  const list = vi.fn(async (_token: string, _signal: AbortSignal) => structuredClone(data));
  const reader = createHostDirectoryReader({
    authorization,
    service: { list },
    now: () => wall,
    monotonicNow: () => mono,
  });
  closes.push(reader.close);
  return {
    reader,
    list,
    authorization,
    advance(ms: number) {
      wall += ms;
      mono += ms;
    },
    rollback(ms: number) {
      wall -= ms;
      mono += ms;
    },
    switch(id: string | null) {
      lifetime.abort();
      lifetime = new AbortController();
      epoch++;
      auth = id
        ? {
            userId: id,
            generation: epoch,
            accessToken: "private-token-B",
            expiresAt: wall + 3600000,
            signal: lifetime.signal,
          }
        : null;
    },
  };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => {
    resolve = yes;
  });
  return { resolve, promise };
}
test("status never fetches; successful metadata is copied, bounded and excludes private lease/token", async () => {
  const f = fixture();
  expect(f.reader.status().phase).toBe("idle");
  expect(f.list).not.toHaveBeenCalled();
  const result = await f.reader.refresh();
  expect(result.phase).toBe("available");
  expect(result.entries).toEqual([{ offer, expiresAt: data.entries[0]!.expiresAt }]);
  expect(JSON.stringify(result)).not.toMatch(/private-token|leaseId/);
  expect(f.list.mock.calls[0]![0]).toBe("private-token-A");
  expect(f.list.mock.calls[0]![1].aborted).toBe(true);
  result.entries[0]!.offer.serverId = "changed";
  expect(f.reader.status().entries[0]!.offer.serverId).toBe("host");
  await f.reader.refresh();
  expect(f.list).toHaveBeenCalledOnce();
});
test("a local clock behind the service keeps every computer listed, clamped to the ten minute bound", async () => {
  const f = fixture();
  const skewed = new Date(initialNow + 600000 + 60000).toISOString();
  f.list.mockResolvedValueOnce({
    entries: [
      { offer, leaseId: "f".repeat(64), expiresAt: skewed },
      {
        offer: { ...offer, serverId: "laptop" },
        leaseId: "e".repeat(64),
        expiresAt: new Date(initialNow + 60000).toISOString(),
      },
    ],
  });
  const result = await f.reader.refresh();
  expect(result.phase).toBe("available");
  expect(result.entries.map((entry) => entry.offer.serverId)).toEqual(["host", "laptop"]);
  expect(result.entries[0]!.expiresAt).toBe(new Date(initialNow + 600000).toISOString());
  f.advance(600000);
  expect(f.reader.status().entries).toEqual([]);
});
test("disabled and signed-out readers perform no hosted operation", async () => {
  const authorization = vi.fn(() => {
    throw new Error("must not read credentials");
  });
  const disabled = createHostDirectoryReader({ authorization, service: null });
  expect((await disabled.refresh()).phase).toBe("unconfigured");
  expect(authorization).not.toHaveBeenCalled();
  disabled.close();
  const killed = createHostDirectoryReader({ authorization, service: null, disabled: true });
  expect((await killed.refresh()).phase).toBe("unavailable");
  expect(killed.status()).toMatchObject({
    phase: "unavailable",
    code: "ACCOUNT_ACCESS_UNAVAILABLE",
    entries: [],
  });
  expect(authorization).not.toHaveBeenCalled();
  killed.close();
  const f = fixture();
  f.switch(null);
  expect((await f.reader.refresh()).phase).toBe("signed-out");
  expect(f.list).not.toHaveBeenCalled();
});

test("a newly published computer appears on the next two-second picker refresh", async () => {
  const f = fixture();
  f.list.mockResolvedValueOnce({ entries: [] });
  expect((await f.reader.refresh()).entries).toEqual([]);
  f.advance(500);
  await f.reader.refresh();
  expect(f.list).toHaveBeenCalledOnce();
  f.advance(1500);
  expect((await f.reader.refresh()).entries).toEqual([
    { offer, expiresAt: data.entries[0]!.expiresAt },
  ]);
  expect(f.list).toHaveBeenCalledTimes(2);
});
test("held reads coalesce and sign-out promptly aborts ignored work without late rows", async () => {
  const f = fixture(),
    held = deferred<HostDirectoryEntries>();
  f.list.mockImplementationOnce(() => held.promise);
  const pending = f.reader.refresh();
  await Promise.resolve();
  expect(f.reader.status().phase).toBe("loading");
  expect(f.reader.refresh()).toBe(pending);
  f.switch(null);
  expect((await pending).phase).toBe("signed-out");
  expect(f.list.mock.calls[0]![1].aborted).toBe(true);
  held.resolve(data);
  await Promise.resolve();
  expect(f.reader.status().entries).toEqual([]);
});
test("switched accounts and same-account new generations cannot inherit cached or late metadata", async () => {
  const f = fixture();
  await f.reader.refresh();
  f.switch(userA);
  expect(f.reader.status().entries).toEqual([]);
  const held = deferred<HostDirectoryEntries>();
  f.list.mockImplementationOnce(() => held.promise);
  const old = f.reader.refresh();
  await Promise.resolve();
  f.switch(userB);
  await old;
  expect(f.reader.status().entries).toEqual([]);
  f.list.mockResolvedValueOnce({ entries: [] });
  await f.reader.refresh();
  held.resolve(data);
  await Promise.resolve();
  expect(f.reader.status()).toMatchObject({ phase: "available", userId: userB, entries: [] });
  expect(f.list.mock.calls.at(-1)![0]).toBe("private-token-B");
});
test("original expiry and monotonic time prevent wall rollback from retaining cached rows", async () => {
  const f = fixture();
  await f.reader.refresh();
  f.rollback(90000);
  expect(f.reader.status().entries).toEqual([]);
  const g = fixture();
  await g.reader.refresh();
  g.advance(90000);
  expect(g.reader.status().entries).toEqual([]);
});
test("repeated reads cannot renew the same absolute expiry after clock rollback or an empty response", async () => {
  const f = fixture();
  await f.reader.refresh();
  f.advance(30000);
  f.rollback(10000);
  await f.reader.refresh();
  f.list.mockResolvedValueOnce({ entries: [] });
  f.advance(15000);
  await f.reader.refresh();
  f.advance(35000);
  await f.reader.refresh();
  expect(f.reader.status().entries).toEqual([]);
});
test("failure keeps only unexpired same-account metadata and backs off without reissuing from status", async () => {
  const f = fixture();
  await f.reader.refresh();
  f.advance(15000);
  f.list.mockRejectedValueOnce(new Error("private service detail"));
  const result = await f.reader.refresh();
  expect(result).toMatchObject({ phase: "unavailable", code: "ACCOUNT_ACCESS_UNAVAILABLE" });
  expect(result.entries).toHaveLength(1);
  expect(JSON.stringify(result)).not.toContain("private service detail");
  f.reader.status();
  await f.reader.refresh();
  expect(f.list).toHaveBeenCalledTimes(2);
  f.advance(75000);
  expect(f.reader.status().entries).toEqual([]);
});
test("oversized, duplicate, extra-authority or extended-lifetime responses never enter the cache", async () => {
  for (const entries of [
    [...data.entries, ...data.entries],
    [{ ...data.entries[0]!, permissions: ["owner"] }],
    [{ ...data.entries[0]!, expiresAt: new Date(initialNow + 600000 + 300001).toISOString() }],
    Array.from({ length: 33 }, (_, i) => ({
      ...data.entries[0]!,
      offer: { ...offer, serverId: `host-${i}` },
    })),
  ]) {
    const f = fixture();
    f.list.mockResolvedValueOnce({ entries });
    expect(await f.reader.refresh()).toMatchObject({ phase: "unavailable", entries: [] });
  }
});
test("whole-request timeout and close abort native lifetime even if the service ignores it", async () => {
  vi.useFakeTimers();
  const f = fixture();
  f.list.mockImplementationOnce(() => new Promise(() => {}));
  const pending = f.reader.refresh();
  await vi.advanceTimersByTimeAsync(15000);
  expect((await pending).phase).toBe("unavailable");
  expect(f.list.mock.calls[0]![1].aborted).toBe(true);
  const g = fixture();
  g.list.mockImplementationOnce(() => new Promise(() => {}));
  const closing = g.reader.refresh();
  await Promise.resolve();
  g.reader.close();
  expect((await closing).entries).toEqual([]);
  expect(g.list.mock.calls[0]![1].aborted).toBe(true);
});
