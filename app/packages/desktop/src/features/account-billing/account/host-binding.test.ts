import { expect, test, vi } from "vitest";
import { createHostAccountBindingSync, type HostBindingAuthorization } from "./host-binding.js";
import type {
  AccountHostBindingContext,
  AccountHostProofIssued,
} from "@getpaseo/protocol/account-access";
const userA = "11111111-1111-4111-8111-111111111111",
  userB = "22222222-2222-4222-8222-222222222222";
const proof = "ab".repeat(32);
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function memoryFlag(initial = false) {
  let value = initial;
  return {
    pending: () => value,
    set: () => {
      value = true;
    },
    clear: () => {
      value = false;
    },
  };
}
function fixture(pendingSignOut = memoryFlag()) {
  const onBound = vi.fn();
  const onRemovalFailed = vi.fn();
  const onSignedOut = vi.fn();
  let now = Date.parse("2026-09-12T12:00:00Z");
  let nonce = 0;
  let authAbort = new AbortController();
  let auth: HostBindingAuthorization | null = {
    userId: userA,
    generation: 1,
    accessToken: "private-token".repeat(3),
    expiresAt: now + 3600_000,
    signal: authAbort.signal,
  };
  let active: string | null = null;
  const known = new Map<string, AccountHostBindingContext>();
  const local = vi.fn(
    async (route: string, body?: unknown, signal?: AbortSignal): Promise<unknown> => {
      if (signal?.aborted) throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
      if (route === "/challenge") {
        const context: AccountHostBindingContext = {
          purpose: "local-host-owner-binding",
          hostId: "actual-local-daemon",
          daemonPublicKeyB64: Buffer.alloc(32, 7).toString("base64"),
          challenge: (++nonce).toString(16).padStart(64, "0"),
        };
        known.set(context.challenge, context);
        return { context, expiresAt: new Date(now + 90_000).toISOString() };
      }
      if (route === "/bind") {
        const input = body as { context: AccountHostBindingContext; proof: string };
        active = input.context.challenge;
        return {
          phase: "bound",
          hostId: "actual-local-daemon",
          expiresAt: new Date(now + 90_000).toISOString(),
        };
      }
      const input = body as { challenge: string };
      if (active === input.challenge) active = null;
      return { phase: active ? "bound" : "unbound", hostId: "actual-local-daemon" };
    },
  );
  const issue = vi.fn(
    async (
      _context: AccountHostBindingContext,
      _token: string,
      _signal: AbortSignal,
    ): Promise<AccountHostProofIssued> => ({
      proof,
      expiresAt: new Date(now + 90_000).toISOString(),
    }),
  );
  const sync = createHostAccountBindingSync({
    authorization: () => auth,
    issueProof: issue,
    localRequest: local,
    now: () => now,
    onBound,
    onRemovalFailed,
    onSignedOut,
    pendingSignOut,
  });
  return {
    sync,
    pendingSignOut,
    onBound,
    onRemovalFailed,
    onSignedOut,
    local,
    issue,
    known,
    active: () => active,
    advance(ms: number) {
      now += ms;
    },
    switch(userId: string | null) {
      const previous = authAbort;
      authAbort = new AbortController();
      auth = userId
        ? {
            userId,
            generation: (auth?.generation ?? 1) + 1,
            accessToken: "next-private-token".repeat(2),
            expiresAt: now + 3600_000,
            signal: authAbort.signal,
          }
        : null;
      previous.abort();
    },
  };
}
test("local daemon identity supplies proof context and credentials never enter local IPC", async () => {
  const f = fixture();
  await f.sync.sync();
  expect(f.issue.mock.calls[0]![0].hostId).toBe("actual-local-daemon");
  expect(JSON.stringify(f.local.mock.calls)).not.toContain("private-token");
  expect(f.active()).not.toBeNull();
  expect(f.sync.lastError()).toBeNull();
  await f.sync.sync();
  expect(f.issue).toHaveBeenCalledOnce();
  const active = f.active();
  await f.sync.close();
  expect(f.active()).toBe(active);
  expect(f.local.mock.calls.some(([route]) => route === "/clear")).toBe(false);
});
test("app exit aborts renewal and ignores late proof and account disposal without clearing the owner", async () => {
  const f = fixture();
  await f.sync.sync();
  const active = f.active();
  f.advance(45_000);
  const waiting = deferred<AccountHostProofIssued>();
  f.issue.mockImplementationOnce(() => waiting.promise);
  const renewal = f.sync.sync();
  await vi.waitFor(() => expect(f.issue).toHaveBeenCalledTimes(2));
  await f.sync.close();
  expect(f.issue.mock.calls[1]![2].aborted).toBe(true);
  f.switch(null);
  waiting.resolve({ proof, expiresAt: new Date(Date.now() + 90_000).toISOString() });
  await renewal;
  await f.sync.sync(true);
  expect(f.active()).toBe(active);
  expect(f.local.mock.calls.filter(([route]) => route === "/bind")).toHaveLength(1);
  expect(f.local.mock.calls.some(([route]) => route === "/clear")).toBe(false);
});
test("app exit aborts an in-flight local bind without clearing its committed lease", async () => {
  const f = fixture();
  const waiting = deferred<unknown>();
  const original = f.local.getMockImplementation()!;
  f.local.mockImplementation(async (route, body, signal) => {
    const result = await original(route, body, signal);
    return route === "/bind" ? waiting.promise : result;
  });
  const binding = f.sync.sync();
  await vi.waitFor(() => expect(f.active()).not.toBeNull());
  const active = f.active();
  await f.sync.close();
  const request = f.local.mock.calls.find(([route]) => route === "/bind")!;
  expect(request[2]!.aborted).toBe(true);
  waiting.resolve({
    phase: "bound",
    hostId: "actual-local-daemon",
    expiresAt: new Date(Date.now() + 90_000).toISOString(),
  });
  await binding;
  expect(f.active()).toBe(active);
  expect(f.local.mock.calls.some(([route]) => route === "/clear")).toBe(false);
});
test("app exit still drains revocation requested by explicit sign-out", async () => {
  const f = fixture();
  await f.sync.sync();
  const active = f.active();
  f.switch(null);
  await f.sync.close();
  expect(f.active()).toBeNull();
  expect(f.local.mock.calls).toContainEqual([
    "/clear",
    { challenge: active },
    expect.any(AbortSignal),
  ]);
});
test("parallel sync deduplicates while renewal retains the active owner", async () => {
  const f = fixture();
  await f.sync.sync();
  const active = f.active();
  f.advance(45_000);
  const waiting = deferred<AccountHostProofIssued>();
  f.issue.mockImplementationOnce(() => waiting.promise);
  const first = f.sync.sync();
  const second = f.sync.sync(true);
  await vi.waitFor(() => expect(f.issue).toHaveBeenCalledTimes(2));
  expect(f.sync.nextRefreshDelayMs()).toBe(Infinity);
  expect(f.active()).toBe(active);
  expect(second).toBe(first);
  waiting.resolve({
    proof,
    expiresAt: new Date(Date.parse("2026-09-12T12:00:00Z") + 135_000).toISOString(),
  });
  await first;
  expect(f.active()).not.toBe(active);
  await f.sync.close();
});
test("switch clears A's active and pending nonces, aborts A, and stale proof cannot bind A", async () => {
  const f = fixture();
  await f.sync.sync();
  const a = f.active();
  f.advance(45_000);
  const waiting = deferred<AccountHostProofIssued>();
  f.issue.mockImplementationOnce(() => waiting.promise);
  const old = f.sync.sync();
  await vi.waitFor(() => expect(f.issue).toHaveBeenCalledTimes(2));
  const pendingA = f.issue.mock.calls[1]![0].challenge;
  f.switch(userB);
  await f.sync.sync();
  expect(f.issue.mock.calls[1]![2].aborted).toBe(true);
  const b = f.active();
  expect(b).not.toBe(a);
  expect(b).not.toBeNull();
  waiting.resolve({ proof, expiresAt: new Date(Date.now() + 90_000).toISOString() });
  await old;
  expect(f.active()).toBe(b);
  const clears = f.local.mock.calls
    .filter(([route]) => route === "/clear")
    .map(([, body]) => (body as { challenge: string }).challenge);
  expect(clears).toContain(a);
  expect(clears).toContain(pendingA);
  expect(clears).not.toContain(b);
  await f.sync.close();
});
test("sign-out aborts in-flight binding before a late completion and clears known nonce", async () => {
  const f = fixture();
  const waiting = deferred<unknown>();
  const original = f.local.getMockImplementation()!;
  f.local.mockImplementation(async (route, body, signal) =>
    route === "/bind" ? waiting.promise : original(route, body, signal),
  );
  const old = f.sync.sync();
  await vi.waitFor(() =>
    expect(f.local.mock.calls.some(([route]) => route === "/bind")).toBe(true),
  );
  f.switch(null);
  await f.sync.sync();
  await old;
  const request = f.local.mock.calls.find(([route]) => route === "/bind")!;
  expect(request[2]!.aborted).toBe(true);
  waiting.resolve({
    phase: "bound",
    hostId: "actual-local-daemon",
    expiresAt: new Date(Date.now() + 90_000).toISOString(),
  });
  await Promise.resolve();
  expect(f.local.mock.calls.some(([route]) => route === "/clear")).toBe(true);
  await f.sync.close();
});
test("cloud failure does not clear an existing owner or extend its verified lease", async () => {
  const f = fixture();
  await f.sync.sync();
  const first = f.active();
  f.advance(45_000);
  f.issue.mockRejectedValueOnce(new Error("private upstream content"));
  await f.sync.sync();
  expect(f.active()).toBe(first);
  expect(f.sync.lastError()).toBe("ACCOUNT_ACCESS_UNAVAILABLE");
  expect(f.local.mock.calls.filter(([route]) => route === "/bind")).toHaveLength(1);
  await f.sync.close();
});
test("wrong bind response and stale receipt are denied and the matching nonce is cleared", async () => {
  const f = fixture();
  const original = f.local.getMockImplementation()!;
  f.local.mockImplementation(async (route, body, signal) =>
    route === "/bind"
      ? {
          phase: "bound",
          hostId: "wrong-daemon",
          expiresAt: new Date(Date.now() + 90_000).toISOString(),
        }
      : original(route, body, signal),
  );
  await f.sync.sync();
  expect(f.sync.lastError()).toBe("ACCOUNT_ACCESS_PROOF_INVALID");
  expect(f.local.mock.calls.some(([route]) => route === "/clear")).toBe(true);
  f.issue.mockResolvedValueOnce({ proof, expiresAt: new Date(0).toISOString() });
  await f.sync.sync(true);
  expect(f.local.mock.calls.filter(([route]) => route === "/bind")).toHaveLength(1);
  await f.sync.close();
});
test("repeated account failures back off to a cap, and success restores the prompt retry", async () => {
  const f = fixture();
  const delays: number[] = [];
  const fail = async () => {
    f.issue.mockRejectedValueOnce(new Error("ACCOUNT_ACCESS_UNAVAILABLE"));
    await f.sync.sync();
    const delay = f.sync.nextRefreshDelayMs();
    delays.push(delay);
    return delay;
  };
  for (let attempt = 0; attempt < 8; attempt++) {
    const delay = await fail();
    // The scheduled wait is honoured: an early background tick issues no proof.
    f.advance(delay - 1);
    await f.sync.sync();
    expect(f.issue).toHaveBeenCalledTimes(attempt + 1);
    f.advance(1);
  }
  expect(delays[0]).toBe(15_000);
  for (const [index, base] of [30_000, 60_000, 120_000, 240_000, 300_000, 300_000].entries()) {
    expect(delays[index + 1]).toBeGreaterThanOrEqual(base * 0.8);
    expect(delays[index + 1]).toBeLessThanOrEqual(base);
  }
  await f.sync.sync();
  expect(f.sync.lastError()).toBeNull();
  f.advance(45_000);
  expect(await fail()).toBe(15_000);
  await f.sync.close();
});
test("a busy account service waits at least a minute; an explicit sync still retries now", async () => {
  const f = fixture();
  f.issue.mockRejectedValueOnce(new Error("ACCOUNT_ACCESS_BUSY"));
  await f.sync.sync();
  expect(f.sync.nextRefreshDelayMs()).toBeGreaterThanOrEqual(48_000);
  await f.sync.sync(true);
  expect(f.issue).toHaveBeenCalledTimes(2);
  expect(f.sync.lastError()).toBeNull();
  await f.sync.close();
});
test("a daemon that is not answering yet keeps the prompt retry", async () => {
  const f = fixture();
  for (let attempt = 0; attempt < 4; attempt++) {
    f.local.mockRejectedValueOnce(new Error("ACCOUNT_ACCESS_UNAVAILABLE"));
    await f.sync.sync();
    expect(f.sync.nextRefreshDelayMs()).toBe(15_000);
    f.advance(15_000);
  }
  expect(f.issue).not.toHaveBeenCalled();
  await f.sync.close();
});

