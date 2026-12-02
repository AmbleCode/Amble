import { afterEach, expect, test, vi } from "vitest";
import { createHostDirectorySync } from "./directory-sync.js";
import type { HostBindingAuthorization } from "./host-binding.js";
const userA = "11111111-1111-4111-8111-111111111111",
  userB = "22222222-2222-4222-8222-222222222222";
const now = Date.parse("2026-09-12T20:00:00Z");
const context = {
  purpose: "local-host-owner-binding" as const,
  hostId: "actual-host",
  daemonPublicKeyB64: "A".repeat(43) + "=",
  challenge: "a".repeat(64),
};
const local = {
  context,
  bindingProofHash: "b".repeat(64),
  offer: {
    serverId: context.hostId,
    daemonPublicKeyB64: context.daemonPublicKeyB64,
    relayEndpoint: "relay.example.test:443",
    relayUseTls: true,
  },
  expiresAt: new Date(now + 80000).toISOString(),
  proofExpiresAt: new Date(now + 90000).toISOString(),
};
const packet = {
  challengeId: "c".repeat(64),
  ephemeralPublicKeyB64: context.daemonPublicKeyB64,
  sealedB64: "A".repeat(56),
  expiresAt: local.proofExpiresAt,
};
const closes: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const close of closes.splice(0)) await close();
  vi.useRealTimers();
});
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function fixture() {
  let identityAbort = new AbortController();
  let auth: HostBindingAuthorization | null = {
    userId: userA,
    generation: 1,
    signal: identityAbort.signal,
    accessToken: "private-account-token-A".repeat(2),
    expiresAt: now + 3600000,
  };
  let value = structuredClone(local);
  const begin = vi.fn(async (_input: unknown, _token: string, _signal: AbortSignal) => packet);
  const commit = vi.fn(async (_input: unknown, _token: string, _signal: AbortSignal) => ({
    leaseId: packet.challengeId,
    expiresAt: packet.expiresAt,
  }));
  const withdraw = vi.fn(
    async (_input: { leaseId: string }, _token: string, _signal: AbortSignal) => {},
  );
  const request = vi.fn(
    async (route: string, _body: unknown, _signal: AbortSignal): Promise<unknown> =>
      route === "/directory/context"
        ? value
        : { challengeId: packet.challengeId, response: "d".repeat(64) },
  );
  const sync = createHostDirectorySync({
    authorization: () => auth,
    service: { begin, commit, withdraw },
    localRequest: request,
    now: () => now,
  });
  closes.push(async () => {
    auth = null;
    await sync.close();
  });
  return {
    sync,
    begin,
    commit,
    withdraw,
    request,
    changeBinding: () => {
      value = {
        ...value,
        context: { ...value.context, challenge: "e".repeat(64) },
        bindingProofHash: "f".repeat(64),
      };
    },
    changeIdentity: (id: string | null) => {
      identityAbort.abort();
      identityAbort = new AbortController();
      auth = id
        ? {
            userId: id,
            generation: 2,
            signal: identityAbort.signal,
            accessToken: "private-account-token-B".repeat(2),
            expiresAt: now + 3600000,
          }
        : null;
    },
  };
}
test("publishes actual local host context and opaque response without Auth crossing local IPC", async () => {
  const f = fixture();
  await f.sync.sync();
  expect(f.begin.mock.calls[0]![0]).toEqual({
    context,
    bindingProofHash: local.bindingProofHash,
    offer: local.offer,
  });
  expect(f.commit.mock.calls[0]![0]).toEqual({
    challengeId: packet.challengeId,
    response: "d".repeat(64),
  });
  expect(JSON.stringify(f.request.mock.calls)).not.toContain("private-account-token");
  expect(f.request.mock.calls.every((call) => call[2].aborted)).toBe(true);
  expect(f.sync.lastError()).toBeNull();
  await f.sync.sync(true);
  expect(f.begin).toHaveBeenCalledOnce();
  f.changeBinding();
  await f.sync.sync(true);
  expect(f.begin).toHaveBeenCalledTimes(2);
});
test("held publication yields Infinity, coalesces sync, and sign-out cancels without late commit", async () => {
  const f = fixture(),
    held = deferred<typeof packet>();
  f.begin.mockImplementationOnce(() => held.promise);
  const pending = f.sync.sync();
  await vi.waitFor(() => expect(f.begin).toHaveBeenCalledOnce());
  expect(f.sync.nextRefreshDelayMs()).toBe(Infinity);
  expect(f.sync.sync(true)).toBe(pending);
  f.changeIdentity(null);
  await pending;
  expect(f.begin.mock.calls[0]![2].aborted).toBe(true);
  held.resolve(packet);
  await Promise.resolve();
  expect(f.commit).not.toHaveBeenCalled();
});
test("binding replacement between service and local response cannot prove another binding", async () => {
  const f = fixture(),
    held = deferred<typeof packet>();
  f.begin.mockImplementationOnce(() => held.promise);
  const pending = f.sync.sync();
  await vi.waitFor(() => expect(f.begin).toHaveBeenCalledOnce());
  f.changeBinding();
  held.resolve(packet);
  await pending;
  expect(f.request.mock.calls.some((call) => call[0] === "/directory/respond")).toBe(false);
  expect(f.commit).not.toHaveBeenCalled();
  expect(f.sync.lastError()).toBe("ACCOUNT_ACCESS_PROOF_INVALID");
});
test("a stale account response cannot publish into a switched account generation", async () => {
  const f = fixture(),
    held = deferred<typeof packet>();
  f.begin.mockImplementationOnce(() => held.promise);
  const old = f.sync.sync();
  await vi.waitFor(() => expect(f.begin).toHaveBeenCalledOnce());
  f.changeIdentity(userB);
  await old;
  await f.sync.sync();
  held.resolve(packet);
  await Promise.resolve();
  expect(f.commit).toHaveBeenCalledOnce();
  expect(f.commit.mock.calls[0]![1]).toContain("token-B");
  expect(f.sync.lastError()).toBeNull();
});
test("conditional withdrawal captures fresh old authorization without affecting replacement publication", async () => {
  const f = fixture();
  await f.sync.sync();
  const held = deferred<void>();
  f.withdraw.mockImplementationOnce(() => held.promise);
  const retiring = f.sync.withdrawCurrent();
  await vi.waitFor(() => expect(f.withdraw).toHaveBeenCalledOnce());
  f.changeIdentity(userB);
  await f.sync.sync();
  held.reject(new Error("private old account failure"));
  await retiring;
  expect(f.withdraw.mock.calls[0]![0]).toEqual({ leaseId: packet.challengeId });
  expect(f.withdraw.mock.calls[0]![1]).toContain("token-A");
  expect(f.sync.lastError()).toBeNull();
});
test("wrong lease, excessive expiry and caller-selected local identity are denied", async () => {
  for (const change of [
    { leaseId: "e".repeat(64) },
    { expiresAt: new Date(now + 100000).toISOString() },
  ]) {
    const f = fixture();
    f.commit.mockResolvedValueOnce({
      leaseId: packet.challengeId,
      expiresAt: packet.expiresAt,
      ...change,
    });
    await f.sync.sync();
    expect(f.sync.lastError()).toBe("ACCOUNT_ACCESS_PROOF_INVALID");
  }
  const f = fixture();
  f.request.mockResolvedValueOnce({ ...local, offer: { ...local.offer, serverId: "other" } });
  await f.sync.sync();
  expect(f.begin).not.toHaveBeenCalled();
});
test("whole-publication timeout and service failure retain local binding and schedule bounded retry", async () => {
  vi.useFakeTimers();
  const f = fixture();
  f.begin.mockImplementationOnce(() => new Promise(() => {}));
  const pending = f.sync.sync();
  await vi.advanceTimersByTimeAsync(15000);
  await pending;
  expect(f.sync.lastError()).toBe("ACCOUNT_ACCESS_UNAVAILABLE");
  expect(f.sync.nextRefreshDelayMs()).toBe(15000);
  expect(f.request.mock.calls.every((call) => call[0].startsWith("/directory/"))).toBe(true);
});
test("repeated publication failures back off even when a binding renewal forces a sync", async () => {
  const f = fixture();
  f.begin.mockRejectedValue(new Error("ACCOUNT_ACCESS_BUSY"));
  await f.sync.sync(true);
  expect(f.sync.nextRefreshDelayMs()).toBeGreaterThanOrEqual(48_000);
  await f.sync.sync(true);
  await f.sync.sync(true);
  expect(f.begin).toHaveBeenCalledTimes(1);
});
test("a missing local binding does not delay publication once it returns", async () => {
  const f = fixture();
  for (let attempt = 0; attempt < 3; attempt++) {
    f.request.mockRejectedValueOnce(new Error("ACCOUNT_ACCESS_UNAVAILABLE"));
    await f.sync.sync(true);
  }
  await f.sync.sync(true);
  expect(f.begin).toHaveBeenCalledTimes(1);
  expect(f.sync.lastError()).toBeNull();
});
