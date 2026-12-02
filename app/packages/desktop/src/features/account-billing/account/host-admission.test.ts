import { afterEach, expect, test, vi } from "vitest";
import { createHostDirectoryReader } from "./directory-reader.js";
import { createAccountHostAdmission } from "./host-admission.js";
import type { HostBindingAuthorization } from "./host-binding.js";

const user = "11111111-1111-4111-8111-111111111111";
const offer = {
  serverId: "fixture-host",
  daemonPublicKeyB64: "A".repeat(43) + "=",
  relayEndpoint: "relay.example.test:443",
  relayUseTls: true,
};
const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const close of cleanups.splice(0)) close();
  vi.useRealTimers();
});
function fixture() {
  let now = Date.parse("2026-10-16T12:00:00Z");
  let lifetime = new AbortController();
  let auth: HostBindingAuthorization | null = {
    userId: user,
    generation: 1,
    accessToken: "main-only-token-abcdefghijklmnopqrstuvwxyz",
    expiresAt: now + 3_600_000,
    signal: lifetime.signal,
  };
  const authorization = () => auth;
  const list = vi.fn(async () => ({
    entries: [{ offer, leaseId: "f".repeat(64), expiresAt: new Date(now + 90_000).toISOString() }],
  }));
  const directory = createHostDirectoryReader({
    authorization,
    service: { list },
    now: () => now,
    monotonicNow: () => now,
  });
  cleanups.push(directory.close);
  const admit = createAccountHostAdmission({ authorization, directory, now: () => now });
  return {
    admit,
    directory,
    list,
    advance: (ms: number) => {
      now += ms;
    },
    switch: (id: string | null) => {
      lifetime.abort();
      lifetime = new AbortController();
      auth = id
        ? { ...auth!, userId: id, generation: (auth?.generation ?? 1) + 1, signal: lifetime.signal }
        : null;
    },
  };
}

test("directory admission returns only canonical routing and a Main lifetime, never tokens or lease IDs", async () => {
  const f = fixture();
  const result = await f.admit({ ...offer });
  expect(result.offer).toEqual(offer);
  expect(result.offer).not.toBe(offer);
  expect(result.isCurrent()).toBe(true);
  expect(JSON.stringify(result)).not.toMatch(/main-only-token|leaseId|accessToken|userId/);
});

test.each([
  { ...offer, serverId: "arbitrary-host" },
  { ...offer, daemonPublicKeyB64: "B".repeat(42) + "A=" },
  { ...offer, relayEndpoint: "attacker.example.test:443" },
  { ...offer, relayUseTls: false },
])("a renderer cannot substitute host identity or route: %j", async (requested) => {
  await expect(fixture().admit(requested)).rejects.toThrow("ACCOUNT_ACCESS_PROOF_INVALID");
});

test.each([null, "22222222-2222-4222-8222-222222222222", user])(
  "sign-out/account replacement (%s) retires a captured admission",
  async (replacement) => {
    const f = fixture();
    const admission = await f.admit(offer);
    f.switch(replacement);
    expect(admission.signal.aborted).toBe(true);
    expect(admission.isCurrent()).toBe(false);
  },
);

test("replacement while the directory request is pending cannot admit its late result", async () => {
  const f = fixture();
  let finish!: (value: unknown) => void;
  f.list.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }) as never,
  );
  const pending = f.admit(offer);
  await vi.waitFor(() => expect(f.list).toHaveBeenCalledOnce());
  f.switch("22222222-2222-4222-8222-222222222222");
  await expect(pending).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  finish({ entries: [] });
});

test("directory retirement, expiry and a successful empty refresh invalidate admission", async () => {
  const f = fixture();
  const admission = await f.admit(offer);
  f.advance(90_001);
  expect(admission.isCurrent()).toBe(false);
  const fresh = await f.admit(offer);
  f.list.mockResolvedValueOnce({ entries: [] });
  f.advance(1_001);
  await f.directory.refresh();
  expect(fresh.isCurrent()).toBe(false);
  f.directory.close();
  await expect(f.admit(offer)).rejects.toThrow("ACCOUNT_ACCESS_UNAVAILABLE");
});

test("a signed-out Main owner performs no directory network request", async () => {
  const f = fixture();
  f.switch(null);
  await expect(f.admit(offer)).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(f.list).not.toHaveBeenCalled();
});

test("the existing directory bounds and timeout stop restoration without issuing authority", async () => {
  vi.useFakeTimers();
  const f = fixture();
  f.list.mockImplementationOnce(() => new Promise(() => {}));
  const pending = expect(f.admit(offer)).rejects.toThrow("ACCOUNT_ACCESS_UNAVAILABLE");
  await vi.advanceTimersByTimeAsync(15_001);
  await pending;
  const g = fixture();
  g.list.mockResolvedValueOnce({
    entries: Array.from({ length: 257 }, () => ({
      offer,
      leaseId: "f".repeat(64),
      expiresAt: "2026-10-16T12:01:30.000Z",
    })),
  });
  await expect(g.admit(offer)).rejects.toThrow("ACCOUNT_ACCESS_UNAVAILABLE");
});