test("a sign-out whose removal request fails is reported; a binding and app exit are not", async () => {
  const f = fixture();
  await f.sync.sync();
  expect(f.onBound).toHaveBeenCalledOnce();
  expect(f.onRemovalFailed).not.toHaveBeenCalled();
  const original = f.local.getMockImplementation()!;
  f.local.mockImplementation(async (route, body, signal) => {
    if (route === "/clear") throw new Error("PREVIEW_OWNER_REQUEST_DENIED");
    return original(route, body, signal);
  });
  f.switch(null);
  await f.sync.sync();
  expect(f.onRemovalFailed).toHaveBeenCalledOnce();
  await f.sync.close();
  expect(f.onRemovalFailed).toHaveBeenCalledOnce();
});

test("an explicit sign-out is sent even when nothing was ever bound", async () => {
  const f = fixture();
  f.switch(null);
  await f.sync.signOut();
  expect(f.local.mock.calls.map(([route, body]) => [route, body])).toEqual([["/sign-out", {}]]);
  expect(f.onSignedOut).toHaveBeenCalledOnce();
  expect(f.onRemovalFailed).not.toHaveBeenCalled();
  await f.sync.close();
});

test("a sign-out reaches the computer before the next account binds", async () => {
  const f = fixture();
  await f.sync.sync();
  const signedOut = f.sync.signOut();
  f.switch(userB);
  await f.sync.sync();
  await signedOut;
  expect(f.local.mock.calls.map(([route]) => route)).toEqual([
    "/challenge",
    "/bind",
    "/clear",
    "/sign-out",
    "/challenge",
    "/bind",
  ]);
  await f.sync.close();
});

test("a switch, an expiry and app exit never send the explicit sign-out", async () => {
  const f = fixture();
  await f.sync.sync();
  f.switch(userB);
  await f.sync.sync();
  f.switch(null);
  await f.sync.sync();
  await f.sync.close();
  await f.sync.signOut();
  expect(f.local.mock.calls.map(([route]) => route)).not.toContain("/sign-out");
});

test("a sign-out the computer refuses or never receives is reported", async () => {
  const f = fixture();
  f.local.mockRejectedValueOnce(new Error("PREVIEW_OWNER_REQUEST_DENIED"));
  await f.sync.signOut();
  expect(f.onRemovalFailed).toHaveBeenCalledOnce();
  expect(f.onSignedOut).not.toHaveBeenCalled();
  await f.sync.close();
});

/** The computer refuses or loses every explicit sign-out until restored. */
function failSignOut(f: ReturnType<typeof fixture>, code = "ACCOUNT_ACCESS_UNAVAILABLE") {
  const original = f.local.getMockImplementation()!;
  f.local.mockImplementation(async (route, body, signal) => {
    if (route === "/sign-out") throw new Error(code);
    return original(route, body, signal);
  });
  return () => f.local.mockImplementation(original);
}
const routes = (f: ReturnType<typeof fixture>) => f.local.mock.calls.map(([route]) => route);

test("an undelivered sign-out is saved and sent again before any binding after a restart", async () => {
  const flag = memoryFlag();
  const first = fixture(flag);
  failSignOut(first);
  await first.sync.signOut();
  expect(flag.pending()).toBe(true);
  await first.sync.close();
  const restarted = fixture(flag);
  await restarted.sync.sync();
  expect(routes(restarted)).toEqual(["/sign-out", "/challenge", "/bind"]);
  expect(flag.pending()).toBe(false);
  expect(restarted.onSignedOut).toHaveBeenCalledOnce();
  await restarted.sync.close();
});

test("no account binds while a pending sign-out cannot be delivered", async () => {
  const f = fixture(memoryFlag(true));
  const restore = failSignOut(f);
  await f.sync.sync();
  expect(routes(f)).toEqual(["/sign-out"]);
  expect(f.sync.lastError()).toBe("ACCOUNT_ACCESS_UNAVAILABLE");
  expect(f.onRemovalFailed).toHaveBeenCalled();
  restore();
  f.advance(60_000);
  await f.sync.sync();
  expect(routes(f)).toEqual(["/sign-out", "/sign-out", "/challenge", "/bind"]);
  expect(f.pendingSignOut.pending()).toBe(false);
  await f.sync.close();
});

test("a signed-out app warns at startup and resends until the computer has it", async () => {
  const f = fixture(memoryFlag(true));
  f.switch(null);
  const restore = failSignOut(f);
  await f.sync.resumeSignOut();
  expect(f.onRemovalFailed).toHaveBeenCalled();
  expect(f.pendingSignOut.pending()).toBe(true);
  restore();
  await f.sync.sync();
  await vi.waitFor(() => expect(f.pendingSignOut.pending()).toBe(false));
  expect(f.onSignedOut).toHaveBeenCalledOnce();
  expect(routes(f)).toEqual(["/sign-out", "/sign-out"]);
  await f.sync.close();
});

test("nothing is sent at startup or on a signed-out sync without a pending sign-out", async () => {
  const f = fixture();
  f.switch(null);
  await f.sync.resumeSignOut();
  await f.sync.sync();
  expect(f.local).not.toHaveBeenCalled();
  expect(f.onRemovalFailed).not.toHaveBeenCalled();
  await f.sync.close();
});

test("an older computer without the route still binds, and the binding ends the flag", async () => {
  const f = fixture(memoryFlag(true));
  failSignOut(f, "ACCOUNT_ACCESS_HOST_UNSUPPORTED");
  await f.sync.sync();
  expect(routes(f)).toEqual(["/sign-out", "/challenge", "/bind"]);
  expect(f.pendingSignOut.pending()).toBe(false);
  expect(f.onBound).toHaveBeenCalledOnce();
  await f.sync.close();
});

test("an older delivery that finishes late does not erase a newer sign-out", async () => {
  const f = fixture(memoryFlag(true));
  f.switch(null);
  const held = deferred<unknown>();
  f.local.mockImplementationOnce(() => held.promise);
  const earlier = f.sync.resumeSignOut();
  await vi.waitFor(() => expect(f.local).toHaveBeenCalledOnce());
  failSignOut(f);
  const later = f.sync.signOut();
  held.resolve({ phase: "unbound", hostId: "actual-local-daemon" });
  await Promise.all([earlier, later]);
  expect(f.pendingSignOut.pending()).toBe(true);
  await f.sync.close();
});

test("the app can tell when a binding is waiting for an earlier sign-out", async () => {
  const f = fixture(memoryFlag(true));
  const restore = failSignOut(f);
  await f.sync.sync();
  expect(f.sync.awaitingSignOut()).toBe(true);
  restore();
  f.advance(60_000);
  await f.sync.sync();
  expect(f.sync.awaitingSignOut()).toBe(false);
  await f.sync.close();
  const older = fixture(memoryFlag(true));
  failSignOut(older, "ACCOUNT_ACCESS_HOST_UNSUPPORTED");
  const binding = older.sync.sync();
  await binding;
  expect(older.sync.awaitingSignOut()).toBe(false);
  await older.sync.close();
});
